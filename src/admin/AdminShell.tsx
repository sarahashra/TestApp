import { useState, type ReactNode } from 'react';
import {
  BarChart3, Bell, Box, Calculator, ChevronDown, DollarSign, Folder, House, LayoutGrid, LogOut, Mail, MapPin, Menu,
  MessageSquare, Settings, ShoppingBag, Star, Tag, Truck, User, Users, Volume2,
} from 'lucide-react';

export const orderFilters = {
  'pending-orders': 'pending', 'confirmed-orders': 'confirmed', 'shipped-orders': 'shipped',
  'delivered-orders': 'delivered', 'cancelled-orders': 'cancelled', 'refunded-orders': 'refunded',
} as const;
type OrderFilterTab = keyof typeof orderFilters;

const originalModules = {
  'user-issues': { path: '/admin/monitoring/user-issues', title: 'User issues', titleAr: 'مشاكل المستخدمين' },
  'admin-activities': { path: '/admin/monitoring/admin-activities', title: 'Admin activities', titleAr: 'نشاط الإدارة' },
  'cost-calculator': { path: '/admin/cost-calculator', title: 'Cost Calculator', titleAr: 'حاسبة التكاليف' },
  'tenants': { path: '/admin/tenants', title: 'Stores', titleAr: 'المتاجر' },
  'refunds': { path: '/admin/refunds', title: 'Refunds', titleAr: 'المرتجعات' },
  'customers': { path: '/admin/customers', title: 'Customers', titleAr: 'العملاء' },
  'users': { path: '/admin/users', title: 'Users', titleAr: 'المستخدمون' },
  'departments': { path: '/admin/departments', title: 'Departments', titleAr: 'الأقسام الإدارية' },
  'roles': { path: '/admin/roles', title: 'Roles & permissions', titleAr: 'الأدوار والصلاحيات' },
  'contact': { path: '/admin/contact', title: 'Contact', titleAr: 'رسائل التواصل' },
  'loyalty': { path: '/admin/loyalty', title: 'Loyalty', titleAr: 'الولاء' },
  'ai-chats': { path: '/admin/ai-chats', title: 'AI Chats', titleAr: 'محادثات الذكاء الاصطناعي' },
  'discount-codes': { path: '/admin/discount-codes', title: 'Discount codes', titleAr: 'أكواد الخصم' },
  'promotions': { path: '/admin/promotions', title: 'Promo modal', titleAr: 'نافذة العروض' },
} as const;
type OriginalModule = keyof typeof originalModules;

export type AdminTab = OriginalModule | OrderFilterTab | 'overview' | 'reports' | 'analytics' | 'products' | 'categories' | 'inventory' | 'low-stock' | 'out-of-stock' |
  'orders' | 'pending-orders' | 'settings' | 'subscribers' | 'feedback' | 'cities' | 'shipping-methods' | 'restock-requests';

export const adminPaths: Record<AdminTab, string> = {
  ...Object.fromEntries(Object.entries(originalModules).map(([tab, module]) => [tab, module.path])) as Record<OriginalModule, string>,
  overview: '/admin', reports: '/admin/reports', products: '/admin/products', categories: '/admin/categories',
  analytics: '/admin/analytics',
  inventory: '/admin/inventory', 'low-stock': '/admin/inventory/low-stock', 'out-of-stock': '/admin/inventory/out-of-stock',
  orders: '/admin/orders', 'pending-orders': '/admin/orders/pending', settings: '/admin/settings',
  'confirmed-orders': '/admin/orders/confirmed', 'shipped-orders': '/admin/orders/shipped',
  'delivered-orders': '/admin/orders/delivered', 'cancelled-orders': '/admin/orders/cancelled',
  'refunded-orders': '/admin/orders/refunded',
  subscribers: '/admin/subscribers', feedback: '/admin/feedback',
  cities: '/admin/cities', 'shipping-methods': '/admin/shipping-methods',
  'restock-requests': '/admin/restock-subscriptions',
};

