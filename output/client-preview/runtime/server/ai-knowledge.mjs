import { capturedContent } from './reference-storefront.mjs';
import { readAiSettings, readStoreSettings } from './store-settings.mjs';

const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const LATIN_RE = /[a-zA-Z]/;

/**
 * Detect whether a customer message is Arabic or English.
 * Falls back to the storefront locale when the message has no letters.
 */
export function detectLanguage(message, fallback = 'en') {
  if (typeof message !== 'string') return fallback === 'ar' ? 'ar' : 'en';
  const arCount = (message.match(/[\u0600-\u06FF]/g) || []).length;
  const enCount = (message.match(/[a-zA-Z]/g) || []).length;
  if (arCount > 0 && arCount >= enCount) return 'ar';
  if (enCount > 0) return 'en';
  if (ARABIC_RE.test(message)) return 'ar';
  if (LATIN_RE.test(message)) return 'en';
  return fallback === 'ar' ? 'ar' : 'en';
}

/**
 * Normalize Arabic and Latin text for resilient matching.
 */
export function normalizeText(value) {
  if (typeof value !== 'string') return '';
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // strip diacritics & tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ڤ/g, 'ف')
    .replace(/چ/g, 'ج')
    .replace(/ü/g, 'u')
    .replace(/ğ/g, 'g')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/à|á|â/g, 'a')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Bidirectional Arabic <-> English equivalents for Nisa's catalog & fashion terms
const SYNONYM_GROUPS = [
  ['ثريا', 'سريا', 'thuraya', 'soraya', 'suraya'],
  ['عبايه', 'عبايات', 'abaya', 'abayas'],
  ['فستان', 'فساتين', 'dress', 'dresses'],
  ['كارديجان', 'كاردجان', 'cardigan'],
  ['كاب', 'cape'],
  ['معطف', 'بالطو', 'كوت', 'coat'],
  ['بنطلون', 'بنطال', 'بناطيل', 'pants', 'trousers', 'skirt-pants'],
  ['جيبه', 'تنوره', 'skirt'],
  ['قميص', 'شيميز', 'chemise', 'shirt'],
  ['طقم', 'سيت', 'set'],
  ['داخلي', 'سليب', 'inner', 'slip'],
  ['كتان', 'لينن', 'linen'],
  ['قطن', 'cotton'],
  ['خصم', 'خصومات', 'تخفيض', 'تخفيضات', 'عروض', 'سيل', 'اوفر', 'sale', 'discount', 'offer', 'offers'],
  ['دينيز', 'deniz'],
  ['فيراي', 'feray'],
  ['فيون', 'fiyon'],
  ['باريو', 'pareo'],
  ['موهر', 'muhur', 'mühür'],
  ['اسينا', 'asena'],
  ['مليكه', 'melike'],
  ['دوف', 'دوڤ', 'dove'],
  ['اونكس', 'اونيكس', 'onyx'],
  ['اوبال', 'opal'],
  ['داهليا', 'داليا', 'dahlia'],
  ['جونيش', 'غونيش', 'gunes', 'güneş'],
  ['فيلورا', 'velora'],
  ['ان', 'anne'],
  ['ثيا', 'thea'],
  ['اورورا', 'aurora'],
  ['ليلا', 'lela', 'lelà'],
  ['جونا', 'چونا', 'juna', 'jüna'],
  ['ايفوري', 'إيڤوري', 'ivory'],
  ['اليف', 'إليف', 'elif'],
  ['ميراث', 'miras'],
  ['توبراك', 'toprak'],
  ['روزجار', 'ruzgar'],
  ['دوغوش', 'dogus'],
  ['اسود', 'black'],
  ['ابيض', 'white'],
  ['بيج', 'beige'],
  ['بني', 'brown'],
  ['ازرق', 'كحلي', 'blue', 'navy'],
  ['اخضر', 'زيتي', 'green', 'olive'],
  ['احمر', 'نبيتي', 'برغندي', 'red', 'burgundy', 'maroon'],
  ['رمادي', 'رصاصي', 'grey', 'gray'],
  ['بينك', 'وردي', 'زهري', 'pink', 'rose'],
  ['مقاس', 'مقاسات', 'طول', 'size', 'sizes', 'length', 'midi', 'maxi', 'ميدي', 'ماكسي'],
];

