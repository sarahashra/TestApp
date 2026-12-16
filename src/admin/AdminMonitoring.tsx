import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { cairoDate, exportRows } from './report-tools';

type MonitoringType = 'user-issues' | 'admin-activities';
interface Entry {
  id: string;
  createdAt: string;
  path: string;
  method: string;
  actor?: string;
  actorId?: string | number;
  action?: string;
  kind?: string;
  statusCode?: number;
  count?: number;
  source?: string;
  message?: string;
}

interface Props {
  type: MonitoringType;
  apiFetch: (url: string, options?: RequestInit) => Promise<{ success: boolean; data?: { entries: Entry[] } }>;
}

const size = 25;
const initialFilters = { path: '', actor: '', status: '', from: '', to: '', source: '', method: '', action: '' };
const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const actions = ['View', 'Create', 'Update', 'Delete', 'Login', 'Logout', 'Custom'];
const getAction = (entry: Entry) =>
  entry.action || ({ POST: 'Create', PUT: 'Update', PATCH: 'Update', DELETE: 'Delete' } as Record<string, string>)[entry.method] || 'Custom';
const activityColumns = ['When', 'Name', 'Actor', 'Summary', 'Action', 'Method', 'Path', 'Target', 'Status'];

const ISSUE_COPY = {
  en: {
    subtitle: 'Grouped API and client errors from the storefront and admin dashboard.',
    affectedUsers24h: 'Affected users (24h)',
    topApi: 'Top failing API',
    errors24h: 'Errors (last 24h)',
    filterEndpoint: 'Endpoint contains',
    filterUser: 'User ID',
    filterStatus: 'HTTP status',
    filterFrom: 'From',
    filterTo: 'To',
    filterSource: 'Source',
    sourceAll: 'All sources',
    sourceStore: 'Storefront',
    sourceAdmin: 'Admin',
    apply: 'Apply',
    colEndpoint: 'API / path',
    colMessage: 'Message',
    colStatus: 'Status',
    colUser: 'User',
    colLastSeen: 'Last seen',
    colCount: 'Count',
    colSource: 'Source',
    empty: 'No errors in this range.',
    prev: 'Previous',
    next: 'Next',
    page: 'Page',
    of: 'of',
    detailTitle: 'Error details',
    method: 'Method',
    kind: 'Kind',
    loadFailed: 'Could not load this log.',
  },
  ar: {
    subtitle: 'أخطاء الواجهة البرمجية والعميل المجمعة من المتجر ولوحة التحكم.',
    affectedUsers24h: 'المستخدمون المتأثرون (24 ساعة)',
    topApi: 'أكثر API تعطلًا',
    errors24h: 'الأخطاء (آخر 24 ساعة)',
    filterEndpoint: 'المسار يحتوي على',
    filterUser: 'معرف المستخدم',
    filterStatus: 'حالة HTTP',
    filterFrom: 'من',
    filterTo: 'إلى',
    filterSource: 'المصدر',
    sourceAll: 'كل المصادر',
    sourceStore: 'المتجر',
    sourceAdmin: 'لوحة التحكم',
    apply: 'تطبيق',
    colEndpoint: 'المسار / API',
    colMessage: 'الرسالة',
    colStatus: 'الحالة',
    colUser: 'المستخدم',
    colLastSeen: 'آخر ظهور',
    colCount: 'العدد',
    colSource: 'المصدر',
    empty: 'لا توجد أخطاء في هذا النطاق.',
    prev: 'السابق',
    next: 'التالي',
    page: 'صفحة',
    of: 'من',
    detailTitle: 'تفاصيل الخطأ',
    method: 'الطريقة',
    kind: 'النوع',
    loadFailed: 'تعذر تحميل هذا السجل.',
  },
} as const;

