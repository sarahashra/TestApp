import test, {after, before} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import express from 'express';
import {parseSnapshotData, formatCategory, formatProduct} from '../server/seed-helpers.mjs';
import {createStorefront} from '../server/storefront.mjs';
import {responsiveImageUrl} from '../server/storefront.mjs';
import {MOBILE_IMAGE_WIDTHS} from '../server/storefront.mjs';
import {edgeApiCacheMiddleware, rewriteEdgeApiRequest} from '../server/edge-cache.mjs';
import {registerCustomerAuth} from '../server/customer-auth.mjs';
import {mergeReferenceRestock, registerRestockRequests} from '../server/restock-requests.mjs';
import {registerStorefrontPresence} from '../server/storefront-presence.mjs';
import {registerContactInbox} from '../server/contact-inbox.mjs';
import {registerAdminMonitoring} from '../server/admin-monitoring.mjs';
import {registerMetaPixelSettings} from '../server/meta-pixel-settings.mjs';
import {registerMetaCatalog} from '../server/meta-catalog.mjs';
import {discountAmount, discountCodesKey, planDiscountRedemption, registerDiscountCodes} from '../server/discount-codes.mjs';
import {registerAiChats} from '../server/ai-chats.mjs';
import {registerStoresAdmin} from '../server/stores-admin.mjs';
import {authenticateManagedAdmin, registerAdminDirectory} from '../server/admin-directory.mjs';
import {registerAdminTools} from '../server/admin-tools.mjs';
import {registerNewsletterAnnouncements} from '../server/newsletter-announcements.mjs';
import {applyVariantStock} from '../server/inventory.mjs';
import {registerOrderAdmin} from '../server/order-admin.mjs';
import {registerAdminRoles} from '../server/admin-roles.mjs';
import {registerPromoModals} from '../server/promo-modals.mjs';
import {registerProductFeedback} from '../server/product-feedback.mjs';
import {registerSettingsMedia} from '../server/settings-media.mjs';
import {createMemoryStore} from '../server/memory-store.mjs';
import {defaultLoyalty, loyaltyAccount, recordLoyaltyReferral, registerLoyalty, rewardCompletedOrder} from '../server/loyalty.mjs';

const data = parseSnapshotData();
const categories = new Map(data.categories.map(c => [c.id,c]));
const settings = new Map(Object.entries(data.settingsMap));
const createdOrders = [];
const emailBatches = [];
const loyaltyEmails = [];
const customerAuthEmails = [];
const directoryOrders = [{ id:'directory-order', order_number:'NISA-DIR', customer_name:'Directory Test', customer_email:'directory@example.test',
  customer_phone:'01000000000', total:100, status:'delivered', created_at:'2026-11-20T12:00:00.000Z' }];
const store = {
  getSetting:(key,fallback) => settings.get(key) ?? fallback,
  setSetting:(key,value) => settings.set(key,value),
  listOrders:() => directoryOrders.filter(row => !row.archived),
  updateOrderStatus:(id,status) => {
    const order = directoryOrders.find(row => row.id === id);
    order.status = status;
    return order;
  },
  updateOrderFields:(id,fields) => Object.assign(directoryOrders.find(row => row.id === id), fields),
  listCategories:() => data.categories.map(formatCategory),
  listProducts:({activeOnly = false} = {}) => data.products
    .filter(product => !activeOnly || product.status === 'ACTIVE')
    .map(p => formatProduct(p,categories)),
  getProductByIdOrSlug(value) {return this.listProducts().find(p => [p.id,p.slug.en,p.slug.ar].includes(value));},
  addSubscriber() {},
  listSubscribers:() => [
    {email:'subscriber@example.test'}, {email:'Subscriber@example.test'}, {email:'second@example.test'},
  ],
  createOrder(input) {
    const subtotal = input.items.reduce((sum,item) => {const p=this.getProductByIdOrSlug(item.productId);return sum+(p.discountPrice ?? p.price)*item.quantity;},0);
    const redemption = input.storeDiscount ? planDiscountRedemption(this, input.discountCode, subtotal) : undefined;
    if (redemption) this.setSetting(discountCodesKey, redemption.rows);
    createdOrders.push(input);
    return {id:'test-order',orderNumber:'NISA-TEST',subtotal,total:subtotal+input.deliveryFee-
      (redemption?.amount ?? input.fixedDiscount ?? discountAmount(subtotal,input.discountPercent)),
      ...(redemption && { discountAmount: redemption.amount })};
  },
};
const app = express();
app.use(express.json({limit:'5mb'}));
function requireTestAdmin(req, res, next) {
  if (req.get('Authorization') !== 'Bearer test-admin') return res.sendStatus(401);
  req.admin = { id: 1, name: 'Test Admin', email: 'owner@example.test', role: 'super_admin' };
  next();
}
registerAdminMonitoring(app, store, requireTestAdmin);
registerMetaPixelSettings(app, store, requireTestAdmin, '1234567890');
registerMetaCatalog(app, store);
registerDiscountCodes(app, store, requireTestAdmin);
registerStoresAdmin(app, store, requireTestAdmin);
registerAdminDirectory(app, store, requireTestAdmin);
registerAdminRoles(app, store, requireTestAdmin);
registerPromoModals(app, store, requireTestAdmin);
registerLoyalty(app, store, requireTestAdmin, {RESEND_API_KEY:'test',LOYALTY_FROM:'Nisa <loyalty@example.test>'}, async (_url, options) => {
  loyaltyEmails.push({key:options.headers['Idempotency-Key'],body:JSON.parse(options.body)});
  return {ok:true};
});
registerAdminTools(app, store, requireTestAdmin);
registerOrderAdmin(app, store, requireTestAdmin);
registerNewsletterAnnouncements(app, store, requireTestAdmin, {
  RESEND_API_KEY:'test', NEWSLETTER_FROM:'Nisa <news@example.test>', STOREFRONT_URL:'https://shop.example.test',
}, async (_url, options) => {
  emailBatches.push(JSON.parse(options.body));
  return {ok:true};
});
registerContactInbox(app, store, requireTestAdmin);
registerStorefrontPresence(app, store, (req, res, next) => {
  if (req.get('Authorization') === 'Bearer test-admin') return next();
  res.sendStatus(401);
});
registerRestockRequests(app, store, (req, res, next) => {
  if (req.get('Authorization') === 'Bearer test-admin') return next();
  res.sendStatus(401);
});
const googleOrigin = 'https://shop.example.test';
const googleClientId = 'test-client.apps.googleusercontent.com';
const getTestCustomer = registerCustomerAuth(app, {
  store,
  env: {
    META_PIXEL_ID: '1234567890',
    GOOGLE_CLIENT_ID: googleClientId,
    GOOGLE_SIGN_IN_ORIGINS: googleOrigin,
    CUSTOMER_SESSION_SECRET: 'local-test-only-secret-with-enough-characters',
    STOREFRONT_URL: 'https://storefront.example.test',
  },
  async sendEmail(to, subject, text) {
    customerAuthEmails.push({to, subject, text});
  },
  async verifyGoogle({idToken, audience}) {
    if (idToken !== 'valid-test-token' || audience !== googleClientId) throw new Error('Invalid test token');
    return {getPayload: () => ({sub:'1234', name:'Test Customer', email:'customer@example.test', email_verified:true})};
  },
});
registerProductFeedback(app, store, requireTestAdmin, getTestCustomer);
registerSettingsMedia(app, store, requireTestAdmin);
registerAiChats(app, store, requireTestAdmin, getTestCustomer);
app.use('/api',createStorefront({store, requireAdmin(req, res, next) {
  if (req.get('Authorization') === 'Bearer test-admin') return next();
  res.sendStatus(401);
}}));
let server, base;
before(async () => {server=app.listen(0,'127.0.0.1');await once(server,'listening');base=`http://127.0.0.1:${server.address().port}/api`;});
after(async () => {server.closeAllConnections();await new Promise(resolve => server.close(resolve));});
async function request(path, body) {
  const response = await fetch(base+path, body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {});
  return {status:response.status,json:await response.json()};
}

test('storefront image URLs target generated responsive variants', () => {
  assert.equal(responsiveImageUrl('/uploads/products/a.webp'), '/uploads/products/a.webp?w=800');
  assert.equal(responsiveImageUrl('/uploads/hero/a.jpg'), '/uploads/hero/a.jpg?w=1024');
  assert.equal(responsiveImageUrl('/uploads/promo/a.webp'), '/uploads/promo/a.webp?w=1024');
  assert.equal(responsiveImageUrl('/uploads/collections/a.jpg'), '/uploads/collections/a.jpg?w=800');
  assert.equal(responsiveImageUrl('/uploads/feedback/a.png'), '/uploads/feedback/a.png?w=400');
  assert.equal(responsiveImageUrl('/uploads/logos/logo.png'), '/uploads/logos/logo.png');
  assert.equal(responsiveImageUrl('/uploads/products/a-400w.webp'), '/uploads/products/a-400w.webp');
  assert.equal(responsiveImageUrl('/uploads/products/a.webp?w=400'), '/uploads/products/a.webp?w=400');
  assert.equal(responsiveImageUrl('/uploads/products/a.webp', MOBILE_IMAGE_WIDTHS), '/uploads/products/a.webp?w=400');
  assert.equal(responsiveImageUrl('/uploads/hero/a.jpg', MOBILE_IMAGE_WIDTHS), '/uploads/hero/a.jpg?w=640');
  assert.equal(responsiveImageUrl('https://cdn.example.test/a.webp'), 'https://cdn.example.test/a.webp');
});

