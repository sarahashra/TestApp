import { createApp } from './app.mjs';
import { createSqliteStore } from './sqlite-store.mjs';
import { sendPendingReminders } from './store-notifications.mjs';

const PORT = Number(process.env.NISA_API_PORT || process.env.PORT || 8081);
const HOST = process.env.NISA_LISTEN_HOST || '127.0.0.1';
const store = createSqliteStore();
const app = createApp({ store, serveStatic: true });
setInterval(() => void sendPendingReminders(store).catch(() => {}), 60_000).unref();

app.listen(PORT, HOST, () => {
  console.log(`Nisa backend listening on http://${HOST}:${PORT}`);
});
