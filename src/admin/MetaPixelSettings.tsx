import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, ShieldCheck, Zap } from 'lucide-react';

interface CapiStatus {
  lastEventAt?: string;
  lastEventName?: string;
  ok?: boolean;
  eventsReceived?: number;
  error?: string;
}

interface PixelConfig {
  pixelId: string;
  capiEnabled?: boolean;
  hasCapiToken?: boolean;
  testEventCode?: string;
  domainVerification?: string;
  advancedMatching?: boolean;
  capiStatus?: CapiStatus | null;
}

interface Props {
  apiFetch: (url: string, options?: RequestInit) => Promise<{
    success: boolean;
    message?: string;
    data?: PixelConfig;
  }>;
}

const endpoint = '/api/admin/meta-pixel';
const trackedEvents = [
  ['PageView', 'Browser + CAPI test'],
  ['ViewContent', 'Product page views (with price & ID)'],
  ['AddToCart', 'Cart additions (with value & currency)'],
  ['InitiateCheckout', 'Checkout starts (with item count)'],
  ['Purchase', 'Browser + Server CAPI deduplicated by order ID'],
] as const;

export function MetaPixelSettings({ apiFetch }: Props) {
  const [loaded, setLoaded] = useState(false);
  const [pixelId, setPixelId] = useState('');
  const [capiEnabled, setCapiEnabled] = useState(false);
  const [capiToken, setCapiToken] = useState('');
  const [hasCapiToken, setHasCapiToken] = useState(false);
  const [clearCapiToken, setClearCapiToken] = useState(false);
  const [testEventCode, setTestEventCode] = useState('');
  const [domainVerification, setDomainVerification] = useState('');
  const [advancedMatching, setAdvancedMatching] = useState(true);
  const [capiStatus, setCapiStatus] = useState<CapiStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function applyConfig(data: PixelConfig) {
    setPixelId(data.pixelId || '');
    setCapiEnabled(data.capiEnabled === true);
    setHasCapiToken(data.hasCapiToken === true);
    setClearCapiToken(false);
    setCapiToken('');
    setTestEventCode(data.testEventCode || '');
    setDomainVerification(data.domainVerification || '');
    setAdvancedMatching(data.advancedMatching !== false);
    setCapiStatus(data.capiStatus ?? null);
  }

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await apiFetch(endpoint, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (!response.success || !response.data) throw new Error();
        applyConfig(response.data);
        setLoaded(true);
      } catch {
        if (!controller.signal.aborted) setError('Could not load Meta Pixel settings.');
      }
    }
    void load();
    return () => controller.abort();
  }, [apiFetch]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const response = await apiFetch(endpoint, {
        method: 'PUT',
        body: JSON.stringify({
          pixelId,
          capiEnabled,
          ...(capiToken.trim() ? { capiAccessToken: capiToken.trim() } : {}),
          ...(clearCapiToken ? { clearCapiToken: true } : {}),
          testEventCode,
          domainVerification,
          advancedMatching,
        }),
      });
      if (!response.success || !response.data) {
        setError(response.message || 'Could not save Meta Pixel settings.');
        return;
      }
      applyConfig(response.data);
      setMessage(response.data.pixelId ? 'Meta Pixel & Conversions API settings saved.' : 'Meta Pixel disabled.');
    } catch {
      setError('Could not save Meta Pixel settings.');
    } finally {
      setBusy(false);
    }
  }

  async function sendTestEvent() {
    setTesting(true);
    setMessage('');
    setError('');
    try {
      const response = await apiFetch(endpoint + '/test', {
        method: 'POST',
        body: JSON.stringify({ testEventCode }),
      });
      if (!response.success) {
        setError(response.message || 'Test event failed.');
        return;
      }
      setMessage('Test PageView event sent to Meta Conversions API successfully.');
      const refreshed = await apiFetch(endpoint);
      if (refreshed.success && refreshed.data) applyConfig(refreshed.data);
    } catch {
      setError('Could not send test event.');
    } finally {
      setTesting(false);
    }
  }

  const modeBadge = !pixelId
    ? { label: 'Disabled', cls: 'is-off' }
    : capiEnabled && hasCapiToken
      ? { label: 'Maximum (Pixel + Conversions API)', cls: 'is-max' }
      : { label: 'Standard (Browser Pixel only)', cls: 'is-std' };

  return (
    <form className="admin-card admin-pixel-settings" onSubmit={save}>
      <div className="meta-card-head">
        <div>
          <h2>Meta Pixel &amp; Conversions API</h2>
          <p className="meta-subtext">Shopify-style dual tracking: browser Pixel + server-side Conversions API with automatic order deduplication.</p>
        </div>
        <span className={'meta-mode-badge ' + modeBadge.cls}>{modeBadge.label}</span>
      </div>

      <div className="meta-grid">
        <div>
          <label htmlFor="meta-pixel-id">Meta Pixel ID</label>
          <input id="meta-pixel-id" className="admin-input" inputMode="numeric" autoComplete="off"
            placeholder="e.g. 123456789012345" maxLength={30} value={pixelId}
            onChange={event => setPixelId(event.target.value)} disabled={!loaded || busy} />
          <p className="meta-help">Numeric ID from Meta Events Manager. Clear and save to disable tracking.</p>
        </div>

        <div>
          <label htmlFor="meta-domain-verify">Domain Verification Meta Tag</label>
          <input id="meta-domain-verify" className="admin-input" autoComplete="off"
            placeholder="facebook-domain-verification content" maxLength={120} value={domainVerification}
            onChange={event => setDomainVerification(event.target.value)} disabled={!loaded || busy} />
          <p className="meta-help">Optional verification code from Meta Business Settings → Domains.</p>
        </div>
      </div>

      <div className="meta-capi-box">
        <div className="meta-capi-toggles">
          <label className="meta-toggle">
            <input type="checkbox" checked={capiEnabled} disabled={!loaded || busy}
              onChange={e => setCapiEnabled(e.target.checked)} />
            <span><strong>Enable Conversions API (CAPI)</strong> — Send server-side Purchase events for higher ROAS &amp; iOS 14.5+ accuracy</span>
          </label>
          <label className="meta-toggle">
            <input type="checkbox" checked={advancedMatching} disabled={!loaded || busy}
              onChange={e => setAdvancedMatching(e.target.checked)} />
            <span><strong>Automatic Advanced Matching</strong> — SHA-256 hash customer email, phone, and city for higher Event Match Quality</span>
          </label>
        </div>

        <div className="meta-grid">
          <div>
            <label htmlFor="meta-capi-token">
              Conversions API Access Token {hasCapiToken && !clearCapiToken && <span className="meta-saved-pill">Saved</span>}
            </label>
            <input id="meta-capi-token" type="password" className="admin-input" autoComplete="new-password"
              placeholder={hasCapiToken ? 'Saved (enter new token to replace)' : 'Paste EAAB... access token'}
              value={capiToken} onChange={e => { setCapiToken(e.target.value); setClearCapiToken(false); }}
              disabled={!loaded || busy} />
            {hasCapiToken && (
              <label className="meta-clear-token">
                <input type="checkbox" checked={clearCapiToken} onChange={e => setClearCapiToken(e.target.checked)} />
                Remove saved token
              </label>
            )}
          </div>

          <div>
            <label htmlFor="meta-test-code">Test Event Code (optional)</label>
            <input id="meta-test-code" className="admin-input" autoComplete="off"
              placeholder="e.g. TEST12345" maxLength={64} value={testEventCode}
              onChange={e => setTestEventCode(e.target.value)} disabled={!loaded || busy} />
            <p className="meta-help">Use the code from Meta Events Manager → Test Events to verify live delivery.</p>
          </div>
        </div>
      </div>

      <div className="meta-events-list">
        <h3><Zap size={15} /> Tracked Standard E-Commerce Events</h3>
        <div className="meta-events-grid">
          {trackedEvents.map(([name, desc]) => (
            <div key={name} className="meta-event-chip">
              <CheckCircle2 size={14} />
              <div><strong>{name}</strong><span>{desc}</span></div>
            </div>
          ))}
        </div>
      </div>

      {capiStatus && (
        <div className={'meta-capi-status ' + (capiStatus.ok ? 'is-ok' : 'is-err')}>
          <ShieldCheck size={16} />
          <span>
            Last CAPI event ({capiStatus.lastEventName}): {capiStatus.ok ? `Delivered (${capiStatus.eventsReceived} received)` : `Failed — ${capiStatus.error}`}
          </span>
        </div>
      )}

      <div className="meta-actions">
        <button className="admin-btn" type="submit" disabled={!loaded || busy}>
          {busy ? 'Saving…' : 'Save Meta Settings'}
        </button>
        <button className="shipping-toolbar-btn" type="button"
          disabled={!loaded || busy || testing || !pixelId || !capiEnabled || !hasCapiToken}
          onClick={sendTestEvent}>
          {testing ? 'Sending test…' : 'Send Test CAPI Event'}
        </button>
      </div>
      {message && <p className="meta-msg-ok" role="status">{message}</p>}
      {error && <p className="meta-msg-err" role="alert">{error}</p>}
    </form>
  );
}
