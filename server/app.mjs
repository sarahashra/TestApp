import express from 'express';
import compression from 'compression';
import fs from 'node:fs';
import path from 'node:path';
import { slugify } from './seed-helpers.mjs';
import { defaultContent, defaultHome, createStorefront } from './storefront.mjs';
import { createResponsiveUploadsMiddleware } from './responsive-uploads.mjs';
import { registerCustomerAuth } from './customer-auth.mjs';
import { registerMetaPixelSettings } from './meta-pixel-settings.mjs';
import { registerMetaCatalog } from './meta-catalog.mjs';
import { registerMetaAds } from './meta-ads.mjs';
import { registerDiscountCodes } from './discount-codes.mjs';
import { registerAiChats } from './ai-chats.mjs';
import { registerStoresAdmin } from './stores-admin.mjs';
import { authenticateManagedAdmin, registerAdminDirectory } from './admin-directory.mjs';
import { registerAdminTools } from './admin-tools.mjs';
import { registerNewsletterAnnouncements } from './newsletter-announcements.mjs';
import { applyVariantStock } from './inventory.mjs';
import { registerOrderAdmin } from './order-admin.mjs';
import { registerAdminRoles } from './admin-roles.mjs';
import { registerLoyalty } from './loyalty.mjs';
import { registerRestockRequests } from './restock-requests.mjs';
import { registerStorefrontPresence } from './storefront-presence.mjs';
import { registerContactInbox } from './contact-inbox.mjs';
import { registerAdminMonitoring } from './admin-monitoring.mjs';
import { registerPromoModals } from './promo-modals.mjs';
import { homeFeedback, registerProductFeedback } from './product-feedback.mjs';
import { readStoreSettings, registerStoreSettings } from './store-settings.mjs';
import { registerAccountStorefront } from './account-storefront.mjs';
import { overdueOrders, registerReminderJob } from './store-notifications.mjs';
import { edgeApiCacheMiddleware } from './edge-cache.mjs';

const ROOT_DIR = process.cwd();
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const SEED_PATH = path.join(ROOT_DIR, 'server', 'data', 'store-seed.json');

let seedProducts = new Map();
try {
  const seed = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
  for (const p of seed.products || []) {
    seedProducts.set(p._id || p.id, p);
  }
} catch {
  seedProducts = new Map();
}

