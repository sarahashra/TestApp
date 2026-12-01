import { createHash, randomUUID } from 'node:crypto';

export const defaultLoyalty = {
  type: 'points', amount: 100, minimum: 0, validity: 30, usageLimit: 1, maximum: 0,
  prefix: 'NISA', expiry: 335, allowMultiple: true, completed: true, completedMode: 'order', completedPoints: 10,
  repeat: false, repeatOrders: 3, repeatPoints: 0, referrals: false, referralPoints: 0,
};
const clean = value => typeof value === 'string' ? value.trim() : '';
const emailKey = value => clean(value).toLowerCase();
const phoneKey = value => clean(value).replace(/\D/g, '').replace(/^01/, '201');
const settings = store => ({ ...defaultLoyalty, ...store.getSetting('loyaltySettings', {}) });
const referralCode = id => 'NISA-' + createHash('sha256').update(id).digest('hex').slice(0, 12).toUpperCase();
const accountId = (store, address) => {
  const email = emailKey(address);
  return email && (store.getSetting('customerDirectory', []).find(user => emailKey(user.email) === email)?.id || 'email:' + email);
};

export function applyLoyaltyPoints(store, id, points, description, source) {
  if (!id || !Number.isInteger(points) || !points) return false;
  const ledger = store.getSetting('loyaltyLedger', {});
  const previous = ledger[id] ?? { balance: 0, transactions: [] };
  if (previous.balance + points < 0 || (source && previous.transactions.some(row => row.source === source)) ||
    (source?.startsWith('order:') && Object.values(ledger).some(row => row.transactions.some(tx => tx.source === source)))) return false;
  const tx = { _id: randomUUID(), points, description, createdAt: new Date().toISOString(), source };
  store.setSetting('loyaltyLedger', { ...ledger, [id]: {
    balance: previous.balance + points, transactions: [tx, ...previous.transactions],
  } });
  return true;
}

export function rewardCompletedOrder(store, order) {
  const config = settings(store);
  if (!order || order.status !== 'delivered') return;
  const id = accountId(store, order.customer_email);
  if (!id) return;
  if (config.referrals && config.referralPoints > 0) {
    const rows = store.getSetting('loyaltyReferrals', []);
    const pending = rows.find(row => row.email === emailKey(order.customer_email) && row.status === 'Pending');
    if (pending && applyLoyaltyPoints(store, pending.referrerId, config.referralPoints, 'Referral reward', 'referral:' + pending.id)) {
      store.setSetting('loyaltyReferrals', rows.map(row => row.id === pending.id ? {
        ...row, status: 'Rewarded', rewardedAt: new Date().toISOString(),
      } : row));
    }
  }
  if (config.completed) {
    const points = config.completedMode === 'spent' ? Math.floor(order.total * config.completedPoints) : config.completedPoints;
    applyLoyaltyPoints(store, id, points, 'Completed order ' + order.order_number, 'order:' + order.id);
  }
  if (config.repeat && config.repeatPoints > 0) {
    const count = store.listOrders().filter(row => row.status === 'delivered' && emailKey(row.customer_email) === emailKey(order.customer_email)).length;
    const tiers = Math.floor(count / config.repeatOrders);
    if (tiers) applyLoyaltyPoints(store, id, config.repeatPoints, 'Repeat-purchase bonus', 'repeat:' + tiers);
  }
}

export function recordLoyaltyReferral(store, user, value, existingUsers) {
  const email = emailKey(user.email);
  const code = clean(value).toUpperCase();
  if (!settings(store).referrals || !/^NISA-[A-F0-9]{12}$/.test(code) ||
    existingUsers.some(entry => emailKey(entry.email) === email && !entry.id.startsWith('customer:'))) return;
  const referrer = existingUsers.find(entry => referralCode(entry.id) === code);
  if (!referrer || referrer.id === user.id || emailKey(referrer.email) === email) return;
  const rows = store.getSetting('loyaltyReferrals', []);
  if (rows.some(row => row.email === email)) return;
  if (store.listOrders().some(row => row.status === 'delivered' && emailKey(row.customer_email) === email)) return;
  store.setSetting('loyaltyReferrals', [{ id: randomUUID(), referrerId: referrer.id, name: user.name || email,
    email, date: new Date().toISOString(), status: 'Pending' }, ...rows]);
}

