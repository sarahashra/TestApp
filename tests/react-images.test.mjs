import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';

// responsiveImage.ts imports a JSON manifest that Node ESM can't load
// without import attributes, so exercise the pure URL helpers by
// evaluating the source's helper section directly.
const src = fs.readFileSync('src/utils/responsiveImage.ts', 'utf8');
const start = src.indexOf('export function withWidth');
const end = src.indexOf('const preloaded');
assert.ok(start > 0 && end > start, 'helper section not found');
const helpers = src.slice(start, end)
  .replace(/export function withWidth\(url: string \| undefined, width: number\): string/g, 'function withWidth(url, width)')
  .replace(/export function thumbnailUrl\(url: string \| undefined\): string/g, 'function thumbnailUrl(url)')
  .replace(/export function sharpUrl\(url: string \| undefined\): string/g, 'function sharpUrl(url)');
const { withWidth, thumbnailUrl, sharpUrl } = new Function(`${helpers}; return { withWidth, thumbnailUrl, sharpUrl };`)();

test('withWidth appends ?w= to uploads images', () => {
  assert.equal(withWidth('/uploads/products/a.webp', 400), '/uploads/products/a.webp?w=400');
  assert.equal(withWidth('/uploads/products/a.jpg', 800), '/uploads/products/a.jpg?w=800');
});

test('withWidth rewrites existing ?w= instead of stacking', () => {
  assert.equal(withWidth('/uploads/products/a.webp?w=800', 400), '/uploads/products/a.webp?w=400');
  assert.equal(withWidth('/uploads/products/a.webp?x=1&w=800', 400), '/uploads/products/a.webp?x=1&w=400');
});

test('withWidth leaves external + non-image URLs alone', () => {
  assert.equal(withWidth('https://cdn.example.com/a.webp', 400), 'https://cdn.example.com/a.webp');
  assert.equal(withWidth('/uploads/files/doc.pdf', 400), '/uploads/files/doc.pdf');
  assert.equal(withWidth('', 400), '');
  assert.equal(withWidth(undefined, 400), '');
});

test('thumbnail is 400w, sharp is 800w (detail stays sharp)', () => {
  const u = '/uploads/products/product-1.webp?w=800';
  assert.equal(thumbnailUrl(u), '/uploads/products/product-1.webp?w=400');
  assert.equal(sharpUrl(u), '/uploads/products/product-1.webp?w=800');
});

test('ProductCard never uses lazy loading (all images eager/first-paint)', () => {
  const card = fs.readFileSync('src/components/ProductCard.tsx', 'utf8');
  assert.ok(!card.includes('loading="lazy"'), 'card must not lazy-load');
  assert.ok(card.includes('loading="eager"'), 'card thumbnails must be eager');
  assert.ok(card.includes('thumbnailUrl'), 'card must paint the ?w=400 thumbnail first');
  assert.ok(card.includes('preloadImages'), 'card must background-preload variants');
  assert.ok(!card.includes('IntersectionObserver'), 'card must not wait for scroll');
});
