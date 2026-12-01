import { randomBytes, randomUUID } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const preview = path.dirname(fileURLToPath(import.meta.url));
const workspace = path.resolve(preview, '../..');
const runtime = path.join(preview, 'runtime');
const server = path.join(runtime, 'server');
const data = path.join(server, 'data');
mkdirSync(data, { recursive: true });
for (const file of readdirSync(path.join(workspace, 'server')).filter(name => name.endsWith('.mjs'))) {
  cpSync(path.join(workspace, 'server', file), path.join(server, file));
}
for (const snapshot of ['collected-snapshot.json', 'reference-snapshot.json']) {
  cpSync(path.join(workspace, 'server', 'data', snapshot), path.join(data, snapshot));
}
cpSync(path.join(workspace, 'dist'), path.join(runtime, 'dist'), { recursive: true });
writeFileSync(path.join(runtime, 'dist', 'robots.txt'), 'User-agent: *\nDisallow: /\n');

const config = {
  email: 'preview@nisa.example',
  password: randomBytes(18).toString('base64url'),
  adminSecret: randomBytes(32).toString('hex'),
  customerSecret: randomBytes(32).toString('hex'),
};
const source = new DatabaseSync(path.join(workspace, 'server', 'data', 'nisa.db'), { readOnly: true });
process.chdir(runtime);
const { db, hashPassword, initSchema } = await import('./runtime/server/db.mjs');
initSchema();
const safeKeys = new Set([
  'bestSellerIds', 'categoryMeta', 'categoryProductOrder', 'deliveryMethods', 'hero', 'homeCollections',
  'homeFeatures', 'newArrivalIds', 'productCategories', 'productImages', 'productMeta', 'productOrder',
  'promoBanner', 'promoProductIds', 'promotion', 'settings',
]);
const publicFields = new Set([
  'storeName', 'logo', 'favicon', 'announcementBar', 'seasonalFloatingIcons', 'productsBanner', 'socialLinks',
  'showSocialLinks', 'newsletterEnabled', 'pricingPageEnabled', 'paymentMethodsDisplay', 'contentPages',
  'quickLinks', 'currency', 'currencySymbol', 'discountCodeSupported', 'signupWelcome', 'seoSettings', 'liveViewers',
  'comingSoonMode', 'underConstructionMode', 'comingSoonMessage', 'underConstructionMessage', 'lowStockThreshold', 'stockInfoThreshold',
]);
const now = new Date().toISOString();
const products = source.prepare("SELECT id, name_en, price, discount_price FROM products WHERE status = 'ACTIVE' ORDER BY updated_at DESC").all();
if (!products.length) throw new Error('Preview requires the current local catalog.');

function copyTable(table) {
  const rows = source.prepare(`SELECT * FROM ${table}`).all();
  if (!rows.length) return;
  const columns = Object.keys(rows[0]);
  const insert = db.prepare(`INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`);
  for (const row of rows) insert.run(...columns.map(column => row[column]));
}

source.exec('BEGIN');
db.exec('BEGIN');
try {
  for (const table of ['products', 'categories', 'pages']) copyTable(table);
  const putSetting = db.prepare('INSERT INTO store_settings(key,json,updated_at) VALUES (?,?,?)');
  for (const { key, json, updated_at } of source.prepare('SELECT key,json,updated_at FROM store_settings').all()) {
    if (!safeKeys.has(key)) continue;
    const value = JSON.parse(json);
    const clean = key === 'settings' ? Object.fromEntries(Object.entries(value).filter(([key]) => publicFields.has(key))) : value;
    putSetting.run(key, JSON.stringify(clean), updated_at);
  }
  db.prepare('INSERT INTO admin_users(email,name,role,password_hash,created_at) VALUES (?,?,?,?,?)')
    .run(config.email, 'Nisa Preview', 'super_admin', hashPassword(config.password), now);
  const addOrder = db.prepare(`INSERT INTO orders
    (id,order_number,customer_name,customer_phone,customer_email,city,address,notes,items_json,subtotal,shipping_fee,total,status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const statuses = ['pending','confirmed','shipped','delivered','cancelled','refunded','delivered','delivered','confirmed','pending','delivered','delivered'];
  for (const [index, status] of statuses.entries()) {
    const product = products[index % products.length];
    const date = new Date(Date.now() - index * 86400000).toISOString();
    const price = product.discount_price ?? product.price;
    const item = { productId: product.id, name: product.name_en, productName: product.name_en, qty: 1, quantity: 1, unitPrice: price, price };
    addOrder.run(randomUUID(), `DEMO-${1001 + index}`, `Demo customer ${index + 1}`, '01000000000', `demo${index + 1}@example.invalid`,
      'Cairo', 'Demo address', 'Preview sample', JSON.stringify([item]), price, 50, price + 50, status, date, date);
  }
  db.exec('COMMIT');
} catch (error) {
  db.exec('ROLLBACK');
  throw error;
} finally {
  source.close();
  db.close();
}
writeFileSync(path.join(preview, 'credentials.json'), JSON.stringify(config, null, 2), { flag: 'wx' });
console.log(`Preview prepared with ${products.length} active products and 12 demo orders.`);
