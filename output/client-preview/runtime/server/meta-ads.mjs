import { getMetaPixelConfig } from './meta-pixel-settings.mjs';

const GRAPH_VERSION = 'v21.0';
const configKey = 'metaAdsConfig';
const campaignsKey = 'metaAdsCampaigns';

function readConfig(store) {
  const saved = store.getSetting(configKey, {}) ?? {};
  return {
    catalogId: typeof saved.catalogId === 'string' ? saved.catalogId : '',
    adAccountId: typeof saved.adAccountId === 'string' ? saved.adAccountId : '',
    pageId: typeof saved.pageId === 'string' ? saved.pageId : '',
    accessToken: typeof saved.accessToken === 'string' ? saved.accessToken : '',
    lastSync: saved.lastSync ?? null,
  };
}

function publicConfig(store) {
  const cfg = readConfig(store);
  return {
    catalogId: cfg.catalogId,
    adAccountId: cfg.adAccountId,
    pageId: cfg.pageId,
    hasAccessToken: Boolean(cfg.accessToken),
    lastSync: cfg.lastSync,
    campaigns: store.getSetting(campaignsKey, []).slice(0, 20),
  };
}

function resolveOrigin(req) {
  const protocol = req.get('x-forwarded-proto') === 'https' ? 'https' : req.protocol;
  return process.env.STOREFRONT_URL || `${protocol}://${req.get('host')}`;
}

async function graphPost(path, token, body) {
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${path}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) {
    throw new Error(data.error?.error_user_msg || data.error?.message || `Meta API error (${response.status})`);
  }
  return data;
}