const SYNONYM_MAP = new Map();
for (const group of SYNONYM_GROUPS) {
  const normalizedGroup = group.map(normalizeText);
  for (const term of normalizedGroup) {
    const existing = SYNONYM_MAP.get(term) || new Set();
    for (const peer of normalizedGroup) existing.add(peer);
    SYNONYM_MAP.set(term, existing);
  }
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'do', 'does', 'did', 'can', 'could', 'would', 'should',
  'i', 'me', 'my', 'you', 'your', 'we', 'it', 'this', 'that', 'these', 'those', 'what', 'which', 'how',
  'much', 'many', 'show', 'tell', 'about', 'for', 'of', 'in', 'on', 'to', 'with', 'have', 'has', 'want',
  'need', 'looking', 'find', 'price', 'cost', 'available', 'availability', 'stock', 'color', 'colors',
  'عايزه', 'عايزة', 'عاوزة', 'عايز', 'اريد', 'محتاج', 'محتاجه', 'محتاجة', 'بكام', 'كام', 'سعر', 'اسعار',
  'تمن', 'ثمن', 'متاح', 'متوفر', 'موجود', 'فيه', 'في', 'من', 'عن', 'على', 'الي', 'اللي', 'ده', 'دي',
  'هل', 'عندكم', 'ممكن', 'لو', 'سمحت', 'سمحتي', 'وريني', 'ابعتي', 'قوليلي', 'ايه', 'الوان', 'لون',
  'الوانها', 'مقاساتها', 'تفاصيل', 'معلومات',
].map(normalizeText));

function expandTokens(query) {
  const rawTokens = normalizeText(query).split(' ').filter(t => t.length >= 2 && !STOP_WORDS.has(t));
  const groups = [];
  for (const token of rawTokens) {
    const variants = new Set([token]);
    if (token.startsWith('ال') && token.length > 3) variants.add(token.slice(2));
    for (const v of [...variants]) {
      const peers = SYNONYM_MAP.get(v);
      if (peers) for (const p of peers) variants.add(p);
    }
    groups.push([...variants]);
  }
  return groups;
}

