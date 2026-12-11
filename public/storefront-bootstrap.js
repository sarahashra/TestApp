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

    scanTitles();
    scanBadges();
    syncGoogleSignUpLabel();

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