export function loyaltyAccount(store, user) {
  const ledger = store?.getSetting('loyaltyLedger', {}) ?? {};
  const email = emailKey(user.email);
  const records = [...new Set([user.id, email && 'email:' + email])].map(id => ledger[id]).filter(Boolean);
  const coupons = { available: [], used: [], expired: [] };
  for (const coupon of store?.getSetting('loyaltyCoupons', []) ?? []) {
    if (coupon.email !== email) continue;
    const bucket = Date.parse(coupon.expiresAt) <= Date.now() ? 'expired' : coupon.used >= coupon.limit ? 'used' : 'available';
    coupons[bucket].push({ _id: coupon._id, code: coupon.code, type: coupon.type === 'percentage' ? 'PERCENT' : 'FIXED', value: coupon.amount });
  }
  const referrals = store?.getSetting('loyaltyReferrals', []).filter(row => row.referrerId === user.id) ?? [];
  const referral = store && settings(store).referrals && !user.id.startsWith('email:') ? {
    code: referralCode(user.id), pending: referrals.filter(row => row.status === 'Pending').length,
    rewarded: referrals.filter(row => row.status === 'Rewarded').length,
  } : undefined;
  return { balance: records.reduce((sum, row) => sum + row.balance, 0),
    transactions: records.flatMap(row => row.transactions).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), coupons, referral };
}

export function loyaltyCoupon(store, code, email, subtotal) {
  const coupon = store.getSetting('loyaltyCoupons', []).find(row => row.code === clean(code).toUpperCase());
  if (!coupon || !coupon.email || coupon.email !== emailKey(email) || coupon.used >= coupon.limit ||
    Date.parse(coupon.expiresAt) <= Date.now() || subtotal < coupon.minimum) return null;
  const raw = coupon.type === 'percentage' ? subtotal * coupon.amount / 100 : coupon.amount;
  return { coupon, amount: Math.round(Math.min(raw, coupon.maximum || Infinity, subtotal) * 100) / 100 };
}

export function redeemLoyaltyCoupon(store, coupon) {
  store.setSetting('loyaltyCoupons', store.getSetting('loyaltyCoupons', []).map(row =>
    row.code === coupon.code ? { ...row, used: row.used + 1 } : row));
}