export function createApp({ store, serveStatic = true }) {
  const app = express();
  app.use(compression());
  app.use(express.json({ limit: '5mb' }));

  // Normalize Netlify Function invocation prefix if passed through
  app.use((req, _res, next) => {
    if (req.url.startsWith('/.netlify/functions/api')) {
      req.url = req.url.replace(/^\/\.netlify\/functions\/api/, '') || '/';
    }
    next();
  });

  // Anonymous public reads under /api-edge/*.js are cached by Cloudflare's
  // extension-based cache; the request is served by the regular /api routes.
  app.use(edgeApiCacheMiddleware());

  if (serveStatic) {
    const uploadsDir = path.join(PUBLIC_DIR, 'uploads');
    const bundledUploadsDir = path.join(DIST_DIR, 'uploads');
    const uploadStaticOpts = {
      maxAge: '1d',
      setHeaders(res) {
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=2592000, stale-while-revalidate=86400');
      },
    };
    app.use('/uploads', createResponsiveUploadsMiddleware({ rootDir: ROOT_DIR, uploadsDir, bundledDir: bundledUploadsDir }));
    app.use('/uploads', express.static(uploadsDir, uploadStaticOpts));
    // Bundled uploads are the fallback when an image is absent from the persistent volume.
    app.use('/uploads', express.static(bundledUploadsDir, uploadStaticOpts));
  }

  function requireAdmin(req, res, next) {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!token) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    const session = store.getSession(token);
    if (!session) {
      return res.status(401).json({ success: false, message: 'Invalid or expired session' });
    }
    req.admin = session;
    next();
  }

  /* ==================== PUBLIC STOREFRONT API ==================== */

  const getCustomer = registerCustomerAuth(app, { store });
  registerAdminMonitoring(app, store, requireAdmin);
  registerMetaPixelSettings(app, store, requireAdmin);
  registerMetaCatalog(app, store, requireAdmin);
  registerMetaAds(app, store, requireAdmin);
  registerDiscountCodes(app, store, requireAdmin);
  registerAiChats(app, store, requireAdmin, getCustomer);
  registerStoresAdmin(app, store, requireAdmin);
  registerAdminDirectory(app, store, requireAdmin);
  registerAdminRoles(app, store, requireAdmin);
  registerLoyalty(app, store, requireAdmin);
  registerAdminTools(app, store, requireAdmin);
  registerNewsletterAnnouncements(app, store, requireAdmin);
  registerRestockRequests(app, store, requireAdmin);
  registerStorefrontPresence(app, store, requireAdmin);
  registerContactInbox(app, store, requireAdmin);
  registerPromoModals(app, store, requireAdmin);
  registerProductFeedback(app, store, requireAdmin, getCustomer);
  registerStoreSettings(app, store, requireAdmin, { defaultHome, defaultContent });
  registerAccountStorefront(app, store, getCustomer);
  registerReminderJob(app, store);
  app.use('/api', createStorefront({ store, requireAdmin, getCustomer }));

  app.get('/api/health', (_req, res) => {
    res.json({ success: true, status: 'ok', time: new Date().toISOString() });
  });

  app.get('/api/store/settings', (_req, res) => {
    res.json({ success: true, data: { settings: store.getSetting('settings', {}) } });
  });

  app.get('/api/store/home', (_req, res) => {
    const settings = store.getSetting('settings', {});
    const hero = store.getSetting('hero', {});
    const homeCollections = store.getSetting('homeCollections', []);
    const promoBanner = store.getSetting('promoBanner', {});
    const newArrivalIds = store.getSetting('newArrivalIds', []);
    const bestSellerIds = store.getSetting('bestSellerIds', []);
    const promoProductIds = store.getSetting('promoProductIds', []);

    const activeProducts = store.listProducts({ activeOnly: true });
    const prodMap = new Map(activeProducts.map((p) => [p.id, p]));

    const pickByIds = (ids, fallbackFilter) => {
      const list = ids.map((id) => prodMap.get(id)).filter(Boolean);
      if (list.length > 0) return list;
      return activeProducts.filter(fallbackFilter).slice(0, 8);
    };

    res.json({
      success: true,
      data: {
        home: {
          store: settings,
          hero,
          homeCollections,
          promoBanner,
          newArrivals: pickByIds(newArrivalIds, (p) => p.isNewArrival),
          bestSellers: pickByIds(bestSellerIds, (p) => p.soldQty > 0),
          promoBannerProducts: pickByIds(promoProductIds, () => true),
          feedbacks: homeFeedback(store),
        },
      },
    });
  });

  app.get('/api/store/page/:slug', (req, res) => {
    const page = store.getPage(req.params.slug);
    if (!page) return res.status(404).json({ success: false, message: 'Page not found' });
    res.json({ success: true, data: { page } });
  });

  app.get('/api/categories', (_req, res) => {
    res.json({ success: true, data: { categories: store.listCategories({ visibleOnly: true }) } });
  });

  app.get('/api/products', (req, res) => {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 50)));
    const category = String(req.query.category || '').trim().toLowerCase();
    const search = String(req.query.search || '').trim().toLowerCase();
    const sort = String(req.query.sort || 'CREATED_DESC');
    const availability = String(req.query.availability || 'all');

    const categories = store.listCategories();
    let items = store.listProducts({ activeOnly: true });

    if (category) {
      const matched = categories.filter(
        (c) =>
          c.id === category ||
          c.slug === category ||
          c.slug.includes(category.replace(/[^a-z0-9]/g, '')) ||
          slugify(c.name.en).includes(category)
      );
      const catIds = new Set(matched.map((c) => c.id));
      const extraCats = store.getSetting('productCategories', {});
      items = items.filter(
        (p) => catIds.has(p.categoryId) || (Array.isArray(extraCats[p.id]) && extraCats[p.id].some((id) => catIds.has(id)))
      );
      if (sort === 'CREATED_DESC' && matched[0]) {
        const catOrder = store.getSetting('categoryProductOrder', {})[matched[0].id];
        if (Array.isArray(catOrder) && catOrder.length > 0) {
          const rank = new Map(catOrder.map((id, idx) => [id, idx]));
          items.sort((a, b) => (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER));
        }
      }
    }

    if (availability === 'in_stock') {
      items = items.filter((p) => p.stock > 0);
    }

    if (search) {
      items = items.filter((p) =>
        `${p.name.en} ${p.name.ar} ${p.categoryName.en} ${p.categoryName.ar}`
          .toLowerCase()
          .includes(search)
      );
    }

    if (sort === 'PRICE_ASC') {
      items.sort((a, b) => (a.discountPrice ?? a.price) - (b.discountPrice ?? b.price));
    } else if (sort === 'PRICE_DESC') {
      items.sort((a, b) => (b.discountPrice ?? b.price) - (a.discountPrice ?? a.price));
    } else if (sort === 'SALE') {
      items.sort((a, b) => {
        const sa = a.discountPrice && a.discountPrice < a.price ? 1 : 0;
        const sb = b.discountPrice && b.discountPrice < b.price ? 1 : 0;
        return sb - sa;
      });
    } else {
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const paged = items.slice((page - 1) * limit, page * limit);

    res.json({ success: true, data: paged, pagination: { total, page, limit, totalPages } });
  });

  app.get('/api/products/:idOrSlug', (req, res) => {
    const product = store.getProductByIdOrSlug(req.params.idOrSlug);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    res.json({ success: true, data: { product } });
  });

  app.post('/api/orders', (req, res) => {
    const { customerName, customerPhone, customerEmail = '', city, address, notes = '', items } =
      req.body || {};

    if (
      !customerName ||
      !customerPhone ||
      !city ||
      !address ||
      !Array.isArray(items) ||
      items.length === 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'Customer name, phone, city, address, and at least one item are required.',
      });
    }

    try {
      const order = store.createOrder({
        customerName,
        customerPhone,
        customerEmail,
        city,
        address,
        notes,
        items,
      });
      res.status(201).json({ success: true, data: { order } });
    } catch (err) {
      res.status(400).json({ success: false, message: err.message });
    }
  });

  app.post('/api/newsletter', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !email.includes('@') || !email.includes('.')) {
      return res.status(400).json({ success: false, message: 'Valid email is required' });
    }
    store.addSubscriber(email);
    res.json({ success: true, message: 'Subscribed successfully' });
  });

  /* ==================== ADMIN API ==================== */

  app.post('/api/admin/login', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const result = store.authenticateAdmin(email, password) || await authenticateManagedAdmin(store, email, password);
    if (!result) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }
    res.json({ success: true, data: result });
  });

  app.post('/api/admin/logout', requireAdmin, (req, res) => {
    store.deleteSession(req.admin.token);
    res.json({ success: true });
  });

  app.get('/api/admin/me', requireAdmin, (req, res) => {
    res.json({
      success: true,
      data: {
        user: {
          id: req.admin.id,
          email: req.admin.email,
          name: req.admin.name,
          role: req.admin.role,
        },
      },
    });
  });

  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const unreadOrderNotifications = store.getSetting('unreadOrderNotifications', []);
    res.json({
      success: true,
      data: {
        stats: {
          ...store.getOverviewStats(),
          pendingRestockCount: store.getSetting('restockRequests', []).filter(request => request.status === 'pending').length,
          unreadContactCount: store.getSetting('contactInbox', []).filter(message => !message.read).length,
          overduePendingOrders: overdueOrders(store).length,
          unreadOrderNotifications: Array.isArray(unreadOrderNotifications) ? unreadOrderNotifications : [],
          lowStockThreshold: readStoreSettings(store).lowStockThreshold,
        },
        recentOrders: store.listOrders(6),
      },
    });
  });

  app.post('/api/admin/notifications/orders/read', requireAdmin, (_req, res) => {
    store.setSetting('unreadOrderNotifications', []);
    res.json({ success: true, data: { unreadOrderNotifications: [] } });
  });

  app.get('/api/admin/products', requireAdmin, (_req, res) => {
    const extraCats = store.getSetting('productCategories', {});
    const customImages = store.getSetting('productImages', {});
    const customMeta = store.getSetting('productMeta', {});
    const products = store.listProducts({ activeOnly: false }).map((p) => {
      const orig = seedProducts.get(p.id) || {};
      const meta = customMeta[p.id] || {};
      const fallbackImgs = Array.isArray(orig.images) && orig.images.length
        ? orig.images
        : [p.defaultImage, p.hoverImage].filter(Boolean);
      return {
        ...p,
        categoryIds: Array.isArray(extraCats[p.id]) && extraCats[p.id].length
          ? extraCats[p.id]
          : p.categoryId
            ? [p.categoryId]
            : [],
        images: Array.isArray(customImages[p.id]) && customImages[p.id].length
          ? customImages[p.id]
          : fallbackImgs,
        imageColors: meta.imageColors ?? orig.imageColors ?? [],
        videos: meta.videos ?? orig.videos ?? [],
        vendor: meta.vendor ?? orig.vendor ?? 'Nisa',
        costPerItem: meta.costPerItem ?? orig.costPerItem ?? null,
        preOrderEnabled: Boolean(meta.preOrderEnabled),
        preOrderNote: meta.preOrderNote ?? { en: '', ar: '' },
        soldQty: p.soldQty ?? orig.soldQty ?? 0,
        averageRating: p.averageRating ?? orig.averageRating ?? null,
        ratingCount: p.ratingCount ?? orig.ratingCount ?? 0,
      };
    });
    const order = store.getSetting('productOrder', []);
    if (Array.isArray(order) && order.length > 0) {
      const rank = new Map(order.map((id, idx) => [id, idx]));
      products.sort((a, b) => (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER));
    }
    res.json({ success: true, data: { products } });
  });

  app.put('/api/admin/products/reorder', requireAdmin, (req, res) => {
    const ids = req.body?.ids;
    if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string' && id.trim())) {
      return res.status(400).json({ success: false, message: 'Provide a valid list of product IDs.' });
    }
    store.setSetting('productOrder', ids);
    res.json({ success: true, data: { order: ids } });
  });

  app.post('/api/admin/products', requireAdmin, (req, res) => {
    const b = { ...(req.body || {}) };
    if (!b.name?.en) {
      return res.status(400).json({ success: false, message: 'Product English name is required' });
    }
    const cleanCatIds = Array.isArray(b.categoryIds)
      ? [...new Set(b.categoryIds.filter((id) => typeof id === 'string' && id.trim()))]
      : null;
    if (cleanCatIds) b.categoryId = cleanCatIds[0] || b.categoryId || '';
    const cleanImages = Array.isArray(b.images)
      ? b.images.map((u) => String(u || '').trim()).filter(Boolean)
      : null;
    if (cleanImages) {
      b.defaultImage = b.defaultImage || cleanImages[0] || '';
      b.hoverImage = b.hoverImage || cleanImages[1] || '';
    }
    const product = store.createProduct(b);
    if (cleanCatIds) {
      const extraCats = store.getSetting('productCategories', {});
      store.setSetting('productCategories', { ...extraCats, [product.id]: cleanCatIds });
    }
    if (cleanImages) {
      const customImages = store.getSetting('productImages', {});
      store.setSetting('productImages', { ...customImages, [product.id]: cleanImages });
    }
    if (b.vendor !== undefined || b.costPerItem !== undefined || b.videos !== undefined || b.imageColors !== undefined || b.preOrderEnabled !== undefined || b.preOrderNote !== undefined) {
      const customMeta = store.getSetting('productMeta', {});
      store.setSetting('productMeta', {
        ...customMeta,
        [product.id]: {
          ...(customMeta[product.id] || {}),
          ...(b.vendor !== undefined ? { vendor: b.vendor } : {}),
          ...(b.costPerItem !== undefined ? { costPerItem: b.costPerItem } : {}),
          ...(Array.isArray(b.videos) ? { videos: b.videos } : {}),
          ...(Array.isArray(b.imageColors) ? { imageColors: b.imageColors } : {}),
          ...(b.preOrderEnabled !== undefined ? { preOrderEnabled: Boolean(b.preOrderEnabled) } : {}),
          ...(b.preOrderNote !== undefined ? { preOrderNote: b.preOrderNote } : {}),
        },
      });
    }
    if (product.isNewArrival) {
      const arrivals = store.getSetting('newArrivalIds', []);
      if (!arrivals.includes(product.id)) store.setSetting('newArrivalIds', [product.id, ...arrivals]);
    }
    res.status(201).json({ success: true, data: { product } });
  });

  app.put('/api/admin/products/:id', requireAdmin, (req, res) => {
    const { variantStock, categoryIds, images, vendor, costPerItem, videos, imageColors, preOrderEnabled, preOrderNote, ...update } = req.body || {};
    if (update.stock !== undefined && (!Number.isInteger(update.stock) || update.stock < 0 || update.stock > 1_000_000)) {
      return res.status(400).json({ success: false, message: 'Enter a valid stock quantity.' });
    }
    const cleanCatIds = Array.isArray(categoryIds)
      ? [...new Set(categoryIds.filter((id) => typeof id === 'string' && id.trim()))]
      : null;
    if (cleanCatIds) update.categoryId = cleanCatIds[0] || update.categoryId || '';
    const cleanImages = Array.isArray(images)
      ? images.map((u) => String(u || '').trim()).filter(Boolean)
      : null;
    if (cleanImages) {
      update.defaultImage = update.defaultImage || cleanImages[0] || '';
      update.hoverImage = update.hoverImage || cleanImages[1] || '';
    }
    if (variantStock !== undefined) {
      const current = store.getProductByIdOrSlug(req.params.id);
      if (!current || current.id !== req.params.id) return res.status(404).json({ success: false, message: 'Product not found' });
      try {
        const applied = applyVariantStock(current, variantStock);
        if (!Array.isArray(update.variants)) {
          Object.assign(update, applied);
        }
      } catch (error) {
        return res.status(400).json({ success: false, message: error.message });
      }
    }
    if (Array.isArray(update.variants) && update.variants.length > 0) {
      if (update.stock === undefined) {
        update.stock = update.variants.reduce((total, row) => total + (Number(row.stock) || 0), 0);
      }
      if (Array.isArray(update.colors)) {
        update.colors = update.colors.map((color) => {
          const entries = update.variants.filter((v) => v.color === color.color);
          if (!entries.length) return color;
          const available = entries.some((v) => (Number(v.stock) || 0) > 0);
          return { ...color, available, outOfStock: !available };
        });
      }
    }
    const product = store.updateProduct(req.params.id, update);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    if (cleanCatIds) {
      const extraCats = store.getSetting('productCategories', {});
      store.setSetting('productCategories', { ...extraCats, [product.id]: cleanCatIds });
    }
    if (cleanImages) {
      const customImages = store.getSetting('productImages', {});
      store.setSetting('productImages', { ...customImages, [product.id]: cleanImages });
    }
    if (vendor !== undefined || costPerItem !== undefined || videos !== undefined || imageColors !== undefined || preOrderEnabled !== undefined || preOrderNote !== undefined) {
      const customMeta = store.getSetting('productMeta', {});
      store.setSetting('productMeta', {
        ...customMeta,
        [product.id]: {
          ...(customMeta[product.id] || {}),
          ...(vendor !== undefined ? { vendor } : {}),
          ...(costPerItem !== undefined ? { costPerItem } : {}),
          ...(Array.isArray(videos) ? { videos } : {}),
          ...(Array.isArray(imageColors) ? { imageColors } : {}),
          ...(preOrderEnabled !== undefined ? { preOrderEnabled: Boolean(preOrderEnabled) } : {}),
          ...(preOrderNote !== undefined ? { preOrderNote } : {}),
        },
      });
    }
    if (update.isNewArrival !== undefined) {
      const arrivals = store.getSetting('newArrivalIds', []);
      const nextArrivals = product.isNewArrival
        ? (arrivals.includes(product.id) ? arrivals : [product.id, ...arrivals])
        : arrivals.filter((id) => id !== product.id);
      store.setSetting('newArrivalIds', nextArrivals);
    }
    res.json({ success: true, data: { product } });
  });

  app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
    if (!store.deleteProduct(req.params.id)) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }
    res.json({ success: true });
  });

  app.get('/api/admin/categories', requireAdmin, (_req, res) => {
    const meta = store.getSetting('categoryMeta', {});
    const catOrders = store.getSetting('categoryProductOrder', {});
    const categories = store.listCategories({ visibleOnly: false }).map((c) => ({
      ...c,
      comingSoon: Boolean(meta[c.id]?.comingSoon),
      productOrder: Array.isArray(catOrders[c.id]) ? catOrders[c.id] : [],
    }));
    res.json({ success: true, data: { categories } });
  });

  app.put('/api/admin/categories/:id/reorder', requireAdmin, (req, res) => {
    const productIds = req.body?.productIds;
    if (!Array.isArray(productIds) || !productIds.every((id) => typeof id === 'string' && id.trim())) {
      return res.status(400).json({ success: false, message: 'Provide a valid list of product IDs.' });
    }
    const catOrders = store.getSetting('categoryProductOrder', {});
    store.setSetting('categoryProductOrder', { ...catOrders, [req.params.id]: productIds });
    res.json({ success: true, data: { productIds } });
  });

  app.put('/api/admin/categories/:id/products', requireAdmin, (req, res) => {
    const categoryId = req.params.id;
    const category = store.listCategories({ visibleOnly: false }).find((c) => c.id === categoryId);
    if (!category) return res.status(404).json({ success: false, message: 'Category not found' });
    const productIds = req.body?.productIds;
    if (!Array.isArray(productIds) || !productIds.every((id) => typeof id === 'string' && id.trim())) {
      return res.status(400).json({ success: false, message: 'Provide a valid list of product IDs.' });
    }
    const targetSet = new Set(productIds);
    const extraCats = { ...store.getSetting('productCategories', {}) };

    for (const p of store.listProducts({ activeOnly: false })) {
      const currentExtra = Array.isArray(extraCats[p.id]) ? extraCats[p.id] : [];
      if (targetSet.has(p.id)) {
        if (p.categoryId !== categoryId && !currentExtra.includes(categoryId)) {
          extraCats[p.id] = [...currentExtra, categoryId];
        }
      } else {
        const filteredExtra = currentExtra.filter((id) => id !== categoryId);
        if (filteredExtra.length !== currentExtra.length) {
          extraCats[p.id] = filteredExtra;
        }
        if (p.categoryId === categoryId) {
          const nextPrimary = filteredExtra[0] || '';
          store.updateProduct(p.id, { categoryId: nextPrimary });
        }
      }
    }
    store.setSetting('productCategories', extraCats);

    const catOrders = store.getSetting('categoryProductOrder', {});
    const existingOrder = Array.isArray(catOrders[categoryId]) ? catOrders[categoryId].filter((id) => targetSet.has(id)) : [];
    const existingOrderSet = new Set(existingOrder);
    const nextOrder = [...existingOrder, ...productIds.filter((id) => !existingOrderSet.has(id))];
    store.setSetting('categoryProductOrder', { ...catOrders, [categoryId]: nextOrder });

    res.json({ success: true, data: { productIds: [...targetSet] } });
  });

  app.post('/api/admin/categories', requireAdmin, (req, res) => {
    const b = req.body || {};
    if (!b.name?.en) {
      return res.status(400).json({ success: false, message: 'Category English name is required' });
    }
    const category = store.createCategory(b);
    if (b.comingSoon !== undefined) {
      const meta = store.getSetting('categoryMeta', {});
      store.setSetting('categoryMeta', { ...meta, [category.id]: { comingSoon: Boolean(b.comingSoon) } });
    }
    res.status(201).json({ success: true, data: { category: { ...category, comingSoon: Boolean(b.comingSoon) } } });
  });

  app.put('/api/admin/categories/:id', requireAdmin, (req, res) => {
    const b = req.body || {};
    const category = store.updateCategory(req.params.id, b);
    if (!category) return res.status(404).json({ success: false, message: 'Category not found' });
    if (b.comingSoon !== undefined) {
      const meta = store.getSetting('categoryMeta', {});
      store.setSetting('categoryMeta', { ...meta, [category.id]: { comingSoon: Boolean(b.comingSoon) } });
    }
    const meta = store.getSetting('categoryMeta', {});
    res.json({ success: true, data: { category: { ...category, comingSoon: Boolean(meta[category.id]?.comingSoon) } } });
  });

  app.delete('/api/admin/categories/:id', requireAdmin, (req, res) => {
    if (!store.deleteCategory(req.params.id)) {
      return res.status(404).json({ success: false, message: 'Category not found' });
    }
    res.json({ success: true });
  });

  const reportExpenses = 'reportExpenses';
  const reportCosts = 'reportUnitCosts';
  const reportCostData = () => ({ expenses: store.getSetting(reportExpenses, []), unitCosts: store.getSetting(reportCosts, {}) });
  app.get('/api/admin/report-expenses', requireAdmin, (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ success: true, data: reportCostData() });
  });
  app.post('/api/admin/report-expenses', requireAdmin, (req, res) => {
    const { date, category, amount } = req.body || {};
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date || typeof category !== 'string' ||
      !category.trim() || category.trim().length > 60 || !Number.isFinite(amount) || amount < 0.01 || amount > 1e9) {
      return res.status(400).json({ success: false, message: 'Enter a valid date, category and amount.' });
    }
    const data = [{ date, category: category.trim(), amount: Math.round(amount * 100) / 100 }, ...store.getSetting(reportExpenses, [])];
    store.setSetting(reportExpenses, data);
    res.status(201).json({ success: true, data: reportCostData() });
  });
  app.put('/api/admin/report-expenses', requireAdmin, (req, res) => {
    const { productId, amount } = req.body || {};
    const product = typeof productId === 'string' && store.getProductByIdOrSlug(productId);
    if (!product || !Number.isFinite(amount) || amount < 0 || amount > 1e9) {
      return res.status(400).json({ success: false, message: 'Enter a valid product and unit cost.' });
    }
    store.setSetting(reportCosts, { ...store.getSetting(reportCosts, {}), [product.id]: Math.round(amount * 100) / 100 });
    res.json({ success: true, data: reportCostData() });
  });

  registerOrderAdmin(app, store, requireAdmin);

  app.get('/api/admin/settings', requireAdmin, (_req, res) => {
    res.json({
      success: true,
      data: {
        settings: store.getSetting('settings', {}),
        hero: store.getSetting('hero', {}),
        promoBanner: store.getSetting('promoBanner', {}),
        homeCollections: store.getSetting('homeCollections', []),
      },
    });
  });

  app.put('/api/admin/settings', requireAdmin, (req, res) => {
    const { settings, hero, promoBanner, homeCollections } = req.body || {};
    if (settings) store.setSetting('settings', settings);
    if (hero) store.setSetting('hero', hero);
    if (promoBanner) store.setSetting('promoBanner', promoBanner);
    if (homeCollections) store.setSetting('homeCollections', homeCollections);
    res.json({ success: true });
  });

  app.get('/api/admin/pages', requireAdmin, (_req, res) => {
    res.json({ success: true, data: { pages: store.listPages() } });
  });

  app.put('/api/admin/pages/:slug', requireAdmin, (req, res) => {
    store.savePage(req.params.slug, req.body || {});
    res.json({ success: true });
  });

  app.get('/api/admin/subscribers', requireAdmin, (_req, res) => {
    res.json({ success: true, data: { subscribers: store.listSubscribers() } });
  });

  if (serveStatic && fs.existsSync(DIST_DIR)) {
    app.get(/^\/admin(?:\/.*)?$/, (_req, res) => res.sendFile(path.join(DIST_DIR, 'admin.html')));
    app.use(
      express.static(DIST_DIR, {
        setHeaders(res, filePath) {
          const rel = path.relative(DIST_DIR, filePath).replace(/\\/g, '/');
          if (
            rel.startsWith('assets/') ||
            rel.startsWith('fonts/')
          ) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (
            rel === 'manifest.webmanifest' ||
            rel.startsWith('icons/')
          ) {
            res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
          }
        },
      })
    );
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        return next();
      }
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=600');
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  return app;
}
