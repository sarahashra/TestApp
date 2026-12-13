import assert from 'node:assert/strict';
import test from 'node:test';

// normalize.ts is TS + imports types only at runtime-free level (type imports
// are erased). Compile it in isolation with tsc to a temp dir for testing.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nisa-norm-'));
execSync(
  `npx tsc src/api/normalize.ts --outDir ${tmp} --module esnext --target es2022 --moduleResolution bundler --skipLibCheck`,
  { cwd: process.cwd(), stdio: 'pipe' }
);
const { normalizeProduct, normalizeProducts, normalizeSocialLinks, normalizeStoreData } =
  await import(pathToFileURL(path.join(tmp, 'api/normalize.js')).href);
const rawStore = JSON.parse(fs.readFileSync('src/data/store.json', 'utf8'));

const LIVE_PRODUCT = {
  _id: 'p1',
  name: { en: 'Deniz Dress', ar: 'فستان دينيز' },
  slug: { en: 'deniz-dress', ar: 'فستان-دينيز' },
  description: { en: '<p>Hello</p>', ar: '<p>مرحبا</p>' },
  details: { en: '<ul><li>Fabric</li></ul>', ar: '' },
  washingTips: { en: '<ul><li>Wash</li></ul>', ar: '' },
  category: { _id: 'c1', name: { en: 'End of season', ar: 'نهاية الموسم' } },
  price: 2100,
  discountPrice: 1953,
  discountPercent: 7,
  media: {
    default: { type: 'image', url: '/uploads/products/a.webp' },
    hover: { type: 'image', url: '/uploads/products/b.webp' },
  },
  colors: ['Black', 'Navy Blue'],
  colorMedia: {
    Black: {
      default: { type: 'image', url: '/uploads/products/black.webp' },
      hover: { type: 'image', url: '/uploads/products/black-hover.webp' },
    },
  },
  availability: {
    colors: [
      { color: 'Black', available: true, outOfStock: false, imageUrl: '/uploads/products/black.webp' },
      { color: 'Navy Blue', available: false, outOfStock: true, imageUrl: '' },
    ],
    variants: [{ color: 'Black', size: 'S/M', stock: 3, outOfStock: false }],
  },
  sizes: ['S/M', 'L/XL'],
  variants: [{ color: 'Black', size: 'S/M', stock: 3, outOfStock: false }],
  stock: 11,
  isNewArrival: false,
  averageRating: null,
  ratingCount: 0,
  deliveredBuyerCount: 4,
  images: ['/uploads/products/a.webp'],
  imagesMobile: [''],
  imageColors: ['Black'],
};

test('normalizeProduct maps live string[] colors via availability/colorMedia', () => {
  const p = normalizeProduct(LIVE_PRODUCT);
  assert.equal(p.id, 'p1');
  assert.deepEqual(p.colors.map((c) => c.color), ['Black', 'Navy Blue']);
  assert.equal(p.colors[0].imageUrl, '/uploads/products/black.webp');
  assert.equal(p.colors[1].outOfStock, true);
  assert.equal(p.defaultImage, '/uploads/products/a.webp');
  assert.equal(p.hoverImage, '/uploads/products/b.webp');
  assert.equal(p.categoryId, 'c1');
  assert.equal(p.categoryName.en, 'End of season');
  assert.equal(p.discountPrice, 1953);
  assert.equal(p.averageRating, null);
});

test('normalizeProduct tolerates fallback object colors (no crash)', () => {
  const fb = rawStore.products[0];
  const p = normalizeProduct(fb);
  assert.equal(p.id, fb.id);
  assert.ok(Array.isArray(p.colors));
  assert.equal(p.colors[0].color, fb.colors[0].color);
  assert.equal(typeof p.colors[0].imageUrl, 'string');
});

test('normalizeProducts filters id-less rows', () => {
  const list = normalizeProducts([LIVE_PRODUCT, { name: { en: 'x' } }]);
  assert.equal(list.length, 1);
});

test('normalizeSocialLinks cleans telegram/whatsapp and drops empties', () => {
  const out = normalizeSocialLinks({
    telegram: '@nisa',
    whatsapp: '+20 101-800-886',
    facebook: '',
    instagram: 'https://instagram.com/nisa',
  });
  assert.equal(out.telegram, 'https://t.me/nisa');
  assert.equal(out.whatsapp, 'https://wa.me/20101800886');
  assert.equal(out.facebook, undefined);
  assert.equal(out.instagram, 'https://instagram.com/nisa');
});

test('normalizeStoreData keeps hero enabled filtering + ids', () => {
  const fallback = { ...rawStore, products: rawStore.products.map(normalizeProduct) };
  const data = normalizeStoreData({
    home: {
      store: { storeName: { en: 'Nisa', ar: 'نيسا' }, announcementBar: { enabled: true, text: { en: 'Sale', ar: 'تخفيض' }, backgroundColor: '#000' } },
      hero: {
        sections: [
          { image: '/a.jpg', title: { en: 'A', ar: 'أ' }, subtitle: { en: 'S', ar: 'س' }, ctaLabel: { en: 'Go', ar: 'اذهب' }, ctaUrl: '/en/catalog?category=miras', enabled: true },
          { image: '/b.jpg', title: { en: 'B', ar: 'ب' }, subtitle: { en: 'S', ar: 'س' }, ctaLabel: { en: 'Go', ar: 'اذهب' }, enabled: false },
        ],
      },
      homeCollections: [],
      promoBanner: { enabled: false },
      newArrivals: [{ _id: 'p1' }],
      bestSellers: [{ id: 'p2' }],
      promoBannerProducts: [],
      feedbacks: [],
    },
    categories: [{ _id: 'c1', slug: 'sale', name: { en: 'Sale', ar: 'تخفيض' }, comingSoon: true }],
    products: [LIVE_PRODUCT],
    fallback,
  });
  assert.equal(data.heroSlides.length, 1);
  assert.equal(data.heroSlides[0].ctaCategory, 'miras');
  assert.deepEqual(data.newArrivalIds, ['p1']);
  assert.deepEqual(data.bestSellerIds, ['p2']);
  assert.equal(data.categories[0].comingSoon, true);
  assert.equal(data.products.length, 1);
});
