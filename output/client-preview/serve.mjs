import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const config = JSON.parse(readFileSync(new URL('./credentials.json', import.meta.url), 'utf8'));
process.env.ADMIN_SESSION_SECRET = config.adminSecret;
process.env.CUSTOMER_SESSION_SECRET = config.customerSecret;
for (const key of Object.keys(process.env)) {
  if (/^(SMTP_|RESEND_|GOOGLE_|GEMINI_|OPENAI_|META_|AI_ALLOWED_|CALLMEBOT_|CRON_SECRET|DATABASE_URL|STOREFRONT_URL)/.test(key)) delete process.env[key];
}
process.chdir(fileURLToPath(new URL('./runtime/', import.meta.url)));
const { createApp } = await import('./runtime/server/app.mjs');
const { createSqliteStore } = await import('./runtime/server/sqlite-store.mjs');
const app = createApp({ store: createSqliteStore(), serveStatic: true });
createServer((req, res) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  app(req, res);
}).listen(5199, '127.0.0.1', () => console.log('Client preview ready on http://127.0.0.1:5199'));
