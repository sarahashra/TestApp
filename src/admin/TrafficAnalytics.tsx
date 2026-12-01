import { useEffect, useMemo, useState } from 'react';

interface Traffic {
  views: number;
  sessions: number;
  pages: [string, number][];
  daily: [string, number][];
  prompts: number;
  promptSessions: number;
}

interface Props {
  apiFetch: (path: string, options?: RequestInit) => Promise<{ success: boolean; data?: Traffic }>;
}

const RANGES = [
  { key: '24h', days: 1 },
  { key: '7d', days: 7 },
  { key: '30d', days: 30 },
  { key: '90d', days: 90 },
] as const;

const EXCLUDE_KEY = 'nisa_analytics_exclude_paths';

const COPY = {
  en: {
    subtitle: 'Historical view of the most-visited pages on your storefront.',
    failedLoad: 'Failed to load analytics',
    range_24h: 'Last 24h',
    range_7d: 'Last 7 days',
    range_30d: 'Last 30 days',
    range_90d: 'Last 90 days',
    totalViews: 'Total page views',
    uniqueSessions: 'Unique sessions',
    topPage: 'Most visited page',
    rangeLabel: 'Range',
    day: 'day',
    days: 'days',
    promptTitle: 'App update prompt (refresh)',
    promptSubtitle: 'How often customers saw the storefront modal asking them to refresh for a new version. Counts use the same browser session as live traffic.',
    promptImpressions: 'Times shown',
    promptSessions: 'Sessions (at least once)',
    promptNoData: 'No refresh prompts recorded in this range yet.',
    viewsPerDay: 'Views per day',
    views: 'Views',
    noData: 'No data yet. Traffic shows up here once visitors navigate the storefront.',
    topPagesTitle: 'Top pages',
    search: 'Search',
    clearExclusions: 'Clear saved exclusions',
    exportCsv: 'Export',
    page: 'Page',
  },
  ar: {
    subtitle: 'عرض تاريخي لأكثر الصفحات زيارة في المتجر.',
    failedLoad: 'تعذر تحميل تحليلات الزيارات',
    range_24h: 'آخر 24 ساعة',
    range_7d: 'آخر 7 أيام',
    range_30d: 'آخر 30 يومًا',
    range_90d: 'آخر 90 يومًا',
    totalViews: 'إجمالي المشاهدات',
    uniqueSessions: 'الجلسات الفريدة',
    topPage: 'أكثر صفحة زيارة',
    rangeLabel: 'النطاق',
    day: 'يوم',
    days: 'أيام',
    promptTitle: 'تنبيه تحديث التطبيق (إعادة التحميل)',
    promptSubtitle: 'عدد مرات ظهور نافذة التحديث للعملاء في المتجر باستخدام نفس جلسة التتبع المباشر.',
    promptImpressions: 'مرات الظهور',
    promptSessions: 'جلسات (مرة واحدة على الأقل)',
    promptNoData: 'لا توجد تنبيهات تحديث مسجلة في هذه الفترة.',
    viewsPerDay: 'المشاهدات يوميًا',
    views: 'المشاهدات',
    noData: 'لا توجد بيانات بعد. تظهر الزيارات هنا بمجرد تصفح الزوار للمتجر.',
    topPagesTitle: 'أعلى الصفحات',
    search: 'بحث',
    clearExclusions: 'مسح الاستثناءات المحفوظة',
    exportCsv: 'تصدير',
    page: 'الصفحة',
  },
} as const;

