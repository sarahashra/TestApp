import { useEffect, useState } from 'react';

interface Visitor {
  id: string;
  currentPage: string;
  recentPages: string[];
  signedIn: boolean;
  lastSeen: number;
}

interface Props {
  apiFetch: (url: string, options?: RequestInit) => Promise<{ success: boolean; data?: { sessions: Visitor[] } }>;
}

export function LiveVisitors({ apiFetch }: Props) {
  const [sessions, setSessions] = useState<Visitor[]>([]);
  const [status, setStatus] = useState<'loading' | 'live' | 'offline'>('loading');

  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const result = await apiFetch('/api/admin/live-visitors', { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (!result.success || !result.data) throw new Error('Could not load live visitors');
        setSessions(result.data.sessions);
        setStatus('live');
      } catch {
        if (!controller.signal.aborted) setStatus('offline');
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 15_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [apiFetch]);

  const pageCounts = new Map<string, number>();
  for (const visitor of sessions) pageCounts.set(visitor.currentPage, (pageCounts.get(visitor.currentPage) ?? 0) + 1);
  const pages = [...pageCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const signedIn = sessions.filter(visitor => visitor.signedIn).length;
  const metrics = [
    ['Total', sessions.length], ['Guests', sessions.length - signedIn], ['Signed in', signedIn],
    ['Most visited page', pages[0] ? pages[0][0] + ' (' + pages[0][1] + ')' : '—'],
  ];

  return (
    <section className="admin-card admin-visitors">
      <div className="admin-visitors-header">
        <div><h2>Users online now</h2><p>Live visitors on the storefront in the last minute</p></div>
        <span className={status === 'live' ? 'admin-chip green' : 'admin-chip'}>
          {status === 'live' ? '● Live' : status === 'offline' ? 'Connection unavailable' : 'Connecting…'}
        </span>
      </div>
      <div className="admin-visitors-grid">
        {metrics.map(([label, value]) => (
          <div className="admin-visitor-metric" key={label}><h3>{label}</h3><strong>{status === 'live' ? value : '—'}</strong></div>
        ))}
      </div>
      <h3 className="admin-visitors-subtitle">Active users per page</h3>
      {status === 'live' && pages.map(([page, count]) => <span className="admin-chip admin-traffic-page" key={page}>{count} {page}</span>)}
      <div className="admin-table-wrap">
        <table className="admin-table admin-session-table">
          <thead><tr>{['Session', 'Type', 'Current page', 'Recent pages', 'Last seen'].map(column => <th key={column}>{column}</th>)}</tr></thead>
          <tbody>
            {status === 'live' && sessions.map(visitor => (
              <tr key={visitor.id}>
                <td>{visitor.id.slice(0, 8)}…</td><td>{visitor.signedIn ? 'Signed in' : 'Guest'}</td>
                <td>{visitor.currentPage}</td><td>{visitor.recentPages.join(', ')}</td>
                <td>{Math.max(0, Math.floor((Date.now() - visitor.lastSeen) / 1000))}s ago</td>
              </tr>
            ))}
            {status === 'live' && sessions.length === 0 && <tr><td colSpan={5}>No active visitors right now.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
