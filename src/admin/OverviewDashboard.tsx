import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  Filter,
  Package,
  ShoppingBag,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import type { AdminTab } from './AdminShell';
import type { OrderRecord } from './AdminApp';
import type { Product } from '../types';
import { LiveVisitors } from './LiveVisitors';
import { cairoDate } from './report-tools';

interface OverviewStats {
  revenue: number;
  ordersCount: number;
  pendingOrders: number;
  pendingRestockCount?: number;
  unreadContactCount?: number;
  productsCount: number;
  activeProducts: number;
  lowStockCount: number;
  categoriesCount: number;
  subscribersCount: number;
}

interface Props {
  stats: OverviewStats | null;
  orders: OrderRecord[];
  products: Product[];
  lowStockThreshold: number;
  apiFetch: (url: string, options?: RequestInit) => Promise<{ success: boolean; data?: any; message?: string }>;
  onNavigate: (tab: AdminTab) => void;
  onOrderUpdated: () => Promise<void>;
}

const GA4_STORAGE_KEY = 'nisa_ga4_property_id';
const GA4_URL = 'https://analytics.google.com/analytics/web/';
const STATUS_COLORS: Record<string, string> = {
  pending: '#f59e0b',
  confirmed: '#3b82f6',
  shipped: '#6366f1',
  delivered: '#22c55e',
  cancelled: '#ef4444',
  refunded: '#64748b',
};
const STATUS_LIST = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled', 'refunded'] as const;
const EDITABLE_STATUSES = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'] as const;

