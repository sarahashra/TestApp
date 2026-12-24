import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { discountAmount, evaluateDiscount, findDiscount } from './discount-codes.mjs';
import { loyaltyCoupon, redeemLoyaltyCoupon } from './loyalty.mjs';
import { homeFeedback, listProductFeedback, publicProductFeedback, ratingSummary } from './product-feedback.mjs';
import { contentSlugs, readHomeFeatures, readStoreSettings, signupEligible } from './store-settings.mjs';
import { notifyStore } from './store-notifications.mjs';
import { sendMetaCapiEvent } from './meta-capi.mjs';

function loadStoreSeed() {
  const candidates = [
    path.resolve(process.cwd(), 'server/data/store-seed.json'),
    process.env.LAMBDA_TASK_ROOT
      ? path.join(process.env.LAMBDA_TASK_ROOT, 'server/data/store-seed.json')
      : '',
  ].filter(Boolean);
  const resolved = candidates.find(p => fs.existsSync(p));
  return resolved ? JSON.parse(fs.readFileSync(resolved, 'utf8')) : {};
}

const seed = loadStoreSeed();
export const defaultHome = seed.home || {};
export const defaultContent = seed.pages || {};
const seedCategories = new Map((seed.categories || []).map(c => [c._id || c.id, c]));
const seedProducts = new Map((seed.products || []).map(p => [p._id || p.id, p]));

const colorKey = value => String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/[\s_-]+/g, ' ');
const sizeKey = value => String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

const COLOR_FAMILIES = [
  { value: 'black', labelEn: 'Black', labelAr: 'أسود', hex: '#141414', match: /(black)/i },
  { value: 'white', labelEn: 'White', labelAr: 'أبيض', hex: '#f7f5f0', match: /(white|ivory)/i },
  { value: 'beige', labelEn: 'Beige', labelAr: 'بيج', hex: '#d8c6ae', match: /(beige|greige|cream|sand|oat)/i },
  { value: 'brown', labelEn: 'Brown', labelAr: 'بني', hex: '#5c3d2e', match: /(brown|chocolate|mocha|havana|camel|coffee|tan)/i },
  { value: 'grey', labelEn: 'Grey', labelAr: 'رمادي', hex: '#7d8085', match: /(grey|gray|charcoal|silver)/i },
  { value: 'green', labelEn: 'Green', labelAr: 'أخضر', hex: '#536b48', match: /(green|olive|mint|kiwi|sage|emerald|forest|army)/i },
  { value: 'blue', labelEn: 'Blue', labelAr: 'أزرق', hex: '#223a5e', match: /(blue|navy|denim|teal|indigo)/i },
  { value: 'burgundy', labelEn: 'Burgundy', labelAr: 'نبيتي', hex: '#6b1d2f', match: /(burgundy|wine|maroon|red|crimson)/i },
  { value: 'purple', labelEn: 'Lavender', labelAr: 'موف', hex: '#9b89b3', match: /(lavander|lavender|purple|lilac|plum|mauve)/i },
  { value: 'yellow', labelEn: 'Yellow', labelAr: 'أصفر', hex: '#e5cf73', match: /(yellow|mustard|gold)/i },
  { value: 'pink', labelEn: 'Pink', labelAr: 'وردي', hex: '#d99aa5', match: /(pink|rose|blush|coral)/i },
];

function resolveColorFamily(value) {
  const key = colorKey(value);
  if (!key) return null;
  const found = COLOR_FAMILIES.find(f => f.value === key || f.match.test(key));
  return found || { value: key, labelEn: String(value).trim(), labelAr: String(value).trim(), hex: '#9aa4ad' };
}

function formatSizeLabel(value) {
  const k = sizeKey(value);
  if (k === 'onesize') return 'One Size';
  if (k === 'plussize') return 'Plus Size';
  if (k === 'regularsize') return 'Regular Size';
  if (k === 'sm') return 'S/M';
  if (k === 'lxl') return 'L/XL';
  return String(value || '').trim();
}

function productForStorefront(product, selectedColor) {
  const original = seedProducts.get(product.id) || {};
  const colorsByKey = new Map();
  for (const entry of product.colors) {
    const value = typeof entry === 'string' ? entry : entry.color;
    const key = colorKey(value);
    if (key && !colorsByKey.has(key)) colorsByKey.set(key, { ...entry, color: value.trim() });
  }
  const colors = [...colorsByKey.values()];
  const colorMedia = Object.create(null);
  const photosByColor = new Map(colors.map(({ color }) => [color, []]));
  const photos = [];
  const seen = new Set();
  for (const [index, url] of (original.images ?? []).entries()) {
    if (!url || seen.has(url)) continue;
    seen.add(url);
    let label = original.imageColors?.[index];
    if (product.slug.en === 'thea-chemise' && !colorsByKey.has('beige') && colorKey(label) === 'beige') {
      label = 'Off White';
    }
    if (!label && colors.length === 1) label = colors[0].color;
    const color = colorsByKey.get(colorKey(label))?.color ?? '';
    const photo = { url, urlMobile: original.imagesMobile?.[index] || '', color };
    photos.push(photo);
    photosByColor.get(color)?.push(photo);
  }
  const asMedia = ({ url, urlMobile }) => ({ type: 'image', url, ...(urlMobile ? { urlMobile } : {}) });
  for (const { color, imageUrl } of colors) {
    const group = photosByColor.get(color);
    if (imageUrl && !seen.has(imageUrl)) {
      const photo = { url: imageUrl, urlMobile: '', color };
      group.unshift(photo);
      photos.push(photo);
      seen.add(imageUrl);
    }
    if (group.length) {
      colorMedia[color] = { default: asMedia(group[0]), ...(group[1] ? { hover: asMedia(group[1]) } : {}) };
    }
  }
  const hasDiscount =
    product.discountPrice != null &&
    product.discountPrice < product.price &&
    product.price > 0;
  const result = {
    ...original, ...product,
    sizePrices: [],
    discountPercent: hasDiscount ? Math.round((1 - product.discountPrice / product.price) * 100) : 0,
    media: { ...original.media, ...product.media },
    colors: colors.map(({ color }) => color),
    colorMedia,
    availability: {
      ...original.availability, ...product.availability, colors: colors.map(entry => {
        const imageUrl = colorMedia[entry.color]?.default.url;
        return { ...entry, imageUrl: imageUrl ?? '', hasImage: Boolean(imageUrl) };
      })
    },
    deliveredBuyerCount: original.deliveredBuyerCount || 0,
  };
  const selected = colorsByKey.get(colorKey(selectedColor))?.color;
  const gallery = selected ? photosByColor.get(selected) : photos;
  if (selected) {
    result.media = colorMedia[selected] ?? {};
    result.videos = [];
  }
  return {
    ...result, images: gallery.map(photo => photo.url), imagesMobile: gallery.map(photo => photo.urlMobile),
    imageColors: gallery.map(photo => photo.color)
  };
}
const normalized = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const originalSlug = value => String(value || '').toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-');