test('edge cache alias rewrites only public cacheable GET paths', () => {
  assert.equal(rewriteEdgeApiRequest('/api-edge/store/home.js?_b=1'), '/api/store/home?_b=1');
  assert.equal(rewriteEdgeApiRequest('/api-edge/api/store/settings.js?_b=1'), '/api/store/settings?_b=1');
  assert.equal(rewriteEdgeApiRequest('/api-edge/api/admin/me.js'), null);
  assert.equal(rewriteEdgeApiRequest('/api-edge/products/filters/sort.js'), '/api/products/filters/sort');
  assert.equal(rewriteEdgeApiRequest('/api-edge/admin/me.js'), null);
  assert.equal(rewriteEdgeApiRequest('/api-edge/auth/sign-in.js'), null);
  assert.equal(rewriteEdgeApiRequest('/api-edge/store/cookie-consent.js'), null);
  assert.equal(rewriteEdgeApiRequest('/api-edge/store/promotion.js'), null);
  assert.equal(rewriteEdgeApiRequest('/api-edge/store/profile.js'), null);
  assert.equal(rewriteEdgeApiRequest('/api-edge/account/loyalty.js'), null);
  assert.equal(rewriteEdgeApiRequest('/api-edge/products/feray-dress/feedback.js'), null);
  assert.equal(rewriteEdgeApiRequest('/api-edge/products/feray-dress.js'), '/api/products/feray-dress');
  assert.equal(rewriteEdgeApiRequest('/api-edge/store/page/about.js'), '/api/store/page/about');
  assert.equal(rewriteEdgeApiRequest('/api/store/home'), null);
  assert.equal(rewriteEdgeApiRequest('/api-edge/store/home'), null);
});

test('edge cache alias serves public JSON with shared cache headers', async () => {
  const aliasApp = express();
  aliasApp.use(edgeApiCacheMiddleware());
  aliasApp.get('/api/store/version', (_req, res) => res.json({success:true,data:{version:'test'}}));
  const aliasServer = aliasApp.listen(0, '127.0.0.1');
  await once(aliasServer, 'listening');
  try {
    const url = `http://127.0.0.1:${aliasServer.address().port}/api-edge/store/version.js?_b=1`;
    const response = await fetch(url);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'public, max-age=120, s-maxage=120, stale-while-revalidate=60');
    assert.equal(response.headers.get('x-edge-cache'), 'alias');
    assert.deepEqual(await response.json(), {success:true,data:{version:'test'}});
    const denied = await fetch(`http://127.0.0.1:${aliasServer.address().port}/api-edge/admin/me.js`);
    assert.equal(denied.status, 404);
    assert.deepEqual(await denied.json(), {success:false,message:'Not found'});
    const preflight = await fetch(`http://127.0.0.1:${aliasServer.address().port}/api-edge/store/settings.js?_b=1`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://www.nisamodestwear.com',
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'x-client-app,x-language',
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://www.nisamodestwear.com');
    assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true');
    assert.match(preflight.headers.get('access-control-allow-headers'), /x-client-app/i);
  } finally {
    aliasServer.closeAllConnections();
    await new Promise(resolve => aliasServer.close(resolve));
  }
});

test('new and edited products keep empty Arabic names and the selected category', () => {
  const state = {
    settingsMap: {},
    categories: [
      { id: 'category-one', slug: 'category-one', name_en: 'Category One', name_ar: '', status: 'visible', sort_order: 0 },
      { id: 'category-two', slug: 'category-two', name_en: 'Category Two', name_ar: '', status: 'visible', sort_order: 1 },
    ],
    products: [],
    pages: [],
    feedbacks: [],
    orders: [],
    subscribers: [],
    adminUsers: [],
    adminSessions: [],
  };
  const productStore = createMemoryStore({ state, save() {} });
  const created = productStore.createProduct({
    name: { en: 'Initial Product', ar: '' },
    categoryId: 'category-one',
    price: 500,
    stock: 4,
    sizes: [],
  });
  assert.equal(created.name.ar, '');
  assert.equal(created.categoryId, 'category-one');
  assert.deepEqual(created.sizes, []);

  const updated = productStore.updateProduct(created.id, {
    name: { en: 'Edited Product', ar: '' },
    categoryId: 'category-two',
  });
  assert.equal(updated.name.en, 'Edited Product');
  assert.equal(updated.name.ar, '');
  assert.equal(updated.categoryId, 'category-two');
  assert.equal(updated.categoryName.en, 'Category Two');
});

