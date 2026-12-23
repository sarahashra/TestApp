import { Lang } from './types';

export const UI_COPY: Record<
  Lang,
  {
    shopCollection: string;
    allProducts: string;
    newArrivals: string;
    ourCollections: string;
    featuredPieces: string;
    bestSellers: string;
    bestSellersKicker: string;
    bestSellersSubtitle: string;
    customerLove: string;
    viewAll: string;
    shopNow: string;
    exploreCollection: string;
    searchPlaceholder: string;
    cartTitle: string;
    productCol: string;
    totalCol: string;
    emptyBag: string;
    keepShopping: string;
    subtotal: string;
    checkout: string;
    checkoutSuccess: string;
    addToBag: string;
    outOfStock: string;
    preOrder: string;
    preOrderBadge: string;
    preOrderDefaultNote: string;
    sale: string;
    wishlist: string;
    wishlistEmpty: string;
    policies: string;
    aboutStore: string;
    aboutCopy: string;
    contactUs: string;
    newsletterHeading: string;
    newsletterDesc: string;
    newsletterPlaceholder: string;
    newsletterSuccess: string;
    newsletterInvalid: string;
    color: string;
    size: string;
    details: string;
    washingTips: string;
    sortLabel: string;
    sortNewest: string;
    sortPriceAsc: string;
    sortPriceDesc: string;
    sortSale: string;
    inStockOnly: string;
    resultsCount: string;
    noResults: string;
    clearFilters: string;
    rights: string;
    switchLang: string;
    addedToBag: string;
    removedFromWishlist: string;
    addedToWishlist: string;
  }
