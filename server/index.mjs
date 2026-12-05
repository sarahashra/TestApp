import { createApp } from './app.mjs';
import { createSqliteStore } from './sqlite-store.mjs';
import { sendPendingReminders } from './store-notifications.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { updateOptimizedUploads } from './optimized-uploads.mjs';

const uploadManifest = path.join(process.cwd(), 'server/data/optimized-uploads.json');
if (fs.existsSync(uploadManifest)) {
  const updated = updateOptimizedUploads({
    uploadsDir: path.join(process.cwd(), 'public/uploads'),
    bundledDir: path.join(process.cwd(), 'dist/uploads'),
    entries: JSON.parse(fs.readFileSync(uploadManifest, 'utf8')),
  });
  if (updated) console.log(`Updated ${updated} original uploads with optimized copies`);
}

const PORT = Number(process.env.NISA_API_PORT || process.env.PORT || 8081);
const HOST = process.env.NISA_LISTEN_HOST || '127.0.0.1';
const store = createSqliteStore();
const app = createApp({ store, serveStatic: true });
setInterval(() => void sendPendingReminders(store).catch(() => {}), 60_000).unref();

app.listen(PORT, HOST, () => {
  console.log(`Nisa backend listening on http://${HOST}:${PORT}`);
});
