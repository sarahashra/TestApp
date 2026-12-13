// Customer account endpoints the Angular bundle calls but the local server
// lacked: orders list/detail/reorder/refund-request, wishlist (member mode),
// saved addresses, and public order tracking. Built for the React migration
// parity checklist (docs/migration-parity.md).

import { randomUUID } from 'node:crypto';

const wishlistKey = userId => `accountWishlist:${userId}`;
const addressesKey = userId => `accountAddresses:${userId}`;
const refundRequestsKey = 'customerRefundRequests';

const clean = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function registerAccountStorefront(app, store, getCustomer) {
  const requireCustomer = (req, res, next) => {
    const user = getCustomer(req);
    if (!user) return res.status(401).json({ success: false, code: 'errors.auth.login_required', message: 'Sign in required.' });
    req.customer = user;
    next();
  };

  const ownedOrders = userEmail =>
    (store.listOrders ? store.listOrders() : []).filter(
      o => String(o.customer_email || o.customerEmail || '').trim().toLowerCase() === String(userEmail || '').trim().toLowerCase()
    );

  const readWishlist = userId => store.getSetting(wishlistKey(userId), []);
  const writeWishlist = (userId, rows) => store.setSetting(wishlistKey(userId), rows);
  const readAddresses = userId => store.getSetting(addressesKey(userId), []);

  // ---- Orders (signed-in) ----
  app.get('/api/account/orders', requireCustomer, (req, res) => {
    const orders = ownedOrders(req.customer.email);
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const total = orders.length;
    const slice = orders.slice((page - 1) * limit, page * limit);
    res.json({
      success: true,
      data: slice,
      pagination: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  });

  app.get('/api/account/orders/:id', requireCustomer, (req, res) => {
    const order = ownedOrders(req.customer.email).find(o => o.id === req.params.id || o.order_number === req.params.id);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    res.json({ success: true, data: { order } });
  });

  app.post('/api/account/orders/:id/reorder', requireCustomer, (req, res) => {
    const order = ownedOrders(req.customer.email).find(o => o.id === req.params.id || o.order_number === req.params.id);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    const items = (order.items || []).map(item => ({
      productId: item.productId,
      quantity: item.quantity,
      price: item.unitPrice ?? item.price,
    }));
    res.json({ success: true, data: { reorder: { orderId: order.id, items } } });
  });

  app.post('/api/account/orders/:id/refund', requireCustomer, (req, res) => {
    const order = ownedOrders(req.customer.email).find(o => o.id === req.params.id || o.order_number === req.params.id);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    const reason = clean(req.body?.reason, 1000);
    if (!reason) return res.status(400).json({ success: false, message: 'Enter a reason.' });
    const rows = store.getSetting(refundRequestsKey, []);
    const existing = rows.find(r => r.orderId === order.id && r.status !== 'Rejected');
    if (existing) {
      return res.status(409).json({ success: false, code: 'refund.already_in_progress', message: 'A refund request is already in progress.' });
    }
    const row = {
      _id: randomUUID(), orderId: order.id, orderNumber: order.order_number,
      customerEmail: req.customer.email, reason, status: 'Pending',
      createdAt: new Date().toISOString(),
    };
    store.setSetting(refundRequestsKey, [row, ...rows].slice(0, 500));
    res.status(201).json({ success: true, data: { refund: row } });
  });

  // ---- Public tracking (order number/id + phone) ----
  app.get('/api/orders/track', (req, res) => {
    const orderId = clean(req.query.orderId, 120);
    const phone = clean(req.query.phone, 40).replace(/[^\d+]/g, '');
    if (!orderId || !phone) {
      return res.status(400).json({ success: false, message: 'Order number and phone are required.' });
    }
    const all = store.listOrders ? store.listOrders() : [];
    const order = all.find(
      o => (o.id === orderId || o.order_number === orderId) &&
        String(o.customer_phone || '').replace(/[^\d+]/g, '') === phone
    );
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    res.json({
      success: true,
      data: {
        order: {
          id: order.id, orderNumber: order.order_number, status: order.status,
          total: order.total, createdAt: order.created_at,
        },
      },
    });
  });

  // ---- Wishlist (member mode; bundle tolerates 404 -> local fallback) ----
  app.get('/api/account/wishlist', requireCustomer, (req, res) => {
    res.json({ success: true, data: { wishlist: readWishlist(req.customer.id) } });
  });

  app.post('/api/account/wishlist', requireCustomer, (req, res) => {
    const productId = clean(req.body?.productId, 120);
    if (!productId) return res.status(400).json({ success: false, message: 'productId is required.' });
    const product = store.getProductByIdOrSlug ? store.getProductByIdOrSlug(productId) : null;
    if (!product) return res.status(404).json({ success: false, message: 'Product not found.' });
    let rows = readWishlist(req.customer.id);
    if (!rows.some(r => r.id === product.id)) {
      rows = [{
        id: product.id,
        name: product.name,
        price: product.price,
        discountPrice: product.discountPrice ?? null,
        image: product.defaultImage || product.media?.default?.url || '',
        stock: product.stock,
        status: product.status || 'ACTIVE',
      }, ...rows];
      writeWishlist(req.customer.id, rows);
    }
    res.json({ success: true, data: { wishlist: rows } });
  });

  app.delete('/api/account/wishlist/:id', requireCustomer, (req, res) => {
    const rows = readWishlist(req.customer.id).filter(r => r.id !== req.params.id);
    writeWishlist(req.customer.id, rows);
    res.json({ success: true, data: { wishlist: rows } });
  });

  app.post('/api/account/wishlist/merge', requireCustomer, (req, res) => {
    const ids = Array.isArray(req.body?.productIds) ? req.body.productIds.map(v => clean(v, 120)).filter(Boolean).slice(0, 200) : [];
    let rows = readWishlist(req.customer.id);
    const have = new Set(rows.map(r => r.id));
    for (const productId of ids) {
      if (have.has(productId)) continue;
      const product = store.getProductByIdOrSlug ? store.getProductByIdOrSlug(productId) : null;
      if (!product) continue;
      rows = [{
        id: product.id, name: product.name, price: product.price,
        discountPrice: product.discountPrice ?? null,
        image: product.defaultImage || product.media?.default?.url || '',
        stock: product.stock, status: product.status || 'ACTIVE',
      }, ...rows];
      have.add(product.id);
    }
    writeWishlist(req.customer.id, rows);
    res.json({ success: true, data: { wishlist: rows } });
  });

  // ---- Saved addresses ----
  app.get('/api/account/addresses', requireCustomer, (req, res) => {
    res.json({ success: true, data: { addresses: readAddresses(req.customer.id) } });
  });

  app.post('/api/account/addresses', requireCustomer, (req, res) => {
    const body = req.body || {};
    const row = {
      _id: randomUUID(),
      id: undefined,
      name: clean(body.name, 120), phone: clean(body.phone, 40),
      governorate: clean(body.governorate, 120), city: clean(body.city, 120),
      address: clean(body.address, 500),
      isDefault: Boolean(body.isDefault),
      createdAt: new Date().toISOString(),
    };
    if (!row.name || !row.phone || !row.address) {
      return res.status(400).json({ success: false, message: 'Name, phone and address are required.' });
    }
    let rows = readAddresses(req.customer.id);
    if (row.isDefault || rows.length === 0) {
      rows = rows.map(r => ({ ...r, isDefault: false }));
      row.isDefault = true;
    }
    rows = [row, ...rows];
    store.setSetting(addressesKey(req.customer.id), rows);
    res.status(201).json({ success: true, data: { address: row, addresses: rows } });
  });

  app.patch('/api/account/addresses/:id/default', requireCustomer, (req, res) => {
    const rows = readAddresses(req.customer.id).map(r =>
      (r._id === req.params.id ? { ...r, isDefault: true } : { ...r, isDefault: false }));
    if (!rows.some(r => r._id === req.params.id)) {
      return res.status(404).json({ success: false, message: 'Address not found.' });
    }
    store.setSetting(addressesKey(req.customer.id), rows);
    res.json({ success: true, data: { addresses: rows } });
  });

  app.delete('/api/account/addresses/:id', requireCustomer, (req, res) => {
    const rows = readAddresses(req.customer.id).filter(r => r._id !== req.params.id);
    store.setSetting(addressesKey(req.customer.id), rows);
    res.json({ success: true, data: { addresses: rows } });
  });
}