> = {
  en: {
    shopCollection: 'SHOP COLLECTION',
    allProducts: 'All Products',
    newArrivals: 'New Arrivals',
    ourCollections: 'Our Collections',
    featuredPieces: 'Featured Pieces',
    bestSellers: 'Best Sellers',
    bestSellersKicker: 'Most Loved',
    bestSellersSubtitle: 'Signature silhouettes chosen by our community across every season.',
    customerLove: 'Customer Love',
    viewAll: 'View All',
    shopNow: 'Shop Now',
    exploreCollection: 'Explore collection',
    searchPlaceholder: 'Search abayas, dresses, coats...',
    cartTitle: 'Cart',
    productCol: 'PRODUCT',
    totalCol: 'TOTAL',
    emptyBag: 'Your bag is empty',
    keepShopping: 'Keep shopping',
    subtotal: 'Subtotal',
    checkout: 'Proceed to Checkout',
    checkoutSuccess: 'Demo order placed! Thank you for shopping with Nisa.',
    addToBag: 'Add to Bag',
    outOfStock: 'Out of Stock',
    preOrder: 'Pre-order',
    preOrderBadge: 'Pre-order',
    preOrderDefaultNote: 'Available for pre-order — we will prepare and ship it as soon as it is ready.',
    sale: 'SALE',
    wishlist: 'Wishlist',
    wishlistEmpty: 'Your wishlist is empty. Tap the heart on any piece to save it here.',
    policies: 'POLICIES',
    aboutStore: 'ABOUT NISA',
    aboutCopy:
      'Nisa is an Egyptian modest fashion house crafting structured silhouettes, natural fabrics, and timeless seasonal collections.',
    contactUs: 'CONTACT US',
    newsletterHeading: 'Subscribe to our emails',
    newsletterDesc: 'Be the first to know about new collections and exclusive offers.',
    newsletterPlaceholder: 'Email address',
    newsletterSuccess: 'Subscribed! Welcome to Nisa.',
    newsletterInvalid: 'Please enter a valid email address.',
    color: 'Color',
    size: 'Size',
    details: 'Details',
    washingTips: 'Care & Washing',
    sortLabel: 'Sort by',
    sortNewest: 'Featured',
    sortPriceAsc: 'Price: Low to High',
    sortPriceDesc: 'Price: High to Low',
    sortSale: 'On Sale First',
    inStockOnly: 'In stock only',
    resultsCount: 'pieces',
    noResults: 'No pieces match your current filters.',
    clearFilters: 'Clear Filters',
    rights: '© 2026 — Nisa. All rights reserved.',
    switchLang: 'العربية',
    addedToBag: 'Added to bag',
    removedFromWishlist: 'Removed from wishlist',
    addedToWishlist: 'Saved to wishlist',
  },
  ar: {
    shopCollection: 'تسوقي المجموعات',
    allProducts: 'جميع المنتجات',
    newArrivals: 'وصل حديثاً',
    ourCollections: 'مجموعاتنا',
    featuredPieces: 'قطع مختارة',
    bestSellers: 'الأكثر مبيعاً',
    bestSellersKicker: 'الأكثر طلباً',
    bestSellersSubtitle: 'تصاميمنا المميزة المختارة من عميلاتنا في كل موسم.',
    customerLove: 'آراء عميلاتنا',
    viewAll: 'عرض الكل',
    shopNow: 'تسوقي الآن',
    exploreCollection: 'استكشفي المجموعة',
    searchPlaceholder: 'ابحثي عن عبايات، فساتين، معاطف...',
    cartTitle: 'حقيبة التسوق',
    productCol: 'المنتج',
    totalCol: 'الإجمالي',
    emptyBag: 'حقيبتك فارغة',
    keepShopping: 'مواصلة التسوق',
    subtotal: 'المجموع الفرعي',
    checkout: 'إتمام الطلب',
    checkoutSuccess: 'تم تسجيل الطلب التجريبي بنجاح! شكراً لتسوقك من نيسا.',
    addToBag: 'أضيفي إلى الحقيبة',
    outOfStock: 'نفذت الكمية',
    preOrder: 'طلب مسبق',
    preOrderBadge: 'طلب مسبق',
    preOrderDefaultNote: 'متاح للطلب المسبق — سيتم تجهيزه وشحنه فور توفره.',
    sale: 'تخفيض',
    wishlist: 'المفضلة',
    wishlistEmpty: 'قائمة المفضلة فارغة. اضغطي على القلب لحفظ القطع هنا.',
    policies: 'السياسات',
    aboutStore: 'عن نيسا',
    aboutCopy:
      'نيسا علامة أزياء مصرية محتشمة تقدم قصّات متقنة وأقمشة طبيعية ومجموعات موسمية خالدة.',
    contactUs: 'تواصلي معنا',
    newsletterHeading: 'اشتركي في نشرتنا البريدية',
    newsletterDesc: 'كوني أول من يعلم عن المجموعات الجديدة والعروض الحصرية.',
    newsletterPlaceholder: 'البريد الإلكتروني',
    newsletterSuccess: 'تم الاشتراك بنجاح! أهلاً بكِ في نيسا.',
    newsletterInvalid: 'يرجى إدخال بريد إلكتروني صحيح.',
    color: 'اللون',
    size: 'المقاس',
    details: 'التفاصيل',
    washingTips: 'إرشادات الغسيل والعناية',
    sortLabel: 'ترتيب حسب',
    sortNewest: 'المميزة',
    sortPriceAsc: 'السعر: من الأقل للأعلى',
    sortPriceDesc: 'السعر: من الأعلى للأقل',
    sortSale: 'العروض أولاً',
    inStockOnly: 'المتوفر فقط',
    resultsCount: 'قطعة',
    noResults: 'لا توجد قطع مطابقة لخيارات البحث.',
    clearFilters: 'مسح الفلاتر',
    rights: '© 2026 — نيسا. جميع الحقوق محفوظة.',
    switchLang: 'English',
    addedToBag: 'تمت الإضافة إلى الحقيبة',
    removedFromWishlist: 'تمت الإزالة من المفضلة',
    addedToWishlist: 'تم الحفظ في المفضلة',
  },
};

export const INFO_PAGES: Record<
  string,
  { title: Record<Lang, string>; body: Record<Lang, string[]> }
