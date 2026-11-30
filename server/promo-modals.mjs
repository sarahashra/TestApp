import { randomUUID } from 'node:crypto';
import { imageData } from './uploaded-image.mjs';

const settingsKey = 'promoModals';
const endpoint = '/api/admin/promotions';
const frequencies = ['once', 'daily', 'session', 'every_visit'];
const defaultPromo = {
  _id: 'nisa-local-promo',
  title: { en: 'Welcome to our store', ar: 'مرحباً بك في متجرنا' },
  message: { en: 'Discover new arrivals and exclusive offers.', ar: 'اكتشف الوافدين الجدد والعروض الحصرية.' },
  ctaLabel: { en: 'Shop now', ar: 'تسوق الآن' },
  ctaUrl: '/products',
  image: '', backgroundColor: '', textColor: '', accentColor: '', startsAt: '', endsAt: '',
  frequency: 'daily', delayMs: 1500, priority: 0, isActive: false,
  createdAt: '2026-05-31T12:16:30.244Z', updatedAt: '2026-10-18T19:50:15.040Z',
};

function readPromotions(store) {
  const saved = store.getSetting(settingsKey, null);
  if (Array.isArray(saved)) return saved;
  const legacy = store.getSetting('promotion', {});
  if (!legacy.promotion) return [defaultPromo];
  return [{
    ...defaultPromo, ...legacy.promotion,
    delayMs: legacy.openDelayMs ?? legacy.promotion.delayMs ?? 1500,
  }];
}

function getActivePromotion(promotions, now) {
  return promotions.filter(promo => promo.isActive &&
    (!promo.startsAt || Date.parse(promo.startsAt) <= now) &&
    (!promo.endsAt || Date.parse(promo.endsAt) > now))
    .sort((a, b) => b.priority - a.priority || b.updatedAt.localeCompare(a.updatedAt) || a._id.localeCompare(b._id))[0];
}

function text(value, limit) {
  if (value == null) return '';
  if (typeof value !== 'string' || value.length > limit) throw new Error('One or more text fields exceed their maximum length.');
  return value.trim();
}

function localized(value, limit) {
  return { en: text(value?.en, limit), ar: text(value?.ar, limit) };
}

function parseDate(value) {
  if (!value) return '';
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new Error('Enter a valid date.');
  return new Date(value).toISOString();
}

function allowedUrl(value) {
  if (/^\/(?!\/)[^\\\s]*$/.test(value)) return true;
  if (!/^https?:\/\/[^\\\s]+$/i.test(value)) return false;
  const url = URL.parse(value);
  return Boolean(url?.hostname && !url.username && !url.password);
}

