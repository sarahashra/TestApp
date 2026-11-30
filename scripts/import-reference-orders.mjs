import fs from 'node:fs';
import { db, initSchema } from '../server/db.mjs';
import { createSqliteStore } from '../server/sqlite-store.mjs';

const rows = JSON.parse(fs.readFileSync(0, 'utf8'));
if (!Array.isArray(rows) || !rows.length || rows.some(row => !/^[a-f0-9]{24}$/.test(row.OrderId))) {
  throw new Error('Invalid reference order export.');
}
initSchema();
const store = createSqliteStore();
const normalize = name => name.toLowerCase().replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ').trim();
const catalog = new Map(store.listProducts().map(product => [normalize(product.name.en), product.id]));
const insert = db.prepare(`INSERT INTO orders (
  id, order_number, customer_name, customer_phone, customer_email, city, address,
  items_json, subtotal, shipping_fee, total, status, created_at, updated_at, metadata_json
) VALUES (?, ?, ?, '', ?, '', '', ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`);
let inserted = 0;
db.exec('BEGIN IMMEDIATE');
try {
  for (const row of rows) {
    const total = Number(row.Total);
    const fee = Number(row.DeliveryFee);
    const discount = Number(row.DiscountAmount);
    const status = row.Status.toLowerCase();
    if (!['pending', 'confirmed', 'shipped', 'delivered', 'cancelled', 'refunded'].includes(status) ||
      ![total, fee, discount].every(Number.isFinite) || !Number.isFinite(Date.parse(row.Date)) || !Number.isFinite(Date.parse(row.UpdatedAt))) {
      throw new Error('Invalid order amount, date or status.');
    }
    const items = row.LineItems.split('; ').map(line => {
      const parts = line.match(/^(.*?)\s+×(\d+)$/);
      if (!parts) throw new Error('Invalid order line.');
      const [, name, qty] = parts;
      return { productId: catalog.get(normalize(name)) || '', name, color: '', size: '', quantity: Number(qty), unitPrice: null };
    });
    const metadata = { channel: row.Channel, payment_method: row.PaymentMethod, payment_status: row.PaymentStatus,
      discount_code: row.DiscountCode, discount_amount: discount, reference_imported: true };
    inserted += insert.run(row.OrderId, row.OrderId.slice(-8), row.CustomerName, row.CustomerEmail, JSON.stringify(items),
      total - fee + discount, fee, total, status, row.Date, row.UpdatedAt, JSON.stringify(metadata)).changes;
  }
  db.exec('COMMIT');
} catch (error) {
  db.exec('ROLLBACK');
  throw error;
}
console.log(JSON.stringify({ source: rows.length, inserted, localTotal: store.listOrders().length }));
