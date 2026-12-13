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

function buildLookup(manifest) {
  const byPath = new Map();
  for (const [key, entry] of Object.entries(manifest)) {
    if (!entry || !Array.isArray(entry.variants) || entry.variants.length === 0) continue;
    const sorted = [...entry.variants].sort((a, b) => a[0] - b[0]);
    const normalized = { ...entry, variants: sorted };
    byPath.set(key, normalized);
    // Also index `.webp` sibling for `.jpg`/`.jpeg` entries rewritten on the client.
    if (/\.(jpe?g)$/i.test(key)) {
      const webpSibling = key.replace(/\.(jpe?g)$/i, '.webp');
      if (!byPath.has(webpSibling)) {
        byPath.set(webpSibling, normalized);
      }
    }
  }
  return byPath;
}

/**
 * Middleware mounted on `/uploads` that serves pre-generated responsive WebP
 * variants when `?w=` is requested or when a WebP-capable browser requests an
 * asset that has a smaller pre-generated variant.
 */
export function createResponsiveUploadsMiddleware({ rootDir, uploadsDir, bundledDir }) {
  const lookup = buildLookup(loadVariantManifest(rootDir));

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

    const entry = lookup.get(`/uploads${decodedPath}`);
    if (!entry) return next();

    const accept = String(req.headers.accept || '');
    const explicitlyWebp = /\bimage\/webp\b/i.test(accept);
    const acceptsWebp = explicitlyWebp || !accept || /\*\/\*/.test(accept);
    const isWebpPath = /\.webp$/i.test(decodedPath);

    const rawW = req.query?.w;
    let chosenUrl = null;

    if (rawW !== undefined) {
      const requestedWidth = Number(rawW);
      // A .webp request is already WebP, so the width variant is deterministic
      // and safe for shared caches. Non-WebP paths fall back to the original.
      if (Number.isFinite(requestedWidth) && requestedWidth > 0 && (isWebpPath || acceptsWebp)) {
        const effectiveWidth = requestedWidth <= 540 ? 400 : requestedWidth;
        const match = entry.variants.find(([vw]) => vw >= effectiveWidth);
        chosenUrl = match ? match[1] : entry.variants[entry.variants.length - 1][1];
      }
    } else if (/\.(jpe?g|webp)$/i.test(decodedPath) && explicitlyWebp) {
      chosenUrl = entry.variants[entry.variants.length - 1][1];
    }

    if (!chosenUrl) return next();

    const relFromUploads = chosenUrl.replace(/^\/uploads/, '');
    if (!variantExists(relFromUploads)) return next();

    if (!isWebpPath) res.vary('Accept');
    req.url = encodeURI(relFromUploads);
    return next();
  };
}
