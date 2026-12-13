import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

function createMockEnv() {
  const sent = [];
  const fetched = [];

  class MockEvent {
    constructor(type) {
      this.type = type;
    }
  }

  class MockProgressEvent extends MockEvent {
    constructor(type, init = {}) {
      super(type);
      this.lengthComputable = Boolean(init.lengthComputable);
      this.loaded = init.loaded || 0;
      this.total = init.total || 0;
    }
  }

  class MockXMLHttpRequest {
    constructor() {
      this.readyState = 0;
      this.status = 0;
      this.statusText = '';
      this.responseType = '';
      this.responseURL = '';
      this.responseText = '';
      this.response = null;
      this._listeners = new Map();
      this._headers = {};
    }

    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }

    removeEventListener(type, fn) {
      this._listeners.get(type)?.delete(fn);
    }

    dispatchEvent(event) {
      const listeners = [...(this._listeners.get(event.type) || [])];
      for (const fn of listeners) fn.call(this, event);
      const handler = this[`on${event.type}`];
      if (typeof handler === 'function') handler.call(this, event);
    }

    open(method, url) {
      this._method = method;
      this._url = url;
    }

    setRequestHeader(name, value) {
      this._headers[name.toLowerCase()] = value;
    }

    getAllResponseHeaders() {
      return 'content-type: application/json\r\n';
    }

    getResponseHeader(name) {
      return name.toLowerCase() === 'content-type' ? 'application/json' : null;
    }

    abort() {}

    send(body) {
      const record = { method: this._method, url: this._url, body, xhr: this };
      sent.push(record);
      queueMicrotask(() => {
        const payload = JSON.stringify({ success: true, url: this._url, count: sent.length });
        this.readyState = 4;
        this.status = 200;
        this.statusText = 'OK';
        this.responseURL = `https://nisamodestwear.com${this._url}`;
        this.responseText = payload;
        this.response = this.responseType === 'json' ? JSON.parse(payload) : payload;
        this.dispatchEvent(new MockEvent('readystatechange'));
        this.dispatchEvent(new MockProgressEvent('load', { lengthComputable: true, loaded: payload.length, total: payload.length }));
        this.dispatchEvent(new MockProgressEvent('loadend', { lengthComputable: true, loaded: payload.length, total: payload.length }));
      });
    }
  }

  const documentMock = {
    visibilityState: 'visible',
    readyState: 'loading',
    documentElement: {
      getAttribute: () => null,
      setAttribute: () => {},
      removeAttribute: () => {},
      classList: { add: () => {}, remove: () => {} },
    },
    addEventListener: () => {},
  };

  const windowMock = {
    location: { origin: 'https://nisamodestwear.com', pathname: '/en' },
    setTimeout,
    clearTimeout,
  };

  const mockFetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    const method = (init.method || 'GET').toUpperCase();
    fetched.push({ method, url, body: init.body });
    const payload = JSON.stringify({ success: true, url, count: fetched.length });
    return new Response(payload, {
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
    });
  };

  const context = vm.createContext({
    window: windowMock,
    document: documentMock,
    XMLHttpRequest: MockXMLHttpRequest,
    fetch: mockFetch,
    Response,
    Headers,
    Request,
    Event: MockEvent,
    ProgressEvent: MockProgressEvent,
    Blob,
    URL,
    URLSearchParams,
    TextEncoder,
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
    navigator: {},
    queueMicrotask,
    setTimeout,
    clearTimeout,
    console,
  });
  windowMock.XMLHttpRequest = MockXMLHttpRequest;
  windowMock.fetch = mockFetch;
  context.globalThis = context;

  const code = fs.readFileSync(path.resolve('public/storefront-bootstrap.js'), 'utf8');
  vm.runInContext(code, context);

  const request = (method, url, { body = null, responseType = 'json' } = {}) =>
    new Promise((resolve, reject) => {
      const xhr = new context.XMLHttpRequest();
      xhr.responseType = responseType;
      xhr.addEventListener('load', () => resolve({ status: xhr.status, response: xhr.response }));
      xhr.addEventListener('error', () => reject(new Error('XHR error')));
      xhr.open(method, url, true);
      xhr.send(body);
    });

  return { sent, fetched, request, fetchApi: context.fetch, documentMock };
}

