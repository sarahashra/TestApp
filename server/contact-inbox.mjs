import { randomUUID } from 'node:crypto';
import { notifyStore } from './store-notifications.mjs';

const key = 'contactInbox';
const trim = value => typeof value === 'string' ? value.trim() : '';

export function registerContactInbox(app, store, requireAdmin) {
  const entries = () => store.getSetting(key, []);

  app.post('/api/store/contact', async (req, res) => {
    const name = trim(req.body?.name);
    const email = trim(req.body?.email).toLowerCase();
    const phone = trim(req.body?.phone);
    const comment = trim(req.body?.comment);
    if (name.length < 2 || name.length > 120 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        (phone && !/^\+?[\d\s()-]{7,24}$/.test(phone)) || !comment || comment.length > 4000) {
      return res.status(400).json({ success: false, message: 'Enter a valid name, email and message.' });
    }
    const inbox = entries();
    if (inbox.length >= 3000) return res.status(503).json({ success: false, message: 'The inbox is temporarily full.' });
    store.setSetting(key, [{ id: randomUUID(), name, email, phone, comment, read: false, createdAt: new Date().toISOString() }, ...inbox]);
    await notifyStore(store, 'contact', 'A new contact message is available in Nisa Admin.');
    return res.status(201).json({ success: true, message: 'Message received.' });
  });

  app.get('/api/admin/contact', requireAdmin, (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ success: true, data: { messages: entries() } });
  });

  app.patch('/api/admin/contact/:id', requireAdmin, (req, res) => {
    const { read } = req.body || {};
    if (typeof read !== 'boolean') return res.status(400).json({ success: false, message: 'Invalid read status.' });
    const inbox = entries();
    if (!inbox.some(message => message.id === req.params.id)) {
      return res.status(404).json({ success: false, message: 'Message not found.' });
    }
    store.setSetting(key, inbox.map(message => message.id === req.params.id ? { ...message, read } : message));
    return res.json({ success: true });
  });
}
