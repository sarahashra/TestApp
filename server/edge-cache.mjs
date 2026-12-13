const DEFAULT_PREFIX = '/api-edge';
const DEFAULT_TTL_SECONDS = 120;
const ALLOWED_PATHS = new Set([
  '/store/settings',
  '/settings',
  '/store/home',
  '/store/version',
  '/categories',
  '/products',
  '/products/filters/sort',
  '/products/filters/colors',
  '/ai/settings',
  '/shipping-methods',
  '/cities',
  '/payment-methods',
]);
const ALLOWED_PATTERNS = [
  /^\/store\/page\/[^/]+$/,
  /^\/products\/[^/]+$/,
  /^\/products\/[^/]+\/related$/,
];

function isPublicCacheablePath(pathname) {
  return ALLOWED_PATHS.has(pathname) || ALLOWED_PATTERNS.some((pattern) => pattern.test(pathname));
}

/**
 * Cloudflare's default cache only stores responses whose path ends in a
 * cacheable file extension. Public storefront reads are therefore exposed
 * under `/api-edge/<path>.js` so anonymous GETs can be served from the edge
 * without changing the API contracts the storefront expects.
 */
export function rewriteEdgeApiRequest(url, prefix = DEFAULT_PREFIX) {
  if (typeof url !== 'string' || !url.startsWith(prefix + '/')) return null;
  const queryIndex = url.indexOf('?');
  const pathname = queryIndex === -1 ? url : url.slice(0, queryIndex);
  const search = queryIndex === -1 ? '' : url.slice(queryIndex);
  if (!pathname.endsWith('.js')) return null;
  let target = pathname.slice(prefix.length, -3);
  // Compatibility for the first deployed bootstrap, which generated
  // /api-edge/api/<path>.js by retaining the /api prefix from the original URL.
  if (target.startsWith('/api/')) target = target.slice(4);
  if (!target.startsWith('/') || !isPublicCacheablePath(target)) return null;
  return '/api' + target + search;
}

export function edgeApiCacheMiddleware({ prefix = DEFAULT_PREFIX, ttl = DEFAULT_TTL_SECONDS } = {}) {
  const cacheControl = `public, max-age=${ttl}, s-maxage=${ttl}, stale-while-revalidate=60`;
  return function edgeApiCache(req, res, next) {
    if (!req.url.startsWith(prefix + '/')) return next();
    if (req.method === 'OPTIONS') {
      const origin = req.get('origin');
      if (origin) {
        res.set('Access-Control-Allow-Origin', origin);
        res.set('Access-Control-Allow-Credentials', 'true');
        res.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
        res.set('Access-Control-Allow-Headers', req.get('access-control-request-headers') || 'Content-Type, Authorization, X-Client-App, X-Language, X-Request-Id');
        res.set('Access-Control-Max-Age', '600');
        res.vary('Origin');
      }
      res.statusCode = 204;
      res.end();
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const target = rewriteEdgeApiRequest(req.url, prefix);
    if (!target) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end('{"success":false,"message":"Not found"}');
      return;
    }
    req.url = target;
    res.setHeader('Cache-Control', cacheControl);
    res.setHeader('X-Edge-Cache', 'alias');
    next();
  };
}
