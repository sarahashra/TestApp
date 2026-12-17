import express from 'express';
import { notifyStore } from './store-notifications.mjs';
import { randomUUID } from 'node:crypto';
import { imageData, imageFromFile, maxImageBytes } from './uploaded-image.mjs';

const feedbackKey = 'productFeedback';
const adminPath = '/api/admin/feedbacks';
const productPath = '/api/products/:id/feedback';
const reference = {
  id: '6a4ea14b3058a563ab631e55', productId: '6a1c94e5069abfb6949ae918',
  product: { en: 'Deniz Skirt-Pants', ar: 'Deniz Skirt-Pants' },
  customerName: 'Anonymous', title: '', message: 'Perfect', rating: 5,
  image: '/uploads/feedback/feedback-1783537924053-16j63kx.png',
  approved: true, displayOrder: 1, verifiedPurchase: false,
  createdAt: '2026-07-08T19:13:15.454Z', updatedAt: '2026-07-08T19:41:55.121Z',
};

const clean = value => typeof value === 'string' ? value.trim() : '';
const nameKey = value => clean(value).normalize('NFKC').toLowerCase();
const orderFeedback = (a, b) => a.displayOrder - b.displayOrder || b.createdAt.localeCompare(a.createdAt);
const officialImage = row => row.image === reference.image && row.product_name_en === reference.product.en;

export function listProductFeedback(store) {
  const saved = store.getSetting(feedbackKey, null);
  if (Array.isArray(saved)) return saved;
  const legacy = store.listFeedbacks?.();
  if (!legacy) return [reference];
  const products = store.listProducts({ activeOnly: false });
  return legacy.map(row => {
    const original = officialImage(row) ? reference : null;
    const product = products.find(item => nameKey(row.product_name_en) === nameKey(item.name.en));
    return {
      id: original?.id ?? String(row.id), productId: product?.id ?? original?.productId ?? '',
      product: { en: row.product_name_en, ar: row.product_name_ar },
      customerName: row.customer_name, title: '', message: row.message, rating: row.rating, image: row.image,
      approved: true, displayOrder: original?.displayOrder ?? 0, verifiedPurchase: false,
      createdAt: original?.createdAt ?? row.created_at, updatedAt: original?.updatedAt ?? row.created_at,
    };
  });
}

const imageLink = row => row.image?.startsWith('data:') ? '/api/store/feedback-image/' + encodeURIComponent(row.id) : row.image;

export function publicProductFeedback(rows) {
  return rows.filter(row => row.approved).map(row => ({
    id: row.id, customerName: row.customerName, title: row.title, message: row.message,
    rating: row.rating, image: imageLink(row), verifiedPurchase: row.verifiedPurchase, createdAt: row.createdAt,
  }));
}

export function homeFeedback(store) {
  return listProductFeedback(store).filter(row => row.approved).sort(orderFeedback).map(row => ({
    product: { name: row.product }, customerName: row.customerName, message: row.message, rating: row.rating, image: imageLink(row),
  }));
}

export function ratingSummary(rows) {
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const row of rows) distribution[row.rating]++;
  return { averageRating: rows.length ? Math.round(10 * rows.reduce((sum, row) => sum + row.rating, 0) / rows.length) / 10 : 0,
    totalReviews: rows.length, distribution };
}

function validImage(value) {
  if (!value) return true;
  if (value.startsWith('data:')) return value.length <= 2_800_000 && Boolean(imageData(value));
  if (/^\/uploads\/feedback\/[\w./%-]+\.(?:png|jpe?g|gif|webp)$/i.test(value) && !value.includes('..')) return true;
  const url = URL.parse(value);
  return Boolean(url?.hostname && ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !/\s/.test(value));
}

