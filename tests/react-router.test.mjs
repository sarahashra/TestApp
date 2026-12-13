import assert from 'node:assert/strict';
import test from 'node:test';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nisa-router-'));
execSync(
  `npx tsc src/router.ts --outDir ${tmp} --module esnext --target es2022 --moduleResolution bundler --skipLibCheck`,
  { cwd: process.cwd(), stdio: 'pipe' }
);
globalThis.localStorage = {
  _m: new Map([['nisa_locale', '"ar"']]),
  getItem(k) { return this._m.get(k) ?? null; },
  setItem(k, v) { this._m.set(k, v); },
};
const { parsePath, buildPath, withLang, parseCatalogQuery, buildCatalogQuery } = await import(
  pathToFileURL(path.join(tmp, 'router.js')).href
);

test('bare / resolves to stored-lang home', () => {
  assert.deepEqual(parsePath('/'), { view: 'home', lang: 'ar' });
});

test('locale prefix routes parse', () => {
  assert.deepEqual(parsePath('/en'), { view: 'home', lang: 'en' });
  assert.equal(parsePath('/ar/catalog', '?sort=PRICE_ASC').view, 'catalog');
  assert.equal(parsePath('/ar/catalog', '?sort=PRICE_ASC').lang, 'ar');
  assert.equal(parsePath('/en/checkout').view, 'checkout');
  assert.equal(parsePath('/en/cart').view, 'cart');
  assert.equal(parsePath('/en/track-order').view, 'track-order');
  assert.equal(parsePath('/en/contact').view, 'contact');
  assert.equal(parsePath('/en/coming-soon').view, 'coming-soon');
});

test('product slug incl Arabic + color query', () => {
  const r = parsePath('/ar/product/%D9%81%D8%B3%D8%AA%D8%A7%D9%86', '?color=Black');
  assert.equal(r.view, 'product');
  assert.equal(r.idOrSlug, 'فستان');
  assert.equal(r.color, 'Black');
  assert.equal(buildPath(r), '/ar/product/%D9%81%D8%B3%D8%AA%D8%A7%D9%86?color=Black');
});

test('account children + guarded ids', () => {
  assert.deepEqual(parsePath('/en/account/login'), { view: 'account', lang: 'en', page: 'login' });
  assert.deepEqual(parsePath('/en/account/orders/abc'), { view: 'account', lang: 'en', page: 'order-detail', id: 'abc' });
  assert.deepEqual(parsePath('/en/account/orders/abc/refund'), { view: 'account', lang: 'en', page: 'order-refund', id: 'abc' });
  assert.deepEqual(parsePath('/en/account/wishlist'), { view: 'account', lang: 'en', page: 'wishlist' });
  assert.equal(buildPath({ view: 'account', lang: 'ar', page: 'wishlist' }), '/ar/account/wishlist');
  assert.equal(buildPath({ view: 'account', lang: 'en', page: 'loyalty' }), '/en/account/loyalty');
});

test('legacy root reset/verify redirects carry stored lang', () => {
  assert.equal(parsePath('/reset-password').page, 'reset-password');
  assert.equal(parsePath('/verify-email').page, 'verify-email');
});

test('unknown lang falls back; unknown view is not-found', () => {
  assert.equal(parsePath('/fr/catalog').view, 'catalog');
  assert.equal(parsePath('/en/nope').view, 'not-found');
  assert.equal(parsePath('/en/account/nope').view, 'not-found');
});

test('catalog query round-trips, omitting defaults', () => {
  const q = parseCatalogQuery(new URLSearchParams('category=miras&search=dress&color=Black&minPrice=100&availability=inStock&newArrival=true&minRating=4&sort=PRICE_ASC&page=2'));
  assert.deepEqual(q, { category: 'miras', search: 'dress', color: 'Black', minPrice: 100, availability: 'inStock', newArrival: true, minRating: 4, sort: 'PRICE_ASC', page: 2 });
  const built = buildCatalogQuery(q);
  assert.match(built, /category=miras/);
  assert.match(built, /page=2/);
  assert.equal(buildCatalogQuery({}), '');
  assert.equal(buildCatalogQuery({ sort: 'CREATED_DESC', page: 1, availability: 'all' }), '');
});

test('withLang swaps/prefixes preserving rest', () => {
  assert.equal(withLang('/en/catalog', 'ar'), '/ar/catalog');
  assert.equal(withLang('/catalog', 'ar'), '/ar/catalog');
  assert.equal(withLang('/', 'ar'), '/ar');
});
