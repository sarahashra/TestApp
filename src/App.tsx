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
import { WishlistView } from './components/WishlistView';
import { InfoPageView } from './components/InfoPageView';
import { Footer } from './components/Footer';

import { AdminApp } from './admin/AdminApp';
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
  const [toastMsg, setToastMsg] = useState('');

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
  }, [isAdminRoute, refreshStoreFromBackend]);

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
    return <AdminApp onGoStorefront={openStorefront} onDataMutated={() => {}} />;
  }

  const navigate = (next: RouteState) => {
    navigateTo(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
          query: { category: next.category, search: next.search },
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

  const addToCart = (product: Product, color: string, size: string) => {
    const key = `${product.id}__${color}__${size}`;
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.key === key);
      if (idx >= 0) {
        return prev.map((item, i) =>
          i === idx ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { key, productId: product.id, color, size, quantity: 1 }];
    });
    setToastMsg(t.addedToBag);
    setCartOpen(true);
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
        <div hidden={route.view !== 'home'}>
          <HomeView
            isActive={route.view === 'home'}
            storeData={storeData}
            lang={lang}
            wishlistIds={wishlist}
            onNavigate={legacyNavigate}
            onSelectProduct={setSelectedProduct}
            onToggleWishlist={toggleWishlist}
            onQuickAdd={addToCart}
          />
        </div>

        {route.view === 'catalog' && (
          <CatalogView
            key={`${route.query.category || 'all'}-${route.query.search || ''}-${route.query.color || ''}-${route.query.sort || ''}`}
            products={storeData.products}
            categories={storeData.categories}
            lang={lang}
            currencySymbol={storeData.store.currencySymbol}
            initialCategory={route.query.category}
            initialSearch={route.query.search}
            wishlistIds={wishlist}
            onCategoryChange={(category) => navigate({ view: 'catalog', lang, query: { category } })}
            onSelectProduct={setSelectedProduct}
            onToggleWishlist={toggleWishlist}
            onQuickAdd={addToCart}
          />
        )}

        {route.view === 'account' && route.page === 'wishlist' && (
          <WishlistView
            products={storeData.products}
            wishlistIds={wishlist}
            lang={lang}
            currencySymbol={storeData.store.currencySymbol}
            onNavigate={legacyNavigate}
            onSelectProduct={setSelectedProduct}
            onToggleWishlist={toggleWishlist}
            onQuickAdd={addToCart}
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
      />

      <ProductModal
        product={selectedProduct}
        lang={lang}
        currencySymbol={storeData.store.currencySymbol}
        isWishlisted={selectedProduct ? wishlist.includes(selectedProduct.id) : false}
        onClose={() => setSelectedProduct(null)}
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

      {toastMsg && (
        <div className="toast" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default App;
