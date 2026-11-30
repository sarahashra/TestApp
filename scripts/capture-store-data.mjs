import fs from 'node:fs/promises';
const snapshotPath = 'server/data/reference-snapshot.json';
const snapshot = JSON.parse(await fs.readFile(snapshotPath, 'utf8'));
const paths = [
  '/api/products?page=1&limit=100', '/api/products/filters/sort', '/api/products/filters/colors',
  '/api/store/page/privacy', '/api/store/page/return-policy', '/api/store/page/shipping-policy', '/api/store/page/about',
  '/api/cities', '/api/shipping-methods', '/api/payment-methods', '/api/store/cookie-consent', '/api/ai/settings',
];
async function capture(endpoint) {
  const response = await fetch(`https://api.nisamodestwear.com${endpoint}`, {signal: AbortSignal.timeout(30000)});
  if (!response.ok) { console.log(`Unavailable public endpoint: ${response.status} ${endpoint}`); return; }
  const body = await response.json();
  snapshot[endpoint] = body;
  console.log(`Captured ${endpoint}`);
}
const extrasOnly = process.argv.includes('--extras-only');
await Promise.all((extrasOnly ? ['/api/ai/settings'] : paths).map(capture));
const products = snapshot[paths[0]]?.data;
if (Array.isArray(products)) {
  for (let i = 0; !extrasOnly && i < products.length; i += 6) {
    await Promise.all(products.slice(i, i + 6).map(p => capture(`/api/products/${p._id}`)));
  }
  for (const product of products.filter(p => p.ratingCount > 0)) {
    await capture(`/api/products/${product._id}/feedback`);
    await capture(`/api/products/${product._id}/feedback/summary`);
  }
}
await fs.writeFile(snapshotPath, JSON.stringify(snapshot, null, 2));
const assetPaths = new Set();
function assets(value) {
  if (typeof value === 'string' && value.startsWith('/uploads/') && !value.includes('<')) assetPaths.add(value);
  else if (Array.isArray(value)) value.forEach(assets);
  else if (value && typeof value === 'object') Object.values(value).forEach(assets);
}
assets(snapshot);
let downloaded = 0;
const assetList = [...assetPaths];
for (let i = 0; i < assetList.length; i += 8) {
  await Promise.all(assetList.slice(i, i + 8).map(async asset => {
    const destination = `public${asset}`;
    try { if ((await fs.stat(destination)).size > 0) return; } catch {}
    const response = await fetch(`https://api.nisamodestwear.com${asset.split('/').map(encodeURIComponent).join('/')}`, {signal: AbortSignal.timeout(30000)});
    if (!response.ok) { console.log(`Unavailable image ${response.status}: ${asset}`); return; }
    await fs.mkdir(destination.slice(0, destination.lastIndexOf('/')), {recursive:true});
    await fs.writeFile(destination, Buffer.from(await response.arrayBuffer()));
    downloaded++;
  }));
}
console.log(`Saved public data and verified ${assetList.length} images (${downloaded} new).`);