const labels: Record<AdminTab, [string, string]> = {
  ...Object.fromEntries(Object.entries(originalModules).map(([tab, module]) => [tab, [module.title, module.titleAr]])) as Record<OriginalModule, [string, string]>,
  overview: ['Overview', 'نظرة عامة'], reports: ['Reports', 'التقارير'], products: ['Products', 'المنتجات'],
  analytics: ['Traffic analytics', 'تحليلات الزيارات'],
  categories: ['Categories', 'الأقسام'], inventory: ['All inventory', 'كل المخزون'], 'low-stock': ['Low stock', 'مخزون منخفض'],
  'out-of-stock': ['Out of stock', 'نفد المخزون'], orders: ['Orders', 'الطلبات'],
  'pending-orders': ['Pending orders', 'الطلبات المعلقة'], settings: ['Settings', 'الإعدادات'],
  'confirmed-orders': ['Confirmed', 'مؤكدة'], 'shipped-orders': ['Shipped', 'مشحونة'],
  'delivered-orders': ['Delivered', 'تم التوصيل'], 'cancelled-orders': ['Cancelled', 'ملغاة'],
  'refunded-orders': ['Refunded', 'مستردة'],
  subscribers: ['Subscribers', 'المشتركون'], feedback: ['Feedback', 'التقييمات'],
  cities: ['Cities', 'المدن'], 'shipping-methods': ['Shipping methods', 'طرق الشحن'],
  'restock-requests': ['Restock requests', 'طلبات إعادة التوفر'],
};

export function getAdminModule(tab: AdminTab) {
  if (!Object.hasOwn(originalModules, tab)) return null;
  return originalModules[tab as OriginalModule];
}

export function getAdminTab(): AdminTab {
  const pathname = window.location.pathname.replace(/\/$/, '');
  if (/^\/admin\/settings\/(home|content-pages|ai)$/.test(pathname)) return 'settings';
  if (/^\/admin\/tenants\/(?:new|[a-z0-9-]+\/edit)$/.test(pathname)) return 'tenants';
  if (/^\/admin\/departments\/(?:new|[\w-]+\/edit)$/.test(pathname)) return 'departments';
  if (/^\/admin\/roles\/(?:new|[\w-]+\/edit)$/.test(pathname)) return 'roles';
  if (/^\/admin\/products\/[^/]+\/edit$/.test(pathname)) return 'products';
  if (/^\/admin\/orders\/[\w-]{16,}$/.test(pathname)) return 'orders';
  return (Object.keys(adminPaths) as AdminTab[]).find(tab => adminPaths[tab] === pathname) ?? 'overview';
}

type Metric = { tab: AdminTab; value: number; tone: string; label?: string };
type NavEntry = { icon: typeof Menu; tab: AdminTab } |
  { icon: typeof Menu; labels: [string, string]; children: AdminTab[] };
const orderTabs = ['orders', ...Object.keys(orderFilters)] as AdminTab[];
const badgeTones: Partial<Record<AdminTab, string>> = {
  products: 'green', 'pending-orders': 'amber', 'delivered-orders': 'green',
  'cancelled-orders': 'red', 'refunded-orders': 'neutral', 'shipped-orders': 'muted',
};
const sections: { label: string; ar: string; items: NavEntry[] }[] = [
  { label: 'Overview', ar: 'نظرة عامة', items: [
    { icon: LayoutGrid, tab: 'overview' }, { icon: BarChart3, tab: 'reports' },
    { icon: BarChart3, tab: 'analytics' },
    { icon: BarChart3, tab: 'user-issues' },
    { icon: BarChart3, tab: 'admin-activities' },
    { icon: Calculator, tab: 'cost-calculator' },
  ] },
  { label: 'Stores', ar: 'المتاجر', items: [{ icon: House, tab: 'tenants' }] },
  { label: 'Store', ar: 'المتجر', items: [
    { icon: Tag, tab: 'products' }, { icon: Folder, tab: 'categories' },
    { icon: Box, labels: ['Inventory', 'المخزون'], children: ['inventory', 'low-stock', 'out-of-stock'] },
    { icon: Bell, tab: 'restock-requests' },
    { icon: ShoppingBag, labels: ['Orders', 'الطلبات'], children: orderTabs },
    { icon: DollarSign, tab: 'refunds' },
  ] },
  { label: 'People', ar: 'الأشخاص', items: [
    { icon: Users, tab: 'customers' },
    { icon: User, tab: 'users' },
    { icon: House, tab: 'departments' },
    { icon: User, tab: 'roles' },
    { icon: Mail, tab: 'subscribers' },
  ] },
  { label: 'Content', ar: 'المحتوى', items: [
    { icon: MessageSquare, tab: 'contact' },
    { icon: Star, tab: 'loyalty' },
    { icon: Star, tab: 'feedback' },
    { icon: MessageSquare, tab: 'ai-chats' },
    { icon: MapPin, tab: 'cities' }, { icon: Truck, tab: 'shipping-methods' },
    { icon: Tag, tab: 'discount-codes' },
    { icon: Volume2, tab: 'promotions' },
    { icon: Settings, tab: 'settings' },
  ] },
];