export function registerMetaAds(app, store, requireAdmin) {
  const base = '/api/admin/meta-ads';

  app.get(base + '/config', requireAdmin, (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ success: true, data: publicConfig(store) });
  });

  app.put(base + '/config', requireAdmin, (req, res) => {
    const prev = readConfig(store);
    const catalogId = typeof req.body?.catalogId === 'string' ? req.body.catalogId.trim() : prev.catalogId;
    const adAccountId = typeof req.body?.adAccountId === 'string' ? req.body.adAccountId.trim().replace(/^act_/i, '') : prev.adAccountId;
    const pageId = typeof req.body?.pageId === 'string' ? req.body.pageId.trim() : prev.pageId;
    if (catalogId && !/^\d{5,30}$/.test(catalogId)) {
      return res.status(400).json({ success: false, message: 'Enter a valid numeric Meta Catalog ID.' });
    }
    if (adAccountId && !/^\d{5,30}$/.test(adAccountId)) {
      return res.status(400).json({ success: false, message: 'Enter a valid numeric Ad Account ID.' });
    }
    if (pageId && !/^\d{5,30}$/.test(pageId)) {
      return res.status(400).json({ success: false, message: 'Enter a valid numeric Facebook Page ID.' });
    }
    const accessToken = typeof req.body?.accessToken === 'string' && req.body.accessToken.trim()
      ? req.body.accessToken.trim().slice(0, 600)
      : req.body?.clearAccessToken === true ? '' : prev.accessToken;

    store.setSetting(configKey, { ...prev, catalogId, adAccountId, pageId, accessToken });
    return res.json({ success: true, data: publicConfig(store) });
  });

  app.post('/api/admin/meta-catalog/sync', requireAdmin, async (req, res) => {
    const cfg = readConfig(store);
    const pixelCfg = getMetaPixelConfig(store);
    const token = cfg.accessToken || pixelCfg.capiAccessToken;
    if (!cfg.catalogId) return res.status(400).json({ success: false, message: 'Save your Meta Catalog ID first.' });
    if (!token) return res.status(400).json({ success: false, message: 'Save a Meta Access Token first.' });

    const origin = resolveOrigin(req);
    const products = store.listProducts({ activeOnly: true });
    const requests = [];
    for (const p of products) {
      const title = p.name?.ar || p.name?.en;
      const slug = p.slug?.ar || p.slug?.en;
      const imgPath = p.defaultImage || p.colors?.find(c => c.imageUrl)?.imageUrl;
      if (!p.id || !title || !slug || !imgPath || !Number.isFinite(p.price) || p.price <= 0) continue;
      let image_url = '';
      try { image_url = new URL(imgPath, origin).href; } catch { continue; }
      const url = new URL('/ar/product/' + encodeURIComponent(slug), origin).href;
      const description = (p.description?.ar || p.description?.en || title).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      requests.push({
        method: 'UPDATE',
        retailer_id: String(p.id),
        data: {
          name: title.slice(0, 150),
          description: description.slice(0, 5000),
          availability: (p.stock ?? 0) > 0 ? 'in stock' : 'out of stock',
          condition: 'new',
          price: Math.round(p.price * 100),
          currency: 'EGP',
          ...(p.discountPrice > 0 && p.discountPrice < p.price ? { sale_price: Math.round(p.discountPrice * 100) } : {}),
          url,
          image_url,
          brand: 'Nisa',
        },
      });
    }
    if (!requests.length) {
      return res.status(400).json({ success: false, message: 'No eligible active products to sync.' });
    }

    try {
      const result = await graphPost(`${encodeURIComponent(cfg.catalogId)}/items_batch`, token, {
        item_type: 'PRODUCT_ITEM',
        requests: requests.slice(0, 100),
      });
      const lastSync = { at: new Date().toISOString(), count: requests.length, ok: true, handles: result.handles?.length ?? 0 };
      store.setSetting(configKey, { ...cfg, lastSync });
      return res.json({ success: true, data: { lastSync, syncedCount: requests.length } });
    } catch (error) {
      const lastSync = { at: new Date().toISOString(), count: 0, ok: false, error: error instanceof Error ? error.message : 'Sync failed' };
      store.setSetting(configKey, { ...cfg, lastSync });
      return res.status(502).json({ success: false, message: lastSync.error, data: { lastSync } });
    }
  });

  app.post(base + '/campaign', requireAdmin, async (req, res) => {
    const cfg = readConfig(store);
    const pixelCfg = getMetaPixelConfig(store);
    const token = cfg.accessToken || pixelCfg.capiAccessToken;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : '';
    const objective = req.body?.objective === 'OUTCOME_TRAFFIC' ? 'OUTCOME_TRAFFIC' : 'OUTCOME_SALES';
    const dailyBudget = Number(req.body?.dailyBudget);
    const headline = typeof req.body?.headline === 'string' ? req.body.headline.trim().slice(0, 120) : 'Shop Nisa Collection';
    const primaryText = typeof req.body?.primaryText === 'string' ? req.body.primaryText.trim().slice(0, 500) : 'Discover Nisa modest fashion with delivery across Egypt.';
    const status = req.body?.startPaused === false ? 'ACTIVE' : 'PAUSED';

    if (!name) return res.status(400).json({ success: false, message: 'Enter a campaign name.' });
    if (!Number.isFinite(dailyBudget) || dailyBudget < 50) {
      return res.status(400).json({ success: false, message: 'Enter a daily budget of at least 50 EGP.' });
    }
    if (!cfg.adAccountId || !cfg.pageId || !token) {
      return res.status(400).json({
        success: false,
        message: 'Connect your Ad Account ID, Facebook Page ID, and Access Token in Meta Ads Connection first.',
      });
    }
    if (objective === 'OUTCOME_SALES' && !cfg.catalogId) {
      return res.status(400).json({ success: false, message: 'Enter your Meta Catalog ID for Catalog Sales campaigns.' });
    }

    const origin = resolveOrigin(req);
    const act = `act_${cfg.adAccountId}`;
    try {
      const campaign = await graphPost(`${act}/campaigns`, token, {
        name,
        objective,
        status,
        special_ad_categories: [],
        ...(objective === 'OUTCOME_SALES' ? { promoted_object: { product_catalog_id: cfg.catalogId } } : {}),
      });
      const adSet = await graphPost(`${act}/adsets`, token, {
        name: `${name} — Ad Set`,
        campaign_id: campaign.id,
        daily_budget: Math.round(dailyBudget * 100),
        billing_event: 'IMPRESSIONS',
        optimization_goal: objective === 'OUTCOME_SALES' ? 'OFFSITE_CONVERSIONS' : 'LINK_CLICKS',
        bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
        targeting: { geo_locations: { countries: ['EG'] }, age_min: 18, age_max: 55 },
        status,
        ...(objective === 'OUTCOME_SALES' && pixelCfg.pixelId
          ? { promoted_object: { pixel_id: pixelCfg.pixelId, custom_event_type: 'PURCHASE' } }
          : {}),
      });
      const creative = await graphPost(`${act}/adcreatives`, token, {
        name: `${name} — Creative`,
        object_story_spec: {
          page_id: cfg.pageId,
          link_data: {
            link: origin,
            message: primaryText,
            name: headline,
            call_to_action: { type: 'SHOP_NOW', value: { link: origin } },
          },
        },
      });
      const ad = await graphPost(`${act}/ads`, token, {
        name: `${name} — Ad`,
        adset_id: adSet.id,
        creative: { creative_id: creative.id },
        status,
      });

      const record = {
        id: campaign.id,
        adSetId: adSet.id,
        adId: ad.id,
        name,
        objective,
        dailyBudget,
        status,
        createdAt: new Date().toISOString(),
      };
      const existing = store.getSetting(campaignsKey, []);
      store.setSetting(campaignsKey, [record, ...existing].slice(0, 50));
      return res.status(201).json({ success: true, data: record });
    } catch (error) {
      return res.status(502).json({
        success: false,
        message: error instanceof Error ? error.message : 'Meta Ads API could not create the campaign.',
      });
    }
  });
}
