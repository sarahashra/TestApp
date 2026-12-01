import { createHash, createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { OAuth2Client } from 'google-auth-library';
import { getMetaPixelConfig } from './meta-pixel-settings.mjs';
import { loyaltyAccount, recordLoyaltyReferral } from './loyalty.mjs';
import { readStoreSettings, signupEligible } from './store-settings.mjs';
import { sendTransactionalEmail } from './store-notifications.mjs';

const google = new OAuth2Client();
const cookieName = 'nisa_customer_session';
const sessionLifetime = 7 * 24 * 60 * 60 * 1000;
const derive = promisify(scrypt);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const normalizeEmail = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const publicUser = user => ({ id: user.id, name: user.name, email: user.email, role: 'customer' });

export function registerCustomerAuth(app, {
  store, env = process.env, verifyGoogle = options => google.verifyIdToken(options),
  sendEmail = (to, subject, text) => sendTransactionalEmail(to, subject, text, env),
} = {}) {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const secret = env.CUSTOMER_SESSION_SECRET;
  const origins = (env.GOOGLE_SIGN_IN_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean);
  const sessionEnabled = typeof secret === 'string' && secret.length >= 32;
  const googleEnabled = /^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId || '') && sessionEnabled && origins.length > 0;
  const allowedOrigins = new Set(origins);
  const configuredStorefrontOrigin = URL.parse(env.STOREFRONT_URL || '');
  if (configuredStorefrontOrigin && ['http:', 'https:'].includes(configuredStorefrontOrigin.protocol) &&
      !configuredStorefrontOrigin.username && !configuredStorefrontOrigin.password) {
    allowedOrigins.add(configuredStorefrontOrigin.origin);
  }
  const sign = value => createHmac('sha256', secret).update(value).digest('base64url');
  const hashToken = value => createHash('sha256').update(value).digest('hex');
  const challenges = () => store.getSetting('customerAuthChallenges', []);
  const users = () => store.getSetting('customerDirectory', []);
  const fail = (res, status, code, message) => res.status(status).json({ success: false, code, message });
  const noStore = (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  };
  const jsonRequest = req => req.is('application/json');
  const sameOrigin = req => {
    const origin = URL.parse(req.get('origin') || '');
    if (!origin || !['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password ||
        origin.pathname !== '/' || origin.search || origin.hash) return false;
    return origin.host === req.get('host') || allowedOrigins.has(origin.origin);
  };
  const cookieOptions = req => ({
    httpOnly: true, sameSite: 'lax', path: '/api', secure: req.get('origin')?.startsWith('https://') ?? false,
  });
  const issueSession = (req, res, user) => {
    const session = Buffer.from(JSON.stringify({ user: publicUser(user), expiresAt: Date.now() + sessionLifetime })).toString('base64url');
    res.cookie(cookieName, `${session}.${sign(session)}`, { ...cookieOptions(req), maxAge: sessionLifetime });
  };
  const limitHits = new Map();
  function rateLimited(req, action, identity, limit = 12) {
    const now = Date.now();
    const key = action + ':' + (req.ip || 'unknown') + ':' + identity;
    let entry = limitHits.get(key);
    if (!entry || entry.expiresAt <= now) entry = { count: 0, expiresAt: now + 15 * 60_000 };
    entry.count++;
    limitHits.set(key, entry);
    if (limitHits.size > 10_000) {
      for (const [storedKey, value] of limitHits) if (value.expiresAt <= now) limitHits.delete(storedKey);
    }
    return entry.count > limit;
  }

  app.use('/api', (req, res, next) => {
    const origin = URL.parse(req.get('origin') || '');
    const allowed = origin && ['http:', 'https:'].includes(origin.protocol) &&
      !origin.username && !origin.password && origin.pathname === '/' && !origin.search && !origin.hash &&
      allowedOrigins.has(origin.origin);
    if (allowed) {
      res.vary('Origin');
      res.set('Access-Control-Allow-Origin', origin.origin);
      res.set('Access-Control-Allow-Credentials', 'true');
    }
    if (req.method === 'OPTIONS') {
      if (!allowed) return res.sendStatus(403);
      res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.set('Access-Control-Allow-Headers', req.get('access-control-request-headers') || 'Content-Type, Authorization');
      res.set('Access-Control-Max-Age', '600');
      return res.sendStatus(204);
    }
    next();
  });

  function storefrontOrigin(req) {
    const value = env.STOREFRONT_URL || req.get('origin') || '';
    const url = URL.parse(value);
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw new Error('Configure STOREFRONT_URL before sending customer account emails.');
    }
    return url.origin;
  }
  function addChallenge(user, kind, referralCode) {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = Date.now() + (kind === 'verify' ? 24 : 1) * 60 * 60_000;
    const remaining = challenges().filter(row => row.userId !== user.id || row.kind !== kind);
    store.setSetting('customerAuthChallenges', [...remaining, {
      userId: user.id, kind, tokenHash: hashToken(token), expiresAt, ...(referralCode && { referralCode }),
    }]);
    return token;
  }
  async function sendChallenge(req, user, kind, referralCode) {
    const token = addChallenge(user, kind, referralCode);
    const locale = /^\/ar(?:\/|$)/.test(URL.parse(req.get('referer') || '')?.pathname || '') ? 'ar' : 'en';
    const route = kind === 'verify' ? 'verify-email' : 'reset-password';
    const url = `${storefrontOrigin(req)}/${locale}/account/${route}?token=${encodeURIComponent(token)}`;
    const subject = kind === 'verify' ? 'Verify your Nisa account' : 'Reset your Nisa password';
    const instruction = kind === 'verify'
      ? 'Open this link to verify your email address:'
      : 'Open this link to choose a new password:';
    try {
      await sendEmail(user.email, subject, `${instruction}\n\n${url}\n\nThis link expires in ${kind === 'verify' ? '24 hours' : '1 hour'}.`);
    } catch (error) {
      store.setSetting('customerAuthChallenges', challenges().filter(row => row.tokenHash !== hashToken(token)));
      throw error;
    }
  }

  app.get(['/api/auth/google-config.js', '/api/store/runtime-config.js'], noStore, (_req, res) => {
    const { pixelId, domainVerification } = getMetaPixelConfig(store, env.META_PIXEL_ID ?? '');
    let script = 'window.nisaGoogleSignIn = ' + JSON.stringify(googleEnabled ? { clientId, origins } : null)
      .replaceAll('<', '\\u003c') + ';window.nisaMetaPixelId = ' + JSON.stringify(pixelId) + ';';
    if (domainVerification) {
      script += '(function(){if(typeof document==="undefined"||!document.head)return;if(!document.querySelector(\'meta[name="facebook-domain-verification"]\')){var m=document.createElement("meta");m.name="facebook-domain-verification";m.content=' + JSON.stringify(domainVerification) + ';document.head.appendChild(m);}})();';
    }
    res.type('js').send(script);
  });

  app.post('/api/auth/google-sign-in', noStore, async (req, res) => {
    if (!googleEnabled) return res.status(503).json({ success: false, message: 'Google sign-in is unavailable.' });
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
    const email = normalizeEmail(claims.email);
    const existing = store ? users().find(entry => normalizeEmail(entry.email) === email) : undefined;
    const user = {
      ...existing, id: existing?.id ?? `google:${claims.sub}`,
      name: (claims.name || existing?.name || '').slice(0, 160), email, role: 'customer',
      emailVerified: true, googleVerified: true,
    };
    if (store) {
      const currentUsers = users();
      if (!existing?.googleVerified) recordLoyaltyReferral(store, user, req.body?.referralCode, currentUsers);
      store.setSetting('customerDirectory', [{ ...user }, ...currentUsers.filter(entry => entry.id !== user.id)]);
    }
    issueSession(req, res, user);
    return res.json({ success: true, data: { user: publicUser(user) } });
  });

  function customer(req) {
    const cookie = req.headers.cookie?.match(/(?:^|;\s*)nisa_customer_session=([\w.-]+)/)?.[1] || '';
    const [session, signature, extra] = cookie.split('.');
    if (sessionEnabled && session && signature?.length === 43 && extra === undefined &&
      timingSafeEqual(Buffer.from(signature), Buffer.from(sign(session)))) {
      try {
        const { user, expiresAt } = JSON.parse(Buffer.from(session, 'base64url').toString());
        if (expiresAt > Date.now()) return user;
      } catch { /* An unreadable session is treated as signed out. */ }
    }
    return null;
  }

  app.post('/api/auth/check-email', noStore, (req, res) => {
    const email = normalizeEmail(req.body?.email);
    if (!jsonRequest(req) || !sameOrigin(req)) return fail(res, 403, 'errors.auth.request_not_allowed', 'Sign-in request was not allowed.');
    if (!emailPattern.test(email) || email.length > 254) return fail(res, 400, 'errors.auth.invalid_email', 'Enter a valid email address.');
    if (rateLimited(req, 'check-email', email, 20)) return fail(res, 429, 'errors.auth.too_many_requests', 'Please try again later.');
    const available = !users().some(user => normalizeEmail(user.email) === email);
    return res.json({ success: true, data: { available } });
  });

  app.post('/api/auth/sign-up', noStore, async (req, res) => {
    const body = req.body || {};
    const email = normalizeEmail(body.email);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!jsonRequest(req) || !sameOrigin(req)) return fail(res, 403, 'errors.auth.request_not_allowed', 'Sign-in request was not allowed.');
    if (!sessionEnabled) return fail(res, 503, 'errors.auth.unavailable', 'Customer sign-in is not configured on this server.');
    if (!emailPattern.test(email) || email.length > 254 || !name || name.length > 160 ||
        typeof body.password !== 'string' || body.password.length < 6 || body.password.length > 128) {
      return fail(res, 400, 'errors.auth.invalid_signup', 'Enter a valid name, email, and password of at least 6 characters.');
    }
    if (rateLimited(req, 'sign-up', email, 5)) return fail(res, 429, 'errors.auth.too_many_requests', 'Please try again later.');
    if (users().some(user => normalizeEmail(user.email) === email)) {
      return fail(res, 409, 'errors.auth.user_exists', 'An account already uses this email address.');
    }
    const salt = randomBytes(24).toString('hex');
    const passwordHash = (await derive(body.password, salt, 64)).toString('hex');
    const user = { id: 'customer:' + randomUUID(), name, email, role: 'customer', salt, passwordHash,
      emailVerified: false, createdAt: new Date().toISOString() };
    store.setSetting('customerDirectory', [user, ...users()]);
    try {
      await sendChallenge(req, user, 'verify', typeof body.referralCode === 'string' ? body.referralCode.slice(0, 20) : '');
    } catch (error) {
      store.setSetting('customerDirectory', users().filter(row => row.id !== user.id));
      console.error('Could not send customer verification email:', error);
      return fail(res, 503, 'errors.auth.email_unavailable', 'We could not send the verification email. Please try again later.');
    }
    return res.status(201).json({ success: true, data: { verificationRequired: true, email } });
  });

  app.post('/api/auth/sign-in', noStore, async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;
    if (!jsonRequest(req) || !sameOrigin(req)) return fail(res, 403, 'errors.auth.request_not_allowed', 'Sign-in request was not allowed.');
    if (!sessionEnabled) return fail(res, 503, 'errors.auth.unavailable', 'Customer sign-in is not configured on this server.');
    if (typeof password !== 'string' || password.length > 128 || !emailPattern.test(email) || email.length > 254) {
      return fail(res, 400, 'errors.auth.invalid_credentials', 'Enter a valid email and password.');
    }
    if (rateLimited(req, 'sign-in', email, 10)) return fail(res, 429, 'errors.auth.too_many_requests', 'Please try again later.');
    const user = users().find(row => normalizeEmail(row.email) === email && row.passwordHash && row.salt);
    const expected = user ? Buffer.from(user.passwordHash, 'hex') : Buffer.alloc(64);
    const actual = await derive(password, user?.salt ?? 'nisa-customer-auth-invalid-salt', expected.length);
    if (!user || expected.length !== actual.length || !timingSafeEqual(actual, expected)) {
      return fail(res, 401, 'errors.auth.invalid_credentials', 'Invalid email or password.');
    }
    if (user.emailVerified !== true && user.googleVerified !== true) {
      return fail(res, 403, 'errors.auth.email_not_verified', 'Verify your email address before signing in.');
    }
    issueSession(req, res, user);
    return res.json({ success: true, data: { token: randomUUID(), user: publicUser(user) } });
  });

  app.post('/api/auth/verify-email', noStore, (req, res) => {
    if (!jsonRequest(req) || !sameOrigin(req)) return fail(res, 403, 'errors.auth.request_not_allowed', 'Sign-in request was not allowed.');
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    if (!token || token.length > 200) return fail(res, 400, 'errors.auth.invalid_token', 'This verification link is invalid or expired.');
    const hash = hashToken(token);
    const challenge = challenges().find(row => row.kind === 'verify' && row.tokenHash === hash && row.expiresAt > Date.now());
    const user = challenge && users().find(row => row.id === challenge.userId);
    if (!challenge || !user) return fail(res, 400, 'errors.auth.invalid_token', 'This verification link is invalid or expired.');
    const verified = { ...user, emailVerified: true };
    store.setSetting('customerDirectory', [verified, ...users().filter(row => row.id !== user.id)]);
    store.setSetting('customerAuthChallenges', challenges().filter(row => row.tokenHash !== hash));
    recordLoyaltyReferral(store, verified, challenge.referralCode, users().filter(row => row.id !== user.id));
    return res.json({ success: true, data: { email: verified.email } });
  });

  app.post('/api/auth/resend-verification', noStore, async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    if (!jsonRequest(req) || !sameOrigin(req)) return fail(res, 403, 'errors.auth.request_not_allowed', 'Sign-in request was not allowed.');
    if (!emailPattern.test(email) || email.length > 254) return fail(res, 400, 'errors.auth.invalid_email', 'Enter a valid email address.');
    if (rateLimited(req, 'resend-verification', email, 3)) return fail(res, 429, 'errors.auth.too_many_requests', 'Please try again later.');
    const user = users().find(row => normalizeEmail(row.email) === email && row.passwordHash && row.emailVerified !== true);
    if (user) {
      try { await sendChallenge(req, user, 'verify'); }
      catch (error) {
        console.error('Could not resend customer verification email:', error);
        return fail(res, 503, 'errors.auth.email_unavailable', 'We could not send the verification email. Please try again later.');
      }
    }
    return res.json({ success: true, message: 'If an unverified account exists, a verification email has been sent.' });
  });

  app.post('/api/auth/forgot-password', noStore, async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    if (!jsonRequest(req) || !sameOrigin(req)) return fail(res, 403, 'errors.auth.request_not_allowed', 'Sign-in request was not allowed.');
    if (!emailPattern.test(email) || email.length > 254) return fail(res, 400, 'errors.auth.invalid_email', 'Enter a valid email address.');
    if (rateLimited(req, 'forgot-password', email, 3)) return fail(res, 429, 'errors.auth.too_many_requests', 'Please try again later.');
    const user = users().find(row => normalizeEmail(row.email) === email && row.passwordHash && row.emailVerified === true);
    if (user) {
      try { await sendChallenge(req, user, 'reset'); }
      catch (error) { console.error('Could not send customer password reset email:', error); }
    }
    return res.json({ success: true, message: 'If an account exists for this email, password reset instructions have been sent.' });
  });

  app.post('/api/auth/reset-password', noStore, async (req, res) => {
    if (!jsonRequest(req) || !sameOrigin(req)) return fail(res, 403, 'errors.auth.request_not_allowed', 'Sign-in request was not allowed.');
    if (!sessionEnabled) return fail(res, 503, 'errors.auth.unavailable', 'Customer sign-in is not configured on this server.');
    const { token, password, confirmPassword } = req.body || {};
    if (typeof token !== 'string' || token.length > 200 || typeof password !== 'string' ||
        password.length < 6 || password.length > 128 || (confirmPassword !== undefined && confirmPassword !== password)) {
      return fail(res, 400, 'errors.auth.invalid_password', 'Choose a matching password of at least 6 characters.');
    }
    const tokenHash = hashToken(token);
    const challenge = challenges().find(row => row.kind === 'reset' && row.tokenHash === tokenHash && row.expiresAt > Date.now());
    const user = challenge && users().find(row => row.id === challenge.userId && row.emailVerified === true);
    if (!challenge || !user) return fail(res, 400, 'errors.auth.invalid_token', 'This password reset link is invalid or expired.');
    const salt = randomBytes(24).toString('hex');
    const passwordHash = (await derive(password, salt, 64)).toString('hex');
    const updated = { ...user, salt, passwordHash, updatedAt: new Date().toISOString() };
    store.setSetting('customerDirectory', [updated, ...users().filter(row => row.id !== user.id)]);
    store.setSetting('customerAuthChallenges', challenges().filter(row => row.userId !== user.id));
    issueSession(req, res, updated);
    return res.json({ success: true, data: { user: publicUser(updated) } });
  });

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
    if (req.get('origin') && ((googleEnabled && !origins.includes(req.get('origin'))) ||
        (!googleEnabled && !sameOrigin(req)))) {
      return res.status(403).json({ success: false, message: 'Sign-out request was not allowed.' });
    }
    res.clearCookie(cookieName, cookieOptions(req));
    return res.json({ success: true });
  });

  return customer;
}
