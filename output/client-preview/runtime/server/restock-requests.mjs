import { createHash, randomUUID } from 'node:crypto';

const key = 'restockRequests';
const text = value => typeof value === 'string' ? value.trim() : '';
const catalogName = value => text(value).toLowerCase().replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ');
const validEmail = email => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const validPhone = phone => /^\+?\d{8,15}$/.test(phone);
const isoDate = date => typeof date === 'string' && Number.isFinite(Date.parse(date)) && new Date(date).toISOString() === date;
const sameVariant = (a, b) => a.productId === b.productId && a.color === b.color && a.size === b.size;
const sameContact = (a, b) => Boolean((a.phone && b.phone && a.phone.replace(/^\+/, '').replace(/^01/, '201') ===
  b.phone.replace(/^\+/, '').replace(/^01/, '201')) || (a.email && a.email === b.email));

export function mergeReferenceRestock(requests, source, products) {
  if (!Array.isArray(source) || !source.length || source.length > 500) throw new Error('Choose a valid queue snapshot.');
  const byName = new Map(products.map(product => [catalogName(product.name.en), product.id]));
  const merged = [...requests];
  let added = 0;
  let corrected = 0;
  for (const row of source) {
    const productName = text(row?.productName);
    const productId = byName.get(catalogName(productName));
    const phone = text(row?.phone).replace(/[\s()-]/g, '');
    const email = text(row?.email).toLowerCase();
    const color = text(row?.color);
    const size = text(row?.size);
    const status = row?.status === 'notified' ? 'contacted' : row?.status;
    const { createdAt, updatedAt, queuePosition, locale } = row || {};
    if (!productId) throw new Error('Product not found in the local catalog: ' + productName);
    if ((!phone && !email) || (phone && !validPhone(phone)) || (email && !validEmail(email)) ||
      color.length > 120 || size.length > 120 || !isoDate(createdAt) || (updatedAt && !isoDate(updatedAt)) ||
      !Number.isInteger(queuePosition) || queuePosition < 1 || !['en', 'ar', ''].includes(locale) ||
      !['pending', 'contacted', 'cancelled'].includes(status)) throw new Error('A reference queue record is invalid.');
    const id = 'reference-' + createHash('sha256').update(JSON.stringify([productId, color, size, phone, email, createdAt])).digest('hex');
    const entry = { id, productId, productName, phone, email, color, size, status, queuePosition, locale, createdAt, updatedAt };
    const duplicate = merged.findIndex(existing => existing.id === id || (sameVariant(existing, entry) && sameContact(existing, entry) &&
      (existing.createdAt.slice(0, 16) === createdAt.slice(0, 16) || (existing.status === 'pending' && status === 'pending'))));
    if (duplicate >= 0) {
      const existing = merged[duplicate];
      if (existing.id.startsWith('reference-') && existing.status === 'pending' && status === 'pending' &&
        Math.abs(Date.parse(existing.createdAt) - Date.parse(createdAt)) === 3600000) {
        merged[duplicate] = { ...existing, createdAt };
        corrected++;
      }
      continue;
    }
    merged.push(entry);
    added++;
  }
  return { requests: merged.sort((a, b) => a.createdAt.localeCompare(b.createdAt)), added, corrected };
}

export function registerRestockRequests(app, store, requireAdmin) {
  const getRequests = () => store.getSetting(key, []);
  app.post('/api/store/restock-notifications', (req, res) => {
    const product = store.getProductByIdOrSlug(text(req.body?.productId));
    const phone = text(req.body?.phone).replace(/[\s()-]/g, '');
    const email = text(req.body?.email).toLowerCase();
    const color = text(req.body?.color);
    const size = text(req.body?.size);
    if (!product || product.status !== 'ACTIVE') return res.status(404).json({success:false, message:'Product not found.'});
    if (!validPhone(phone) || (email && !validEmail(email))) {
      return res.status(400).json({success:false, message:'Enter a valid phone number and email.'});
    }
    const variant = product.variants.find(entry => entry.color === color && entry.size === size);
    if (product.variants.length ? !variant : !((!product.colors.length || product.colors.some(entry => entry.color === color)) &&
      (!product.sizes.length || product.sizes.includes(size)))) {
      return res.status(400).json({success:false, message:'Select a valid product variant.'});
    }
    if ((variant?.stock ?? product.stock) > 0) return res.status(400).json({success:false, message:'This item is in stock.'});

    const requests = getRequests();
    const queue = requests.filter(entry => entry.status === 'pending' && entry.productId === product.id &&
      entry.color === color && entry.size === size);
    const index = queue.findIndex(entry => sameContact(entry, { phone, email }));
    if (index >= 0) {
      return res.status(409).json({success:false, alreadySubscribed:true, code:'restock.already_subscribed', queuePosition:index + 1});
    }
    store.setSetting(key, [...requests, {
      id:randomUUID(), productId:product.id, productName:product.name.en, color, size, phone, email,
      status:'pending', createdAt:new Date().toISOString(), queuePosition:queue.length + 1,
      locale: ['en', 'ar'].includes(req.body?.locale) ? req.body.locale : '',
    }]);
    return res.status(201).json({success:true, data:{queuePosition:queue.length + 1}});
  });

  app.get('/api/admin/restock-requests', requireAdmin, (_req, res) => {
    const positions = new Map();
    const requests = getRequests().map(entry => {
      if (entry.status !== 'pending') return entry;
      const variantKey = JSON.stringify([entry.productId, entry.color, entry.size]);
      const queuePosition = (positions.get(variantKey) || 0) + 1;
      positions.set(variantKey, queuePosition);
      return { ...entry, queuePosition };
    });
    res.set('Cache-Control', 'no-store').json({success:true, data:{requests}});
  });

  if (process.env.LOCAL_RESTOCK_IMPORT === '1') {
    app.post('/api/admin/restock-requests/import', requireAdmin, (req, res) => {
      if (req.admin.role !== 'super_admin' || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
        !['127.0.0.1', 'localhost'].includes(req.hostname)) return res.sendStatus(403);
      try {
        const { requests, added, corrected } = mergeReferenceRestock(getRequests(), req.body?.records, store.listProducts());
        if (added || corrected) store.setSetting(key, requests);
        return res.set('Cache-Control', 'no-store').json({ success: true, data: { added, corrected, total: requests.length } });
      } catch (error) {
        return res.status(400).json({ success: false, message: error.message });
      }
    });
  }

  app.patch('/api/admin/restock-requests/:id', requireAdmin, (req, res) => {
    const {status} = req.body || {};
    if (!['pending', 'contacted', 'cancelled'].includes(status)) return res.status(400).json({success:false, message:'Invalid request status.'});
    const requests = getRequests();
    if (!requests.some(entry => entry.id === req.params.id)) return res.status(404).json({success:false, message:'Request not found.'});
    store.setSetting(key, requests.map(entry => entry.id === req.params.id && entry.status !== status ?
      {...entry, status, updatedAt:new Date().toISOString()} : entry));
    return res.json({success:true});
  });
}
