import { rewardCompletedOrder } from './loyalty.mjs';
import { notifyStore } from './store-notifications.mjs';

const statuses = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'];

export function registerOrderAdmin(app, store, requireAdmin) {
  const path = '/api/admin/orders';
  const send = (res, data) => res.set('Cache-Control', 'no-store').json({ success: true, data });
  const reject = (res, code, message) => res.status(code).json({ success: false, message });
  const changeStatus = async (row, status) => {
    const updated = store.updateOrderStatus(row.id, status);
    if (row.status !== 'delivered' && status === 'delivered') rewardCompletedOrder(store, updated);
    if (row.status !== 'cancelled' && status === 'cancelled') await notifyStore(store, 'cancellations', 'Order ' + row.order_number + ' was cancelled.');
    return updated;
  };
  app.get(path, requireAdmin, (_req, res) => send(res, { orders: store.listOrders() }));
  app.patch(path + '/:id', requireAdmin, async (req, res) => {
    const order = store.listOrders().find(row => row.id === req.params.id);
    if (!order) return reject(res, 404, 'Order not found.');
    const { status, paid, discount, note, line, hiddenQuantity } = req.body || {};
    if ([status !== undefined, paid === true, discount !== undefined, hiddenQuantity !== undefined].filter(Boolean).length !== 1) {
      return reject(res, 400, 'Choose one order action.');
    }
    if (status !== undefined) {
      if (!statuses.includes(status) || order.status === 'refunded') return reject(res, 400, 'Invalid order status.');
      return send(res, { order: await changeStatus({ ...order }, status) });
    }
    let update;
    if (paid === true) {
      if (['cancelled', 'refunded'].includes(order.status)) return reject(res, 409, 'This order cannot be marked paid.');
      update = { payment_status: 'PAID' };
    }
    if (discount !== undefined) {
      const maximum = Math.max(0, Number(order.total) + Number(order.manual_discount ?? 0));
      if (typeof discount !== 'number' || !Number.isFinite(discount) || discount < 0 ||
        discount > maximum || (note !== undefined && (typeof note !== 'string' || note.length > 500))) {
        return reject(res, 400, 'Enter a valid discount amount and note.');
      }
      if (order.payment_status === 'PAID' || ['cancelled', 'refunded'].includes(order.status)) {
        return reject(res, 409, 'This order cannot be discounted.');
      }
      const amount = Math.round(discount * 100) / 100;
      update = { manual_discount: amount, manual_discount_note: note || '', total: Math.round((maximum - amount) * 100) / 100 };
    }
    if (hiddenQuantity !== undefined) {
      if (!Number.isInteger(line) || !order.items[line] || !Number.isInteger(hiddenQuantity) || hiddenQuantity < 0 || hiddenQuantity > 10000) {
        return reject(res, 400, 'Enter a valid order line and quantity.');
      }
      update = { items: order.items.map((item, index) => index === line ? { ...item, hiddenQuantity } : item) };
    }
    if (!update) return reject(res, 400, 'Choose an order action.');
    store.updateOrderFields(order.id, update);
    return send(res, { order: store.listOrders().find(row => row.id === order.id) });
  });
  app.post(path + '/bulk', requireAdmin, async (req, res) => {
    const { action, ids, status } = req.body || {};
    const orders = store.listOrders();
    if (action === 'mark-delivered-paid') {
      const delivered = orders.filter(row => row.status === 'delivered' && row.payment_status !== 'PAID');
      for (const row of delivered) store.updateOrderFields(row.id, { payment_status: 'PAID' });
      return send(res, { changed: delivered.length });
    }
    if (!Array.isArray(ids) || !ids.length || !['status', 'delete'].includes(action)) return reject(res, 400, 'Select orders and an action.');
    const chosen = [...new Set(ids)].map(id => orders.find(row => row.id === id));
    if (chosen.some(row => !row)) return reject(res, 404, 'One or more orders were not found.');
    if (action === 'status' && (!statuses.includes(status) || chosen.some(row => row.status === 'refunded'))) {
      return reject(res, 400, 'Choose a valid status for the selected orders.');
    }
    for (const row of chosen) {
      if (action === 'delete') store.updateOrderFields(row.id, { archived: true });
      else await changeStatus({ ...row }, status);
    }
    return send(res, { changed: chosen.length });
  });
  if (process.env.LOCAL_ORDER_IMPORT === '1') {
    app.post(path + '/import-details', requireAdmin, (req, res) => {
      if (req.admin.role !== 'super_admin' || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
        !['127.0.0.1', 'localhost'].includes(req.hostname)) return res.sendStatus(403);
      const orders = new Map(store.listOrders().filter(row => row.reference_imported).map(row => [row.id, row]));
      const entries = req.body?.records;
      if (!Array.isArray(entries) || !entries.length || entries.length > 150) return reject(res, 400, 'Choose valid order details.');
      const updates = [];
      for (const entry of entries) {
        const order = orders.get(entry?.id);
        if (!order || typeof entry.phone !== 'string' || entry.phone.length > 100) {
          return reject(res, 400, 'Invalid order contact records.');
        }
        if (entry.address === undefined && entry.items === undefined && entry.subtotal === undefined) {
          if (!order.reference_detail_imported && entry.phone) updates.push([order.id, { customer_phone: entry.phone }]);
          continue;
        }
        if (typeof entry.address !== 'string' ||
          entry.address.length > 2000 || !Array.isArray(entry.items) || entry.items.length > 100) {
          return reject(res, 400, 'Invalid order detail records.');
        }
        const items = entry.items.map(item => {
          if (!item || typeof item.name !== 'string' || item.name.length > 300 || typeof item.variant !== 'string' ||
            item.variant.length > 150 || !Number.isSafeInteger(item.quantity) || item.quantity < 0 ||
            !Number.isFinite(item.unitPrice) || item.unitPrice < 0 || !Number.isFinite(item.lineTotal) || item.lineTotal < 0) return null;
          const [color, size] = item.variant.includes(' / ') ? item.variant.split(' / ', 2) : ['', item.variant];
          const productId = order.items.find(row => row.name.replace(/\s+/g, ' ').trim() === item.name.replace(/\s+/g, ' ').trim())?.productId || '';
          return { name:item.name, color, size, quantity:item.quantity, unitPrice:item.unitPrice, lineTotal:item.lineTotal, productId };
        });
        if (items.some(item => !item)) return reject(res, 400, 'An order line is invalid.');
        const fields = { customer_phone: entry.phone, address: entry.address, reference_detail_imported: true };
        if (items.length) fields.items = items;
        if (Number.isFinite(entry.subtotal) && entry.subtotal >= 0) fields.subtotal = entry.subtotal;
        updates.push([order.id, fields]);
      }
      for (const [id, fields] of updates) store.updateOrderFields(id, fields, { preserveUpdatedAt: true });
      return send(res, { changed: updates.length });
    });
  }
}
