export const maxImageBytes = 2 * 1024 * 1024;

function matchesImage(mime, bytes) {
  if (mime === 'image/jpeg') return bytes.subarray(0, 3).toString('hex') === 'ffd8ff';
  if (mime === 'image/png') return bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
  if (mime === 'image/webp') return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  return mime === 'image/gif' && /^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6));
}

export function imageData(value) {
  const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return undefined;
  const [, mime, base64] = match;
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length <= maxImageBytes && bytes.toString('base64') === base64 && matchesImage(mime, bytes)) return { mime, bytes };
}

export function imageFromFile(mime, bytes) {
  const type = mime === 'image/jpg' ? 'image/jpeg' : mime;
  return bytes.length <= maxImageBytes && matchesImage(type, bytes) ? 'data:' + type + ';base64,' + bytes.toString('base64') : '';
}
