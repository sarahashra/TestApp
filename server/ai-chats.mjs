import { randomUUID } from 'node:crypto';
import { chatInsights } from './chat-insights.mjs';
import { imageData } from './uploaded-image.mjs';
import { readAiSettings } from './store-settings.mjs';
import { runStoreProvider } from './ai-provider.mjs';
import { notifyStore } from './store-notifications.mjs';
import {
  buildLlmSystemPrompt,
  detectLanguage,
  findMatchingProducts,
  smartStorefrontReply,
  toProductCards,
} from './ai-knowledge.mjs';

const key = 'storefrontChats';
const adminPath = '/api/admin/ai-chats';
const pageSize = 20;
const normalize = value => typeof value === 'string' ? value.normalize('NFKC').trim().toLowerCase() : '';
const text = value => typeof value === 'string' ? value.trim().slice(0, 2000) : '';
const humanRequest = /\b(talk\s+to\s+(?:a\s+)?(?:human|person|agent|representative|team|someone)|customer\s+service|live\s+agent|real\s+person|human\s+support|speak\s+to\s+(?:a\s+)?(?:human|person|agent))\b|سؤال\s*بشري|بشري|اكلم\s*حد|اتكلم\s*مع\s*حد|تحدث\s*مع\s*(?:موظف|شخص|بشري)|خدمة\s*العملاء|خدمه\s*العملاء|موظف|حد\s*من\s*الفريق|حد\s*يرد\s*عليا|دعم\s*فني/iu;
const resumeAiRequest = /\b(back\s+to\s+(?:ai|bot|assistant)|talk\s+to\s+(?:ai|bot|assistant)|resume\s+ai|end\s+chat|close\s+chat)\b|ارجع\s*للبوت|رجعني\s*للبوت|عايز\s*البوت|اكلم\s*البوت|الذكاء\s*الاصطناعي|انهاء\s*المحادث[هة]|إنهاء\s*المحادث[هة]|اقفل\s*الشات/iu;
const validStates = new Set(['all', 'needs-reply', 'active', 'closed']);

function currentChat(chat, now, config) {
  const messages = chat.messages ?? [];
  const last = messages.at(-1);
  const createdAt = chat.createdAt || messages[0]?.timestamp || '';
  const updatedAt = chat.updatedAt || last?.timestamp || createdAt;
  const lastActivity = Math.max(Date.parse(updatedAt) || 0, chat.customerTypingAt || 0);
  const expired = !chat.closed && config.autoClose && (lastActivity > 0 && now - lastActivity >= config.idleMinutes * 60_000);
  const closed = Boolean(chat.closed || expired);
  return {
    ...chat, createdAt, updatedAt, messages, closed,
    status: closed ? 'closed' : chat.needsHuman ? 'needs-reply' : 'active',
    closedBy: expired ? 'auto' : chat.closedBy,
  };
}

function addMessage(chat, role, content, fields = {}) {
  const latest = Date.parse(chat.messages.at(-1)?.timestamp) || 0;
  const timestamp = new Date(Math.max(Date.now(), latest + 1)).toISOString();
  const message = { id: randomUUID(), role, content, timestamp, ...fields };
  return { ...chat, updatedAt: timestamp, messages: [...chat.messages, message].slice(-80) };
}

function messageView(chat, message) {
  const { image, ...data } = message;
  if (image) data.imageUrl = '/api/ai/media/' + encodeURIComponent(chat.id) + '/' + encodeURIComponent(message.id);
  return data;
}

function detail(chat) {
  const { customerTypingAt, agentTypingAt, ...data } = chat;
  return { ...data, messages: chat.messages.map(message => messageView(chat, message)) };
}

function summary(chat) {
  const last = chat.messages.at(-1);
  return {
    id: chat.id, createdAt: chat.createdAt, updatedAt: chat.updatedAt, status: chat.status, customer: chat.customer,
    messageCount: chat.messages.length,
    lastMessage: last ? { role: last.role, content: last.content.slice(0, 150) } : null,
  };
}

function customerDetails(store, user) {
  if (!user?.email) return undefined;
  const latestOrder = (store.listOrders?.() ?? []).find(order => normalize(order.customer_email) === normalize(user.email));
  return { name: user.name, email: user.email, phone: latestOrder?.customer_phone || user.phone || '' };
}

function searchCustomer(customer, query) {
  if (!query) return true;
  const digits = query.replace(/\D/g, '');
  return [customer?.name, customer?.email, customer?.phone].some(value => normalize(value).includes(query)) ||
    (digits.length > 0 && /^[\d\s+().-]+$/.test(query) && String(customer?.phone || '').replace(/\D/g, '').includes(digits));
}

