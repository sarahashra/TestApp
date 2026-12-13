import assert from 'node:assert/strict';
import test from 'node:test';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nisa-client-'));
execSync(
  `npx tsc src/api/client.ts --outDir ${tmp} --module esnext --target es2022 --moduleResolution bundler --skipLibCheck`,
  { cwd: process.cwd(), stdio: 'pipe' }
);

// Stub browser globals client.ts touches.
globalThis.window = {
  location: { origin: 'https://shop.example.test' },
  matchMedia: () => ({ matches: false }),
};
globalThis.document = { visibilityState: 'visible' };

const calls = [];
let jsonResponder = () => ({ success: true, data: { ok: 1 } });
globalThis.fetch = async (url, init) => {
  calls.push({ url: String(url), method: init?.method || 'GET' });
  const body = jsonResponder(String(url), init);
  return {
    ok: body?.__status ? body.__status < 300 : true,
    status: body?.__status || 200,
    json: async () => body,
  };
};

const { apiRequest, api, resetApiClientState, ApiError } = await import(
  pathToFileURL(path.join(tmp, 'client.js')).href
);

function fresh() {
  calls.length = 0;
  jsonResponder = () => ({ success: true, data: { ok: 1 } });
  resetApiClientState();
}

test('cacheable GET rewrites to /api-edge alias with bucket param', async () => {
  fresh();
  await api.get('/api/products?limit=100');
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /^https:\/\/shop\.example\.test\/api-edge\/products\.js\?/);
  assert.match(calls[0].url, /_b=\d+/);
  assert.match(calls[0].url, /limit=100/);
});

test('concurrent identical GETs dedupe to one fetch', async () => {
  fresh();
  const [a, b] = await Promise.all([api.get('/api/categories'), api.get('/api/categories')]);
  assert.deepEqual(a, b);
  assert.equal(calls.length, 1);
});

test('repeated GET within TTL serves from cache (no second fetch)', async () => {
  fresh();
  await api.get('/api/store/home');
  await api.get('/api/store/home');
  assert.equal(calls.length, 1);
});

test('promotion is cacheable client-side but never edge-aliased; cookie-consent excluded from alias', async () => {
  fresh();
  await api.get('/api/store/promotion');
  await api.get('/api/store/cookie-consent');
  assert.match(calls[0].url, /\/api\/store\/promotion$/);
  assert.match(calls[1].url, /\/api\/store\/cookie-consent$/);
});

test('POST does not cache and non-GET invalidates admin mutations only', async () => {
  fresh();
  await api.get('/api/categories');
  assert.equal(calls.length, 1);
  await api.post('/api/admin/products', { x: 1 });
  assert.equal(calls.length, 2);
  await api.get('/api/categories');
  assert.equal(calls.length, 3);
});

test('analytics ping throttles same-page repeats', async () => {
  fresh();
  await apiRequest('/api/analytics/ping', { method: 'POST', body: { sessionId: 'abc1234567', page: '/en' } });
  await apiRequest('/api/analytics/ping', { method: 'POST', body: { sessionId: 'abc1234567', page: '/en' } });
  await apiRequest('/api/analytics/ping', { method: 'POST', body: { sessionId: 'abc1234567', page: '/en/catalog' } });
  const pings = calls.filter((c) => c.url.includes('/api/analytics/ping'));
  assert.equal(pings.length, 2);
});

test('non-2xx throws ApiError with server message/code', async () => {
  fresh();
  jsonResponder = () => ({ __status: 400, success: false, code: 'checkout.bad', message: 'Bad checkout' });
  await assert.rejects(
    () => api.post('/api/checkout', {}),
    (err) => err instanceof ApiError && err.status === 400 && err.code === 'checkout.bad'
  );
});
