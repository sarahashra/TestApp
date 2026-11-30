import { randomUUID } from 'node:crypto';

const types = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/x-icon', 'image/vnd.microsoft.icon', 'video/mp4', 'video/webm', 'video/quicktime']);
const path = '/api/admin/settings/media';
const assetKey = id => 'settingsMedia:' + id;
const idPattern = /^[a-f0-9-]{36}$/;

function matching(bytes, mime) {
  const start = bytes.subarray(0, 8).toString('hex');
  switch (mime) {
    case 'image/png': return start === '89504e470d0a1a0a';
    case 'image/jpeg': return start.startsWith('ffd8ff');
    case 'image/gif': return /^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6));
    case 'image/webp': return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
    case 'image/x-icon':
    case 'image/vnd.microsoft.icon': return start.startsWith('00000100');
    case 'video/webm': return start.startsWith('1a45dfa3');
    default: return bytes.toString('ascii', 4, 8) === 'ftyp';
  }
}

export function registerSettingsMedia(app, store, requireAdmin) {
  const invalid = (res, message) => res.status(400).json({ success: false, message });
  app.post(path, requireAdmin, (req, res) => {
    const { id, mime, index, total, chunk } = req.body ?? {};
    if ((id && !idPattern.test(id)) || !types.has(mime) ||
        !Number.isInteger(index) || !Number.isInteger(total) || index < 0 || index >= total || total > 40 ||
        typeof chunk !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(chunk) || chunk.length > 900_000) {
      return invalid(res, 'Choose a supported image or video.');
    }
    const key = id || randomUUID();
    const previous = id && store.getSetting(assetKey(key), null);
    if ((!previous && index !== 0) || (previous && (previous.ready || previous.mime !== mime || previous.total !== total || previous.chunks.length !== index))) {
      return invalid(res, 'The upload was interrupted. Select the file again.');
    }
    const chunks = [...(previous?.chunks ?? []), chunk];
    const ready = chunks.length === total;
    let size;
    if (ready) {
      const bytes = Buffer.concat(chunks.map(part => Buffer.from(part, 'base64')));
      size = bytes.length;
      const max = mime.startsWith('video/') ? 24 * 1024 * 1024 : 5 * 1024 * 1024;
      if (size > max || !matching(bytes, mime)) return invalid(res, 'The file is too large or does not match its format.');
    }
    store.setSetting(assetKey(key), { mime, total, chunks, ready, size });
    return res.json({ success: true, data: { id: key, ...(ready && { url: '/api/store/settings-media/' + key }) } });
  });

  app.get('/api/store/settings-media/:id', (req, res) => {
    if (!idPattern.test(req.params.id)) return res.sendStatus(404);
    const asset = store.getSetting(assetKey(req.params.id), null);
    if (!asset?.ready) return res.sendStatus(404);
    const bytes = Buffer.concat(asset.chunks.map(part => Buffer.from(part, 'base64')));
    res.set({
      'Content-Type': asset.mime, 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
    const range = req.get('range') && req.range(bytes.length);
    if (range === -1) return res.set('Content-Range', 'bytes */' + bytes.length).sendStatus(416);
    if (range?.length === 1) {
      const { start, end } = range[0];
      return res.status(206).set('Content-Range', 'bytes ' + start + '-' + end + '/' + bytes.length).send(bytes.subarray(start, end + 1));
    }
    return res.send(bytes);
  });
}