interface OrderNotification {
  id: string;
  orderNumber: string;
  customerName: string;
  total: number;
  currency?: string;
  createdAt: string;
}

interface Props {
  tab: AdminTab;
  user: { name: string; email: string };
  metrics: Metric[];
  counts: Partial<Record<AdminTab, number>>;
  overduePendingOrders?: number;
  unreadOrderNotifications?: OrderNotification[];
  onMarkOrderNotificationsRead?: () => void;
  onNavigate: (tab: AdminTab) => void;
  onLogout: () => void;
  onGoStorefront: () => void;
  children: ReactNode;
}

export function AdminShell({
  tab,
  user,
  metrics,
  counts,
  overduePendingOrders = 0,
  unreadOrderNotifications = [],
  onMarkOrderNotificationsRead,
  onNavigate,
  onLogout,
  onGoStorefront,
  children,
}: Props) {
  const [sidebarOpen, setSidebarOpen] = useState(() => !window.matchMedia('(max-width: 760px)').matches);
  const [language, setLanguage] = useState(() => localStorage.getItem('nisa_admin_language') === 'ar' ? 1 : 0);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [notifications, setNotifications] = useState(false);
  const [openedOrderAlerts, setOpenedOrderAlerts] = useState<OrderNotification[]>([]);
  const label = (target: AdminTab) => labels[target][language];

  function toggleNotifications() {
    const next = !notifications;
    if (next && unreadOrderNotifications.length > 0) {
      setOpenedOrderAlerts(unreadOrderNotifications);
      onMarkOrderNotificationsRead?.();
    } else if (!next) {
      setOpenedOrderAlerts([]);
    }
    setNotifications(next);
  }

  function navigate(target: AdminTab) {
    onNavigate(target);
    setNotifications(false);
    setOpenedOrderAlerts([]);
    if (window.matchMedia('(max-width: 760px)').matches) setSidebarOpen(false);
  }

  function navLink(target: AdminTab, icon?: typeof Menu) {
    const Icon = icon;
    const count = counts[target];
    const displayLabel = !Icon && target === 'orders' ? (language ? 'كل الطلبات' : 'All orders') :
      !Icon && target === 'pending-orders' ? (language ? 'معلقة' : 'Pending') : label(target);
    return (
      <a href={adminPaths[target]} aria-current={tab === target ? 'page' : undefined}
        className={`admin-nav-btn ${tab === target ? 'active' : ''}`}
        onClick={event => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); navigate(target); } }}>
        {Icon && <Icon size={19} />} {displayLabel}
        {count !== undefined && <span className={`admin-chip ${badgeTones[target] ?? ''}`} aria-label={String(count)}>{count > 99 ? '99+' : count}</span>}
      </a>
    );
  }

  return (
    <div className={`admin-shell ${sidebarOpen ? 'sidebar-open' : ''}`} dir={language ? 'rtl' : 'ltr'}>
      {sidebarOpen && <button type="button" className="admin-scrim" aria-label="Close sidebar" onClick={() => setSidebarOpen(false)} />}
      <aside className="admin-sidebar" id="admin-sidebar" hidden={!sidebarOpen}>
        <div className="admin-brand"><span className="admin-brand-icon"><House size={18} /></span><strong>Nisa Admin</strong></div>
        <nav className="admin-nav" aria-label="Admin navigation">
          {sections.map(section => (
            <div className="admin-nav-group" key={section.label}>
              <h2>{language ? section.ar : section.label}</h2>
              {section.items.map(entry => {
                if ('children' in entry) {
                  const Icon = entry.icon;
                  const group = entry.labels[0];
                  const isExpanded = expandedGroups[group] ?? entry.children.includes(tab);
                  return (
                  <div key={entry.labels[0]}>
                    <button className="admin-nav-btn" type="button" aria-expanded={isExpanded}
                      onClick={() => setExpandedGroups(current => ({ ...current, [group]: !isExpanded }))}>
                      <Icon size={19} />{entry.labels[language]}<ChevronDown size={14} className="admin-nav-chevron" />
                    </button>
                    {isExpanded && <div className="admin-subnav">{entry.children.map(route => <div key={route}>{navLink(route)}</div>)}</div>}
                  </div>
                  );
                }
                const target = entry.tab;
                return <div key={target}>{navLink(target, entry.icon)}</div>;
              })}
            </div>
          ))}
        </nav>
        <div className="admin-sidebar-footer"><button className="admin-nav-btn" type="button" onClick={onLogout}><LogOut size={16} />{language ? 'تسجيل الخروج' : 'Log out'}</button></div>
      </aside>
      <main className="admin-main">
        <header className="admin-topbar">
          <button type="button" className="admin-icon-button" aria-controls="admin-sidebar" aria-expanded={sidebarOpen}
            aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'} onClick={() => setSidebarOpen(!sidebarOpen)}><Menu size={20} /></button>
          <div className="admin-greeting">
            <strong>{language ? 'أهلاً بك،' : 'Welcome back,'} {user.name}</strong>
            <div className="admin-breadcrumb"><button type="button" onClick={() => navigate('overview')}>{label('overview')}</button>{tab !== 'overview' && <> / <span>{label(tab)}</span></>}</div>
          </div>
          <div className="admin-top-actions">
            <div className="admin-top-metrics">
              {metrics.map(metric => <button type="button" key={metric.tab} className={`admin-chip ${metric.tone}`} onClick={() => navigate(metric.tab)}>{(!language && metric.label) || label(metric.tab)}: {metric.value}</button>)}
              <div className="admin-notifications">
                <button
                  type="button"
                  className="admin-icon-button"
                  aria-label="Notifications"
                  aria-expanded={notifications}
                  onClick={toggleNotifications}
                  style={{ position: 'relative' }}
                >
                  <Bell size={15} />
                  {unreadOrderNotifications.length > 0 && (
                    <span
                      aria-label={`${unreadOrderNotifications.length} unread order notifications`}
                      style={{
                        position: 'absolute',
                        top: -5,
                        right: -5,
                        minWidth: 17,
                        height: 17,
                        padding: '0 4px',
                        borderRadius: 999,
                        background: '#dc2626',
                        color: '#ffffff',
                        fontSize: 10,
                        fontWeight: 700,
                        lineHeight: '17px',
                        textAlign: 'center',
                        boxShadow: '0 0 0 2px #fff',
                      }}
                    >
                      {unreadOrderNotifications.length > 99 ? '99+' : unreadOrderNotifications.length}
                    </span>
                  )}
                </button>
                {notifications && <div className="admin-card admin-notification-panel">
                  <strong>{language ? 'الإشعارات' : 'Notifications'}</strong>
                  {openedOrderAlerts.map((alert) => (
                    <button key={alert.id} type="button" onClick={() => navigate('orders')}>
                      {language ? `طلب جديد #${alert.orderNumber}` : `New order #${alert.orderNumber}`} · {alert.customerName} · {alert.total} {alert.currency || 'LE'}
                    </button>
                  ))}
                  {overduePendingOrders > 0 && <button type="button" onClick={() => navigate('pending-orders')}>
                    {language ? 'طلبات معلقة متأخرة' : 'Overdue pending orders'}: {overduePendingOrders}
                  </button>}
                  {metrics.filter(metric => metric.tab !== 'products' && metric.value > 0).map(metric => (
                    <button type="button" key={metric.tab} onClick={() => navigate(metric.tab)}>{label(metric.tab)}: {metric.value}</button>
                  ))}
                  {!openedOrderAlerts.length && !overduePendingOrders && metrics.every(metric => metric.tab === 'products' || !metric.value) && (
                    <p>{language ? 'لا توجد إشعارات جديدة' : 'No alerts'}</p>
                  )}
                </div>}
              </div>
            </div>
            <div className="admin-language" aria-label="Language">
              {['EN', 'AR'].map((lang, index) => <button key={lang} type="button" aria-pressed={language === index}
                onClick={() => { setLanguage(index); localStorage.setItem('nisa_admin_language', index ? 'ar' : 'en'); }}>{lang}</button>)}
            </div>
            <button type="button" className="admin-profile" title="View storefront" onClick={onGoStorefront}>
              <span className="admin-brand-icon">{user.name.charAt(0).toUpperCase()}</span>
              <span><strong>{user.name}</strong><small>{user.email}</small></span>
            </button>
          </div>
        </header>
        <div className="admin-page" dir="ltr">{children}</div>
      </main>
    </div>
  );
}
