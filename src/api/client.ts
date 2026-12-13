// Typed API client. Ports the behavior of public/storefront-bootstrap.js
// (in-flight dedup, 2-min response cache, /api-edge alias, ping throttle,
// mutation invalidation) into plain fetch calls — no monkey-patching.

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  code?: string;
  pagination?: { page: number; limit: number; total: number; totalPages: number };
  [key: string]: unknown;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  body?: ApiResponse;

  constructor(status: number, body: ApiResponse | undefined, fallbackMessage?: string) {
    super(body?.message || fallbackMessage || `Request failed (${status})`);
    this.status = status;
    this.code = body?.code;
    this.body = body;
  }
}

const READ_TTL_MS = 2 * 60_000;
const VERSION_TTL_MS = 5 * 60_000;
const PING_THROTTLE_MS = 40_000;
const EDGE_BUCKET_MS = 120_000;

const CACHEABLE_PATHS = new Set([
  '/api/store/settings',
  '/api/categories',
  '/api/store/home',
  '/api/store/promotion',
  '/api/shipping-methods',
  '/api/ai/settings',
  '/api/store/cookie-consent',
]);

const EDGE_EXCLUDED = new Set([
  '/api/store/cookie-consent',
  '/api/store/version',
  '/api/store/promotion',
]);

const isCacheableGet = (pathname: string): boolean =>
  CACHEABLE_PATHS.has(pathname) ||
  pathname === '/api/store/version' ||
  pathname === '/api/products' ||
  pathname.startsWith('/api/products/filters/') ||
  /^\/api\/products\/[^/]+$/.test(pathname) ||
  /^\/api\/products\/[^/]+\/related$/.test(pathname) ||
  /^\/api\/store\/page\/[^/]+$/.test(pathname);

const ttlFor = (pathname: string): number =>
  pathname === '/api/store/version' ? VERSION_TTL_MS : READ_TTL_MS;

function isMobileViewport(): boolean {
  try {
    return Boolean(window.matchMedia?.('(max-width: 640px)').matches);
  } catch {
    return false;
  }
}

// Computed lazily so tests can stub window.matchMedia per test.
function edgeAliasFor(url: URL): string | null {
  if (url.origin !== window.location.origin) return null;
  if (!isCacheableGet(url.pathname) || EDGE_EXCLUDED.has(url.pathname)) return null;
  const params = new URLSearchParams(url.search);
  params.set('_b', String(Math.floor(Date.now() / EDGE_BUCKET_MS)));
  if (isMobileViewport()) params.set('_m', '1');
  const targetPath = url.pathname.startsWith('/api/') ? url.pathname.slice(4) : url.pathname;
  return `${url.origin}/api-edge${targetPath}.js?${params.toString()}`;
}

function cacheKeyFor(url: URL): string {
  if (url.pathname === '/api/store/version') {
    const params = new URLSearchParams(url.search);
    params.delete('_');
    const qs = params.toString();
    return qs ? `${url.pathname}?${qs}` : url.pathname;
  }
  return `${url.pathname}${url.search}`;
}

