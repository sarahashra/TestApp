import { AdminPageBoundary } from './AdminPageBoundary';
import { isDirectorySection } from './directory-sections';
import { lowStockThreshold as defaultLowStockThreshold } from './inventory-constants';
import type { Category, Product } from '../types';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type SubmitEvent } from 'react';
import { AdminShell, adminPaths, getAdminTab, getAdminModule, orderFilters, type AdminTab } from './AdminShell';
const PromoModalSettings = lazy(() => import('./PromoModalSettings').then(m => ({ default: m.PromoModalSettings })));
const ProductFeedback = lazy(() => import('./ProductFeedback').then(m => ({ default: m.ProductFeedback })));
const DiscountCodes = lazy(() => import('./DiscountCodes').then(m => ({ default: m.DiscountCodes })));
const AiChats = lazy(() => import('./AiChats').then(m => ({ default: m.AiChats })));
const StoresAdmin = lazy(() => import('./StoresAdmin').then(m => ({ default: m.StoresAdmin })));
const AdminDirectory = lazy(() => import('./AdminDirectory').then(m => ({ default: m.AdminDirectory })));
const OverviewDashboard = lazy(() => import('./OverviewDashboard').then(m => ({ default: m.OverviewDashboard })));
const ProductsAdmin = lazy(() => import('./ProductsAdmin').then(m => ({ default: m.ProductsAdmin })));
const ProductFormPage = lazy(() => import('./ProductFormPage').then(m => ({ default: m.ProductFormPage })));
const CategoriesAdmin = lazy(() => import('./CategoriesAdmin').then(m => ({ default: m.CategoriesAdmin })));
const Departments = lazy(() => import('./Departments').then(m => ({ default: m.Departments })));
const Roles = lazy(() => import('./Roles').then(m => ({ default: m.Roles })));
const CostCalculator = lazy(() => import('./AdminTools').then(m => ({ default: m.CostCalculator })));
const Loyalty = lazy(() => import('./Loyalty').then(m => ({ default: m.Loyalty })));
const Inventory = lazy(() => import('./Inventory').then(m => ({ default: m.Inventory })));
const OrdersAdmin = lazy(() => import('./OrdersAdmin').then(m => ({ default: m.OrdersAdmin })));
const ContactInbox = lazy(() => import('./ContactInbox').then(m => ({ default: m.ContactInbox })));
const AdminMonitoring = lazy(() => import('./AdminMonitoring').then(m => ({ default: m.AdminMonitoring })));
const StoreSettings = lazy(() => import('./StoreSettings').then(m => ({ default: m.StoreSettings })));
const DeliverySettings = lazy(() => import('./DeliverySettings').then(m => ({ default: m.DeliverySettings })));
const RestockRequests = lazy(() => import('./RestockRequests').then(m => ({ default: m.RestockRequests })));
const Reports = lazy(() => import('./Reports').then(m => ({ default: m.Reports })));
const TrafficAnalytics = lazy(() => import('./TrafficAnalytics').then(m => ({ default: m.TrafficAnalytics })));
import '../styles/admin.css';


interface AdminUser {
  id: number;
  email: string;
  name: string;
  role: string;
}

interface OverviewStats {
  revenue: number;
  ordersCount: number;
  pendingOrders: number;
  pendingRestockCount?: number;
  unreadContactCount?: number;
  overduePendingOrders?: number;
  lowStockThreshold?: number;
  productsCount: number;
  activeProducts: number;
  lowStockCount: number;
  categoriesCount: number;
  subscribersCount: number;
}

export interface OrderRecord {
  id: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  city: string;
  address: string;
  items: Array<{
    productId: string;
    name: string;
    color: string;
    size: string;
    quantity: number;
    unitPrice: number | null;
    lineTotal?: number;
    hiddenQuantity?: number;
  }>;
  subtotal: number;
  shipping_fee: number;
  total: number;
  status: string;
  created_at: string;
  payment_method?: string;
  payment_status?: string;
  channel?: string;
  updated_at?: string;
  discount_code?: string;
  discount_amount?: number;
  manual_discount?: number;
  manual_discount_note?: string;
  reference_imported?: boolean;
  reference_detail_imported?: boolean;
  processed_at?: string;
}

interface SubscriberRecord {
  id: number;
  email: string;
  created_at: string;
}

interface AdminAppProps {
  onGoStorefront: () => void;
  onDataMutated: () => void;
}