export function AdminMonitoring({ type, apiFetch }: Props) {
  const [lang, setLang] = useState<'en' | 'ar'>(() =>
    localStorage.getItem('nisa_admin_language') === 'ar' ? 'ar' : 'en'
  );
  const [entries, setEntries] = useState<Entry[]>();
  const [error, setError] = useState(false);
  const [filters, setFilters] = useState(initialFilters);
  const [applied, setApplied] = useState(initialFilters);
  const [refresh, setRefresh] = useState(0);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [activeIssue, setActiveIssue] = useState<Entry | null>(null);
  const activity = type === 'admin-activities';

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
    setError(false);
    apiFetch('/api/admin/monitoring/' + type, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.success && result.data) setEntries(result.data.entries);
        else setError(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [apiFetch, type, refresh]);

  function apply(event: FormEvent) {
    event.preventDefault();
    setApplied(filters);
    setPage(1);
    setSelected([]);
    setRefresh((count) => count + 1);
  }

  function textFilter(key: 'path' | 'actor' | 'status' | 'from' | 'to', label: string, inputType = 'text') {
    return (
      <label>
        {label}
        <input
          className="admin-input"
          type={inputType}
          value={filters[key]}
          onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}
        />
      </label>
    );
  }

  function selectFilter(key: 'source' | 'method' | 'action', label: string, options: string[]) {
    return (
      <label>
        {label}
        <select
          className="admin-input"
          value={filters[key]}
          onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}
        >
          <option value="">{key === 'source' ? 'All sources' : 'All'}</option>
          {options.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </label>
    );
  }

  const rows = (entries ?? []).filter((entry) => {
    const ts = Date.parse(entry.createdAt);
    const day = cairoDate(entry.createdAt);
    const pathQuery = applied.path.trim().toLowerCase().replace(/^\/api\//, '').replace(/^\//, '');
    const fromOk = !applied.from || (applied.from.includes('T') ? ts >= Date.parse(applied.from) : day >= applied.from);
    const toOk = !applied.to || (applied.to.includes('T') ? ts <= Date.parse(applied.to) : day <= applied.to);
    return (
      entry.path.toLowerCase().includes(pathQuery) &&
      (!applied.actor || String(entry.actorId ?? '') === applied.actor.trim()) &&
      (!applied.status || String(entry.statusCode) === applied.status.trim()) &&
      fromOk &&
      toOk &&
      (!applied.source || (entry.source || 'Storefront').toLowerCase() === applied.source.toLowerCase()) &&
      (!applied.method || entry.method === applied.method) &&
      (!applied.action || getAction(entry) === applied.action)
    );
  });

  const stats24h = useMemo(() => {
    const cutoff = Date.now() - 86_400_000;
    const recent = (entries ?? []).filter((e) => Date.parse(e.createdAt) >= cutoff);
    const actors = new Set(recent.map((e) => e.actorId).filter((id) => id !== undefined && id !== ''));
    const byPath = new Map<string, number>();
    let totalCount = 0;
    for (const e of recent) {
      const c = e.count ?? 1;
      totalCount += c;
      const key = e.path || e.message || '—';
      byPath.set(key, (byPath.get(key) ?? 0) + c);
    }
    const top = [...byPath.entries()].sort((a, b) => b[1] - a[1])[0];
    return {
      affectedUsers: actors.size,
      topEndpoint: top?.[0] ?? '—',
      topCount: top?.[1] ?? 0,
      errorsLast24h: totalCount,
    };
  }, [entries]);

  const pages = Math.max(1, Math.ceil(rows.length / size));
  const currentPage = Math.min(page, pages);
  const visible = rows.slice((currentPage - 1) * size, currentPage * size);
  const allSelected = visible.length > 0 && visible.every((entry) => selected.includes(entry.id));

  if (!activity) {
    const t = ISSUE_COPY[lang];
    return (
      <div className="dashboard-overview">
        <p style={{ marginTop: 0, color: '#5f6d7a' }}>{t.subtitle}</p>
        {error && (
          <div className="admin-card" role="alert" style={{ color: '#b91c1c', marginBottom: 16 }}>
            {t.loadFailed}
          </div>
        )}

        {/* 24h Summary Card */}
        <div
          className="card"
          style={{
            marginBottom: 16,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
            gap: 12,
          }}
        >
          <div>
            <div style={{ color: '#5f6d7a', fontSize: 13 }}>{t.affectedUsers24h}</div>
            <strong style={{ fontSize: '1.4rem' }}>{entries ? stats24h.affectedUsers : '—'}</strong>
          </div>
          <div>
            <div style={{ color: '#5f6d7a', fontSize: 13 }}>{t.topApi}</div>
            <strong style={{ wordBreak: 'break-all' }}>
              {entries ? stats24h.topEndpoint.slice(0, 40) : '—'}
            </strong>
            <div style={{ color: '#5f6d7a', fontSize: 12 }}>{entries ? `${stats24h.topCount}×` : ''}</div>
          </div>
          <div>
            <div style={{ color: '#5f6d7a', fontSize: 13 }}>{t.errors24h}</div>
            <strong style={{ fontSize: '1.4rem' }}>{entries ? stats24h.errorsLast24h : '—'}</strong>
          </div>
        </div>

        {/* Filters Card */}
        <form className="card" style={{ marginBottom: 16 }} onSubmit={apply}>
          <div className="filters" style={{ marginBottom: 0, background: 'transparent', border: 0, padding: 0, alignItems: 'flex-end' }}>
            <label>
              <span style={{ display: 'block', fontSize: 12, color: '#5f6d7a', marginBottom: 4 }}>{t.filterEndpoint}</span>
              <input
                className="admin-input"
                value={filters.path}
                onChange={(e) => setFilters({ ...filters, path: e.target.value })}
                placeholder="/api/..."
              />
            </label>
            <label>
              <span style={{ display: 'block', fontSize: 12, color: '#5f6d7a', marginBottom: 4 }}>{t.filterUser}</span>
              <input
                className="admin-input"
                value={filters.actor}
                onChange={(e) => setFilters({ ...filters, actor: e.target.value })}
              />
            </label>
            <label>
              <span style={{ display: 'block', fontSize: 12, color: '#5f6d7a', marginBottom: 4 }}>{t.filterStatus}</span>
              <input
                className="admin-input"
                value={filters.status}
                onChange={(e) => setFilters({ ...filters, status: e.target.value })}
                placeholder="500"
                style={{ width: 90 }}
              />
            </label>
            <label>
              <span style={{ display: 'block', fontSize: 12, color: '#5f6d7a', marginBottom: 4 }}>{t.filterFrom}</span>
              <input
                className="admin-input"
                type="datetime-local"
                value={filters.from}
                onChange={(e) => setFilters({ ...filters, from: e.target.value })}
              />
            </label>
            <label>
              <span style={{ display: 'block', fontSize: 12, color: '#5f6d7a', marginBottom: 4 }}>{t.filterTo}</span>
              <input
                className="admin-input"
                type="datetime-local"
                value={filters.to}
                onChange={(e) => setFilters({ ...filters, to: e.target.value })}
              />
            </label>
            <label>
              <span style={{ display: 'block', fontSize: 12, color: '#5f6d7a', marginBottom: 4 }}>{t.filterSource}</span>
              <select
                className="admin-select"
                value={filters.source}
                onChange={(e) => setFilters({ ...filters, source: e.target.value })}
              >
                <option value="">{t.sourceAll}</option>
                <option value="Storefront">{t.sourceStore}</option>
                <option value="Admin">{t.sourceAdmin}</option>
              </select>
            </label>
            <button type="submit" className="button secondary">
              {t.apply}
            </button>
          </div>
        </form>

        {/* Table Card */}
        <div className="card">
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t.colEndpoint}</th>
                  <th>{t.colMessage}</th>
                  <th>{t.colStatus}</th>
                  <th>{t.colUser}</th>
                  <th>{t.colLastSeen}</th>
                  <th>{t.colCount}</th>
                  <th>{t.colSource}</th>
                </tr>
              </thead>
              <tbody>
                {!entries && !error && (
                  <tr><td colSpan={7} style={{ color: '#5f6d7a' }}>Loading…</td></tr>
                )}
                {entries && visible.length === 0 && (
                  <tr><td colSpan={7} style={{ color: '#5f6d7a' }}>{t.empty}</td></tr>
                )}
                {visible.map((entry) => (
                  <tr
                    key={entry.id}
                    tabIndex={0}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setActiveIssue(entry)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveIssue(entry);
                      }
                    }}
                  >
                    <td style={{ maxWidth: 220, wordBreak: 'break-all', fontFamily: 'monospace' }}>
                      {entry.path || '—'}
                    </td>
                    <td style={{ maxWidth: 280, wordBreak: 'break-word' }}>
                      {entry.message || entry.kind || '—'}
                    </td>
                    <td>{entry.statusCode ?? '—'}</td>
                    <td style={{ maxWidth: 120, wordBreak: 'break-all' }}>{entry.actorId ?? '—'}</td>
                    <td>{new Date(entry.createdAt).toLocaleString()}</td>
                    <td>{entry.count ?? 1}</td>
                    <td>{entry.source || 'Storefront'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center' }}>
            <button
              type="button"
              className="button secondary"
              disabled={currentPage <= 1}
              onClick={() => setPage(currentPage - 1)}
            >
              {t.prev}
            </button>
            <span style={{ color: '#5f6d7a', fontSize: 13 }}>
              {t.page} {currentPage} {t.of} {pages}
            </span>
            <button
              type="button"
              className="button secondary"
              disabled={currentPage >= pages}
              onClick={() => setPage(currentPage + 1)}
            >
              {t.next}
            </button>
          </div>
        </div>

        {/* Detail Drawer */}
        {activeIssue && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 100,
              background: 'rgba(32, 69, 102, 0.45)',
              display: 'flex',
              justifyContent: 'flex-end',
            }}
            onClick={() => setActiveIssue(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              style={{
                width: 'min(440px, 95vw)',
                height: '100%',
                background: '#fff',
                padding: 24,
                overflowY: 'auto',
                boxShadow: '-8px 0 24px rgba(32, 69, 102, 0.14)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h3 style={{ margin: 0 }}>{t.detailTitle}</h3>
                <button type="button" className="admin-icon-button" aria-label="Close" onClick={() => setActiveIssue(null)}>
                  <X size={18} />
                </button>
              </div>
              <dl style={{ display: 'grid', gap: 10, margin: 0, fontSize: 14 }}>
                {[
                  [t.colEndpoint, activeIssue.path || '—'],
                  [t.method, activeIssue.method || '—'],
                  [t.colStatus, activeIssue.statusCode ?? '—'],
                  [t.kind, activeIssue.kind || '—'],
                  [t.colSource, activeIssue.source || 'Storefront'],
                  [t.colUser, activeIssue.actorId ?? '—'],
                  [t.colCount, activeIssue.count ?? 1],
                  [t.colLastSeen, new Date(activeIssue.createdAt).toLocaleString()],
                  [t.colMessage, activeIssue.message || '—'],
                ].map(([label, value]) => (
                  <div key={String(label)} style={{ borderBottom: '1px solid #f3eee4', paddingBottom: 8 }}>
                    <dt style={{ color: '#5f6d7a', fontSize: 12, marginBottom: 2 }}>{label}</dt>
                    <dd style={{ margin: 0, fontWeight: 500, wordBreak: 'break-word' }}>{String(value)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        )}
      </div>
    );
  }

  const cells = (entry: Entry) => {
    const when = new Date(entry.createdAt).toLocaleString();
    const path = entry.path || '—';
    const action = getAction(entry);
    return [
      when,
      entry.actor || '—',
      entry.actorId ?? '—',
      action + ' ' + path,
      action,
      entry.method,
      path,
      path.split('/').filter(Boolean).at(1) || '—',
      entry.statusCode ?? '—',
    ];
  };

  return (
    <>
      <p>Track who changed what in the admin dashboard.</p>
      <form className="admin-card admin-report-controls" onSubmit={apply}>
        {textFilter('actor', 'Actor user id')}
        {textFilter('path', 'Path')}
        {selectFilter('method', 'Method', methods)}
        {selectFilter('action', 'Action', actions)}
        {textFilter('from', 'From', 'date')}
        {textFilter('to', 'To', 'date')}
        <button className="admin-btn">Apply filters</button>
      </form>
      <section className="admin-card">
        {error && <p role="alert">Could not load this log.</p>}
        {!entries && !error && <p role="status">Loading log…</p>}
        {selected.length > 0 && (
          <button
            className="admin-btn"
            onClick={() =>
              exportRows('admin-activities', [
                activityColumns,
                ...rows.filter((row) => selected.includes(row.id)).map(cells),
              ])
            }
          >
            Export selected
          </button>
        )}
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select all visible rows"
                    checked={allSelected}
                    disabled={!visible.length}
                    onChange={() =>
                      setSelected((items) =>
                        allSelected
                          ? items.filter((id) => !visible.some((row) => row.id === id))
                          : [...new Set([...items, ...visible.map((row) => row.id)])]
                      )
                    }
                  />
                </th>
                {activityColumns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((entry) => (
                <tr key={entry.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={'Select ' + entry.id}
                      checked={selected.includes(entry.id)}
                      onChange={() =>
                        setSelected((items) =>
                          items.includes(entry.id)
                            ? items.filter((id) => id !== entry.id)
                            : [...items, entry.id]
                        )
                      }
                    />
                  </td>
                  {cells(entry).map((cell, index) => (
                    <td key={index}>{cell}</td>
                  ))}
                </tr>
              ))}
              {entries && !visible.length && (
                <tr>
                  <td colSpan={activityColumns.length + 1}>No activities in this range.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="admin-report-controls">
          <button className="admin-btn" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
            Prev
          </button>
          <span>
            Page {currentPage} of {pages}
          </span>
          <button className="admin-btn" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>
            Next
          </button>
          <span>
            Showing {visible.length} / {rows.length}
          </span>
        </div>
      </section>
    </>
  );
}
