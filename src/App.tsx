import { useCallback, useEffect, useState, type SubmitEvent } from 'react';
import { Search, X } from 'lucide-react';
import rawStore from './data/store.json';
import { CartItem, Lang, LegacyRouteState, Product, RouteState, StoreData } from './types';
import { buildPath, currentRoute, navigateTo, rememberLang, withLang } from './router';
import { UI_COPY } from './i18n';
import { Header } from './components/Header';
import { SidebarDrawer } from './components/SidebarDrawer';
import { CartDrawer } from './components/CartDrawer';
import { ProductModal } from './components/ProductModal';
import { HomeView } from './components/HomeView';
import { CatalogView } from './components/CatalogView';
import { InfoPageView } from './components/InfoPageView';
import { Footer } from './components/Footer';
import { ProductView } from './components/ProductView';
import { CheckoutView } from './components/CheckoutView';
import { CartPageView, ContactView, OrderConfirmationView, SimplePageView, TrackOrderView, WishlistPageView } from './components/ExtraViews';
import { AccountViews } from './components/AccountViews';
import { getProfile, type CustomerUser } from './api/account';
import { ChatWidget, CookieConsent, PromoModal, ScrollChrome, SeasonalLayer } from './components/ChromeWidgets';
import { applySeo, initAnalytics, setConsentState, startPresencePing, trackEvent, trackPageView } from './api/analytics';
import { AUTH_REQUIRED_PAGES, GUEST_ONLY_PAGES } from './router';

import { lazy, Suspense } from 'react';
const AdminApp = lazy(() => import('./admin/AdminApp').then((m) => ({ default: m.AdminApp })));
import { api } from './api/client';
import { normalizeProduct, normalizeStoreData } from './api/normalize';

const fallbackStoreRaw = rawStore as unknown as StoreData;
const fallbackStoreNormalized: StoreData = {
  ...fallbackStoreRaw,
  products: fallbackStoreRaw.products.map(normalizeProduct),
};
const fallbackStore = fallbackStoreNormalized;

function loadStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function App() {
  const [isAdminRoute, setIsAdminRoute] = useState(() =>
    window.location.pathname.startsWith('/admin')
  );
  const [storeData, setStoreData] = useState<StoreData>(fallbackStore);
  const [route, setRoute] = useState<RouteState>(() => currentRoute());
  const lang: Lang = route.lang;
  const [cart, setCart] = useState<CartItem[]>(() => loadStorage<CartItem[]>('nisa_cart', []));
  const [wishlist, setWishlist] = useState<string[]>(() =>
    loadStorage<string[]>('nisa_wishlist', [])
  );
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchDraft, setSearchDraft] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedProductColor, setSelectedProductColor] = useState<string>('');
  const [toastMsg, setToastMsg] = useState('');
  const [currentUser, setCurrentUser] = useState<CustomerUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const t = UI_COPY[lang];

  const refreshStoreFromBackend = useCallback(async () => {
    try {
      const [homeRes, catRes, prodRes] = await Promise.all([
        api.get<{ home: unknown }>('/api/store/home'),
        api.get<{ categories: unknown }>('/api/categories'),
        api.get<unknown>('/api/products?limit=100'),
      ]);
      const home = (homeRes.data as { home?: unknown } | undefined)?.home;
      if (!home) return;
      const categories = (catRes.data as { categories?: unknown } | undefined)?.categories;
      setStoreData(
        normalizeStoreData({
          home,
          categories: categories ?? fallbackStore.categories,
          products: prodRes.data ?? fallbackStore.products,
          fallback: fallbackStoreNormalized,
        })
      );
    } catch {
      // Fallback gracefully to bundled store.json if API offline
    }
  }, []);

  useEffect(() => {
    if (isAdminRoute) return;
    refreshStoreFromBackend();
    let active = true;
    getProfile().then((u) => { if (active) { setCurrentUser(u); setAuthChecked(true); } });
    return () => { active = false; };
  }, [isAdminRoute, refreshStoreFromBackend]);

  // Presence heartbeat (bundle analytics ping; consent/analytics init on consent).
  useEffect(() => {
    if (isAdminRoute) return;
    const stop = startPresencePing(currentUser?.id);
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, isAdminRoute]);

  // Disable browser scroll restoration so Back/Forward never lands on the footer during loading.
  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
  }, []);

  // Route-change SEO + pageview + scroll to top (covers both navigation and browser Back).
  const routeKey = `${route.view}|${'idOrSlug' in route ? route.idOrSlug : ''}|${'page' in route ? route.page : ''}|${'slug' in route ? route.slug : ''}|${route.view === 'catalog' ? JSON.stringify(route.query) : ''}`;
  useEffect(() => {
    if (isAdminRoute) return;
    window.scrollTo({ top: 0, left: 0 });
    const raf = window.requestAnimationFrame(() => window.scrollTo({ top: 0, left: 0 }));
    applySeo(route, storeData);
    trackPageView(window.location.pathname);
    return () => window.cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey, isAdminRoute]);

  // Product-view SEO with product data.
  useEffect(() => {
    if (route.view !== 'product') return;
    const found = storeData.products.find(
      (pr) => pr.id === route.idOrSlug || pr.slug[lang] === route.idOrSlug || pr.slug.en === route.idOrSlug
    );
    if (found) applySeo(route, storeData, found);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, storeData.products]);

  useEffect(() => {
    const sync = () => {
      setIsAdminRoute(window.location.pathname.startsWith('/admin'));
      const next = currentRoute();
      // Normalize bare "/" to "/{lang}" like the bundle's "" -> "en" redirect.
      const canonical = buildPath(next);
      if (canonical !== window.location.pathname) {
        window.history.replaceState({}, '', canonical + window.location.search);
      }
      rememberLang(next.lang);
      setRoute(next);
    };
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  useEffect(() => {
    document.documentElement.lang = isAdminRoute ? 'en' : lang;
    document.documentElement.dir = isAdminRoute ? 'ltr' : lang === 'ar' ? 'rtl' : 'ltr';
    if (!isAdminRoute) rememberLang(lang);
  }, [lang, isAdminRoute]);

  useEffect(() => {
    localStorage.setItem('nisa_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem('nisa_wishlist', JSON.stringify(wishlist));
  }, [wishlist]);

  useEffect(() => {
    if (!toastMsg) return;
    const id = window.setTimeout(() => setToastMsg(''), 2200);
    return () => window.clearTimeout(id);
  }, [toastMsg]);

  const openAdmin = () => {
    window.history.pushState({}, '', '/admin');
    setIsAdminRoute(true);
    window.scrollTo({ top: 0 });
  };

  const openStorefront = () => {
    window.history.pushState({}, '', `/${lang}`);
    setIsAdminRoute(false);
    window.scrollTo({ top: 0 });
  };

  if (isAdminRoute) {
    return (
      <Suspense fallback={null}>
        <AdminApp onGoStorefront={openStorefront} onDataMutated={() => {}} />
      </Suspense>
    );
  }

  const navigate = (next: RouteState) => {
    navigateTo(next);
    window.scrollTo({ top: 0, left: 0 });
  };

  // Adapter for existing components that speak the legacy internal routes.
  const legacyNavigate = (next: LegacyRouteState) => {
    switch (next.view) {
      case 'home':
        navigate({ view: 'home', lang });
        break;
      case 'catalog':
        navigate({
          view: 'catalog',
          lang,
          query: { category: next.category, search: next.search, allProducts: next.allProducts },
        });
        break;
      case 'wishlist':
        navigate({ view: 'account', lang, page: 'wishlist' });
        break;
      case 'page':
        navigate({ view: 'page', lang, slug: next.slug });
        break;
    }
  };

  const toggleLang = () => {
    const nextLang: Lang = lang === 'en' ? 'ar' : 'en';
    const swapped = withLang(window.location.pathname, nextLang);
    window.history.pushState({}, '', swapped + window.location.search);
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  // Auth guards (mirror bundle canActivate be/$e) + store-mode gates.
  useEffect(() => {
    if (isAdminRoute) return;
    if (route.view === 'account') {
      if (AUTH_REQUIRED_PAGES.includes(route.page) && authChecked && !currentUser) {
        navigateTo({ view: 'account', lang: route.lang, page: 'login' });
      } else if (GUEST_ONLY_PAGES.includes(route.page) && authChecked && currentUser) {
        navigateTo({ view: 'account', lang: route.lang, page: 'dashboard' });
      }
    }
  }, [route, currentUser, authChecked, isAdminRoute]);

  useEffect(() => {
    if (isAdminRoute || !storeData.store) return;
    if (storeData.store.comingSoonMode && route.view !== 'coming-soon') {
      navigateTo({ view: 'coming-soon', lang: route.lang });
    } else if (storeData.store.underConstructionMode && route.view !== 'under-construction') {
      navigateTo({ view: 'under-construction', lang: route.lang });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeData.store.comingSoonMode, storeData.store.underConstructionMode, route.view, isAdminRoute]);

  const openProduct = (product: Product, color?: string) => {
    trackEvent('ViewContent', { content_ids: [product.id], value: product.discountPrice ?? product.price, currency: 'EGP' });
    navigate({ view: 'product', lang, idOrSlug: product.slug[lang] || product.slug.en || product.id, ...(color ? { color } : {}) });
  };

  const addToCart = (product: Product, color: string, size: string, quantity = 1) => {
    const colorObj = product.colors.find((c) => c.color.trim().toLowerCase() === color.trim().toLowerCase());
    const colorOutOfStock = Boolean(colorObj && (colorObj.outOfStock || colorObj.available === false));
    const matchedVariant = product.variants.find(
      (v) =>
        v.color.trim().toLowerCase() === color.trim().toLowerCase() &&
        v.size.trim().toLowerCase() === size.trim().toLowerCase()
    );
    const outOfStock =
      colorOutOfStock ||
      product.stock <= 0 ||
      (matchedVariant ? matchedVariant.outOfStock || matchedVariant.stock <= 0 : false);
    if (outOfStock && !product.preOrderEnabled) {
      setToastMsg(t.outOfStock);
      return;
    }
    const isPreOrder = outOfStock && Boolean(product.preOrderEnabled);
    const maxStock = isPreOrder ? 20 : matchedVariant ? matchedVariant.stock : product.stock;
    const key = `${product.id}__${color}__${size}`;
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.key === key);
      if (idx >= 0) {
        return prev.map((item, i) =>
          i === idx ? { ...item, quantity: Math.min(maxStock, item.quantity + quantity), maxStock, ...(isPreOrder ? { isPreOrder: true } : {}) } : item
        );
      }
      return [...prev, { key, productId: product.id, color, size, quantity: Math.min(maxStock, quantity), variant: `${color} / ${size}`, price: product.discountPrice ?? product.price, originalPrice: product.price, maxStock, ...(isPreOrder ? { isPreOrder: true } : {}) }];
    });
    setToastMsg(isPreOrder ? t.preOrderBadge : t.addedToBag);
    trackEvent('AddToCart', { value: quantity * (product.discountPrice ?? product.price), currency: 'EGP' });
    setCartOpen(true);
  };

  const openQuickSelect = (product: Product, color: string) => {
    setSelectedProductColor(color);
    setSelectedProduct(product);
  };

  const updateQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.key === key ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const removeCartItem = (key: string) => {
    setCart((prev) => prev.filter((item) => item.key !== key));
  };

  const toggleWishlist = (productId: string) => {
    setWishlist((prev) => {
      const exists = prev.includes(productId);
      setToastMsg(exists ? t.removedFromWishlist : t.addedToWishlist);
      return exists ? prev.filter((id) => id !== productId) : [...prev, productId];
    });
  };

  const handleHeaderSearch = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSearchOpen(false);
    navigate({ view: 'catalog', lang, query: { search: searchDraft.trim() || undefined } });
  };

  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);
  const announcementText = storeData.store.announcementBar.enabled
    ? storeData.store.announcementBar.text[lang] || storeData.store.announcementBar.text.en
    : '';

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <Header
        lang={lang}
        announcementText={announcementText}
        announcementBackground={storeData.store.announcementBar.backgroundColor || undefined}
        logo={storeData.store.logo}
        cartCount={cartCount}
        wishlistCount={wishlist.length}
        onOpenSidebar={() => setSidebarOpen(true)}
        onOpenCart={() => setCartOpen(true)}
        onOpenSearch={() => setSearchOpen(true)}
        onToggleLang={toggleLang}
        onNavigate={legacyNavigate}
      />

      <main style={{ flex: 1 }}>
        {route.view === 'home' && (
          <HomeView
            isActive
            storeData={storeData}
            lang={lang}
            wishlistIds={wishlist}
            onNavigate={legacyNavigate}
            onSelectProduct={openProduct}
            onToggleWishlist={toggleWishlist}
            onQuickAdd={openQuickSelect}
          />
        )}

        {route.view === 'catalog' && (
          <CatalogView
            lang={lang}
            currencySymbol={storeData.store.currencySymbol}
            categories={storeData.categories}
            query={route.query}
            wishlistIds={wishlist}
            onToggleWishlist={toggleWishlist}
            onSelectProduct={openProduct}
            onQuickAdd={openQuickSelect}
          />
        )}

        {route.view === 'product' && (
          <ProductView
            idOrSlug={route.idOrSlug}
            color={route.color}
            lang={lang}
            currencySymbol={storeData.store.currencySymbol}
            lowStockThreshold={storeData.store.lowStockThreshold}
            stockInfoThreshold={storeData.store.stockInfoThreshold}
            wishlistIds={wishlist}
            onToggleWishlist={toggleWishlist}
            onAddToCart={(p, c, s2, q) => addToCart(p, c, s2, q)}
            onOpenQuickView={setSelectedProduct}
            onSelectProduct={openProduct}
            onQuickAdd={openQuickSelect}
          />
        )}

        {route.view === 'cart' && (
          <CartPageView
            lang={lang}
            currencySymbol={storeData.store.currencySymbol}
            items={cart}
            products={storeData.products}
            onUpdateQty={updateQty}
            onRemoveItem={removeCartItem}
            onClearCart={() => setCart([])}
          />
        )}

        {route.view === 'checkout' && (
          <CheckoutView
            lang={lang}
            currencySymbol={storeData.store.currencySymbol}
            items={cart}
            products={storeData.products}
            discountCodeSupported={storeData.store.discountCodeSupported !== false}
            userEmail={currentUser?.email}
            onUpdateQty={updateQty}
            onRemoveItem={removeCartItem}
            onClearCart={() => setCart([])}
            onOrderPlaced={() => { void refreshStoreFromBackend(); }}
          />
        )}

        {route.view === 'order-confirmation' && <OrderConfirmationView lang={lang} />}
        {route.view === 'track-order' && <TrackOrderView lang={lang} />}
        {route.view === 'contact' && <ContactView lang={lang} />}
        {route.view === 'coming-soon' && (
          <SimplePageView lang={lang} title={storeData.store.comingSoonMessage?.[lang] || storeData.store.comingSoonMessage?.en || (lang === 'ar' ? 'قريباً' : 'Coming soon')} />
        )}
        {route.view === 'under-construction' && (
          <SimplePageView lang={lang} title={storeData.store.underConstructionMessage?.[lang] || storeData.store.underConstructionMessage?.en || (lang === 'ar' ? 'تحت الإنشاء' : 'Under construction')} />
        )}
        {route.view === 'store-not-found' && (
          <SimplePageView lang={lang} title={lang === 'ar' ? 'المتجر غير متاح' : 'Store not found'} />
        )}
        {(route.view === 'not-found' || route.view === 'pricing' || route.view === 'feedback-invite') && (
          <SimplePageView lang={lang} title={lang === 'ar' ? 'الصفحة غير موجودة' : 'Page not found'} />
        )}

        {route.view === 'account' && route.page === 'wishlist' && (
          <WishlistPageView
            lang={lang}
            currencySymbol={storeData.store.currencySymbol}
            products={storeData.products}
            wishlistIds={wishlist}
            onToggleWishlist={toggleWishlist}
            onSelectProduct={openProduct}
            onQuickAdd={openQuickSelect}
          />
        )}

        {route.view === 'account' && route.page !== 'wishlist' && (
          <AccountViews
            lang={lang}
            page={route.page}
            id={route.id}
            currentUser={currentUser}
            onAuthChange={setCurrentUser}
          />
        )}

        {route.view === 'page' && (
          <InfoPageView slug={route.slug || 'about'} lang={lang} onNavigate={legacyNavigate} />
        )}
      </main>

      <Footer
        lang={lang}
        socialLinks={storeData.store.socialLinks}
        onNavigate={legacyNavigate}
        onOpenAdmin={openAdmin}
      />

      <SidebarDrawer
        open={sidebarOpen}
        lang={lang}
        categories={storeData.categories}
        socialLinks={storeData.store.socialLinks}
        onClose={() => setSidebarOpen(false)}
        onNavigate={legacyNavigate}
        onToggleLang={toggleLang}
      />

      <CartDrawer
        open={cartOpen}
        lang={lang}
        currencySymbol={storeData.store.currencySymbol}
        items={cart}
        products={storeData.products}
        onClose={() => setCartOpen(false)}
        onUpdateQty={updateQty}
        onRemoveItem={removeCartItem}
        onClearCart={() => setCart([])}
        onOrderCreated={refreshStoreFromBackend}
        onKeepShopping={() => navigate({ view: 'catalog', lang, query: {} })}
        onCheckout={() => { setCartOpen(false); navigate({ view: 'checkout', lang }); }}
      />

      <ProductModal
        product={selectedProduct}
        initialColor={selectedProductColor}
        lang={lang}
        currencySymbol={storeData.store.currencySymbol}
        isWishlisted={selectedProduct ? wishlist.includes(selectedProduct.id) : false}
        onClose={() => {
          setSelectedProduct(null);
          setSelectedProductColor('');
        }}
        onAddToCart={addToCart}
        onToggleWishlist={toggleWishlist}
      />

      {searchOpen && (
        <div className="modal-overlay" onClick={() => setSearchOpen(false)}>
          <form
            onSubmit={handleHeaderSearch}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(540px, 100%)',
              background: 'var(--color-bg)',
              border: '1px solid var(--color-border)',
              padding: 20,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <Search size={18} />
            <input
              type="search"
              autoFocus
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder={t.searchPlaceholder}
              style={{
                flex: 1,
                border: 'none',
                background: 'transparent',
                color: 'var(--color-text)',
                fontSize: '1rem',
                outline: 'none',
              }}
            />
            <button type="submit" className="btn btn-primary" style={{ padding: '10px 18px' }}>
              {lang === 'en' ? 'Go' : 'بحث'}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setSearchOpen(false)}
              aria-label="Close search"
            >
              <X size={18} />
            </button>
          </form>
        </div>
      )}

      <ChatWidget lang={lang} />
      <PromoModal lang={lang} />
      <CookieConsent
        lang={lang}
        onConsent={(v) => {
          setConsentState(v);
          if (v === 'all' || v === 'accepted') {
            initAnalytics(storeData.store.googleAnalyticsId, window.nisaMetaPixelId || undefined);
          }
        }}
      />
      <ScrollChrome />
      <SeasonalLayer enabled={storeData.store.seasonalFloatingIcons?.enabled} icons={storeData.store.seasonalFloatingIcons?.icons} />
      {toastMsg && (
        <div className="toast" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default App;
