import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from '../server/app.mjs';

test('serves responsive WebP variants for ?w= queries and WebP-capable JPEG requests', async (t) => {
  const server = createApp({ store: {}, serveStatic: true }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;

  // 1. JPEG hero image with Accept: image/webp -> serves 1024w.webp variant
  const heroWebp = await fetch(`${base}/uploads/hero/hero-1793920492850-cstvjcm.jpg`, {
    headers: { Accept: 'image/webp,image/*,*/*' },
  });
  assert.equal(heroWebp.status, 200);
  assert.equal(heroWebp.headers.get('content-type'), 'image/webp');
  assert.match(heroWebp.headers.get('vary') || '', /accept/i);
  const heroWebpBytes = Buffer.from(await heroWebp.arrayBuffer());
  assert.equal(
    heroWebpBytes.length,
    fs.statSync(path.join(process.cwd(), 'public/uploads/hero/hero-1793920492850-cstvjcm-1024w.webp')).size
  );

  // 1b. WebP sibling of JPEG hero image with Accept: image/webp -> serves 1024w.webp variant
  const heroWebpSibling = await fetch(`${base}/uploads/hero/hero-1793920492850-cstvjcm.webp`, {
    headers: { Accept: 'image/webp,image/*,*/*' },
  });
  assert.equal(heroWebpSibling.status, 200);
  assert.equal(heroWebpSibling.headers.get('content-type'), 'image/webp');
  const heroWebpSiblingBytes = Buffer.from(await heroWebpSibling.arrayBuffer());
  assert.equal(heroWebpSiblingBytes.length, heroWebpBytes.length);

  // 2. JPEG hero image without WebP Accept -> serves original JPEG
  const heroJpg = await fetch(`${base}/uploads/hero/hero-1793920492850-cstvjcm.jpg`, {
    headers: { Accept: 'image/jpeg' },
  });
  assert.equal(heroJpg.status, 200);
  assert.equal(heroJpg.headers.get('content-type'), 'image/jpeg');

  // 3. Product image with ?w=400 -> serves 400w.webp
  const prodUrl =
    '/uploads/products/nisa-store/abaya-01/assets__products__onyx-cardigan__dsc-0022-medium-68d6ea37b6b6d.webp';
  const prod400 = await fetch(`${base}${prodUrl}?w=400`, {
    headers: { Accept: 'image/webp,*/*' },
  });
  assert.equal(prod400.status, 200);
  const prod400Bytes = Buffer.from(await prod400.arrayBuffer());
  assert.equal(
    prod400Bytes.length,
    fs.statSync(
      path.join(
        process.cwd(),
        'public/uploads/products/nisa-store/abaya-01/assets__products__onyx-cardigan__dsc-0022-medium-68d6ea37b6b6d-400w.webp'
      )
    ).size
  );

  // 4. Product image with ?w=720 -> serves 800w.webp
  const prod720 = await fetch(`${base}${prodUrl}?w=720`, {
    headers: { Accept: 'image/webp,*/*' },
  });
  assert.equal(prod720.status, 200);
  const prod720Bytes = Buffer.from(await prod720.arrayBuffer());
  assert.equal(
    prod720Bytes.length,
    fs.statSync(
      path.join(
        process.cwd(),
        'public/uploads/products/nisa-store/abaya-01/assets__products__onyx-cardigan__dsc-0022-medium-68d6ea37b6b6d-800w.webp'
      )
    ).size
  );
});

test('caches hashed storefront bundles immutably and keeps optimized-uploads manifest valid', async (t) => {
  const entries = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'server/data/optimized-uploads.json'), 'utf8')
  );
  for (const entry of entries) {
    const filePath = path.join(process.cwd(), 'public/uploads', entry.path);
    assert.ok(fs.existsSync(filePath), `Missing optimized upload: ${entry.path}`);
    const actualHash = createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
    assert.equal(actualHash, entry.optimized, `Hash mismatch for ${entry.path}`);
  }

  // `npm run verify` runs tests BEFORE the Vite build, so dist/ legitimately
  // doesn't exist on a clean CI runner. Only assert the served-asset headers
  // when a built dist/ is present (local post-build runs still cover it).
  const distIndex = path.join(process.cwd(), 'dist', 'index.html');
  if (!fs.existsSync(distIndex)) {
    t.diagnostic('dist/ not built yet (verify runs tests before build); skipping served-asset check');
    return;
  }

  const server = createApp({ store: {}, serveStatic: true }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;

  // Vite-built storefront assets are immutable-cached (no dumped bundles).
  const idx = await (await fetch(`${base}/en`)).text();
  const asset = idx.match(/\/assets\/[A-Za-z0-9_-]+\.js/)?.[0];
  assert.ok(asset, 'storefront shell should reference a Vite asset');
  const jsRes = await fetch(`${base}${asset}`);
  assert.equal(jsRes.status, 200);
  assert.equal(jsRes.headers.get('cache-control'), 'public, max-age=31536000, immutable');
});
