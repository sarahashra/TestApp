// Retire the original storefront worker if this page is still controlled by it.
// Do not reload: the next navigation will use the current network assets.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then(registrations => Promise.all(
    registrations.filter(registration => {
      const worker = registration.active || registration.waiting || registration.installing;
      return worker && new URL(worker.scriptURL).pathname === '/ngsw-worker.js';
    }).map(registration => registration.unregister())
  )).catch(() => {});
}

// Read the current local catalog after edits rather than an older browser cache.
try {
  localStorage.removeItem('nisa.cache.storeHome.v1');
  localStorage.removeItem('nisa.cache.storeSettings.v1');
} catch { /* The storefront also works when browser storage is unavailable. */ }

// Deduplicate concurrent/repeated storefront API reads and throttle background pings.
(() => {
  if (typeof window === 'undefined' || typeof XMLHttpRequest === 'undefined') return;
  if (window.__nisaNetworkDedupInstalled) return;
  window.__nisaNetworkDedupInstalled = true;

  const READ_TTL_MS = 5 * 60_000;
  const VERSION_TTL_MS = 5 * 60_000;
  const PING_THROTTLE_MS = 40_000;

  const cacheableReadPaths = new Set([
    '/api/store/settings',
    '/api/categories',
    '/api/store/home',
    '/api/store/promotion',
    '/api/shipping-methods',
    '/api/ai/settings',
    '/api/store/cookie-consent',
  ]);

  const isCacheableGet = (pathname) =>
    cacheableReadPaths.has(pathname) ||
    pathname === '/api/store/version' ||
    pathname === '/api/products' ||
    pathname.startsWith('/api/products/filters/') ||
    /^\/api\/products\/[^/]+$/.test(pathname) ||
    /^\/api\/products\/[^/]+\/related$/.test(pathname) ||
    /^\/api\/store\/page\/[^/]+$/.test(pathname);

  const cacheKeyFor = (url) => {
    if (url.pathname === '/api/store/version') {
      const params = new URLSearchParams(url.search);
      params.delete('_');
      const qs = params.toString();
      return qs ? `${url.pathname}?${qs}` : url.pathname;
    }
    return `${url.pathname}${url.search}`;
  };

  const ttlFor = (pathname) => (pathname === '/api/store/version' ? VERSION_TTL_MS : READ_TTL_MS);

  const responseCache = new Map();
  const inFlight = new Map();
  let lastPingPage = null;
  let lastPingAt = 0;

  const schedule = (fn) => {
    if (typeof queueMicrotask === 'function') queueMicrotask(fn);
    else window.setTimeout(fn, 0);
  };

  const parseHeaders = (rawHeaders) => {
    const map = new Map();
    if (!rawHeaders) return map;
    for (const line of rawHeaders.split(/\r?\n/)) {
      const idx = line.indexOf(':');
      if (idx > 0) {
        map.set(line.slice(0, idx).trim().toLowerCase(), line.slice(idx + 1).trim());
      }
    }
    return map;
  };

  const decodeBody = (res, responseType) => {
    if (responseType === 'json') {
      if (res.json !== undefined) return res.json;
      try {
        return res.text ? JSON.parse(res.text) : null;
      } catch {
        return null;
      }
    }
    if (responseType === 'arraybuffer') {
      return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(res.text).buffer : res.text;
    }
    if (responseType === 'blob') {
      const type = res.headerMap.get('content-type') || 'application/json';
      return new Blob([res.text], { type });
    }
    return res.text;
  };

  const fulfillXhr = (xhr, res) => {
    schedule(() => {
      if (xhr._nisaAborted) return;
      const rt = xhr.responseType || '';
      const decoded = decodeBody(res, rt);
      Object.defineProperties(xhr, {
        readyState: { value: 4, configurable: true },
        status: { value: res.status, configurable: true },
        statusText: { value: res.statusText, configurable: true },
        responseURL: { value: res.responseURL, configurable: true },
        response: { value: decoded, configurable: true },
        getAllResponseHeaders: { value: () => res.rawHeaders, configurable: true },
        getResponseHeader: { value: (name) => res.headerMap.get(String(name).toLowerCase()) ?? null, configurable: true },
      });
      if (rt === '' || rt === 'text') {
        Object.defineProperty(xhr, 'responseText', { value: res.text, configurable: true });
      }
      xhr.dispatchEvent(new Event('readystatechange'));
      const loaded = res.text.length;
      xhr.dispatchEvent(new ProgressEvent('load', { lengthComputable: true, loaded, total: loaded }));
      xhr.dispatchEvent(new ProgressEvent('loadend', { lengthComputable: true, loaded, total: loaded }));
    });
  };

  const failXhr = (xhr, type = 'error') => {
    schedule(() => {
      if (xhr._nisaAborted) return;
      Object.defineProperty(xhr, 'readyState', { value: 4, configurable: true });
      xhr.dispatchEvent(new Event('readystatechange'));
      xhr.dispatchEvent(new ProgressEvent(type));
      xhr.dispatchEvent(new ProgressEvent('loadend'));
    });
  };

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  const origAbort = XMLHttpRequest.prototype.abort;
  const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;

  XMLHttpRequest.prototype.open = function (method, url, async = true, user, password) {
    this._nisaMeta = {
      method: String(method || 'GET').toUpperCase(),
      url: String(url || ''),
      async: async !== false,
      hasAuth: false,
    };
    this._nisaAborted = false;
    return origOpen.call(this, method, url, async, user, password);
  };

  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    if (this._nisaMeta && /^authorization$/i.test(String(name))) {
      this._nisaMeta.hasAuth = true;
    }
    return origSetHeader.call(this, name, value);
  };

  XMLHttpRequest.prototype.abort = function () {
    this._nisaAborted = true;
    return origAbort.call(this);
  };

  XMLHttpRequest.prototype.send = function (body) {
    const meta = this._nisaMeta;
    if (!meta || !meta.async || meta.hasAuth) {
      return origSend.call(this, body);
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(meta.url, window.location.origin);
    } catch {
      return origSend.call(this, body);
    }

    if (parsedUrl.origin !== window.location.origin || !parsedUrl.pathname.startsWith('/api/')) {
      return origSend.call(this, body);
    }

    // Throttle redundant analytics/ping heartbeats while keeping unload beacons intact.
    if (meta.method === 'POST' && parsedUrl.pathname === '/api/analytics/ping') {
      let payload = null;
      if (typeof body === 'string') {
        try {
          payload = JSON.parse(body);
        } catch {
          payload = null;
        }
      }
      if (!payload || payload.leaving !== true) {
        const now = Date.now();
        const page = typeof payload?.page === 'string' ? payload.page : '/';
        const isHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
        if (isHidden || (page === lastPingPage && now - lastPingAt < PING_THROTTLE_MS)) {
          const text = '{"success":true}';
          fulfillXhr(this, {
            status: 200,
            statusText: 'OK',
            responseURL: parsedUrl.href,
            rawHeaders: 'content-type: application/json\r\n',
            headerMap: new Map([['content-type', 'application/json']]),
            text,
            json: { success: true },
          });
          return;
        }
        lastPingPage = page;
        lastPingAt = now;
      }
      return origSend.call(this, body);
    }

    // Invalidate cached reads on mutating API calls.
    if (meta.method !== 'GET') {
      if (parsedUrl.pathname === '/api/store/cookie-consent') {
        responseCache.delete('/api/store/cookie-consent');
      } else if (parsedUrl.pathname.startsWith('/api/admin/')) {
        responseCache.clear();
      }
      return origSend.call(this, body);
    }

    if (!isCacheableGet(parsedUrl.pathname)) {
      return origSend.call(this, body);
    }

    const key = cacheKeyFor(parsedUrl);
    const now = Date.now();
    const cached = responseCache.get(key);
    if (cached && cached.expiresAt > now) {
      fulfillXhr(this, cached.res);
      return;
    }

    const pending = inFlight.get(key);
    if (pending) {
      pending.then(
        (res) => fulfillXhr(this, res),
        () => failXhr(this, 'error')
      );
      return;
    }

    let resolvePending;
    let rejectPending;
    const promise = new Promise((resolve, reject) => {
      resolvePending = resolve;
      rejectPending = reject;
    });
    inFlight.set(key, promise);

    const cleanup = () => {
      if (inFlight.get(key) === promise) inFlight.delete(key);
    };

    this.addEventListener('load', () => {
      cleanup();
      let text = '';
      let json;
      try {
        if (this.responseType === 'json') {
          json = this.response;
          text = json === undefined ? '' : JSON.stringify(json);
        } else if (this.responseType === '' || this.responseType === 'text') {
          text = this.responseText || '';
        }
      } catch {
        text = '';
      }
      const rawHeaders = this.getAllResponseHeaders() || '';
      const res = {
        status: this.status,
        statusText: this.statusText || 'OK',
        responseURL: this.responseURL || parsedUrl.href,
        rawHeaders,
        headerMap: parseHeaders(rawHeaders),
        text,
        json,
      };
      if (this.status >= 200 && this.status < 300) {
        responseCache.set(key, { res, expiresAt: Date.now() + ttlFor(parsedUrl.pathname) });
      }
      resolvePending(res);
    }, { once: true });

    const onFail = () => {
      cleanup();
      rejectPending(new Error('Network request failed'));
    };
    this.addEventListener('error', onFail, { once: true });
    this.addEventListener('abort', onFail, { once: true });
    this.addEventListener('timeout', onFail, { once: true });

    return origSend.call(this, body);
  };

  // Also wrap globalThis.fetch (used by Angular FetchBackend in chunk-3EFISM7W.js).
  if (typeof globalThis.fetch === 'function' && typeof Response !== 'undefined') {
    const origFetch = globalThis.fetch.bind(globalThis);
    const buildFetchResponse = (res) => {
      const headers = new Headers();
      if (res.headerMap) {
        for (const [k, v] of res.headerMap.entries()) headers.set(k, v);
      }
      const response = new Response(res.text, {
        status: res.status,
        statusText: res.statusText || 'OK',
        headers,
      });
      if (res.responseURL) {
        try {
          Object.defineProperty(response, 'url', { value: res.responseURL, configurable: true });
        } catch { /* ignore read-only url if non-configurable */ }
      }
      return response;
    };

    const hasAuthHeader = (headersLike) => {
      if (!headersLike) return false;
      if (typeof Headers !== 'undefined' && headersLike instanceof Headers) {
        return headersLike.has('authorization');
      }
      if (Array.isArray(headersLike)) {
        return headersLike.some(([k]) => /^authorization$/i.test(String(k)));
      }
      if (typeof headersLike === 'object') {
        return Object.keys(headersLike).some((k) => /^authorization$/i.test(k));
      }
      return false;
    };

    globalThis.fetch = function (input, init) {
      const isReq = typeof Request !== 'undefined' && input instanceof Request;
      const rawUrl = typeof input === 'string' ? input : (isReq ? input.url : String(input || ''));
      const method = String(init?.method || (isReq ? input.method : 'GET')).toUpperCase();

      if (hasAuthHeader(init?.headers) || (isReq && hasAuthHeader(input.headers))) {
        return origFetch(input, init);
      }

      let parsedUrl;
      try {
        parsedUrl = new URL(rawUrl, window.location.origin);
      } catch {
        return origFetch(input, init);
      }

      if (parsedUrl.origin !== window.location.origin || !parsedUrl.pathname.startsWith('/api/')) {
        return origFetch(input, init);
      }

      if (method === 'POST' && parsedUrl.pathname === '/api/analytics/ping') {
        let payload = null;
        if (typeof init?.body === 'string') {
          try {
            payload = JSON.parse(init.body);
          } catch {
            payload = null;
          }
        }
        if (!payload || payload.leaving !== true) {
          const now = Date.now();
          const page = typeof payload?.page === 'string' ? payload.page : '/';
          const isHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
          if (isHidden || (page === lastPingPage && now - lastPingAt < PING_THROTTLE_MS)) {
            return Promise.resolve(new Response('{"success":true}', {
              status: 200,
              statusText: 'OK',
              headers: { 'content-type': 'application/json' },
            }));
          }
          lastPingPage = page;
          lastPingAt = now;
        }
        return origFetch(input, init);
      }

      if (method !== 'GET') {
        if (parsedUrl.pathname === '/api/store/cookie-consent') {
          responseCache.delete('/api/store/cookie-consent');
        } else if (parsedUrl.pathname.startsWith('/api/admin/')) {
          responseCache.clear();
        }
        return origFetch(input, init);
      }

      if (!isCacheableGet(parsedUrl.pathname)) {
        return origFetch(input, init);
      }

      const key = cacheKeyFor(parsedUrl);
      const now = Date.now();
      const cached = responseCache.get(key);
      if (cached && cached.expiresAt > now) {
        return Promise.resolve(buildFetchResponse(cached.res));
      }

      const pending = inFlight.get(key);
      if (pending) {
        return pending.then((res) => buildFetchResponse(res));
      }

      const fetchInit = init ? { ...init } : {};
      delete fetchInit.signal;

      const promise = origFetch(isReq ? rawUrl : input, fetchInit).then(async (resp) => {
        const text = await resp.clone().text();
        const headerMap = new Map();
        resp.headers.forEach((v, k) => headerMap.set(k.toLowerCase(), v));
        const rawHeaders = [...headerMap.entries()].map(([k, v]) => `${k}: ${v}`).join('\r\n');
        const res = {
          status: resp.status,
          statusText: resp.statusText || 'OK',
          responseURL: resp.url || parsedUrl.href,
          rawHeaders,
          headerMap,
          text,
          json: undefined,
        };
        if (resp.status >= 200 && resp.status < 300) {
          responseCache.set(key, { res, expiresAt: Date.now() + ttlFor(parsedUrl.pathname) });
        }
        return res;
      }).finally(() => {
        if (inFlight.get(key) === promise) inFlight.delete(key);
      });

      inFlight.set(key, promise);
      return promise.then((res) => buildFetchResponse(res));
    };
  }
})();

