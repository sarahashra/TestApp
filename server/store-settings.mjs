import sanitizeHtml from 'sanitize-html';
import { registerSettingsMedia } from './settings-media.mjs';
import { sendTestNotification } from './store-notifications.mjs';
import { allowedProviderUrl } from './ai-provider.mjs';

const path = '/api/admin/settings/sections';
const langs = ['en', 'ar'];
export const contentSlugs = ['privacy', 'return-policy', 'shipping-policy', 'about', 'contact'];
const notificationDefaults = {
  email: '', legacyEmail: '', newOrders: true, cancellations: true, refunds: true, feedback: true, subscribers: true, contact: true,
  whatsappEnabled: false, whatsappNumber: '', pendingEnabled: false, pendingMinutes: 120, pendingWhatsapp: false,
};
const aiDefaults = {
  enabled: true, rewrite: false, primary: 'gemini', fallback: 'none', baseUrl: '', model: '',
  autoClose: true, idleMinutes: 30, name: '', agentName: '',
  greeting: { en: 'Hi! Ask me about Nisa products or delivery.', ar: 'أهلًا! اسأليني عن منتجات نيسا أو التوصيل.' },
  sizeGuide: { en: '', ar: '' }, inspection: { en: '', ar: '' }, instructions: '',
  suggestedQuestions: [{ en: 'How can I check the delivery fee?', ar: 'إزاي أعرف تكلفة الشحن؟' }],
};
const generalDefaults = {
  storeName: { en: 'Nisa', ar: 'نيسا' }, currency: 'EGP', currencySymbol: 'LE', logo: '', favicon: '',
  discountCodeSupported: true, signupWelcome: { enabled: false, percent: 10, minOrderAmount: 0, code: '' },
  payment: { cod: true, instapay: false, instapayNumber: '' },
  lowStockThreshold: 5, stockInfoThreshold: 10, liveViewers: { enabled: true, minThreshold: 3 },
  quickLinks: [], socialLinks: { facebook: '', instagram: '', telegram: '', whatsapp: '' },
  showSocialLinks: true, newsletterEnabled: true, pricingPageEnabled: false, paymentMethodsDisplay: { enabled: false, icons: [] },
  comingSoonMode: false, underConstructionMode: false, comingSoonMessage: { en: '', ar: '' }, underConstructionMessage: { en: '', ar: '' },
  googleAnalyticsId: '', seoSettings: {},
};
const homeDefaults = { bestSellersEnabled: true, bestSellersLimit: 2, feedbackSectionEnabled: true, feedbackDisplayLimit: 18 };
const defaultGradient = 'linear-gradient(90deg, #204566, #1a3a57)';

export function readStoreSettings(store) {
  const saved = store.getSetting('settings', {});
  return { ...generalDefaults, ...saved,
    googleAnalyticsId: store.getSetting('storeGeneralSaved', false) ? saved.googleAnalyticsId || '' : '',
  };
}

export const readAiSettings = store => ({ ...aiDefaults, ...store.getSetting('aiSettings', {}) });
export const readNotifications = store => ({ ...notificationDefaults, ...store.getSetting('storeNotifications', {}) });
export const readHomeFeatures = (store, fallback = {}) => ({ ...homeDefaults, ...fallback, ...store.getSetting('homeFeatures', {}) });

export function signupEligible(store, customer) {
  if (!customer?.email) return false;
  const email = customer.email.trim().toLowerCase();
  return !store.getSetting('welcomeRedeemed', []).includes(email) &&
    !(store.listOrders?.() ?? []).some(order => order.customer_email?.trim().toLowerCase() === email);
}

function string(input, label, limit = 200) {
  if (input == null) return '';
  if (typeof input !== 'string' || input.length > limit) throw new Error(label + ' is too long or invalid.');
  return input.trim();
}

function localized(input, label, limit) {
  return Object.fromEntries(langs.map(lang => [lang, string(input?.[lang], label, limit)]));
}

