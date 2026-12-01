import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const config = JSON.parse(read('./credentials.json'));
const origin = process.argv[2] || read('./url.txt').trim();
if (!/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$|^http:\/\/127\.0\.0\.1:5199$/.test(origin)) {
  throw new Error('Unexpected preview origin.');
}
const request = async (path, options = {}) => {
  const response = await fetch(origin + path, { signal: AbortSignal.timeout(12000), ...options });
  return { response, text: await response.text() };
};
const htmlRoutes = ['/ar','/en','/admin','/admin/orders','/admin/settings'];
const sections = ['overview','orders','products','settings/sections/general','settings/sections/home','settings/sections/content-pages','settings/sections/ai','meta-pixel','ai-chats','customers','users','loyalty/overview'];
const {response: denied} = await request('/api/admin/overview');
assert.equal(denied.status, 401, 'Admin API should require login');
const login = (email, password) => request('/api/admin/login', {
  method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({email,password}),
});
const current = await login(config.email,config.password);
assert.equal(current.response.status,200,'Preview login');
const {token} = JSON.parse(current.text).data;
assert.ok(token,'Admin session token');
const headers = {Authorization:'Bearer '+token};

await Promise.all(htmlRoutes.map(async (path) => {
  const {response,text} = await request(path);
  assert.equal(response.status,200,path);
  assert.match(response.headers.get('content-type'),/text\/html/,path);
  assert.match(response.headers.get('x-robots-tag') || '',/noindex/,path);
  assert.match(text,path.startsWith('/admin') ? /assets\/admin-.*\.js/ : /main-QVJBXEMY\.js/,path);
}));
await Promise.all(sections.map(async (section) => {
  const path = '/api/admin/'+section;
  const {response,text} = await request(path,{ headers });
  assert.equal(response.status,200,path);
  const parsed = JSON.parse(text);
  if (section === 'orders') {
    assert.equal(parsed.data.orders.length,12);
    assert.ok(parsed.data.orders.every(order=>order.order_number?.startsWith('DEMO-')));
  }
}));
const {response: catalog,text: catalogText} = await request('/api/products?page=1&limit=100');
assert.equal(catalog.status,200);
assert.ok(JSON.parse(catalogText).data.length >= 30,'Public catalog');
const {response: robots} = await request('/robots.txt');
assert.equal(robots.status,200,'Preview robots.txt');
const {text: leakedConfig} = await request('/credentials.json');
assert.ok(!leakedConfig.includes(config.password) && !leakedConfig.includes(config.adminSecret),'Credentials are outside the web root');
const logout = await request('/api/admin/logout',{method:'POST',headers});
assert.equal(logout.response.status,200,'Admin logout');
console.log(`Verified ${htmlRoutes.length} pages, ${sections.length} authenticated endpoints, the current catalog, and demo order data at ${origin}.`);
