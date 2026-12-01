import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Store as StoreIcon } from 'lucide-react';

const path = '/admin/tenants';
const endpoint = '/api/admin/tenants';
const suffix = '.nisamodestwear.store';

type Store = {
  id: string;
  subdomain: string;
  name: string;
  description: string;
  status: string;
  interval: string;
  start: string;
  end: string;
  expired?: boolean;
  plan?: string;
};

type Props = {
  apiFetch: (url: string, options?: RequestInit) => Promise<{ success: boolean; data?: Store[]; message?: string }>;
};

const blank: Store = {
  id: '',
  subdomain: '',
  name: '',
  description: '',
  status: 'Active',
  interval: 'Monthly',
  start: '',
  end: '',
};

const statusOf = (row: Store) => (row.expired ? 'Suspended' : row.status);

const COPY = {
  en: {
    title: 'Stores',
    subtitle: 'Each store has its own subdomain. Add or edit a store to manage status and subscription.',
    newStore: 'New store',
    editStore: 'Edit store',
    backStores: '← Back to stores',
    editSubtitle: 'Update store name, status, and subscription.',
    createSubtitle: 'Add a store. Each store has its own subdomain and will be available at the URL below once DNS is configured.',
    basicInfo: 'Basic info',
    search: 'Search',
    allStatuses: 'All statuses',
    active: 'Active',
    suspended: 'Suspended',
    trial: 'Trial',
    exportBtn: 'Export',
    importBtn: 'Import',
    selectedCount: (n: number) => `${n} selected`,
    resumeStore: 'Resume store',
    pauseStore: 'Pause store',
    deleteSelected: 'Delete selected',
    clearSelection: 'Clear selection',
    confirmDeleteMsg: 'Delete the selected store records?',
    confirmDeletion: 'Confirm deletion',
    cancel: 'Cancel',
    subdomain: 'Subdomain',
    storeName: 'Store name',
    plan: 'Plan',
    storeUrl: 'Store URL',
    subscription: 'Subscription',
    interval: 'Interval',
    status: 'Status',
    actions: 'Actions',
    edit: 'Edit',
    renew: 'Renew subscription',
    cancelStore: 'Cancel store (no longer rent)',
    monthly: 'Monthly',
    yearly: 'Yearly',
    description: 'Description',
    billingInterval: 'Billing interval',
    intervalHint: 'Used when you click Renew to extend by one period.',
    startDate: 'Subscription start date',
    endDate: 'Subscription end date',
    endHint: 'When the end date passes, the store is auto-paused. Use Renew to start a new period, or set new dates and save.',
    storeUrlAfter: 'Store will be available at',
    save: 'Save',
    create: 'Create store',
    saving: 'Saving…',
    noStores: 'No stores yet',
    noStoresDesc: 'Add a store to get a subdomain (e.g. www.nisamodestwear.store). The store will be available as soon as DNS is configured.',
    noMatches: 'No matching stores.',
    loading: 'Loading stores…',
    daysLeft: (n: number) => `${n} days left`,
    expired: 'Expired',
  },
  ar: {
    title: 'المتاجر',
    subtitle: 'لكل متجر نطاق فرعي خاص به. أضف متجرًا أو عدّله لإدارة الحالة والاشتراك.',
    newStore: 'متجر جديد',
    editStore: 'تعديل المتجر',
    backStores: '→ العودة إلى المتاجر',
    editSubtitle: 'تحديث اسم المتجر والحالة والاشتراك.',
    createSubtitle: 'أضف متجرًا بنطاق فرعي خاص وسيكون متاحًا على الرابط أدناه.',
    basicInfo: 'المعلومات الأساسية',
    search: 'بحث',
    allStatuses: 'كل الحالات',
    active: 'نشط',
    suspended: 'موقوف',
    trial: 'تجريبي',
    exportBtn: 'تصدير',
    importBtn: 'استيراد',
    selectedCount: (n: number) => `${n} محدد`,
    resumeStore: 'استئناف المتجر',
    pauseStore: 'إيقاف المتجر',
    deleteSelected: 'حذف المحدد',
    clearSelection: 'مسح التحديد',
    confirmDeleteMsg: 'حذف سجلات المتاجر المحددة؟',
    confirmDeletion: 'تأكيد الحذف',
    cancel: 'إلغاء',
    subdomain: 'النطاق الفرعي',
    storeName: 'اسم المتجر',
    plan: 'الخطة',
    storeUrl: 'رابط المتجر',
    subscription: 'الاشتراك',
    interval: 'الفترة',
    status: 'الحالة',
    actions: 'الإجراءات',
    edit: 'تعديل',
    renew: 'تجديد الاشتراك',
    cancelStore: 'إلغاء المتجر',
    monthly: 'شهري',
    yearly: 'سنوي',
    description: 'الوصف',
    billingInterval: 'دورة الفوترة',
    intervalHint: 'تُستخدم عند الضغط على تجديد الاشتراك لتمديده فترة واحدة.',
    startDate: 'تاريخ بدء الاشتراك',
    endDate: 'تاريخ انتهاء الاشتراك',
    endHint: 'عند انتهاء التاريخ يتم إيقاف المتجر تلقائيًا.',
    storeUrlAfter: 'سيكون المتجر متاحًا على',
    save: 'حفظ',
    create: 'إنشاء متجر',
    saving: 'جاري الحفظ…',
    noStores: 'لا توجد متاجر بعد',
    noStoresDesc: 'أضف متجرًا للحصول على نطاق فرعي خاص.',
    noMatches: 'لا توجد متاجر مطابقة.',
    loading: 'جاري تحميل المتاجر…',
    daysLeft: (n: number) => `متبقي ${n} يوم`,
    expired: 'منتهي',
  },
} as const;

