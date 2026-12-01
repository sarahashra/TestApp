import { randomUUID } from 'node:crypto';

const issuesKey = 'frontendIssues';
const activityKey = 'adminActivities';
const keepRecent = (store, key, entry) => store.setSetting(key, [entry, ...store.getSetting(key, []).slice(0, 199)]);

export function registerAdminMonitoring(app, store, requireAdmin) {
  app.use('/api/admin', (req, res, next) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
    const sendJson = res.json.bind(res);
    const path = req.path;
    res.json = payload => {
      const admin = req.admin || (path === '/login' ? payload?.data?.user : undefined);
      if (admin && res.statusCode < 400 && payload?.success === true) {
        const action = path === '/login' ? 'Login' : path === '/logout' ? 'Logout' :
          ({ POST: 'Create', PUT: 'Update', PATCH: 'Update', DELETE: 'Delete' })[req.method];
        keepRecent(store, activityKey, {
          id: randomUUID(), createdAt: new Date().toISOString(), actor: admin.name || admin.email,
          actorId: admin.id, method: req.method, path, action, statusCode: res.statusCode,
        });
      }
      return sendJson(payload);
    };
    next();
  });

  app.post('/api/logs/frontend-errors', (req, res) => {
    const { errorKind, statusCode, method, apiEndpoint } = req.body || {};
    if (!['http', 'runtime'].includes(errorKind) || !Number.isInteger(statusCode) || statusCode < 0 || statusCode > 599) {
      return res.status(400).json({ success: false });
    }
    // Retain the endpoint category only. URLs, request bodies, stacks and customer identifiers can contain private data.
    const admin = req.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
    const actor = admin && store.getSession?.(admin);
    const path = typeof apiEndpoint === 'string' ? apiEndpoint.match(
      actor ? /^\/(?:api\/)?(admin\/[a-z-]{1,32})(?:\/|\?|$)/i : /^\/(?:api\/)?([a-z-]{1,32})(?:\/|\?|$)/i
    )?.[1] : undefined;
    const entry = {
      id: randomUUID(), createdAt: new Date().toISOString(), kind: errorKind, statusCode,
      method: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'CLIENT'].includes(method) ? method : '',
      path: path || '', source: actor ? 'Admin' : 'Storefront', actorId: actor?.id,
      message: errorKind === 'runtime' ? 'Client runtime error' : statusCode ? `HTTP ${statusCode}` : 'Network error',
    };
    const previous = store.getSetting(issuesKey, []);
    const match = previous.find(row => ['kind', 'statusCode', 'method', 'path', 'source', 'actorId'].every(key => row[key] === entry[key]));
    store.setSetting(issuesKey, [{ ...entry, id: match?.id || entry.id, count: (match?.count || 0) + 1 },
      ...previous.filter(row => row.id !== match?.id).slice(0, 199)]);
    return res.json({ success: true });
  });

  app.get('/api/admin/monitoring/:type', requireAdmin, (req, res) => {
    const { type } = req.params;
    if (!['user-issues', 'admin-activities'].includes(type)) return res.sendStatus(404);
    return res.set('Cache-Control', 'no-store').json({
      success: true, data: { entries: store.getSetting(type === 'user-issues' ? issuesKey : activityKey, []) },
    });
  });
}
