import { k as ApiClient } from './chunk-3EFISM7W.js';
import {
  Cc as computed, F as catchError, P as shareReplay, T as tap, X as defineInjectable,
  aa as inject, m as of, sa as signal,
} from './chunk-YIOZMWO7.js';

const dismissedKey = 'nisa_promo_dismissed';
const sessionKey = 'nisa_promo_session_dismissed';
const oneDayMs = 86_400_000;

function persisted(storage, key, fallback) {
  try {
    return JSON.parse(window[storage].getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function remember(storage, key, value) {
  try {
    window[storage].setItem(key, JSON.stringify(value));
  } catch {
    // The popup is still usable when the browser blocks storage.
  }
}

class PromotionService {
  http = inject(ApiClient);
  activeSignal = signal(null);
  openSignal = signal(false);
  openDelayMsSignal = signal(1500);
  active = this.activeSignal.asReadonly();
  isOpen = computed(() => this.openSignal() && this.active() !== null);
  openDelayMs = this.openDelayMsSignal.asReadonly();
  deadline = Infinity;
  endTimer = null;
  request = null;

  load() {
    this.request ??= this.http.get('store/promotion').pipe(
      catchError(() => of({ data: { promotion: null } })),
      tap(response => {
        const data = response?.data;
        const promo = data?.promotion;
        const delay = Number(data?.openDelayMs ?? promo?.delayMs ?? 1500);
        const expiry = Date.parse(promo?.endsAt);
        this.openDelayMsSignal.set(Number.isFinite(delay) ? Math.max(0, Math.min(60_000, Math.floor(delay))) : 1500);
        this.deadline = Number.isFinite(data?.remainingMs) ? Date.now() + data.remainingMs : Number.isFinite(expiry) ? expiry : Infinity;
        this.activeSignal.set(promo && promo.isActive !== false ? promo : null);
      }),
      shareReplay({ bufferSize: 1, refCount: true }),
    );
    return this.request;
  }

  shouldShow() {
    const promo = this.active();
    if (!promo?._id || Date.now() >= this.deadline) return false;
    if (promo.frequency === 'every_visit') return true;
    if (promo.frequency === 'session') {
      const seen = persisted('sessionStorage', sessionKey, []);
      return !Array.isArray(seen) || !seen.includes(promo._id);
    }
    const seen = persisted('localStorage', dismissedKey, {});
    const lastShown = seen[promo._id];
    return !lastShown || (promo.frequency !== 'once' && Date.now() - lastShown >= oneDayMs);
  }

  open() {
    const promo = this.active();
    if (!promo || this.openSignal() || !this.shouldShow()) return;
    this.openSignal.set(true);
    if (promo.frequency === 'session') {
      const seen = persisted('sessionStorage', sessionKey, []);
      remember('sessionStorage', sessionKey, [...(Array.isArray(seen) ? seen : []), promo._id]);
    } else if (promo.frequency !== 'every_visit') {
      const seen = persisted('localStorage', dismissedKey, {});
      remember('localStorage', dismissedKey, { ...seen, [promo._id]: Date.now() });
    }
    this.armEndTimer();
  }

  dismiss() {
    if (this.endTimer !== null) clearTimeout(this.endTimer);
    this.endTimer = null;
    this.openSignal.set(false);
  }

  armEndTimer() {
    if (!Number.isFinite(this.deadline)) return;
    const remaining = this.deadline - Date.now();
    if (remaining <= 0) this.dismiss();
    else this.endTimer = setTimeout(() => this.armEndTimer(), Math.min(remaining, 2_147_483_647));
  }

  static ɵfac = type => new (type || PromotionService)();
  static ɵprov = defineInjectable({ token: PromotionService, factory: PromotionService.ɵfac, providedIn: 'root' });
}

export { PromotionService as a };
