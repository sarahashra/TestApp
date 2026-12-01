import { useEffect, useState, type FormEvent } from 'react';

interface RestockRequest {
  id: string;
  productName: string;
  color: string;
  size: string;
  phone: string;
  email: string;
  status: 'pending' | 'contacted' | 'cancelled';
  createdAt: string;
  updatedAt?: string;
  queuePosition?: number;
  locale?: string;
}

type FetchAdmin = (url: string, init?: RequestInit) => Promise<{
  success: boolean;
  message?: string;
  data?: { requests?: RestockRequest[]; added?: number; corrected?: number; total?: number };
}>;

export function RestockRequests({ apiFetch, onUpdated }: { apiFetch: FetchAdmin; onUpdated: () => Promise<void> }) {
  const [requests, setRequests] = useState<RestockRequest[]>();
  const [filter, setFilter] = useState('pending');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [cancelId, setCancelId] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState('');
  const [importResult, setImportResult] = useState('');
  const endpoint = '/api/admin/restock-requests';
  const localImport = ['127.0.0.1', 'localhost'].includes(window.location.hostname) &&
    new URLSearchParams(window.location.search).has('localImport');

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const load = (signal?: AbortSignal) => {
      apiFetch(endpoint, signal ? { signal } : undefined).then(result => {
        if (!active || signal?.aborted) return;
        if (result.success && result.data?.requests) {
          setRequests(result.data.requests);
          setError('');
        } else if (!requests) {
          setError(result.message || 'Could not load restock requests.');
        }
      }).catch(() => {
        if (active && !signal?.aborted && !requests) setError('Could not load restock requests.');
      });
    };
    load(controller.signal);
    const onFocus = () => { if (document.visibilityState === 'visible') load(); };
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 12000);
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [apiFetch]);

  async function updateStatus(request: RestockRequest, status: 'contacted' | 'cancelled') {
    setSaving(request.id);
    setError('');
    try {
      const result = await apiFetch(endpoint + '/' + encodeURIComponent(request.id), {
        method: 'PATCH', body: JSON.stringify({ status }),
      });
      if (!result.success) throw new Error(result.message || 'Could not update the request.');
      const [refreshed] = await Promise.all([apiFetch(endpoint), onUpdated()]);
      if (!refreshed.success || !refreshed.data?.requests) throw new Error('Request updated. Reload the queue to refresh the list.');
      setRequests(refreshed.data.requests);
      setCancelId('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update the request.');
    } finally {
      setSaving('');
    }
  }

  async function importSnapshot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setSaving('import');
    setError('');
    try {
      const records = JSON.parse(String(new FormData(form).get('records')));
      const result = await apiFetch(endpoint + '/import', { method: 'POST', body: JSON.stringify({ records }) });
      if (!result.success || !result.data) throw new Error(result.message || 'Could not import the queue.');
      form.reset();
      setImportResult('Imported ' + result.data.added + ' records. Corrected ' + result.data.corrected +
        '. Local total ' + result.data.total + '.');
      const [refreshed] = await Promise.all([apiFetch(endpoint), onUpdated()]);
      if (refreshed.success && refreshed.data?.requests) setRequests(refreshed.data.requests);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not import the queue.');
    } finally { setSaving(''); }
  }

  const search = query.toLowerCase().trim();
  const shown = requests?.filter(row => (!filter || row.status === filter) &&
    (!search || row.productName?.toLowerCase().includes(search) || row.email?.toLowerCase().includes(search) ||
      (/[0-9]/.test(search) && row.phone?.replace(/\D/g, '').includes(search.replace(/\D/g, '')))));
  const total = shown?.length ?? 0;
  const currentPage = Math.min(page, Math.max(1, Math.ceil(total / 20)));
  const start = (currentPage - 1) * 20;
  const rows = shown?.slice(start, start + 20);
  const date = (value?: string) => value ? new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
    hour12: true, timeZone: 'Africa/Cairo',
  }).format(new Date(value)).replace(/\b(am|pm)\b/gi, period => period.toUpperCase()) : '—';
  const whatsApp = (phone: string) => {
    const digits = phone.replace(/\D/g, '').replace(/^00/, '');
    return digits.startsWith('01') ? '2' + digits : digits;
  };
  const whatsAppUrl = (row: RestockRequest) => {
    const variant = [row.color, row.size].filter(Boolean).join(' / ');
    const details = variant ? `${row.productName} (${variant})` : row.productName;
    const message = row.locale === 'ar'
      ? `أهلاً بك من Nisa! المنتج ${details} أصبح متوفراً الآن. يمكنك طلبه الآن قبل نفاد الكمية.`
      : `Hi from Nisa! Good news — ${details} is back in stock now. You can place your order before it sells out!`;
    return `https://wa.me/${whatsApp(row.phone)}?text=${encodeURIComponent(message)}`;
  };
  const statuses = { pending: 'Pending', contacted: 'Notified', cancelled: 'Cancelled' };
  return (
    <div className="admin-restock">
      <p>A first-come queue for sold-out products and exact color/size selections. One queue place reserves priority for one item.</p>
      {localImport && <form className="admin-card admin-report-controls" onSubmit={importSnapshot}>
        <label>Reference queue data<textarea className="admin-input" name="records" required autoComplete="off" /></label>
        <button className="admin-btn" disabled={Boolean(saving)}>Import reference queue</button>
        {importResult && <p role="status">{importResult}</p>}
      </form>}
      <div className="admin-restock-filters">
        <input type="search" className="admin-input" value={query} aria-label="Search by WhatsApp number or email"
          placeholder="Search by WhatsApp number or email"
          onChange={event => { setQuery(event.target.value); setPage(1); setCancelId(''); }} />
        <select aria-label="Request status" className="admin-select" style={{ width: 'auto' }}
          value={filter} onChange={event => { setFilter(event.target.value); setPage(1); setCancelId(''); }}>
          <option value="">All statuses</option><option value="pending">Pending</option>
          <option value="contacted">Notified</option><option value="cancelled">Cancelled</option>
        </select>
      </div>
      <section className="admin-card admin-restock-results">
      {error && <p role="alert">{error}</p>}
      {!shown && !error && <p>Loading requests…</p>}
      {rows && <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr>{['Product', 'Contact', 'Variant', 'Queue place', 'Locale', 'Status', 'Subscribed at', 'Updated at', 'Actions']
            .map(heading => <th key={heading}>{heading}</th>)}</tr></thead>
          <tbody>{rows.map(row => <tr key={row.id}>
            <td>{row.productName}</td>
            <td><div className="admin-restock-contact">
              {row.phone ? <a href={whatsAppUrl(row)} target="_blank" rel="noopener noreferrer">{row.phone}</a> : <span>—</span>}
              {row.email && <a href={'mailto:' + row.email}>{row.email}</a>}
            </div></td>
            <td>{[row.color, row.size].filter(Boolean).join(' / ') || '—'}</td>
            <td>{row.queuePosition ? '#' + row.queuePosition : '—'}</td><td>{row.locale?.toUpperCase() || '—'}</td>
            <td><span className="admin-chip">{statuses[row.status]}</span></td>
            <td>{date(row.createdAt)}</td><td>{date(row.updatedAt)}</td>
            <td><div className="admin-restock-actions">
              {row.phone && (
                <a className="admin-btn admin-btn-outline" href={whatsAppUrl(row)} target="_blank" rel="noopener noreferrer"
                  onClick={() => { if (row.status === 'pending' && !saving) void updateStatus(row, 'contacted'); }}>
                  WhatsApp
                </a>
              )}
              {row.status === 'pending' && (cancelId === row.id ? <>
                <button type="button" className="admin-btn admin-btn-danger" disabled={Boolean(saving)} onClick={() => void updateStatus(row, 'cancelled')}>
                  {saving === row.id ? 'Saving…' : 'Confirm cancellation'}</button>
                <button type="button" className="admin-btn" disabled={Boolean(saving)} onClick={() => setCancelId('')}>Back</button>
              </> : <>
                <button type="button" className="admin-btn admin-btn-primary" disabled={Boolean(saving)}
                  onClick={() => void updateStatus(row, 'contacted')}>{saving === row.id ? 'Saving…' : 'Mark notified'}</button>
                <button type="button" className="admin-btn admin-btn-outline" disabled={Boolean(saving)}
                  onClick={() => setCancelId(row.id)}>Cancel request</button>
              </>)}
            </div></td>
          </tr>)}
          {!rows.length && <tr><td colSpan={9}>No requests match these filters.</td></tr>}
          </tbody>
        </table>
      </div>}
      {shown && <div className="admin-report-controls">
        <button type="button" className="admin-btn" disabled={currentPage === 1} onClick={() => { setPage(currentPage - 1); setCancelId(''); }}>Prev</button>
        <button type="button" className="admin-btn" disabled={start + 20 >= total} onClick={() => { setPage(currentPage + 1); setCancelId(''); }}>Next</button>
        <p>Showing {total ? start + 1 : 0}-{Math.min(start + 20, total)} of {total}</p>
      </div>}
      </section>
    </div>
  );
}