export function registerAiChats(app, store, requireAdmin, getCustomer = () => null) {
  const current = (chat, now) => currentChat(chat, now, readAiSettings(store));
  const savedChats = () => store.getSetting(key, []);
  const chats = () => {
    const now = Date.now();
    return savedChats().map(chat => current(chat, now)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  };
  const find = id => {
    const saved = typeof id === 'string' && savedChats().find(chat => chat.id === id);
    return saved ? current(saved, Date.now()) : null;
  };
  const save = chat => store.setSetting(key, [chat, ...savedChats().filter(row => row.id !== chat.id)].slice(0, 200));
  const send = (res, data) => res.set('Cache-Control', 'no-store').json({ success: true, data });
  const error = (res, status, message) => res.status(status).json({ success: false, message });
  const missing = res => error(res, 404, 'Conversation not found.');
  const closed = res => error(res, 409, 'This conversation is closed.');

  app.get('/api/ai/settings', (_req, res) => {
    const { enabled, greeting, suggestedQuestions, name } = readAiSettings(store);
    send(res, { enabled, greeting, suggestedQuestions, name });
  });

  app.post('/api/ai/chat', async (req, res) => {
    const config = readAiSettings(store);
    if (!config.enabled) return error(res, 400, 'The AI assistant is disabled.');
    const message = text(req.body?.message);
    if (!message) return error(res, 400, 'Enter a message.');
    const fallbackLocale = req.body?.locale === 'ar' ? 'ar' : 'en';
    const existing = find(req.body?.sessionId);
    const language = detectLanguage(message, existing?.locale || fallbackLocale);
    const user = getCustomer(req);
    const customer = user ? customerDetails(store, user) : undefined;
    const initial = existing && !existing.closed ? existing : {
      id: randomUUID(), locale: language, closed: false, agentJoined: false, needsHuman: false, messages: [], createdAt: new Date().toISOString(),
    };
    const chat = addMessage({ ...initial, locale: language, customer: customer ?? initial.customer }, 'customer', message);
    let result = { content: '' };
    if ((chat.agentJoined || chat.needsHuman) && resumeAiRequest.test(message)) {
      chat.agentJoined = false;
      chat.needsHuman = false;
      result = {
        content: language === 'ar'
          ? 'تمام، رجعتك للمساعد الذكي! اسأليني عن أي منتج أو سعر أو توصيل.'
          : 'You are back with the AI assistant! Ask me about any product, price, or delivery.',
      };
      save(addMessage(chat, 'assistant', result.content));
    } else if (chat.agentJoined || chat.needsHuman || humanRequest.test(message)) {
      chat.needsHuman = true;
      if (!initial.needsHuman && !chat.agentJoined) {
        result = {
          offerHuman: true,
          content: language === 'ar'
            ? 'تم تحويل محادثتك لفريق خدمة العملاء، حد من الفريق هيرد عليكي هنا في أسرع وقت.'
            : 'I’ve connected you with our team — someone will reply right here shortly.',
        };
        save(addMessage(chat, 'assistant', result.content, { offerHuman: true }));
        await notifyStore(store, 'chatHandoff', 'A customer is waiting for a reply in Nisa Admin → AI Chats.');
      } else {
        save(chat);
      }
    } else {
      result = smartStorefrontReply(store, message, language);
      if (config.rewrite && result.offerHuman) {
        const rewrite = await runStoreProvider(config,
          'Rewrite one shopping question as a short catalog search phrase, keeping product names, colors, sizes and city. Return only the phrase.',
          message);
        if (rewrite) result = smartStorefrontReply(store, rewrite, language);
      }
      if (result.offerHuman) {
        const answer = await runStoreProvider(config, buildLlmSystemPrompt(store, language, chat.messages), message);
        if (answer) {
          const matched = findMatchingProducts(store, message, 3);
          result = {
            ...result,
            content: answer,
            ...(matched.length ? { productCards: toProductCards(matched, language) } : {}),
          };
        }
      }
      const latest = find(chat.id);
      if (latest?.closed || latest?.agentJoined) {
        if (latest.agentJoined && !latest.closed) save(addMessage({ ...latest, needsHuman: true }, 'customer', message));
        return send(res, { sessionId: chat.id, response: '', needsHuman: !latest.closed, humanControl: latest.agentJoined });
      }
      const base = latest && latest.updatedAt > chat.updatedAt ? addMessage(latest, 'customer', message) : chat;
      const { content, ...options } = result;
      save(content ? addMessage(base, 'assistant', content, options) : base);
    }
    const { content, ...options } = result;
    return send(res, { sessionId: chat.id, response: content, ...options,
      needsHuman: chat.needsHuman, offerHuman: Boolean(options.offerHuman || chat.needsHuman), humanControl: chat.agentJoined });
  });

  app.get('/api/ai/poll/:id', (req, res) => {
    const chat = find(req.params.id);
    const after = typeof req.query.after === 'string' ? req.query.after : '';
    const messages = chat?.messages.filter(msg => msg.role === 'admin' && msg.timestamp > after).map(msg => messageView(chat, msg)) ?? [];
    return send(res, {
      sessionId: req.params.id, messages, humanControl: chat?.agentJoined === true, needsHuman: chat?.needsHuman === true,
      agentTyping: Boolean(!chat?.closed && Date.now() - (chat?.agentTypingAt || 0) < 6000),
      status: chat && !chat.closed ? 'active' : 'closed', closedBy: chat?.closedBy || (!chat ? 'admin' : undefined),
    });
  });

  app.get('/api/ai/media/:id/:messageId', (req, res) => {
    const chat = find(req.params.id);
    const image = imageData(chat?.messages.find(msg => msg.id === req.params.messageId)?.image);
    if (!image) return res.sendStatus(404);
    return res.set({ 'Content-Type': image.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' }).send(image.bytes);
  });

  app.post('/api/ai/typing/:id', (req, res) => {
    const chat = find(req.params.id);
    if (chat && !chat.closed && Date.now() - (chat.customerTypingAt || 0) > 5000) save({ ...chat, customerTypingAt: Date.now() });
    return res.json({ success: true });
  });

  app.post('/api/ai/end/:id', (req, res) => {
    const chat = find(req.params.id);
    if (chat && !chat.closed) save({ ...chat, closed: true, closedBy: 'customer', needsHuman: false });
    return res.json({ success: true });
  });

  app.get(adminPath, requireAdmin, (req, res) => {
    const all = chats();
    if (!Object.hasOwn(req.query, 'page')) return send(res, all.map(detail));
    const status = typeof req.query.status === 'string' && validStates.has(req.query.status) ? req.query.status : 'all';
    const search = normalize(req.query.search).slice(0, 200);
    const matching = all.filter(chat => (status === 'all' || (status === 'active' ? !chat.closed : chat.status === status)) &&
      searchCustomer(chat.customer, search));
    const total = matching.length;
    const totalPages = Math.ceil(total / pageSize);
    const page = Math.max(1, Math.min(totalPages || 1, Math.floor(Number(req.query.page)) || 1));
    const sessions = matching.slice((page - 1) * pageSize, page * pageSize);
    return send(res, { sessions: sessions.map(summary), pagination: { page, pageSize, total, totalPages }, insights: chatInsights(sessions) });
  });

  app.get(adminPath + '/:id', requireAdmin, (req, res) => {
    const chat = find(req.params.id);
    return chat ? send(res, detail(chat)) : missing(res);
  });

  app.post(adminPath + '/:id/reply', requireAdmin, (req, res) => {
    const chat = find(req.params.id);
    if (!chat) return missing(res);
    if (chat.closed) return closed(res);
    const message = text(req.body?.message);
    const image = typeof req.body?.image === 'string' ? req.body.image : '';
    if (!message && !image) return error(res, 400, 'Enter a reply.');
    if (image && !imageData(image)) return error(res, 400, 'Choose a PNG, JPEG, GIF or WebP image up to 2 MB.');
    const fallback = chat.locale === 'ar' ? 'صورة مرفقة' : 'Attached image';
    const updated = addMessage({ ...chat, agentJoined: true, needsHuman: false, agentTypingAt: 0 }, 'admin', message || fallback,
      { agentName: readAiSettings(store).agentName || req.admin?.name || 'Admin', ...(image && { image }) });
    save(updated);
    return send(res, req.query.view === 'detail' ? detail(current(updated, Date.now())) : chats().map(detail));
  });

  app.post(adminPath + '/:id/typing', requireAdmin, (req, res) => {
    const chat = find(req.params.id);
    if (chat && !chat.closed && Date.now() - (chat.agentTypingAt || 0) > 2500) save({ ...chat, agentTypingAt: Date.now() });
    return res.json({ success: true });
  });

  app.post(adminPath + '/:id/end', requireAdmin, (req, res) => {
    const chat = find(req.params.id);
    if (!chat) return missing(res);
    if (chat.closed) return send(res, detail(chat));
    const updated = current({ ...chat, closed: true, closedBy: 'admin', needsHuman: false, agentTypingAt: 0 }, Date.now());
    save(updated);
    return send(res, detail(updated));
  });

  app.delete(adminPath + '/:id', requireAdmin, (req, res) => {
    if (!find(req.params.id)) return missing(res);
    store.setSetting(key, savedChats().filter(chat => chat.id !== req.params.id));
    return res.json({ success: true });
  });
}