const IMAGE_VARIANT_RE = /-\d+w\.webp$/i;
const IMAGE_EXT_RE = /\.(?:webp|jpe?g|png|gif|avif)$/i;
export const DESKTOP_IMAGE_WIDTHS = [
  ['/uploads/hero/', 1024],
  ['/uploads/promo/', 1024],
  ['/uploads/feedback/', 400],
  ['/uploads/products/', 800],
  ['/uploads/collections/', 800],
];
export const MOBILE_IMAGE_WIDTHS = [
  ['/uploads/hero/', 640],
  ['/uploads/promo/', 640],
  ['/uploads/feedback/', 400],
  ['/uploads/products/', 400],
  ['/uploads/collections/', 400],
];

// Point storefront images at the pre-generated WebP variant that matches
// their display size. The query also gives Cloudflare a distinct cache key,
// so it can store the small variant instead of the full-size original.
export function responsiveImageUrl(value, widths = DESKTOP_IMAGE_WIDTHS) {
  if (typeof value !== 'string' || !value.startsWith('/uploads/')) return value;
  if (IMAGE_VARIANT_RE.test(value) || /[?&]w=\d+/.test(value)) return value;
  const pathname = value.split('?')[0];
  if (!IMAGE_EXT_RE.test(pathname)) return value;
  const match = widths.find(([prefix]) => pathname.startsWith(prefix));
  return match ? `${value}${value.includes('?') ? '&' : '?'}w=${match[1]}` : value;
}

function normalizeStorefrontValue(value, widths) {
  if (typeof value === 'string') {
    const localized = value.includes('https://www.nisamodestwear.com/en')
      ? value.replaceAll('https://www.nisamodestwear.com/en', '/en')
      : value;
    return responsiveImageUrl(localized, widths);
  }
  if (Array.isArray(value)) return value.map(item => normalizeStorefrontValue(item, widths));
  if (value && typeof value === 'object' && (value.constructor === Object || value.constructor === undefined)) {
    const result = {};
    for (const [key, item] of Object.entries(value)) result[key] = normalizeStorefrontValue(item, widths);
    return result;
  }
  return value;
}

