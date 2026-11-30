import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, Copy, ExternalLink, Megaphone, RefreshCw } from 'lucide-react';

interface AuditIssue {
  id: string;
  name: string;
  reasons: string[];
}

interface CatalogAudit {
  totalActive: number;
  eligibleCount: number;
  inStockCount: number;
  outOfStockCount: number;
  excludedCount: number;
  issues: AuditIssue[];
}

interface CampaignRecord {
  id: string;
  name: string;
  objective: string;
  dailyBudget: number;
  status: string;
  createdAt: string;
}

interface AdsConfig {
  catalogId: string;
  adAccountId: string;
  pageId: string;
  hasAccessToken: boolean;
  lastSync?: { at: string; count: number; ok: boolean; error?: string } | null;
  campaigns?: CampaignRecord[];
}

interface Props {
  apiFetch?: (url: string, options?: RequestInit) => Promise<{
    success: boolean;
    message?: string;
    data?: unknown;
  }>;
}

export function MetaCatalogSettings({ apiFetch }: Props) {
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [audit, setAudit] = useState<CatalogAudit | null>(null);
  const [adsConfig, setAdsConfig] = useState<AdsConfig | null>(null);
  const [catalogId, setCatalogId] = useState('');
  const [adAccountId, setAdAccountId] = useState('');
  const [pageId, setPageId] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [launching, setLaunching] = useState(false);

  const [campName, setCampName] = useState('Nisa Collection — Catalog Sales');
  const [objective, setObjective] = useState<'OUTCOME_SALES' | 'OUTCOME_TRAFFIC'>('OUTCOME_SALES');
  const [dailyBudget, setDailyBudget] = useState('250');
  const [headline, setHeadline] = useState('Shop Nisa Modest Fashion');
  const [primaryText, setPrimaryText] = useState('Discover timeless modest elegance with fast delivery across Egypt.');
  const [startPaused, setStartPaused] = useState(true);

  const feedUrl = new URL('/api/store/meta-catalog.csv', window.location.origin).href;
  const extendedFeedUrl = new URL('/api/store/meta-catalog-extended.csv', window.location.origin).href;

  function applyAdsConfig(data: AdsConfig) {
    setAdsConfig(data);
    setCatalogId(data.catalogId || '');
    setAdAccountId(data.adAccountId || '');
    setPageId(data.pageId || '');
    setAccessToken('');
  }

  useEffect(() => {
    if (!apiFetch) return;
    let active = true;
    apiFetch('/api/admin/meta-catalog/audit').then(res => {
      if (active && res.success && res.data) setAudit(res.data as CatalogAudit);
    }).catch(() => {});
    apiFetch('/api/admin/meta-ads/config').then(res => {
      if (active && res.success && res.data) applyAdsConfig(res.data as AdsConfig);
    }).catch(() => {});
    return () => { active = false; };
  }, [apiFetch]);

  async function copyUrl(url: string, label: string) {
    try {
      await navigator.clipboard.writeText(url);
      setError('');
      setMessage(`${label} copied.`);
    } catch {
      setMessage('Select the URL above to copy it.');
    }
  }

  async function saveConnection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!apiFetch) return;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const res = await apiFetch('/api/admin/meta-ads/config', {
        method: 'PUT',
        body: JSON.stringify({
          catalogId,
          adAccountId,
          pageId,
          ...(accessToken.trim() ? { accessToken: accessToken.trim() } : {}),
        }),
      });
      if (!res.success || !res.data) {
        setError(res.message || 'Could not save Meta Ads connection.');
        return;
      }
      applyAdsConfig(res.data as AdsConfig);
      setMessage('Meta Catalog & Ads connection saved.');
    } catch {
      setError('Could not save Meta Ads connection.');
    } finally {
      setBusy(false);
    }
  }

  async function syncCatalogNow() {
    if (!apiFetch) return;
    setSyncing(true);
    setMessage('');
    setError('');
    try {
      const res = await apiFetch('/api/admin/meta-catalog/sync', { method: 'POST' });
      if (!res.success) {
        setError(res.message || 'Catalog sync failed.');
        return;
      }
      const data = res.data as { syncedCount?: number };
      setMessage(`Synced ${data?.syncedCount ?? 0} products directly to Meta Catalog.`);
      const refreshed = await apiFetch('/api/admin/meta-ads/config');
      if (refreshed.success && refreshed.data) applyAdsConfig(refreshed.data as AdsConfig);
    } catch {
      setError('Could not sync products to Meta Catalog.');
    } finally {
      setSyncing(false);
    }
  }

  async function launchCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!apiFetch) return;
    setLaunching(true);
    setMessage('');
    setError('');
    try {
      const res = await apiFetch('/api/admin/meta-ads/campaign', {
        method: 'POST',
        body: JSON.stringify({
          name: campName,
          objective,
          dailyBudget: Number(dailyBudget),
          headline,
          primaryText,
          startPaused,
        }),
      });
      if (!res.success) {
        setError(res.message || 'Could not create ad campaign.');
        return;
      }
      setMessage('Paid ad campaign created on Meta Ads Manager!');
      const refreshed = await apiFetch('/api/admin/meta-ads/config');
      if (refreshed.success && refreshed.data) applyAdsConfig(refreshed.data as AdsConfig);
    } catch {
      setError('Could not create ad campaign.');
    } finally {
      setLaunching(false);
    }
  }

  return (
    <section className="admin-card admin-pixel-settings">
      <div className="meta-card-head">
        <div>
          <h2>Meta Catalog &amp; Paid Ads Manager</h2>
          <p className="meta-subtext">Sync your products to Meta Commerce Manager and launch paid ads directly from your dashboard.</p>
        </div>
        {audit && (
          <span className={'meta-mode-badge ' + (audit.excludedCount === 0 ? 'is-max' : 'is-std')}>
            {audit.eligibleCount} / {audit.totalActive} Ready
          </span>
        )}
      </div>

      {audit && (
        <div className="meta-audit-stats">
          <div><span>Active products</span><strong>{audit.totalActive}</strong></div>
          <div><span>Catalog eligible</span><strong>{audit.eligibleCount}</strong></div>
          <div><span>In stock</span><strong>{audit.inStockCount}</strong></div>
          <div><span>Out of stock</span><strong>{audit.outOfStockCount}</strong></div>
        </div>
      )}

      <div className="meta-feed-row">
        <label htmlFor="meta-catalog-feed">Standard Feed URL (CSV)</label>
        <div className="meta-feed-input-row">
          <input id="meta-catalog-feed" className="admin-input" readOnly value={feedUrl}
            onFocus={event => event.currentTarget.select()} />
          <button type="button" className="shipping-toolbar-btn" onClick={() => copyUrl(feedUrl, 'Standard feed URL')}>
            <Copy size={14} /> Copy
          </button>
          <a className="shipping-toolbar-btn" href={feedUrl} target="_blank" rel="noreferrer">
            <ExternalLink size={14} /> Preview
          </a>
        </div>
      </div>

      <div className="meta-feed-row">
        <label htmlFor="meta-catalog-extended">Extended Shopify-style Feed URL (category, colors, sizes, extra images &amp; inventory)</label>
        <div className="meta-feed-input-row">
          <input id="meta-catalog-extended" className="admin-input" readOnly value={extendedFeedUrl}
            onFocus={event => event.currentTarget.select()} />
          <button type="button" className="shipping-toolbar-btn" onClick={() => copyUrl(extendedFeedUrl, 'Extended feed URL')}>
            <Copy size={14} /> Copy
          </button>
          <a className="shipping-toolbar-btn" href={extendedFeedUrl} target="_blank" rel="noreferrer">
            <ExternalLink size={14} /> Preview
          </a>
        </div>
      </div>

      {audit && audit.issues.length > 0 ? (
        <div className="meta-audit-issues">
          <h3><AlertTriangle size={15} /> Catalog Readiness Notes ({audit.issues.length})</h3>
          <ul>
            {audit.issues.map(item => (
              <li key={item.id}><strong>{item.name}:</strong> {item.reasons.join(', ')}</li>
            ))}
          </ul>
        </div>
      ) : audit ? (
        <p className="meta-msg-ok"><CheckCircle2 size={15} /> All active products pass Meta Commerce Manager checks.</p>
      ) : null}

      {apiFetch && (
        <>
          <form className="meta-capi-box meta-ads-section" onSubmit={saveConnection}>
            <h3>Direct Meta Catalog &amp; Ad Account Connection</h3>
            <div className="meta-grid">
              <div>
                <label htmlFor="meta-catalog-id">Meta Catalog ID</label>
                <input id="meta-catalog-id" className="admin-input" inputMode="numeric" placeholder="e.g. 987654321098765"
                  value={catalogId} onChange={e => setCatalogId(e.target.value)} disabled={busy} />
              </div>
              <div>
                <label htmlFor="meta-ad-account-id">Meta Ad Account ID</label>
                <input id="meta-ad-account-id" className="admin-input" inputMode="numeric" placeholder="Numeric ID (without act_)"
                  value={adAccountId} onChange={e => setAdAccountId(e.target.value)} disabled={busy} />
              </div>
              <div>
                <label htmlFor="meta-page-id">Facebook Page ID</label>
                <input id="meta-page-id" className="admin-input" inputMode="numeric" placeholder="Numeric Page ID"
                  value={pageId} onChange={e => setPageId(e.target.value)} disabled={busy} />
              </div>
              <div>
                <label htmlFor="meta-ads-token">
                  Marketing API Access Token {adsConfig?.hasAccessToken && <span className="meta-saved-pill">Saved</span>}
                </label>
                <input id="meta-ads-token" type="password" className="admin-input" autoComplete="new-password"
                  placeholder={adsConfig?.hasAccessToken ? 'Saved (enter new token to replace)' : 'Paste Meta Marketing API token'}
                  value={accessToken} onChange={e => setAccessToken(e.target.value)} disabled={busy} />
              </div>
            </div>
            <div className="meta-actions">
              <button type="submit" className="admin-btn" disabled={busy}>
                {busy ? 'Saving…' : 'Save Connection'}
              </button>
              <button type="button" className="shipping-toolbar-btn" disabled={syncing || !catalogId} onClick={syncCatalogNow}>
                <RefreshCw size={14} /> {syncing ? 'Syncing…' : 'Sync Products to Catalog Now'}
              </button>
            </div>
            {adsConfig?.lastSync && (
              <p className="meta-help">
                Last direct sync: {adsConfig.lastSync.ok ? `Synced ${adsConfig.lastSync.count} products` : `Failed — ${adsConfig.lastSync.error}`}
              </p>
            )}
          </form>

          <form className="meta-capi-box meta-ads-section" onSubmit={launchCampaign}>
            <h3><Megaphone size={15} /> Create Paid Ad Campaign from Store</h3>
            <div className="meta-grid">
              <div>
                <label htmlFor="meta-camp-name">Campaign Name</label>
                <input id="meta-camp-name" className="admin-input" required value={campName}
                  onChange={e => setCampName(e.target.value)} disabled={launching} />
              </div>
              <div>
                <label htmlFor="meta-camp-obj">Campaign Objective</label>
                <select id="meta-camp-obj" className="admin-input" value={objective}
                  onChange={e => setObjective(e.target.value as 'OUTCOME_SALES' | 'OUTCOME_TRAFFIC')} disabled={launching}>
                  <option value="OUTCOME_SALES">Catalog Sales (Dynamic Product Ads)</option>
                  <option value="OUTCOME_TRAFFIC">Website Traffic</option>
                </select>
              </div>
              <div>
                <label htmlFor="meta-camp-budget">Daily Budget (EGP)</label>
                <input id="meta-camp-budget" type="number" min="50" step="10" className="admin-input" required
                  value={dailyBudget} onChange={e => setDailyBudget(e.target.value)} disabled={launching} />
              </div>
              <div>
                <label htmlFor="meta-camp-headline">Ad Headline</label>
                <input id="meta-camp-headline" className="admin-input" required maxLength={120}
                  value={headline} onChange={e => setHeadline(e.target.value)} disabled={launching} />
              </div>
            </div>
            <div className="meta-feed-row">
              <label htmlFor="meta-camp-text">Ad Primary Text</label>
              <textarea id="meta-camp-text" className="admin-textarea" rows={2} maxLength={500} required
                value={primaryText} onChange={e => setPrimaryText(e.target.value)} disabled={launching} />
            </div>
            <label className="meta-toggle" style={{ marginBottom: 12 }}>
              <input type="checkbox" checked={startPaused} onChange={e => setStartPaused(e.target.checked)} />
              <span>Start campaign as <strong>Paused</strong> (recommended so you can review before spending)</span>
            </label>
            <button type="submit" className="admin-btn" disabled={launching}>
              {launching ? 'Creating campaign…' : 'Create Paid Ad Campaign'}
            </button>

            {!!adsConfig?.campaigns?.length && (
              <div className="meta-campaigns-list">
                <h4>Recent Campaigns Created</h4>
                <ul>
                  {adsConfig.campaigns.map(c => (
                    <li key={c.id}>
                      <strong>{c.name}</strong> — {c.dailyBudget} EGP/day ({c.status}) · ID: {c.id}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </form>
        </>
      )}

      {message && <p className="meta-msg-ok" role="status">{message}</p>}
      {error && <p className="meta-msg-err" role="alert">{error}</p>}
    </section>
  );
}