function number(input, label, min, max, integer = true) {
  if (typeof input !== 'number' || !Number.isFinite(input) || input < min || input > max || (integer && !Number.isInteger(input))) {
    throw new Error('Enter a valid value for ' + label + '.');
  }
  return input;
}

function choice(input, label, options) {
  if (!options.includes(input)) throw new Error('Choose a valid ' + label + '.');
  return input;
}

function link(input, label) {
  const url = string(input, label, 2048);
  if (!url || /^\/(?!\/)[^\s\\]*$/.test(url)) return url;
  const parsed = URL.parse(url);
  if (parsed && ['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password && !/[\s\\]/.test(url)) return url;
  throw new Error('Enter a valid link for ' + label + '.');
}

function words(input, limit, count, label) {
  if (!Array.isArray(input) || input.length > count) throw new Error('Enter up to ' + count + ' ' + label + '.');
  return [...new Set(input.map(item => string(item, label, limit)).filter(Boolean))];
}

function rows(input, limit, label) {
  if (!Array.isArray(input) || input.length > limit || input.some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
    throw new Error('Enter up to ' + limit + ' ' + label + '.');
  }
  return input;
}

function toggleFields(input, defaults) {
  return Object.fromEntries(Object.keys(defaults).filter(key => typeof defaults[key] === 'boolean').map(key => [key, input?.[key] === true]));
}

function seo(input) {
  const output = {
    defaultMetaDescription: localized(input?.defaultMetaDescription, 'Default description', 180),
    defaultMetaKeywords: localized(input?.defaultMetaKeywords, 'Default keywords', 500),
    ogImage: link(input?.ogImage, 'Share image'),
    twitterCard: choice(input?.twitterCard || 'summary_large_image', 'social card', ['summary_large_image', 'summary']),
    productPageMeta: { titleSuffix: localized(input?.productPageMeta?.titleSuffix, 'Product title suffix', 70) },
  };
  for (const key of ['homePageMeta', 'catalogPageMeta', 'comingSoonPageMeta', 'underConstructionPageMeta']) {
    output[key] = { title: localized(input?.[key]?.title, 'Page title', 70), description: localized(input?.[key]?.description, 'Page description', 180) };
  }
  return output;
}

function general(input) {
  const currency = string(input.currency, 'Currency code', 3).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Enter a three-letter currency code.');
  const ga = string(input.googleAnalyticsId, 'Google Analytics ID', 25).toUpperCase();
  if (ga && !/^G-[A-Z0-9]{4,18}$/.test(ga)) throw new Error('Enter a valid Google Analytics 4 Measurement ID.');
  const code = string(input.signupWelcome?.code, 'Welcome code', 40).toUpperCase();
  if (code && !/^[A-Z0-9_-]{2,40}$/.test(code)) throw new Error('Enter a valid welcome code.');
  const insta = string(input.payment?.instapayNumber, 'InstaPay number', 100);
  if (input.payment?.instapay && !insta) throw new Error('Enter the InstaPay number or account.');
  const social = input.socialLinks ?? {};
  const whatsapp = string(social.whatsapp, 'WhatsApp number', 25).replace(/\D/g, '');
  const telegram = string(social.telegram, 'Telegram username', 60).replace(/^@/, '');
  if (telegram && !/^[A-Za-z0-9_]+$/.test(telegram)) throw new Error('Enter a Telegram username.');
  const quickLinks = rows(input.quickLinks, 50, 'quick links').map(row => ({
    label: localized(row.label, 'Link label', 120), url: link(row.url, 'Quick link'),
    section: choice(row.section || '', 'footer section', ['', 'shop', 'company', 'support', 'policies']),
  })).filter(row => row.url && (row.label.en || row.label.ar));
  return {
    ...toggleFields(input, generalDefaults),
    storeName: localized(input.storeName, 'Store name', 200), currency, currencySymbol: string(input.currencySymbol, 'Currency symbol', 12),
    logo: link(input.logo, 'Logo'), favicon: link(input.favicon, 'Favicon'),
    payment: { cod: input.payment?.cod === true, instapay: input.payment?.instapay === true, instapayNumber: insta },
    signupWelcome: { enabled: input.signupWelcome?.enabled === true, percent: number(input.signupWelcome?.percent, 'welcome discount', 0, 100),
      minOrderAmount: number(input.signupWelcome?.minOrderAmount, 'minimum order', 0, 1e8, false), code },
    liveViewers: { enabled: input.liveViewers?.enabled === true, minThreshold: number(input.liveViewers?.minThreshold, 'minimum viewers', 1, 10000) },
    lowStockThreshold: number(input.lowStockThreshold, 'low stock threshold', 0, 10000),
    stockInfoThreshold: number(input.stockInfoThreshold, 'stock display threshold', 0, 10000),
    socialLinks: { facebook: link(social.facebook, 'Facebook'), instagram: link(social.instagram, 'Instagram'), telegram, whatsapp },
    quickLinks, paymentMethodsDisplay: { enabled: input.paymentMethodsDisplay?.enabled === true,
      icons: words(input.paymentMethodsDisplay?.icons ?? [], 25, 30, 'payment icons').map(icon => icon.toLowerCase()) },
    comingSoonMessage: localized(input.comingSoonMessage, 'Coming soon message', 500),
    underConstructionMessage: localized(input.underConstructionMessage, 'Under construction message', 500),
    seoSettings: seo(input.seoSettings), googleAnalyticsId: ga,
  };
}

function notifications(input, previous) {
  const mail = key => {
    const value = string(input?.[key], 'Notification email', 254);
    if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error('Enter a valid notification email.');
    return value;
  };
  return { ...toggleFields(input, notificationDefaults), email: mail('email'), legacyEmail: mail('legacyEmail'),
    whatsappNumber: string(input?.whatsappNumber, 'WhatsApp number', 30).replace(/\D/g, ''),
    pendingMinutes: number(input?.pendingMinutes, 'reminder time', 5, 10080),
    callMeBotKey: string(input?.callMeBotKey, 'CallMeBot API key', 300) || previous.callMeBotKey || '',
  };
}

function ai(input, previous) {
  const baseUrl = string(input.baseUrl, 'AI endpoint', 400);
  const parsed = baseUrl && URL.parse(baseUrl);
  if (baseUrl && (!parsed || !['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password ||
      parsed.search || parsed.hash || !parsed.pathname.replace(/\/$/, '').endsWith('/v1'))) throw new Error('Enter an AI base URL ending in /v1.');
  if (baseUrl && !allowedProviderUrl(baseUrl)) throw new Error('Approve this provider hostname in AI_ALLOWED_PROVIDER_HOSTS on the server, or configure the endpoint there.');
  return {
    ...toggleFields(input, aiDefaults),
    primary: choice(input.primary, 'primary provider', ['gemini', 'openai']),
    fallback: choice(input.fallback, 'fallback provider', ['none', 'gemini', 'openai']),
    baseUrl, model: string(input.model, 'Model', 180),
    openAiKey: string(input.openAiKey, 'API key', 500) || previous.openAiKey || '',
    geminiKey: string(input.geminiKey, 'Gemini key', 500) || previous.geminiKey || '',
    idleMinutes: number(input.idleMinutes, 'inactivity time', 5, 1440), name: string(input.name, 'Assistant name', 100),
    agentName: string(input.agentName, 'Agent name', 100), instructions: string(input.instructions, 'Custom instructions', 6000),
    greeting: localized(input.greeting, 'Greeting', 500), sizeGuide: localized(input.sizeGuide, 'Size guide', 2000),
    inspection: localized(input.inspection, 'Inspection answer', 2000),
    suggestedQuestions: rows(input.suggestedQuestions, 20, 'suggested questions')
      .map(row => localized(row, 'Suggested question', 160)).filter(row => row.en || row.ar),
  };
}

const mediaType = value => value === 'video' ? 'video' : 'image';
const media = (row, ...keys) => Object.fromEntries(keys.map(key => [key, link(row?.[key], key)]));
const bannerText = (row, title) => ({
  [title]: localized(row?.[title], 'Headline', 250), subtitle: localized(row?.subtitle, 'Subtitle', 400),
  ctaLabel: localized(row?.ctaLabel, 'Button label', 80), ctaUrl: link(row?.ctaUrl, 'Button link'),
});
const hex = color => /^#[a-f0-9]{6}$/i.test(color || '');
function home(input) {
  const background = input.background ?? {};
  const isGradient = background.mode !== 'solid';
  if (!hex(background.start) || !hex(background.end)) throw new Error('Choose valid hex colors.');
  const angle = number(background.angle, 'gradient angle', 0, 360);
  const backgroundColor = isGradient ? background.preset === 'custom'
    ? 'linear-gradient(' + angle + 'deg, ' + background.start + ', ' + background.end + ')' : defaultGradient : background.start;
  const sections = rows(input.hero?.sections ?? [], 20, 'hero blocks').map((block, order) => ({
    enabled: block.enabled === true, mediaType: mediaType(block.mediaType), ...media(block, 'image', 'imageMobile', 'video'),
    ...bannerText(block, 'title'), order,
  }));
  const icons = input.seasonalFloatingIcons ?? {};
  const promo = input.promoBanner ?? {};
  const hero = { ...sections[0], sections,
    images: sections.filter(block => block.enabled && block.mediaType === 'image' && block.image).map(block => block.image),
    videos: sections.filter(block => block.enabled && block.mediaType === 'video' && block.video).map(block => block.video),
  };
  return {
    settings: { announcementBar: { enabled: input.announcementBar?.enabled === true,
      text: localized(input.announcementBar?.text, 'Announcement', 500), backgroundColor },
    seasonalFloatingIcons: { enabled: icons.enabled === true, mode: icons.mode === 'single' ? 'single' : 'multiple',
      icons: words(icons.icons ?? [], 32, 20, 'icons') } },
    hero,
    promoBanner: { enabled: promo.enabled === true, ...media(promo, 'image', 'imageMobile'), ...bannerText(promo, 'title') },
    promoProductIds: words(input.promoProductIds ?? [], 100, 100, 'promo products'),
    homeCollections: rows(input.homeCollections ?? [], 40, 'collections').map((row, order) => ({
      title: localized(row.title, 'Collection title', 200), url: link(row.url, 'Collection link'),
      ...media(row, 'image', 'imageMobile', 'hoverImage', 'video', 'hoverVideo'), defaultMediaType: mediaType(row.defaultMediaType),
      hoverMediaType: mediaType(row.hoverMediaType), order,
    })),
    features: { ...toggleFields(input.features, homeDefaults),
      bestSellersLimit: number(input.features?.bestSellersLimit, 'products to show', 1, 100),
      feedbackDisplayLimit: number(input.features?.feedbackDisplayLimit, 'feedback items to show', 0, 1000) },
  };
}

function pageContent(input, slug) {
  const entry = { slug, title_en: string(input.title_en, 'Page title', 200), title_ar: string(input.title_ar, 'Page title', 200) };
  for (const lang of langs) entry['content_' + lang] = sanitizeHtml(string(input['content_' + lang], 'Page content', 200_000), {
    allowedTags: ['p', 'h1', 'h2', 'h3', 'h4', 'br', 'strong', 'b', 'em', 'i', 's', 'u', 'ul', 'ol', 'li', 'blockquote', 'a', 'pre', 'code', 'hr'],
    allowedAttributes: { a: ['href', 'title'] }, allowedSchemes: ['https', 'http', 'mailto', 'tel'], allowProtocolRelative: false,
  });
  return entry;
}

function sectionData(store, section, capturedHome, capturedContent) {
  const settings = readStoreSettings(store);
  if (section === 'general') {
    const { callMeBotKey, ...notification } = readNotifications(store);
    const fields = Object.fromEntries(Object.keys(generalDefaults).map(key => [key, settings[key]]));
    return { ...fields, notifications: { ...notification, hasCallMeBotKey: Boolean(callMeBotKey || process.env.CALLMEBOT_API_KEY) } };
  }
  if (section === 'ai') {
    const { geminiKey, openAiKey, ...fields } = readAiSettings(store);
    return { ...fields, hasGeminiKey: Boolean(geminiKey || process.env.GEMINI_API_KEY),
      hasOpenAiKey: Boolean(openAiKey || process.env.AI_OPENAI_COMPAT_API_KEY || process.env.HETZNER_API_KEY) };
  }
  if (section === 'content-pages') {
    const local = store.listPages();
    return { pages: contentSlugs.map(slug => local.find(page => page.slug === slug) ?? capturedContent[slug] ?? { slug }) };
  }
  const features = readHomeFeatures(store, Object.fromEntries(Object.keys(homeDefaults).filter(key => Object.hasOwn(capturedHome,key)).map(key => [key,capturedHome[key]])));
  return {
    announcementBar: settings.announcementBar ?? { enabled: false, text: { en: '', ar: '' }, backgroundColor: defaultGradient },
    seasonalFloatingIcons: settings.seasonalFloatingIcons ?? { enabled: false, mode: 'multiple', icons: [] },
    hero: store.getSetting('hero', capturedHome.hero ?? { sections: [] }),
    promoBanner: store.getSetting('promoBanner', capturedHome.promoBanner ?? {}),
    homeCollections: store.getSetting('homeCollections', capturedHome.homeCollections ?? []),
    promoProductIds: store.getSetting('promoProductIds', []), features,
  };
}

export function registerStoreSettings(app, store, requireAdmin, { capturedHome = {}, capturedContent = {} } = {}) {
  registerSettingsMedia(app, store, requireAdmin);
  const sections = new Set(['general', 'home', 'content-pages', 'ai']);
  const reply = (res, section) => res.set('Cache-Control', 'no-store').json({ success: true, data: sectionData(store, section, capturedHome, capturedContent) });
  app.get(path + '/:section', requireAdmin, (req, res) => sections.has(req.params.section) ? reply(res, req.params.section) : res.sendStatus(404));
  app.put(path + '/:section', requireAdmin, (req, res) => {
    const section = req.params.section;
    const input = req.body?.data;
    if (!sections.has(section)) return res.sendStatus(404);
    if (!input || typeof input !== 'object' || Array.isArray(input)) return res.status(400).json({ success: false, message: 'Invalid settings.' });
    try {
      if (section === 'general') {
        const data = general(input);
        const alertConfig = notifications(input.notifications, readNotifications(store));
        store.setSetting('settings', { ...store.getSetting('settings', {}), ...data });
        store.setSetting('storeNotifications', alertConfig);
        store.setSetting('storeGeneralSaved', true);
      } else if (section === 'home') {
        const data = home(input);
        store.setSetting('settings', { ...store.getSetting('settings', {}), ...data.settings });
        for (const name of ['hero', 'promoBanner', 'homeCollections', 'promoProductIds']) store.setSetting(name, data[name]);
        store.setSetting('homeFeatures', data.features);
      } else if (section === 'content-pages') {
        const pages = rows(input.pages, contentSlugs.length, 'content pages').map(page => {
          if (!contentSlugs.includes(page.slug)) throw new Error('Invalid content page.');
          return pageContent(page, page.slug);
        });
        for (const page of pages) store.savePage(page.slug, page);
      } else store.setSetting('aiSettings', ai(input, readAiSettings(store)));
      return reply(res, section);
    } catch (error) {
      return res.status(400).json({ success: false, message: error.message });
    }
  });

  app.post('/api/admin/settings/test-email', requireAdmin, async (req, res) => {
    try {
      await sendTestNotification(store, req.body?.email);
      return res.json({ success: true });
    } catch (error) { return res.status(400).json({ success: false, message: error.message }); }
  });
}
