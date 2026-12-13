import pg from 'pg';
import { createApp } from '../server/app.mjs';
import { createPostgresStore } from '../server/postgres-store.mjs';
import { hashPassword } from '../server/seed-helpers.mjs';

let openStore;

function getStore() {
  if (openStore) return openStore;
  const { DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_SESSION_SECRET } = process.env;
  if (!DATABASE_URL || !ADMIN_EMAIL?.trim() || (ADMIN_PASSWORD?.length ?? 0) < 12 ||
    (ADMIN_SESSION_SECRET?.length ?? 0) < 32 || ADMIN_PASSWORD === 'nisa-admin-2026') {
    throw new Error('Missing database or production admin configuration');
  }
  const pool = new pg.Pool({
    connectionString: DATABASE_URL,
    max: 5,
    connectionTimeoutMillis: 5000,
    allowExitOnIdle: true,
  });
  pool.on('error', error => console.error('Idle PostgreSQL connection error', error.code));
  openStore = createPostgresStore(pool, [{
    id: 1,
    email: ADMIN_EMAIL.trim().toLowerCase(),
    password_hash: hashPassword(ADMIN_PASSWORD),
    name: 'Nisa Admin',
    role: 'super_admin',
  }]);
  return openStore;
}

function unavailable(res, end) {
  for (const name of res.getHeaderNames()) res.removeHeader(name);
  res.statusCode = 503;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  end(JSON.stringify({ success: false, message: 'Store temporarily unavailable' }));
}

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const rewrittenPath = url.searchParams.get('__nisa_path');
  url.searchParams.delete('__nisa_path');
  if (url.pathname === '/api/handler' && rewrittenPath !== null) {
    url.pathname = rewrittenPath.startsWith('api-edge/') ? '/' + rewrittenPath : '/api/' + rewrittenPath;
  }
  req.url = url.pathname + url.search;

  const end = res.end.bind(res);
  let session;
  try {
    session = await getStore()({ writable: !['GET', 'HEAD', 'OPTIONS'].includes(req.method) });
  } catch (error) {
    console.error('Could not open the store', error.code ?? error.message);
    return unavailable(res, end);
  }

  // Express sends JSON through end(). Commit before acknowledging a mutation.
  await new Promise(resolve => {
    let finishing = false;
    async function finish(success, args) {
      if (finishing) return;
      finishing = true;
      try {
        await session.finish(success);
        if (args && !res.destroyed) end(...args);
      } catch (error) {
        console.error('Could not finish the store request', error.code ?? error.message);
        if (!res.destroyed && !res.headersSent) unavailable(res, end);
      } finally {
        resolve();
      }
    }
    res.end = (...args) => {
      void finish(res.statusCode < 400, args);
      return res;
    };
    res.once('close', () => void finish(false));
    if (res.destroyed) {
      void finish(false);
      return;
    }
    try {
      createApp({ store: session.store, serveStatic: false })(req, res);
    } catch (error) {
      console.error('Could not handle the store request', error.code ?? error.message);
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ success: false, message: 'Store temporarily unavailable' }));
    }
  });
}