test('storefront-bootstrap rewrites API reads to the single-prefix edge alias', async () => {
  const { sent, fetched, request, fetchApi } = createMockEnv();

  await request('GET', '/api/store/settings');
  assert.equal(sent.length, 1);
  assert.match(sent[0].url, /^https:\/\/nisamodestwear\.com\/api-edge\/store\/settings\.js\?_b=\d+$/);
  assert.doesNotMatch(sent[0].url, /\/api-edge\/api\//);

  await fetchApi('/api/products?page=1&limit=24');
  assert.equal(fetched.length, 1);
  assert.match(fetched[0].url, /^https:\/\/nisamodestwear\.com\/api-edge\/products\.js\?.*page=1/);
  assert.doesNotMatch(fetched[0].url, /\/api-edge\/api\//);
});

test('storefront-bootstrap deduplicates concurrent and repeated read requests', async () => {
  const { sent, request } = createMockEnv();

  const [s1, s2] = await Promise.all([
    request('GET', '/api/store/settings'),
    request('GET', '/api/store/settings'),
  ]);
  assert.equal(s1.status, 200);
  assert.equal(s2.status, 200);
  assert.deepEqual(s1.response, s2.response);

  const [c1, c2, c3] = await Promise.all([
    request('GET', '/api/categories?status=PUBLISHED'),
    request('GET', '/api/categories?status=PUBLISHED'),
    request('GET', '/api/categories?status=PUBLISHED'),
  ]);
  assert.equal(c1.status, 200);
  assert.deepEqual(c1.response, c2.response);
  assert.deepEqual(c2.response, c3.response);

  await request('GET', '/api/store/version?_=1797028372715');
  await request('GET', '/api/store/version?_=1797028602234');
  await request('GET', '/api/store/version?_=1797028639134');

  assert.equal(sent.filter((r) => /^https:\/\/nisamodestwear\.com\/api-edge\/store\/settings\.js\?/.test(r.url)).length, 1);
  assert.equal(sent.filter((r) => /^https:\/\/nisamodestwear\.com\/api-edge\/categories\.js\?/.test(r.url)).length, 1);
  assert.equal(sent.filter((r) => r.url.startsWith('/api/store/version')).length, 1);
});

test('storefront-bootstrap throttles analytics/ping and invalidates cookie-consent on PUT', async () => {
  const { sent, request, documentMock } = createMockEnv();

  await request('POST', '/api/analytics/ping', { body: JSON.stringify({ sessionId: 'abc123456789', page: '/en' }) });
  await request('POST', '/api/analytics/ping', { body: JSON.stringify({ sessionId: 'abc123456789', page: '/en' }) });
  await request('POST', '/api/analytics/ping', { body: JSON.stringify({ sessionId: 'abc123456789', page: '/en/catalog' }) });

  documentMock.visibilityState = 'hidden';
  await request('POST', '/api/analytics/ping', { body: JSON.stringify({ sessionId: 'abc123456789', page: '/en/about' }) });
  await request('POST', '/api/analytics/ping', { body: JSON.stringify({ sessionId: 'abc123456789', leaving: true }) });

  assert.equal(sent.filter((r) => r.url === '/api/analytics/ping').length, 3);

  await request('GET', '/api/store/cookie-consent');
  await request('GET', '/api/store/cookie-consent');
  await request('PUT', '/api/store/cookie-consent', { body: JSON.stringify({ consent: 'all' }) });
  await request('GET', '/api/store/cookie-consent');

  assert.equal(sent.filter((r) => r.method === 'GET' && r.url === '/api/store/cookie-consent').length, 2);
});

test('storefront-bootstrap deduplicates and throttles globalThis.fetch (Angular FetchBackend)', async () => {
  const { fetched, fetchApi, documentMock } = createMockEnv();

  const [s1, s2] = await Promise.all([
    fetchApi('/api/store/settings'),
    fetchApi('/api/store/settings'),
  ]);
  assert.deepEqual(await s1.json(), await s2.json());

  const [c1, c2, c3] = await Promise.all([
    fetchApi('/api/categories?status=PUBLISHED'),
    fetchApi('/api/categories?status=PUBLISHED'),
    fetchApi('/api/categories?status=PUBLISHED'),
  ]);
  const [j1, j2, j3] = await Promise.all([c1.json(), c2.json(), c3.json()]);
  assert.deepEqual(j1, j2);
  assert.deepEqual(j2, j3);

  await fetchApi('/api/store/version?_=1797028372715');
  await fetchApi('/api/store/version?_=1797028602234');
  await fetchApi('/api/store/version?_=1797028639134');

  await fetchApi('/api/analytics/ping', { method: 'POST', body: JSON.stringify({ sessionId: 'abc123456789', page: '/en' }) });
  await fetchApi('/api/analytics/ping', { method: 'POST', body: JSON.stringify({ sessionId: 'abc123456789', page: '/en' }) });
  await fetchApi('/api/analytics/ping', { method: 'POST', body: JSON.stringify({ sessionId: 'abc123456789', page: '/en/catalog' }) });
  documentMock.visibilityState = 'hidden';
  await fetchApi('/api/analytics/ping', { method: 'POST', body: JSON.stringify({ sessionId: 'abc123456789', page: '/en/about' }) });

  assert.equal(fetched.filter((r) => /^https:\/\/nisamodestwear\.com\/api-edge\/store\/settings\.js\?/.test(r.url)).length, 1);
  assert.equal(fetched.filter((r) => /^https:\/\/nisamodestwear\.com\/api-edge\/categories\.js\?/.test(r.url)).length, 1);
  assert.equal(fetched.filter((r) => r.url.startsWith('/api/store/version')).length, 1);
  assert.equal(fetched.filter((r) => r.url === '/api/analytics/ping').length, 2);
});