export function registerLoyalty(app, store, requireAdmin, env = process.env, request = fetch) {
  const path = '/api/admin/loyalty';
  const invitations = () => store.getSetting('loyaltyInvitations', []);
  const submissions = () => store.getSetting('loyaltySubmissions', []);
  const updateSubmission = (id, fields) => store.setSetting('loyaltySubmissions',
    submissions().map(row => row.id === id ? { ...row, ...fields } : row));
  const sender = env.LOYALTY_FROM || env.NEWSLETTER_FROM;
  const emailEnabled = Boolean(env.RESEND_API_KEY && sender);
  const sending = new Set();
  async function sendRewardEmail(row) {
    if (!emailEnabled) return 'unconfigured';
    if (row.emailStatus === 'sent') return 'sent';
    if (sending.has(row.id)) return 'sending';
    if (row.emailAttemptAt && Date.now() - Date.parse(row.emailAttemptAt) >= 24 * 3600000) return 'expired';
    sending.add(row.id);
    updateSubmission(row.id, { emailAttemptAt: row.emailAttemptAt || new Date().toISOString() });
    let emailStatus = 'failed';
    try {
      const details = row.reward.code ? 'Your coupon code is ' + row.reward.code + '.' : 'You earned ' + row.reward.points + ' loyalty points.';
      const response = await request('https://api.resend.com/emails', {
        method: 'POST', signal: AbortSignal.timeout(6000),
        headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json',
          'Idempotency-Key': 'nisa-loyalty/' + row.id },
        body: JSON.stringify({ from: sender, to: row.email, subject: 'Your Nisa feedback reward',
          text: 'Thank you for your feedback. ' + details }),
      });
      if (response.ok) emailStatus = 'sent';
    } catch { /* The approved reward remains available for a retry. */ }
    finally { sending.delete(row.id); }
    return emailStatus;
  }
  const customers = () => store.getSetting('customerDirectory', []);
  const send = (res, data) => res.set('Cache-Control', 'no-store').json({ success: true, data });
  const invalid = (res, message) => res.status(400).json({ success: false, message });
  const orders = () => store.listOrders().filter(row => row.status === 'delivered' &&
    (row.customer_email || row.customer_phone) && row.items?.some(item => item.productId));
  const findOrder = id => orders().find(order => order.id === id);
  const inviteStatus = invite => invite.used ? 'used' : Date.parse(invite.expiresAt) <= Date.now() ? 'expired' : 'active';
  const products = order => {
    const ids = new Set(order?.items.map(item => item.productId) ?? []);
    return store.listProducts().filter(product => ids.has(product.id)).map(({ id, name, defaultImage }) => ({ id, name, image: defaultImage }));
  };
  const verify = (order, body) => order && Boolean((emailKey(body?.email) && emailKey(body.email) === emailKey(order.customer_email)) ||
    (phoneKey(body?.phone) && phoneKey(body.phone) === phoneKey(order.customer_phone)));
  const accountRows = () => {
    const known = new Map(customers().map(user => [user.id, user]));
    return [...known.values(), ...Object.keys(store.getSetting('loyaltyLedger', {})).filter(id => id.startsWith('email:') &&
      ![...known.values()].some(user => emailKey(user.email) === id.slice(6))).map(id => ({ id, name: '', email: id.slice(6) }))]
      .map(user => ({ id:user.id, name:user.name, email:user.email, ...loyaltyAccount(store, user) }));
  };
  app.get(path + '/overview', requireAdmin, (_req, res) => send(res, {
    settings: settings(store), accounts: accountRows(), invitations: invitations().map(row => ({ ...row, status: inviteStatus(row) })),
    submissions: submissions(), referrals: store.getSetting('loyaltyReferrals', []), candidates: orders().map(order => ({
      id: order.id, number: order.order_number, name: order.customer_name, email: order.customer_email, phone: order.customer_phone,
      items: order.items.reduce((sum, item) => sum + item.quantity, 0), total: order.total, date: order.created_at,
    })),
  }));
  app.put(path + '/settings', requireAdmin, (req, res) => {
    const values = req.body || {};
    const {
      type, amount, minimum, validity, usageLimit, maximum, prefix, expiry, allowMultiple, completed, completedMode,
      completedPoints, repeat, repeatOrders, repeatPoints, referrals, referralPoints,
    } = values;
    const int = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
    const money = value => Number.isFinite(value) && value >= 0 && value <= 1e6;
    if (!['fixed','percentage','points'].includes(type) || !money(amount) || amount <= 0 ||
      (type === 'percentage' && amount > 100) || (type === 'points' && !Number.isInteger(amount)) ||
      !money(minimum) || !money(maximum) || !int(validity,1,3650) || !int(usageLimit,1,1000) || !int(expiry,1,3650) ||
      typeof prefix !== 'string' || !/^[A-Z0-9]{1,16}$/.test(prefix) ||
      ![allowMultiple,completed,repeat,referrals].every(value => typeof value === 'boolean') ||
      !['order','spent'].includes(completedMode) || !int(completedPoints,0,10000) ||
      !int(repeatOrders,2,1000) || !int(repeatPoints,0,10000) || !int(referralPoints,0,10000)) return invalid(res, 'Check the reward amounts and rules.');
    const next = { type, amount, minimum, validity, usageLimit, maximum, prefix, expiry, allowMultiple, completed,
      completedMode, completedPoints, repeat, repeatOrders, repeatPoints, referrals, referralPoints };
    store.setSetting('loyaltySettings', next);
    return send(res, next);
  });
  app.post(path + '/invitations', requireAdmin, (req, res) => {
    const { ids, expiry } = req.body || {};
    const known = new Map(orders().map(order => [order.id, order]));
    if (!Array.isArray(ids) || !ids.length || ids.length > 500 || ids.some(id => !known.has(id)) ||
      !Number.isInteger(expiry) || expiry < 1 || expiry > 3650) return invalid(res, 'Choose delivered orders and a valid expiry.');
    const existing = invitations();
    const next = [...existing];
    for (const id of new Set(ids)) {
      if (existing.some(row => row.orderId === id && (inviteStatus(row) === 'active' || (row.used && !settings(store).allowMultiple)))) continue;
      const order = known.get(id);
      next.push({ token: randomUUID(), orderId: id, name: order.customer_name, createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + expiry * 86400000).toISOString(), used: false });
    }
    store.setSetting('loyaltyInvitations', next);
    return send(res, { created: next.length - existing.length });
  });
  app.patch(path + '/submissions/:id', requireAdmin, async (req, res) => {
    const rows = submissions();
    const current = rows.find(row => row.id === req.params.id);
    const { action, notes } = req.body || {};
    if (action === 'retry-email') {
      if (!current || current.status !== 'approved' || !current.reward) return invalid(res, 'Approve this submission before sending the reward.');
      const emailStatus = await sendRewardEmail(current);
      if (emailStatus !== 'sending') updateSubmission(current.id, { emailStatus });
      return send(res, { emailStatus });
    }
    if (!current || !['approve','reject','notes'].includes(action) || typeof notes !== 'string' || notes.length > 1000 ||
      (action !== 'notes' && current.status !== 'pending')) return invalid(res, 'This submission cannot be updated.');
    const update = { notes };
    if (action === 'approve') {
      const config = settings(store);
      const rewarded = rows.some(row => row.id !== current.id && row.orderId === current.orderId && row.productId === current.productId &&
        row.status === 'approved' && row.reward);
      if (rewarded && !config.allowMultiple) return invalid(res, 'A reward was already issued for this order and product.');
      if (!current.email) return invalid(res, 'The original order needs an email address before a reward can be issued.');
      update.status = 'approved';
      if (config.type === 'points') {
        applyLoyaltyPoints(store, accountId(store, current.email), config.amount, 'Verified feedback', 'feedback:' + current.id);
        update.reward = { points: config.amount };
      } else {
        const code = config.prefix + '-' + randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase();
        const coupons = store.getSetting('loyaltyCoupons', []);
        store.setSetting('loyaltyCoupons', [...coupons, { _id: code, code, email: current.email, type: config.type,
          amount: config.amount, maximum: config.maximum, minimum: config.minimum, limit: config.usageLimit, used: 0,
          expiresAt: new Date(Date.now() + config.validity * 86400000).toISOString() }]);
        update.reward = { code };
      }
    } else if (action === 'reject') update.status = 'rejected';
    updateSubmission(current.id, update);
    if (action === 'approve') {
      update.emailStatus = await sendRewardEmail({ ...current, ...update });
      updateSubmission(current.id, { emailStatus: update.emailStatus });
    }
    return send(res, update);
  });
  const publicPath = '/api/loyalty/feedback/:token';
  const getInvite = req => invitations().find(row => row.token === req.params.token);
  app.get(publicPath, (req, res) => {
    const invite = getInvite(req);
    if (!invite) return invalid(res, 'Invalid feedback link.');
    return send(res, { status: inviteStatus(invite), products: [] });
  });
  app.post(publicPath + '/products', (req, res) => {
    const invite = getInvite(req);
    const order = invite && findOrder(invite.orderId);
    if (!invite || inviteStatus(invite) !== 'active' || !verify(order, req.body)) return invalid(res, 'Could not verify this order.');
    const query = clean(req.body?.search).toLowerCase();
    return send(res, { products: products(order).filter(product => !query ||
      [product.name.en, product.name.ar].some(name => name?.toLowerCase().includes(query))) });
  });
  app.post(publicPath, (req, res) => {
    const invite = getInvite(req);
    const order = invite && findOrder(invite.orderId);
    if (!invite || inviteStatus(invite) !== 'active' || !verify(order, req.body)) return invalid(res, 'Could not verify this order.');
    const reviews = req.body?.reviews;
    const allowed = new Map(products(order).map(product => [product.id, product]));
    if (!Array.isArray(reviews) || !reviews.length || new Set(reviews.map(row => row?.productId)).size !== reviews.length ||
      reviews.some(row => !allowed.has(row?.productId) || !Number.isInteger(row.rating) || row.rating < 1 || row.rating > 5 ||
        clean(row.feedback).length < 10 || clean(row.feedback).length > 2000)) return invalid(res, 'Check the product, rating and feedback.');
    const createdAt = new Date().toISOString();
    const entries = reviews.map(row => ({ id: randomUUID(), orderId: order.id, orderNumber: order.order_number,
      name: order.customer_name, phone: order.customer_phone, email: emailKey(order.customer_email),
      productId: row.productId, product: allowed.get(row.productId).name.en, rating: row.rating, feedback: clean(row.feedback),
      verified: true, status: 'pending', notes: '', createdAt }));
    store.setSetting('loyaltySubmissions', [...entries, ...submissions()]);
    store.setSetting('loyaltyInvitations', invitations().map(row => row.token === invite.token ? { ...row, used: true } : row));
    res.json({ success: true, message: 'Thank you for your feedback.' });
  });
}