export function createStorefront({ store, requireAdmin, getCustomer = () => null }) {
  const router = express.Router();
  const withRating = (product, rows) => {
    const summary = ratingSummary(rows.filter(row => row.productId === product.id && row.approved));
    return { ...product, averageRating: summary.totalReviews ? summary.averageRating : null, ratingCount: summary.totalReviews };
  };
  const applyCustomOverrides = (product, formatted) => {
    const customImages = store.getSetting('productImages', {});
    const customMeta = store.getSetting('productMeta', {});
    const override = customImages[product.id];
    const meta = customMeta[product.id] || {};
    const next = { ...formatted };
    if (Array.isArray(override) && override.length > 0) {
      const defUrl = product.defaultImage || override[0];
      const hovUrl = product.hoverImage || override[1];
      next.images = override;
      const effectiveImageColors = Array.isArray(meta.imageColors) && meta.imageColors.length
        ? meta.imageColors
        : next.imageColors;
      if (Array.isArray(meta.imageColors) && meta.imageColors.length) next.imageColors = meta.imageColors;
      next.defaultImage = defUrl;
      next.hoverImage = hovUrl || '';
      next.media = {
        default: { type: 'image', url: defUrl },
        ...(hovUrl ? { hover: { type: 'image', url: hovUrl } } : {}),
      };
      if (Array.isArray(next.availability?.colors) && Array.isArray(effectiveImageColors)) {
        const nextColorMedia = { ...(next.colorMedia || {}) };
        const updatedAvailColors = next.availability.colors.map((entry) => {
          const key = colorKey(entry.color);
          const group = override.filter((_, idx) => colorKey(effectiveImageColors[idx]) === key);
          if (group.length > 0) {
            nextColorMedia[entry.color] = {
              default: { type: 'image', url: group[0] },
              ...(group[1] ? { hover: { type: 'image', url: group[1] } } : {}),
            };
            return { ...entry, imageUrl: group[0], hasImage: true };
          }
          return entry;
        });
        next.colorMedia = nextColorMedia;
        next.availability = { ...next.availability, colors: updatedAvailColors };
      }
    }
    if (Array.isArray(meta.videos)) next.videos = meta.videos;
    if (meta.vendor !== undefined) next.vendor = meta.vendor;
    if (meta.preOrderEnabled !== undefined) next.preOrderEnabled = Boolean(meta.preOrderEnabled);
    if (meta.preOrderNote !== undefined) next.preOrderNote = meta.preOrderNote;
    return next;
  };
  const products = () => {
    const rows = listProductFeedback(store);
    const order = store.getSetting('productOrder', []);
    const list = store.listProducts({ activeOnly: true }).map(product =>
      applyCustomOverrides(product, productForStorefront(withRating(product, rows)))
    );
    if (Array.isArray(order) && order.length > 0) {
      const rank = new Map(order.map((id, idx) => [id, idx]));
      list.sort((a, b) => (rank.get(a._id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b._id) ?? Number.MAX_SAFE_INTEGER));
    }
    return list;
  };
  router.use((req, res, next) => {
    if (req.path.startsWith('/admin/delivery/')) return next();
    if (req.path.startsWith('/admin')) return next('router');
    const json = res.json.bind(res);
    // Card/list views can use the small mobile variants; a product detail
    // gallery keeps the 800w image so zoomed product photos stay sharp.
    const mobileCards = req.query._m === '1' && !/^\/products\/[^/]+\/?$/.test(req.path);
    res.json = data => json(normalizeStorefrontValue(data, mobileCards ? MOBILE_IMAGE_WIDTHS : DESKTOP_IMAGE_WIDTHS));
    next();
  });
  router.get(['/store/settings', '/settings'], (_req, res) => res.json({ success: true, data: { settings: readStoreSettings(store) } }));
  router.get('/store/page/:slug', (req, res) => {
    const page = store.getPage?.(req.params.slug) ?? defaultContent[req.params.slug];
    if (!page) return res.status(404).json({ success: false, message: 'Page not found.' });
    return res.json({
      success: true, data: {
        page: {
          slug: page.slug,
          title: page.title ?? { en: page.title_en, ar: page.title_ar },
          content: page.content ?? { en: page.content_en, ar: page.content_ar },
        }
      }
    });
  });
  router.get('/categories', (_req, res) => {
    const meta = store.getSetting('categoryMeta', {});
    res.json({
      success: true, data: {
        categories: store.listCategories({ visibleOnly: true }).map(c => {
          const original = seedCategories.get(c._id);
          return { ...c, slug: original?.slug ?? c.slug, comingSoon: Boolean(meta[c.id]?.comingSoon) };
        })
      }
    });
  });

  router.get('/store/home', (_req, res) => {
    const byId = new Map(products().map(p => [p._id, p]));
    const pick = key => store.getSetting(key, []).map(id => byId.get(id)).filter(Boolean);
    const settings = readStoreSettings(store);
    const hero = store.getSetting('hero', defaultHome.hero);
    const features = readHomeFeatures(store, {
      bestSellersEnabled: defaultHome.bestSellersEnabled, bestSellersLimit: defaultHome.bestSellersLimit,
      feedbackSectionEnabled: defaultHome.feedbackSectionEnabled, feedbackDisplayLimit: defaultHome.feedbackDisplayLimit
    });
    const sales = new Map();
    for (const order of store.listOrders?.() ?? []) {
      if (!['confirmed', 'shipped', 'delivered'].includes(order.status)) continue;
      for (const line of order.items ?? []) if (byId.has(line.productId)) sales.set(line.productId, (sales.get(line.productId) || 0) + Number(line.quantity || 0));
    }
    const best = sales.size ? [...sales].sort((a, b) => b[1] - a[1]).map(([id]) => byId.get(id)) : pick('bestSellerIds');
    const feedbacks = homeFeedback(store);
    res.json({
      success: true, data: {
        home: {
          ...defaultHome, ...features,
          store: { ...defaultHome.store, ...settings }, announcementBar: settings.announcementBar ?? defaultHome.announcementBar,
          hero, heroEnabled: Array.isArray(hero.sections) ? hero.sections.some(block => block.enabled !== false) : defaultHome.heroEnabled,
          homeCollections: store.getSetting('homeCollections', defaultHome.homeCollections),
          promoBanner: store.getSetting('promoBanner', defaultHome.promoBanner),
          newArrivals: pick('newArrivalIds'), bestSellers: features.bestSellersEnabled ? best.slice(0, features.bestSellersLimit) : [],
          promoBannerProducts: pick('promoProductIds'),
          feedbacks: features.feedbackSectionEnabled ? feedbacks : [], feedbackDisplayLimit: features.feedbackDisplayLimit || feedbacks.length,
        }
      }
    });
  });
  router.get('/products/filters/sort', (_req, res) => res.json(seed.sortOptions || { success: true, data: [] }));
  router.get('/products/filters/colors', (_req, res) => {
    const counts = new Map();
    for (const product of products()) {
      const seenFamilies = new Set();
      for (const color of product.colors) {
        const fam = resolveColorFamily(color);
        if (!fam || seenFamilies.has(fam.value)) continue;
        seenFamilies.add(fam.value);
        if (!counts.has(fam.value)) {
          counts.set(fam.value, {
            value: `family:${fam.value}`,
            labelEn: fam.labelEn,
            labelAr: fam.labelAr,
            hex: fam.hex,
            productCount: 0,
          });
        }
        counts.get(fam.value).productCount++;
      }
    }
    const order = new Map(COLOR_FAMILIES.map((f, idx) => [f.value, idx]));
    const sorted = [...counts.values()].sort(
      (a, b) =>
        (order.get(a.value.replace(/^family:/, '')) ?? 999) - (order.get(b.value.replace(/^family:/, '')) ?? 999) ||
        a.labelEn.localeCompare(b.labelEn)
    );
    res.json({ success: true, data: sorted });
  });
  router.get('/products/filters/sizes', (_req, res) => {
    const counts = new Map();
    for (const product of products()) {
      const seenSizes = new Set();
      for (const rawSize of product.sizes || []) {
        const key = sizeKey(rawSize);
        if (!key || seenSizes.has(key)) continue;
        seenSizes.add(key);
        if (!counts.has(key)) {
          counts.set(key, { value: key, label: formatSizeLabel(rawSize), productCount: 0 });
        }
        counts.get(key).productCount++;
      }
    }
    res.json({ success: true, data: [...counts.values()] });
  });
  router.get('/products/filters/price', (_req, res) => {
    const prices = products()
      .map(p => p.discountPrice ?? p.price)
      .filter(v => typeof v === 'number' && Number.isFinite(v) && v >= 0);
    const minPrice = prices.length ? Math.min(...prices) : 0;
    const maxPrice = prices.length ? Math.max(...prices) : 0;
    res.json({ success: true, data: { minPrice, maxPrice } });
  });
  router.get('/products', (req, res) => {
    const q = req.query;
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(q.limit) || 24));
    let items = products();
    let hasCustomOrder = Array.isArray(store.getSetting('productOrder', [])) && store.getSetting('productOrder', []).length > 0;
    if (q.category) {
      const term = String(q.category).split(/[?&]/)[0].trim();
      const normTerm = normalized(term);
      const matched = store.listCategories().filter(c => {
        const normName = normalized(c.name.en);
        return (
          c.id === term ||
          c.slug === term ||
          originalSlug(c.name.en) === term ||
          normName === normTerm ||
          ((normTerm.includes('rzgr') || normTerm.includes('ruzgar')) && normName.includes('ruzgar')) ||
          ((normTerm.includes('dou') || normTerm.includes('dogus')) && normName.includes('dogus')) ||
          (normTerm.includes('miras') && normName.includes('miras')) ||
          (normTerm.includes('toprak') && normName.includes('toprak'))
        );
      });
      const categoryIds = new Set(matched.map(c => c.id));
      const extraCats = store.getSetting('productCategories', {});
      items = items.filter(p => categoryIds.has(p.categoryId) ||
        (Array.isArray(extraCats[p.id]) && extraCats[p.id].some(id => categoryIds.has(id))));
      if (matched[0] && (!q.sort || q.sort === 'CREATED_DESC')) {
        const catOrder = store.getSetting('categoryProductOrder', {})[matched[0].id];
        if (Array.isArray(catOrder) && catOrder.length > 0) {
          const rank = new Map(catOrder.map((id, idx) => [id, idx]));
          items.sort((a, b) => (rank.get(a._id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b._id) ?? Number.MAX_SAFE_INTEGER));
          hasCustomOrder = true;
        }
      }
    }
    if (q.search) { const term = String(q.search).toLowerCase(); items = items.filter(p => `${p.name.en} ${p.name.ar} ${p.categoryName.en}`.toLowerCase().includes(term)); }
    if (q.slug) items = items.filter(p => p.slug?.en === q.slug || p.slug?.ar === q.slug);
    const isColorInStock = (p, color) => {
      if (p.stock <= 0) return false;
      const avail = p.colorAvailability?.[color];
      if (avail && (avail.outOfStock || avail.available === false)) return false;
      const colorVariants = (p.variants || []).filter(v => colorKey(v.color) === colorKey(color));
      if (colorVariants.length > 0) return colorVariants.some(v => !v.outOfStock && v.stock > 0);
      return true;
    };
    if (['inStock', 'in_stock'].includes(q.availability)) {
      items = items.filter(p => {
        if (p.stock <= 0) return false;
        if (q.color) {
          const isFamily = String(q.color).startsWith('family:');
          const rawColor = isFamily ? String(q.color).slice(7) : String(q.color);
          const targetFam = isFamily ? resolveColorFamily(rawColor)?.value : null;
          const targetKey = colorKey(rawColor);
          const matchingColors = p.colors.filter(c =>
            isFamily ? resolveColorFamily(c)?.value === targetFam : colorKey(c) === targetKey
          );
          return matchingColors.some(c => isColorInStock(p, c));
        }
        return true;
      });
    }
    if (q.availability === 'outOfStock') {
      items = items.filter(p => {
        if (q.color) {
          const isFamily = String(q.color).startsWith('family:');
          const rawColor = isFamily ? String(q.color).slice(7) : String(q.color);
          const targetFam = isFamily ? resolveColorFamily(rawColor)?.value : null;
          const targetKey = colorKey(rawColor);
          const matchingColors = p.colors.filter(c =>
            isFamily ? resolveColorFamily(c)?.value === targetFam : colorKey(c) === targetKey
          );
          return matchingColors.some(c => !isColorInStock(p, c));
        }
        if (p.stock <= 0) return true;
        if (p.colors.length > 0 && p.colors.every(c => !isColorInStock(p, c))) return true;
        return false;
      });
    }
    if (q.newArrival === 'true') items = items.filter(p => p.isNewArrival);
    if (q.newArrival === 'false') items = items.filter(p => !p.isNewArrival);
    if (q.minPrice !== undefined && q.minPrice !== '' && Number.isFinite(Number(q.minPrice))) {
      const min = Number(q.minPrice);
      items = items.filter(p => (p.discountPrice ?? p.price) >= min);
    }
    if (q.maxPrice !== undefined && q.maxPrice !== '' && Number.isFinite(Number(q.maxPrice))) {
      const max = Number(q.maxPrice);
      items = items.filter(p => (p.discountPrice ?? p.price) <= max);
    }
    if (q.minRating) items = items.filter(p => (p.averageRating || 0) >= Number(q.minRating));
    if (q.color) {
      const isFamily = String(q.color).startsWith('family:');
      const rawColor = isFamily ? String(q.color).slice(7) : String(q.color);
      const targetFam = isFamily ? resolveColorFamily(rawColor)?.value : null;
      const targetKey = colorKey(rawColor);
      items = items.filter(p =>
        p.colors.some(c => (isFamily ? resolveColorFamily(c)?.value === targetFam : colorKey(c) === targetKey))
      );
    }
    if (q.size) {
      const targetSize = sizeKey(q.size);
      items = items.filter(p => (p.sizes || []).some(s => sizeKey(s) === targetSize));
    }
    const sorters = {
      PRICE_ASC: (a, b) => (a.discountPrice ?? a.price) - (b.discountPrice ?? b.price),
      PRICE_DESC: (a, b) => (b.discountPrice ?? b.price) - (a.discountPrice ?? a.price),
      TITLE_ASC: (a, b) => a.name.en.localeCompare(b.name.en),
      TITLE_DESC: (a, b) => b.name.en.localeCompare(a.name.en),
      BEST_SELLING: (a, b) => (b.soldQty || b.deliveredBuyerCount || 0) - (a.soldQty || a.deliveredBuyerCount || 0),
      CREATED_DESC: (a, b) => b.createdAt.localeCompare(a.createdAt),
    };
    if (q.sort !== 'MANUAL' && !(hasCustomOrder && (!q.sort || q.sort === 'CREATED_DESC'))) {
      items.sort(sorters[String(q.sort)] || sorters.CREATED_DESC);
    }
    const total = items.length;
    res.json({ success: true, data: items.slice((page - 1) * limit, page * limit), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
  });
  router.get('/products/:id/related', (req, res) => {
    const product = store.getProductByIdOrSlug(req.params.id);
    res.json({ success: true, data: products().filter(p => p.id !== product?.id && p.categoryId === product?.categoryId).slice(0, 8) });
  });
  router.get('/products/:id/feedback/summary', (req, res) => {
    const p = store.getProductByIdOrSlug(req.params.id);
    const rows = listProductFeedback(store).filter(row => p && row.productId === p.id && row.approved);
    res.set('Cache-Control', 'no-store').json({ success: true, data: ratingSummary(rows) });
  });
  router.get('/products/:id/feedback', (req, res) => {
    const p = store.getProductByIdOrSlug(req.params.id);
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const limit = Math.min(50, Math.max(1, Math.floor(Number(req.query.limit)) || 10));
    const rating = Number(req.query.rating);
    const feedback = publicProductFeedback(listProductFeedback(store).filter(row => p && row.productId === p.id && (!rating || row.rating === rating)));
    const newest = (a, b) => b.createdAt.localeCompare(a.createdAt);
    const sorters = {
      oldest: (a, b) => newest(b, a),
      highest: (a, b) => b.rating - a.rating || newest(a, b),
      lowest: (a, b) => a.rating - b.rating || newest(a, b),
      helpful: (a, b) => Number(b.verifiedPurchase) - Number(a.verifiedPurchase) || newest(a, b),
    };
    const total = feedback.length;
    feedback.sort(Object.hasOwn(sorters, req.query.sort) ? sorters[req.query.sort] : newest);
    res.set('Cache-Control', 'no-store').json({
      success: true, data: { feedback: feedback.slice((page - 1) * limit, page * limit) },
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) }
    });
  });
  router.post('/products/:id/viewers/:action', (req, res) => {
    const { enabled, minThreshold } = readStoreSettings(store).liveViewers;
    const product = store.getProductByIdOrSlug(req.params.id);
    const id = req.body?.visitorId;
    if (!product || !['heartbeat', 'leave'].includes(req.params.action) || typeof id !== 'string' || !/^[\w-]{8,100}$/.test(id)) return res.sendStatus(400);
    const key = 'productViewers:' + product.id;
    const now = Date.now();
    const visitor = createHash('sha256').update(id).digest('hex').slice(0, 24);
    const remaining = store.getSetting(key, []).filter(row => row.at >= now - 75000 && row.id !== visitor);
    if (enabled && req.params.action === 'heartbeat') remaining.push({ id: visitor, at: now });
    const visible = enabled ? remaining.slice(-500) : [];
    store.setSetting(key, visible);
    return res.json({ success: true, data: { enabled, count: visible.length, display: visible.length, show: enabled && visible.length >= minThreshold, minThreshold } });
  });
  router.get('/products/:id', (req, res) => {
    const p = store.getProductByIdOrSlug(req.params.id);
    if (!p) return res.status(404).json({ success: false, message: 'Product not found' });
    const formatted = productForStorefront(withRating(p, listProductFeedback(store)), req.query.color);
    const meta = store.getSetting('productMeta', {})[p.id] || {};
    const product = req.query.color
      ? {
          ...formatted,
          ...(meta.preOrderEnabled !== undefined ? { preOrderEnabled: Boolean(meta.preOrderEnabled) } : {}),
          ...(meta.preOrderNote !== undefined ? { preOrderNote: meta.preOrderNote } : {}),
        }
      : applyCustomOverrides(p, formatted);
    res.json({ success: true, data: { product } });
  });
  const deliveryLists = {
    cities: { setting: 'deliveryCities', fee: 'deliveryFee', defaults: seed.cities || [] },
    'shipping-methods': { setting: 'deliveryMethods', fee: 'price', defaults: seed.shippingMethods || [] },
  };
  const deliveryRows = type => {
    const { setting, defaults } = deliveryLists[type];
    return store.getSetting(setting, defaults);
  };
  router.get('/cities', (_req, res) => res.json({ success: true, data: { cities: deliveryRows('cities').filter(row => row.enabled) } }));
  router.get('/shipping-methods', (_req, res) => res.json({ shippingMethods: deliveryRows('shipping-methods').filter(row => row.enabled) }));
  const payments = () => {
    const settings = readStoreSettings(store).payment;
    const result = settings.cod ? [...(seed.paymentMethods || [])] : [];
    if (settings.instapay && settings.instapayNumber) result.push({ id: 'INSTAPAY', name: { en: 'InstaPay', ar: 'إنستاباي' }, instaPayNumber: settings.instapayNumber });
    return result;
  };
  router.get('/payment-methods', (_req, res) => res.json({ success: true, data: { paymentMethods: payments() } }));
  if (requireAdmin) {
    router.get('/admin/delivery/:type', requireAdmin, (req, res) => {
      const type = req.params.type;
      if (!Object.hasOwn(deliveryLists, type)) return res.sendStatus(404);
      res.json({ success: true, data: { rows: deliveryRows(type) } });
    });
    router.put('/admin/delivery/:type/:id', requireAdmin, (req, res) => {
      const type = req.params.type;
      if (!Object.hasOwn(deliveryLists, type)) return res.sendStatus(404);
      const { setting, fee } = deliveryLists[type];
      const rows = deliveryRows(type);
      const { name, description, enabled, amount, estimatedDays, freeShippingThreshold, order } = req.body || {};
      if (typeof name?.en !== 'string' || typeof name?.ar !== 'string' || !name.en.trim() || !name.ar.trim() ||
        typeof enabled !== 'boolean' || !Number.isFinite(amount) || amount < 0) {
        return res.status(400).json({ success: false, message: 'Enter both names and a valid non-negative fee.' });
      }
      const existing = rows.find(row => row._id === req.params.id);
      if (!existing) return res.status(404).json({ success: false, message: 'Delivery option not found.' });
      const updated = {
        ...existing,
        name: { en: name.en.trim(), ar: name.ar.trim() },
        enabled,
        [fee]: amount,
        updatedAt: new Date().toISOString(),
        ...(description && typeof description.en === 'string' && typeof description.ar === 'string'
          ? { description: { en: description.en.trim(), ar: description.ar.trim() } } : {}),
        ...(estimatedDays && Number.isFinite(Number(estimatedDays.min)) && Number.isFinite(Number(estimatedDays.max))
          ? { estimatedDays: { min: Math.max(0, Math.floor(Number(estimatedDays.min))), max: Math.max(0, Math.floor(Number(estimatedDays.max))) } } : {}),
        ...(freeShippingThreshold === null || freeShippingThreshold === '' ? { freeShippingThreshold: null }
          : Number.isFinite(Number(freeShippingThreshold)) && Number(freeShippingThreshold) > 0
            ? { freeShippingThreshold: Number(freeShippingThreshold) } : {}),
        ...(Number.isFinite(Number(order)) ? { order: Math.max(0, Math.floor(Number(order))) } : {}),
      };
      store.setSetting(setting, rows.map(row => row._id === updated._id ? updated : row));
      res.json({ success: true, data: { row: updated } });
    });
    router.post('/admin/delivery/:type', requireAdmin, (req, res) => {
      const type = req.params.type;
      if (!Object.hasOwn(deliveryLists, type)) return res.sendStatus(404);
      const { setting, fee } = deliveryLists[type];
      const rows = deliveryRows(type);
      const { name, description, enabled = true, amount = 0, estimatedDays, freeShippingThreshold, order = 0 } = req.body || {};
      if (typeof name?.en !== 'string' || typeof name?.ar !== 'string' || !name.en.trim() || !name.ar.trim() ||
        typeof enabled !== 'boolean' || !Number.isFinite(Number(amount)) || Number(amount) < 0) {
        return res.status(400).json({ success: false, message: 'Enter both names and a valid non-negative fee.' });
      }
      const now = new Date().toISOString();
      const created = {
        _id: randomUUID().replace(/-/g, '').slice(0, 24),
        name: { en: name.en.trim(), ar: name.ar.trim() },
        description: {
          en: typeof description?.en === 'string' ? description.en.trim() : name.en.trim(),
          ar: typeof description?.ar === 'string' ? description.ar.trim() : name.ar.trim(),
        },
        estimatedDays: {
          min: Math.max(0, Math.floor(Number(estimatedDays?.min ?? 2))),
          max: Math.max(0, Math.floor(Number(estimatedDays?.max ?? 3))),
        },
        [fee]: Number(amount),
        freeShippingThreshold: Number.isFinite(Number(freeShippingThreshold)) && Number(freeShippingThreshold) > 0
          ? Number(freeShippingThreshold) : null,
        enabled,
        order: Number.isFinite(Number(order)) ? Math.max(0, Math.floor(Number(order))) : 0,
        createdAt: now,
        updatedAt: now,
      };
      store.setSetting(setting, [...rows, created]);
      res.status(201).json({ success: true, data: { row: created } });
    });
    router.post('/admin/delivery/:type/bulk', requireAdmin, (req, res) => {
      const type = req.params.type;
      if (!Object.hasOwn(deliveryLists, type)) return res.sendStatus(404);
      const { setting } = deliveryLists[type];
      const { ids, action } = req.body || {};
      if (!Array.isArray(ids) || !ids.length || !['enable', 'disable', 'delete'].includes(action)) {
        return res.status(400).json({ success: false, message: 'Select items and a valid bulk action.' });
      }
      const selected = new Set(ids.map(String));
      const rows = deliveryRows(type);
      const next = action === 'delete'
        ? rows.filter(row => !selected.has(row._id))
        : rows.map(row => selected.has(row._id) ? { ...row, enabled: action === 'enable', updatedAt: new Date().toISOString() } : row);
      store.setSetting(setting, next);
      res.json({ success: true, data: { rows: next } });
    });
    router.delete('/admin/delivery/:type/:id', requireAdmin, (req, res) => {
      const type = req.params.type;
      if (!Object.hasOwn(deliveryLists, type)) return res.sendStatus(404);
      const { setting } = deliveryLists[type];
      const rows = deliveryRows(type);
      const next = rows.filter(row => row._id !== req.params.id);
      if (next.length === rows.length) return res.status(404).json({ success: false, message: 'Delivery option not found.' });
      store.setSetting(setting, next);
      res.json({ success: true, data: { rows: next } });
    });
  }
  router.get('/store/version', (_req, res) => res.json({ success: true, data: { version: 'nisa-storefront-2026-12-16' } }));
  router.get('/store/cookie-consent', (req, res) => {
    const cookie = String(req.headers.cookie || '').match(/(?:^|; )nisa_cookie_preference=([^;]+)/)?.[1];
    res.json({ success: true, data: { consent: cookie || 'unset' } });
  });
  router.put('/store/cookie-consent', (req, res) => {
    const consent = ['all', 'necessary', 'accepted', 'rejected', 'necessary_only'].includes(req.body?.consent) ? req.body.consent : 'necessary';
    res.cookie('nisa_cookie_preference', consent, { maxAge: 365 * 24 * 60 * 60 * 1000, sameSite: 'lax', httpOnly: true });
    res.json({ success: true, data: { consent } });
  });
  router.post('/newsletter/subscribe', async (req, res) => {
    if (!readStoreSettings(store).newsletterEnabled) return res.status(400).json({ success: false, message: 'Newsletter signup is disabled.' });
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ success: false, message: 'Valid email is required' });
    const alreadySubscribed = store.listSubscribers?.().some(row => row.email?.toLowerCase() === email);
    store.addSubscriber(email);
    if (!alreadySubscribed) await notifyStore(store, 'subscribers', 'A customer subscribed to the Nisa newsletter.');
    res.json({ success: true, message: 'Subscribed successfully' });
  });
  const welcome = (req, subtotal) => {
    const config = readStoreSettings(store).signupWelcome;
    const user = getCustomer(req);
    return {
      eligible: Boolean(config.enabled && signupEligible(store, user)), config, user,
      amount: Number.isFinite(subtotal) && subtotal >= config.minOrderAmount ? discountAmount(subtotal, config.percent) : 0
    };
  };
  router.get('/checkout/welcome-discount-preview', (req, res) => {
    const { eligible, config, amount } = welcome(req, Number(req.query.subtotal));
    return res.json({
      success: true, data: {
        eligible, discountAmount: eligible ? amount : 0, percent: eligible ? config.percent : 0,
        minOrderAmount: config.minOrderAmount, ...(eligible && config.code && { publicCode: config.code })
      }
    });
  });
  router.post('/checkout/apply-discount', (req, res) => {
    if (!readStoreSettings(store).discountCodeSupported) return res.status(400).json({ success: false, message: 'Discount codes are disabled.' });
    const discount = findDiscount(store, req.body?.discountCode);
    const subtotal = req.body?.subtotal;
    const intro = welcome(req, subtotal);
    if (intro.eligible && intro.config.code && intro.config.code === String(req.body?.discountCode).trim().toUpperCase() && intro.amount > 0) {
      return res.json({
        success: true, data: {
          valid: true, discountCode: intro.config.code, type: 'percentage', value: intro.config.percent,
          discountAmount: intro.amount, subtotalAfterDiscount: subtotal - intro.amount
        }
      });
    }
    const reward = !discount && Number.isFinite(subtotal) && loyaltyCoupon(store, req.body?.discountCode, req.body?.email, subtotal);
    if ((!discount && !reward) || !Number.isFinite(subtotal) || subtotal <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid discount code' });
    }
    try {
      const amount = reward ? reward.amount : evaluateDiscount(discount, subtotal);
      const type = reward ? reward.coupon.type : discount.type === 'FIXED' ? 'fixed' : 'percentage';
      res.json({
        success: true, data: {
          valid: true, discountCode: reward ? reward.coupon.code : discount.code, discountAmount: amount,
          type, value: reward ? reward.coupon.amount : discount.value, subtotalAfterDiscount: subtotal - amount
        }
      });
    } catch (error) { res.status(400).json({ success: false, message: error.message }); }
  });
  router.post('/checkout', async (req, res) => {
    const body = req.body || {};
    const shipping = body.shippingAddress || {};
    const city = deliveryRows('cities').find(c => c.enabled && (body.cityId ?
      c._id === body.cityId : c.name.en === shipping.city || c.name.en === shipping.governorate));
    if (!body.firstName || !body.phone || !shipping.address || !city || !Array.isArray(body.items) || !body.items.length) return res.status(400).json({ success: false, message: 'Complete your contact and delivery details.' });
    const paymentMethod = body.paymentMethod || 'COD';
    if (!payments().some(row => row.id === paymentMethod)) return res.status(400).json({ success: false, message: 'Select an available payment method.' });
    if (body.discountCode && !readStoreSettings(store).discountCodeSupported) return res.status(400).json({ success: false, message: 'Discount codes are disabled.' });
    try {
      let discount = body.discountCode ? findDiscount(store, body.discountCode) : undefined;
      const productMeta = store.getSetting('productMeta', {});
      const items = body.items.map(item => {
        const p = store.getProductByIdOrSlug(item.product);
        if (!p) throw new Error('Product not found');
        const allowPreOrder = Boolean(productMeta[p.id]?.preOrderEnabled || p.preOrderEnabled);
        const labelParts = typeof item.variantLabel === 'string' && item.variantLabel.trim()
          ? item.variantLabel.split('/').map(part => part.trim())
          : [];
        const requestedColor = labelParts[0] || '';
        const requestedSize = labelParts[1] || '';
        let colorOutOfStock = false;
        if (requestedColor) {
          const colorKey = Object.keys(p.colorAvailability || {}).find(
            k => k.trim().toLowerCase() === requestedColor.toLowerCase()
          );
          const colorMeta = colorKey ? p.colorAvailability[colorKey] : null;
          if (colorMeta && (colorMeta.outOfStock || colorMeta.available === false)) {
            if (!allowPreOrder) throw new Error('Requested color is out of stock');
            colorOutOfStock = true;
          }
        }
        const variant = requestedColor || requestedSize
          ? p.variants.find(
            v =>
              (!requestedColor || v.color.trim().toLowerCase() === requestedColor.toLowerCase()) &&
              (!requestedSize || v.size.trim().toLowerCase() === requestedSize.toLowerCase())
          )
          : p.variants.find(v => !v.outOfStock && v.stock > 0);
        if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
          throw new Error('Requested quantity is unavailable');
        }
        const stockShort =
          colorOutOfStock ||
          item.quantity > p.stock ||
          (variant && (variant.outOfStock || item.quantity > variant.stock));
        if (stockShort && (!allowPreOrder || item.quantity > 20)) {
          throw new Error('Requested quantity is unavailable');
        }
        return {
          productId: p.id,
          quantity: item.quantity,
          color: variant?.color || requestedColor || p.colors[0]?.color || '',
          size: variant?.size || requestedSize || p.sizes[0] || '',
          isPreOrder: Boolean(stockShort && allowPreOrder),
        };
      });
      const subtotal = items.reduce((sum, item) => {
        const product = store.getProductByIdOrSlug(item.productId);
        return sum + (product.discountPrice ?? product.price) * item.quantity;
      }, 0);
      const intro = welcome(req, subtotal);
      const welcomeApplied = intro.eligible && intro.amount > 0 && (!body.discountCode ||
        (intro.config.code && intro.config.code === String(body.discountCode).trim().toUpperCase()));
      if (welcomeApplied) discount = undefined;
      const reward = body.discountCode && !discount && !welcomeApplied ? loyaltyCoupon(store, body.discountCode, body.email, subtotal) : null;
      if (body.discountCode && !discount && !reward && !welcomeApplied) throw new Error('Invalid discount code');
      const methodId = body.shippingMethodId || body.shippingMethod;
      const method = deliveryRows('shipping-methods').find(m => m.enabled && m._id === methodId);
      if (methodId && !method) throw new Error('Select an available shipping method.');
      const rawDeliveryFee = city.deliveryFee + (method?.price || 0);
      const deliveryFee = method?.freeShippingThreshold > 0 && subtotal >= method.freeShippingThreshold ? 0 : rawDeliveryFee;
      const order = store.createOrder({ customerName: `${body.firstName} ${body.lastName || ''}`.trim(), customerPhone: body.phone, customerEmail: body.email || intro.user?.email || '', city: city.name.en, address: shipping.address, notes: body.specialInstructions || '', items, deliveryFee, paymentMethod, discountCode: reward?.coupon.code ?? discount?.code ?? (welcomeApplied ? intro.config.code : undefined), fixedDiscount: welcomeApplied ? intro.amount : reward?.amount, storeDiscount: Boolean(discount) });
      if (reward) redeemLoyaltyCoupon(store, reward.coupon);
      if (welcomeApplied) store.setSetting('welcomeRedeemed', [...store.getSetting('welcomeRedeemed', []), intro.user.email.trim().toLowerCase()]);
      // Preserve the original checkout response shape; compute charges on the server.
      const result = { ...order, _id: order.id, email: body.email, firstName: body.firstName, lastName: body.lastName, phone: body.phone, paymentMethod, shippingAddress: shipping, deliveryFee, items: items.map(item => ({ ...item, product: productForStorefront(store.getProductByIdOrSlug(item.productId)) })) };
      if (discount) Object.assign(result, { discountCode: discount.code, discountAmount: order.discountAmount });
      if (reward) Object.assign(result, { discountCode: reward.coupon.code, discountAmount: reward.amount });
      if (welcomeApplied) Object.assign(result, { discountCode: intro.config.code, discountAmount: intro.amount });
      store.setSetting(`referenceOrder:${order.id}`, result);
      const currency = readStoreSettings(store).currency || 'EGP';
      const unreadOrderNotifications = store.getSetting('unreadOrderNotifications', []);
      store.setSetting(
        'unreadOrderNotifications',
        [
          {
            id: order.id,
            orderNumber: order.orderNumber,
            customerName: result.customerName || `${body.firstName} ${body.lastName || ''}`.trim(),
            total: order.total,
            currency,
            createdAt: order.createdAt || new Date().toISOString(),
          },
          ...(Array.isArray(unreadOrderNotifications) ? unreadOrderNotifications : []),
        ].slice(0, 50)
      );
      const itemSummary = result.items
        .map((item) => `- ${item.product?.name?.en || item.productId} (${item.color || '-'} / ${item.size || '-'}) x${item.quantity}${item.isPreOrder ? ' [PRE-ORDER]' : ''}`)
        .join('\n');
      const orderEmailText = [
        `New Order: ${order.orderNumber}`,
        `Customer: ${result.customerName || `${body.firstName} ${body.lastName || ''}`.trim()}`,
        `Phone: ${body.phone || '-'}`,
        `City: ${city.name.en} — ${shipping.address}`,
        `Payment: ${paymentMethod}`,
        `Total: ${order.total} ${currency}`,
        '',
        'Items:',
        itemSummary,
      ].join('\n');
      await notifyStore(store, 'newOrders', orderEmailText);
      void sendMetaCapiEvent(store, {
        eventName: 'Purchase',
        eventId: 'nisa-order-' + order.id,
        eventSourceUrl: req.get('referer') || '',
        clientIp: req.ip,
        userAgent: req.get('user-agent') || '',
        userData: {
          email: body.email || intro.user?.email || '',
          phone: body.phone,
          firstName: body.firstName,
          lastName: body.lastName,
          city: city.name.en,
        },
        customData: {
          currency: readStoreSettings(store).currency || 'EGP',
          value: order.total,
          order_id: order.orderNumber,
          content_type: 'product',
          content_ids: items.map(item => item.productId),
          num_items: items.reduce((sum, item) => sum + item.quantity, 0),
        },
      });
      res.status(201).json({ success: true, data: { order: result } });
    } catch (error) { res.status(400).json({ success: false, message: error.message }); }
  });
  return router;
}