function validatedFeedback(input, product, previous) {
  const customerName = clean(input.customerName);
  const message = clean(input.message);
  const image = clean(input.image);
  const title = clean(input.title ?? previous?.title);
  const { rating, approved, displayOrder } = input;
  if (!product) throw new Error('Select a product.');
  if (!customerName || customerName.length > 160 || message.length < 2 || message.length > 3000 || title.length > 160) {
    throw new Error('Enter a customer name and message.');
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error('Choose a rating from 1 to 5.');
  if (typeof approved !== 'boolean' || !Number.isSafeInteger(displayOrder) || displayOrder < 0) {
    throw new Error('Choose a publication status and a non-negative display order.');
  }
  if (!validImage(image)) throw new Error('Choose a valid PNG, JPEG, GIF or WebP image up to 2 MB.');
  const now = new Date().toISOString();
  return {
    ...previous, id: previous?.id ?? randomUUID(), productId: product.id, product: product.name,
    customerName, title, message, rating, image, approved, displayOrder,
    verifiedPurchase: previous?.productId === product.id && previous.verifiedPurchase === true,
    reviewerId: previous?.productId === product.id ? previous?.reviewerId : undefined,
    createdAt: previous?.createdAt ?? now, updatedAt: now,
  };
}

function adminRow(row, withImage = false) {
  const { reviewerId, ...feedback } = row;
  return !withImage && feedback.image?.startsWith('data:')
    ? { ...feedback, image: '', hasUploadedImage: true } : feedback;
}

const sameReview = (a, b) => a.productId === b.productId && nameKey(a.customerName) === nameKey(b.customerName) &&
  nameKey(a.message) === nameKey(b.message) && a.rating === b.rating;

export function registerProductFeedback(app, store, requireAdmin, getCustomer) {
  const list = () => listProductFeedback(store);
  const success = (res, data, status = 200) => res.status(status).json({ success: true, data });
  const fail = (res, message, status = 400, code) => res.status(status).json({ success: false, message, ...(code && { code }) });
  const save = rows => store.setSetting(feedbackKey, rows);
  const reply = (res, rows, products) => success(res, { feedbacks: [...rows].sort(orderFeedback).map(row => adminRow(row)), products });
  const lookup = input => (input.productId ? store.getProductByIdOrSlug(clean(input.productId)) : undefined) ??
    (input.productName && store.listProducts({ activeOnly: false }).find(product =>
      [product.name.en, product.name.ar].some(name => nameKey(name) === nameKey(input.productName))));

  app.get(adminPath, requireAdmin, (_req, res) => {
    const products = store.listProducts({ activeOnly: true })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(({ id, name }) => ({ id, name }));
    return reply(res, list(), products);
  });
  app.get(adminPath + '/:id', requireAdmin, (req, res) => {
    const row = list().find(item => item.id === req.params.id);
    return row ? success(res, adminRow(row, true)) : fail(res, 'Feedback not found.', 404);
  });
  app.post(adminPath, requireAdmin, (req, res) => {
    const input = req.body ?? {};
    const rows = list();
    try {
      const row = validatedFeedback({ approved: false, displayOrder: 0, ...input }, lookup(input));
      if (rows.some(item => sameReview(item, row))) return fail(res, 'This feedback already exists.', 409);
      save([...rows, row]);
      return success(res, { id: row.id, feedback: adminRow(row) }, 201);
    } catch (error) {
      return fail(res, error.message);
    }
  });
  app.post(adminPath + '/import', requireAdmin, (req, res) => {
    const imported = req.body?.feedbacks;
    if (!Array.isArray(imported) || !imported.length || imported.length > 500) return fail(res, 'Import between 1 and 500 rows.');
    const rows = list();
    const updated = [...rows];
    for (const [index, input] of imported.entries()) {
      try {
        const id = clean(input?.id);
        const previous = id ? updated.find(row => row.id === id) : undefined;
        const row = validatedFeedback(input ?? {}, lookup(input ?? {}), previous);
        if (updated.some(item => item !== previous && sameReview(item, row))) continue;
        if (previous) {
          const changed = ['productId', 'customerName', 'message', 'rating', 'image', 'approved', 'displayOrder']
            .some(field => row[field] !== previous[field]);
          if (changed) updated[updated.indexOf(previous)] = row;
        }
        else {
          if (/^[\w-]{1,100}$/.test(id)) row.id = id;
          for (const field of ['createdAt', 'updatedAt']) {
            if (input[field] && Number.isFinite(Date.parse(input[field]))) row[field] = new Date(input[field]).toISOString();
          }
          updated.push(row);
        }
      } catch (error) {
        return fail(res, 'Row ' + (index + 2) + ' — ' + error.message);
      }
    }
    save(updated);
    return reply(res, updated);
  });
  app.put(adminPath + '/:id', requireAdmin, (req, res) => {
    const rows = list();
    const previous = rows.find(row => row.id === req.params.id);
    if (!previous) return fail(res, 'Feedback not found.', 404);
    try {
      const row = validatedFeedback(req.body ?? {}, lookup(req.body ?? {}), previous);
      if (rows.some(item => item.id !== row.id && sameReview(item, row))) return fail(res, 'This feedback already exists.', 409);
      const next = rows.map(item => item.id === row.id ? row : item);
      save(next);
      return reply(res, next);
    } catch (error) {
      return fail(res, error.message);
    }
  });
  app.patch(adminPath + '/:id', requireAdmin, (req, res) => {
    const rows = list();
    const { approved } = req.body ?? {};
    if (typeof approved !== 'boolean') return fail(res, 'Choose a publication status.');
    if (!rows.some(row => row.id === req.params.id)) return fail(res, 'Feedback not found.', 404);
    const updated = rows.map(row => row.id === req.params.id ? { ...row, approved, updatedAt: new Date().toISOString() } : row);
    save(updated);
    return reply(res, updated);
  });
  app.delete(adminPath + '/:id', requireAdmin, (req, res) => {
    const rows = list();
    const updated = rows.filter(row => row.id !== req.params.id);
    if (updated.length !== rows.length) save(updated);
    return reply(res, updated);
  });

  app.get('/api/store/feedback-image/:id', (req, res) => {
    const row = list().find(item => item.id === req.params.id && item.approved);
    const image = row && imageData(row.image);
    if (!image) return res.sendStatus(404);
    return res.set({ 'Content-Type': image.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' }).send(image.bytes);
  });

  function eligibility(req) {
    const user = getCustomer(req);
    if (!user) return { reason: 'login_required' };
    const product = store.getProductByIdOrSlug(req.params.id);
    if (!product) return { reason: 'product_not_found' };
    const delivered = product && store.listOrders().some(order => order.status === 'delivered' &&
      nameKey(order.customer_email) === nameKey(user.email) && order.items?.some(item => item.productId === product.id));
    const feedback = list();
    const duplicate = feedback.some(row => row.reviewerId === user.id && row.productId === product.id);
    return { user, product, feedback, verifiedPurchase: delivered, reason: duplicate ? 'already_reviewed' : 'ok' };
  }

  app.get(productPath + '/eligibility', (req, res) => {
    const { reason, verifiedPurchase = false } = eligibility(req);
    res.set('Cache-Control', 'no-store');
    return success(res, { reason, canWrite: reason === 'ok', verifiedPurchase });
  });

  function canSubmit(result, res) {
    if (result.reason === 'ok') return true;
    const errors = {
      login_required: ['Sign in to write a review.', 401, 'errors.feedback.login_required'],
      product_not_found: ['Product not found.', 404, 'errors.feedback.not_eligible'],
      already_reviewed: ['You already reviewed this product.', 409, 'errors.feedback.duplicate'],
    };
    fail(res, ...errors[result.reason]);
    return false;
  }

  function submissionContext(req, res) {
    const user = getCustomer(req);
    if (user) {
      const result = eligibility(req);
      if (!canSubmit(result, res)) return null;
      return result;
    }
    const product = store.getProductByIdOrSlug(req.params.id);
    if (!product) {
      fail(res, 'Product not found.', 404);
      return null;
    }
    return { user: null, product, feedback: listProductFeedback(store), verifiedPurchase: false };
  }

  app.post(productPath + '/upload-image', express.raw({ type: 'multipart/form-data', limit: '3mb' }), async (req, res) => {
    const result = submissionContext(req, res);
    if (!result) return;
    if (!Buffer.isBuffer(req.body)) return fail(res, 'Choose an image.', 400, 'errors.upload.no_image');
    let image;
    try {
      const form = await new Response(req.body, { headers: { 'Content-Type': req.get('Content-Type') } }).formData();
      const file = form.get('image');
      if (file instanceof File && file.size <= maxImageBytes) image = imageFromFile(file.type, Buffer.from(await file.arrayBuffer()));
    } catch { /* An invalid multipart body is handled as an invalid upload. */ }
    if (!image) return fail(res, 'Choose a valid image up to 2 MB.', 400, 'errors.upload.no_image');
    return success(res, { image });
  });

  app.post(productPath, async (req, res) => {
    const result = submissionContext(req, res);
    if (!result) return;
    const { user, product, feedback, verifiedPurchase } = result;
    const input = req.body ?? {};
    if (input.image && !clean(input.image).startsWith('data:')) {
      return fail(res, 'Upload a photo from your device.', 400, 'errors.upload.no_image');
    }
    let row;
    try {
      row = validatedFeedback({ ...input, approved: false, displayOrder: 0 }, product);
    } catch (error) {
      return fail(res, error.message);
    }
    save([...feedback, { ...row, verifiedPurchase, reviewerId: user?.id || '' }]);
    await notifyStore(store, 'feedback', 'A new product review is waiting for approval in Nisa Admin.');
    return success(res, { id: row.id }, 201);
  });
}
