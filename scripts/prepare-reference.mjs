import fs from 'node:fs/promises';
import path from 'node:path';

const reference = path.resolve('output/reference');
const original = await fs.readFile(path.join(reference, 'index.html'), 'utf8');
const match = original.match(/<script[^>]*id="ng-state"[^>]*>([\s\S]*?)<\/script>/);
if (!match) throw new Error('Reference storefront transfer data is missing');
const state = JSON.parse(match[1]);
const responses = Object.values(state).filter(x => x && typeof x === 'object' && x.u && x.b);
const snapshot = Object.fromEntries(responses.map(x => [new URL(x.u).pathname, x.b]));
// Preserve any catalog/product/configuration responses captured subsequently.
let existingSnapshot = {};
try { existingSnapshot = JSON.parse(await fs.readFile('server/data/reference-snapshot.json', 'utf8')); } catch {}
await fs.writeFile('server/data/reference-snapshot.json', JSON.stringify({...existingSnapshot, ...snapshot}, null, 2));

// Keep the existing, editable React administration interface independently.
try { await fs.access('admin.html'); } catch {
  const adminHtml = await fs.readFile('index.html', 'utf8');
  await fs.writeFile('admin.html', adminHtml);
}

// Use the exact original component code and styles with client rendering.
// Server-specific hydration IDs/deferred blocks cannot be reused by a static
// Vite/Netlify host: the local API supplies the same captured storefront data.
const head = original.slice(0, original.indexOf('<body>'));
const localHtml = `${head}<body><app-root></app-root><script type="module" src="/main-7B2C8OWX.js"></script></body></html>`
  .replace(/((?:src|href)=")((?:main-|chunk-|styles-)[A-Z0-9]+\.(?:js|css))"/g, '$1/$2"')
  .replaceAll('url("./media/', 'url("/media/')
  .replaceAll('https://www.nisamodestwear.com/en', '/en')
  .replaceAll('G-17LY9PDVY6', '')
  .replace('</head>', '<link rel="stylesheet" href="/color-filter-swatches.css"><script src="/api/auth/google-config.js"></script><script src="/storefront-bootstrap.js"></script></head>');
await fs.writeFile('index.html', localHtml);

// Hosting adaptations affect transport and tracking, never rendered UI styles.
const environmentPath = 'public/chunk-ILNXFINQ.js';
const environment = (await fs.readFile(environmentPath, 'utf8'))
  .replace(/function g\(\)\{[\s\S]*?\}function h\(\)\{[\s\S]*?\}var q=/, 'function g(){return"/api"}function h(){return""}var q=')
  .replace(/var c=\{production:/, 'var googleConfig=globalThis.nisaGoogleSignIn, googleEnabled=googleConfig?.origins.includes(globalThis.location?.origin)===true;var c={production:')
  .replace(/enableGoogleSignIn:![01],googleClientId:"[^"]*"/, 'enableGoogleSignIn:googleEnabled,googleClientId:googleEnabled?googleConfig.clientId:""')
  .replace('metaPixelId:"4428927703991717"', 'metaPixelId:""');
await fs.writeFile(environmentPath, environment);
const mainPath = 'public/main-7B2C8OWX.js';
const main = (await fs.readFile(mainPath, 'utf8')).replace(
  'Bo("ngsw-worker.js",{enabled:!wn()&&!qo(),',
  'Bo("ngsw-worker.js",{enabled:!1,'
);
await fs.writeFile(mainPath, main);
await import('./optimize-reference-network.mjs');
console.log(`Prepared exact reference storefront; captured ${responses.length} public API responses.`);