const COPY = {
  en: {
    welcome: 'Welcome back',
    subtitle: 'Monitor store performance and daily activity.',
    aiChats: 'Active AI chats',
    lowStock: 'Low stock',
    outOfStock: 'Out of stock',
    totalProducts: 'Total products',
    openRefunds: 'Open refunds',
    totalOrders: 'Total orders',
    ordersToday: 'Orders today',
    revenue: 'Revenue',
    avgOrderValue: 'Avg. order value',
    pendingOrders: 'Pending orders',
    totalCustomers: 'Total customers',
    paymentsTitle: 'Payments',
    paymentsCollected: 'Payments collected',
    paymentsCollectedHint: (n: number) => `${n} order(s) paid in full`,
    paymentsPending: 'Pending payments',
    paymentsPendingHint: 'Due from COD orders on delivery',
    paidOrders: 'Paid orders',
    paidOrdersHint: 'Orders paid in full',
    revenueComparison: 'Revenue comparison',
    thisMonth: 'This month',
    lastMonth: 'Last month',
    vsLastMonth: 'vs last month',
    orderStatusBreakdown: 'Order status breakdown',
    total: 'total',
    ordersPerDay: 'Orders per day (last 30)',
    ordersTooltip: 'Orders',
    revenuePerDay: 'Revenue per day',
    bestSelling: 'Best selling',
    viewAllProducts: 'View all products →',
    sold: 'sold',
    attentionNeeded: 'Attention needed',
    pendingNeedConfirmation: (n: number) => `${n} pending orders need confirmation`,
    productsLowStock: (n: number) => `${n} products are low on stock`,
    productsOutOfStock: (n: number) => `${n} products are out of stock`,
    openRefundsReview: (n: number) => `${n} open refund(s) need review`,
    activeAiSessions: (n: number) => `${n} active AI chat session(s)`,
    unapprovedReviews: (n: number) => `${n} review(s) awaiting moderation`,
    draftProducts: (n: number) => `${n} product draft(s) are not published yet`,
    allGood: 'All good — nothing needs attention right now.',
    view: 'View',
    trackingDesc: 'Add your Google Analytics 4 Measurement ID in Settings to track admin dashboard visits. Use the same ID on your storefront to track customers and behavior.',
    configureSettings: 'Configure in Settings',
    ga4Title: 'Google Analytics (beginner view)',
    ga4Desc: 'Simple traffic snapshot for the last 30 days to help you understand visitors and behavior without opening complex GA reports.',
    ga4Load: 'Load GA data',
    ga4Loading: 'Loading...',
    ga4Open: 'Open Google Analytics',
    ga4Label: 'GA4 Property ID',
    ga4Hint: 'Numbers only (example: 123456789). Find it in GA4 Admin → Property Settings.',
    ga4MissingId: 'Add your GA4 Property ID to load metrics.',
    ga4MissingCreds: 'GA API credentials are missing on the server. Ask your developer to set GA service account credentials.',
    ga4FullReports: 'Open full GA reports',
    recentOrders: 'Recent orders',
    viewAllOrders: 'View all orders →',
    allStatuses: 'All statuses',
    search: 'Search',
    exportCsv: 'Export',
    order: 'Order',
    customer: 'Customer',
    city: 'City',
    status: 'Status',
    date: 'Date',
    noData: 'No data yet',
  },
  ar: {
    welcome: 'مرحبًا بعودتك',
    subtitle: 'راقب أداء المتجر والنشاط اليومي.',
    aiChats: 'محادثات الذكاء الاصطناعي النشطة',
    lowStock: 'مخزون منخفض',
    outOfStock: 'نفد المخزون',
    totalProducts: 'إجمالي المنتجات',
    openRefunds: 'طلبات الاسترداد المفتوحة',
    totalOrders: 'إجمالي الطلبات',
    ordersToday: 'طلبات اليوم',
    revenue: 'الإيرادات',
    avgOrderValue: 'متوسط قيمة الطلب',
    pendingOrders: 'الطلبات المعلقة',
    totalCustomers: 'إجمالي العملاء',
    paymentsTitle: 'المدفوعات',
    paymentsCollected: 'المدفوعات المحصلة',
    paymentsCollectedHint: (n: number) => `${n} طلب مدفوع بالكامل`,
    paymentsPending: 'مدفوعات معلقة',
    paymentsPendingHint: 'مستحقة عند الاستلام للطلبات غير المدفوعة',
    paidOrders: 'الطلبات المدفوعة',
    paidOrdersHint: 'طلبات مدفوعة بالكامل',
    revenueComparison: 'مقارنة الإيرادات',
    thisMonth: 'هذا الشهر',
    lastMonth: 'الشهر الماضي',
    vsLastMonth: 'مقارنة بالشهر الماضي',
    orderStatusBreakdown: 'توزيع حالات الطلبات',
    total: 'إجمالي',
    ordersPerDay: 'الطلبات يوميًا (آخر 30 يومًا)',
    ordersTooltip: 'الطلبات',
    revenuePerDay: 'الإيرادات يوميًا',
    bestSelling: 'الأكثر مبيعًا',
    viewAllProducts: 'عرض كل المنتجات ←',
    sold: 'مباع',
    attentionNeeded: 'يتطلب انتباهك',
    pendingNeedConfirmation: (n: number) => `${n} طلبات معلقة تحتاج تأكيد`,
    productsLowStock: (n: number) => `${n} منتجات مخزونها منخفض`,
    productsOutOfStock: (n: number) => `${n} منتجات نفدت من المخزون`,
    openRefundsReview: (n: number) => `${n} طلب استرداد مفتوح للمراجعة`,
    activeAiSessions: (n: number) => `${n} جلسة محادثة ذكاء اصطناعي نشطة`,
    unapprovedReviews: (n: number) => `${n} تقييمات بانتظار المراجعة`,
    draftProducts: (n: number) => `${n} مسودات منتجات غير منشورة`,
    allGood: 'كل شيء على ما يرام — لا يوجد ما يتطلب الانتباه الآن.',
    view: 'عرض',
    trackingDesc: 'أضف معرف قياس Google Analytics 4 في الإعدادات لتتبع الزيارات وسلوك العملاء.',
    configureSettings: 'التكوين في الإعدادات',
    ga4Title: 'Google Analytics (عرض مبسط)',
    ga4Desc: 'ملخص بسيط لحركة الزوار لآخر 30 يومًا لفهم الزوار وسلوكهم دون تعقيد.',
    ga4Load: 'تحميل بيانات GA',
    ga4Loading: 'جاري التحميل...',
    ga4Open: 'فتح Google Analytics',
    ga4Label: 'معرف خاصية GA4',
    ga4Hint: 'أرقام فقط (مثال: 123456789). تجده في GA4 Admin ← Property Settings.',
    ga4MissingId: 'أضف معرف GA4 لتحميل المؤشرات.',
    ga4MissingCreds: 'بيانات اعتماد GA API غير مهيأة على الخادم المحلي.',
    ga4FullReports: 'فتح تقارير GA الكاملة',
    recentOrders: 'أحدث الطلبات',
    viewAllOrders: 'عرض كل الطلبات ←',
    allStatuses: 'كل الحالات',
    search: 'بحث',
    exportCsv: 'تصدير',
    order: 'الطلب',
    customer: 'العميل',
    city: 'المدينة',
    status: 'الحالة',
    date: 'التاريخ',
    noData: 'لا توجد بيانات بعد',
  },
} as const;

const money = (v: number) => `EGP ${v.toLocaleString('en', { maximumFractionDigits: 2 })}`;

