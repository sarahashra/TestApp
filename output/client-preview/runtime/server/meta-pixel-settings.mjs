import { sendMetaCapiEvent } from './meta-capi.mjs';

const setting = 'metaPixelId';
const configSetting = 'metaPixelConfig';
const validId = /^\d{5,30}$/;

export function getMetaPixelId(store, fallback = process.env.META_PIXEL_ID) {
  const value = store?.getSetting(setting, fallback) ?? fallback;
  const id = typeof value === 'string' ? value.trim() : '';
  return validId.test(id) ? id : '';
}

export function getMetaPixelConfig(store, fallback = process.env.META_PIXEL_ID) {
  const pixelId = getMetaPixelId(store, fallback);
  const saved = store?.getSetting(configSetting, {}) ?? {};
  return {
    pixelId,
    capiEnabled: saved.capiEnabled === true,
    capiAccessToken: typeof saved.capiAccessToken === 'string' ? saved.capiAccessToken : '',
    testEventCode: typeof saved.testEventCode === 'string' ? saved.testEventCode : '',
    domainVerification: typeof saved.domainVerification === 'string' ? saved.domainVerification : '',
    advancedMatching: saved.advancedMatching !== false,
  };
}

function publicMetaConfig(store, fallback) {
  const cfg = getMetaPixelConfig(store, fallback);
  const status = store?.getSetting('metaCapiStatus', null);
  return {
    pixelId: cfg.pixelId,
    capiEnabled: cfg.capiEnabled,
    hasCapiToken: Boolean(cfg.capiAccessToken),
    testEventCode: cfg.testEventCode,
    domainVerification: cfg.domainVerification,
    advancedMatching: cfg.advancedMatching,
    capiStatus: status,
  };
}

export function registerMetaPixelSettings(app, store, requireAdmin, fallback) {
  const path = '/api/admin/meta-pixel';
  app.get(path, requireAdmin, (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ success: true, data: publicMetaConfig(store, fallback) });
  });

  app.put(path, requireAdmin, (req, res) => {
    const pixelId = typeof req.body?.pixelId === 'string' ? req.body.pixelId.trim() : null;
    if (pixelId === null || (pixelId !== '' && !validId.test(pixelId))) {
      return res.status(400).json({ success: false, message: 'Enter a numeric Meta Pixel ID or leave the field empty to disable it.' });
    }
    const previous = getMetaPixelConfig(store, fallback);
    const nextToken = typeof req.body?.capiAccessToken === 'string' && req.body.capiAccessToken.trim()
      ? req.body.capiAccessToken.trim().slice(0, 500)
      : req.body?.clearCapiToken === true ? '' : previous.capiAccessToken;
    const testEventCode = typeof req.body?.testEventCode === 'string'
      ? req.body.testEventCode.trim().slice(0, 64)
      : previous.testEventCode;
    const domainVerification = typeof req.body?.domainVerification === 'string'
      ? req.body.domainVerification.trim().slice(0, 120)
      : previous.domainVerification;

    if (domainVerification && !/^[a-z0-9_-]{6,120}$/i.test(domainVerification)) {
      return res.status(400).json({ success: false, message: 'Enter a valid Meta domain verification code.' });
    }

    store.setSetting(setting, pixelId);
    store.setSetting(configSetting, {
      capiEnabled: typeof req.body?.capiEnabled === 'boolean' ? req.body.capiEnabled : previous.capiEnabled,
      capiAccessToken: nextToken,
      testEventCode,
      domainVerification,
      advancedMatching: typeof req.body?.advancedMatching === 'boolean' ? req.body.advancedMatching : previous.advancedMatching,
    });
    return res.json({ success: true, data: publicMetaConfig(store, fallback) });
  });

  app.post(path + '/test', requireAdmin, async (req, res) => {
    const cfg = getMetaPixelConfig(store, fallback);
    if (!cfg.pixelId) return res.status(400).json({ success: false, message: 'Save a Meta Pixel ID first.' });
    if (!cfg.capiEnabled || !cfg.capiAccessToken) {
      return res.status(400).json({ success: false, message: 'Enable Conversions API and save an Access Token first.' });
    }
    const protocol = req.get('x-forwarded-proto') === 'https' ? 'https' : req.protocol;
    const origin = process.env.STOREFRONT_URL || `${protocol}://${req.get('host')}`;
    const result = await sendMetaCapiEvent(store, {
      eventName: 'PageView',
      eventId: 'nisa-test-' + Date.now(),
      eventSourceUrl: origin,
      userData: { email: req.admin?.email || 'test@nisa.local' },
      clientIp: req.ip,
      userAgent: req.get('user-agent') || '',
      forceTestCode: typeof req.body?.testEventCode === 'string' ? req.body.testEventCode.trim() : '',
    });
    if (!result.sent) {
      return res.status(502).json({ success: false, message: result.error || 'Meta rejected the test event.', data: result });
    }
    return res.json({ success: true, data: result });
  });
}
