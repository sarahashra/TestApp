import { useEffect, useState, type FormEvent } from 'react';
import type { Product } from '../types';
import type { OrderRecord } from './AdminApp';
import { cairoDate, exportRows } from './report-tools';

const TABS = ['sales', 'orders', 'products', 'customers', 'cost_tracking'] as const;
type ReportTab = (typeof TABS)[number];

type Expense = { date: string; category: string; amount: number };
type CostData = { expenses: Expense[]; unitCosts: Record<string, number> };
type Props = {
  orders: OrderRecord[];
  products: Product[];
  apiFetch: (path: string, options?: RequestInit) => Promise<{ success: boolean; data?: CostData }>;
};

const PALETTE = ['#6366f1', '#22c55e', '#f59e0b', '#3b82f6', '#ec4899', '#8b5cf6', '#14b8a6', '#ef4444'];
const STATUS_COLORS: Record<string, string> = {
  pending: '#f59e0b',
  confirmed: '#3b82f6',
  shipped: '#6366f1',
  delivered: '#22c55e',
  cancelled: '#ef4444',
  refunded: '#64748b',
};

const COPY = {
  en: {
    subtitle: 'Comprehensive insights into sales, orders, products, and customers.',
    startDate: 'Start date',
    endDate: 'End date',
    search: 'Search',
    exportCsv: 'Export',
    tab_sales: 'Sales',
    tab_orders: 'Orders',
    tab_products: 'Products',
    tab_customers: 'Customers',
    tab_cost_tracking: 'Cost Tracking',
    totalRevenue: 'Total revenue',
    paidRevenue: 'Collected (paid)',
    pendingRevenue: 'Pending (COD due)',
    totalOrders: 'Total orders',
    avgOrderValue: 'Avg. order value',
    deliveryFees: 'Delivery fees collected',
    revenueOverTime: 'Revenue over time',
    ordersOverTime: 'Orders over time',
    revenueByPayment: 'Revenue by payment method',
    revenueByCategory: 'Revenue by category',
    allStatuses: 'All statuses',
    allPayments: 'All methods',
    cancellationRate: 'Cancellation rate',
    avgProcessingTime: 'Avg. processing time',
    orderStatusBreakdown: 'Order status breakdown',
    ordersByPayment: 'Orders by payment method',
    topOrders: 'Top orders by value',
    allCategories: 'All categories',
    productsByCategory: 'Products by category',
    bestSelling: 'Best selling products',
    worstSelling: 'Worst selling products',
    lowStockAlerts: 'Low stock alerts',
    topRated: 'Top rated products',
    qtySold: 'Qty sold',
    revenue: 'Revenue',
    newCustomers: 'New customers',
    repeatCustomers: 'Repeat customers',
    avgLifetimeValue: 'Avg. lifetime value',
    newCustomersOverTime: 'New customers over time',
    orderFrequency: 'Order frequency',
    topCustomers: 'Top customers by spending',
    email: 'Email',
    totalSpent: 'Total spent',
    ordersCount: 'Orders',
    costOfGoods: 'Cost of Goods Sold',
    grossProfit: 'Gross Profit',
    totalExpenses: 'Total Expenses',
    netProfit: 'Net Profit',
    profitMargin: 'Profit Margin',
    entries: 'entries',
    addExpense: 'Add Expense',
    add: 'Add',
    cancel: 'Cancel',
    unitCostTitle: 'Product unit cost',
    saveUnitCost: 'Save unit cost',
    expensesByCategory: 'Expenses by Category',
    expensesOverTime: 'Expenses Over Time',
    productBreakdown: 'Product Cost Breakdown',
    noData: 'No data for this period',
    unavailable: 'Unavailable',
  },
  ar: {
    subtitle: 'رؤية شاملة للمبيعات والطلبات والمنتجات والعملاء.',
    startDate: 'تاريخ البدء',
    endDate: 'تاريخ الانتهاء',
    search: 'بحث',
    exportCsv: 'تصدير',
    tab_sales: 'المبيعات',
    tab_orders: 'الطلبات',
    tab_products: 'المنتجات',
    tab_customers: 'العملاء',
    tab_cost_tracking: 'تتبع التكاليف',
    totalRevenue: 'إجمالي الإيرادات',
    paidRevenue: 'المحصل (مدفوع)',
    pendingRevenue: 'معلق (عند الاستلام)',
    totalOrders: 'إجمالي الطلبات',
    avgOrderValue: 'متوسط قيمة الطلب',
    deliveryFees: 'رسوم التوصيل المحصلة',
    revenueOverTime: 'الإيرادات بمرور الوقت',
    ordersOverTime: 'الطلبات بمرور الوقت',
    revenueByPayment: 'الإيرادات حسب طريقة الدفع',
    revenueByCategory: 'الإيرادات حسب القسم',
    allStatuses: 'كل الحالات',
    allPayments: 'كل الطرق',
    cancellationRate: 'نسبة الإلغاء',
    avgProcessingTime: 'متوسط وقت التجهيز',
    orderStatusBreakdown: 'توزيع حالات الطلبات',
    ordersByPayment: 'الطلبات حسب طريقة الدفع',
    topOrders: 'أعلى الطلبات قيمة',
    allCategories: 'كل الأقسام',
    productsByCategory: 'المنتجات حسب القسم',
    bestSelling: 'الأكثر مبيعًا',
    worstSelling: 'الأقل مبيعًا',
    lowStockAlerts: 'تنبيهات المخزون المنخفض',
    topRated: 'الأعلى تقييمًا',
    qtySold: 'الكمية المباعة',
    revenue: 'الإيرادات',
    newCustomers: 'عملاء جدد',
    repeatCustomers: 'عملاء متكررون',
    avgLifetimeValue: 'متوسط الإنفاق',
    newCustomersOverTime: 'العملاء الجدد بمرور الوقت',
    orderFrequency: 'تكرار الطلبات',
    topCustomers: 'أفضل العملاء إنفاقًا',
    email: 'البريد الإلكتروني',
    totalSpent: 'إجمالي الإنفاق',
    ordersCount: 'الطلبات',
    costOfGoods: 'تكلفة البضاعة المباعة',
    grossProfit: 'إجمالي الربح',
    totalExpenses: 'إجمالي المصروفات',
    netProfit: 'صافي الربح',
    profitMargin: 'هامش الربح',
    entries: 'إدخالات',
    addExpense: 'إضافة مصروف',
    add: 'إضافة',
    cancel: 'إلغاء',
    unitCostTitle: 'تكلفة الوحدة للمنتج',
    saveUnitCost: 'حفظ تكلفة الوحدة',
    expensesByCategory: 'المصروفات حسب الفئة',
    expensesOverTime: 'المصروفات بمرور الوقت',
    productBreakdown: 'تفصيل تكلفة المنتجات',
    noData: 'لا توجد بيانات لهذه الفترة',
    unavailable: 'غير متاح',
  },
} as const;

