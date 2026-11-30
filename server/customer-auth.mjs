import { createHmac, timingSafeEqual } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { getMetaPixelConfig } from './meta-pixel-settings.mjs';
import { loyaltyAccount, recordLoyaltyReferral } from './loyalty.mjs';
import { readStoreSettings, signupEligible } from './store-settings.mjs';

const google = new OAuth2Client();
const cookieName = 'nisa_customer_session';
const sessionLifetime = 7 * 24 * 60 * 60 * 1000;

export function registerCustomerAuth(app, { store, env = process.env, verifyGoogle = options => google.verifyIdToken(options) } = {}) {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const secret = env.CUSTOMER_SESSION_SECRET;
  const origins = (env.GOOGLE_SIGN_IN_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean);
  const enabled = /^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId || '') && secret?.length >= 32 && origins.length > 0;
  const sign = value => createHmac('sha256', secret).update(value).digest('base64url');
  const noStore = (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  };
  const cookieOptions = req => ({
    httpOnly: true, sameSite: 'lax', path: '/api', secure: req.get('origin')?.startsWith('https://') ?? false,
  });

  app.get(['/api/auth/google-config.js', '/api/store/runtime-config.js'], noStore, (_req, res) => {
    const { pixelId, domainVerification } = getMetaPixelConfig(store, env.META_PIXEL_ID ?? '');
    let script = 'window.nisaGoogleSignIn = ' + JSON.stringify(enabled ? { clientId, origins } : null)
      .replaceAll('<', '\\u003c') + ';window.nisaMetaPixelId = ' + JSON.stringify(pixelId) + ';';
    if (domainVerification) {
      script += '(function(){if(typeof document==="undefined"||!document.head)return;if(!document.querySelector(\'meta[name="facebook-domain-verification"]\')){var m=document.createElement("meta");m.name="facebook-domain-verification";m.content=' + JSON.stringify(domainVerification) + ';document.head.appendChild(m);}})();';
    }
    res.type('js').send(script);
  });

  app.post('/api/auth/google-sign-in', noStore, async (req, res) => {
    if (!enabled) return res.status(503).json({ success: false, message: 'Google sign-in is unavailable.' });
    if (!origins.includes(req.get('origin')) || !req.is('application/json')) {
      return res.status(403).json({ success: false, message: 'Sign-in request was not allowed.' });
    }
    const { credential } = req.body || {};
    if (typeof credential !== 'string' || !credential || credential.length > 10000) {
      return res.status(400).json({ success: false, message: 'Missing or invalid Google credential.' });
    }
    let claims;
    try {
      const ticket = await verifyGoogle({ idToken: credential, audience: clientId });
      claims = ticket.getPayload();
    } catch {
      return res.status(401).json({ success: false, message: 'Google could not verify this sign-in.' });
    }
    if (!claims?.sub || !claims.email || claims.email_verified !== true) {
      return res.status(401).json({ success: false, message: 'A verified Google email is required.' });
    }
    const user = { id: `google:${claims.sub}`, name: (claims.name || '').slice(0, 160), email: claims.email, role: 'customer' };
    if (store) {
      const users = store.getSetting('customerDirectory', []);
      const imported = users.find(entry => entry.id.startsWith('customer:') && entry.email.toLowerCase() === user.email.toLowerCase());
      if (imported) user.id = imported.id;
      if (!users.some(entry => entry.id === user.id && entry.googleVerified)) recordLoyaltyReferral(store, user, req.body?.referralCode, users);
      store.setSetting('customerDirectory', [{ ...user, googleVerified: true }, ...users.filter(entry => entry.id !== user.id)]);
    }
    const session = Buffer.from(JSON.stringify({ user, expiresAt: Date.now() + sessionLifetime })).toString('base64url');
    res.cookie(cookieName, `${session}.${sign(session)}`, { ...cookieOptions(req), maxAge: sessionLifetime });
    return res.json({ success: true, data: { user } });
  });

  function customer(req) {
    const cookie = req.headers.cookie?.match(/(?:^|;\s*)nisa_customer_session=([\w.-]+)/)?.[1] || '';
    const [session, signature, extra] = cookie.split('.');
    if (enabled && session && signature?.length === 43 && extra === undefined &&
      timingSafeEqual(Buffer.from(signature), Buffer.from(sign(session)))) {
      try {
        const { user, expiresAt } = JSON.parse(Buffer.from(session, 'base64url').toString());
        if (expiresAt > Date.now()) return user;
      } catch { /* An unreadable session is treated as signed out. */ }
    }
    return null;
  }

  app.get('/api/store/profile', noStore, (req, res) => {
    const user = customer(req);
    if (!user) return res.status(401).json({ success: false, message: 'Not signed in.' });
    return res.json({ success: true, data: { user: { ...user, signupWelcomeEligible: Boolean(store && readStoreSettings(store).signupWelcome.enabled && signupEligible(store, user)) } } });
  });

  app.get('/api/account/loyalty', noStore, (req, res) => {
    const user = customer(req);
    if (!user) return res.status(401).json({ success: false, message: 'Not signed in.' });
    return res.json({ success: true, data: loyaltyAccount(store, user) });
  });

  app.post('/api/auth/sign-out', noStore, (req, res) => {
    if (enabled && !origins.includes(req.get('origin'))) {
      return res.status(403).json({ success: false, message: 'Sign-out request was not allowed.' });
    }
    res.clearCookie(cookieName, cookieOptions(req));
    return res.json({ success: true });
  });

  return customer;
}