interface CacheEntry {
  body: ApiResponse;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<ApiResponse>>();
let lastPingPage: string | null = null;
let lastPingAt = 0;

export function invalidateCache(pathname?: string): void {
  if (!pathname) {
    responseCache.clear();
    return;
  }
  if (pathname === '/api/store/cookie-consent') {
    responseCache.delete('/api/store/cookie-consent');
  } else if (pathname.startsWith('/api/admin/')) {
    responseCache.clear();
  }
}

/** Test/SSR helper: drop all client-side caching state. */
export function resetApiClientState(): void {
  responseCache.clear();
  inFlight.clear();
  lastPingPage = null;
  lastPingAt = 0;
}

async function parseBody(res: Response): Promise<ApiResponse> {
  try {
    return (await res.json()) as ApiResponse;
  } catch {
    return { success: res.ok };
  }
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  /** Raw body (FormData, Blob, string) sent as-is. */
  rawBody?: BodyInit;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Bypass response cache + dedup (still edge-aliased when cacheable). */
  skipCache?: boolean;
}

export async function apiRequest<T = unknown>(
  path: string,
  options: RequestOptions = {},
): Promise<ApiResponse<T>> {
  const method = (options.method || 'GET').toUpperCase();
  const url = new URL(path, window.location.origin);

  // Throttle redundant analytics pings, mirroring the bootstrap layer.
  if (method === 'POST' && url.pathname === '/api/analytics/ping' && !options.skipCache) {
    const payload = (options.body ?? {}) as { page?: string; leaving?: boolean };
    if (payload.leaving !== true) {
      const now = Date.now();
      const page = typeof payload.page === 'string' ? payload.page : '/';
      const isHidden =
        typeof document !== 'undefined' && document.visibilityState === 'hidden';
      if (isHidden || (page === lastPingPage && now - lastPingAt < PING_THROTTLE_MS)) {
        return { success: true } as ApiResponse<T>;
      }
      lastPingPage = page;
      lastPingAt = now;
    }
  }

  if (method !== 'GET') {
    invalidateCache(url.pathname);
    const res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      body:
        options.rawBody !== undefined
          ? options.rawBody
          : options.body !== undefined
            ? JSON.stringify(options.body)
            : undefined,
      signal: options.signal,
    });
    const parsed = (await parseBody(res)) as ApiResponse<T>;
    if (!res.ok) throw new ApiError(res.status, parsed);
    return parsed;
  }

  const cacheable = isCacheableGet(url.pathname) && !options.skipCache;
  if (!cacheable) {
    const res = await fetch(path, { credentials: 'same-origin', signal: options.signal });
    const parsed = (await parseBody(res)) as ApiResponse<T>;
    if (!res.ok) throw new ApiError(res.status, parsed);
    return parsed;
  }

  const key = cacheKeyFor(url);
  const now = Date.now();
  const cached = responseCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.body as ApiResponse<T>;
  }

  const pending = inFlight.get(key);
  if (pending) return pending as Promise<ApiResponse<T>>;

  const promise = (async (): Promise<ApiResponse> => {
    const alias = edgeAliasFor(url);
    const res = await fetch(alias || path, {
      credentials: 'same-origin',
      signal: options.signal,
    });
    const parsed = await parseBody(res);
    if (res.ok && parsed.success !== false) {
      responseCache.set(key, { body: parsed, expiresAt: Date.now() + ttlFor(url.pathname) });
    }
    if (!res.ok) throw new ApiError(res.status, parsed);
    return parsed;
  })().finally(() => {
    if (inFlight.get(key) === promise) inFlight.delete(key);
  });

  inFlight.set(key, promise);
  return promise as Promise<ApiResponse<T>>;
}

export const api = {
  get<T = unknown>(path: string, options?: RequestOptions): Promise<ApiResponse<T>> {
    return apiRequest<T>(path, { ...options, method: 'GET' });
  },
  post<T = unknown>(path: string, body?: unknown, options?: RequestOptions): Promise<ApiResponse<T>> {
    return apiRequest<T>(path, { ...options, method: 'POST', body });
  },
  put<T = unknown>(path: string, body?: unknown, options?: RequestOptions): Promise<ApiResponse<T>> {
    return apiRequest<T>(path, { ...options, method: 'PUT', body });
  },
  delete<T = unknown>(path: string, options?: RequestOptions): Promise<ApiResponse<T>> {
    return apiRequest<T>(path, { ...options, method: 'DELETE' });
  },
};

/** Fire-and-forget analytics ping (keepalive so unload beacons land). */
export function sendAnalyticsPing(payload: {
  sessionId: string;
  page: string;
  leaving?: boolean;
  userId?: string;
}): void {
  void apiRequest('/api/analytics/ping', { method: 'POST', body: payload }).catch(() => {});
}
