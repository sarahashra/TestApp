import fs from 'node:fs/promises';
import { seedFromSnapshot } from '../server/db.mjs';

const reference = JSON.parse(await fs.readFile('server/data/reference-snapshot.json', 'utf8'));
const products = reference['/api/products?page=1&limit=100'].data.map(product => ({
  ...product,
  ...reference[`/api/products/${product._id}`]?.data?.product,
}));
const snapshot = {
  settings: reference['/api/store/settings'],
  home: reference['/api/store/home'],
  promotion: reference['/api/store/promotion'],
  categories: reference['/api/categories'],
  products_p1: { success: true, data: products, pagination: {total:products.length, page:1, limit:100, totalPages:1} },
  products_p2: { success: true, data: [] },
  page_privacy: reference['/api/store/page/privacy'],
  page_return_policy: reference['/api/store/page/return-policy'],
  page_shipping_policy: reference['/api/store/page/shipping-policy'],
  page_about: reference['/api/store/page/about'],
};
await fs.writeFile('server/data/collected-snapshot.json', JSON.stringify(snapshot, null, 2));
seedFromSnapshot(true);
console.log(`Synchronized ${products.length} original products and storefront configuration into the local database.`);