export function StoresAdmin({ apiFetch }: Props) {
  const [lang, setLang] = useState<'en' | 'ar'>(() =>
    localStorage.getItem('nisa_admin_language') === 'ar' ? 'ar' : 'en'
  );
  const [rows, setRows] = useState<Store[]>();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<Store | null>(
    window.location.pathname === `${path}/new` ? blank : null
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState(false);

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
    const controller = new AbortController();
    apiFetch(endpoint, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.success && result.data) {
          setRows(result.data);
          const id = window.location.pathname.match(/^\/admin\/tenants\/([^/]+)\/edit$/)?.[1];
          if (id) setEditing(result.data.find((row) => row.id === id) ?? null);
        } else {
          setNotice(result.message || 'Could not load stores.');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setNotice('Could not load stores.');
      });
    return () => controller.abort();
  }, [apiFetch]);

  const t = COPY[lang];

  function edit(row: Store | null) {
    setEditing(row);
    setNotice('');
    window.history.replaceState(null, '', row ? `${path}${row.id ? `/${row.id}/edit` : '/new'}` : path);
  }

  async function save(action: string, data: object) {
    setBusy(true);
    setNotice('');
    try {
      const result = await apiFetch(endpoint, { method: 'POST', body: JSON.stringify({ action, ...data }) });
      if (!result.success || !result.data) throw new Error(result.message || 'Could not save stores.');
      setRows(result.data);
      setSelected([]);
      setConfirm(false);
      if (action === 'save' || action === 'delete') edit(null);
      setNotice('Stores updated.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not save stores.');
    } finally {
      setBusy(false);
    }
  }

  const visible = (rows ?? []).filter(
    (row) =>
      (!status || statusOf(row) === status) &&
      `${row.name} ${row.subdomain}`.toLowerCase().includes(query.trim().toLowerCase())
  );
  const allSelected = visible.length > 0 && visible.every((row) => selected.includes(row.id));
  const url = (row: Store) =>
    row.id === 'main' ? `${window.location.origin}/ar` : `https://${row.subdomain}${suffix}`;

  function subscriptionBadge(row: Store) {
    if (row.expired) return { text: t.expired, cls: 'badge' };
    if (!row.start && !row.end) return { text: '—', cls: '' };
    if (row.end) {
      const daysLeft = Math.ceil((Date.parse(`${row.end}T00:00:00Z`) - Date.now()) / 86_400_000);
      if (daysLeft >= 0 && daysLeft <= 7) {
        return { text: `${row.start || '—'} – ${row.end} (${t.daysLeft(daysLeft)})`, cls: 'admin-chip amber' };
      }
    }
    return { text: `${row.start || '—'} – ${row.end || '—'}`, cls: '' };
  }

  function exportStores() {
    const objectUrl = URL.createObjectURL(
      new Blob([JSON.stringify(visible, null, 2)], { type: 'application/json' })
    );
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = 'stores.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  if (editing) {
    const isEdit = Boolean(editing.id);
    return (
      <div className="dashboard-overview">
        <button
          type="button"
          className="button secondary"
          style={{ marginBottom: 16 }}
          onClick={() => edit(null)}
        >
          {t.backStores}
        </button>
        <h1 className="admin-page-title">{isEdit ? t.editStore : t.newStore}</h1>
        <p style={{ color: '#64748b', marginTop: 6, marginBottom: 20 }}>
          {isEdit ? t.editSubtitle : t.createSubtitle}
        </p>

        {notice && (
          <div className="admin-card" role="alert" style={{ color: '#b91c1c', marginBottom: 16 }}>
            {notice}
          </div>
        )}

        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void save('save', { records: [editing] });
          }}
        >
          <section className="card">
            <h2 style={{ marginTop: 0, fontSize: 16 }}>{t.basicInfo}</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
              {!isEdit ? (
                <div>
                  <label htmlFor="store-subdomain" style={{ display: 'block', fontWeight: 600, marginBottom: 6 }}>
                    {t.subdomain} *
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <input
                      id="store-subdomain"
                      className="admin-input"
                      style={{ maxWidth: 200 }}
                      type="text"
                      required
                      maxLength={63}
                      pattern="[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9]))*"
                      value={editing.subdomain}
                      onChange={(e) =>
                        setEditing({ ...editing, subdomain: e.target.value.replace(/\s/g, '').toLowerCase() })
                      }
                      placeholder="e.g. store1"
                    />
                    <span style={{ color: '#64748b' }}>{suffix}</span>
                  </div>
                  <p className="settings-hint">
                    {t.storeUrlAfter}:{' '}
                    <strong>
                      {editing.subdomain ? `https://${editing.subdomain}${suffix}` : `https://___${suffix}`}
                    </strong>
                  </p>
                </div>
              ) : (
                <div>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: 6 }}>{t.subdomain}</label>
                  <p style={{ margin: '8px 0 0' }}>
                    <code>{editing.subdomain}</code> — {url(editing)}
                  </p>
                </div>
              )}

              <div>
                <label htmlFor="store-name" style={{ display: 'block', fontWeight: 600, marginBottom: 6 }}>
                  {t.storeName} *
                </label>
                <input
                  id="store-name"
                  className="admin-input"
                  type="text"
                  required
                  maxLength={100}
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="My Store"
                />
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="store-description" style={{ display: 'block', fontWeight: 600, marginBottom: 6 }}>
                  {t.description}
                </label>
                <textarea
                  id="store-description"
                  className="admin-input"
                  rows={2}
                  maxLength={1000}
                  value={editing.description}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                />
              </div>

              <div>
                <label htmlFor="store-status" style={{ display: 'block', fontWeight: 600, marginBottom: 6 }}>
                  {t.status}
                </label>
                <select
                  id="store-status"
                  className="admin-select"
                  value={editing.status}
                  onChange={(e) => setEditing({ ...editing, status: e.target.value })}
                >
                  <option value="Active">{t.active}</option>
                  <option value="Suspended">{t.suspended}</option>
                  <option value="Trial">{t.trial}</option>
                </select>
              </div>

              <div>
                <label htmlFor="store-interval" style={{ display: 'block', fontWeight: 600, marginBottom: 6 }}>
                  {t.billingInterval}
                </label>
                <select
                  id="store-interval"
                  className="admin-select"
                  value={editing.interval}
                  onChange={(e) => setEditing({ ...editing, interval: e.target.value })}
                >
                  <option value="Monthly">{t.monthly}</option>
                  <option value="Yearly">{t.yearly}</option>
                </select>
                <p className="settings-hint">{t.intervalHint}</p>
              </div>

              <div>
                <label htmlFor="store-start" style={{ display: 'block', fontWeight: 600, marginBottom: 6 }}>
                  {t.startDate}
                </label>
                <input
                  id="store-start"
                  className="admin-input"
                  type="date"
                  value={editing.start}
                  max={editing.end || undefined}
                  onChange={(e) => setEditing({ ...editing, start: e.target.value })}
                />
              </div>

              <div>
                <label htmlFor="store-end" style={{ display: 'block', fontWeight: 600, marginBottom: 6 }}>
                  {t.endDate}
                </label>
                <input
                  id="store-end"
                  className="admin-input"
                  type="date"
                  value={editing.end}
                  min={editing.start || undefined}
                  onChange={(e) => setEditing({ ...editing, end: e.target.value })}
                />
                <p className="settings-hint">{t.endHint}</p>
              </div>
            </div>
          </section>

          <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
            <button type="submit" className="button primary" disabled={busy || (!isEdit && !editing.subdomain.trim())}>
              {busy ? t.saving : isEdit ? t.save : t.create}
            </button>
            <button type="button" className="button secondary" disabled={busy} onClick={() => edit(null)}>
              {t.cancel}
            </button>
            {isEdit && editing.id !== 'main' && (
              <button
                type="button"
                className="button secondary"
                style={{ color: '#b91c1c', borderColor: '#fecaca', background: '#fee2e2' }}
                disabled={busy}
                onClick={() => void save('delete', { ids: [editing.id] })}
              >
                {t.cancelStore}
              </button>
            )}
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="dashboard-overview">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 20,
        }}
      >
        <div>
          <h1 className="admin-page-title">{t.title}</h1>
          <p style={{ margin: '6px 0 0', color: '#64748b' }}>{t.subtitle}</p>
        </div>
        <button type="button" className="button primary" onClick={() => edit(blank)} disabled={!rows || busy}>
          <Plus size={16} />
          {t.newStore}
        </button>
      </div>

      <div className="card">
        {/* Filters */}
        <div className="filters" style={{ marginBottom: 12 }}>
          <input
            type="search"
            className="admin-input"
            placeholder={t.search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ maxWidth: 220 }}
          />
          <select className="admin-select" style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t.allStatuses}</option>
            <option value="Active">{t.active}</option>
            <option value="Suspended">{t.suspended}</option>
            <option value="Trial">{t.trial}</option>
          </select>
          <button type="button" className="button secondary" onClick={exportStores} disabled={!visible.length}>
            {t.exportBtn}
          </button>
          <label className="button secondary" style={{ marginBottom: 0 }}>
            {t.importBtn}
            <input
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              disabled={!rows || busy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  if (file.size > 500_000) throw new Error();
                  await save('import', { records: JSON.parse(await file.text()) });
                } catch {
                  setNotice('Choose a valid stores JSON file.');
                }
              }}
            />
          </label>
        </div>

        {/* Bulk actions */}
        {visible.length > 0 && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12, alignItems: 'center' }}>
            <span style={{ fontSize: 13, color: '#64748b' }}>{t.selectedCount(selected.length)}</span>
            <button
              type="button"
              className="button secondary"
              disabled={busy || !selected.length}
              onClick={() => void save('resume', { ids: selected })}
            >
              {t.resumeStore}
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={busy || !selected.length}
              onClick={() => void save('pause', { ids: selected })}
            >
              {t.pauseStore}
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={busy || !selected.length || selected.includes('main')}
              onClick={() => setConfirm(true)}
            >
              {t.deleteSelected}
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={!selected.length || busy}
              onClick={() => {
                setSelected([]);
                setConfirm(false);
              }}
            >
              {t.clearSelection}
            </button>
          </div>
        )}

        {confirm && (
          <div
            className="filters"
            role="group"
            aria-label="Confirm deletion"
            style={{ background: '#fef2f2', borderColor: '#fecaca' }}
          >
            <span style={{ color: '#991b1b', fontWeight: 600 }}>{t.confirmDeleteMsg}</span>
            <button
              type="button"
              className="button primary"
              style={{ background: '#dc2626' }}
              disabled={busy}
              onClick={() => void save('delete', { ids: selected })}
            >
              {t.confirmDeletion}
            </button>
            <button type="button" className="button secondary" onClick={() => setConfirm(false)}>
              {t.cancel}
            </button>
          </div>
        )}

        {notice && (
          <p role="status" className="admin-chip" style={{ marginBottom: 12 }}>
            {notice}
          </p>
        )}

        {visible.length > 0 ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select all visible rows"
                      checked={allSelected}
                      disabled={!visible.length || busy}
                      onChange={() => {
                        setConfirm(false);
                        setSelected((ids) =>
                          allSelected
                            ? ids.filter((id) => !visible.some((row) => row.id === id))
                            : [...new Set([...ids, ...visible.map((row) => row.id)])]
                        );
                      }}
                    />
                  </th>
                  <th>{t.subdomain}</th>
                  <th>{t.storeName}</th>
                  <th>{t.plan}</th>
                  <th>{t.storeUrl}</th>
                  <th>{t.subscription}</th>
                  <th>{t.interval}</th>
                  <th>{t.status}</th>
                  <th>{t.actions}</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => {
                  const sub = subscriptionBadge(row);
                  const st = statusOf(row);
                  return (
                    <tr key={row.id}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Select ${row.name}`}
                          disabled={busy}
                          checked={selected.includes(row.id)}
                          onChange={() => {
                            setConfirm(false);
                            setSelected((ids) =>
                              ids.includes(row.id) ? ids.filter((id) => id !== row.id) : [...ids, row.id]
                            );
                          }}
                        />
                      </td>
                      <td><code>{row.subdomain}</code></td>
                      <td><strong>{row.name}</strong></td>
                      <td><span className="badge">{row.plan || 'Default'}</span></td>
                      <td>
                        <a href={url(row)} target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb' }}>
                          {url(row)}
                        </a>
                      </td>
                      <td>
                        <span className={sub.cls}>{sub.text}</span>
                      </td>
                      <td style={{ color: '#64748b' }}>
                        {row.interval === 'Yearly' ? t.yearly : row.interval === 'Monthly' ? t.monthly : '—'}
                      </td>
                      <td>
                        <span className={`badge ${st === 'Active' ? 'badge-success' : ''}`} style={st !== 'Active' ? { background: '#f1f5f9', color: '#475569' } : undefined}>
                          {st === 'Active' ? t.active : st === 'Suspended' ? t.suspended : t.trial}
                        </span>
                      </td>
                      <td>
                        <details>
                          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{t.actions}</summary>
                          <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
                            <button type="button" className="button small secondary" disabled={busy} onClick={() => edit(row)}>
                              {t.edit}
                            </button>
                            <button
                              type="button"
                              className="button small secondary"
                              disabled={busy}
                              onClick={() => void save('renew', { ids: [row.id] })}
                            >
                              {t.renew}
                            </button>
                            <button
                              type="button"
                              className="button small secondary"
                              disabled={busy || row.expired}
                              onClick={() => void save(st === 'Suspended' ? 'resume' : 'pause', { ids: [row.id] })}
                            >
                              {st === 'Suspended' ? t.resumeStore : t.pauseStore}
                            </button>
                            {row.id !== 'main' && (
                              <button
                                type="button"
                                className="button small secondary"
                                style={{ color: '#b91c1c' }}
                                disabled={busy}
                                onClick={() => void save('delete', { ids: [row.id] })}
                              >
                                {t.cancelStore}
                              </button>
                            )}
                          </div>
                        </details>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '40px 16px', color: '#64748b' }}>
            <StoreIcon size={36} style={{ opacity: 0.5, marginBottom: 8 }} />
            <h3 style={{ margin: '0 0 6px', color: '#0f172a' }}>{rows ? t.noMatches : t.noStores}</h3>
            <p style={{ margin: '0 0 16px' }}>{rows ? '' : t.noStoresDesc}</p>
            <button type="button" className="button primary" onClick={() => edit(blank)} disabled={!rows || busy}>
              {t.newStore}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