> = {
  about: {
    title: { en: 'About Nisa', ar: 'عن نيسا' },
    body: {
      en: [
        'Nisa — Elegance in Modesty. Not for every eye.',
        'Born in Egypt, Nisa creates thoughtful modest silhouettes balancing structure, comfort, and timeless drape across seasonal collections including MİRAS, RÜZGAR, Toprak, and Doğuş.',
        'Every garment is produced in small batches using breathable natural linens, heavyweight cottons, and wool-blend weaves.',
      ],
      ar: [
        'نيسا — الأناقة في الاحتشام. ليست مناسبة لكل الأذواق.',
        'علامة أزياء محتشمة تقدم تصاميم مدروسة تجمع بين القوام المتماسك والانسيابية والراحة عبر مجموعات موسمية مثل ميراث وروزجار وتوبراك ودوغوش.',
        'تُصنع كل قطعة بكميات محدودة باستخدام أقمشة الكتان الطبيعي والقطن الفاخر ومزيج الصوف.',
      ],
    },
  },
  'shipping-policy': {
    title: { en: 'Shipping & Delivery', ar: 'الشحن والتوصيل' },
    body: {
      en: [
        'Orders across Cairo and Giza are typically delivered within 2–4 business days.',
        'All other Egyptian governorates are delivered within 3–6 business days via our courier partners.',
        'You will receive a confirmation message with tracking details once your parcel is dispatched.',
      ],
      ar: [
        'يتم توصيل الطلبات داخل القاهرة والجيزة خلال ٢ إلى ٤ أيام عمل.',
        'باقي محافظات مصر خلال ٣ إلى ٦ أيام عمل عبر شركاء الشحن.',
        'ستصلك رسالة تأكيد وتفاصيل التتبع فور شحن الطلب.',
      ],
    },
  },
  'return-policy': {
    title: { en: 'Return & Exchange Policy', ar: 'سياسة الإرجاع والاستبدال' },
    body: {
      en: [
        'Returns and size exchanges are accepted within 14 days of delivery, provided items are unworn, unwashed, and have original tags intact.',
        'Sale items may be exchanged for another size or store credit subject to availability.',
      ],
      ar: [
        'يمكن الاسترجاع أو استبدال المقاس خلال ١٤ يوماً من الاستلام بشرط أن تكون القطعة غير مستخدمة وبحالتها الأصلية مع البطاقات.',
        'قطع التخفيضات متاحة للاستبدال حسب توفر المقاس.',
      ],
    },
  },
  privacy: {
    title: { en: 'Privacy Policy', ar: 'سياسة الخصوصية' },
    body: {
      en: [
        'We respect your privacy and only collect contact and delivery details required to fulfill your orders and notify you of new releases when subscribed.',
        'This local storefront rebuild stores your cart, wishlist, and language preference exclusively in your browser localStorage.',
      ],
      ar: [
        'نحترم خصوصيتك ولا نجمع سوى البيانات اللازمة لتنفيذ الطلبات وإرسال التحديثات عند الاشتراك.',
        'تحفظ هذه النسخة سلة التسوق والمفضلة واللغة محلياً داخل متصفحك فقط.',
      ],
    },
  },
  contact: {
    title: { en: 'Contact Us', ar: 'تواصلي معنا' },
    body: {
      en: [
        'For sizing guidance, order inquiries, or styling assistance, reach us via WhatsApp (+20 101 180 0886) or Instagram (@nisa.modest.wear).',
        'Customer support hours: Saturday to Thursday, 10:00 AM – 8:00 PM EET.',
      ],
      ar: [
        'للاستفسار عن المقاسات أو الطلبات، تواصلي معنا عبر واتساب (+20 101 180 0886) أو إنستغرام (@nisa.modest.wear).',
        'ساعات العمل: من السبت إلى الخميس، ١٠ صباحاً حتى ٨ مساءً.',
      ],
    },
  },
};

const COLOR_MAP: Record<string, string> = {
  black: '#1c1c1e',
  'washed black': '#38383b',
  'black stripe': '#2c2d30',
  'navy blue': '#1d3557',
  navy: '#1d3557',
  'dark blue': '#1e3a5f',
  'baby blue': '#a7c7e7',
  blue: '#43698d',
  beige: '#d8c7b2',
  'light beige': '#e6dac8',
  'soft beige': '#dfd2c0',
  'stone beige': '#c6bdb0',
  'beige stripe': '#cbb89d',
  'olive beige': '#8b856b',
  'army green': '#4b5842',
  'forest green': '#244232',
  'olive green': '#55623d',
  'light olive green': '#8c9674',
  olive: '#6b7044',
  'mint green': '#a8d5ba',
  kiwi: '#8da45c',
  green: '#3d5a45',
  brown: '#5b3c2c',
  chocolate: '#4a2c1d',
  'chocolate brown': '#4a2c1d',
  mocha: '#7b5e4b',
  havana: '#8b5a3c',
  greige: '#b8b0a4',
  ivory: '#f5f1e6',
  'pure white': '#ffffff',
  white: '#fafafa',
  'off white': '#f4efe6',
  offwhite: '#f4efe6',
  'baby yellow': '#f6eab3',
  yellow: '#e6c96e',
  'deep grey': '#36393f',
  'deep gray': '#36393f',
  'dark grey': '#4a4e54',
  'dark gray': '#4a4e54',
  'medium grey': '#8d9096',
  'medium gray': '#8d9096',
  grey: '#8d9096',
  gray: '#8d9096',
  burgundy: '#662432',
  maroon: '#5c1d28',
  rose: '#c78c93',
  pink: '#d9a7b0',
  lavander: '#c4b5d6',
  lavender: '#c4b5d6',
};

