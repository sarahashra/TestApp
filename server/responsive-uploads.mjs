import fs from 'node:fs';
import path from 'node:path';

function loadVariantManifest(rootDir) {
  const candidates = [
    path.join(rootDir, 'src', 'data', 'image-variants.json'),
    path.join(rootDir, 'server', 'data', 'image-variants.json'),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
      }
    } catch {
      // Ignore malformed manifest and fall back to next candidate.
    }
  }
  return {};
}

/**
 * Middleware mounted on `/uploads` that serves pre-generated responsive WebP
 * variants when `?w=` is requested or when a JPEG asset is requested by a
 * WebP-capable browser.
 */
export function createResponsiveUploadsMiddleware({ rootDir, uploadsDir, bundledDir }) {
  const manifest = loadVariantManifest(rootDir);

  const variantExists = (relFromUploads) => {
    const cleanRel = relFromUploads.replace(/^\/+/, '');
    return (
      fs.existsSync(path.join(uploadsDir, cleanRel)) ||
      fs.existsSync(path.join(bundledDir, cleanRel))
    );
  };

  return function responsiveUploadsMiddleware(req, res, next) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();

    let decodedPath;
    try {
      decodedPath = decodeURIComponent(req.path);
    } catch {
      return next();
    }

    const entry = manifest[`/uploads${decodedPath}`];
    if (!entry || !Array.isArray(entry.variants) || entry.variants.length === 0) {
      return next();
    }

    const accept = String(req.headers.accept || '');
    const explicitlyWebp = /\bimage\/webp\b/i.test(accept);
    const acceptsWebp = explicitlyWebp || !accept || /\*\/\*/.test(accept);

    const rawW = req.query?.w;
    let chosenUrl = null;

    if (rawW !== undefined) {
      const requestedWidth = Number(rawW);
      if (Number.isFinite(requestedWidth) && requestedWidth > 0 && acceptsWebp) {
        const sorted = [...entry.variants].sort((a, b) => a[0] - b[0]);
        const match = sorted.find(([vw]) => vw >= requestedWidth);
        if (match) {
          chosenUrl = match[1];
        } else if (requestedWidth < entry.w) {
          chosenUrl = sorted[sorted.length - 1][1];
        }
      }
    } else if (/\.(jpe?g)$/i.test(decodedPath) && explicitlyWebp) {
      const sorted = [...entry.variants].sort((a, b) => a[0] - b[0]);
      chosenUrl = sorted[sorted.length - 1][1];
    }

    if (!chosenUrl) return next();

    const relFromUploads = chosenUrl.replace(/^\/uploads/, '');
    if (!variantExists(relFromUploads)) return next();

    if (/\.(jpe?g)$/i.test(decodedPath)) {
      res.vary('Accept');
    }
    req.url = encodeURI(relFromUploads);
    return next();
  };
}
