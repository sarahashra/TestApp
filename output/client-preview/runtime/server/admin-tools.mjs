import { randomUUID } from 'node:crypto';
import { applyLoyaltyPoints } from './loyalty.mjs';

export function registerAdminTools(app, store, requireAdmin) {
  const costPath = '/api/admin/cost-collections';
  const list = () => store.getSetting('costCollections', []);
  const send = (res, data) => res.set('Cache-Control', 'no-store').json({ success: true, data });
  const bad = (res, message) => res.status(400).json({ success: false, message });
  app.get(costPath, requireAdmin, (_req, res) => send(res, list()));
  app.post(costPath, requireAdmin, (req, res) => {
    const { records, remove } = req.body || {};
    let rows = list();
    if (typeof remove === 'string') {
      if (!rows.some(row => row.id === remove)) return bad(res, 'Collection not found.');
      rows = rows.filter(row => row.id !== remove);
    } else {
      if (!Array.isArray(records) || !records.length || records.length > 100) return bad(res, 'Choose valid collections.');
      for (const record of records) {
        const { id, name, items } = record || {};
        if (typeof name !== 'string' || !name.trim() || name.length > 100 || !Array.isArray(items) ||
          !items.length || items.length > 200 || items.some(item => !item || typeof item.name !== 'string' ||
            !item.name.trim() || item.name.length > 100 || !Number.isInteger(item.units) || item.units < 1 || item.units > 100000 ||
            !Number.isFinite(item.cost) || item.cost < 0 || item.cost > 1e7)) return bad(res, 'Enter a collection name, products, units and valid costs.');
        if (id && !rows.some(row => row.id === id)) return bad(res, 'Collection not found.');
        if (rows.some(row => row.id !== id && row.name.toLowerCase() === name.trim().toLowerCase())) return bad(res, 'Collection name already exists.');
        const entry = { id: id || randomUUID(), name: name.trim(), updatedAt: new Date().toISOString(),
          items: items.map(({ name, units, cost }) => ({ name: name.trim(), units, cost: Math.round(cost * 100) / 100 })) };
        rows = [entry, ...rows.filter(row => row.id !== id)];
      }
    }
    store.setSetting('costCollections', rows);
    return send(res, rows);
  });

  const balances = () => store.getSetting('loyaltyLedger', {});
  const accounts = () => store.getSetting('customerDirectory', []).map(({ id, name, email }) => ({
    id, name, email, balance: balances()[id]?.balance ?? 0,
  }));
  app.get('/api/admin/loyalty', requireAdmin, (_req, res) => send(res, accounts()));
  app.post('/api/admin/loyalty', requireAdmin, (req, res) => {
    const { id, points, reason } = req.body || {};
    const guest = typeof id === 'string' && id.startsWith('email:') && Object.hasOwn(balances(), id);
    if ((!guest && !accounts().some(row => row.id === id)) || !Number.isInteger(points) || !points || Math.abs(points) > 1e6 ||
      typeof reason !== 'string' || !reason.trim() || reason.length > 160) return bad(res, 'Choose a customer and enter points and a reason.');
    if (!applyLoyaltyPoints(store, id, points, reason.trim())) return bad(res, 'Points cannot exceed the customer balance.');
    return send(res, accounts());
  });
}
