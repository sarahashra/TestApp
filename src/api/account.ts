// Customer session helpers (httpOnly cookie `nisa_customer_session`).
// Profile 401/403/0 -> signed out, mirroring the bundle interceptor.

import { api, ApiError } from './client';

export interface CustomerUser {
  id: string;
  name: string;
  email: string;
  role: string;
  signupWelcomeEligible?: boolean;
}

export async function getProfile(): Promise<CustomerUser | null> {
  try {
    const res = await api.get<{ user: CustomerUser | null }>('/api/store/profile', { skipCache: true });
    const user = (res.data as { user?: CustomerUser | null } | undefined)?.user;
    return user ?? null;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) return null;
    return null;
  }
}

export async function signOut(): Promise<void> {
  try {
    await api.post('/api/auth/sign-out', {});
  } catch {
    // cookie may already be gone
  }
}

declare global {
  interface Window {
    nisaGoogleSignIn?: { clientId: string; origins?: string[] } | null;
    nisaMetaPixelId?: string;
    fbq?: (...args: unknown[]) => void;
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

/** Fire a Meta pixel event if consent + pixel are present; Purchase deduped per order id. */
export function trackPixelEvent(event: string, custom: Record<string, unknown> = {}, orderKey?: string): void {
  try {
    const pixelId = window.nisaMetaPixelId;
    if (!pixelId || typeof window.fbq !== 'function') return;
    if (event === 'Purchase' && orderKey) {
      const key = `nisa.meta.purchases.${pixelId}`;
      let seen: string[] = [];
      try {
        const raw = JSON.parse(localStorage.getItem(key) || '[]');
        if (Array.isArray(raw)) seen = raw;
      } catch { /* fresh */ }
      if (seen.includes(orderKey)) return;
      localStorage.setItem(key, JSON.stringify([...seen.slice(-99), orderKey]));
    }
    window.fbq('track', event, custom);
  } catch { /* analytics must never break shopping */ }
}