type Cell = string | number;

export function ReportTable({ title, columns, rows }: { title: string; columns: string[]; rows: Cell[][] }) {
  return (
    <section className="admin-card">
      <h2>{title}</h2>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
          <tbody>
            {rows.length ? rows.map((row, index) => <tr key={index}>{row.map((value, cell) => <td key={cell}>{value}</td>)}</tr>) : (
              <tr><td colSpan={columns.length}>No data for this period.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ReportBars({ title, rows, format = String }: { title: string; rows: [string, number][]; format?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((row) => row[1]));
  return (
    <section className="admin-card admin-report-bars">
      <h2>{title}</h2>
      {!rows.length && <p>No data for this period.</p>}
      {rows.map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <meter min={0} max={max} value={Math.max(value, 0)} aria-label={label} />
          <strong>{format(value)}</strong>
        </div>
      ))}
    </section>
  );
}

export function ReportMetrics({ rows }: { rows: [string, Cell][] }) {
  return (
    <div className="admin-kpi-grid">
      {rows.map(([label, value]) => (
        <div className="admin-card" key={label}>
          <div className="admin-kpi-label">{label}</div>
          <div className="admin-kpi-val">{value}</div>
        </div>
      ))}
    </div>
  );
}

const money = (value: number) =>
  `EGP ${value.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const sum = <T,>(rows: T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0);
const group = <T,>(rows: T[], key: (row: T) => string, value: (row: T) => number = () => 1) => {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(key(row), (totals.get(key(row)) ?? 0) + value(row));
  return [...totals.entries()];
};

function SvgLineChart({ rows, color, emptyText }: { rows: [string, number][]; color: string; emptyText: string }) {
  if (!rows.length) return <p className="reports-no-data">{emptyText}</p>;
  const max = Math.max(1, ...rows.map((r) => r[1]));
  const pts = rows.map((r, i) => {
    const x = rows.length === 1 ? 310 : 36 + (i / (rows.length - 1)) * 580;
    const y = 210 - (r[1] / max) * 185;
    return { x, y, label: r[0], val: r[1] };
  });
  const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  return (
    <svg viewBox="0 0 640 245" className="reports-svg-chart" role="img">
      {[0, 0.25, 0.5, 0.75, 1].map((r) => {
        const y = 210 - r * 185;
        return (
          <g key={r}>
            <line x1="36" y1={y} x2="620" y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
            <text x="30" y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
              {Math.round(r * max)}
            </text>
          </g>
        );
      })}
      <path d={path} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" />
      {pts.map((p) => (
        <circle key={p.label} cx={p.x} cy={p.y} r="3" fill={color}>
          <title>{`${p.label}: ${p.val.toLocaleString()}`}</title>
        </circle>
      ))}
      {[0, Math.floor((pts.length - 1) / 2), pts.length - 1]
        .filter((v, idx, arr) => arr.indexOf(v) === idx)
        .map((idx) => (
          <text key={idx} x={pts[idx].x} y={232} textAnchor="middle" fontSize="10" fill="#64748b">
            {pts[idx].label.slice(5)}
          </text>
        ))}
    </svg>
  );
}

function SvgBarChart({ rows, color, emptyText }: { rows: [string, number][]; color: string; emptyText: string }) {
  if (!rows.length) return <p className="reports-no-data">{emptyText}</p>;
  const max = Math.max(1, ...rows.map((r) => r[1]));
  const slot = 580 / rows.length;
  const barW = Math.max(8, Math.min(44, slot - 8));
  return (
    <svg viewBox="0 0 640 245" className="reports-svg-chart" role="img">
      {[0, 0.25, 0.5, 0.75, 1].map((r) => {
        const y = 210 - r * 185;
        return (
          <g key={r}>
            <line x1="36" y1={y} x2="620" y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
            <text x="30" y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
              {Math.round(r * max)}
            </text>
          </g>
        );
      })}
      {rows.map(([label, val], i) => {
        const x = 38 + i * slot + (slot - barW) / 2;
        const h = val > 0 ? Math.max(4, (val / max) * 185) : 2;
        const y = 210 - h;
        return (
          <g key={label}>
            <rect x={x} y={y} width={barW} height={h} rx="4" fill={color}>
              <title>{`${label}: ${val.toLocaleString()}`}</title>
            </rect>
            {(rows.length <= 10 || i === 0 || i === rows.length - 1 || i % Math.ceil(rows.length / 6) === 0) && (
              <text x={x + barW / 2} y={232} textAnchor="middle" fontSize="10" fill="#64748b">
                {label.length > 10 ? label.slice(5) : label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function SvgPieChart({
  rows,
  emptyText,
  formatVal = String,
  colorMap,
}: {
  rows: [string, number][];
  emptyText: string;
  formatVal?: (n: number) => string;
  colorMap?: Record<string, string>;
}) {
  const total = rows.reduce((s, r) => s + r[1], 0);
  if (!rows.length || total <= 0) return <p className="reports-no-data">{emptyText}</p>;
  let acc = 0;
  const stops = rows.map(([name, val], i) => {
    const start = (acc / total) * 100;
    acc += val;
    const end = (acc / total) * 100;
    const fill = colorMap?.[name] ?? PALETTE[i % PALETTE.length];
    return { name, val, pct: Math.round((val / total) * 100), start, end, fill };
  });
  const gradient = stops.map((s) => `${s.fill} ${s.start.toFixed(1)}% ${s.end.toFixed(1)}%`).join(', ');
  return (
    <div className="reports-pie-wrap">
      <div className="reports-pie" style={{ background: `conic-gradient(${gradient})` }} />
      <div className="reports-pie-legend">
        {stops.map((s) => (
          <div key={s.name} className="reports-pie-legend-row">
            <span className="dashboard-status-dot" style={{ backgroundColor: s.fill }} />
            <span className="reports-pie-name">{s.name}</span>
            <strong>{s.pct}%</strong>
            <span className="settings-hint">({formatVal(s.val)})</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function HorizontalBars({
  rows,
  color = '#8b5cf6',
  formatVal = String,
  emptyText,
}: {
  rows: [string, number][];
  color?: string;
  formatVal?: (n: number) => string;
  emptyText: string;
}) {
  if (!rows.length) return <p className="reports-no-data">{emptyText}</p>;
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <div className="chart-bars">
      {rows.map(([label, val]) => (
        <div key={label} className="chart-bar-row">
          <span className="chart-label" title={label} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {label}
          </span>
          <div className="chart-bar-wrap">
            <div className="chart-bar" style={{ width: `${Math.min(100, (val / max) * 100)}%`, background: color }} />
          </div>
          <span className="chart-value">{formatVal(val)}</span>
        </div>
      ))}
    </div>
  );
}

export function Reports({ orders, products, apiFetch }: Props) {
  const [lang, setLang] = useState<'en' | 'ar'>(() =>
    localStorage.getItem('nisa_admin_language') === 'ar' ? 'ar' : 'en'
  );
  const [tab, setTab] = useState<ReportTab>('sales');
  const [start, setStart] = useState(() => cairoDate(Date.now() - 30 * 86400000));
  const [end, setEnd] = useState(() => cairoDate(Date.now()));
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [payment, setPayment] = useState('');
  const [category, setCategory] = useState('');
  const [costs, setCosts] = useState<CostData>();
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [showAddExpense, setShowAddExpense] = useState(false);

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
    if (tab !== 'cost_tracking') return;
    const controller = new AbortController();
    apiFetch('/api/admin/report-expenses', { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.success && result.data) setCosts(result.data);
        else setNotice('Could not load expenses.');
      })
      .catch(() => {
        if (!controller.signal.aborted) setNotice('Could not load expenses.');
      });
    return () => controller.abort();
  }, [tab, apiFetch]);

  const t = COPY[lang];

  async function addExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setSaving(true);
    setNotice('');
    try {
      const result = await apiFetch('/api/admin/report-expenses', {
        method: 'POST',
        body: JSON.stringify({
          date: data.get('date'),
          category: data.get('category'),
          amount: Number(data.get('amount')),
        }),
      });
      if (!result.success || !result.data) throw new Error();
      setCosts(result.data);
      form.reset();
      setShowAddExpense(false);
    } catch {
      setNotice('Could not save the expense.');
    } finally {
      setSaving(false);
    }
  }

  async function saveUnitCost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSaving(true);
    setNotice('');
    try {
      const result = await apiFetch('/api/admin/report-expenses', {
        method: 'PUT',
        body: JSON.stringify({ productId: data.get('productId'), amount: Number(data.get('amount')) }),
      });
      if (!result.success || !result.data) throw new Error();
      setCosts(result.data);
      setNotice('Unit cost saved.');
    } catch {
      setNotice('Could not save the unit cost.');
    } finally {
      setSaving(false);
    }
  }

  const inRange = (date: string) => (!start || date >= start) && (!end || date <= end);
  const matches = (...values: string[]) => values.join(' ').toLowerCase().includes(search.trim().toLowerCase());
  const method = (order: OrderRecord) => order.payment_method || 'COD';
  const isPaid = (order: OrderRecord) =>
    order.payment_status?.toUpperCase() === 'PAID' || order.status === 'delivered';
  const all = orders.filter((order) => inRange(cairoDate(order.created_at)));
  const selected = all.filter(
    (order) =>
      (!status || order.status === status) &&
      (!payment || method(order) === payment) &&
      matches(order.order_number, order.customer_name, order.customer_email)
  );
  const sold = all.filter((order) => !['CANCELLED', 'REFUNDED'].includes(order.status.toUpperCase()));
  const revenue = sum(sold, (order) => order.total);
  const items = sold.flatMap((order) => order.items);
  const catalog = new Map(products.map((product) => [product.id, product]));
  const categories = [...new Set(products.map((product) => product.categoryName?.en).filter(Boolean))];
  const productRows = products
    .filter(
      (product) =>
        (!category || product.categoryName?.en === category) && matches(product.name.en, product.name.ar)
    )
    .map((product) => {
      const lines = items.filter((item) => item.productId === product.id);
      return {
        product,
        quantity: sum(lines, (item) => item.quantity),
        revenue: sum(lines, (item) => item.lineTotal ?? item.quantity * (item.unitPrice ?? 0)),
      };
    })
    .sort((a, b) => b.quantity - a.quantity);

  const byCustomer = new Map<string, { name: string; email: string; total: number; orders: number; first: string }>();
  for (const order of orders) {
    const key = (order.customer_email || order.customer_phone || order.id).trim().toLowerCase();
    const date = cairoDate(order.created_at);
    const entry =
      byCustomer.get(key) ?? { name: order.customer_name, email: order.customer_email, total: 0, orders: 0, first: date };
    if (inRange(date) && !['CANCELLED', 'REFUNDED'].includes(order.status.toUpperCase())) {
      entry.orders++;
      entry.total += order.total;
    }
    if (date < entry.first) entry.first = date;
    byCustomer.set(key, entry);
  }
  const customers = [...byCustomer.values()]
    .filter((row) => row.orders && matches(row.name, row.email))
    .sort((a, b) => b.total - a.total);
  const newCustomers = customers.filter((customer) => inRange(customer.first));

  const orderColumns = ['Order', 'Customer', 'Status', 'Payment', 'Total', 'Date'];
  const orderRows = [...selected]
    .sort((a, b) => b.total - a.total)
    .map((order) => [
      order.order_number,
      order.customer_name,
      order.status,
      method(order),
      money(order.total),
      cairoDate(order.created_at),
    ]);
  const productColumns = ['Name', 'Qty sold', 'Revenue'];
  const productData = productRows.map((row) => [row.product.name.en, row.quantity, money(row.revenue)]);
  const customerColumns = ['Customer', 'Email', 'Total spent', 'Orders'];
  const customerData = customers.map((row) => [row.name, row.email, money(row.total), row.orders]);

  const expenseRows = costs?.expenses.filter((expense) => inRange(expense.date)) ?? [];
  const spending = sum(expenseRows, (expense) => expense.amount);
  const unitCosts = costs?.unitCosts ?? {};
  const cogs =
    costs && items.every((item) => typeof unitCosts[item.productId] === 'number')
      ? sum(items, (item) => item.quantity * unitCosts[item.productId])
      : undefined;
  const gross = cogs === undefined ? undefined : revenue - cogs;
  const net = gross === undefined ? undefined : gross - spending;
  const costMetric = (value: number | undefined) => (value === undefined ? t.unavailable : money(value));

  const processing = selected
    .filter((order) => order.processed_at)
    .map((order) => (Date.parse(order.processed_at!) - Date.parse(order.created_at)) / 86400000)
    .filter((days) => days >= 0);

  const exportMap: Partial<Record<ReportTab, (string | number)[][]>> = {
    orders: [orderColumns, ...orderRows],
    products: [productColumns, ...productData],
    customers: [customerColumns, ...customerData],
  };

  return (
    <div className="reports-page">
      <p style={{ marginTop: 0, color: '#64748b' }}>{t.subtitle}</p>

      {/* Date Range + Search/Export Card */}
      <div className="card reports-date-card">
        <div className="reports-date-row">
          <label>
            {t.startDate}
            <input type="date" value={start} max={end} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label>
            {t.endDate}
            <input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
          </label>
        </div>
        {(tab === 'orders' || tab === 'products' || tab === 'customers') && (
          <div className="filters-bar" style={{ marginTop: 12 }}>
            <input
              type="text"
              className="admin-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.search}
            />
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                const data = exportMap[tab];
                if (data) exportRows(tab, data);
              }}
            >
              {t.exportCsv}
            </button>
          </div>
        )}
      </div>

      {/* Underline Tabs */}
      <div className="reports-tabs" role="tablist" aria-label="Report sections">
        {TABS.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`reports-tab ${tab === key ? 'reports-tab--active' : ''}`}
            onClick={() => {
              setTab(key);
              setSearch('');
              setNotice('');
            }}
          >
            {t[`tab_${key}`]}
          </button>
        ))}
      </div>

      {/* TAB 1: SALES */}
      {tab === 'sales' && (
        <>
          <div className="reports-kpi-grid">
            <div className="reports-kpi-card reports-kpi--green">
              <h4>{t.totalRevenue}</h4>
              <p className="reports-kpi-value">{money(revenue)}</p>
            </div>
            <div className="reports-kpi-card reports-kpi--green">
              <h4>{t.paidRevenue}</h4>
              <p className="reports-kpi-value">{money(sum(sold.filter(isPaid), (o) => o.total))}</p>
            </div>
            <div className="reports-kpi-card reports-kpi--amber">
              <h4>{t.pendingRevenue}</h4>
              <p className="reports-kpi-value">
                {money(sum(sold.filter((o) => method(o) === 'COD' && !isPaid(o)), (o) => o.total))}
              </p>
            </div>
            <div className="reports-kpi-card reports-kpi--blue">
              <h4>{t.totalOrders}</h4>
              <p className="reports-kpi-value">{all.length}</p>
            </div>
            <div className="reports-kpi-card reports-kpi--purple">
              <h4>{t.avgOrderValue}</h4>
              <p className="reports-kpi-value">{money(sold.length ? revenue / sold.length : 0)}</p>
            </div>
            <div className="reports-kpi-card reports-kpi--amber">
              <h4>{t.deliveryFees}</h4>
              <p className="reports-kpi-value">{money(sum(sold.filter(isPaid), (o) => o.shipping_fee))}</p>
            </div>
          </div>

          <div className="reports-charts-row">
            <div className="card reports-chart-card">
              <h3>{t.revenueOverTime}</h3>
              <SvgLineChart
                rows={group(sold, (o) => cairoDate(o.created_at), (o) => o.total).sort()}
                color="#22c55e"
                emptyText={t.noData}
              />
            </div>
            <div className="card reports-chart-card">
              <h3>{t.ordersOverTime}</h3>
              <SvgBarChart
                rows={group(all, (o) => cairoDate(o.created_at)).sort()}
                color="#6366f1"
                emptyText={t.noData}
              />
            </div>
          </div>

          <div className="reports-charts-row">
            <div className="card reports-chart-card">
              <h3>{t.revenueByPayment}</h3>
              <SvgPieChart rows={group(sold, method, (o) => o.total)} emptyText={t.noData} formatVal={money} />
            </div>
            <div className="card reports-chart-card">
              <h3>{t.revenueByCategory}</h3>
              <HorizontalBars
                rows={group(
                  items,
                  (item) => catalog.get(item.productId)?.categoryName?.en || 'Uncategorised',
                  (item) => item.lineTotal ?? (item.unitPrice ?? 0) * item.quantity
                )}
                color="#8b5cf6"
                formatVal={money}
                emptyText={t.noData}
              />
            </div>
          </div>
        </>
      )}

      {/* TAB 2: ORDERS */}
      {tab === 'orders' && (
        <>
          <div className="reports-tab-filters">
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{t.allStatuses}</option>
              {[...new Set(orders.map((o) => o.status))].map((val) => (
                <option key={val} value={val}>{val}</option>
              ))}
            </select>
            <select value={payment} onChange={(e) => setPayment(e.target.value)}>
              <option value="">{t.allPayments}</option>
              {[...new Set(orders.map(method))].map((val) => (
                <option key={val} value={val}>{val}</option>
              ))}
            </select>
          </div>

          <div className="reports-kpi-grid">
            <div className="reports-kpi-card reports-kpi--blue">
              <h4>{t.totalOrders}</h4>
              <p className="reports-kpi-value">{selected.length}</p>
            </div>
            <div className="reports-kpi-card reports-kpi--red">
              <h4>{t.cancellationRate}</h4>
              <p className="reports-kpi-value">
                {selected.length
                  ? `${((100 * selected.filter((o) => o.status.toUpperCase() === 'CANCELLED').length) / selected.length).toFixed(1)}%`
                  : '0.0%'}
              </p>
            </div>
            <div className="reports-kpi-card reports-kpi--purple">
              <h4>{t.avgProcessingTime}</h4>
              <p className="reports-kpi-value">
                {processing.length ? `${(sum(processing, (n) => n) / processing.length).toFixed(1)} d` : t.unavailable}
              </p>
            </div>
          </div>

          <div className="reports-charts-row">
            <div className="card reports-chart-card">
              <h3>{t.orderStatusBreakdown}</h3>
              <SvgPieChart
                rows={group(selected, (o) => o.status)}
                emptyText={t.noData}
                colorMap={STATUS_COLORS}
              />
            </div>
            <div className="card reports-chart-card">
              <h3>{t.ordersByPayment}</h3>
              <SvgBarChart rows={group(selected, method)} color="#3b82f6" emptyText={t.noData} />
            </div>
          </div>

          <div className="card" style={{ marginTop: 24 }}>
            <h3 style={{ marginTop: 0 }}>{t.topOrders}</h3>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    {orderColumns.map((col) => <th key={col}>{col}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {selected
                    .slice()
                    .sort((a, b) => b.total - a.total)
                    .slice(0, 20)
                    .map((o) => (
                      <tr key={o.id}>
                        <td><strong>{o.order_number}</strong></td>
                        <td>{o.customer_name}</td>
                        <td><span className={`admin-pill ${o.status}`}>{o.status}</span></td>
                        <td>{method(o)}</td>
                        <td>{money(o.total)}</td>
                        <td>{cairoDate(o.created_at)}</td>
                      </tr>
                    ))}
                  {selected.length === 0 && (
                    <tr><td colSpan={6} className="reports-no-data">{t.noData}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* TAB 3: PRODUCTS */}
      {tab === 'products' && (
        <>
          <div className="reports-tab-filters">
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">{t.allCategories}</option>
              {categories.map((val) => (
                <option key={val} value={val}>{val}</option>
              ))}
            </select>
          </div>

          <div className="card reports-chart-card" style={{ marginBottom: 24 }}>
            <h3>{t.productsByCategory}</h3>
            <SvgBarChart
              rows={group(productRows, (row) => row.product.categoryName?.en || 'Uncategorised')}
              color="#6366f1"
              emptyText={t.noData}
            />
          </div>

          <div className="reports-charts-row">
            <div className="card">
              <h3 style={{ marginTop: 0 }}>{t.bestSelling}</h3>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>{productColumns.map((c) => <th key={c}>{c}</th>)}</tr>
                  </thead>
                  <tbody>
                    {productRows
                      .filter((r) => r.quantity > 0)
                      .slice(0, 10)
                      .map((r) => (
                        <tr key={r.product.id}>
                          <td className="reports-product-cell">
                            {r.product.defaultImage && (
                              <img src={r.product.defaultImage} alt="" className="reports-product-thumb" />
                            )}
                            <span>{lang === 'ar' ? r.product.name.ar || r.product.name.en : r.product.name.en}</span>
                          </td>
                          <td>{r.quantity}</td>
                          <td>{money(r.revenue)}</td>
                        </tr>
                      ))}
                    {productRows.filter((r) => r.quantity > 0).length === 0 && (
                      <tr><td colSpan={3} className="reports-no-data">{t.noData}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <h3 style={{ marginTop: 0 }}>{t.worstSelling}</h3>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>{productColumns.map((c) => <th key={c}>{c}</th>)}</tr>
                  </thead>
                  <tbody>
                    {[...productRows]
                      .reverse()
                      .slice(0, 10)
                      .map((r) => (
                        <tr key={r.product.id}>
                          <td className="reports-product-cell">
                            {r.product.defaultImage && (
                              <img src={r.product.defaultImage} alt="" className="reports-product-thumb" />
                            )}
                            <span>{lang === 'ar' ? r.product.name.ar || r.product.name.en : r.product.name.en}</span>
                          </td>
                          <td>{r.quantity}</td>
                          <td>{money(r.revenue)}</td>
                        </tr>
                      ))}
                    {productRows.length === 0 && (
                      <tr><td colSpan={3} className="reports-no-data">{t.noData}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="reports-charts-row">
            <div className="card">
              <h3 style={{ marginTop: 0 }}>{t.lowStockAlerts}</h3>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr><th>Name</th><th>Stock</th><th>Price</th></tr>
                  </thead>
                  <tbody>
                    {productRows
                      .filter(({ product }) => product.stock <= 5)
                      .map(({ product }) => (
                        <tr key={product.id}>
                          <td>{lang === 'ar' ? product.name.ar || product.name.en : product.name.en}</td>
                          <td><span className="admin-chip amber">{product.stock}</span></td>
                          <td>{money(product.discountPrice ?? product.price)}</td>
                        </tr>
                      ))}
                    {productRows.filter(({ product }) => product.stock <= 5).length === 0 && (
                      <tr><td colSpan={3} className="reports-no-data">{t.noData}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <h3 style={{ marginTop: 0 }}>{t.topRated}</h3>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr><th>Name</th><th>Rating</th><th>Reviews</th></tr>
                  </thead>
                  <tbody>
                    {productRows
                      .map((r) => r.product)
                      .filter((p) => p.ratingCount > 0)
                      .sort((a, b) => (b.averageRating ?? 0) - (a.averageRating ?? 0))
                      .slice(0, 10)
                      .map((p) => (
                        <tr key={p.id}>
                          <td>{lang === 'ar' ? p.name.ar || p.name.en : p.name.en}</td>
                          <td>{p.averageRating ?? '—'}</td>
                          <td>{p.ratingCount}</td>
                        </tr>
                      ))}
                    {productRows.filter((r) => r.product.ratingCount > 0).length === 0 && (
                      <tr><td colSpan={3} className="reports-no-data">{t.noData}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}

      {/* TAB 4: CUSTOMERS */}
      {tab === 'customers' && (
        <>
          <div className="reports-kpi-grid">
            <div className="reports-kpi-card reports-kpi--green">
              <h4>{t.newCustomers}</h4>
              <p className="reports-kpi-value">{newCustomers.length}</p>
            </div>
            <div className="reports-kpi-card reports-kpi--blue">
              <h4>{t.repeatCustomers}</h4>
              <p className="reports-kpi-value">{customers.filter((r) => r.orders > 1).length}</p>
            </div>
            <div className="reports-kpi-card reports-kpi--purple">
              <h4>{t.avgLifetimeValue}</h4>
              <p className="reports-kpi-value">
                {money(customers.length ? sum(customers, (r) => r.total) / customers.length : 0)}
              </p>
            </div>
          </div>

          <div className="reports-charts-row">
            <div className="card reports-chart-card">
              <h3>{t.newCustomersOverTime}</h3>
              <SvgLineChart
                rows={group(newCustomers, (r) => r.first).sort()}
                color="#3b82f6"
                emptyText={t.noData}
              />
            </div>
            <div className="card reports-chart-card">
              <h3>{t.orderFrequency}</h3>
              <SvgBarChart
                rows={group(customers, (r) => `${r.orders}x`)}
                color="#8b5cf6"
                emptyText={t.noData}
              />
            </div>
          </div>

          <div className="card" style={{ marginTop: 24 }}>
            <h3 style={{ marginTop: 0 }}>{t.topCustomers}</h3>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>{t.tab_customers}</th>
                    <th>{t.email}</th>
                    <th>{t.totalSpent}</th>
                    <th>{t.ordersCount}</th>
                  </tr>
                </thead>
                <tbody>
                  {customerData.slice(0, 20).map((row, idx) => (
                    <tr key={idx}>
                      <td>{row[0]}</td>
                      <td>{row[1] || '—'}</td>
                      <td>{row[2]}</td>
                      <td>{row[3]}</td>
                    </tr>
                  ))}
                  {customerData.length === 0 && (
                    <tr><td colSpan={4} className="reports-no-data">{t.noData}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* TAB 5: COST TRACKING */}
      {tab === 'cost_tracking' && (
        <>
          <div className="reports-kpi-grid">
            <div className="reports-kpi-card reports-kpi--green">
              <h4>{t.totalRevenue}</h4>
              <p className="reports-kpi-value">{money(revenue)}</p>
            </div>
            <div className="reports-kpi-card reports-kpi--blue">
              <h4>{t.costOfGoods}</h4>
              <p className="reports-kpi-value">{costMetric(cogs)}</p>
            </div>
            <div className="reports-kpi-card reports-kpi--purple">
              <h4>{t.grossProfit}</h4>
              <p className="reports-kpi-value">{costMetric(gross)}</p>
            </div>
            <div className="reports-kpi-card reports-kpi--amber">
              <h4>{t.totalExpenses}</h4>
              <p className="reports-kpi-value">{costs ? money(spending) : '—'}</p>
              <p className="settings-hint">{expenseRows.length} {t.entries}</p>
            </div>
            <div className={`reports-kpi-card ${(net ?? 0) >= 0 ? 'reports-kpi--green' : 'reports-kpi--red'}`}>
              <h4>{t.netProfit}</h4>
              <p className="reports-kpi-value" style={{ color: net === undefined ? undefined : net >= 0 ? '#22c55e' : '#ef4444' }}>
                {costMetric(net)}
              </p>
            </div>
            <div className="reports-kpi-card reports-kpi--blue">
              <h4>{t.profitMargin}</h4>
              <p className="reports-kpi-value">
                {net !== undefined && revenue ? `${((100 * net) / revenue).toFixed(1)}%` : t.unavailable}
              </p>
            </div>
          </div>

          <div className="card" style={{ marginBottom: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>{t.addExpense}</h3>
              <button type="button" className="button secondary" onClick={() => setShowAddExpense((v) => !v)}>
                {showAddExpense ? t.cancel : t.add}
              </button>
            </div>
            {showAddExpense && (
              <form className="admin-report-controls" style={{ marginTop: 14, marginBottom: 0 }} onSubmit={addExpense}>
                <label>
                  Date
                  <input name="date" type="date" required defaultValue={cairoDate(Date.now())} className="admin-input" />
                </label>
                <label>
                  Category
                  <input name="category" required maxLength={60} className="admin-input" />
                </label>
                <label>
                  Amount (EGP)
                  <input name="amount" type="number" required min="0.01" step="0.01" className="admin-input" />
                </label>
                <button className="button primary" disabled={saving || !costs}>{t.add}</button>
              </form>
            )}
          </div>

          <form className="card admin-report-controls" onSubmit={saveUnitCost}>
            <h3 style={{ margin: 0, flexBasis: '100%' }}>{t.unitCostTitle}</h3>
            <label>
              Product
              <select name="productId" className="admin-input" required>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>{product.name.en}</option>
                ))}
              </select>
            </label>
            <label>
              Cost per item (EGP)
              <input name="amount" type="number" required min="0" step="0.01" className="admin-input" />
            </label>
            <button className="button primary" disabled={saving || !costs || !products.length}>{t.saveUnitCost}</button>
          </form>

          {notice && <p role="status" className="admin-chip green">{notice}</p>}

          <div className="reports-charts-row">
            <div className="card reports-chart-card">
              <h3>{t.expensesByCategory}</h3>
              <HorizontalBars
                rows={group(expenseRows, (e) => e.category, (e) => e.amount)}
                color="#f59e0b"
                formatVal={money}
                emptyText={t.noData}
              />
            </div>
            <div className="card reports-chart-card">
              <h3>{t.expensesOverTime}</h3>
              <SvgBarChart
                rows={group(expenseRows, (e) => e.date, (e) => e.amount).sort()}
                color="#ef4444"
                emptyText={t.noData}
              />
            </div>
          </div>

          <div className="card" style={{ marginTop: 24 }}>
            <h3 style={{ marginTop: 0 }}>{t.productBreakdown}</h3>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Selling Price</th>
                    <th>Cost/Item</th>
                    <th>Qty Sold</th>
                    <th>COGS</th>
                    <th>Extra Expenses</th>
                    <th>Total Cost</th>
                    <th>Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {productRows
                    .filter((row) => row.quantity)
                    .map((row) => {
                      const unit = unitCosts[row.product.id];
                      const total = unit === undefined ? '—' : money(row.quantity * unit);
                      return (
                        <tr key={row.product.id}>
                          <td>{row.product.name.en}</td>
                          <td>{money(row.product.discountPrice ?? row.product.price)}</td>
                          <td>{unit === undefined ? '—' : money(unit)}</td>
                          <td>{row.quantity}</td>
                          <td>{total}</td>
                          <td>—</td>
                          <td>{total}</td>
                          <td>{money(row.revenue)}</td>
                        </tr>
                      );
                    })}
                  {productRows.filter((row) => row.quantity).length === 0 && (
                    <tr><td colSpan={8} className="reports-no-data">{t.noData}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
