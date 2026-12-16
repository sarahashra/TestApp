import nodemailer from 'nodemailer';
import { timingSafeEqual } from 'node:crypto';

const settings = store => store.getSetting('storeNotifications', {});
const validEmail = value => typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const recipients = (config, event) => config.email || (event === 'newOrders' ? config.legacyEmail : '') ||
  process.env.STORE_NOTIFICATION_EMAIL || process.env.ADMIN_EMAIL;

export async function sendTransactionalEmail(to, subject, text, env = process.env) {
  if (!validEmail(to)) throw new Error('Enter a notification email address.');
  const from = env.NOTIFICATION_FROM || env.SMTP_FROM || env.SMTP_USER;
  const gmailUser = typeof env.SMTP_USER === 'string' && /@gmail\.com$/i.test(env.SMTP_USER.trim());
  const smtpHost = env.SMTP_HOST || (gmailUser && env.SMTP_PASS ? 'smtp.gmail.com' : '');
  if (smtpHost && from) {
    const port = Number(env.SMTP_PORT || (smtpHost === 'smtp.gmail.com' && !env.SMTP_HOST ? 465 : 587));
    const transport = nodemailer.createTransport({ host: smtpHost, port, secure: port === 465,
      ...(env.SMTP_USER && { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } }),
      connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 8000 });
    await transport.sendMail({ from, to, subject, text });
  } else if (env.RESEND_API_KEY && (from || env.LOYALTY_FROM)) {
    const response = await fetch('https://api.resend.com/emails', { method: 'POST', signal: AbortSignal.timeout(7000),
      headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: from || env.LOYALTY_FROM, to: [to], subject, text }) });
    if (!response.ok) throw new Error('The email provider could not send the message.');
  } else throw new Error('Configure SMTP or Resend on the server to send email.');
}

const email = (to, subject, text) => sendTransactionalEmail(to, subject, text);

async function whatsapp(config, text) {
  const phone = config.whatsappNumber || process.env.CALLMEBOT_PHONE;
  const apikey = config.callMeBotKey || process.env.CALLMEBOT_API_KEY;
  if (!/^\d{8,15}$/.test(phone || '') || !apikey) return false;
  const params = new URLSearchParams({ phone, apikey, text: text.slice(0, 1500) });
  const response = await fetch('https://api.callmebot.com/whatsapp.php?' + params, { redirect: 'error', signal: AbortSignal.timeout(6000) });
  return response.ok;
}

const subjects = { newOrders: 'New order', cancellations: 'Order cancelled', refunds: 'Refund update',
  feedback: 'New feedback', subscribers: 'New subscriber', contact: 'New contact message', chatHandoff: 'Customer waiting in AI Chat' };

export async function sendTestNotification(store, address) {
  const to = typeof address === 'string' && address.trim() ? address.trim() : recipients(settings(store), 'newOrders');
  try {
    await email(to, 'Nisa test order notification', 'Your store can deliver order notifications to this address.');
  } catch (error) {
    throw new Error(/^(Enter|Configure)/.test(error.message) ? error.message : 'The email provider could not send the test message.');
  }
}

export async function notifyStore(store, event, summary) {
  const config = settings(store);
  const tasks = [];
  const to = recipients(config, event);
  if (subjects[event] && config[event] && to) tasks.push(email(to, 'Nisa — ' + subjects[event], summary));
  if ((event === 'newOrders' && config.whatsappEnabled) || event === 'chatHandoff') tasks.push(whatsapp(config, summary));
  await Promise.allSettled(tasks);
}

export function overdueOrders(store) {
  const config = settings(store);
  if (!config.pendingEnabled) return [];
  const cutoff = Date.now() - (config.pendingMinutes || 120) * 60_000;
  return (store.listOrders?.() ?? []).filter(order => order.status === 'pending' && Date.parse(order.created_at) <= cutoff);
}

export async function sendPendingReminders(store) {
  const config = settings(store);
  if (!config.pendingWhatsapp) return 0;
  const announced = new Set(store.getSetting('pendingWhatsAppSent', []));
  const ids = overdueOrders(store).filter(order => !announced.has(order.id)).slice(0, 20);
  if (!ids.length) return 0;
  const delivered = await whatsapp(config, 'Nisa — Pending orders: ' + ids.map(order => order.order_number || order.id).join(', ')).catch(() => false);
  if (delivered) store.setSetting('pendingWhatsAppSent', [...announced, ...ids.map(order => order.id)].slice(-2000));
  return delivered ? ids.length : 0;
}

export function registerReminderJob(app, store) {
  app.post('/api/internal/pending-reminders', async (req, res) => {
    const secret = process.env.CRON_SECRET;
    const auth = req.get('Authorization') || '';
    const expected = 'Bearer ' + secret;
    if (!secret || Buffer.byteLength(auth) !== Buffer.byteLength(expected) ||
        !timingSafeEqual(Buffer.from(auth), Buffer.from(expected))) return res.sendStatus(401);
    return res.json({ success: true, count: await sendPendingReminders(store) });
  });
}