function formatShortDate(isoDate: string, lang: 'en' | 'ar') {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function OverviewDashboard({
  stats,
  orders,
  products,
  lowStockThreshold,
  apiFetch,
  onNavigate,
  onOrderUpdated,
}: Props) {
  const [lang, setLang] = useState<'en' | 'ar'>(() =>
    localStorage.getItem('nisa_admin_language') === 'ar' ? 'ar' : 'en'
  );
  const [extraCounts, setExtraCounts] = useState({ aiChats: 0, openRefunds: 0, unapprovedFeedback: 0 });
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [ga4PropertyId, setGa4PropertyId] = useState(() => localStorage.getItem(GA4_STORAGE_KEY) || '');
  const [ga4Loading, setGa4Loading] = useState(false);
  const [ga4Status, setGa4Status] = useState<'missing_id' | 'missing_creds'>(() =>
    (localStorage.getItem(GA4_STORAGE_KEY) || '').trim() ? 'missing_creds' : 'missing_id'
  );
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [hoveredDay, setHoveredDay] = useState<{ isoDate: string; count: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const shell = document.querySelector('.admin-shell');
    if (!shell) return;
    const sync = () => setLang(shell.getAttribute('dir') === 'rtl' ? 'ar' : 'en');
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(shell, { attributes: true, attributeFilter: ['dir'] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      apiFetch('/api/admin/ai-chats'),
      apiFetch('/api/admin/feedbacks'),
    ]).then(([aiRes, fbRes]) => {
      if (!active) return;
      const aiChats =
        aiRes.status === 'fulfilled' && aiRes.value?.success && Array.isArray(aiRes.value.data?.sessions)
          ? aiRes.value.data.sessions.filter((s: { status?: string }) => s.status !== 'closed').length
          : 0;
      const unapprovedFeedback =
        fbRes.status === 'fulfilled' && fbRes.value?.success && Array.isArray(fbRes.value.data?.feedbacks)
          ? fbRes.value.data.feedbacks.filter((f: { approved?: boolean }) => f.approved === false).length
          : 0;
      setExtraCounts((prev) => ({ ...prev, aiChats, unapprovedFeedback }));
    });
    return () => {
      active = false;
    };
  }, [apiFetch]);

  const t = COPY[lang];

  const computed = useMemo(() => {
    const today = cairoDate(Date.now());
    const [curYear, curMonth] = today.split('-').map(Number);
    const prevMonthDate = new Date(Date.UTC(curYear, curMonth - 2, 1));
    const prevMonthPrefix = `${prevMonthDate.getUTCFullYear()}-${String(prevMonthDate.getUTCMonth() + 1).padStart(2, '0')}`;
    const curMonthPrefix = `${curYear}-${String(curMonth).padStart(2, '0')}`;

    let ordersToday = 0;
    let paidRevenue = 0;
    let paidOrdersCount = 0;
    let pendingRevenue = 0;
    let revenueThisMonth = 0;
    let revenueLastMonth = 0;
    const customers = new Set<string>();
    const statusMap = new Map<string, number>();
    const dayCounts = new Map<string, { count: number; revenue: number }>();

    for (let i = 29; i >= 0; i--) {
      const d = cairoDate(Date.now() - i * 86_400_000);
      dayCounts.set(d, { count: 0, revenue: 0 });
    }

    for (const o of orders) {
      const day = cairoDate(new Date(o.created_at).getTime());
      if (day === today) ordersToday++;
      const total = Number(o.total || 0);
      const isCancelledOrRefunded = o.status === 'cancelled' || o.status === 'refunded';
      const isPaid = o.payment_status === 'PAID' || o.status === 'delivered';

      if (!isCancelledOrRefunded) {
        if (isPaid) {
          paidRevenue += total;
          paidOrdersCount++;
        } else {
          pendingRevenue += total;
        }
        if (day.startsWith(curMonthPrefix)) revenueThisMonth += total;
        else if (day.startsWith(prevMonthPrefix)) revenueLastMonth += total;
      }

      const custKey = (o.customer_phone || o.customer_email || o.customer_name || o.id).trim().toLowerCase();
      if (custKey) customers.add(custKey);

      statusMap.set(o.status, (statusMap.get(o.status) ?? 0) + 1);

      const entry = dayCounts.get(day);
      if (entry) {
        entry.count += 1;
        if (!isCancelledOrRefunded) entry.revenue += total;
      }
    }

    const lowStockProducts = products.filter(
      (p) =>
        p.stock > 0 &&
        (p.variants.length
          ? p.variants.some((v) => v.stock > 0 && v.stock <= lowStockThreshold)
          : p.stock <= lowStockThreshold)
    ).length;
    const outOfStockProducts = products.filter((p) => p.stock <= 0).length;
    const draftProductsCount = products.filter((p) => p.status !== 'ACTIVE').length;
    const pendingOrdersCount = statusMap.get('pending') ?? stats?.pendingOrders ?? 0;
    const openRefundsCount = statusMap.get('refunded') ?? 0;

    const ordersPerDay = [...dayCounts.entries()].map(([isoDate, v]) => ({
      isoDate,
      count: v.count,
      revenue: v.revenue,
    }));
    const revenuePerDay = ordersPerDay.slice(-14);
    const maxDayRevenue = Math.max(1, ...revenuePerDay.map((d) => d.revenue));
    const maxDayOrders = Math.max(1, ...ordersPerDay.map((d) => d.count));

    const soldByProduct = new Map<string, number>();
    for (const o of orders) {
      if (o.status === 'cancelled' || o.status === 'refunded') continue;
      for (const item of o.items || []) {
        soldByProduct.set(item.productId, (soldByProduct.get(item.productId) ?? 0) + Number(item.quantity || 0));
      }
    }

    const bestSelling = products
      .map((p) => ({
        product: p,
        soldQty: soldByProduct.get(p.id) ?? (p as Product & { soldQty?: number }).soldQty ?? 0,
      }))
      .filter((entry) => entry.soldQty > 0)
      .sort((a, b) => b.soldQty - a.soldQty)
      .slice(0, 12);

    const statusBreakdown = STATUS_LIST.map((s) => ({ status: s, count: statusMap.get(s) ?? 0 })).filter(
      (s) => s.count > 0
    );
    const totalStatusCount = statusBreakdown.reduce((sum, s) => sum + s.count, 0);
    const revenueChangePct =
      revenueLastMonth > 0
        ? ((revenueThisMonth - revenueLastMonth) / revenueLastMonth) * 100
        : revenueThisMonth > 0
          ? 100
          : 0;

    return {
      ordersToday,
      paidRevenue,
      paidOrdersCount,
      pendingRevenue,
      revenueThisMonth,
      revenueLastMonth,
      revenueChangePct,
      totalCustomers: customers.size,
      lowStockProducts,
      outOfStockProducts,
      draftProductsCount,
      pendingOrdersCount,
      openRefundsCount,
      ordersPerDay,
      revenuePerDay,
      maxDayRevenue,
      maxDayOrders,
      bestSelling,
      statusBreakdown,
      totalStatusCount,
    };
  }, [orders, products, lowStockThreshold, stats]);

  const filteredRecentOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders
      .slice(0, 20)
      .filter((o) => {
        if (statusFilter && o.status !== statusFilter) return false;
        if (!q) return true;
        return [o.order_number, o.customer_name, o.customer_email, o.customer_phone, o.city]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);
      });
  }, [orders, statusFilter, searchQuery]);

  const handleLoadGa4 = () => {
    const trimmed = ga4PropertyId.trim();
    localStorage.setItem(GA4_STORAGE_KEY, trimmed);
    setGa4Loading(true);
    window.setTimeout(() => {
      setGa4Loading(false);
      setGa4Status(trimmed ? 'missing_creds' : 'missing_id');
    }, 250);
  };

  const handleExportRecentOrders = () => {
    const headers = ['Order #', 'Date', 'Customer', 'Email', 'Phone', 'City', 'Status', 'Payment', 'Total'];
    const rows = filteredRecentOrders.map((o) => [
      o.order_number,
      o.created_at || '',
      o.customer_name,
      o.customer_email || '',
      o.customer_phone || '',
      o.city || '',
      o.status,
      o.payment_method || 'COD',
      String(o.total),
    ]);
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csv = [headers, ...rows].map((r) => r.map((c) => esc(String(c))).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'overview-recent-orders.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleStatusChange = async (orderId: string, nextStatus: string) => {
    setUpdatingOrderId(orderId);
    try {
      const res = await apiFetch(`/api/admin/orders/${orderId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.success) await onOrderUpdated();
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const topChips: Array<{ key: string; label: string; value: number; tab: AdminTab; tone: string }> = [
    { key: 'ai', label: t.aiChats, value: extraCounts.aiChats, tab: 'ai-chats', tone: 'info' },
    { key: 'low', label: t.lowStock, value: computed.lowStockProducts, tab: 'low-stock', tone: 'warning' },
    { key: 'out', label: t.outOfStock, value: computed.outOfStockProducts, tab: 'out-of-stock', tone: 'danger' },
    { key: 'prod', label: t.totalProducts, value: stats?.productsCount ?? products.length, tab: 'products', tone: 'success' },
    { key: 'ref', label: t.openRefunds, value: computed.openRefundsCount, tab: 'refunds', tone: 'danger' },
  ];

  const totalOrders = stats?.ordersCount ?? orders.length;
  const totalRevenue = stats?.revenue ?? 0;
  const avgOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;
  const hasAttention =
    computed.pendingOrdersCount > 0 ||
    computed.lowStockProducts > 0 ||
    computed.outOfStockProducts > 0 ||
    computed.openRefundsCount > 0 ||
    extraCounts.aiChats > 0 ||
    extraCounts.unapprovedFeedback > 0 ||
    computed.draftProductsCount > 0;

  return (
    <div className="dashboard-overview">
      {lightboxSrc && (
        <div className="dashboard-lightbox" role="dialog" aria-modal="true" onClick={() => setLightboxSrc(null)}>
          <button type="button" className="dashboard-lightbox-close" aria-label="Close" onClick={() => setLightboxSrc(null)}>
            <X size={20} />
          </button>
          <img src={lightboxSrc} alt="" onClick={(e) => e.stopPropagation()} />
        </div>
      )}

      {/* 1. Welcome Banner */}
      <div className="dashboard-top">
        <div className="dashboard-welcome-card">
          <div className="dashboard-welcome-content">
            <h1>{t.welcome}</h1>
            <p>{t.subtitle}</p>
          </div>
          <div className="dashboard-top-chips">
            {topChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                className={`dashboard-top-chip dashboard-top-chip--${chip.tone}`}
                onClick={() => onNavigate(chip.tab)}
              >
                <span>{chip.label}:</span>
                <strong>{chip.value}</strong>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 2. Live Visitors */}
      <LiveVisitors apiFetch={apiFetch} />

      {/* 3. KPI Row 1 */}
      <div className="card-grid">
        <div className="card stat-card stat-card--blue">
          <div className="stat-card-header">
            <div>
              <h3>{t.totalOrders}</h3>
              <p className="card-value">{totalOrders}</p>
            </div>
            <div className="stat-card-icon stat-card-icon--blue"><ShoppingBag /></div>
          </div>
        </div>
        <div className="card stat-card stat-card--indigo">
          <div className="stat-card-header">
            <div>
              <h3>{t.ordersToday}</h3>
              <p className="card-value">{computed.ordersToday}</p>
            </div>
            <div className="stat-card-icon stat-card-icon--indigo"><Calendar /></div>
          </div>
        </div>
        <div className="card stat-card stat-card--green">
          <div className="stat-card-header">
            <div>
              <h3>{t.revenue}</h3>
              <p className="card-value">{money(totalRevenue)}</p>
            </div>
            <div className="stat-card-icon stat-card-icon--green"><DollarSign /></div>
          </div>
        </div>
        <div className="card stat-card stat-card--purple">
          <div className="stat-card-header">
            <div>
              <h3>{t.avgOrderValue}</h3>
              <p className="card-value">{money(avgOrderValue)}</p>
            </div>
            <div className="stat-card-icon stat-card-icon--purple"><TrendingUp /></div>
          </div>
        </div>
      </div>

      {/* 4. KPI Row 2 */}
      <div className="card-grid">
        <div className="card stat-card stat-card--amber">
          <div className="stat-card-header">
            <div>
              <h3>{t.pendingOrders}</h3>
              <p className="card-value">
                {computed.pendingOrdersCount > 0 ? (
                  <button type="button" className="notif-badge low" onClick={() => onNavigate('pending-orders')}>
                    {computed.pendingOrdersCount}
                  </button>
                ) : (
                  0
                )}
              </p>
            </div>
            <div className="stat-card-icon stat-card-icon--amber"><Clock /></div>
          </div>
        </div>
        <div className="card stat-card stat-card--blue">
          <div className="stat-card-header">
            <div>
              <h3>{t.totalCustomers}</h3>
              <p className="card-value">
                <button type="button" className="stat-card-link" onClick={() => onNavigate('customers')}>
                  {computed.totalCustomers}
                </button>
              </p>
            </div>
            <div className="stat-card-icon stat-card-icon--blue"><Users /></div>
          </div>
        </div>
        <div className="card stat-card stat-card--indigo">
          <div className="stat-card-header">
            <div>
              <h3>{t.totalProducts}</h3>
              <p className="card-value">
                <button type="button" className="stat-card-link" onClick={() => onNavigate('products')}>
                  {stats?.productsCount ?? products.length}
                </button>
              </p>
            </div>
            <div className="stat-card-icon stat-card-icon--indigo"><Package /></div>
          </div>
        </div>
        <div className="card stat-card stat-card--red">
          <div className="stat-card-header">
            <div>
              <h3>{t.lowStock}</h3>
              <p className="card-value">
                {computed.lowStockProducts + computed.outOfStockProducts > 0 ? (
                  <button type="button" className="notif-badge low" onClick={() => onNavigate('inventory')}>
                    {computed.lowStockProducts + computed.outOfStockProducts}
                  </button>
                ) : (
                  0
                )}
              </p>
            </div>
            <div className="stat-card-icon stat-card-icon--red"><AlertTriangle /></div>
          </div>
        </div>
      </div>

      {/* 5. Payments Section */}
      <h2 className="dashboard-section-title">{t.paymentsTitle}</h2>
      <div className="card-grid">
        <div className="card stat-card stat-card--green">
          <div className="stat-card-header">
            <div>
              <h3>{t.paymentsCollected}</h3>
              <p className="card-value">{money(computed.paidRevenue)}</p>
              <p className="settings-hint">{t.paymentsCollectedHint(computed.paidOrdersCount)}</p>
            </div>
            <div className="stat-card-icon stat-card-icon--green"><CheckCircle2 /></div>
          </div>
        </div>
        <div className="card stat-card stat-card--amber">
          <div className="stat-card-header">
            <div>
              <h3>{t.paymentsPending}</h3>
              <p className="card-value">{money(computed.pendingRevenue)}</p>
              <p className="settings-hint">{t.paymentsPendingHint}</p>
            </div>
            <div className="stat-card-icon stat-card-icon--amber"><Clock /></div>
          </div>
        </div>
        <div className="card stat-card stat-card--indigo">
          <div className="stat-card-header">
            <div>
              <h3>{t.paidOrders}</h3>
              <p className="card-value">{computed.paidOrdersCount}</p>
              <p className="settings-hint">{t.paidOrdersHint}</p>
            </div>
            <div className="stat-card-icon stat-card-icon--indigo"><ShoppingBag /></div>
          </div>
        </div>
      </div>

      {/* 6. Charts Row 1: Revenue Comparison + Order Status Breakdown */}
      <div className="dashboard-charts-row" style={{ marginBottom: 24 }}>
        <div className="card">
          <div className="card-header">
            <h3>{t.revenueComparison}</h3>
          </div>
          <div className="dashboard-revenue-comparison">
            <div className="dashboard-revenue-stat">
              <p className="settings-hint">{t.thisMonth}</p>
              <p className="card-value" style={{ margin: 0, fontSize: 22 }}>{money(computed.revenueThisMonth)}</p>
            </div>
            <div className="dashboard-revenue-stat">
              <p className="settings-hint">{t.lastMonth}</p>
              <p className="card-value" style={{ margin: 0, fontSize: 22 }}>{money(computed.revenueLastMonth)}</p>
            </div>
          </div>
          {(computed.revenueThisMonth > 0 || computed.revenueLastMonth > 0) && (
            <p className={`dashboard-revenue-change ${computed.revenueChangePct >= 0 ? 'positive' : 'negative'}`}>
              {computed.revenueChangePct >= 0 ? '+' : ''}
              {computed.revenueChangePct.toFixed(1)}% {t.vsLastMonth}
            </p>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h3>{t.orderStatusBreakdown}</h3>
            <span className="badge">{computed.totalStatusCount} {t.total}</span>
          </div>
          {computed.totalStatusCount > 0 ? (
            <>
              <div className="dashboard-status-bar">
                {computed.statusBreakdown.map((item) => (
                  <div
                    key={item.status}
                    className="dashboard-status-segment"
                    style={{
                      width: `${(item.count / computed.totalStatusCount) * 100}%`,
                      backgroundColor: STATUS_COLORS[item.status] ?? '#94a3b8',
                    }}
                    title={`${item.status}: ${item.count}`}
                  />
                ))}
              </div>
              <div className="dashboard-status-legend">
                {computed.statusBreakdown.map((item) => (
                  <div key={item.status} className="dashboard-status-legend-item">
                    <span className="dashboard-status-dot" style={{ backgroundColor: STATUS_COLORS[item.status] ?? '#94a3b8' }} />
                    <span style={{ textTransform: 'capitalize' }}>{item.status}</span>
                    <span className="badge" style={{ marginInlineStart: 4 }}>{item.count}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="settings-hint">{t.noData}</p>
          )}
        </div>
      </div>

      {/* 7. Charts Row 2: Orders per day (last 30) + Revenue per day */}
      <div className="dashboard-charts-row">
        <div className="card card-chart dashboard-orders-chart">
          <div className="card-header">
            <h3>{t.ordersPerDay}</h3>
          </div>
          <div className="dashboard-recharts-wrap" style={{ position: 'relative' }}>
            <svg viewBox="0 0 640 240" className="dashboard-svg-chart" role="img" aria-label={t.ordersPerDay}>
              <defs>
                <linearGradient id="ordersBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6366f1" stopOpacity="1" />
                  <stop offset="100%" stopColor="#4f46e5" stopOpacity="0.85" />
                </linearGradient>
              </defs>
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = 200 - ratio * 175;
                const val = Math.round(ratio * computed.maxDayOrders);
                return (
                  <g key={ratio}>
                    <line x1="36" y1={y} x2="628" y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                    <text x="28" y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">{val}</text>
                  </g>
                );
              })}
              {computed.ordersPerDay.map((d, idx) => {
                const barSlot = 590 / computed.ordersPerDay.length;
                const barW = Math.max(6, barSlot - 4);
                const x = 38 + idx * barSlot + (barSlot - barW) / 2;
                const h = d.count > 0 ? Math.max(4, (d.count / computed.maxDayOrders) * 175) : 3;
                const y = 200 - h;
                return (
                  <rect
                    key={d.isoDate}
                    x={x}
                    y={y}
                    width={barW}
                    height={h}
                    rx={3}
                    fill={d.count > 0 ? 'url(#ordersBarGrad)' : '#f1f5f9'}
                    onMouseEnter={() => setHoveredDay({ isoDate: d.isoDate, count: d.count, x: x + barW / 2, y })}
                    onMouseLeave={() => setHoveredDay(null)}
                  />
                );
              })}
              {[0, 9, 19, 29].map((idx) => {
                const d = computed.ordersPerDay[idx];
                if (!d) return null;
                const barSlot = 590 / computed.ordersPerDay.length;
                const x = 38 + idx * barSlot + barSlot / 2;
                return (
                  <text key={d.isoDate} x={x} y={222} textAnchor="middle" fontSize="10" fill="#64748b">
                    {formatShortDate(d.isoDate, lang)}
                  </text>
                );
              })}
            </svg>
            {hoveredDay && (
              <div
                className="dashboard-chart-tooltip"
                style={{
                  left: `${Math.min(82, Math.max(12, (hoveredDay.x / 640) * 100))}%`,
                  top: `${Math.max(6, (hoveredDay.y / 240) * 100 - 12)}%`,
                }}
              >
                <strong>{formatShortDate(hoveredDay.isoDate, lang)}</strong>
                <span>{t.ordersTooltip}: {hoveredDay.count}</span>
              </div>
            )}
          </div>
        </div>

        <div className="card card-chart">
          <div className="card-header">
            <h3>{t.revenuePerDay}</h3>
          </div>
          <div className="chart-bars">
            {computed.revenuePerDay.map((d) => (
              <div key={d.isoDate} className="chart-bar-row">
                <span className="chart-label">{formatShortDate(d.isoDate, lang)}</span>
                <div className="chart-bar-wrap">
                  <div
                    className="chart-bar chart-bar-revenue"
                    style={{ width: `${Math.min(100, (d.revenue / computed.maxDayRevenue) * 100)}%` }}
                  />
                </div>
                <span className="chart-value">{money(d.revenue)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 8. Best Selling + Attention Needed */}
      <div className="dashboard-charts-row dashboard-section-grid" style={{ marginTop: 24 }}>
        <div className="card">
          <div className="card-header">
            <h3>{t.bestSelling}</h3>
            <button type="button" className="button small outline" onClick={() => onNavigate('products')}>
              {t.viewAllProducts}
            </button>
          </div>
          <ul className="list list-with-images">
            {computed.bestSelling.map(({ product: p, soldQty }) => (
              <li key={p.id}>
                {p.defaultImage ? (
                  <img
                    src={p.defaultImage}
                    alt={lang === 'ar' ? p.name.ar : p.name.en}
                    className="dashboard-product-img table-image-clickable"
                    onClick={() => setLightboxSrc(p.defaultImage)}
                  />
                ) : (
                  <span className="dashboard-product-img-placeholder" aria-hidden="true" />
                )}
                <span className="list-item-label">{lang === 'ar' ? p.name.ar || p.name.en : p.name.en}</span>
                <span className="badge badge-success">{soldQty} {t.sold}</span>
              </li>
            ))}
            {computed.bestSelling.length === 0 && <li className="settings-hint">{t.noData}</li>}
          </ul>
        </div>

        <div className="card">
          <div className="card-header">
            <h3>{t.attentionNeeded}</h3>
          </div>
          <ul className="dashboard-attention-list">
            {computed.pendingOrdersCount > 0 && (
              <li className="dashboard-attention-item">
                <span className="attention-icon attention-icon--warning"><Clock /></span>
                <span className="attention-text">{t.pendingNeedConfirmation(computed.pendingOrdersCount)}</span>
                <button type="button" className="attention-link" onClick={() => onNavigate('pending-orders')}>{t.view}</button>
              </li>
            )}
            {computed.lowStockProducts > 0 && (
              <li className="dashboard-attention-item">
                <span className="attention-icon attention-icon--warning"><AlertTriangle /></span>
                <span className="attention-text">{t.productsLowStock(computed.lowStockProducts)}</span>
                <button type="button" className="attention-link" onClick={() => onNavigate('low-stock')}>{t.view}</button>
              </li>
            )}
            {computed.outOfStockProducts > 0 && (
              <li className="dashboard-attention-item">
                <span className="attention-icon attention-icon--danger"><AlertTriangle /></span>
                <span className="attention-text">{t.productsOutOfStock(computed.outOfStockProducts)}</span>
                <button type="button" className="attention-link" onClick={() => onNavigate('out-of-stock')}>{t.view}</button>
              </li>
            )}
            {computed.openRefundsCount > 0 && (
              <li className="dashboard-attention-item">
                <span className="attention-icon attention-icon--warning"><Clock /></span>
                <span className="attention-text">{t.openRefundsReview(computed.openRefundsCount)}</span>
                <button type="button" className="attention-link" onClick={() => onNavigate('refunds')}>{t.view}</button>
              </li>
            )}
            {extraCounts.aiChats > 0 && (
              <li className="dashboard-attention-item">
                <span className="attention-icon attention-icon--warning"><Clock /></span>
                <span className="attention-text">{t.activeAiSessions(extraCounts.aiChats)}</span>
                <button type="button" className="attention-link" onClick={() => onNavigate('ai-chats')}>{t.view}</button>
              </li>
            )}
            {extraCounts.unapprovedFeedback > 0 && (
              <li className="dashboard-attention-item">
                <span className="attention-icon attention-icon--warning"><AlertTriangle /></span>
                <span className="attention-text">{t.unapprovedReviews(extraCounts.unapprovedFeedback)}</span>
                <button type="button" className="attention-link" onClick={() => onNavigate('feedback')}>{t.view}</button>
              </li>
            )}
            {computed.draftProductsCount > 0 && (
              <li className="dashboard-attention-item">
                <span className="attention-icon attention-icon--warning"><AlertTriangle /></span>
                <span className="attention-text">{t.draftProducts(computed.draftProductsCount)}</span>
                <button type="button" className="attention-link" onClick={() => onNavigate('products')}>{t.view}</button>
              </li>
            )}
            {!hasAttention && (
              <li className="dashboard-attention-item">
                <span className="attention-icon attention-icon--success"><CheckCircle2 /></span>
                <span className="attention-text" style={{ color: '#64748b' }}>{t.allGood}</span>
              </li>
            )}
          </ul>
          <div className="dashboard-attention-footer">
            <p className="analytics-tracking-desc">{t.trackingDesc}</p>
            <button type="button" className="button small secondary" onClick={() => onNavigate('settings')}>
              {t.configureSettings}
            </button>
          </div>
        </div>
      </div>

      {/* 9. Google Analytics (beginner view) */}
      <div className="card ga4-reports-card" style={{ marginTop: 24 }}>
        <div className="card-header">
          <h3>{t.ga4Title}</h3>
          <div className="ga4-header-actions">
            <button type="button" className="button small secondary" onClick={handleLoadGa4} disabled={ga4Loading}>
              {ga4Loading ? t.ga4Loading : t.ga4Load}
            </button>
            <a href={GA4_URL} target="_blank" rel="noopener noreferrer" className="button small primary">
              {t.ga4Open}
            </a>
          </div>
        </div>
        <p className="ga4-reports-intro">{t.ga4Desc}</p>
        <div className="ga4-field-group">
          <label htmlFor="dashboard-ga4-property-id">{t.ga4Label}</label>
          <input
            id="dashboard-ga4-property-id"
            className="admin-input"
            value={ga4PropertyId}
            onChange={(e) => setGa4PropertyId(e.target.value)}
            placeholder="123456789"
          />
          <p className="settings-hint">{t.ga4Hint}</p>
        </div>
        <div className="badge" style={{ marginBottom: 12 }}>
          {ga4Status === 'missing_id' ? t.ga4MissingId : t.ga4MissingCreds}
        </div>
        <div className="ga4-footer-actions">
          <button type="button" className="button small secondary" onClick={() => onNavigate('settings')}>
            {t.configureSettings}
          </button>
          <a href={GA4_URL} target="_blank" rel="noopener noreferrer" className="button small outline">
            {t.ga4FullReports}
          </a>
        </div>
      </div>

      {/* 10. Recent Orders */}
      <div className="card" style={{ marginTop: 24 }}>
        <div className="card-header">
          <h3>{t.recentOrders}</h3>
          <div className="card-header-actions">
            <span className="badge">{filteredRecentOrders.length}</span>
            <button type="button" className="button small outline" onClick={() => onNavigate('orders')}>
              {t.viewAllOrders}
            </button>
          </div>
        </div>
        <div className="filters">
          <span className="filters-label"><Filter size={16} /></span>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="admin-select" style={{ width: 'auto' }}>
            <option value="">{t.allStatuses}</option>
            {STATUS_LIST.map((s) => (
              <option key={s} value={s} style={{ textTransform: 'capitalize' }}>
                {s.toUpperCase()}
              </option>
            ))}
          </select>
          <input
            type="search"
            className="admin-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.search}
            autoComplete="off"
            style={{ flex: '1 1 220px', minWidth: 200 }}
          />
          <button
            type="button"
            className="button secondary"
            onClick={handleExportRecentOrders}
            disabled={filteredRecentOrders.length === 0}
          >
            {t.exportCsv}
          </button>
        </div>
        {filteredRecentOrders.length === 0 ? (
          <div className="empty-state"><p>{t.noData}</p></div>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t.order}</th>
                  <th>{t.customer}</th>
                  <th>{t.city}</th>
                  <th>{t.total}</th>
                  <th>{t.status}</th>
                  <th>{t.date}</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecentOrders.map((o) => (
                  <tr key={o.id}>
                    <td><strong>{o.order_number}</strong></td>
                    <td>{o.customer_name}</td>
                    <td>{o.city}</td>
                    <td>{money(Number(o.total || 0))}</td>
                    <td>
                      {o.status === 'refunded' ? (
                        <span className={`admin-pill ${o.status}`}>{o.status}</span>
                      ) : (
                        <select
                          aria-label={`Status for ${o.order_number}`}
                          className={`admin-status-select admin-pill ${o.status}`}
                          value={o.status}
                          disabled={updatingOrderId === o.id}
                          onChange={(e) => void handleStatusChange(o.id, e.target.value)}
                        >
                          {EDITABLE_STATUSES.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td>{cairoDate(new Date(o.created_at).getTime())}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