function stripHtml(html) {
  if (typeof html !== 'string') return '';
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function productColorsInfo(product) {
  const colors = Array.isArray(product.colors) ? product.colors : [];
  const available = [];
  const outOfStock = [];
  for (const c of colors) {
    const label = typeof c === 'string' ? c : (c?.color || c?.name?.en || c?.name || '');
    if (!label) continue;
    if (c?.outOfStock === true || c?.available === false) outOfStock.push(label);
    else available.push(label);
  }
  return { available, outOfStock };
}

function scoreProduct(product, categoryMap, tokenGroups, rawQuery) {
  const nameEn = normalizeText(product.name?.en);
  const nameAr = normalizeText(product.name?.ar);
  const descEn = normalizeText(stripHtml(product.description?.en));
  const descAr = normalizeText(stripHtml(product.description?.ar));
  const cat = categoryMap.get(product.categoryId);
  const catText = normalizeText([cat?.name?.en, cat?.name?.ar].filter(Boolean).join(' '));
  const colorsText = normalizeText((product.colors || []).map(c => c?.color || c?.name || '').join(' '));
  const sizesText = normalizeText((product.sizes || []).join(' '));

  const titleText = `${nameEn} ${nameAr}`.trim();
  const fullText = `${titleText} ${catText} ${colorsText} ${sizesText} ${descEn} ${descAr}`;

  if (!tokenGroups.length) return 0;

  let score = 0;
  let matchedGroups = 0;

  if (rawQuery.length >= 3 && (titleText.includes(rawQuery) || rawQuery.includes(nameEn) || (nameAr && rawQuery.includes(nameAr)))) {
    score += 20;
  }

  for (const variants of tokenGroups) {
    let groupScore = 0;
    for (const v of variants) {
      if (!v) continue;
      if (titleText.split(' ').includes(v)) groupScore = Math.max(groupScore, 12);
      else if (titleText.includes(v)) groupScore = Math.max(groupScore, 9);
      else if (catText.includes(v) || colorsText.includes(v)) groupScore = Math.max(groupScore, 5);
      else if (fullText.includes(v)) groupScore = Math.max(groupScore, 3);
    }
    if (groupScore > 0) {
      matchedGroups++;
      score += groupScore;
    }
  }

  // Boost products where all query tokens matched
  if (matchedGroups === tokenGroups.length && tokenGroups.length > 0) score += 10;
  // Slightly prefer in-stock products
  if ((product.stock ?? 0) > 0) score += 1;

  return matchedGroups > 0 ? score : 0;
}

export function findMatchingProducts(store, query, limit = 4) {
  const products = store.listProducts({ activeOnly: true });
  const categories = store.listCategories();
  const categoryMap = new Map(categories.map(c => [c.id, c]));
  const rawQuery = normalizeText(query);
  const tokenGroups = expandTokens(query);

  const ranked = products
    .map(product => ({ product, score: scoreProduct(product, categoryMap, tokenGroups, rawQuery) }))
    .filter(item => item.score >= 8)
    .sort((a, b) => b.score - a.score);

  // Deduplicate near-identical base/sale pairs if one is clearly the exact same name, or keep top distinct
  return ranked.slice(0, limit).map(item => item.product);
}

function formatProductLine(product, language) {
  const arabic = language === 'ar';
  const name = (product.name?.[language] && product.name[language] !== product.name?.en ? product.name[language] : null)
    || product.name?.[language]
    || product.name?.en
    || '';
  const price = product.discountPrice ?? product.price;
  const currency = arabic ? 'جنيه' : 'EGP';
  const priceText = product.discountPrice && product.discountPrice < product.price
    ? `${product.discountPrice} ${currency} (${arabic ? 'بدلًا من' : 'was'} ${product.price} ${currency})`
    : `${price} ${currency}`;
  const stock = (product.stock ?? 0) > 0
    ? (arabic ? `متوفر (${product.stock} قطعة)` : `In stock (${product.stock} left)`)
    : (arabic ? 'غير متوفر حاليًا' : 'Out of stock');

  const { available, outOfStock } = productColorsInfo(product);
  const sizes = Array.isArray(product.sizes) && product.sizes.length ? product.sizes : [];

  const parts = [`• ${name} — ${priceText} — ${stock}`];
  if (available.length) {
    parts.push(arabic ? `  الألوان المتوفرة: ${available.join('، ')}` : `  Available colors: ${available.join(', ')}`);
  }
  if (outOfStock.length && available.length === 0) {
    parts.push(arabic ? `  الألوان غير متوفرة حاليًا: ${outOfStock.join('، ')}` : `  Currently out of stock in: ${outOfStock.join(', ')}`);
  }
  if (sizes.length) {
    parts.push(arabic ? `  المقاسات: ${sizes.join('، ')}` : `  Sizes: ${sizes.join(', ')}`);
  }
  return parts.join('\n');
}

export function toProductCards(products, locale) {
  return products.map(product => ({
    id: product.id,
    name: product.name,
    image: product.defaultImage,
    productUrl: '/' + locale + '/product/' + encodeURIComponent(product.slug?.[locale] || product.slug?.en || product.id),
  }));
}

function getDeliveryCities(store) {
  const saved = store.getSetting('deliveryCities', null);
  if (Array.isArray(saved) && saved.length) return saved.filter(c => c.enabled !== false);
  // Default Egyptian cities fallback if not overridden in settings
  return [
    { name: { en: 'Cairo', ar: 'القاهرة' }, deliveryFee: 90 },
    { name: { en: 'Giza', ar: 'الجيزة' }, deliveryFee: 90 },
    { name: { en: 'Alexandria', ar: 'الإسكندرية' }, deliveryFee: 110 },
    { name: { en: 'Aswan', ar: 'أسوان' }, deliveryFee: 150 },
    { name: { en: 'Luxor', ar: 'الأقصر' }, deliveryFee: 150 },
    { name: { en: 'Red Sea', ar: 'البحر الأحمر' }, deliveryFee: 150 },
    { name: { en: 'Matrouh', ar: 'مطروح' }, deliveryFee: 150 },
  ];
}

function getPageSummary(store, slug, language) {
  const page = store.getPage?.(slug) ?? capturedContent[slug];
  if (!page) return '';
  const raw = language === 'ar' ? (page.content_ar || page.content_en) : (page.content_en || page.content_ar);
  return stripHtml(raw);
}

/**
 * Built-in smart bilingual storefront responder (works even without an external LLM key).
 */
export function smartStorefrontReply(store, message, language) {
  const arabic = language === 'ar';
  const query = normalizeText(message);
  const aiConfig = readAiSettings(store);
  const storeSettings = readStoreSettings(store);

  // 1. Greetings
  if (/^(hi|hello|hey|good morning|good evening|marhaba|salam|اهلا|أهلا|السلام عليكم|سلام عليكم|هاي|هلو|مساء الخير|صباح الخير|ازيك|ازيكم|عاملين ايه)[\s!?.؟]*$/iu.test(message.trim())) {
    return {
      content: arabic
        ? 'أهلًا بكِ في نيسا! 🤍 أقدر أساعدك في معرفة أسعار المنتجات، الألوان والمقاسات المتوفرة، رسوم التوصيل لمحافظتك، طرق الدفع، أو سياسة الاسترجاع والمعاينة. تحبي تسألي عن إيه؟'
        : 'Welcome to Nisa! 🤍 I can help you with product prices, available colors and sizes, delivery fees for your city, payment methods, or our return and inspection policy. What would you like to know?',
    };
  }

  // 2. Thanks / Goodbye
  if (/^(thanks|thank you|thx|ok|okay|شكرا|شكراً|متشكره|متشكرة|تسلمي|تسلميلي|تمام|ماشي|ميرسي)[\s!?.؟]*$/iu.test(message.trim())) {
    return {
      content: arabic
        ? 'العفو! تحت أمرك في أي وقت 🤍 لو احتجتي أي مساعدة تانية أنا موجودة.'
        : "You're welcome! Let me know anytime if you need help with anything else 🤍",
    };
  }

  // 3. Size guide
  if (/\bsize (guide|chart)\b|دليل المقاسات|جدول المقاسات/iu.test(query)) {
    const custom = aiConfig.sizeGuide?.[language];
    if (custom) return { content: custom };
  }

  // 4. Inspection upon delivery
  if (/inspect|open.*(?:order|package)|معاينه|افتح.*الطلب|الفتح عند الاستلام|افتح الشحنه/iu.test(query)) {
    const custom = aiConfig.inspection?.[language];
    if (custom) return { content: custom };
    return {
      content: arabic
        ? 'نعم، متاح فحص ومعاينة الطلب (المقاس، الموديل، الخامة) قبل الدفع لمندوب الشحن. في حال عدم المناسبة يمكنك إرجاع القطعة للمندوب فورًا ودفع رسوم الشحن فقط. بعد استلام الطلب ومغادرة المندوب لا يُقبل الاسترجاع أو الاستبدال حرصًا على جودة القطع.'
        : 'Yes! You can inspect your order (size, fit, material, and design) before paying the courier. If it does not suit you, you may return it on the spot by paying only the delivery fee. Once the order is accepted and the courier leaves, returns or exchanges are not accepted.',
    };
  }

  // 5. Return / exchange policy
  if (/return|refund|exchange|استرجاع|ارجاع|استبدال|تبديل|مرتجع/iu.test(query)) {
    return {
      content: arabic
        ? 'سياسة الاسترجاع في نيسا:\n• متاح المعاينة والفحص أمام المندوب قبل الدفع، ولو القطعة مش مناسبة تقدري ترجعيها فورًا بدفع مصاريف الشحن فقط.\n• بعد استلام الطلب ومغادرة المندوب لا يتم قبول استرجاع أو استبدال.\n• في حالة وجود أي عيب صناعة أو خطأ في الطلب بنتحمل مسؤوليته فورًا.'
        : 'Nisa Return Policy:\n• Inspection upon delivery: Check your order (size, fitting, material & design) before paying the courier. You can return it on the spot paying delivery fees only.\n• Once accepted and the courier leaves, returns or exchanges cannot be accepted.\n• Defective or wrong items are handled immediately.',
    };
  }

  // 6. Payment methods & InstaPay
  if (/pay|payment|cod|cash|instapay|visa|card|دفع|الدفع|انستاباي|انستا باي|كاش|فيزا|تحويل/iu.test(query)) {
    const pay = storeSettings.payment || {};
    const methods = [];
    if (pay.cod !== false) methods.push(arabic ? 'الدفع عند الاستلام (كاش)' : 'Cash on Delivery (COD)');
    if (pay.instapay && pay.instapayNumber) {
      methods.push(arabic ? `إنستاباي (InstaPay) على رقم/حساب: ${pay.instapayNumber}` : `InstaPay (${pay.instapayNumber})`);
    }
    const baseMsg = arabic
      ? `طرق الدفع المتاحة في نيسا: ${methods.join(' و ')}.`
      : `Available payment methods at Nisa: ${methods.join(' and ')}.`;
    return {
      content: baseMsg,
      ...(pay.instapay && pay.instapayNumber ? { instaPayCta: { number: pay.instapayNumber } } : {}),
    };
  }

  // 7. Delivery & city-specific fees
  if (/ship|deliver|shipping|fee|fees|شحن|توصيل|مصاريف الشحن|تكلفه الشحن|التوصيل|يوصل|بيوصل/iu.test(query)) {
    const cities = getDeliveryCities(store);
    const matchedCity = cities.find(c =>
      [c.name?.en, c.name?.ar].some(n => n && query.includes(normalizeText(n)))
    );
    if (matchedCity) {
      const cityName = matchedCity.name?.[language] || matchedCity.name?.en;
      return {
        content: arabic
          ? `تكلفة التوصيل إلى ${cityName} هي ${matchedCity.deliveryFee} جنيه، وبيوصل الطلب خلال 2 إلى 5 أيام عمل (يتم الشحن خلال 1–2 يوم عمل). اختاري المدينة في صفحة إتمام الطلب (checkout) لتأكيد السعر النهائي.`
          : `Delivery to ${cityName} is ${matchedCity.deliveryFee} EGP. Orders usually arrive within 2–5 business days (dispatched in 1–2 business days). Select your city at checkout to see the exact fee before placing your order.`,
      };
    }
    return {
      content: arabic
        ? 'نوصل لجميع محافظات مصر خلال 2–5 أيام عمل (مثل القاهرة والجيزة: 90 جنيه، الإسكندرية: 110 جنيه، أسوان والأقصر: 150 جنيه). اختاري محافظتك في صفحة إتمام الطلب عشان تشوفي تكلفة التوصيل الدقيقة قبل التأكيد.'
        : 'We deliver across Egypt in 2–5 business days (for example: Cairo & Giza 90 EGP, Alexandria 110 EGP, Aswan 150 EGP). Select your city at checkout to see the exact delivery fee before placing your order.',
    };
  }

  // 8. Discounts / Sale / Offers
  if (/^(.*)(sale|discount|offers?|promo|خصم|خصومات|تخفيض|تخفيضات|عروض|سيل)(.*)$/iu.test(query) &&
      !findMatchingProducts(store, message, 1).length) {
    const discounted = store.listProducts({ activeOnly: true })
      .filter(p => p.discountPrice && p.discountPrice < p.price && (p.stock ?? 0) > 0)
      .slice(0, 5);
    if (discounted.length) {
      const lines = discounted.map(p => formatProductLine(p, language)).join('\n');
      return {
        content: (arabic ? 'دي أبرز القطع اللي عليها خصم حاليًا:\n\n' : 'Here are our current sale pieces:\n\n') + lines,
        productCards: toProductCards(discounted, language),
      };
    }
  }

  // 8b. Recommendations / Seasonal queries (صيفي / شتوي / ترشحلي / recommend)
  if (/ترشح|رشح|اقترح|اقتراح|صيفي|صيف|شتوي|شتا|مبهج|الوان مبهجه|recommend|suggest|summer|winter|colorful|bright/iu.test(query)) {
    const isWinter = /شتوي|شتا|winter|coat|cardigan|معطف|كاب/iu.test(query);
    const isSummer = /صيفي|صيف|summer|مبهج|linen|كتان/iu.test(query);
    const products = store.listProducts({ activeOnly: true }).filter(p => (p.stock ?? 0) > 0);
    const categories = store.listCategories();
    const preferredCatIds = new Set(
      categories
        .filter(c => {
          const label = normalizeText(`${c.name?.en || ''} ${c.name?.ar || ''}`);
          if (isWinter) return /w.?25|ruzgar|روزجار/i.test(label);
          if (isSummer) return /s.?26|s.?25|toprak|miras|dogus|توبراك|ميراث|دوغوش/i.test(label);
          return false;
        })
        .map(c => c.id)
    );
    const picked = (preferredCatIds.size
      ? products.filter(p => preferredCatIds.has(p.categoryId))
      : products
    ).slice(0, 4);
    if (picked.length) {
      const intro = arabic
        ? (isWinter
          ? 'دي أبرز ترشيحاتنا الشتوية المتوفرة حاليًا:\n\n'
          : isSummer
            ? 'دي أبرز ترشيحاتنا الصيفية بألوان مميزة المتوفرة حاليًا:\n\n'
            : 'دي بعض القطع المميزة اللي بنرشحها لكِ حاليًا:\n\n')
        : (isWinter
          ? 'Here are our top winter picks currently in stock:\n\n'
          : isSummer
            ? 'Here are our top summer picks currently in stock:\n\n'
            : 'Here are some of our top recommended pieces right now:\n\n');
      return {
        content: intro + picked.map(p => formatProductLine(p, language)).join('\n\n'),
        productCards: toProductCards(picked, language),
      };
    }
  }

  // 9. Categories / Collections
  if (/collection|collections|categor|مجموعه|مجموعات|كولكشن|اقسام|أقسام/iu.test(query)) {
    const cats = store.listCategories();
    if (cats.length) {
      const names = cats.map(c => '• ' + (c.name?.[language] || c.name?.en)).join('\n');
      return {
        content: (arabic ? 'المجموعات المتوفرة في نيسا:\n' : 'Available collections at Nisa:\n') + names,
      };
    }
  }

  // 10. About Nisa / Contact / Order tracking
  if (/about|story|who are you|قصه|عن نيسا|من انتم/iu.test(query)) {
    const about = getPageSummary(store, 'about', language);
    if (about) return { content: about.slice(0, 500) };
  }
  if (/order status|track|where is my order|تتبع|طلبي|اوردر|الاوردر|متابعه الطلب/iu.test(query)) {
    return {
      offerHuman: true,
      content: arabic
        ? 'لمتابعة حالة طلبك أو تعديله، يمكنك التحدث مع فريق خدمة العملاء مباشرة بالضغط على زر التحدث مع موظف بالأسفل أو كتابة «سؤال بشري» مع رقم الطلب.'
        : 'To track or update an existing order, please click "Talk to a human" below (or type "human") and share your order number with our team.',
    };
  }

  // 11. Smart Product & Category Search
  const matchedProducts = findMatchingProducts(store, message, 4);
  if (matchedProducts.length) {
    const lines = matchedProducts.map(p => formatProductLine(p, language)).join('\n\n');
    const header = arabic
      ? (matchedProducts.length === 1 ? 'إليكِ تفاصيل المنتج:\n\n' : 'إليكِ المنتجات المطابقة لبحثك:\n\n')
      : (matchedProducts.length === 1 ? 'Here are the product details:\n\n' : 'Here are the matching products:\n\n');
    return {
      content: header + lines,
      productCards: toProductCards(matchedProducts, language),
    };
  }

  // Category fallback
  const categories = store.listCategories();
  const matchedCat = categories.find(c =>
    [c.name?.en, c.name?.ar].some(n => n && (query.includes(normalizeText(n)) || normalizeText(n).includes(query)))
  );
  if (matchedCat) {
    const catProducts = store.listProducts({ activeOnly: true }).filter(p => p.categoryId === matchedCat.id).slice(0, 5);
    if (catProducts.length) {
      return {
        content: (arabic ? 'دي بعض القطع من المجموعة:\n\n' : 'Here are some pieces from this collection:\n\n') +
          catProducts.map(p => formatProductLine(p, language)).join('\n\n'),
        productCards: toProductCards(catProducts, language),
      };
    }
  }

  // 12. Helpful fallback with human escalation offer
  return {
    offerHuman: true,
    content: arabic
      ? 'ممكن توضحيلي اسم القطعة أو سؤالك أكتر؟ أقدر أساعدك في الأسعار، الألوان، المقاسات، التوصيل، أو سياسة الاسترجاع — أو تقدري تتواصلي مع حد من فريقنا مباشرة بالضغط على الزر بالأسفل.'
      : 'Could you share the product name or a bit more detail? I can help with prices, colors, sizes, delivery fees, or return policy — or you can connect with our team using the button below.',
  };
}

/**
 * Build a comprehensive system prompt for external LLM providers (Gemini / OpenAI-compatible)
 * so the AI knows the entire Nisa storefront, catalog, policies, and delivery fees.
 */
export function buildLlmSystemPrompt(store, language, chatHistory = []) {
  const aiConfig = readAiSettings(store);
  const storeSettings = readStoreSettings(store);
  const products = store.listProducts({ activeOnly: true });
  const categories = new Map(store.listCategories().map(c => [c.id, c.name?.en || c.name?.ar || '']));

  const catalogLines = products.slice(0, 45).map(p => {
    const price = p.discountPrice && p.discountPrice < p.price
      ? `${p.discountPrice} EGP (sale from ${p.price} EGP)`
      : `${p.price} EGP`;
    const colors = productColorsInfo(p).available.join(', ');
    const sizes = Array.isArray(p.sizes) && p.sizes.length ? p.sizes.join(', ') : '';
    const cat = categories.get(p.categoryId) || '';
    return `- ${p.name?.en}${p.name?.ar && p.name.ar !== p.name.en ? ` / ${p.name.ar}` : ''} [${cat}]: ${price}, stock=${p.stock ?? 0}${colors ? `, colors: ${colors}` : ''}${sizes ? `, sizes: ${sizes}` : ''}`;
  });

  const pay = storeSettings.payment || {};
  const paymentText = [
    pay.cod !== false ? 'Cash on Delivery (COD)' : '',
    pay.instapay && pay.instapayNumber ? `InstaPay (${pay.instapayNumber})` : '',
  ].filter(Boolean).join(', ');

  const cities = getDeliveryCities(store).slice(0, 15).map(c => `${c.name?.en}/${c.name?.ar}: ${c.deliveryFee} EGP`).join('; ');
  const historyText = chatHistory.slice(-6).map(m => `${m.role}: ${m.content}`).join('\n');

  return [
    `You are Nisa's smart, friendly modest-fashion shopping assistant.`,
    `CRITICAL: Always reply in ${language === 'ar' ? 'natural, warm Egyptian Arabic (العربية)' : 'clear, friendly English'}.`,
    `Be concise, accurate, and helpful. Never invent prices, stock, or policies not listed below. If the customer asks for a human or an order modification you cannot perform, tell them they can click "Talk to a human" / "سؤال بشري".`,
    aiConfig.instructions ? `Store custom instructions: ${aiConfig.instructions}` : '',
    aiConfig.sizeGuide?.[language] ? `Size guide: ${aiConfig.sizeGuide[language]}` : '',
    aiConfig.inspection?.[language] ? `Inspection policy: ${aiConfig.inspection[language]}` : '',
    `Shipping & Delivery: Ships across Egypt in 2-5 business days (dispatch 1-2 business days). Fees vary by city at checkout (${cities}).`,
    `Return Policy: Inspection upon delivery is allowed before paying the courier (return on the spot paying delivery fee only). No returns/exchanges after accepting and courier leaves. Defective items are replaced.`,
    paymentText ? `Payment Methods: ${paymentText}.` : '',
    `Active Catalog (${products.length} items):\n${catalogLines.join('\n')}`,
    historyText ? `Recent conversation:\n${historyText}` : '',
  ].filter(Boolean).join('\n\n');
}
