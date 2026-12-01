import { randomUUID } from 'node:crypto';
import { initialRoles, permissionGroups, validatePermissions } from './role-permissions.mjs';

const setting = 'directory:roles';
const makeKey = name => name.toUpperCase().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '');
export function readRoles(store) {
  return store.getSetting(setting, initialRoles).map(role => ({
    ...role, key: role.key ?? makeKey(role.name), permissions: role.permissions ?? [],
  }));
}

export function registerAdminRoles(app, store, requireAdmin) {
  const path = '/api/admin/roles';
  const send = (res, data) => res.set('Cache-Control', 'no-store').json({ success: true, data });
  const invalid = (res, message) => res.status(400).json({ success: false, message });
  const save = (res, rows) => { store.setSetting(setting, rows); return send(res, rows); };
  app.get(path, requireAdmin, (_req, res) => send(res, readRoles(store)));
  app.get(path + '/permissions', requireAdmin, (_req, res) => send(res, permissionGroups));
  app.post(path, requireAdmin, (req, res) => {
    const { id, name, status, permissions } = req.body || {};
    const rows = readRoles(store);
    const current = rows.find(row => row.id === id);
    const allowed = validatePermissions(permissions ?? current?.permissions ?? []);
    const key = typeof name === 'string' ? makeKey(name) : '';
    if (!key || name.length > 100 || !['Active', 'Inactive'].includes(status ?? 'Active') || !allowed ||
      (id && !current)) return invalid(res, 'Enter a valid role name and permissions.');
    if (rows.some(row => row.id !== id && (row.name.toLowerCase() === name.trim().toLowerCase() || row.key === (current?.key ?? key)))) {
      return invalid(res, 'That role already exists.');
    }
    const entry = { ...current, id: id || randomUUID(), name: name.trim(), key: current?.key ?? key,
      status: current?.protected ? 'Active' : status ?? current?.status ?? 'Active', permissions: allowed };
    return save(res, current ? rows.map(row => row.id === id ? entry : row) : [...rows, entry]);
  });
  app.post(path + '/bulk', requireAdmin, (req, res) => {
    const { action, ids } = req.body || {};
    const rows = readRoles(store);
    if (!['enable', 'disable', 'delete'].includes(action) || !Array.isArray(ids) || !ids.length ||
      ids.some(id => !rows.some(row => row.id === id))) return invalid(res, 'Choose valid roles and an action.');
    const selected = new Set(ids);
    if (action !== 'enable' && rows.some(row => row.protected && selected.has(row.id))) return invalid(res, 'Administrator cannot be disabled or deleted.');
    if (action === 'delete') {
      const departments = store.getSetting('directory:departments', []);
      store.setSetting('directory:departments', departments.map(row => ({
        ...row, roleIds: (row.roleIds ?? []).filter(id => !selected.has(id) && !(id === 'builtin:staff' && selected.has(initialRoles[1].id))),
      })));
      return save(res, rows.filter(row => !selected.has(row.id)));
    }
    return save(res, rows.map(row => selected.has(row.id) ? { ...row, status: action === 'enable' ? 'Active' : 'Inactive' } : row));
  });
  app.post(path + '/import', requireAdmin, (req, res) => {
    const records = req.body?.records;
    if (!Array.isArray(records) || !records.length || records.length > 500) return invalid(res, 'Choose a valid role export file.');
    const rows = readRoles(store);
    for (const row of records) {
      const name = typeof row?.name === 'string' ? row.name.trim() : '';
      const key = typeof row?.key === 'string' && row.key ? row.key : makeKey(name);
      const permissions = validatePermissions(row?.permissions ?? []);
      if (!name || name.length > 100 || !/^[\p{L}\p{N}_]{1,100}$/u.test(key) || !permissions ||
        !['Active', 'Inactive'].includes(row.status)) return invalid(res, 'The file contains an invalid role.');
      if (rows.some(item => item.key === key || item.name.toLowerCase() === name.toLowerCase())) continue;
      rows.push({ id: randomUUID(), name, key, status: row.status, permissions });
    }
    return save(res, rows);
  });
}
