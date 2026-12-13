import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const DIST = path.resolve('dist');
const PUBLIC = path.resolve('public');
const rows = [];
const failures = [];

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

function report(file, limit, label = path.relative(DIST, file)) {
  if (!fs.existsSync(file)) return;
  const body = fs.readFileSync(file);
  rows.push({ label, raw: body.length, gzip: zlib.gzipSync(body).length, limit, ok: body.length <= limit });
  if (body.length > limit) failures.push(`${label} is ${kb(body.length)}, over the ${kb(limit)} budget`);
}

if (!fs.existsSync(DIST)) {
  console.error('dist/ is missing. Run `npm run build` before checking budgets.');
  process.exit(1);
}

const ASSETS = path.join(DIST, 'assets');
const assetNames = fs.existsSync(ASSETS) ? fs.readdirSync(ASSETS) : [];
const storeJs = assetNames.filter((n) => /^(?:index|storefront)-[A-Za-z0-9_-]+\.js$/i.test(n)).sort()[0];
const adminJs = assetNames.filter((n) => /^admin-[A-Za-z0-9_-]+\.js$/i.test(n)).sort()[0];
if (!storeJs) {
  console.error('Could not find the Vite storefront bundle (dist/assets/storefront-*.js).');
  process.exit(1);
}

for (const name of assetNames.filter((n) => n.endsWith('.js'))) {
  report(path.join(ASSETS, name), 1100 * 1024);
}
report(path.join(DIST, 'index.html'), 125 * 1024);
report(path.join(PUBLIC, 'fonts/Palisade.woff2'), 200 * 1024, 'fonts/Palisade.woff2');
report(path.join(PUBLIC, 'fonts/Vonique43_D.woff2'), 60 * 1024, 'fonts/Vonique43_D.woff2');

const html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
if (!html.includes('/fonts/Palisade.woff2') || !html.includes('/fonts/Vonique43_D.woff2')) {
  failures.push('index.html must preload the WOFF2 brand fonts');
}
if (/rel="preload"[^>]+fonts\/[^"]+\.otf/.test(html) || /href="\/fonts\/[^"]+\.otf"[^>]+rel="preload"/.test(html)) {
  failures.push('index.html must not preload the larger OTF brand fonts');
}

for (const [woff2, otf] of [['/fonts/Palisade.woff2', '/fonts/Palisade.otf'], ['/fonts/Vonique43_D.woff2', '/fonts/Vonique43_D.otf']]) {
  const woff2At = html.indexOf(woff2);
  const otfAt = html.indexOf(otf);
  if (woff2At === -1 || (otfAt !== -1 && otfAt < woff2At)) {
    failures.push(`index.html must list ${woff2} before ${otf}`);
  }
}

let largest = { file: '', bytes: 0 };
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (fs.statSync(full).size > largest.bytes) largest = { file: full, bytes: fs.statSync(full).size };
  }
};
if (fs.existsSync(path.join(PUBLIC, 'uploads'))) walk(path.join(PUBLIC, 'uploads'));
if (largest.bytes > 0) {
  const limit = 600 * 1024;
  rows.push({ label: `largest upload (${path.relative(PUBLIC, largest.file)})`, raw: largest.bytes, gzip: null, limit, ok: largest.bytes <= limit });
  if (largest.bytes > limit) failures.push(`largest upload is ${kb(largest.bytes)}, over the ${kb(limit)} budget`);
}

console.log('Asset budget report');
for (const row of rows) {
  const gzip = row.gzip === null ? '' : ` gzip=${kb(row.gzip)}`;
  console.log(`${row.ok ? 'ok  ' : 'FAIL'} ${row.label}: raw=${kb(row.raw)}${gzip} limit=${kb(row.limit)}`);
}

if (failures.length) {
  console.error('\nBudget failures:\n- ' + failures.join('\n- '));
  process.exit(1);
}
