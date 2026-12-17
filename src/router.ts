// History router mirroring the Angular bundle's route table:
//   "" -> redirect "en"; /reset-password, /verify-email legacy redirects;
//   /:lang/... children; unknown lang -> en; ** -> en/not-found.
// URL is the source of truth for locale + view.

import type { AccountPage, CatalogQuery, Lang, RouteState } from './types';

const isLang = (v: string): v is Lang => v === 'en' || v === 'ar';

export function storedLang(): Lang {
  try {
    const v = localStorage.getItem('nisa_locale') || localStorage.getItem('nisa_lang');
    const parsed = v ? (JSON.parse(v) as unknown) : v;
    return parsed === 'ar' || parsed === 'en' ? parsed : 'en';
  } catch {
    return 'en';
  }
}

export function rememberLang(lang: Lang): void {
  try {
    localStorage.setItem('nisa_locale', JSON.stringify(lang));
    localStorage.setItem('nisa_lang', JSON.stringify(lang));
  } catch {
    // storage unavailable — URL still carries locale
  }
}

const num = (v: string | null): number | undefined => {
  if (v == null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

export function parseCatalogQuery(params: URLSearchParams): CatalogQuery {
  const q: CatalogQuery = {};
  const rawCategory = params.get('category')?.trim();
  const category = rawCategory ? rawCategory.split(/[?&]/)[0].trim() : '';
  if (category) q.category = category;
  const search = params.get('search')?.trim();
  if (search) q.search = search;
  const color = params.get('color')?.trim();
  if (color) q.color = color;
  const size = params.get('size')?.trim();
  if (size) q.size = size;
  const minPrice = num(params.get('minPrice'));
  if (minPrice != null) q.minPrice = minPrice;
  const maxPrice = num(params.get('maxPrice'));
  if (maxPrice != null) q.maxPrice = maxPrice;
  const availability = params.get('availability')?.trim();
  if (availability) q.availability = availability;
  const newArrival = params.get('newArrival');
  if (newArrival === 'true') q.newArrival = true;
  else if (newArrival === 'false') q.newArrival = false;
  const minRating = num(params.get('minRating'));
  if (minRating != null) q.minRating = minRating;
  const sort = params.get('sort')?.trim();
  if (sort) q.sort = sort;
  const page = num(params.get('page'));
  if (page != null && page >= 1) q.page = Math.floor(page);
  if (params.get('allProducts') === 'true') q.allProducts = true;
  return q;
}

export function buildCatalogQuery(q: CatalogQuery): string {
  const params = new URLSearchParams();
  if (q.category) params.set('category', q.category);
  if (q.search) params.set('search', q.search);
  if (q.color) params.set('color', q.color);
  if (q.size) params.set('size', q.size);
  if (q.minPrice != null) params.set('minPrice', String(q.minPrice));
  if (q.maxPrice != null) params.set('maxPrice', String(q.maxPrice));
  if (q.availability && q.availability !== 'all') params.set('availability', q.availability);
  if (q.newArrival != null) params.set('newArrival', String(q.newArrival));
  if (q.minRating != null) params.set('minRating', String(q.minRating));
  if (q.sort && q.sort !== 'CREATED_DESC') params.set('sort', q.sort);
  if (q.page != null && q.page > 1) params.set('page', String(q.page));
  if (q.allProducts) params.set('allProducts', 'true');
  const s = params.toString();
  return s ? `?${s}` : '';
}

const ACCOUNT_SEGMENTS: Record<string, AccountPage> = {
  '': 'dashboard',
  login: 'login',
  register: 'register',
  'verify-email': 'verify-email',
  'forgot-password': 'forgot-password',
  'reset-password': 'reset-password',
  orders: 'orders',
  profile: 'profile',
  addresses: 'addresses',
  wishlist: 'wishlist',
  loyalty: 'loyalty',
};

export function parsePath(pathname: string, search = ''): RouteState {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const segments = pathname.split('/').filter(Boolean).map((s) => decodeURIComponent(s));

  // Legacy root redirects (/reset-password, /verify-email without lang).
  if (segments.length === 1 && segments[0] === 'reset-password') {
    return { view: 'account', lang: storedLangOr('en'), page: 'reset-password' };
  }
  if (segments.length === 1 && segments[0] === 'verify-email') {
    return { view: 'account', lang: storedLangOr('en'), page: 'verify-email' };
  }

  const [first, ...rest] = segments;
  if (!first) {
    return { view: 'home', lang: storedLangOr('en') };
  }
  if (!isLang(first)) {
    // Unknown locale: bundle lang guard redirects to en, replacing the
    // bogus segment (e.g. /fr/catalog -> /en/catalog). A bare view segment
    // with no locale (/catalog) just gains the prefix.
    const lang = storedLangOr('en');
    const knownViews = new Set([
      'coming-soon', 'under-construction', 'store-not-found', 'not-found',
      'checkout', 'catalog', 'product', 'cart', 'order-confirmation',
      'track-order', 'contact', 'feedback', 'pricing', 'page', 'account',
    ]);
    const tail = knownViews.has(first) ? segments : rest;
    return parsePath(`/${lang}${tail.length ? '/' + tail.map(encodeURIComponent).join('/') : ''}`, search);
  }

  const lang = first;
  if (rest.length === 0) return { view: 'home', lang };
  const [seg, arg, sub] = rest;

  switch (seg) {
    case 'coming-soon':
      return { view: 'coming-soon', lang };
    case 'under-construction':
      return { view: 'under-construction', lang };
    case 'store-not-found':
      return { view: 'store-not-found', lang };
    case 'not-found':
      return { view: 'not-found', lang };
    case 'checkout':
      return { view: 'checkout', lang };
    case 'catalog':
      return { view: 'catalog', lang, query: parseCatalogQuery(params) };
    case 'product':
      return arg
        ? { view: 'product', lang, idOrSlug: arg, color: params.get('color') || undefined }
        : { view: 'not-found', lang };
    case 'cart':
      return { view: 'cart', lang };
    case 'order-confirmation':
      return { view: 'order-confirmation', lang };
    case 'track-order':
      return { view: 'track-order', lang };
    case 'contact':
      return { view: 'contact', lang };
    case 'feedback':
      return arg
        ? { view: 'feedback-invite', lang, token: arg }
        : { view: 'not-found', lang };
    case 'pricing':
      return { view: 'pricing', lang };
    case 'page':
      return { view: 'page', lang, slug: arg || undefined };
    case 'account': {
      if (!arg) return { view: 'account', lang, page: 'dashboard' };
      // rest = ['account', 'orders', ':id', 'refund'?]; sub is the order id.
      if (arg === 'orders' && sub && rest[3] === 'refund') {
        return { view: 'account', lang, page: 'order-refund', id: sub };
      }
      if (arg === 'orders' && sub) {
        return { view: 'account', lang, page: 'order-detail', id: sub };
      }
      const page = ACCOUNT_SEGMENTS[arg];
      return page
        ? { view: 'account', lang, page }
        : { view: 'not-found', lang };
    }
    default:
      return { view: 'not-found', lang };
  }
}

function storedLangOr(fallback: Lang): Lang {
  try {
    return storedLang() || fallback;
  } catch {
    return fallback;
  }
}

export function buildPath(route: RouteState): string {
  const { lang } = route;
  switch (route.view) {
    case 'home':
      return `/${lang}`;
    case 'catalog':
      return `/${lang}/catalog${buildCatalogQuery(route.query)}`;
    case 'product':
      return `/${lang}/product/${encodeURIComponent(route.idOrSlug)}${route.color ? `?color=${encodeURIComponent(route.color)}` : ''}`;
    case 'page':
      return route.slug ? `/${lang}/page/${encodeURIComponent(route.slug)}` : `/${lang}/page`;
    case 'contact':
      return `/${lang}/contact`;
    case 'cart':
      return `/${lang}/cart`;
    case 'checkout':
      return `/${lang}/checkout`;
    case 'order-confirmation':
      return `/${lang}/order-confirmation`;
    case 'track-order':
      return `/${lang}/track-order`;
    case 'wishlist':
      return `/${lang}/account/wishlist`;
    case 'feedback-invite':
      return `/${lang}/feedback/${encodeURIComponent(route.token)}`;
    case 'pricing':
      return `/${lang}/pricing`;
    case 'coming-soon':
      return `/${lang}/coming-soon`;
    case 'under-construction':
      return `/${lang}/under-construction`;
    case 'store-not-found':
      return `/${lang}/store-not-found`;
    case 'not-found':
      return `/${lang}/not-found`;
    case 'account': {
      const seg = route.page === 'dashboard' ? '' : route.page;
      if (route.page === 'order-detail') return `/${lang}/account/orders/${encodeURIComponent(route.id || '')}`;
      if (route.page === 'order-refund') return `/${lang}/account/orders/${encodeURIComponent(route.id || '')}/refund`;
      return seg ? `/${lang}/account/${seg}` : `/${lang}/account`;
    }
  }
}

/** Swap locale prefix preserving the rest of the path + query. */
export function withLang(pathname: string, lang: Lang): string {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length && isLang(segments[0])) segments[0] = lang;
  else segments.unshift(lang);
  return `/${segments.join('/')}`;
}

export function navigateTo(route: RouteState, mode: 'push' | 'replace' = 'push'): void {
  const path = buildPath(route);
  const current = `${window.location.pathname}${window.location.search}`;
  if (path !== current) {
    window.history[mode === 'replace' ? 'replaceState' : 'pushState']({}, '', path);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function currentRoute(): RouteState {
  return parsePath(window.location.pathname, window.location.search);
}

/** Guest-only account pages (bundle $e guard). */
export const GUEST_ONLY_PAGES: AccountPage[] = ['login', 'register', 'verify-email', 'forgot-password'];

/** Auth-required account pages (bundle be guard). Wishlist is public. */
export const AUTH_REQUIRED_PAGES: AccountPage[] = [
  'dashboard',
  'orders',
  'order-detail',
  'order-refund',
  'profile',
  'addresses',
  'loyalty',
];