const COLOR_KEYS_BY_LENGTH = Object.keys(COLOR_MAP).sort((a, b) => b.length - a.length);

export function getColorHex(colorName: string): string {
  const key = colorName.trim().toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');
  if (COLOR_MAP[key]) return COLOR_MAP[key];
  const compact = key.replace(/\s+/g, '');
  if (COLOR_MAP[compact]) return COLOR_MAP[compact];
  for (const candidate of COLOR_KEYS_BY_LENGTH) {
    if (key.includes(candidate)) return COLOR_MAP[candidate];
  }
  return '#8f9aa6';
}

export function stripHtml(html: string): string {
  return html
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ALLOWED_TAGS = new Set([
  'H1',
  'H2',
  'H3',
  'H4',
  'P',
  'BR',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'UL',
  'OL',
  'LI',
  'BLOCKQUOTE',
  'A',
]);

export function sanitizeRichHtml(rawHtml: string): string {
  const normalized = (rawHtml || '').replace(/&nbsp;|\u00a0/g, ' ').trim();
  if (!normalized) return '';
  if (typeof DOMParser === 'undefined') return normalized;

  const doc = new DOMParser().parseFromString(normalized, 'text/html');
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME') return '';

    const childrenHtml = Array.from(el.childNodes).map(walk).join('');
    if (!ALLOWED_TAGS.has(tag)) return childrenHtml;

    const lower = tag.toLowerCase();
    if (lower === 'br') return '<br />';
    if (lower === 'a') {
      const href = el.getAttribute('href') || '';
      const safe =
        href.startsWith('http://') ||
        href.startsWith('https://') ||
        href.startsWith('/') ||
        href.startsWith('mailto:') ||
        href.startsWith('tel:');
      if (!safe) return childrenHtml;
      const escapedHref = href.replace(/"/g, '&quot;');
      return `<a href="${escapedHref}" target="_blank" rel="noopener noreferrer">${childrenHtml}</a>`;
    }
    return `<${lower}>${childrenHtml}</${lower}>`;
  };

  return Array.from(doc.body.childNodes).map(walk).join('');
}

export function matchCategorySlug(productCategoryName: string, filterSlug: string): boolean {
  if (!filterSlug) return true;
  const norm = (s: string) =>
    s
      .replace(/[İı]/g, 'i')
      .replace(/[ğ]/g, 'g')
      .replace(/[ü]/g, 'u')
      .replace(/[ş]/g, 's')
      .replace(/[ö]/g, 'o')
      .replace(/[ç]/g, 'c')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

  const pNorm = norm(productCategoryName);
  const fNorm = norm(filterSlug);

  // Match aliases between collection URLs and category names (e.g. miras-collection-s26 / rzgr-collection-s25 / dou-collection-s25)
  if (fNorm.includes('miras') && pNorm.includes('miras')) return true;
  if ((fNorm.includes('rzgr') || fNorm.includes('ruzgar')) && pNorm.includes('ruzgar')) return true;
  if ((fNorm.includes('dou') || fNorm.includes('dogus')) && pNorm.includes('dogus')) return true;
  if (fNorm.includes('toprak') && pNorm.includes('toprak')) return true;
  if (fNorm.includes('endofseason') && pNorm.includes('endofseason')) return true;

  return pNorm.includes(fNorm) || fNorm.includes(pNorm);
}