test('product media uploads accept large image chunks without embedding them in product saves', async t => {
  const image = Buffer.alloc(300 * 1024);
  image.set(Buffer.from('89504e470d0a1a0a', 'hex'));
  const response = await fetch(base + '/admin/settings/media', {
    method: 'POST',
    headers: { Authorization: 'Bearer test-admin', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mime: 'image/png',
      total: 1,
      index: 0,
      chunk: image.toString('base64'),
    }),
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  const id = result.data.id;
  t.after(() => settings.delete('settingsMedia:' + id));
  assert.match(result.data.url, new RegExp('^/api/store/settings-media/' + id + '$'));

  const uploaded = await fetch(base + '/store/settings-media/' + id);
  assert.equal(uploaded.status, 200);
  assert.equal(Number(uploaded.headers.get('content-length')), image.length);
});

test('product feedback imports without duplication and publishes verified reviews to the storefront', async t => {
  const order = { id: 'feedback-test-order', customer_email: 'customer@example.test', status: 'delivered',
    items: [{ productId: '6a1c94e5069abfb6949ae918', quantity: 1 }] };
  directoryOrders.push(order);
  t.after(() => {
    directoryOrders.splice(directoryOrders.indexOf(order), 1);
    settings.delete('productFeedback');
    settings.delete('customerDirectory');
  });
  const admin = base + '/admin/feedbacks';
  const headers = { Authorization: 'Bearer test-admin', 'Content-Type': 'application/json' };
  const write = (suffix, method, payload) => fetch(admin + suffix, { method, headers, body: JSON.stringify(payload) });
  const list = async () => (await (await fetch(admin, { headers })).json()).data.feedbacks;
  const home = async () => (await request('/store/home')).json.data.home.feedbacks;
  const product = '/products/' + order.items[0].productId + '/feedback';
  const publicRows = async () => (await request(product)).json.data.feedback;

  assert.equal((await fetch(admin)).status, 401);
  const [original] = await list();
  assert.equal(original.approved, true);
  assert.equal(original.displayOrder, 1);
  assert.equal(original.verifiedPurchase, false);
  assert.equal((await publicRows())[0].id, original.id);
  assert.equal((await request(product + '/eligibility')).json.data.reason, 'login_required');
  const login = await fetch(base + '/auth/google-sign-in', { method: 'POST',
    headers: { Origin: googleOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential: 'valid-test-token' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const eligibility = async () => (await (await fetch(base + product + '/eligibility', { headers: { Cookie: cookie } })).json()).data;
  order.status = 'pending';
  assert.deepEqual(await eligibility(), { reason: 'ok', canWrite: true, verifiedPurchase: false });
  const unverified = await fetch(base + product, { method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ customerName: 'Test customer', message: 'جم', rating: 5 }) });
  assert.equal(unverified.status, 201);
  const unverifiedId = (await unverified.json()).data.id;
  assert.equal((await list()).find(row => row.id === unverifiedId).verifiedPurchase, false);
  assert.equal((await write('/' + unverifiedId, 'DELETE')).status, 200);
  order.status = 'delivered';
  assert.equal((await eligibility()).canWrite, true);
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j4ZkAAAAASUVORK5CYII=', 'base64');
  const form = new FormData();
  form.append('image', new File([bytes], 'feedback.png', { type: 'image/png' }));
  const uploaded = await fetch(base + product + '/upload-image', { method: 'POST', body: form, headers: { Cookie: cookie } });
  assert.equal(uploaded.status, 200);
  const image = (await uploaded.json()).data.image;
  const submission = { customerName: 'Verified test customer', title: 'Loved it', message: 'A comfortable fit.', rating: 4, image };
  const submit = () => fetch(base + product, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(submission) });
  assert.equal((await submit()).status, 201);
  assert.equal((await submit()).status, 409);
  assert.equal((await eligibility()).reason, 'already_reviewed');
  const review = (await list()).find(row => row.customerName === submission.customerName);
  assert.equal(review.verifiedPurchase, true);
  assert.equal(review.approved, false);
  assert.equal(review.hasUploadedImage, true);
  assert.equal(review.reviewerId, undefined);
  const link = base + '/store/feedback-image/' + review.id;
  assert.equal((await fetch(link)).status, 404);
  assert.equal((await publicRows()).length, 1);
  assert.equal((await write('/' + review.id, 'PATCH', { approved: true })).status, 200);
  assert.equal((await home())[0].customerName, submission.customerName);
  assert.equal((await request(product + '/summary')).json.data.averageRating, 4.5);
  assert.equal((await fetch(link)).headers.get('content-type'), 'image/png');
  assert.equal((await write('/' + review.id, 'PUT', { ...review, image, approved: true, displayOrder: 2 })).status, 200);
  assert.equal((await home())[0].customerName, original.customerName);

  const manual = { ...original, id: '', customerName: 'Imported test', message: 'Soft fabric', verifiedPurchase: true, approved: false };
  const importRows = feedbacks => write('/import', 'POST', { feedbacks });
  assert.equal((await importRows([original, manual, manual])).status, 200);
  assert.equal((await importRows([manual])).status, 200);
  const reviews = await list();
  assert.equal(reviews.length, 3);
  assert.equal(reviews.find(row => row.customerName === manual.customerName).verifiedPurchase, false);
  assert.equal((await write('/' + review.id, 'DELETE')).status, 200);
  assert.equal((await publicRows()).length, 1);
  assert.equal((await fetch(link)).status, 404);
});

test('promo modal picks the highest eligible offer and keeps imported rows unique', async t => {
  t.after(() => settings.delete('promoModals'));
  const endpoint = base + '/admin/promotions';
  const headers = { Authorization: 'Bearer test-admin', 'Content-Type': 'application/json' };
  const write = async (suffix, body, method = 'POST') => {
    const response = await fetch(endpoint + suffix, { method, headers, body: JSON.stringify(body) });
    return { status: response.status, data: (await response.json()).data };
  };
  const current = async () => (await (await fetch(base + '/store/promotion', {
    headers: { Referer: 'https://shop.example/ar/catalog' },
  })).json()).data;
  assert.equal((await fetch(endpoint)).status, 401);
  assert.equal((await current()).promotion, null);
  const [original] = (await (await fetch(endpoint, { headers })).json()).data;
  assert.equal(original.title.en, 'Welcome to our store');
  assert.equal(original.isActive, false);

  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j4ZkAAAAASUVORK5CYII=';
  const offer = { ...original, title: { en: 'First test', ar: 'عرض' }, priority: 2, delayMs: 123,
    image, accentColor: '#264E62', frequency: 'once', isActive: true };
  const higher = { ...offer, title: { en: 'Second test', ar: 'عرض آخر' }, priority: 3, image: '',
    startsAt: new Date(Date.now() + 600_000).toISOString() };
  assert.equal((await write('/import', { promotions: [original, offer, higher, offer] })).data.length, 3);
  const { data } = await write('/import', { promotions: [offer, higher] });
  assert.equal(data.length, 3);
  const first = data.find(promo => promo.title.en === offer.title.en);
  const second = data.find(promo => promo.title.en === higher.title.en);
  assert.equal(first.image, '');
  assert.equal(first.hasUploadedImage, true);
  const details = await fetch(endpoint + '/' + first._id, { headers });
  assert.equal((await details.json()).data.image, image);
  const publicData = await current();
  assert.equal(publicData.openDelayMs, 123);
  assert.equal(publicData.promotion.frequency, 'once');
  assert.equal(publicData.promotion.accentColor, '#264E62');
  assert.equal(publicData.promotion.ctaUrl, '/ar/catalog');
  const imageEndpoint = new URL(base).origin + publicData.promotion.image;
  assert.equal((await fetch(imageEndpoint)).headers.get('content-type'), 'image/png');
  assert.equal((await write('/' + second._id, { ...higher, startsAt: '', endsAt: '2000-01-01' }, 'PUT')).status, 200);
  assert.equal((await current()).promotion._id, first._id);
  assert.equal((await write('/' + second._id, { ...higher, startsAt: '' }, 'PUT')).status, 200);
  assert.equal((await current()).promotion._id, second._id);
  assert.equal((await fetch(imageEndpoint)).status, 404);
  assert.equal((await write('/bulk', { action: 'disable', ids: [first._id, second._id] })).status, 200);
  assert.equal((await current()).promotion, null);
  assert.equal((await write('/bulk', { action: 'enable', ids: [first._id] })).status, 200);
  assert.equal((await current()).promotion._id, first._id);
  assert.equal((await write('/bulk', { action: 'delete', ids: [first._id, second._id] })).data.length, 1);
  assert.equal((await write('/import', { promotions: [offer, { ...offer, delayMs: -1 }] })).status, 400);
  assert.equal((await (await fetch(endpoint, { headers })).json()).data.length, 1);
  assert.equal((await current()).promotion, null);
});

test('loyalty verifies delivered-order feedback and awards a redeemable coupon once', async t => {
  const product = store.getProductByIdOrSlug('feray-dress');
  const order = {id:'loyalty-test',order_number:'LOYALTY',status:'delivered',customer_email:'loyalty@example.test',
    customer_phone:'01055555555',customer_name:'Loyalty test',created_at:'2026-11-29T00:00:00.000Z',total:500,
    items:[{productId:product.id,quantity:1}]};
  directoryOrders.push(order);
  t.after(() => {
    directoryOrders.pop();
    loyaltyEmails.length = 0;
    for (const key of ['loyaltySettings','loyaltyLedger','loyaltyInvitations','loyaltySubmissions','loyaltyCoupons','referenceOrder:test-order']) settings.delete(key);
  });
  const headers = {Authorization:'Bearer test-admin','Content-Type':'application/json'};
  const endpoint = base + '/admin/loyalty';
  const edit = (suffix, method, body) => fetch(endpoint + suffix, {method,headers,body:JSON.stringify(body)});
  assert.equal((await fetch(endpoint + '/overview')).status, 401);
  const configured = await edit('/settings','PUT',{...defaultLoyalty,type:'fixed',amount:50});
  assert.equal(configured.status, 200);
  const create = () => edit('/invitations','POST',{ids:[order.id],expiry:14});
  assert.equal((await (await create()).json()).data.created, 1);
  assert.equal((await (await create()).json()).data.created, 0);
  const overview = async () => (await (await fetch(endpoint + '/overview', {headers})).json()).data;
  const invite = (await overview()).invitations[0];
  const link = '/loyalty/feedback/' + invite.token;
  assert.equal((await request(link + '/products', {email:'wrong@example.test'})).status, 400);
  assert.equal((await request(link + '/products', {email:order.customer_email})).json.data.products[0].id, product.id);
  const body = {email:order.customer_email,reviews:[{productId:product.id,rating:5,feedback:'Excellent fit and fabric'}]};
  assert.equal((await request(link, body)).status, 200);
  assert.equal((await request(link, body)).status, 400);
  const submission = (await overview()).submissions[0];
  const approve = () => edit('/submissions/' + submission.id,'PATCH',{action:'approve',notes:''});
  const approval = await (await approve()).json();
  assert.equal(approval.success, true);
  assert.equal(approval.data.emailStatus, 'sent');
  assert.match(loyaltyEmails[0].key, /^nisa-loyalty\//);
  assert.equal(loyaltyEmails[0].body.to, order.customer_email);
  assert.equal((await edit('/submissions/' + submission.id,'PATCH',{action:'retry-email'})).status, 200);
  assert.equal(loyaltyEmails.length, 1);
  assert.equal((await approve()).status, 400);
  const coupon = approval.data.reward.code;
  const preview = await request('/checkout/apply-discount',{discountCode:coupon,email:order.customer_email,subtotal:200});
  assert.equal(preview.json.data.discountAmount, 50);
  assert.equal((await request('/checkout/apply-discount',{discountCode:coupon,email:'other@example.test',subtotal:200})).status, 400);
  const variant = product.variants.find(item => item.stock > 0);
  const checkout = await request('/checkout',{firstName:'Test',phone:order.customer_phone,email:order.customer_email,
    cityId:'6a1c241440c0d59da620957e',shippingAddress:{address:'Test address'},discountCode:coupon,
    items:[{product:product.id,quantity:1,variantLabel:variant.color + ' / ' + variant.size}]});
  assert.equal(checkout.status, 201);
  assert.equal(checkout.json.data.order.total, checkout.json.data.order.subtotal + checkout.json.data.order.deliveryFee - 50);
  assert.equal((await request('/checkout/apply-discount',{discountCode:coupon,email:order.customer_email,subtotal:200})).status, 400);
  rewardCompletedOrder(store, order);
  rewardCompletedOrder(store, order);
  assert.equal(loyaltyAccount(store, {id:'google:loyalty',email:order.customer_email}).balance, 10);
});

test('referrals reward the referrer only after the first eligible delivery', t => {
  t.after(() => {
    for (const key of ['loyaltySettings','loyaltyLedger','loyaltyReferrals']) settings.delete(key);
  });
  settings.set('loyaltySettings', { ...defaultLoyalty, referrals:true, referralPoints:25 });
  const referrer = {id:'google:referrer',name:'Referrer',email:'referrer@example.test'};
  const invited = {id:'google:invited',name:'Invited',email:'invited@example.test'};
  const code = loyaltyAccount(store, referrer).referral.code;
  recordLoyaltyReferral(store, invited, code, [referrer]);
  recordLoyaltyReferral(store, invited, code, [referrer]);
  assert.equal(loyaltyAccount(store, referrer).referral.pending, 1);
  rewardCompletedOrder(store, {id:'referral-order',status:'pending',customer_email:invited.email});
  assert.equal(loyaltyAccount(store, referrer).balance, 0);
  const delivered = {id:'referral-order',order_number:'REF',status:'delivered',customer_email:invited.email};
  rewardCompletedOrder(store, delivered);
  rewardCompletedOrder(store, {...delivered,id:'another-order'});
  const account = loyaltyAccount(store, referrer);
  assert.equal(account.balance, 25);
  assert.equal(account.referral.pending, 0);
  assert.equal(account.referral.rewarded, 1);
});

test('orders enforce admin access and keep bulk edits, payment and manual discounts consistent', async t => {
  const order = { id:'test-admin-order', status:'pending', total:100, items:[{name:'Test', quantity:2}] };
  directoryOrders.push(order);
  t.after(() => directoryOrders.pop());
  const endpoint = base + '/admin/orders';
  const send = (suffix, method, body, authorized = true) => fetch(endpoint + suffix, {
    method, headers:{ 'Content-Type':'application/json', ...(authorized ? { Authorization:'Bearer test-admin' } : {}) },
    body:JSON.stringify(body),
  });
  const item = '/' + order.id;
  assert.equal((await send(item, 'PATCH', {paid:true}, false)).status, 401);
  assert.equal((await send(item, 'PATCH', {discount:101})).status, 400);
  assert.equal((await send(item, 'PATCH', {discount:10})).status, 200);
  assert.equal(order.total, 90);
  assert.equal((await send(item, 'PATCH', {discount:5})).status, 200);
  assert.equal(order.total, 95);
  assert.equal((await send(item, 'PATCH', {line:0,hiddenQuantity:3})).status, 200);
  assert.equal(order.items[0].quantity, 2);
  assert.equal(order.items[0].hiddenQuantity, 3);
  assert.equal((await send('/bulk', 'POST', {action:'status',ids:[order.id],status:'delivered'})).status, 200);
  assert.equal((await send(item, 'PATCH', {paid:true})).status, 200);
  assert.equal((await send(item, 'PATCH', {discount:0})).status, 409);
  assert.equal((await send('/bulk', 'POST', {action:'delete',ids:[order.id]})).status, 200);
  assert.equal(order.archived, true);
});

test('variant stock updates recompute product and color availability and reject stale quantities', () => {
  const product = {
    variants: [{color:'Black',size:'S',stock:3}, {color:'Ivory',size:'M',stock:2}],
    colors: [{color:'Black',available:true,imageUrl:'/black.webp'}, {color:'Ivory',available:true}],
  };
  const result = applyVariantStock(product, [{color:'Black',size:'S',previous:3,stock:0}]);
  assert.equal(result.stock, 2);
  assert.equal(result.variants[0].outOfStock, true);
  assert.deepEqual(result.colors[0], {color:'Black',available:false,outOfStock:true,imageUrl:'/black.webp'});
  assert.throws(() => applyVariantStock(result, [{color:'Black',size:'S',previous:3,stock:1}]), /changed elsewhere/);
  assert.throws(() => applyVariantStock(product, [{color:'Black',size:'S',previous:3,stock:-1}]), /valid stock/);
  assert.equal(product.variants[0].stock, 3);
});

test('newsletter announcements deduplicate recipients and respect unsubscribe requests', async t => {
  t.after(() => { settings.delete('newsletterUnsubscribed'); emailBatches.length = 0; });
  const endpoint = base + '/admin/subscribers/announcement';
  const headers = {Authorization:'Bearer test-admin','Content-Type':'application/json'};
  const send = count => fetch(endpoint, {method:'POST',headers,body:JSON.stringify({
    subject:'Test', message:'Announcement', count, sendId:'3ecf5ba3-03b9-4619-91d0-dce3bd1c61da',
  })});
  assert.equal((await fetch(endpoint)).status, 401);
  assert.equal((await send(1)).status, 409);
  assert.equal((await send(2)).status, 200);
  assert.deepEqual(emailBatches[0].map(row => row.to), ['second@example.test','subscriber@example.test']);
  const url = new URL(emailBatches[0][0].headers['List-Unsubscribe'].slice(1, -1));
  assert.equal((await fetch(base + '/newsletter/unsubscribe' + url.search, {method:'POST'})).status, 200);
  assert.equal((await (await fetch(endpoint, {headers})).json()).data.count, 1);
});

test('the owner can add users, assign departments and create a working admin login', async t => {
  t.after(() => {
    for (const key of ['directory:departments', 'directory:userDepartments', 'customerDirectory', 'managedAdminAccounts']) settings.delete(key);
  });
  const headers = {Authorization:'Bearer test-admin','Content-Type':'application/json'};
  const save = (route, body) => fetch(base + '/admin/' + route, {method:'POST',headers,body:JSON.stringify(body)});
  const department = (await (await save('departments', {name:'Support', description:'', status:'Active'})).json()).data[0];
  const admin = {action:'admin',name:'Support Admin',email:'staff@example.test',password:'test-only-password',departmentIds:[department.id]};
  const created = (await (await save('users', admin)).json()).data.find(user => user.email === admin.email);
  assert.equal(created.departments, 'Support');
  assert.equal(created.passwordHash, undefined);
  assert.equal((await authenticateManagedAdmin(store, admin.email, admin.password)).user.role, 'admin');
  assert.equal(await authenticateManagedAdmin(store, admin.email, 'incorrect'), null);
  assert.equal((await save('users', admin)).status, 400);
  const customer = {action:'customer',name:'Test customer',email:'directory-customer@example.test',departmentIds:[]};
  const added = (await (await save('users', customer)).json()).data.find(user => user.email === customer.email);
  assert.equal(added.type, 'Customer');
  const updated = (await (await save('users', {action:'assign',id:added.id,departmentIds:[department.id,department.id]})).json()).data;
  assert.deepEqual(updated.find(user => user.id === added.id).departmentIds, [department.id]);
});

test('roles expose the original permission groups and validate edits and bulk actions', async t => {
  t.after(() => { settings.delete('directory:roles'); settings.delete('directory:departments'); });
  const endpoint = base + '/admin/roles';
  const headers = { Authorization:'Bearer test-admin', 'Content-Type':'application/json' };
  const save = (suffix, body) => fetch(endpoint + suffix, { method:'POST', headers, body:JSON.stringify(body) });
  const builtIns = (await (await fetch(endpoint, { headers })).json()).data;
  assert.deepEqual(builtIns.map(role => [role.key, role.permissions.length]), [['ADMIN',46],['USER',0]]);
  const groups = (await (await fetch(endpoint + '/permissions', { headers })).json()).data;
  assert.equal(groups.length, 19);
  assert.equal((await save('/bulk', { action:'delete', ids:[builtIns[0].id] })).status, 400);
  assert.equal((await save('', { name:'Fulfillment', permissions:['invented'] })).status, 400);
  const added = (await (await save('', { name:'Fulfillment', permissions:['orders.view','orders.view'] })).json()).data.at(-1);
  assert.deepEqual(added.permissions, ['orders.view']);
  assert.equal((await save('', { name:'fulfillment' })).status, 400);
  settings.set('directory:departments', [{ id:'dept', name:'Test', roleIds:[added.id] }]);
  assert.equal((await save('/bulk', { action:'delete', ids:[added.id] })).status, 200);
  assert.deepEqual(settings.get('directory:departments')[0].roleIds, []);
});

test('department workflows keep role choices, prevent duplicate imports and clear deleted assignments', async t => {
  t.after(() => {
    settings.delete('directory:departments');
    settings.delete('directory:userDepartments');
  });
  const headers = { Authorization:'Bearer test-admin', 'Content-Type':'application/json' };
  const endpoint = base + '/admin/departments';
  const save = (suffix, body) => fetch(endpoint + suffix, { method:'POST', headers, body:JSON.stringify(body) });
  const roleOptions = (await (await fetch(endpoint + '/role-options', { headers })).json()).data;
  assert.deepEqual(roleOptions.map(role => role.name), ['Administrator','Staff']);
  const created = (await (await save('', { name:'Admin', status:'Active', roleIds:[roleOptions[0].id] })).json()).data[0];
  assert.deepEqual(created.roleIds, [roleOptions[0].id]);
  settings.set('directory:userDepartments', { 'admin:1':[created.id] });
  const imported = (await (await save('/import', { records:[{name:'admin',status:'Inactive'}, {name:'Marketing',status:'Active'}] })).json()).data;
  assert.equal(imported.length, 2);
  assert.equal(imported[0].status, 'Active');
  const disabled = (await (await save('/bulk', { action:'disable', ids:[created.id] })).json()).data;
  assert.equal(disabled[0].status, 'Inactive');
  const deleted = (await (await save('/bulk', { action:'delete', ids:[created.id] })).json()).data;
  assert.deepEqual(deleted.map(row => row.name), ['Marketing']);
  assert.deepEqual(settings.get('directory:userDepartments')['admin:1'], []);
});

test('admin directory reads checkout customers, saves records, and limits recorded refunds', async t => {
  t.after(() => {
    for (const key of ['directory:departments', 'directory:roles', 'orderRefunds']) settings.delete(key);
    directoryOrders[0].status = 'delivered';
  });
  const headers = {Authorization:'Bearer test-admin', 'Content-Type':'application/json'};
  const read = path => fetch(base + '/admin/' + path, { headers });
  const save = (path, body) => fetch(base + '/admin/' + path, {method:'POST',headers,body:JSON.stringify(body)});
  assert.equal((await fetch(base + '/admin/customers')).status, 401);
  const customers = await (await read('customers')).json();
  assert.equal(customers.data[0].spent, 100);
  for (const section of ['departments','roles']) {
    const record = {name:'Support',description:'',status:'Active'};
    assert.equal((await save(section, record)).status, 200);
    assert.equal((await save(section, record)).status, 400);
  }
  assert.equal((await save('refunds', {orderId:'NISA-DIR',amount:100.01,reason:'Test'})).status, 400);
  assert.equal((await save('refunds', {orderId:'NISA-DIR',amount:100,reason:'Test'})).status, 200);
  assert.equal(directoryOrders[0].status, 'refunded');
  assert.equal((await save('refunds', {orderId:'NISA-DIR',amount:1,reason:'Test'})).status, 400);
});

test('store records support management actions and reject duplicate subdomains', async t => {
  t.after(() => settings.delete('adminStores'));
  const endpoint = base + '/admin/tenants';
  const headers = {Authorization:'Bearer test-admin', 'Content-Type':'application/json'};
  const manage = body => fetch(endpoint, {method:'POST',headers,body:JSON.stringify(body)});
  assert.equal((await fetch(endpoint)).status, 401);
  const record = {name:'Test store',subdomain:'test-store',description:'',status:'Trial',interval:'Monthly',start:'',end:''};
  const created = await (await manage({action:'save',records:[record]})).json();
  const id = created.data.find(row => row.subdomain === record.subdomain).id;
  assert.equal((await manage({action:'save',records:[record]})).status, 400);
  for (const [action, status] of [['pause','Suspended'], ['resume','Active'], ['renew','Active']]) {
    const result = await (await manage({action,ids:[id]})).json();
    const row = result.data.find(row => row.id === id);
    assert.equal(row.status, status);
    if (action === 'renew') assert.ok(row.end > row.start);
  }
  assert.equal((await manage({action:'delete',ids:['main']})).status, 400);
  const deleted = await (await manage({action:'delete',ids:[id]})).json();
  assert.deepEqual(deleted.data.map(row => row.id), ['main']);
});

test('storefront chats appear in the admin inbox and reach the customer when staff reply', async t => {
  t.after(() => settings.delete('storefrontChats'));
  const endpoint = base + '/admin/ai-chats';
  const headers = {Authorization:'Bearer test-admin', 'Content-Type':'application/json'};
  assert.equal((await fetch(endpoint)).status, 401);
  const {json:{data:{sessionId,response}}} = await request('/ai/chat', {message:'How much is delivery?',locale:'en'});
  assert.match(response, /checkout/);
  const inbox = await (await fetch(endpoint, {headers})).json();
  assert.equal(inbox.data[0].id, sessionId);
  assert.equal(inbox.data[0].messages[0].role, 'customer');
  const reply = await fetch(`${endpoint}/${sessionId}/reply`, {
    method:'POST', headers, body:JSON.stringify({message:'How can I help?'}),
  });
  assert.equal(reply.status, 200);
  const update = await request('/ai/poll/' + sessionId);
  assert.deepEqual(update.json.data.messages.map(message => message.content), ['How can I help?']);
  const followup = await request('/ai/chat', {message:'Thank you',sessionId});
  assert.equal(followup.json.data.humanControl, true);
  assert.equal(followup.json.data.response, '');
  await request('/ai/end/' + sessionId, {});
  assert.equal((await (await fetch(endpoint, {headers})).json()).data[0].closed, true);
});

test('AI Chats filters, summarizes and moderates actual storefront sessions', async t => {
  t.after(() => { settings.delete('storefrontChats'); settings.delete('customerDirectory'); });
  const endpoint = base + '/admin/ai-chats';
  const headers = { Authorization: 'Bearer test-admin', 'Content-Type': 'application/json' };
  const lookup = async query => (await (await fetch(endpoint + '?' + query, { headers })).json()).data;
  const act = (id, action, body, method = 'POST') => fetch(endpoint + '/' + id + action, { method, headers, body: JSON.stringify(body) });
  const seed = Array.from({ length: 22 }, (_, index) => ({
    id: 'archived-' + index, locale: 'en', closed: false, agentJoined: false,
    messages: [{ role: 'customer', content: 'What shipping options?', timestamp: new Date(Date.now() - (index + 1) * 3600_000).toISOString() }],
  }));
  settings.set('storefrontChats', seed);
  const page1 = await lookup('page=1&status=closed');
  assert.equal(page1.pagination.total, 22);
  assert.equal(page1.sessions.length, 20);
  assert.equal(page1.insights.questionsFound, 20);
  assert.deepEqual(page1.insights.questions[0], { text: 'What shipping options?', count: 20 });
  assert.equal((await lookup('page=2&status=closed')).sessions.length, 2);
  const auto = (await request('/ai/poll/archived-0')).json.data;
  assert.equal(auto.status, 'closed');
  assert.equal(auto.closedBy, 'auto');
  assert.equal((await act('archived-0', '/reply', { message: 'Too late' })).status, 409);

  const login = await fetch(base + '/auth/google-sign-in', {
    method: 'POST', headers: { Origin: googleOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential: 'valid-test-token' }),
  });
  const customerCookie = login.headers.get('set-cookie').split(';')[0];
  const speak = body => fetch(base + '/ai/chat', {
    method: 'POST', headers: { Cookie: customerCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then(response => response.json()).then(result => result.data);
  const first = await speak({ locale: 'en', message: 'Show me the feray dress' });
  assert.equal(first.productCards[0].id, store.getProductByIdOrSlug('feray-dress').id);
  const handoff = await speak({ sessionId: first.sessionId, message: 'I want to talk to a human' });
  assert.equal(handoff.needsHuman, true);
  assert.equal((await lookup('page=1&status=needs-reply&search=customer%40example.test')).sessions[0].id, first.sessionId);
  const typing = await act(first.sessionId, '/typing');
  assert.equal(typing.status, 200);
  assert.equal((await request('/ai/poll/' + first.sessionId)).json.data.agentTyping, true);
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j4ZkAAAAASUVORK5CYII=';
  const reply = await act(first.sessionId, '/reply?view=detail', { message: 'Here is the size chart.', image });
  const dialog = (await reply.json()).data;
  assert.equal(dialog.status, 'active');
  assert.equal(dialog.messages.at(-1).image, undefined);
  assert.equal(dialog.messages.at(-1).agentName, 'Test Admin');
  const asset = new URL(base).origin + dialog.messages.at(-1).imageUrl;
  assert.equal((await fetch(asset)).headers.get('content-type'), 'image/png');
  assert.equal((await request('/ai/poll/' + first.sessionId)).json.data.messages[0].content, 'Here is the size chart.');
  assert.equal((await act(first.sessionId, '/end')).status, 200);
  assert.equal((await request('/ai/poll/' + first.sessionId)).json.data.closedBy, 'admin');
  assert.equal((await act(first.sessionId, '', undefined, 'DELETE')).status, 200);
  assert.equal((await fetch(endpoint + '/' + first.sessionId, { headers })).status, 404);
  assert.equal((await fetch(asset)).status, 404);
});

test('bilingual AI assistant answers Arabic and English product/store queries and handles سؤال بشري handoff', async t => {
  t.after(() => settings.delete('storefrontChats'));
  const headers = { Authorization: 'Bearer test-admin', 'Content-Type': 'application/json' };

  const arQuery = await request('/ai/chat', { message: 'ثريا عباية', locale: 'en' });
  assert.equal(arQuery.status, 200);
  assert.match(arQuery.json.data.response, /[\u0600-\u06FF]/);
  assert.match(arQuery.json.data.response, /Thuraya/i);
  assert.ok(arQuery.json.data.productCards.length >= 1);

  const enDelivery = await request('/ai/chat', { message: 'How much is delivery to Cairo?', locale: 'ar' });
  assert.equal(enDelivery.status, 200);
  assert.match(enDelivery.json.data.response, /90\s*EGP/i);
  assert.match(enDelivery.json.data.response, /checkout/i);

  const arReturn = await request('/ai/chat', { message: 'ايه سياسة الاسترجاع والمعاينة؟', locale: 'en' });
  assert.equal(arReturn.status, 200);
  assert.match(arReturn.json.data.response, /المندوب/);

  const human = await request('/ai/chat', { message: 'سؤال بشري', locale: 'en', sessionId: arQuery.json.data.sessionId });
  assert.equal(human.status, 200);
  assert.equal(human.json.data.needsHuman, true);
  assert.match(human.json.data.response, /[\u0600-\u06FF]/);

  const waiting = await (await fetch(base + '/admin/ai-chats?page=1&status=needs-reply', { headers })).json();
  assert.equal(waiting.data.sessions[0].id, arQuery.json.data.sessionId);

  const adminReply = await fetch(base + '/admin/ai-chats/' + arQuery.json.data.sessionId + '/reply', {
    method: 'POST', headers, body: JSON.stringify({ message: 'أهلاً بيكي، معاكِ سارة من نيسا' }),
  });
  assert.equal(adminReply.status, 200);
  const polled = await request('/ai/poll/' + arQuery.json.data.sessionId);
  assert.equal(polled.json.data.messages[0].content, 'أهلاً بيكي، معاكِ سارة من نيسا');
  assert.equal(polled.json.data.humanControl, true);
});

test('the public Meta feed lists every active product once with matching storefront IDs', async () => {
  const response = await fetch(base + '/store/meta-catalog.csv');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/csv/);
  const [header, ...rows] = (await response.text()).trim().split('\r\n');
  assert.equal(header, 'id,title,description,availability,condition,price,link,image_link,brand,sale_price');
  const products = store.listProducts({activeOnly: true});
  assert.ok(products.length);
  assert.deepEqual(rows.map(row => row.match(/^"([^"]+)"/)?.[1]), products.map(product => product.id));
  assert.ok(rows.every(row => /"\d+\.\d{2} EGP","https?:\/\/[^"]+\/ar\/product\/[^"]+","https?:\/\//.test(row)));
});

test('an admin can replace and disable the storefront Pixel ID', async t => {
  t.after(() => settings.delete('metaPixelId'));
  const endpoint = base + '/admin/meta-pixel';
  const headers = {Authorization:'Bearer test-admin', 'Content-Type':'application/json'};
  const save = (pixelId, requestHeaders = headers) => fetch(endpoint, {
    method:'PUT', headers:requestHeaders, body:JSON.stringify({pixelId}),
  });
  const runtime = async () => (await fetch(base + '/auth/google-config.js')).text();
  assert.equal((await fetch(endpoint)).status, 401);
  assert.equal((await save('9876543210', {'Content-Type':'application/json'})).status, 401);
  assert.match(await runtime(), /1234567890/);
  assert.equal((await save('invalid')).status, 400);
  assert.equal((await save(' 9876543210 ')).status, 200);
  assert.equal((await (await fetch(endpoint, {headers})).json()).data.pixelId, '9876543210');
  assert.match(await runtime(), /9876543210/);
  assert.equal((await save('')).status, 200);
  assert.match(await runtime(), /nisaMetaPixelId\s*=\s*""/);
});

test('cost collections save and reject duplicate names', async t => {
  t.after(() => settings.delete('costCollections'));
  const endpoint = base + '/admin/cost-collections';
  const submit = () => fetch(endpoint, {method:'POST',headers:{Authorization:'Bearer test-admin','Content-Type':'application/json'},
    body:JSON.stringify({records:[{name:'Sample',items:[{name:'Dress',units:3,cost:12.5}]}]})});
  assert.equal((await fetch(endpoint)).status, 401);
  assert.equal((await (await submit()).json()).data[0].items[0].units, 3);
  assert.equal((await submit()).status, 400);
});

test('Google sign-in checks the origin and establishes a customer-only session', async t => {
  t.after(() => { settings.delete('customerDirectory'); settings.delete('loyaltyLedger'); });
  const login = (origin, credential) => fetch(base + '/auth/google-sign-in', {
    method:'POST', headers:{Origin:origin, 'Content-Type':'application/json'}, body:JSON.stringify({credential}),
  });

  assert.equal((await login('https://other.example.test', 'valid-test-token')).status, 403);
  assert.equal((await login(googleOrigin, 'invalid')).status, 401);
  const response = await login(googleOrigin, 'valid-test-token');
  assert.equal(response.status, 200);
  const setCookie = response.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Secure/);
  const cookie = setCookie.split(';')[0];
  const profile = await fetch(base + '/store/profile', {headers:{Cookie:cookie}});
  assert.equal((await profile.json()).data.user.id, 'google:1234');
  const adjust = points => fetch(base + '/admin/loyalty', {
    method:'POST',headers:{Authorization:'Bearer test-admin','Content-Type':'application/json'},
    body:JSON.stringify({id:'google:1234',points,reason:'Test adjustment'}),
  });
  assert.equal((await adjust(-5)).status, 400);
  assert.equal((await adjust(15)).status, 200);
  assert.equal((await fetch(base + '/account/loyalty')).status, 401);
  const loyalty = await (await fetch(base + '/account/loyalty', {headers:{Cookie:cookie}})).json();
  assert.equal(loyalty.data.balance, 15);
  assert.equal(loyalty.data.transactions[0].description, 'Test adjustment');
  assert.equal((await fetch(base + '/store/profile', {headers:{Cookie:cookie + 'x'}})).status, 401);
  const logout = await fetch(base + '/auth/sign-out', {method:'POST', headers:{Origin:googleOrigin, Cookie:cookie}});
  assert.match(logout.headers.get('set-cookie'), /^nisa_customer_session=;/);
});

test('customer email auth verifies accounts, signs in, and resets passwords safely', async t => {
  const email = `email-auth-${Date.now()}@example.test`;
  const oldCustomers = settings.get('customerDirectory');
  const oldChallenges = settings.get('customerAuthChallenges');
  t.after(() => {
    if (oldCustomers === undefined) settings.delete('customerDirectory');
    else settings.set('customerDirectory', oldCustomers);
    if (oldChallenges === undefined) settings.delete('customerAuthChallenges');
    else settings.set('customerAuthChallenges', oldChallenges);
    customerAuthEmails.length = 0;
  });

  const origin = new URL(base).origin;
  const auth = (path, body, requestOrigin = origin) => fetch(base + path, {
    method: 'POST',
    headers: { Origin: requestOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const preflight = await fetch(base + '/auth/sign-in', {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://storefront.example.test',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type',
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://storefront.example.test');
  assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true');
  const blockedPreflight = await fetch(base + '/auth/sign-in', {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://attacker.example.test',
      'Access-Control-Request-Method': 'POST',
    },
  });
  assert.equal(blockedPreflight.status, 403);

  const availability = await auth('/auth/check-email', { email }, 'https://storefront.example.test');
  assert.equal(availability.status, 200);
  assert.equal((await availability.json()).data.available, true);
  assert.equal((await auth('/auth/check-email', { email }, 'https://attacker.example.test')).status, 403);

  const signup = await auth('/auth/sign-up', { name: 'Email Test', email, password: 'first-pass-123' });
  assert.equal(signup.status, 201);
  assert.deepEqual((await signup.json()).data, { verificationRequired: true, email });
  assert.equal(customerAuthEmails.length, 1);
  const verificationUrl = customerAuthEmails[0].text.match(/https:\/\/storefront\.example\.test\/en\/account\/verify-email\?token=[^\s]+/)[0];
  const verificationToken = new URL(verificationUrl).searchParams.get('token');

  const unverified = await auth('/auth/sign-in', { email, password: 'first-pass-123' });
  assert.equal(unverified.status, 403);
  assert.equal((await unverified.json()).code, 'errors.auth.email_not_verified');
  const verified = await auth('/auth/verify-email', { token: verificationToken });
  assert.equal(verified.status, 200);
  assert.equal((await auth('/auth/verify-email', { token: verificationToken })).status, 400);

  const login = await auth('/auth/sign-in', { email, password: 'first-pass-123' });
  assert.equal(login.status, 200);
  const loginBody = await login.json();
  assert.ok(loginBody.data.token);
  assert.equal(loginBody.data.user.email, email);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.match(login.headers.get('set-cookie'), /HttpOnly/);
  const profile = await fetch(base + '/store/profile', { headers: { Cookie: cookie } });
  assert.equal((await profile.json()).data.user.email, email);

  const forgot = await auth('/auth/forgot-password', { email });
  assert.equal(forgot.status, 200);
  const resetUrl = customerAuthEmails.at(-1).text.match(/https:\/\/storefront\.example\.test\/en\/account\/reset-password\?token=[^\s]+/)[0];
  const resetToken = new URL(resetUrl).searchParams.get('token');
  const reset = await auth('/auth/reset-password', {
    token: resetToken, password: 'second-pass-456', confirmPassword: 'second-pass-456',
  });
  assert.equal(reset.status, 200);
  assert.equal((await auth('/auth/sign-in', { email, password: 'first-pass-123' })).status, 401);
  assert.equal((await auth('/auth/sign-in', { email, password: 'second-pass-456' })).status, 200);
  assert.equal((await auth('/auth/sign-in', { email, password: 'second-pass-456' }, 'https://attacker.example.test')).status, 403);
});

test('home preserves original hero, section configuration, product color strings and local links',async () => {
  const {json:{data:{home}}}=await request('/store/home');
  assert.equal(home.heroEnabled,true);
  assert.equal(home.homeCollectionsDisplayLimit,0);
  assert.equal(home.hero.sections.length,3);
  assert.equal(home.newArrivals.length,5);
  assert.ok(home.hero.sections.every(s => s.ctaUrl.startsWith('/en/')));
  assert.ok(home.newArrivals.every(p => p.colors.every(c => typeof c === 'string')));
  assert.ok(home.newArrivals[0].deliveredBuyerCount > 0);
  assert.match(home.hero.sections.find(section => section.image).image, /\?w=1024$/);
  assert.match(home.newArrivals[0].images[0], /\?w=800$/);
});
test('mobile card responses use smaller variants while product detail stays sharp', async () => {
  const {json:{data:{home}}}=await request('/store/home?_m=1');
  assert.match(home.hero.sections.find(section => section.image).image, /\?w=640$/);
  assert.match(home.newArrivals[0].images[0], /\?w=400$/);
  const {json:{data:{product}}}=await request('/products/feray-dress?_m=1');
  assert.match(product.images[0], /\?w=800$/);
});
test('all original collection slugs filter to the expected category',async () => {
  for(const [slug,name] of [['miras-collection-s26','MİRAS'],['rzgr-collection-w25','RÜZGÂR'],['dou-collection-s25','Doğuş'],['toprak-collection-s26','Toprak']]) {
    const {json}=await request('/products?category='+slug);
    assert.ok(json.data.length>0,slug);
    assert.ok(json.data.every(p => p.category.name.en.includes(name)),slug);
  }
});
test('catalog supports price order, color and availability without missing filter routes',async () => {
  const {json}=await request('/products?color=Black&availability=inStock&sort=PRICE_ASC&limit=100');
  assert.ok(json.data.length>0);
  assert.ok(json.data.every(p => p.stock>0 && p.colors.includes('Black')));
  const prices=json.data.map(p=>p.discountPrice ?? p.price);
  assert.deepEqual(prices,[...prices].sort((a,b)=>a-b));
  assert.equal((await request('/products/filters/sort')).status,200);
  assert.equal((await request('/products/filters/colors')).status,200);
});
test('product detail preserves the original gallery and real variant availability',async () => {
  const {json:{data:{product}}}=await request('/products/feray-dress');
  assert.ok(product.media);
  assert.ok(product.availability.variants.length>0);
  assert.ok(product.availability.colors.some(c => c.outOfStock));
  assert.ok(product.deliveredBuyerCount>0);
});
test('product prices and discounts do not leak stale snapshot sizePrices or discountPercent when selecting colors', async () => {
  const juna = store.getProductByIdOrSlug('jna-shirt-dress');
  assert.ok(juna);
  const { json: { data: { product: junaDetail } } } = await request(
    `/products/${juna.id}?color=${encodeURIComponent(juna.colors[1].color)}`
  );
  assert.equal(junaDetail.price, juna.price);
  assert.deepEqual(junaDetail.sizePrices, []);
  assert.equal(junaDetail.discountPercent, 0);

  const rawJuna = data.products.find(p => p.id === juna.id);
  const originalPrice = rawJuna.price;
  const originalDiscount = rawJuna.discount_price;
  try {
    rawJuna.price = 3750;
    rawJuna.discount_price = null;
    const { json: { data: list } } = await request('/products?limit=100');
    const listed = list.find(p => p.id === juna.id);
    assert.equal(listed.price, 3750);
    assert.deepEqual(listed.sizePrices, []);
    assert.equal(listed.discountPercent, 0);

    const { json: { data: { product: selected } } } = await request(
      `/products/${juna.id}?color=${encodeURIComponent(juna.colors[1].color)}`
    );
    assert.equal(selected.price, 3750);
    assert.deepEqual(selected.sizePrices, []);
    assert.equal(selected.discountPercent, 0);
  } finally {
    rawJuna.price = originalPrice;
    rawJuna.discount_price = originalDiscount;
  }
});
test('every catalog color has its own gallery without repeated or shared photos', async () => {
  const {json: {data: products}} = await request('/products?limit=100');
  for (const product of products) {
    assert.ok(product.colors.length, product.slug.en);
    assert.equal(new Set(product.colors.map(color => color.toLowerCase())).size, product.colors.length);
    const seen = new Set();
    for (const color of product.colors) {
      const {json: {data: {product: selected}}} = await request(
        '/products/' + product.id + '?color=' + encodeURIComponent(color));
      assert.ok(selected.images.length, product.slug.en + ' ' + color);
      assert.ok(selected.imageColors.every(label => label === color));
      assert.equal(selected.media.default.url, selected.images[0]);
      for (const photo of selected.images) {
        assert.ok(!seen.has(photo), product.slug.en + ' ' + photo);
        seen.add(photo);
      }
    }
  }
  assert.deepEqual(products.find(p => p.slug.en === 'melike-coat').colors, ['Dark Grey']);
  assert.deepEqual(products.find(p => p.slug.en === 'thea-chemise').colors, ['Off White']);
});
test('checkout uses catalog prices and city delivery charges rather than submitted totals',async () => {
  const p=store.getProductByIdOrSlug('feray-dress');
  const variant=p.variants.find(v=>v.stock>0);
  const {status,json}=await request('/checkout',{firstName:'Preview',lastName:'Test',phone:'01000000000',email:'preview@example.test',cityId:'6a1c241440c0d59da620957e',shippingAddress:{address:'Test address',city:'Cairo'},items:[{product:p.id,quantity:1,price:1,variantLabel:`${variant.color} / ${variant.size}`}],deliveryFee:1,paymentMethod:'COD'});
  assert.equal(status,201);
  assert.equal(json.data.order.deliveryFee,90);
  assert.equal(json.data.order.total,(p.discountPrice ?? p.price)+90);
  assert.equal(createdOrders.at(-1).items[0].color,variant.color);
});
test('admin discount codes are unique, usable at checkout and can be disabled', async t => {
  t.after(() => settings.delete('discountCodes'));
  const save = (code, enabled = true, update = false) => fetch(base + '/admin/discount-codes/' + code, {
    method:'PUT', headers:{Authorization:'Bearer test-admin', 'Content-Type':'application/json'},
    body:JSON.stringify({percent:10,enabled,update}),
  });
  assert.equal((await fetch(base + '/admin/discount-codes')).status, 401);
  assert.equal((await save('NISA10')).status, 200);
  assert.equal((await save('nisa10')).status, 409);
  const preview = await request('/checkout/apply-discount', {discountCode:'nisa10',subtotal:200});
  assert.equal(preview.json.data.valid, true);
  assert.equal(preview.json.data.discountAmount, 20);
  const p = store.getProductByIdOrSlug('feray-dress');
  const body = {firstName:'Test',phone:'01000000000',cityId:'6a1c241440c0d59da620957e',
    shippingAddress:{address:'Test address'},items:[{product:p.id,quantity:1,price:1}],
    discountCode:'nisa10',discountAmount:999};
  const {status,json} = await request('/checkout', body);
  assert.equal(status, 201);
  const subtotal = p.discountPrice ?? p.price;
  const expected = discountAmount(subtotal, 10);
  assert.equal(json.data.order.discountAmount, expected);
  assert.equal(json.data.order.total, subtotal + 90 - expected);
  assert.equal((await save('NISA10', false, true)).status, 200);
  assert.equal((await request('/checkout', body)).status, 400);
});

test('discount code dates, minimum, fixed amounts and redemption limits apply to checkout', async t => {
  t.after(() => settings.delete('discountCodes'));
  const endpoint = base + '/admin/discount-codes';
  const headers = { Authorization: 'Bearer test-admin', 'Content-Type': 'application/json' };
  const write = (suffix, method, body) => fetch(endpoint + suffix, { method, headers, body: JSON.stringify(body) });
  const read = async () => (await (await fetch(endpoint, { headers })).json()).data;
  const iso = offset => new Date(Date.now() + offset * 60_000).toISOString();
  const fixed = { code: 'FIXED-50', type: 'FIXED', value: 50.25, minOrderAmount: 100, validFrom: iso(-5),
    validUntil: iso(5), usageLimit: 1, usedCount: 0, enabled: true };
  const future = { ...fixed, code: 'FUTURE-50', validFrom: iso(4) };
  const expired = { ...fixed, code: 'EXPIRED-50', validUntil: iso(-1) };
  const full = { ...fixed, code: 'FULL-DISCOUNT', value: 1000, minOrderAmount: null, usageLimit: null };
  const importRows = codes => write('/import', 'POST', { codes });
  assert.equal((await importRows([fixed, { ...fixed, code: 'fixed-50' }, future, expired, full])).status, 200);
  assert.equal((await importRows([fixed])).status, 200);
  assert.equal((await read()).filter(row => row.code === fixed.code).length, 1);
  assert.equal((await importRows([{ ...fixed, code: 'BAD-CODE', validFrom: iso(10) }])).status, 400);

  const preview = (discountCode, subtotal = 150) => request('/checkout/apply-discount', { discountCode, subtotal });
  assert.match((await preview(future.code)).json.message, /not active yet/);
  assert.match((await preview(expired.code)).json.message, /expired/);
  assert.match((await preview(fixed.code, 99)).json.message, /at least 100/);
  const valid = (await preview(fixed.code)).json.data;
  assert.equal(valid.type, 'fixed');
  assert.equal(valid.discountAmount, 50.25);
  assert.equal((await preview(full.code)).json.data.discountAmount, 150);
  assert.equal((await read()).find(row => row.code === fixed.code).usedCount, 0);

  const product = store.getProductByIdOrSlug('feray-dress');
  const body = { firstName: 'Coupon test', phone: '01000000000', cityId: '6a1c241440c0d59da620957e',
    shippingAddress: { address: 'Test address' }, items: [{ product: product.id, quantity: 1 }],
    discountCode: fixed.code };
  assert.equal((await request('/checkout', { ...body, shippingMethodId: 'unknown' })).status, 400);
  assert.equal((await read()).find(row => row.code === fixed.code).usedCount, 0);
  const orders = await Promise.all([request('/checkout', body), request('/checkout', body)]);
  assert.deepEqual(orders.map(order => order.status).sort(), [201, 400]);
  assert.equal(orders.find(order => order.status === 201).json.data.order.discountAmount, 50.25);
  assert.match((await preview(fixed.code)).json.message, /usage limit/);
  assert.equal((await write('/' + fixed.code, 'PUT', { ...fixed, usageLimit: 2, usedCount: 0, update: true })).status, 200);
  assert.equal((await read()).find(row => row.code === fixed.code).usedCount, 1);
  assert.equal((await write('/bulk', 'POST', { codes: [fixed.code, full.code], action: 'disable' })).status, 200);
  assert.equal((await preview(fixed.code)).status, 400);
  assert.equal((await write('/bulk', 'POST', { codes: [fixed.code], action: 'enable' })).status, 200);
  assert.equal((await preview(fixed.code)).status, 200);
  assert.equal((await write('/bulk', 'POST', { codes: [fixed.code], action: 'delete' })).status, 200);
  assert.equal((await preview(fixed.code)).status, 400);
});

test('checkout rejects invalid quantity and newsletter rejects malformed addresses',async () => {
  const p=store.getProductByIdOrSlug('feray-dress');
  const {status}=await request('/checkout',{firstName:'Test',phone:'01000000000',cityId:'6a1c241440c0d59da620957e',shippingAddress:{address:'Test address',city:'Cairo'},items:[{product:p.id,quantity:99999}]});
  assert.equal(status,400);
  assert.equal((await request('/newsletter/subscribe',{email:'invalid'})).status,400);
});

test('admin delivery edits control what checkout offers and charges', async () => {
  const cityId = '6a1c241440c0d59da620957e';
  const url = base + '/admin/delivery/cities/' + cityId;
  const update = enabled => fetch(url, {
    method: 'PUT', headers: {Authorization:'Bearer test-admin', 'Content-Type':'application/json'},
    body: JSON.stringify({name:{en:'Cairo',ar:'القاهرة'}, amount:125, enabled}),
  });
  const product = store.getProductByIdOrSlug('feray-dress');
  const variant = product.variants.find(entry => entry.stock > 0);
  const checkout = {
    firstName:'Test', phone:'01000000000', cityId, shippingAddress:{address:'Test address'},
    items:[{product:product.id, quantity:1, variantLabel:`${variant.color} / ${variant.size}`}],
  };
  try {
    assert.equal((await fetch(base + '/admin/delivery/cities')).status, 401);
    assert.equal((await update(true)).status, 200);
    assert.equal((await request('/checkout', checkout)).json.data.order.deliveryFee, 125);
    assert.equal((await update(false)).status, 200);
    const {json} = await request('/cities');
    assert.ok(!json.data.cities.some(city => city._id === cityId));
    assert.equal((await request('/checkout', checkout)).status, 400);
  } finally {
    settings.delete('deliveryCities');
  }
});

test('reference restock migration preserves historical variants and imports idempotently', () => {
  const product = { id:'sample', name:{ en:'Sample  -  SALE' } };
  const record = { productName:'Sample - SALE', phone:'', email:'sample@example.test', color:'Historic color',
    size:'one size', queuePosition:1, locale:'en', status:'pending', createdAt:'2026-10-29T19:06:00.000Z', updatedAt:'' };
  const initial = mergeReferenceRestock([], [record], [product]);
  assert.equal(initial.added, 1);
  assert.equal(initial.requests[0].productId, product.id);
  assert.equal(initial.requests[0].color, 'Historic color');
  assert.equal(mergeReferenceRestock(initial.requests, [record], [product]).added, 0);
  const corrected = mergeReferenceRestock(initial.requests, [{ ...record, createdAt:'2026-10-29T18:06:00.000Z' }], [product]);
  assert.equal(corrected.corrected, 1);
  assert.equal(corrected.requests[0].createdAt, '2026-10-29T18:06:00.000Z');
  assert.equal(corrected.requests[0].id, initial.requests[0].id);
});

test('restock requests prevent duplicates and can be marked as contacted by admin', async () => {
  const product = store.getProductByIdOrSlug('feray-dress');
  const variant = product.variants.find(entry => entry.stock === 0);
  const endpoint = base + '/admin/restock-requests';
  const headers = {Authorization:'Bearer test-admin', 'Content-Type':'application/json'};
  const submission = {productId:product.id, color:variant.color, size:variant.size, phone:'01000000000', locale:'ar'};
  try {
    assert.equal((await fetch(endpoint)).status, 401);
    assert.equal((await request('/store/restock-notifications', submission)).status, 201);
    const duplicate = await request('/store/restock-notifications', submission);
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.json.queuePosition, 1);
    const first = await fetch(endpoint, {headers});
    const {data:{requests:[row]}} = await first.json();
    const update = await fetch(endpoint + '/' + row.id, {method:'PATCH', headers, body:JSON.stringify({status:'contacted'})});
    assert.equal(update.status, 200);
    const second = await fetch(endpoint, {headers});
    assert.equal((await second.json()).data.requests[0].status, 'contacted');
    assert.equal((await request('/store/restock-notifications', submission)).status, 201);
    assert.equal((await request('/store/restock-notifications', {...submission,phone:'01000000001'})).json.data.queuePosition, 2);
    const queue = (await (await fetch(endpoint, {headers})).json()).data.requests;
    assert.equal(queue[0].locale, 'ar');
    const firstPending = queue.find(entry => entry.status === 'pending' && entry.queuePosition === 1);
    assert.equal((await fetch(endpoint + '/' + firstPending.id, {method:'PATCH',headers,body:JSON.stringify({status:'cancelled'})})).status, 200);
    const refreshed = (await (await fetch(endpoint, {headers})).json()).data.requests;
    assert.equal(refreshed.find(entry => entry.status === 'pending').queuePosition, 1);
    assert.ok(refreshed.find(entry => entry.status === 'cancelled').updatedAt);
  } finally {
    settings.delete('restockRequests');
  }
});

test('live visitors are deduplicated and private page details are excluded', async () => {
  const endpoint = base + '/admin/live-visitors';
  const sessionId = 'test-visitor-12345';
  const headers = { Authorization: 'Bearer test-admin' };
  try {
    assert.equal((await fetch(endpoint)).status, 401);
    await request('/analytics/ping', {sessionId, page:'/en/catalog?private=value'});
    await request('/analytics/ping', {sessionId, page:'/en/catalog'});
    await request('/analytics/ping', {sessionId, page:'/en/account/orders/private-id'});
    await request('/analytics/app-update-prompt', {sessionId});
    const history = await (await fetch(base + '/admin/traffic?days=7', {headers})).json();
    assert.equal(history.data.views, 2);
    assert.equal(history.data.sessions, 1);
    assert.equal(history.data.prompts, 1);
    assert.equal(history.data.promptSessions, 1);
    const result = await (await fetch(endpoint, {headers})).json();
    assert.equal(result.data.sessions.length, 1);
    assert.notEqual(result.data.sessions[0].id, sessionId);
    assert.deepEqual(result.data.sessions[0].recentPages, ['/', '/en/catalog']);
    await request('/analytics/ping', {sessionId, leaving:true});
    const cleared = await (await fetch(endpoint, {headers})).json();
    assert.deepEqual(cleared.data.sessions, []);
  } finally {
    settings.delete('storefrontPresence');
    settings.delete('storefrontTraffic');
    settings.delete('storefrontUpdatePrompts');
  }
});

test('contact submissions reach the admin inbox and successful edits are logged', async () => {
  const endpoint = base + '/admin/contact';
  const headers = { Authorization: 'Bearer test-admin', 'Content-Type': 'application/json' };
  try {
    assert.equal((await fetch(endpoint)).status, 401);
    assert.equal((await request('/store/contact', {name:'Test Shopper', email:'shopper@example.test', comment:'Sizing question'})).status, 201);
    const inbox = await (await fetch(endpoint, {headers})).json();
    const [message] = inbox.data.messages;
    assert.equal(message.comment, 'Sizing question');
    assert.equal(message.read, false);
    const response = await fetch(endpoint + '/' + message.id, {method:'PATCH', headers, body:JSON.stringify({read:true})});
    assert.equal(response.status, 200);
    const updated = await (await fetch(endpoint, {headers})).json();
    assert.equal(updated.data.messages[0].read, true);
    const activity = await (await fetch(base + '/admin/monitoring/admin-activities', {headers})).json();
    assert.equal(activity.data.entries[0].actor, 'Test Admin');
    assert.equal(activity.data.entries[0].method, 'PATCH');
    await request('/logs/frontend-errors', {errorKind:'http', statusCode:500, method:'GET', apiEndpoint:'/api/products/private?email=secret'});
    const issues = await (await fetch(base + '/admin/monitoring/user-issues', {headers})).json();
    assert.equal(issues.data.entries[0].path, 'products');
    assert.equal(issues.data.entries[0].statusCode, 500);
  } finally {
    for (const key of ['contactInbox', 'adminActivities', 'frontendIssues']) settings.delete(key);
  }
});

test('storefront content pages return saved title and content from store.getPage', async () => {
  const memStore = createMemoryStore({ state: { pages: [] }, adminUsers: [], save() {} });
  memStore.savePage('privacy', {
    title_en: 'Custom Privacy Policy',
    title_ar: 'سياسة خصوصية مخصصة',
    content_en: '<p>Updated privacy copy</p>',
    content_ar: '<p>نص خصوصية محدث</p>',
  });
  const memApp = express();
  memApp.use(express.json());
  memApp.use('/api', createStorefront({ store: memStore }));
  const server = memApp.listen(0);
  await once(server, 'listening');
  const { port } = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/store/page/privacy`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.deepEqual(body.data.page, {
      slug: 'privacy',
      title: { en: 'Custom Privacy Policy', ar: 'سياسة خصوصية مخصصة' },
      content: { en: '<p>Updated privacy copy</p>', ar: '<p>نص خصوصية محدث</p>' },
    });
  } finally {
    server.close();
  }
});

test('out-of-stock products allow checkout as pre-order when preOrderEnabled is set', async () => {
  const memStore = createMemoryStore({
    state: {
      settingsMap: {},
      orders: [],
      categories: [],
      feedbacks: [],
      pages: [],
      products: [{
        id: 'preorder-prod',
        name_en: 'Preorder Dress',
        name_ar: 'فستان طلب مسبق',
        slug_en: 'preorder-dress',
        slug_ar: 'preorder-dress',
        price: 1500,
        discount_price: null,
        stock: 0,
        status: 'ACTIVE',
        colors: [{ color: 'Black', available: false, outOfStock: true, imageUrl: '' }],
        sizes: ['M'],
        variants: [{ color: 'Black', size: 'M', stock: 0, outOfStock: true }],
      }],
    },
    adminUsers: [],
    save() {},
  });
  const memApp = express();
  memApp.use(express.json());
  memApp.use('/api', createStorefront({ store: memStore }));
  const server = memApp.listen(0);
  await once(server, 'listening');
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;
  try {
    const cityId = (await (await fetch(`${baseUrl}/cities`)).json()).data.cities[0]._id;
    const checkoutPayload = {
      firstName: 'Nora',
      lastName: 'Ali',
      email: 'nora@example.test',
      phone: '01012345678',
      cityId,
      shippingAddress: { address: '12 Nile St', city: 'Cairo' },
      paymentMethod: 'COD',
      items: [{ product: 'preorder-prod', variantLabel: 'Black / M', quantity: 1 }],
    };

    const blocked = await fetch(`${baseUrl}/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(checkoutPayload),
    });
    assert.equal(blocked.status, 400);

    memStore.setSetting('productMeta', {
      'preorder-prod': {
        preOrderEnabled: true,
        preOrderNote: { en: 'Ships in 7 days', ar: 'يُشحن خلال ٧ أيام' },
      },
    });

    const prodRes = await (await fetch(`${baseUrl}/products/preorder-prod`)).json();
    assert.equal(prodRes.data.product.preOrderEnabled, true);
    assert.deepEqual(prodRes.data.product.preOrderNote, { en: 'Ships in 7 days', ar: 'يُشحن خلال ٧ أيام' });

    const allowed = await fetch(`${baseUrl}/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(checkoutPayload),
    });
    assert.equal(allowed.status, 201);
    const created = await allowed.json();
    assert.equal(created.data.order.items[0].isPreOrder, true);
    const storedOrder = memStore.listOrders()[0];
    assert.equal(storedOrder.items[0].isPreOrder, true);
  } finally {
    server.close();
  }
});
