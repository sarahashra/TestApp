// Analytics producer + GA/Meta injection + per-route SEO.
// Mirrors the Angular bundle: sessionId in localStorage `nisa_visitor`,
// sanitized page paths (same rules as server/storefront-presence.mjs),
// consent-gated pixel events, ping heartbeat with leaving beacon.

import { apiRequest } from './client';
import type { Lang, Product, StoreData } from '../types';
import type { RouteState } from '../types';

export function visitorSessionId(): string {
  try {
    const existing = localStorage.getItem('nisa_visitor')?.trim();
    if (existing && /^[a-z0-9-]{10,80}$/i.test(existing)) return existing.slice(0, 80);
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem('nisa_visitor', id);
    return id.slice(0, 80);
  } catch {
    return `${Date.now()}-guest-session`;
  }
}

/** Mirror of server publicPage(): keep only public storefront paths. */
export function sanitizePage(input: string): string {
  const path = input.split(/[?#]/, 1)[0];
  if (/^\/(?:en|ar)(?:\/(?:catalog|product\/[\p{L}\p{N}_%-]{1,120}|page\/[a-z-]{1,40}))?\/?$/u.test(path)) {
    return path.replace(/\/$/, '') || '/';
  }
  return '/';
}

let consentState: string | null = null;
export function setConsentState(v: string | null): void { consentState = v; }
export function consentGranted(): boolean {
  return consentState === 'all' || consentState === 'accepted';
}

declare global {
  interface Window {
    dataLayer?: unknown[];
    fbq?: (...args: unknown[]) => void;
    gtag?: (...args: unknown[]) => void;
  }
}

export function initAnalytics(gaId: string | undefined, pixelId: string | undefined): void {
  if (gaId && consentGranted() && !document.querySelector('script[src*="googletagmanager.com/gtag"]')) {
    const sc = document.createElement('script');
    sc.async = true;
    sc.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
    document.head.appendChild(sc);
    window.dataLayer = window.dataLayer || [];
    window.gtag = (...args: unknown[]) => { window.dataLayer!.push(args); };
    window.gtag('js', new Date());
    window.gtag('config', gaId);
  }
  if (pixelId && consentGranted() && typeof window.fbq !== 'function') {
    const queue: unknown[][] = [];
    const fbq = ((...args: unknown[]) => { queue.push(args); }) as unknown as ((...a: unknown[]) => void) & { queue: unknown[][]; loaded: boolean; version: string };
    fbq.queue = queue;
    fbq.loaded = true;
    fbq.version = '2.0';
    window.fbq = fbq as never;
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(script);
    fbq('init', pixelId);
  }
}

export function trackEvent(event: string, params: Record<string, unknown> = {}): void {
  if (!consentGranted()) return;
  try {
    window.gtag?.('event', event, params);
    window.fbq?.('track', event, params);
  } catch { /* analytics never breaks shopping */ }
}

export function trackPageView(path: string): void {
  if (!consentGranted()) return;
  try {
    window.gtag?.('config', '', { page_path: path });
    window.fbq?.('track', 'PageView');
  } catch { /* noop */ }
}

/** Start heartbeat pings; returns cleanup. Page path re-read each beat. */
export function startPresencePing(userId?: string): () => void {
  const sessionId = visitorSessionId();
  let lastPage = '';
  const beat = (leaving = false) => {
    const page = sanitizePage(window.location.pathname);
    void apiRequest('/api/analytics/ping', {
      method: 'POST',
      body: { sessionId, page, leaving, ...(userId ? { userId } : {}) },
    }).catch(() => {});
    lastPage = page;
  };
  beat();
  const timer = window.setInterval(() => {
    if (sanitizePage(window.location.pathname) !== lastPage || !document.hidden) beat();
  }, 45_000);
  const onLeave = () => beat(true);
  const onPageShow = () => beat();
  window.addEventListener('pagehide', onLeave);
  document.addEventListener('visibilitychange', onPageShow);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('pagehide', onLeave);
    document.removeEventListener('visibilitychange', onPageShow);
  };
}

function setMeta(selector: string, attr: string, value: string): void {
  let el = document.querySelector(selector) as HTMLElement | null;
  if (!el) {
    el = document.createElement(selector.startsWith('meta') ? 'meta' : 'link');
    if (selector.includes('property="og:')) el.setAttribute('property', selector.match(/"([^"]+)"/)?.[1] || '');
    if (selector.includes('name="')) el.setAttribute('name', selector.match(/"([^"]+)"/)?.[1] || '');
    if (selector.includes('rel="canonical"')) el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute(attr, value);
}

interface SeoMeta { title?: string; description?: string }

export function applySeo(route: RouteState, store: StoreData, product?: Product | null): void {
  const seo = store.store.seoSettings as Record<string, { title?: Record<string, string>; description?: Record<string, string> }> | undefined;
  const lang: Lang = route.lang;
  const pick = (v: Record<string, string> | undefined): string => (v?.[lang] || v?.en || '').trim();
  let meta: SeoMeta = {};
  const defaults = {
    title: pick(seo?.defaultMetaDescription as never) ? undefined : undefined,
    description: pick(seo?.defaultMetaDescription as never) || undefined,
  };
  void defaults;

  const pageMeta = (key: string): SeoMeta => {
    const m = seo?.[key] as { title?: Record<string, string>; description?: Record<string, string> } | undefined;
    return { title: pick(m?.title), description: pick(m?.description) };
  };

  switch (route.view) {
    case 'home': meta = pageMeta('homePageMeta'); break;
    case 'catalog': meta = pageMeta('catalogPageMeta'); break;
    case 'coming-soon': meta = pageMeta('comingSoonPageMeta'); break;
    case 'under-construction': meta = pageMeta('underConstructionPageMeta'); break;
    case 'product': {
      const suffix = pick((seo?.productPageMeta as { titleSuffix?: Record<string, string> } | undefined)?.titleSuffix);
      const name = product?.name[lang] || product?.name.en || '';
      meta = {
        title: name ? `${name} — Nisa${suffix ? ` ${suffix}` : ''}` : undefined,
        description: product ? (product.description[lang] || product.description.en || '').replace(/<[^>]+>/g, ' ').slice(0, 180) : undefined,
      };
      break;
    }
    default: meta = {}; break;
  }

  const storeName = store.store.name[lang] || store.store.name.en || 'Nisa';
  const title = meta.title || `${storeName} | ${storeName}`;
  document.title = title;
  const description = meta.description || 'Discover fashion & lifestyle products. Shop new arrivals, abayas, capes, and more.';
  setMeta('meta[name="description"]', 'content', description);
  setMeta('meta[property="og:title"]', 'content', title);
  setMeta('meta[property="og:description"]', 'content', description);
  setMeta('meta[property="og:locale"]', 'content', lang === 'ar' ? 'ar_EG' : 'en_US');
  const canonical = `${window.location.origin}/${lang}${route.view === 'home' ? '' : window.location.pathname.slice(3)}`;
  setMeta('link[rel="canonical"]', 'href', canonical);
}
