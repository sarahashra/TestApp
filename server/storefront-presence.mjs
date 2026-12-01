import { createHash } from 'node:crypto';

const presenceKey = 'storefrontPresence';
const trafficKey = 'storefrontTraffic';
const promptKey = 'storefrontUpdatePrompts';
const liveWindow = 60_000;
const maxVisitors = 500;

function publicPage(input) {
  if (typeof input !== 'string') return '/';
  const path = input.split(/[?#]/, 1)[0];
  // Keep only public storefront paths. Account and checkout identifiers are omitted.
  if (/^\/(?:en|ar)(?:\/(?:catalog|product\/[\p{L}\p{N}_%-]{1,120}|page\/[a-z-]{1,40}))?\/?$/u.test(path)) {
    return path.replace(/\/$/, '');
  }
  return '/';
}

export function registerStorefrontPresence(app, store, requireAdmin) {
  const live = now => store.getSetting(presenceKey, []).filter(entry => now - entry.lastSeen < liveWindow);

  app.post('/api/analytics/ping', (req, res) => {
    const {sessionId, page, leaving, userId} = req.body || {};
    if (typeof sessionId !== 'string' || !/^[a-z0-9-]{10,80}$/i.test(sessionId)) {
      return res.status(400).json({success:false});
    }
    const now = Date.now();
    const id = createHash('sha256').update(sessionId).digest('hex').slice(0, 24);
    const entries = live(now);
    const previous = entries.find(entry => entry.id === id);
    const others = entries.filter(entry => entry.id !== id);
    if (leaving === true && !previous) return res.json({success:true});
    if (leaving !== true) {
      const currentPage = publicPage(page);
      if (!previous || previous.currentPage !== currentPage) {
        const cutoff = now - 90 * 86400000;
        const views = store.getSetting(trafficKey, []).filter(view => view.at >= cutoff);
        store.setSetting(trafficKey, [...views.slice(-19999), { at: now, page: currentPage, id }]);
      }
      const recentPages = [...new Set([currentPage, ...(previous?.recentPages || [])])].slice(0, 4);
      others.push({id, currentPage, recentPages, signedIn:typeof userId === 'string' && Boolean(userId), lastSeen:now});
    }
    store.setSetting(presenceKey, others.slice(-maxVisitors));
    return res.json({success:true});
  });

  app.get('/api/admin/live-visitors', requireAdmin, (_req, res) => {
    res.set('Cache-Control', 'no-store').json({success:true, data:{sessions:live(Date.now()).reverse()}});
  });
  app.post('/api/analytics/app-update-prompt', (req, res) => {
    const { sessionId } = req.body || {};
    if (typeof sessionId !== 'string' || !/^[a-z0-9-]{10,80}$/i.test(sessionId)) return res.status(400).json({ success: false });
    const at = Date.now();
    const id = createHash('sha256').update(sessionId).digest('hex').slice(0, 24);
    const events = store.getSetting(promptKey, []).filter(event => event.at >= at - 90 * 86400000);
    store.setSetting(promptKey, [...events.slice(-19999), { at, id }]);
    res.json({ success: true });
  });
  app.get('/api/admin/traffic', requireAdmin, (req, res) => {
    const days = [1, 7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
    const time = Date.now() - days * 86400000;
    const views = store.getSetting(trafficKey, []).filter(view => view.at >= time);
    const pages = new Map();
    const daily = new Map();
    for (const view of views) {
      const date = new Date(view.at).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
      pages.set(view.page, (pages.get(view.page) || 0) + 1);
      daily.set(date, (daily.get(date) || 0) + 1);
    }
    const prompts = store.getSetting(promptKey, []).filter(event => event.at >= time);
    res.set('Cache-Control', 'no-store').json({ success: true, data: {
      views: views.length, sessions: new Set(views.map(view => view.id)).size,
      pages: [...pages].sort((a, b) => b[1] - a[1]), daily: [...daily].sort(),
      prompts: prompts.length, promptSessions: new Set(prompts.map(event => event.id)).size,
    } });
  });
}