const TOKEN_KEY = 'nisa_admin_token';

function emptyProductDraft(): Partial<Product> {
  return {
    name: { en: '', ar: '' },
    slug: { en: '', ar: '' },
    description: { en: '', ar: '' },
    details: { en: '', ar: '' },
    washingTips: { en: '', ar: '' },
    categoryId: '',
    categoryIds: [],
    status: 'ACTIVE',
    isNewArrival: false,
    images: [],
    sizes: [],
    colors: [],
    variants: [],
  };
}

export function AdminApp({ onGoStorefront, onDataMutated }: AdminAppProps) {
  const [token, setToken] = useState<string>(() => localStorage.getItem(TOKEN_KEY) || '');
  const [user, setUser] = useState<AdminUser | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [loadingAuth, setLoadingAuth] = useState(Boolean(localStorage.getItem(TOKEN_KEY)));

  const [tab, setTab] = useState<AdminTab>(getAdminTab);
  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [subscribers, setSubscribers] = useState<SubscriberRecord[]>([]);
  const [submittingLogin, setSubmittingLogin] = useState(false);

  useEffect(() => {
    const updateTab = () => setTab(getAdminTab());
    window.addEventListener('popstate', updateTab);
    return () => window.removeEventListener('popstate', updateTab);
  }, []);

  function navigate(target: AdminTab) {
    const path = adminPaths[target];
    if (window.location.pathname !== path) window.history.pushState({}, '', path);
    setEditingProduct(null);
    setProductError('');
    setTab(target);
    window.scrollTo(0, 0);
  }
  const [editingProduct, setEditingProduct] = useState<Partial<Product> | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [productError, setProductError] = useState('');
  const [productSaveResult, setProductSaveResult] = useState<{
    kind: 'created' | 'updated';
    name: string;
  } | null>(null);
  const productSaveDialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = productSaveDialogRef.current;
    if (productSaveResult && dialog && !dialog.open) dialog.showModal();
  }, [productSaveResult]);

  useEffect(() => {
    if (window.location.pathname.replace(/\/$/, '') === '/admin/products/new' && !editingProduct) {
      setEditingProduct(emptyProductDraft());
      return;
    }
    const match = window.location.pathname.match(/^\/admin\/products\/([\w-]+)\/edit$/);
    const product = match && products.find(row => row.id === match[1]);
    if (product) {
      setEditingProduct(current => current?.id === product.id ? current : product);
    }
  }, [products]);
  const [statusBanner, setStatusBanner] = useState('');

  const apiFetch = useCallback(
    async (url: string, opts: RequestInit = {}) => {
      const res = await fetch(url, {
        ...opts,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(opts.headers || {}),
        },
      });
      if (res.status >= 500 && token) {
        void fetch('/api/logs/frontend-errors', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ errorKind: 'http', statusCode: res.status, method: opts.method || 'GET', apiEndpoint: url }),
        }).catch(() => {});
      }
      if (res.status === 401) {
        localStorage.removeItem(TOKEN_KEY);
        setToken('');
        setUser(null);
        return { success: false, message: 'Unauthorized' };
      }
      try {
        return await res.json();
      } catch {
        return { success: false, message: `HTTP ${res.status}` };
      }
    },
    [token]
  );

  const loadAllAdminData = useCallback(async () => {
    if (!token) return;
    const [ov, pr, ca, or, sb] = await Promise.all([
      apiFetch('/api/admin/overview'),
      apiFetch('/api/admin/products'),
      apiFetch('/api/admin/categories'),
      apiFetch('/api/admin/orders'),
      apiFetch('/api/admin/subscribers'),
    ]);
    if (ov.success) {
      setStats(ov.data.stats);
    }
    if (pr.success) setProducts(pr.data.products);
    if (ca.success) setCategories(ca.data.categories);
    if (or.success) setOrders(or.data.orders);
    if (sb.success) setSubscribers(sb.data.subscribers);
  }, [apiFetch, token]);

  useEffect(() => {
    if (!token) {
      setLoadingAuth(false);
      return;
    }
    if (user) {
      setLoadingAuth(false);
      loadAllAdminData();
      const timer = window.setInterval(() => {
        if (!document.hidden) void loadAllAdminData();
      }, 12_000);
      const onFocus = () => void loadAllAdminData();
      window.addEventListener('focus', onFocus);
      return () => {
        window.clearInterval(timer);
        window.removeEventListener('focus', onFocus);
      };
    }
    apiFetch('/api/admin/me').then((d) => {
      setLoadingAuth(false);
      if (d.success) {
        setUser(d.data.user);
      }
    });
  }, [token, user, apiFetch, loadAllAdminData]);

  useEffect(() => {
    if (!statusBanner) return;
    const t = window.setTimeout(() => setStatusBanner(''), 2600);
    return () => window.clearTimeout(t);
  }, [statusBanner]);

  const handleLogin = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setAuthError('');
    setSubmittingLogin(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!data.success) {
        setAuthError(data.message || 'Login failed');
        return;
      }
      localStorage.setItem(TOKEN_KEY, data.data.token);
      setToken(data.data.token);
      setUser(data.data.user);
      setPassword('');
      if (window.location.pathname === '/admin/login') window.history.replaceState({}, '', '/admin');
    } catch {
      setAuthError('Unable to sign in. Please try again.');
    } finally {
      setSubmittingLogin(false);
    }
  };

  const handleLogout = async () => {
    await apiFetch('/api/admin/logout', { method: 'POST' });
    localStorage.removeItem(TOKEN_KEY);
    setToken('');
    setUser(null);
  };

  const saveProduct = async (payload: Record<string, unknown>) => {
    if (!editingProduct) return;
    const isEdit = Boolean(editingProduct.id);
    const original = products.find(product => product.id === editingProduct.id);
    const variants = payload.variants as Product['variants'] | undefined;
    const variantStock = variants?.flatMap((variant, index) => {
      const previous = original?.variants[index];
      return previous && previous.stock !== variant.stock ? [{
        color: variant.color, size: variant.size, previous: previous.stock, stock: variant.stock,
      }] : [];
    });
    setSavingProduct(true);
    setProductError('');
    try {
      const res = await apiFetch(
        isEdit ? `/api/admin/products/${editingProduct.id}` : '/api/admin/products',
        { method: isEdit ? 'PUT' : 'POST', body: JSON.stringify({ ...payload, variantStock: variantStock?.length ? variantStock : undefined }) }
      );
      if (res.success) {
        const savedName = payload.name && typeof payload.name === 'object'
          ? payload.name as { en?: unknown; ar?: unknown }
          : {};
        const displayName = [savedName.en, savedName.ar]
          .find(name => typeof name === 'string' && name.trim());
        setEditingProduct(null);
        if (window.location.pathname !== '/admin/products') window.history.replaceState(null, '', '/admin/products');
        setProductSaveResult({
          kind: isEdit ? 'updated' : 'created',
          name: typeof displayName === 'string' ? displayName : 'Product',
        });
        await loadAllAdminData();
        onDataMutated();
      } else {
        setProductError(res.message || 'Could not save the product.');
      }
    } catch (error) {
      setProductError(error instanceof Error ? error.message : 'Could not save the product.');
    } finally {
      setSavingProduct(false);
    }
  };

  if (loadingAuth) {
    return (
      <div className="admin-login-wrap">
        <div className="admin-login-card">Loading Nisa Admin...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="admin-login-wrap">
        <div className="admin-login-card">
          <h1>Admin Login</h1>
          <p>Welcome back to Nisa Admin.</p>
          <form onSubmit={handleLogin}>
            <input type="email" className="admin-input" aria-label="Email" placeholder="Email"
              autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required />
            <input type="password" className="admin-input" aria-label="Password" placeholder="Password"
              autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
            {authError && <div className="admin-login-error" role="alert">{authError}</div>}
            <button type="submit" className="admin-btn" disabled={submittingLogin}>{submittingLogin ? 'Signing in…' : 'Sign in'}</button>
          </form>
          <a href="https://admin.nisamodestwear.com/admin/pricing">Business inquiry — View plans &amp; pricing</a>
        </div>
      </div>
    );
  }

  const lowStockThreshold = stats?.lowStockThreshold ?? defaultLowStockThreshold;
  const lowStock = products.filter(product => product.stock > 0 && (product.variants.length ?
    product.variants.some(variant => variant.stock > 0 && variant.stock <= lowStockThreshold) : product.stock <= lowStockThreshold)).length;
  const outOfStock = products.filter(product => product.stock <= 0).length;
  const metrics = [
    { tab: 'pending-orders' as const, value: stats?.pendingOrders ?? 0, tone: 'amber' },
    { tab: 'low-stock' as const, value: lowStock, tone: 'amber' },
    { tab: 'out-of-stock' as const, value: outOfStock, tone: 'red' },
    { tab: 'products' as const, value: stats?.activeProducts ?? 0, tone: 'green', label: 'Active products' },
  ];
  const orderFilter = orderFilters[tab as keyof typeof orderFilters];
  const adminModule = getAdminModule(tab);
  const pageTitles: Partial<Record<AdminTab, string>> = {
    orders: 'Orders', 'pending-orders': 'Pending orders',
    'confirmed-orders': 'Confirmed orders', 'shipped-orders': 'Shipped orders',
    'delivered-orders': 'Delivered orders', 'cancelled-orders': 'Cancelled orders', 'refunded-orders': 'Refunded orders',
    reports: 'Reports & Analytics',
    cities: 'Cities',
    'restock-requests': 'Restock reservation queue',
    analytics: 'Traffic analytics',
  };
  const orderStatusCounts = new Map<string, number>();
  for (const order of orders) {
    orderStatusCounts.set(order.status, (orderStatusCounts.get(order.status) ?? 0) + 1);
  }
  const sidebarCounts: Partial<Record<AdminTab, number>> = {
    products: products.length, subscribers: subscribers.length, orders: orders.length,
    refunds: orderStatusCounts.get('refunded') ?? 0,
    'restock-requests': stats?.pendingRestockCount,
    contact: stats?.unreadContactCount,
  };
  for (const [route, status] of Object.entries(orderFilters)) {
    sidebarCounts[route as AdminTab] = orderStatusCounts.get(status) ?? 0;
  }

  return (
    <AdminShell tab={tab} user={user} metrics={metrics} counts={sidebarCounts} overduePendingOrders={stats?.overduePendingOrders}
      onNavigate={navigate} onLogout={handleLogout} onGoStorefront={onGoStorefront}>
      {statusBanner && <div className="admin-status" role="status"><span className="admin-pill delivered">{statusBanner}</span></div>}
      <dialog
        ref={productSaveDialogRef}
        className="product-save-dialog"
        dir={localStorage.getItem('nisa_admin_language') === 'ar' ? 'rtl' : 'ltr'}
        lang={localStorage.getItem('nisa_admin_language') === 'ar' ? 'ar' : 'en'}
        aria-labelledby="product-save-title"
        aria-describedby="product-save-message"
        onClose={() => setProductSaveResult(null)}
      >
        {productSaveResult && (() => {
          const isArabic = localStorage.getItem('nisa_admin_language') === 'ar';
          const isCreated = productSaveResult.kind === 'created';
          return (
            <div className="product-save-dialog-content">
              <span className="product-save-check" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none">
                  <path d="m6 12.5 4 4 8-9" />
                </svg>
              </span>
              <h2 id="product-save-title">
                {isArabic
                  ? (isCreated ? 'تمت إضافة المنتج' : 'تم حفظ التعديلات')
                  : (isCreated ? 'Product added' : 'Changes saved')}
              </h2>
              <p id="product-save-message">
                {isArabic
                  ? (isCreated
                    ? 'تمت إضافة المنتج إلى قائمة المنتجات بنجاح.'
                    : 'تم حفظ التعديلات على المنتج بنجاح.')
                  : (isCreated
                    ? 'This product has been added to your catalogue.'
                    : 'Your latest product changes have been saved.')}
              </p>
              <strong className="product-save-name">{productSaveResult.name}</strong>
              <button
                type="button"
                className="product-save-done"
                onClick={() => productSaveDialogRef.current?.close()}
              >
                {isArabic ? 'تم' : 'Done'}
              </button>
            </div>
          );
        })()}
      </dialog>
      {pageTitles[tab] && <h1 className="admin-page-title">{pageTitles[tab]}</h1>}
      <AdminPageBoundary key={tab}>
      <Suspense fallback={<div role="status" aria-live="polite">Loading page…</div>}>
      {isDirectorySection(tab) && <AdminDirectory key={tab} section={tab} apiFetch={apiFetch} />}
      {tab === 'departments' && <Departments apiFetch={apiFetch} />}
      {tab === 'roles' && <Roles apiFetch={apiFetch} />}
      {adminModule && !isDirectorySection(tab) && tab !== 'departments' && tab !== 'roles' && <>
        {tab !== 'tenants' && tab !== 'promotions' && tab !== 'ai-chats' && tab !== 'discount-codes' && <h1 className="admin-page-title">{tab === 'user-issues' ? 'User issues (frontend)' :
          tab === 'cost-calculator' ? 'Cost calculator collections' : tab === 'loyalty' ? 'Loyalty and feedback' : adminModule.title}</h1>}
        {tab === 'ai-chats' ? <AiChats apiFetch={apiFetch} /> :
         tab === 'discount-codes' ? <DiscountCodes apiFetch={apiFetch} /> :
         tab === 'tenants' ? <StoresAdmin apiFetch={apiFetch} /> :
         tab === 'cost-calculator' ? <CostCalculator apiFetch={apiFetch} /> :
         tab === 'loyalty' ? <Loyalty apiFetch={apiFetch} /> :
         tab === 'promotions' ? <PromoModalSettings apiFetch={apiFetch} /> :
          tab === 'contact' ? <ContactInbox apiFetch={apiFetch} onUpdated={loadAllAdminData} /> :
          tab === 'user-issues' || tab === 'admin-activities' ? <AdminMonitoring key={tab} type={tab} apiFetch={apiFetch} /> :
          null}
      </>}
      {(tab === 'cities' || tab === 'shipping-methods') && <DeliverySettings key={tab} type={tab} apiFetch={apiFetch} />}
      {tab === 'restock-requests' && <RestockRequests apiFetch={apiFetch} onUpdated={loadAllAdminData} />}
      {tab === 'analytics' && <TrafficAnalytics apiFetch={apiFetch} />}
      {tab === 'reports' && <Reports orders={orders} products={products} apiFetch={apiFetch} />}
      {tab === 'overview' && (
        <OverviewDashboard
          stats={stats}
          orders={orders}
          products={products}
          lowStockThreshold={lowStockThreshold}
          apiFetch={apiFetch}
          onNavigate={navigate}
          onOrderUpdated={async () => {
            await loadAllAdminData();
            onDataMutated();
          }}
        />
      )}

        {(tab === 'inventory' || tab === 'low-stock' || tab === 'out-of-stock') &&
          <Inventory key={tab} view={tab} products={products} threshold={lowStockThreshold} onOpen={product => {
            setTab('products');
            setProductError('');
            setEditingProduct(product);
            window.history.pushState(null, '', `/admin/products/${product.id}/edit`);
          }} />}
        {tab === 'products' && editingProduct && (
          <ProductFormPage
            product={editingProduct}
            categories={categories}
            saving={savingProduct}
            error={productError}
            apiFetch={apiFetch}
            onCancel={() => {
              setEditingProduct(null);
              setProductError('');
              window.history.pushState(null, '', '/admin/products');
            }}
            onSave={saveProduct}
          />
        )}
        {tab === 'products' && !editingProduct && (
          <ProductsAdmin
            products={products}
            categories={categories}
            lowStockThreshold={lowStockThreshold}
            apiFetch={apiFetch}
            onNewProduct={() => {
              setProductError('');
              setEditingProduct(emptyProductDraft());
              window.history.pushState(null, '', '/admin/products/new');
              window.scrollTo(0, 0);
            }}
            onEditProduct={(product) => {
              setProductError('');
              setEditingProduct(product);
              window.history.pushState(null, '', `/admin/products/${product.id}/edit`);
              window.scrollTo(0, 0);
            }}
            onMutated={async (banner) => {
              setStatusBanner(banner);
              await loadAllAdminData();
              onDataMutated();
            }}
          />
        )}

        {tab === 'categories' && (
          <CategoriesAdmin
            categories={categories}
            products={products}
            apiFetch={apiFetch}
            onMutated={async (banner) => {
              setStatusBanner(banner);
              await loadAllAdminData();
              onDataMutated();
            }}
          />
        )}

        {(tab === 'orders' || orderFilter) && <OrdersAdmin key={tab} orders={orders} preset={orderFilter}
          apiFetch={apiFetch} onUpdated={loadAllAdminData} />}

        {tab === 'settings' && <StoreSettings apiFetch={apiFetch} products={products} onChanged={() => { void loadAllAdminData(); onDataMutated(); }} />}

        {tab === 'feedback' && <ProductFeedback apiFetch={apiFetch} onChanged={onDataMutated} />}
      </Suspense>
      </AdminPageBoundary>

    </AdminShell>
  );
}