// Nisa theme (opt-in Dark Mode; Light Mode is always the default)
const NISA_THEME_KEY = 'nisa.theme.v1';
const getSavedTheme = () => {
  try {
    return localStorage.getItem(NISA_THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
};
const applyTheme = (theme, animate = false) => {
  const root = document.documentElement;
  if (animate) {
    root.classList.add('nisa-theme-transition');
    window.setTimeout(() => root.classList.remove('nisa-theme-transition'), 320);
  }
  if (theme === 'dark') {
    root.setAttribute('data-nisa-theme', 'dark');
  } else {
    root.removeAttribute('data-nisa-theme');
  }
  try {
    localStorage.setItem(NISA_THEME_KEY, theme);
  } catch { /* ignore storage errors */ }
};
if (typeof document !== 'undefined' && getSavedTheme() === 'dark') {
  document.documentElement.setAttribute('data-nisa-theme', 'dark');
}

// Nisa editorial motion layer — strictly additive, preserves all existing behavior & animations.
(() => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__nisaMotionInstalled) return;
  window.__nisaMotionInstalled = true;

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

  const init = () => {
    if (!document.body) return;

    // 0. Dark Mode toggle button (Light Mode default)
    if (!document.getElementById('nisa-theme-toggle')) {
      const btn = document.createElement('button');
      btn.id = 'nisa-theme-toggle';
      btn.type = 'button';

      const moonSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
      const sunSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';

      const syncToggleUi = () => {
        const isDark = document.documentElement.getAttribute('data-nisa-theme') === 'dark';
        const isAr = (document.documentElement.lang || '').toLowerCase().startsWith('ar');
        const label = isDark
          ? (isAr ? 'الوضع النهاري' : 'Light')
          : (isAr ? 'الوضع الليلي' : 'Dark');
        const ariaLabel = isDark
          ? (isAr ? 'التبديل إلى الوضع النهاري' : 'Switch to light mode')
          : (isAr ? 'التبديل إلى الوضع الليلي' : 'Switch to dark mode');
        btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
        btn.setAttribute('aria-label', ariaLabel);
        btn.title = ariaLabel;
        btn.innerHTML = `${isDark ? sunSvg : moonSvg}<span>${label}</span>`;
      };

      btn.addEventListener('click', () => {
        const isDark = document.documentElement.getAttribute('data-nisa-theme') === 'dark';
        applyTheme(isDark ? 'light' : 'dark', true);
        syncToggleUi();
      });

      const mountToggle = () => {
        const header = document.querySelector('.header');
        const hasNormalHeader = Boolean(header && header.querySelector('.hamburger'));
        if (!hasNormalHeader) {
          if (btn.parentElement) btn.remove();
          return;
        }
        const host = header.querySelector('.container') || header;
        if (btn.parentElement !== host) {
          host.appendChild(btn);
        }
      };

      syncToggleUi();
      mountToggle();

      if ('MutationObserver' in window) {
        new MutationObserver(syncToggleUi).observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['lang', 'dir'],
        });
        new MutationObserver(mountToggle).observe(document.body, {
          childList: true,
          subtree: true,
        });
      }
    }

    // 0b. Floating background stars (like original seasonal layer)
    if (!document.getElementById('nisa-bg-stars')) {
      const layer = document.createElement('div');
      layer.id = 'nisa-bg-stars';
      layer.setAttribute('aria-hidden', 'true');
      const starCount = window.innerWidth < 600 ? 14 : 22;
      for (let i = 0; i < starCount; i++) {
        const el = document.createElement('span');
        el.className = i % 3 === 0 ? 'nisa-bg-star nisa-bg-star--dot' : 'nisa-bg-star';
        const size = i % 3 === 0 ? 5 + (i % 3) : 8 + (i % 5);
        el.style.width = `${size}px`;
        el.style.height = `${size}px`;
        el.style.left = `${((i * 100) / starCount + (i % 3) * 2.5) % 98}%`;
        if (reducedMotion) el.style.top = `${(i * 37) % 95}%`;
        el.style.setProperty('--nisa-fall-dur', `${15 + (i % 7) * 2.4}s`);
        el.style.setProperty('--nisa-fall-delay', `${-((i * 1.9) % 18).toFixed(1)}s`);
        el.style.setProperty('--nisa-drift', `${(i % 2 === 0 ? 1 : -1) * (10 + (i % 4) * 5)}px`);
        el.style.setProperty('--nisa-star-opacity', (0.55 + (i % 4) * 0.1).toFixed(2));
        layer.appendChild(el);
      }
      document.body.appendChild(layer);
    }

    // 1. Scroll progress hairline
    if (!reducedMotion && !document.getElementById('nisa-scroll-progress')) {
      const bar = document.createElement('div');
      bar.id = 'nisa-scroll-progress';
      bar.setAttribute('aria-hidden', 'true');
      document.body.appendChild(bar);

      let rafId = 0;
      const updateProgress = () => {
        rafId = 0;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
        bar.style.transform = `scaleX(${ratio})`;
        bar.classList.toggle('is-active', window.scrollY > 24 && max > 0);
      };
      const onScroll = () => {
        if (!rafId) rafId = window.requestAnimationFrame(updateProgress);
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('resize', onScroll, { passive: true });
      updateProgress();
    }

    // 1b. Smooth Scroll-to-Top button
    if (!document.getElementById('nisa-scroll-top')) {
      const topBtn = document.createElement('button');
      topBtn.id = 'nisa-scroll-top';
      topBtn.type = 'button';
      topBtn.setAttribute('aria-label', 'Back to top');
      topBtn.title = 'Back to top';
      topBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
      topBtn.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
      });
      document.body.appendChild(topBtn);

      const syncTopBtn = () => {
        topBtn.classList.toggle('is-visible', window.scrollY > 420);
      };
      window.addEventListener('scroll', syncTopBtn, { passive: true });
      syncTopBtn();
    }

    // 2. Editorial hairline draw under section titles
    const observedTitles = new WeakSet();
    const titleObserver =
      !reducedMotion && 'IntersectionObserver' in window
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                if (entry.isIntersecting) {
                  entry.target.classList.add('nisa-title-drawn');
                  titleObserver.unobserve(entry.target);
                }
              }
            },
            { threshold: 0.25, rootMargin: '0px 0px -8% 0px' }
          )
        : null;

    const scanTitles = () => {
      document.querySelectorAll('.section-title').forEach((el) => {
        if (observedTitles.has(el)) return;
        observedTitles.add(el);
        el.classList.add('nisa-title-ready');
        if (titleObserver) {
          titleObserver.observe(el);
        } else {
          el.classList.add('nisa-title-drawn');
        }
      });
    };

    // 3. Cart badge confirmation pop & star burst when item is added
    const spawnStars = (originX, originY, count = 10, spread = 58) => {
      if (reducedMotion || !Number.isFinite(originX) || !Number.isFinite(originY)) return;
      const layer = document.createElement('div');
      layer.className = 'nisa-star-burst';
      layer.setAttribute('aria-hidden', 'true');

      for (let i = 0; i < count; i++) {
        const star = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        const size = 14 + Math.round(Math.random() * 14);
        star.setAttribute('viewBox', '0 0 24 24');
        star.setAttribute('width', String(size));
        star.setAttribute('height', String(size));
        star.classList.add('nisa-star');
        if (i % 3 === 1) star.classList.add('nisa-star--alt');

        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('fill', 'currentColor');
        path.setAttribute('d', 'M12 1.5L14.4 9.6L22.5 12L14.4 14.4L12 22.5L9.6 14.4L1.5 12L9.6 9.6Z');
        star.appendChild(path);

        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const dist = spread * (0.6 + Math.random() * 0.8);
        const dx = Math.cos(angle) * dist;
        const dy = Math.sin(angle) * dist - 18;
        const rot = `${Math.round((Math.random() - 0.5) * 110)}deg`;
        const scale = (0.85 + Math.random() * 0.55).toFixed(2);
        const dur = `${780 + Math.round(Math.random() * 260)}ms`;
        const delay = `${Math.round(Math.random() * 60)}ms`;

        star.style.left = `${originX}px`;
        star.style.top = `${originY}px`;
        star.style.setProperty('--nisa-dx', `${dx.toFixed(1)}px`);
        star.style.setProperty('--nisa-dy', `${dy.toFixed(1)}px`);
        star.style.setProperty('--nisa-rot', rot);
        star.style.setProperty('--nisa-scale', scale);
        star.style.setProperty('--nisa-dur', dur);
        star.style.setProperty('--nisa-delay', delay);
        layer.appendChild(star);
      }

      document.body.appendChild(layer);
      window.setTimeout(() => layer.remove(), 1150);
    };

    let toastTimer = 0;
    const showNisaToast = (enText, arText) => {
      let toast = document.getElementById('nisa-toast');
      if (!toast) {
        toast = document.createElement('div');
        toast.id = 'nisa-toast';
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');
        document.body.appendChild(toast);
      }
      const isAr = (document.documentElement.lang || '').toLowerCase().startsWith('ar') || document.documentElement.dir === 'rtl';
      toast.textContent = isAr ? arText : enText;
      toast.classList.add('is-visible');
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 3200);
    };

    const getMissingOptionMessage = (scope) => {
      if (!scope) return null;
      const hasColorOptions = scope.querySelectorAll('.color-swatch:not(.color-swatch--all):not(:disabled):not(.out-of-stock), .product-card__color-dot').length > 0;
      const colorPicked = Boolean(scope.querySelector('.color-swatch:not(.color-swatch--all).selected, .product-card__color-dot[aria-pressed="true"]'));
      const hasSizeOptions = scope.querySelectorAll('.size-btn:not(:disabled):not(.out-of-stock), .product-card__size').length > 0;
      const sizePicked = Boolean(scope.querySelector('.size-btn.selected, .product-card__size[aria-pressed="true"]'));

      if (hasColorOptions && !colorPicked && hasSizeOptions && !sizePicked) {
        return ['Please choose a color and size first.', 'يرجى اختيار اللون والمقاس أولاً'];
      }
      if (hasColorOptions && !colorPicked) {
        return ['Please choose a color first.', 'يرجى اختيار اللون أولاً'];
      }
      if (hasSizeOptions && !sizePicked) {
        return ['Please choose a size first.', 'يرجى اختيار المقاس أولاً'];
      }
      return null;
    };

    // Detect clicks on disabled Add to Cart buttons inside Quick View / product page
    document.addEventListener(
      'pointerdown',
      (e) => {
        const row = e.target instanceof Element ? e.target.closest('.add-to-cart-row, .add-to-cart-btn') : null;
        if (!row) return;
        const addBtn = row.classList.contains('add-to-cart-btn') ? row : row.querySelector('.add-to-cart-btn');
        if (!addBtn) return;
        const rect = addBtn.getBoundingClientRect();
        const insideBtn = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
        if (insideBtn && (addBtn.disabled || addBtn.getAttribute('aria-disabled') === 'true')) {
          const scope = addBtn.closest('.quick-view-dialog, app-product-quick-view-modal, .product-info, .product-detail, main');
          const missing = getMissingOptionMessage(scope);
          if (missing) showNisaToast(missing[0], missing[1]);
        }
      },
      { capture: true, passive: true }
    );

    document.addEventListener(
      'click',
      (e) => {
        const btn = e.target instanceof Element ? e.target.closest('button, a.btn, .btn, a[href*="checkout"], [role="button"]') : null;
        if (!btn || btn.disabled || btn.getAttribute('aria-disabled') === 'true') return;

        // If clicking Quick Add on a product card that requires choosing size/color, alert why & open Quick View
        if (btn.classList.contains('product-card__quick-add')) {
          const card = btn.closest('.product-card');
          const missing = getMissingOptionMessage(card);
          if (missing) {
            const quickViewBtn = card?.querySelector('.product-card__quick-view');
            e.preventDefault();
            e.stopImmediatePropagation();
            showNisaToast(missing[0], missing[1]);
            quickViewBtn?.click();
            return;
          }
        }

        if (!reducedMotion) {
          btn.classList.remove('nisa-btn-pressed');
          void btn.offsetWidth;
          btn.classList.add('nisa-btn-pressed');
          window.setTimeout(() => btn.classList.remove('nisa-btn-pressed'), 360);
        }

        const btnLabel = `${btn.textContent || ''} ${btn.getAttribute('aria-label') || ''} ${btn.className || ''}`
          .replace(/\s+/g, ' ')
          .trim();

        const placesOrder = /\bplace(?:\s+your)?\s+order\b|complete[-_\s]*order|تأكيد\s+الطلب|تأكيد\s+الشراء/i.test(btnLabel);
        const checksOut = /\b(?:proceed to )?check(?:\s|-)?out\b|إتمام(?:\s+ال)?(?:شراء|طلب)|تابع(?:\s+إلى)?\s+الدفع/i.test(btnLabel);

        // Star burst on Place Order (after navigating to order-confirmation)
        if (placesOrder) {
          const form = btn.closest('form');
          if (form && !form.checkValidity()) return;
          const clickPath = window.location.pathname;
          const rect = btn.getBoundingClientRect();
          const timeout = window.setTimeout(() => observer.disconnect(), 30000);
          const observer = new MutationObserver(() => {
            const currentPath = window.location.pathname;
            if (currentPath.includes('/order-confirmation')) {
              observer.disconnect();
              window.clearTimeout(timeout);
              const confirmation = document.querySelector('app-order-confirmation');
              const bounds = confirmation?.getBoundingClientRect();
              spawnStars(
                bounds?.width ? bounds.left + bounds.width / 2 : rect.left + rect.width / 2,
                bounds?.height ? bounds.top + bounds.height / 2 : rect.top + rect.height / 2,
                20,
                100
              );
            } else if (currentPath !== clickPath) {
              observer.disconnect();
              window.clearTimeout(timeout);
            }
          });
          observer.observe(document.body, { childList: true, subtree: true });
          return;
        }

        // Star burst on Checkout buttons (including inside cart drawer)
        if (checksOut) {
          const rect = btn.getBoundingClientRect();
          spawnStars(e.clientX || rect.left + rect.width / 2, e.clientY || rect.top + rect.height / 2, 20, 100);
          return;
        }

        if (!btn.closest('.cart-drawer') && !btn.closest('.header') && !btn.classList.contains('product-card__quick-add')) {
          if (btn.classList.contains('add-to-cart-btn') || /\badd[-_\s]*to[-_\s]*(cart|bag)\b|إضافة.{0,8}(?:السلة|الحقيبة)|أضف.{0,8}(?:السلة|الحقيبة)/i.test(btnLabel)) {
            const scope = btn.closest('.quick-view-dialog, app-product-quick-view-modal, .product-info, .product-detail, main');
            const missing = getMissingOptionMessage(scope);
            if (missing) {
              e.preventDefault();
              e.stopImmediatePropagation();
              showNisaToast(missing[0], missing[1]);
              return;
            }
            const rect = btn.getBoundingClientRect();
            spawnStars(e.clientX || rect.left + rect.width / 2, e.clientY || rect.top + rect.height / 2, 18, 92);
            showNisaToast('Added to cart ✦', 'تمت الإضافة إلى السلة ✦');
            return;
          }
        }

        if (btn.classList.contains('product-card__quick-add')) {
          const rect = btn.getBoundingClientRect();
          spawnStars(e.clientX || rect.left + rect.width / 2, e.clientY || rect.top + rect.height / 2, 18, 92);
          showNisaToast('Added to cart ✦', 'تمت الإضافة إلى السلة ✦');
        }
      },
      { capture: true }
    );

    const parseCount = (el) => {
      const n = Number.parseInt((el?.textContent || '').trim(), 10);
      return Number.isFinite(n) ? n : 0;
    };

    const observedBadges = new WeakSet();
    const triggerCartCelebration = (badge) => {
      badge.classList.remove('nisa-badge-pop');
      void badge.offsetWidth;
      badge.classList.add('nisa-badge-pop');

      const rect = badge.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        spawnStars(rect.left + rect.width / 2, rect.top + rect.height / 2, 8, 42);
      }
    };

    const scanBadges = () => {
      if (reducedMotion) return;
      document.querySelectorAll('.cart-count').forEach((badge) => {
        if (observedBadges.has(badge)) return;
        observedBadges.add(badge);
        let lastCount = parseCount(badge);
        const badgeObserver = new MutationObserver(() => {
          const nextCount = parseCount(badge);
          if (nextCount > lastCount) {
            triggerCartCelebration(badge);
          } else if (nextCount !== lastCount) {
            badge.classList.remove('nisa-badge-pop');
            void badge.offsetWidth;
            badge.classList.add('nisa-badge-pop');
          }
          lastCount = nextCount;
        });
        badgeObserver.observe(badge, { childList: true, characterData: true, subtree: true });
      });
    };

    const syncGoogleSignUpLabel = () => {
      const path = (window.location.pathname || '').toLowerCase();
      const heading = document.querySelector('h1, h2, .auth-title')?.textContent?.trim() || '';
      const isSignUpPage = /\/(sign-?up|register)\b/.test(path) || /^(sign\s*up|إنشاء\s*حساب|تسجيل\s*جديد)$/i.test(heading);
      if (!isSignUpPage) return;
      document.querySelectorAll('button, [role="button"]').forEach((btn) => {
        if (!/sign\s*in\s*with\s*google|تسجيل\s*الدخول.*google/i.test(btn.textContent || '')) return;
        const walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
          if (/sign\s*in\s*with\s*google/i.test(node.nodeValue || '')) {
            node.nodeValue = node.nodeValue.replace(/sign\s*in\s*with\s*google/i, 'Sign up with Google');
          } else if (/تسجيل\s*الدخول.*google/i.test(node.nodeValue || '')) {
            node.nodeValue = node.nodeValue.replace(/تسجيل\s*الدخول.*google/i, 'إنشاء حساب عبر Google');
          }
        }
      });
    };

    const optimizeImages = () => {
      document.querySelectorAll('img').forEach((img) => {
        if (img.getAttribute('loading') === 'lazy') img.loading = 'eager';
        if (!img.hasAttribute('decoding')) img.decoding = 'async';
      });
    };

    let warmStarted = false;
    const warmStorefrontAssets = () => {
      if (warmStarted) return;
      warmStarted = true;
      const w = window.innerWidth <= 540 ? 400 : 800;
      const preloaded = new Set();
      const queue = [];
      const enqueue = (url) => {
        if (!url || typeof url !== 'string' || !url.startsWith('/uploads/') || preloaded.has(url)) return;
        preloaded.add(url);
        queue.push(url);
      };
      const flushQueue = () => {
        let active = 0;
        const next = () => {
          while (active < 4 && queue.length > 0) {
            const src = queue.shift();
            active++;
            const img = new Image();
            img.decoding = 'async';
            img.onload = img.onerror = () => { active--; next(); };
            img.src = src;
          }
        };
        next();
      };

      Promise.allSettled([
        fetch('/api/store/home').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/products?page=1&limit=12&status=ACTIVE').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/products/filters/sort').catch(() => null),
        fetch('/api/products/filters/colors').catch(() => null),
      ]).then(([homeRes, prodRes]) => {
        const home = homeRes.status === 'fulfilled' ? homeRes.value?.data?.home : null;
        if (home) {
          for (const s of home.hero?.sections || []) enqueue(s?.image);
          for (const c of home.homeCollections || []) {
            enqueue(c?.image);
            enqueue(c?.hoverImage);
          }
          enqueue(home.promoBanner?.image);
          enqueue(home.promoBanner?.mobileImage);
          for (const p of [...(home.newArrivals || []), ...(home.bestSellers || []), ...(home.promoBannerProducts || [])]) {
            if (p?.defaultImage) enqueue(`${p.defaultImage}?w=${w}&q=82`);
            if (p?.hoverImage) enqueue(`${p.hoverImage}?w=${w}&q=82`);
          }
        }
        const prods = prodRes.status === 'fulfilled' ? prodRes.value?.data : null;
        if (Array.isArray(prods)) {
          for (const p of prods) {
            if (p?.defaultImage) enqueue(`${p.defaultImage}?w=${w}&q=82`);
          }
        }
        flushQueue();
      }).catch(() => {});
    };

    if (document.readyState === 'complete') {
      window.setTimeout(warmStorefrontAssets, 250);
    } else {
      window.addEventListener('load', () => window.setTimeout(warmStorefrontAssets, 250), { once: true });
    }

    scanTitles();
    scanBadges();
    syncGoogleSignUpLabel();
    optimizeImages();

    if ('MutationObserver' in window) {
      let scanScheduled = false;
      const domObserver = new MutationObserver(() => {
        if (scanScheduled) return;
        scanScheduled = true;
        window.requestAnimationFrame(() => {
          scanScheduled = false;
          scanTitles();
          scanBadges();
          syncGoogleSignUpLabel();
          optimizeImages();
        });
      });
      domObserver.observe(document.body, { childList: true, subtree: true });
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
