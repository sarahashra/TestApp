import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

// Import the public, versioned storefront assets without approximating its UI.
const origin = 'https://www.nisamodestwear.com';
const root = path.resolve('public');
const reference = path.resolve('output/reference');
const html = await fs.readFile(path.join(reference, 'index.html'), 'utf8');
const manifest = { origin, capturedAt: new Date().toISOString(), files: [] };
const pending = new Set(['main-QVJBXEMY.js', 'styles-KD5V44Q4.css']);
const seen = new Set();
const extra = ['/fonts/GurmukhiMN.ttc', '/fonts/Palisade.otf', '/fonts/Vonique43_D.otf', '/assets/travolta-waiting.gif', '/icons/icon-192x192.png', '/manifest.webmanifest'];
extra.forEach(x => pending.add(x.replace(/^\//, '')));

function discover(text) {
  for (const m of text.matchAll(/["'](?:\.\/)?((?:chunk-[A-Z0-9]+|polyfills-[A-Z0-9]+)\.js)["']/g)) pending.add(m[1]);
  for (const m of text.matchAll(/url\(["']?(\.?\.?\/[^)"']+|(?:media|fonts)\/[^)"']+)["']?\)/g)) {
    const name = m[1].replace(/^\.\//, '').replace(/^\//, '');
    if (!name.startsWith('../')) pending.add(name);
  }
  for (const m of text.matchAll(/["']\/(assets|fonts|icons)\/([^"'<>\s]+)["']/g)) pending.add(`${m[1]}/${m[2]}`);
}
discover(html);
while (pending.size) {
  const batch = [...pending].filter(x => !seen.has(x)).slice(0, 10);
  if (!batch.length) break;
  await Promise.all(batch.map(async name => {
    pending.delete(name);
    seen.add(name);
    const dest = path.resolve(root, name);
    if (!dest.startsWith(root + path.sep)) throw new Error('Invalid asset path');
    let bytes;
    try { bytes = await fs.readFile(dest); } catch {
      let response;
      for (let attempt = 0; attempt < 3; attempt++) {
        response = await fetch(new URL(name, origin), { signal: AbortSignal.timeout(30000) });
        if (response.ok || response.status === 404) break;
      }
      if (!response.ok) {
        if (/^(assets|icons)\//.test(name)) { console.log(`Optional asset missing: ${name}`); return; }
        throw new Error(`${response.status}: ${name}`);
      }
      bytes = Buffer.from(await response.arrayBuffer());
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, bytes);
    }
    if (/\.(js|css)$/.test(name)) discover(bytes.toString('utf8'));
    manifest.files.push({ path: name, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length });
  }));
  console.log(`Reference assets: ${seen.size}, remaining: ${[...pending].filter(x => !seen.has(x)).length}`);
}
await fs.writeFile(path.join(reference, 'asset-manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`Imported ${manifest.files.length} public storefront assets.`);