function formatDay(isoDate: string, lang: 'en' | 'ar') {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function parseExclusions(raw: string | null) {
  return (raw ?? '')
    .split(/[\n,]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function TrafficAnalytics({ apiFetch }: Props) {
  const [lang, setLang] = useState<'en' | 'ar'>(() =>
    localStorage.getItem('nisa_admin_language') === 'ar' ? 'ar' : 'en'
  );
  const [days, setDays] = useState<number>(7);
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState('');
  const [excludePaths, setExcludePaths] = useState<string[]>(() => {
    try {
      return parseExclusions(localStorage.getItem(EXCLUDE_KEY));
    } catch {
      return [];
    }
  });
  const [data, setData] = useState<Traffic>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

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
    setLoading(true);
    setError(false);
    apiFetch(`/api/admin/traffic?days=${days}`, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.success && result.data) setData(result.data);
        else setError(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [days, refresh, apiFetch]);

  const t = COPY[lang];

  const filteredPages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.pages ?? []).filter(([page]) => {
      const lower = page.toLowerCase();
      if (excludePaths.some((ex) => lower.includes(ex))) return false;
      return !q || lower.includes(q);
    });
  }, [data, search, excludePaths]);

  const maxViews = filteredPages[0]?.[1] ?? 1;
  const daily = data?.daily ?? [];
  const maxDaily = Math.max(1, ...daily.map(([, count]) => count));

  const handleClearExclusions = () => {
    try {
      localStorage.removeItem(EXCLUDE_KEY);
    } catch {
      // ignore storage errors
    }
    setExcludePaths([]);
  };

  const handleExport = () => {
    const headers = ['Page', 'Views'];
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csv = [headers, ...filteredPages.map(([p, c]) => [p, String(c)])]
      .map((row) => row.map((cell) => esc(cell)).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'traffic-analytics-top-pages.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="dashboard-overview">
      {/* Header Controls */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 20,
        }}
      >
        <p style={{ margin: 0, color: '#64748b' }}>{t.subtitle}</p>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setRefresh((r) => r + 1)}
            disabled={loading}
            className="button"
            style={{
              background: '#f3f4f6',
              color: '#374151',
              border: 'none',
              padding: '6px 14px',
              borderRadius: 8,
              fontSize: 13,
              opacity: loading ? 0.6 : 1,
            }}
          >
            {loading ? '…' : '↻'}
          </button>
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => setDays(r.days)}
              className="button"
              style={{
                background: r.days === days ? '#1f2937' : '#f3f4f6',
                color: r.days === days ? '#fff' : '#374151',
                border: 'none',
                padding: '6px 14px',
                borderRadius: 8,
                fontSize: 13,
              }}
            >
              {t[`range_${r.key}`]}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="admin-card" role="alert" style={{ color: '#b91c1c', marginBottom: 16 }}>
          {t.failedLoad}
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="card-grid">
        <div className="card stat-card stat-card--indigo" style={{ padding: 16 }}>
          <h3 style={{ margin: 0, color: '#6b7280', fontSize: 13 }}>{t.totalViews}</h3>
          <p className="card-value" style={{ margin: '6px 0 0' }}>
            {loading ? '…' : (data?.views ?? 0).toLocaleString()}
          </p>
        </div>
        <div className="card stat-card stat-card--green" style={{ padding: 16 }}>
          <h3 style={{ margin: 0, color: '#6b7280', fontSize: 13 }}>{t.uniqueSessions}</h3>
          <p className="card-value" style={{ margin: '6px 0 0' }}>
            {loading ? '…' : (data?.sessions ?? 0).toLocaleString()}
          </p>
        </div>
        <div className="card stat-card stat-card--blue" style={{ padding: 16 }}>
          <h3 style={{ margin: 0, color: '#6b7280', fontSize: 13 }}>{t.topPage}</h3>
          <p
            className="card-value"
            style={{
              margin: '6px 0 0',
              fontSize: 18,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            title={data?.pages[0]?.[0] ?? ''}
          >
            {loading ? '…' : data?.pages[0] ? `${data.pages[0][0]} (${data.pages[0][1]})` : '—'}
          </p>
        </div>
        <div className="card stat-card stat-card--amber" style={{ padding: 16 }}>
          <h3 style={{ margin: 0, color: '#6b7280', fontSize: 13 }}>{t.rangeLabel}</h3>
          <p className="card-value" style={{ margin: '6px 0 0', fontSize: 18 }}>
            {days} {days === 1 ? t.day : t.days}
          </p>
        </div>
      </div>

      {/* App Update Prompt Card */}
      <div className="card" style={{ padding: 16, marginBottom: 24 }}>
        <h3 style={{ marginTop: 0, marginBottom: 4 }}>{t.promptTitle}</h3>
        <p style={{ marginTop: 4, marginBottom: 16, color: '#6b7280', fontSize: 14 }}>{t.promptSubtitle}</p>
        <div className="card-grid" style={{ marginBottom: 16 }}>
          <div className="card stat-card" style={{ padding: 16 }}>
            <h3 style={{ margin: 0, color: '#6b7280', fontSize: 13 }}>{t.promptImpressions}</h3>
            <p className="card-value" style={{ margin: '6px 0 0' }}>
              {loading ? '…' : (data?.prompts ?? 0).toLocaleString()}
            </p>
          </div>
          <div className="card stat-card" style={{ padding: 16 }}>
            <h3 style={{ margin: 0, color: '#6b7280', fontSize: 13 }}>{t.promptSessions}</h3>
            <p className="card-value" style={{ margin: '6px 0 0' }}>
              {loading ? '…' : (data?.promptSessions ?? 0).toLocaleString()}
            </p>
          </div>
        </div>
        {loading ? (
          <p style={{ color: '#6b7280' }}>…</p>
        ) : (data?.prompts ?? 0) === 0 ? (
          <p style={{ color: '#6b7280', margin: 0 }}>{t.promptNoData}</p>
        ) : null}
      </div>

      {/* Views Per Day Card */}
      <div className="card" style={{ padding: 16, marginBottom: 24 }}>
        <h3 style={{ marginTop: 0 }}>{t.viewsPerDay}</h3>
        {daily.length === 0 ? (
          <p style={{ color: '#6b7280', margin: 0 }}>{t.noData}</p>
        ) : (
          <svg viewBox="0 0 640 245" className="dashboard-svg-chart" role="img" aria-label={t.viewsPerDay}>
            {[0, 0.25, 0.5, 0.75, 1].map((r) => {
              const y = 210 - r * 185;
              return (
                <g key={r}>
                  <line x1="36" y1={y} x2="620" y2={y} stroke="#e5e7eb" strokeDasharray="3 3" />
                  <text x="30" y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
                    {Math.round(r * maxDaily)}
                  </text>
                </g>
              );
            })}
            {daily.map(([date, count], idx) => {
              const slot = 580 / daily.length;
              const barW = Math.max(8, Math.min(36, slot - 6));
              const x = 38 + idx * slot + (slot - barW) / 2;
              const h = count > 0 ? Math.max(4, (count / maxDaily) * 185) : 2;
              const y = 210 - h;
              return (
                <g key={date}>
                  <rect x={x} y={y} width={barW} height={h} rx="4" fill="#6366f1">
                    <title>{`${formatDay(date, lang)}: ${count} ${t.views}`}</title>
                  </rect>
                  {(daily.length <= 10 || idx === 0 || idx === daily.length - 1 || idx % Math.ceil(daily.length / 6) === 0) && (
                    <text x={x + barW / 2} y={232} textAnchor="middle" fontSize="10" fill="#64748b">
                      {formatDay(date, lang)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>

      {/* Top Pages Card */}
      <div className="card" style={{ padding: 16 }}>
        <h3 style={{ marginTop: 0 }}>{t.topPagesTitle}</h3>
        <div className="filters-bar" style={{ marginBottom: 12 }}>
          <input
            type="text"
            className="admin-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.search}
          />
          {excludePaths.length > 0 && (
            <button type="button" className="button secondary" onClick={handleClearExclusions}>
              {t.clearExclusions}
            </button>
          )}
          <button
            type="button"
            className="button secondary"
            onClick={handleExport}
            disabled={filteredPages.length === 0}
          >
            {t.exportCsv}
          </button>
        </div>

        {filteredPages.length === 0 ? (
          <p style={{ color: '#6b7280', margin: 0 }}>{t.noData}</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ textAlign: 'start', borderBottom: '1px solid #e5e7eb' }}>
                  <th style={{ padding: '10px 6px', width: 32 }}>#</th>
                  <th style={{ padding: '10px 6px' }}>{t.page}</th>
                  <th style={{ padding: '10px 6px', width: 120, textAlign: 'end' }}>{t.views}</th>
                  <th style={{ padding: '10px 6px', width: '25%' }} />
                </tr>
              </thead>
              <tbody>
                {filteredPages.map(([page, count], idx) => {
                  const pct = Math.max(0, Math.min(100, (count / maxViews) * 100));
                  return (
                    <tr key={page} style={{ borderBottom: '1px solid #f3f4f6' }}>
                      <td style={{ padding: '10px 6px', color: '#6b7280' }}>{idx + 1}</td>
                      <td
                        style={{
                          padding: '10px 6px',
                          maxWidth: 360,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          fontFamily: 'monospace',
                        }}
                        title={page}
                      >
                        {page}
                      </td>
                      <td style={{ padding: '10px 6px', textAlign: 'end', fontWeight: 600 }}>
                        {count.toLocaleString()}
                      </td>
                      <td style={{ padding: '10px 6px' }}>
                        <div style={{ height: 8, background: '#f1f5f9', borderRadius: 999, overflow: 'hidden' }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: '#6366f1', borderRadius: 999 }} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
