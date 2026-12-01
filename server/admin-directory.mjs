import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { signAdminToken } from './seed-helpers.mjs';
import { readRoles } from './admin-roles.mjs';

const modules = ['departments'];
const derive = promisify(scrypt);
const managedAdminsKey = 'managedAdminAccounts';
const legacyRoleKeys = { 'builtin:administrator': 'ADMIN', 'builtin:staff': 'USER' };

export async function authenticateManagedAdmin(store, email, password) {
  const account = store.getSetting(managedAdminsKey, []).find(row => row.email === email);
  if (!account || typeof password !== 'string' || password.length > 128) return null;
  const expected = Buffer.from(account.passwordHash, 'hex');
  const hash = await derive(password, account.salt, expected.length);
  if (!timingSafeEqual(hash, expected)) return null;
  const user = { id: account.id, name: account.name, email: account.email, role: 'admin' };
  return { token: signAdminToken(user), user };
}

export function registerAdminDirectory(app, store, requireAdmin) {
  const read = key => store.getSetting(key, []);
  const send = (res, data) => res.set('Cache-Control', 'no-store').json({ success: true, data });
  const invalid = (res, message) => res.status(400).json({ success: false, message });

  app.get('/api/admin/customers', requireAdmin, (_req, res) => {
    const customers = new Map();
    for (const order of store.listOrders()) {
      const key = order.customer_email?.trim().toLowerCase() || order.customer_phone?.replace(/\D/g, '') || order.id;
      const row = customers.get(key) ?? { id: key, name: order.customer_name, email: order.customer_email, phone: order.customer_phone, orders: 0, spent: 0, last: '' };
      row.orders++;
      row.spent += Number(order.total) || 0;
      if (order.created_at > row.last) row.last = order.created_at;
      customers.set(key, row);
    }
    send(res, [...customers.values()].sort((a, b) => b.last.localeCompare(a.last)));
  });
  function users(req) {
    const admins = store.listAdminAccounts?.() ?? [{ id: req.admin.id, name: req.admin.name, email: req.admin.email, role: req.admin.role }];
    const assignments = store.getSetting('directory:userDepartments', {});
    const departments = read('directory:departments');
    return [
      ...[...admins, ...read(managedAdminsKey).map(({ id, name, email }) => ({ id, name, email, role: 'admin' }))]
        .map(admin => ({ ...admin, id: 'admin:' + admin.id, type: 'Admin' })),
      ...read('customerDirectory').map(({ salt, passwordHash, ...user }) => ({ ...user, type: 'Customer' })),
    ].map(user => ({
      ...user, departmentIds: assignments[user.id] ?? [],
      departments: departments.filter(row => assignments[user.id]?.includes(row.id)).map(row => row.name).join(', '),
    }));
  }
  app.get('/api/admin/users', requireAdmin, (req, res) => send(res, users(req)));
  app.post('/api/admin/users', requireAdmin, async (req, res) => {
    if (req.admin.role !== 'super_admin') return res.status(403).json({ success: false, message: 'Only the store owner can manage users.' });
    const { action, password, id, departmentIds } = req.body || {};
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!Array.isArray(departmentIds) || departmentIds.some(value => !read('directory:departments').some(row => row.id === value))) {
      return invalid(res, 'Choose valid departments.');
    }
    let userId = id;
    if (action === 'assign') {
      if (!users(req).some(row => row.id === id)) return invalid(res, 'User not found.');
    } else {
      if (!['admin', 'customer'].includes(action) || !name || name.length > 160 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return invalid(res, 'Enter a valid name and email.');
      }
      if (action === 'admin') {
        if (typeof password !== 'string' || password.length < 12 || password.length > 128) return invalid(res, 'Use a password of 12 to 128 characters.');
        const salt = randomBytes(24).toString('hex');
        const passwordHash = (await derive(password, salt, 64)).toString('hex');
        if (users(req).some(row => row.type === 'Admin' && row.email.toLowerCase() === email)) return invalid(res, 'An administrator already uses that email.');
        const newId = randomUUID();
        store.setSetting(managedAdminsKey, [...read(managedAdminsKey), { id: newId, name, email, salt, passwordHash }]);
        userId = 'admin:' + newId;
      } else {
        const customers = read('customerDirectory');
        if (customers.some(row => row.email.toLowerCase() === email)) return invalid(res, 'A customer already uses that email.');
        userId = 'customer:' + randomUUID();
        store.setSetting('customerDirectory', [{ id: userId, name, email, role: 'customer' }, ...customers]);
      }
    }
    const assignments = store.getSetting('directory:userDepartments', {});
    store.setSetting('directory:userDepartments', { ...assignments, [userId]: [...new Set(departmentIds)] });
    send(res, users(req));
  });
  app.post('/api/admin/users/bulk', requireAdmin, (req, res) => {
    if (req.admin.role !== 'super_admin') return res.status(403).json({ success: false, message: 'Only the store owner can manage users.' });
    const { action, ids } = req.body || {};
    if (action !== 'delete' || !Array.isArray(ids) || !ids.length) {
      return invalid(res, 'Choose valid users to delete.');
    }
    const idSet = new Set(ids.map(String));
    const currentAdminId = 'admin:' + req.admin.id;
    if (idSet.has(currentAdminId)) return invalid(res, 'You cannot delete the currently signed-in owner account.');
    const managed = read(managedAdminsKey).filter(row => !idSet.has('admin:' + row.id));
    store.setSetting(managedAdminsKey, managed);
    const customers = read('customerDirectory').filter(row => !idSet.has(row.id));
    store.setSetting('customerDirectory', customers);
    const assignments = store.getSetting('directory:userDepartments', {});
    for (const id of idSet) delete assignments[id];
    store.setSetting('directory:userDepartments', assignments);
    send(res, users(req));
  });
  const departmentRoles = () => readRoles(store);
  const normalizeRole = (id, roles) => roles.find(role => role.id === id || role.key === legacyRoleKeys[id])?.id;
  const rolesForDepartment = (ids, roles) => [...new Set((ids ?? []).map(id => normalizeRole(id, roles)).filter(Boolean))];
  function departmentRoleIds(ids) {
    const roles = departmentRoles();
    if (!Array.isArray(ids) || ids.some(id => !normalizeRole(id, roles))) return null;
    return rolesForDepartment(ids, roles);
  }
  app.get('/api/admin/departments/role-options', requireAdmin, (_req, res) =>
    send(res, departmentRoles().map(({ id, name }) => ({ id, name }))));
  app.post('/api/admin/departments/bulk', requireAdmin, (req, res) => {
    const { action, ids } = req.body || {};
    const key = 'directory:departments';
    const rows = read(key);
    if (!['enable', 'disable', 'delete'].includes(action) || !Array.isArray(ids) || !ids.length ||
        ids.some(id => !rows.some(row => row.id === id))) return invalid(res, 'Choose valid departments and an action.');
    const selected = new Set(ids);
    const next = action === 'delete' ? rows.filter(row => !selected.has(row.id)) : rows.map(row =>
      selected.has(row.id) ? { ...row, status: action === 'enable' ? 'Active' : 'Inactive' } : row);
    store.setSetting(key, next);
    if (action === 'delete') {
      const assignments = store.getSetting('directory:userDepartments', {});
      store.setSetting('directory:userDepartments', Object.fromEntries(Object.entries(assignments)
        .map(([id, departments]) => [id, departments.filter(departmentId => !selected.has(departmentId))])));
    }
    send(res, next);
  });
  app.post('/api/admin/departments/import', requireAdmin, (req, res) => {
    const records = req.body?.records;
    if (!Array.isArray(records) || !records.length || records.length > 500) return invalid(res, 'Choose a department export file.');
    const key = 'directory:departments';
    const rows = read(key);
    const names = new Set(rows.map(row => row.name.toLowerCase()));
    const additions = [];
    for (const item of records) {
      const name = typeof item?.name === 'string' ? item.name.trim() : '';
      const status = item?.status;
      const roles = departmentRoleIds(item?.roleIds ?? []);
      if (!name || name.length > 100 || !['Active', 'Inactive'].includes(status) || !roles) {
        return invalid(res, 'The file contains an invalid department.');
      }
      const normalized = name.toLowerCase();
      if (names.has(normalized)) continue;
      names.add(normalized);
      additions.push({ id: randomUUID(), name, status, description: '', roleIds: roles });
    }
    const next = [...rows, ...additions];
    if (additions.length) store.setSetting(key, next);
    return send(res, next);
  });
  for (const module of modules) {
    const key = 'directory:' + module;
    const endpoint = '/api/admin/' + module;
    const withMembers = rows => {
      if (module !== 'departments') return rows;
      const assignments = Object.values(store.getSetting('directory:userDepartments', {}));
      const roles = departmentRoles();
      return rows.map(row => ({ ...row, roleIds: rolesForDepartment(row.roleIds, roles),
        members: assignments.filter(ids => ids.includes(row.id)).length }));
    };
    app.get(endpoint, requireAdmin, (_req, res) => send(res, withMembers(read(key))));
    app.post(endpoint, requireAdmin, (req, res) => {
      const { id, name, description = '', status, roleIds } = req.body || {};
      const rows = read(key);
      if (typeof name !== 'string' || !name.trim() || name.length > 100 ||
          typeof description !== 'string' || description.length > 500 || !['Active', 'Inactive'].includes(status) ||
          (id && !rows.some(row => row.id === id))) return invalid(res, 'Enter a valid name and status.');
      if (rows.some(row => row.id !== id && row.name.toLowerCase() === name.trim().toLowerCase())) {
        return invalid(res, 'That name already exists.');
      }
      const record = { id: id || randomUUID(), name: name.trim(), description: description.trim(), status };
      if (module === 'departments') {
        const roles = departmentRoleIds(roleIds ?? rows.find(row => row.id === id)?.roleIds ?? []);
        if (!roles) return invalid(res, 'Choose valid department roles.');
        record.roleIds = roles;
      }
      const next = id ? rows.map(row => row.id === id ? record : row) : [record, ...rows];
      store.setSetting(key, next);
      send(res, withMembers(next));
    });
  }
  const enrichRefunds = (rows) => {
    const orders = store.listOrders();
    const byId = new Map(orders.map(o => [o.id, o]));
    const byNum = new Map(orders.map(o => [o.order_number, o]));
    const coveredOrderIds = new Set();
    const mapped = rows.map(row => {
      const order = byId.get(row.orderId) || byNum.get(row.orderNumber);
      if (order) coveredOrderIds.add(order.id);
      const amount = Number(row.amount || 0);
      const type = row.type || (order && amount >= Number(order.total || 0) ? 'full' : 'partial');
      return {
        ...row,
        orderId: order?.id || row.orderId,
        orderNumber: order?.order_number || row.orderNumber,
        customerName: row.customerName || order?.customer_name || '—',
        customerUserId: row.customerUserId || order?.customer_email || '',
        type,
      };
    });
    for (const order of orders) {
      if (order.status === 'refunded' && !coveredOrderIds.has(order.id)) {
        mapped.push({
          id: order.id.slice(-8),
          orderId: order.id,
          orderNumber: order.order_number,
          customerName: order.customer_name || '—',
          customerUserId: order.customer_email || '',
          amount: Number(order.total || 0),
          reason: 'Full order refund',
          status: 'Refunded',
          type: 'full',
          createdAt: order.updated_at || order.created_at,
        });
      }
    }
    return mapped.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  };
  app.get('/api/admin/refunds', requireAdmin, (_req, res) => send(res, enrichRefunds(read('orderRefunds'))));
  app.post('/api/admin/refunds', requireAdmin, async (req, res) => {
    const { orderId, amount, reason } = req.body || {};
    const order = store.listOrders().find(row => row.id === orderId || row.order_number === orderId);
    if (!order || !Number.isFinite(amount) || amount < 0.01 || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6 ||
        typeof reason !== 'string' || !reason.trim() || reason.length > 500) {
      return invalid(res, 'Choose an existing order, a valid refund amount and a reason.');
    }
    const rows = read('orderRefunds');
    const cents = Math.round(amount * 100);
    const remaining = Math.round(order.total * 100) - rows.filter(row => row.orderId === order.id)
      .reduce((total, row) => total + Math.round(row.amount * 100), 0);
    if (cents > remaining) return invalid(res, 'Refund exceeds the remaining order total.');
    if (cents === remaining) store.updateOrderStatus(order.id, 'refunded');
    const next = [{ id: randomUUID(), orderId: order.id, orderNumber: order.order_number, amount, reason: reason.trim(),
      status: 'Refunded', createdAt: new Date().toISOString() }, ...rows];
    store.setSetting('orderRefunds', next);
    await notifyStore(store, 'refunds', 'A refund was recorded for order ' + order.order_number + '.');
    send(res, enrichRefunds(next));
  });
  app.patch('/api/admin/refunds/:id', requireAdmin, (req, res) => {
    const allowed = ['Pending review', 'Approved', 'Rejected', 'Processing', 'Refunded'];
    const status = typeof req.body?.status === 'string' ? req.body.status.trim() : '';
    if (!allowed.includes(status)) return invalid(res, 'Invalid refund status.');
    const rows = read('orderRefunds');
    let target = rows.find(row => row.id === req.params.id);
    let next = rows;
    if (!target) {
      const order = store.listOrders().find(o => o.status === 'refunded' && o.id.slice(-8) === req.params.id);
      if (!order) return res.status(404).json({ success: false, message: 'Refund not found.' });
      target = {
        id: order.id.slice(-8),
        orderId: order.id,
        orderNumber: order.order_number,
        amount: Number(order.total || 0),
        reason: 'Full order refund',
        status,
        createdAt: order.updated_at || order.created_at,
      };
      next = [target, ...rows];
    } else {
      next = rows.map(row => row.id === req.params.id ? { ...row, status } : row);
    }
    store.setSetting('orderRefunds', next);
    if (status === 'Refunded' && target.orderId) {
      const order = store.listOrders().find(row => row.id === target.orderId);
      if (order) {
        const refundedCents = next.filter(row => row.orderId === order.id && row.status !== 'Rejected')
          .reduce((total, row) => total + Math.round(row.amount * 100), 0);
        if (refundedCents >= Math.round(order.total * 100)) store.updateOrderStatus(order.id, 'refunded');
      }
    }
    send(res, enrichRefunds(next));
  });
}
import { notifyStore } from './store-notifications.mjs';
