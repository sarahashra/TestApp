import { randomUUID } from 'node:crypto';

const key = 'adminStores';
const dateOk = date => date === '' || (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

function addPeriod(date, interval) {
  const next = new Date(date + 'T00:00:00Z');
  const day = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + (interval === 'Yearly' ? 12 : 1));
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, lastDay));
  return next.toISOString().slice(0, 10);
}

export function registerStoresAdmin(app, store, requireAdmin) {
  const endpoint = '/api/admin/tenants';
  const list = () => store.getSetting(key, [{
    id: 'main', subdomain: 'www', name: 'Main store', description: '', status: 'Active',
    interval: 'Yearly', start: '', end: '',
  }]);
  const show = (res, rows) => res.set('Cache-Control', 'no-store').json({
    success: true, data: rows.map(row => ({
      ...row, expired: Boolean(row.end && row.end < today()), plan: 'Default',
    })),
  });
  const invalid = (res, message) => res.status(400).json({ success: false, message });
  app.get(endpoint, requireAdmin, (_req, res) => show(res, list()));
  app.post(endpoint, requireAdmin, (req, res) => {
    const rows = [...list()];
    const { action, ids, records } = req.body || {};
    if (action === 'save' || action === 'import') {
      if (!Array.isArray(records) || !records.length || records.length > 100 || (action === 'save' && records.length !== 1)) {
        return invalid(res, 'Choose valid store records.');
      }
      for (const record of records) {
        const { id, name, description, status, interval, start, end } = record || {};
        const subdomain = typeof record?.subdomain === 'string' ? record.subdomain.trim().toLowerCase() : '';
        const index = action === 'save' && id ? rows.findIndex(row => row.id === id) : -1;
        if ((action === 'save' && id && index < 0) || typeof name !== 'string' || !name.trim() || name.length > 100 ||
          typeof description !== 'string' || description.length > 1000 ||
          !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(subdomain) || !['Active', 'Suspended', 'Trial'].includes(status) ||
          !['Monthly', 'Yearly'].includes(interval) || !dateOk(start) || !dateOk(end) || (start && end && start > end)) {
          return invalid(res, 'Check the store name, subdomain and subscription dates.');
        }
        if (rows.some((row, position) => position !== index && row.subdomain === subdomain)) {
          return invalid(res, 'This subdomain already exists.');
        }
        if (id === 'main' && index >= 0 && subdomain !== 'www') return invalid(res, 'The main store uses www.');
        const entry = { id: index < 0 ? randomUUID() : id, subdomain, name: name.trim(), description, status, interval, start, end };
        if (index < 0) rows.push(entry);
        else rows[index] = entry;
      }
      store.setSetting(key, rows);
      return show(res, rows);
    }
    if (!['pause', 'resume', 'renew', 'delete'].includes(action) || !Array.isArray(ids) ||
      !ids.length || ids.some(id => !rows.some(row => row.id === id))) return invalid(res, 'Select stores and an action.');
    if (action === 'delete' && ids.includes('main')) return invalid(res, 'The main store cannot be deleted.');
    if (action === 'resume' && rows.some(row => ids.includes(row.id) && row.end && row.end < today())) {
      return invalid(res, 'Renew the expired subscription before resuming.');
    }
    const updated = rows.filter(row => action !== 'delete' || !ids.includes(row.id)).map(row => {
      if (!ids.includes(row.id)) return row;
      if (action === 'renew') {
        const start = row.end > today() ? row.end : today();
        return { ...row, status: 'Active', start, end: addPeriod(start, row.interval) };
      }
      return { ...row, status: action === 'pause' ? 'Suspended' : 'Active' };
    });
    store.setSetting(key, updated);
    return show(res, updated);
  });
}