function normalize(input, { legacy = false } = {}) {
  const title = localized(input.title, 150);
  const message = localized(input.message, 1000);
  const ctaLabel = localized(input.ctaLabel, 80);
  const ctaUrl = text(input.ctaUrl, 2000);
  if ((!legacy || input.isActive) && ![title.en, title.ar, message.en, message.ar].some(Boolean)) {
    throw new Error('Enter a title or message in English or Arabic.');
  }
  if (ctaUrl && !allowedUrl(ctaUrl)) throw new Error('Enter a storefront path or a valid HTTP(S) URL.');
  if ((ctaLabel.en || ctaLabel.ar) && !ctaUrl) throw new Error('Enter a URL for the button.');

  const startsAt = parseDate(input.startsAt);
  const endsAt = parseDate(input.endsAt);
  if (startsAt && endsAt && startsAt >= endsAt) throw new Error('The end date must be later than the start date.');
  const { frequency, delayMs, priority, isActive } = input;
  if (!frequencies.includes(frequency)) throw new Error('Select how often to show the promotion.');
  if (!Number.isInteger(delayMs) || delayMs < 0 || delayMs > 60000) throw new Error('Enter a delay between 0 and 60000 ms.');
  if (!Number.isSafeInteger(priority)) throw new Error('Enter a whole number for priority.');
  if (typeof isActive !== 'boolean') throw new Error('Choose an active or inactive status.');

  const image = text(input.image, 2_800_000);
  if (image && !(image.startsWith('data:') ? imageData(image) : allowedUrl(image))) {
    throw new Error('Use a PNG, JPEG, WebP or GIF image up to 2 MB, or a valid image URL.');
  }
  const colors = {};
  for (const field of ['backgroundColor', 'textColor', 'accentColor']) {
    const value = text(input[field], 200);
    if (!/^[\w\s#(),.%+/*-]*$/.test(value)) throw new Error('Enter CSS colors or hexadecimal color values.');
    colors[field] = value;
  }
  return { title, message, ctaLabel, ctaUrl, image, ...colors, startsAt, endsAt, frequency, delayMs, priority, isActive };
}

function fingerprint(promo) {
  return JSON.stringify([
    promo.title?.en, promo.title?.ar, promo.message?.en, promo.message?.ar, promo.ctaLabel?.en,
    promo.ctaLabel?.ar, promo.ctaUrl, promo.image, promo.backgroundColor, promo.textColor,
    promo.accentColor, promo.startsAt, promo.endsAt, promo.frequency, promo.delayMs, promo.priority,
  ]);
}

function previewImage(promo) {
  return promo.image?.startsWith('data:') ? '/api/store/promotion-image/' + encodeURIComponent(promo._id) : promo.image;
}

export function registerPromoModals(app, store, requireAdmin) {
  const list = () => readPromotions(store);
  const success = (res, data) => res.json({ success: true, data });
  const fail = (res, message, status = 400) => res.status(status).json({ success: false, message });
  const summarize = promotions => promotions.map(promo => promo.image?.startsWith('data:')
    ? { ...promo, image: '', hasUploadedImage: true } : promo);
  const save = (res, promotions) => {
    store.setSetting(settingsKey, promotions);
    return success(res, summarize(promotions));
  };

  app.get('/api/store/promotion', (req, res) => {
    const now = Date.now();
    const promo = getActivePromotion(list(), now);
    const expiresAt = promo?.endsAt || null;
    res.set('Cache-Control', 'no-store');
    let promotion = null;
    if (promo) {
      const { createdAt, updatedAt, ...visible } = promo;
      const referer = URL.parse(req.get('Referer') ?? '');
      const locale = /^\/ar(?:\/|$)/.test(referer?.pathname ?? '') ? 'ar' : 'en';
      const ctaUrl = visible.ctaUrl?.replace(/^\/(?:(en|ar)\/)?products(?=[?#]|$)/,
        (_match, explicitLocale) => '/' + (explicitLocale ?? locale) + '/catalog');
      promotion = { ...visible, ctaUrl, image: previewImage(promo) };
    }
    return success(res, {
      promotion, serverNow: new Date(now).toISOString(), expiresAt,
      remainingMs: expiresAt ? Date.parse(expiresAt) - now : null,
      openDelayMs: promo?.delayMs ?? 1500, hideDelayMs: 0, shouldAutoHide: Boolean(expiresAt),
    });
  });

  app.get('/api/store/promotion-image/:id', (req, res) => {
    const promo = getActivePromotion(list(), Date.now());
    if (promo?._id !== req.params.id) return res.sendStatus(404);
    const image = imageData(promo.image);
    if (!image) return res.sendStatus(404);
    return res.set({ 'Content-Type': image.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' }).send(image.bytes);
  });

  app.get(endpoint, requireAdmin, (_req, res) => success(res, summarize(list())));
  app.get(endpoint + '/:id', requireAdmin, (req, res) => {
    const promo = list().find(item => item._id === req.params.id);
    return promo ? success(res, promo) : fail(res, 'Promotion not found.', 404);
  });
  app.post(endpoint + '/import', requireAdmin, (req, res) => {
    const rows = req.body?.promotions;
    if (!Array.isArray(rows) || !rows.length || rows.length > 500) return fail(res, 'Import between 1 and 500 promotions.');
    const promotions = list();
    const fingerprints = new Set(promotions.map(fingerprint));
    const added = [];
    const now = new Date().toISOString();
    for (const [index, row] of rows.entries()) {
      try {
        const data = normalize(row ?? {});
        const key = fingerprint(data);
        if (fingerprints.has(key)) continue;
        fingerprints.add(key);
        added.push({ ...data, _id: randomUUID(), createdAt: parseDate(row.createdAt) || now, updatedAt: parseDate(row.updatedAt) || now });
      } catch (error) {
        return fail(res, 'Row ' + (index + 2) + ' — ' + error.message);
      }
    }
    return added.length ? save(res, [...promotions, ...added]) : success(res, summarize(promotions));
  });

  app.post(endpoint + '/bulk', requireAdmin, (req, res) => {
    const { ids, action } = req.body ?? {};
    if (!Array.isArray(ids) || !ids.length || !['enable', 'disable', 'delete'].includes(action)) return fail(res, 'Select promotions and an action.');
    const selected = new Set(ids);
    const promotions = list();
    const updatedAt = new Date().toISOString();
    if (action === 'delete') return save(res, promotions.filter(promo => !selected.has(promo._id)));
    const isActive = action === 'enable';
    if (isActive && promotions.some(promo => selected.has(promo._id) && ![promo.title?.en, promo.title?.ar, promo.message?.en, promo.message?.ar].some(Boolean))) {
      return fail(res, 'Enter a title or message before enabling each promotion.');
    }
    return save(res, promotions.map(promo => selected.has(promo._id) && promo.isActive !== isActive
      ? { ...promo, isActive, updatedAt } : promo));
  });

  function saveOne(req, res, { legacy = false, create = false } = {}) {
    const promotions = list();
    const previous = create ? undefined : legacy ? promotions[0] : promotions.find(promo => promo._id === req.params.id);
    if (!previous && !create && !legacy) return fail(res, 'Promotion not found.', 404);
    const body = req.body ?? {};
    let data;
    try {
      data = normalize(legacy ? { ...defaultPromo, ...previous, ...body, delayMs: body.openDelayMs } : body, { legacy });
    } catch (error) {
      return fail(res, error.message);
    }
    const next = { ...data, _id: previous?._id ?? randomUUID(), createdAt: previous?.createdAt ?? new Date().toISOString(), updatedAt: new Date().toISOString() };
    const updated = previous ? promotions.map(promo => promo._id === next._id ? next : promo) : [...promotions, next];
    if (!legacy) return save(res, updated);
    store.setSetting(settingsKey, updated);
    return success(res, { promotion: next, openDelayMs: next.delayMs });
  }

  app.post(endpoint, requireAdmin, (req, res) => saveOne(req, res, { create: true }));
  app.put(endpoint + '/:id', requireAdmin, (req, res) => saveOne(req, res));
  app.get('/api/admin/promotion', requireAdmin, (_req, res) => {
    const promotion = list()[0] ?? null;
    return success(res, { promotion, openDelayMs: promotion?.delayMs ?? 1500 });
  });
  app.put('/api/admin/promotion', requireAdmin, (req, res) => saveOne(req, res, { legacy: true }));
}
