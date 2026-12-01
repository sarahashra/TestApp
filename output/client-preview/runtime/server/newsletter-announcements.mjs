import { createHmac, timingSafeEqual } from 'node:crypto';

export function registerNewsletterAnnouncements(app, store, requireAdmin, env = process.env, request = fetch) {
  const key = env.RESEND_API_KEY;
  const from = env.NEWSLETTER_FROM;
  let origin;
  try {
    const url = new URL(env.STOREFRONT_URL);
    if (url.protocol === 'https:') origin = url.origin;
  } catch { /* Sending is disabled until a public storefront URL is configured. */ }
  const configured = Boolean(key && from && origin);
  const endpoint = '/api/admin/subscribers/announcement';
  const blocked = () => store.getSetting('newsletterUnsubscribed', []);
  const tokenFor = email => createHmac('sha256', env.NEWSLETTER_UNSUBSCRIBE_SECRET || key).update(email).digest('base64url');
  const recipients = () => [...new Set(store.listSubscribers().map(row => row.email.trim().toLowerCase()))]
    .filter(email => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !blocked().includes(email)).sort();

  app.get(endpoint, requireAdmin, (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ success: true, data: { configured, count: recipients().length } });
  });
  app.post(endpoint, requireAdmin, async (req, res) => {
    const { subject, message, sendId, count } = req.body || {};
    const emails = recipients();
    const reject = (status, error) => res.status(status).json({ success: false, message: error });
    if (!configured) return reject(503, 'Newsletter email sending is not configured.');
    if (typeof subject !== 'string' || !subject.trim() || subject.length > 150 || /[\r\n]/.test(subject) ||
      typeof message !== 'string' || !message.trim() || message.length > 10000 ||
      typeof sendId !== 'string' || !/^[0-9a-f-]{36}$/i.test(sendId) || !emails.length) {
      return reject(400, 'Enter a subject and message and confirm the recipients.');
    }
    if (count !== emails.length) return reject(409, 'The recipient count changed. Reopen the announcement and confirm again.');
    if (emails.length > 1000) return reject(400, 'This send supports up to 1,000 recipients.');
    let accepted = 0;
    try {
      for (let offset = 0; offset < emails.length; offset += 100) {
        const batch = emails.slice(offset, offset + 100).map(to => {
          const url = new URL('/api/newsletter/unsubscribe', origin);
          url.search = new URLSearchParams({ email: to, token: tokenFor(to) }).toString();
          return { from, to, subject, text: message + '\n\nUnsubscribe: ' + url.href,
            headers: { 'List-Unsubscribe': '<' + url.href + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } };
        });
        const response = await request('https://api.resend.com/emails/batch', {
          method: 'POST', signal: AbortSignal.timeout(8000),
          headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'Idempotency-Key': 'nisa-newsletter/' + sendId + '/' + offset },
          body: JSON.stringify(batch),
        });
        if (!response.ok) return reject(502, `Email provider accepted ${accepted} recipients before reporting an error. Retry this same announcement to avoid duplicates.`);
        accepted += batch.length;
      }
    } catch {
      return reject(502, `Email provider confirmed ${accepted} recipients. Retry this same announcement to avoid duplicates.`);
    }
    res.json({ success: true, data: { accepted } });
  });

  app.get('/api/newsletter/unsubscribe', (_req, res) => {
    res.set('Cache-Control', 'no-store').type('html').send('<!doctype html><title>Unsubscribe</title><h1>Nisa newsletter</h1><form method="post"><button>Unsubscribe</button></form>');
  });
  app.post('/api/newsletter/unsubscribe', (req, res) => {
    const { email, token } = req.query;
    if (!configured || typeof email !== 'string' || typeof token !== 'string' || !/^[\w-]{43}$/.test(token) ||
      !timingSafeEqual(Buffer.from(token), Buffer.from(tokenFor(email)))) return res.sendStatus(400);
    const list = blocked();
    if (!list.includes(email)) store.setSetting('newsletterUnsubscribed', [...list, email]);
    res.set('Cache-Control', 'no-store').type('text').send('You have unsubscribed from the Nisa newsletter.');
  });
}
