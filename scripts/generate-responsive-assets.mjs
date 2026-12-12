import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');
const STORE_JSON = path.join(ROOT, 'src', 'data', 'store.json');
const SNAPSHOT_JSON = path.join(ROOT, 'server', 'data', 'reference-snapshot.json');
const MANIFEST_OUT = path.join(ROOT, 'src', 'data', 'image-variants.json');

const store = JSON.parse(fs.readFileSync(STORE_JSON, 'utf8'));

const urls = new Set();
const walk = (val) => {
  if (typeof val === 'string' && val.startsWith('/uploads/')) {
    urls.add(val);
  } else if (Array.isArray(val)) {
    val.forEach(walk);
  } else if (val && typeof val === 'object') {
    Object.values(val).forEach(walk);
  }
};
walk(store);
if (fs.existsSync(SNAPSHOT_JSON)) {
  walk(JSON.parse(fs.readFileSync(SNAPSHOT_JSON, 'utf8')));
}

const SKIP_PREFIXES = ['/uploads/logos/', '/uploads/favicons/'];
const VARIANT_RE = /-\d+w\.webp$/i;

function getTargetWidths(relUrl) {
  if (relUrl.startsWith('/uploads/hero/') || relUrl.startsWith('/uploads/promo/')) {
    return [640, 1024];
  }
  return [400, 800];
}

function identifyDimensions(filePath) {
  const out = execFileSync('magick', ['identify', '-format', '%w %h', filePath], {
    encoding: 'utf8',
  }).trim();
  const [wStr, hStr] = out.split(/\s+/);
  return { width: Number(wStr), height: Number(hStr) };
}

const manifest = {};
let generatedCount = 0;
let originalBytes = 0;
let variantBytes = 0;

for (const relUrl of [...urls].sort()) {
  if (SKIP_PREFIXES.some((p) => relUrl.startsWith(p))) continue;
  if (VARIANT_RE.test(relUrl)) continue;
  if (!/\.(webp|jpe?g|png)$/i.test(relUrl)) continue;

  const absPath = path.join(PUBLIC_DIR, relUrl.replace(/^\//, ''));
  if (!fs.existsSync(absPath)) continue;

  const { width, height } = identifyDimensions(absPath);
  if (!width || !height) continue;

  const origSize = fs.statSync(absPath).size;
  originalBytes += origSize;

  const parsed = path.posix.parse(relUrl);
  const targets = getTargetWidths(relUrl).filter((tw) => tw < width);
  const variants = [];

  for (const tw of targets) {
    const variantRel = path.posix.join(parsed.dir, `${parsed.name}-${tw}w.webp`);
    const variantAbs = path.join(PUBLIC_DIR, variantRel.replace(/^\//, ''));
    const quality = tw <= 400 ? '80' : '82';

    if (!fs.existsSync(variantAbs)) {
      execFileSync('magick', [
        absPath,
        '-auto-orient',
        '-strip',
        '-resize',
        `${tw}x`,
        '-quality',
        quality,
        '-define',
        'webp:method=4',
        variantAbs,
      ]);
      generatedCount++;
    }

    const vSize = fs.statSync(variantAbs).size;
    // Only register variant if it is actually smaller than the original
    if (vSize < origSize) {
      variants.push([tw, variantRel]);
      variantBytes += vSize;
    } else {
      fs.unlinkSync(variantAbs);
    }
  }

  if (variants.length > 0) {
    manifest[relUrl] = { w: width, h: height, variants };
  }
}

fs.writeFileSync(MANIFEST_OUT, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log(
  `Processed ${Object.keys(manifest).length} assets, generated ${generatedCount} variants. ` +
    `Originals total: ${(originalBytes / 1024 / 1024).toFixed(2)} MB, ` +
    `Variants total: ${(variantBytes / 1024 / 1024).toFixed(2)} MB`
);
