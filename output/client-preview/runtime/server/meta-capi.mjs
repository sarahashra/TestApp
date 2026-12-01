import { createHash } from 'node:crypto';
import { getMetaPixelConfig } from './meta-pixel-settings.mjs';

const GRAPH_VERSION = 'v21.0';
const sha256 = value => createHash('sha256').update(value).digest('hex');

function normalizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('20')) return digits;
  if (digits.startsWith('0')) return '20' + digits.slice(1);
  return digits;
}

function buildUserData({ email, phone, firstName, lastName, city, clientIp, userAgent, advancedMatching }) {
  const data = {
    ...(clientIp ? { client_ip_address: clientIp } : {}),
    ...(userAgent ? { client_user_agent: userAgent } : {}),
  };
  if (!advancedMatching) return data;
  if (email && typeof email === 'string' && email.trim()) data.em = [sha256(email.trim().toLowerCase())];
  const normPhone = normalizePhone(phone);
  if (normPhone) data.ph = [sha256(normPhone)];
  if (firstName && typeof firstName === 'string' && firstName.trim()) data.fn = [sha256(firstName.trim().toLowerCase())];
  if (lastName && typeof lastName === 'string' && lastName.trim()) data.ln = [sha256(lastName.trim().toLowerCase())];
  if (city && typeof city === 'string' && city.trim()) data.ct = [sha256(city.trim().toLowerCase().replace(/\s+/g, ''))];
  data.country = [sha256('eg')];
  return data;
}

/**
 * Send a server-side event to Meta Conversions API (CAPI) with deduplication event_id.
 */
export async function sendMetaCapiEvent(store, {
  eventName,
  eventId,
  eventSourceUrl,
  userData = {},
  customData = {},
  clientIp = '',
  userAgent = '',
  forceTestCode = '',
} = {}) {
  const config = getMetaPixelConfig(store);
  if (!config.pixelId || !config.capiEnabled || !config.capiAccessToken) {
    return { sent: false, reason: 'CAPI not enabled or missing credentials.' };
  }

  const event = {
    event_name: eventName,
    event_time: Math.floor(Date.now() / 1000),
    action_source: 'website',
    ...(eventId ? { event_id: eventId } : {}),
    ...(eventSourceUrl ? { event_source_url: eventSourceUrl } : {}),
    user_data: buildUserData({ ...userData, clientIp, userAgent, advancedMatching: config.advancedMatching }),
    ...(Object.keys(customData).length ? { custom_data: customData } : {}),
  };

  const testCode = (forceTestCode || config.testEventCode || '').trim();
  const payload = {
    data: [event],
    ...(testCode ? { test_event_code: testCode } : {}),
  };

  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(config.pixelId)}/events?access_token=${encodeURIComponent(config.capiAccessToken)}`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(7000),
    });
    const body = await response.json().catch(() => ({}));
    const status = {
      lastEventAt: new Date().toISOString(),
      lastEventName: eventName,
      ok: response.ok,
      eventsReceived: body.events_received ?? 0,
      fbtraceId: body.fbtrace_id ?? '',
      error: response.ok ? '' : (body.error?.message || `HTTP ${response.status}`),
    };
    store.setSetting('metaCapiStatus', status);
    return { sent: response.ok, ...status };
  } catch (error) {
    const status = {
      lastEventAt: new Date().toISOString(),
      lastEventName: eventName,
      ok: false,
      eventsReceived: 0,
      fbtraceId: '',
      error: error instanceof Error ? error.message : 'Network error',
    };
    store.setSetting('metaCapiStatus', status);
    return { sent: false, ...status };
  }
}
