// Normalizes live API payloads (and the bundled store.json fallback) into
// the internal types in src/types.ts. The live API returns colors as
// string[], per-color availability/media in separate fields, and category
// as an object; store.json already uses the internal object shapes.

import type {
  Category,
  CollectionTile,
  Feedback,
  HeroSlide,
  LocalizedText,
  Product,
  ProductColor,
  PromoBanner,
  QuickLink,
  SocialLinks,
  StoreData,
} from '../types';

type Raw = Record<string, unknown>;

const asRecord = (v: unknown): Raw =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {};

const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const asString = (v: unknown, fallback = ''): string =>
  typeof v === 'string' ? v : fallback;

const asNumber = (v: unknown, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;

const localized = (v: unknown): LocalizedText => {
  const r = asRecord(v);
  return {
    en: asString(r.en),
    ar: asString(r.ar, asString(r.en)),
  };
};

const colorKey = (v: unknown): string =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

function normalizeColors(raw: Raw): ProductColor[] {
  const liveColors = asArray(raw.colors);
  const availabilityColors = asArray(asRecord(raw.availability).colors);
  const colorMedia = asRecord(raw.colorMedia);

  // Fallback shape: colors are already objects.
  if (liveColors.length > 0 && typeof liveColors[0] === 'object' && liveColors[0] !== null) {
    return liveColors.map((entry) => {
      const c = asRecord(entry);
      return {
        color: asString(c.color),
        available: c.available !== false,
        outOfStock: Boolean(c.outOfStock),
        imageUrl: asString(c.imageUrl),
      };
    });
  }

  const byKey = new Map<string, ProductColor>();
  for (const entry of availabilityColors) {
    const c = asRecord(entry);
    const name = asString(c.color);
    if (!name) continue;
    byKey.set(colorKey(name), {
      color: name,
      available: c.available !== false,
      outOfStock: Boolean(c.outOfStock),
      imageUrl:
        asString(c.imageUrl) ||
        asString(asRecord(asRecord(colorMedia[name]).default).url) ||
        asString(asRecord(asRecord(colorMedia[name]).hover).url),
    });
  }
  for (const entry of liveColors) {
    const name = asString(entry);
    if (!name) continue;
    const key = colorKey(name);
    if (!byKey.has(key)) {
      byKey.set(key, {
        color: name,
        available: true,
        outOfStock: false,
        imageUrl:
          asString(asRecord(asRecord(colorMedia[name]).default).url) ||
          asString(asRecord(asRecord(colorMedia[name]).hover).url),
      });
    }
  }
  return [...byKey.values()];
}

export function normalizeProduct(input: unknown): Product {
  const raw = asRecord(input);
  const media = asRecord(raw.media);
  const mediaDefault = asRecord(media.default);
  const mediaHover = asRecord(media.hover);

  const colors = normalizeColors(raw);
  const defaultImage =
    asString(raw.defaultImage) ||
    asString(mediaDefault.url) ||
    colors[0]?.imageUrl ||
    '';
  const hoverImage =
    asString(raw.hoverImage) ||
    asString(mediaHover.url) ||
    colors.find((c) => c.imageUrl && c.imageUrl !== defaultImage)?.imageUrl ||
    '';

  const category = asRecord(raw.category);
  const categoryNameRaw = asRecord(raw.categoryName);
  const categoryName: LocalizedText =
    categoryNameRaw.en || categoryNameRaw.ar
      ? localized(raw.categoryName)
      : localized(category.name);

  const price = asNumber(raw.price);
  const discountRaw = raw.discountPrice;
  const discountPrice =
    discountRaw != null && typeof discountRaw === 'number' && discountRaw < price
      ? discountRaw
      : discountRaw != null && typeof discountRaw === 'number'
        ? discountRaw
        : null;

  return {
    id: asString(raw.id, asString(raw._id)),
    name: localized(raw.name),
    slug:
      typeof raw.slug === 'object' && raw.slug !== null
        ? localized(raw.slug)
        : { en: asString(raw.slug), ar: asString(raw.slug) },
    description: localized(raw.description),
    details: localized(raw.details),
    washingTips: localized(raw.washingTips),
    categoryId: asString(raw.categoryId, asString(category._id)),
    categoryName,
    price,
    discountPrice,
    discountPercent: asNumber(raw.discountPercent, discountPrice != null && price > 0 ? Math.round((1 - discountPrice / price) * 100) : 0),
    defaultImage,
    hoverImage,
    images: asArray(raw.images).map((v) => asString(v)).filter(Boolean),
    imagesMobile: asArray(raw.imagesMobile).map((v) => asString(v)),
    imageColors: asArray(raw.imageColors).map((v) => asString(v)),
    media: {
      default: mediaDefault.url
        ? (mediaDefault as { type: string; url: string; urlMobile?: string })
        : undefined,
      hover: mediaHover.url
        ? (mediaHover as { type: string; url: string; urlMobile?: string })
        : undefined,
    },
    colorMedia: asRecord(raw.colorMedia) as Product['colorMedia'],
    videos: asArray(raw.videos).map((v) => asString(v)).filter(Boolean),
    vendor: asString(raw.vendor) || undefined,
    soldQty: asNumber(raw.soldQty),
    deliveredBuyerCount: asNumber(raw.deliveredBuyerCount),
    sizePrices: asArray(raw.sizePrices).map((v) => asNumber(v)),
    sizeChartImage: asString(raw.sizeChartImage) || undefined,
    sizes: asArray(raw.sizes).map((v) => asString(v)).filter(Boolean),
    colors,
    variants: asArray(raw.variants).map((entry) => {
      const v = asRecord(entry);
      return {
        color: asString(v.color),
        size: asString(v.size),
        stock: asNumber(v.stock),
        outOfStock: Boolean(v.outOfStock),
      };
    }),
    stock: asNumber(raw.stock),
    status: asString(raw.status) || undefined,
    isNewArrival: Boolean(raw.isNewArrival),
    preOrderEnabled: Boolean(raw.preOrderEnabled),
    preOrderNote: raw.preOrderNote ? localized(raw.preOrderNote) : undefined,
    averageRating:
      raw.averageRating != null && typeof raw.averageRating === 'number'
        ? raw.averageRating
        : null,
    ratingCount: asNumber(raw.ratingCount),
  };
}

export function normalizeProducts(input: unknown): Product[] {
  return asArray(input).map(normalizeProduct).filter((p) => p.id);
}

export function normalizeCategory(input: unknown): Category {
  const raw = asRecord(input);
  return {
    id: asString(raw.id, asString(raw._id)),
    name: localized(raw.name),
    description: localized(raw.description),
    slug: asString(raw.slug),
    comingSoon: Boolean(raw.comingSoon),
  };
}

export function normalizeCategories(input: unknown): Category[] {
  return asArray(input).map(normalizeCategory).filter((c) => c.id);
}

/** Bundle social normalization: canonical order + telegram/whatsapp URL cleanup. */
export function normalizeSocialLinks(input: unknown): SocialLinks {
  const raw = asRecord(input);
  const clean = (v: unknown): string | undefined => {
    const s = asString(v).trim();
    return s ? s : undefined;
  };
  let telegram = clean(raw.telegram);
  if (telegram && !/^https?:\/\//i.test(telegram)) {
    telegram = `https://t.me/${telegram.replace(/^@/, '')}`;
  }
  let whatsapp = clean(raw.whatsapp);
  if (whatsapp && !/^https?:\/\//i.test(whatsapp)) {
    const digits = whatsapp.replace(/[^\d]/g, '');
    whatsapp = digits ? `https://wa.me/${digits}` : whatsapp;
  }
  const out: SocialLinks = {};
  const order: Array<keyof SocialLinks> = [
    'facebook',
    'instagram',
    'telegram',
    'whatsapp',
    'twitter',
    'x',
    'tiktok',
    'youtube',
  ];
  for (const key of order) {
    const value = key === 'telegram' ? telegram : key === 'whatsapp' ? whatsapp : clean(raw[key]);
    if (value) out[key] = value;
  }
  return out;
}

export function normalizeQuickLinks(input: unknown): QuickLink[] {
  return asArray(input)
    .map((entry) => {
      const q = asRecord(entry);
      return {
        label: localized(q.label),
        url: asString(q.url),
        section: asString(q.section) || undefined,
      };
    })
    .filter((q) => q.url);
}

export function normalizeHeroSlides(input: unknown): HeroSlide[] {
  return asArray(input)
    .map((entry) => {
      const s = asRecord(entry);
      const ctaUrl = asString(s.ctaUrl);
      let ctaCategory = asString(s.ctaCategory);
      if (!ctaCategory && ctaUrl.includes('category=')) {
        ctaCategory = decodeURIComponent(ctaUrl.split('category=')[1].split('&')[0] || '');
      }
      return {
        image: asString(s.image),
        title: localized(s.title),
        subtitle: localized(s.subtitle),
        ctaLabel: localized(s.ctaLabel),
        ctaCategory,
        ctaUrl: ctaUrl || undefined,
        enabled: s.enabled !== false,
        mediaType: asString(s.mediaType) || undefined,
        imageMobile: asString(s.imageMobile) || undefined,
        video: asString(s.video) || undefined,
      };
    })
    .filter((s) => s.enabled !== false);
}

export function normalizeCollections(input: unknown): CollectionTile[] {
  return asArray(input).map((entry) => {
    const c = asRecord(entry);
    const url = asString(c.url);
    let ctaCategory = asString(c.ctaCategory);
    if (!ctaCategory && url.includes('category=')) {
      ctaCategory = decodeURIComponent(url.split('category=')[1].split('&')[0] || '');
    }
    return {
      title: localized(c.title),
      image: asString(c.image),
      hoverImage: asString(c.hoverImage),
      ctaCategory,
      imageMobile: asString(c.imageMobile) || undefined,
      url: url || undefined,
      video: asString(c.video) || undefined,
      hoverVideo: asString(c.hoverVideo) || undefined,
      defaultMediaType: asString(c.defaultMediaType) || undefined,
      hoverMediaType: asString(c.hoverMediaType) || undefined,
    };
  });
}

export function normalizeFeedbacks(input: unknown): Feedback[] {
  return asArray(input).map((entry) => {
    const f = asRecord(entry);
    const product = asRecord(f.product);
    return {
      product: { name: localized(product.name) },
      customerName: asString(f.customerName, 'Anonymous'),
      message: asString(f.message),
      rating: asNumber(f.rating),
      image: asString(f.image) || undefined,
    };
  });
}

export function normalizePromoBanner(input: unknown, fallback?: PromoBanner): PromoBanner {
  const raw = asRecord(input);
  if (!raw || Object.keys(raw).length === 0) {
    return (
      fallback || {
        enabled: false,
        image: '',
        title: { en: '', ar: '' },
        subtitle: { en: '', ar: '' },
        ctaLabel: { en: '', ar: '' },
        ctaUrl: '',
      }
    );
  }
  return {
    enabled: Boolean(raw.enabled),
    image: asString(raw.image),
    imageMobile: asString(raw.imageMobile) || undefined,
    title: localized(raw.title),
    subtitle: localized(raw.subtitle),
    ctaLabel: localized(raw.ctaLabel),
    ctaUrl: asString(raw.ctaUrl),
  };
}

/** Build StoreData from /api/store/home + categories + products payloads. */
export function normalizeStoreData(args: {
  home: unknown;
  categories: unknown;
  products: unknown;
  fallback: StoreData;
}): StoreData {
  const home = asRecord(args.home);
  const store = asRecord(home.store);
  const fb = args.fallback.store;
  const announcement = asRecord(store.announcementBar);

  return {
    store: {
      name: localized(store.storeName ?? store.name) as LocalizedText,
      logo: asString(store.logo, fb.logo),
      favicon: asString(store.favicon, fb.favicon),
      currency: asString(store.currency, fb.currency),
      currencySymbol: asString(store.currencySymbol, fb.currencySymbol),
      announcementBar: {
        text: localized(announcement.text),
        enabled: Boolean(announcement.enabled),
        backgroundColor: asString(announcement.backgroundColor, fb.announcementBar.backgroundColor),
      },
      socialLinks:
        Object.keys(normalizeSocialLinks(store.socialLinks)).length > 0
          ? normalizeSocialLinks(store.socialLinks)
          : fb.socialLinks,
      showSocialLinks: store.showSocialLinks !== false,
      quickLinks:
        normalizeQuickLinks(store.quickLinks).length > 0
          ? normalizeQuickLinks(store.quickLinks)
          : fb.quickLinks,
      newsletterEnabled: store.newsletterEnabled !== false,
      discountCodeSupported: store.discountCodeSupported !== false,
      comingSoonMode: Boolean(store.comingSoonMode),
      comingSoonMessage: store.comingSoonMessage ? localized(store.comingSoonMessage) : undefined,
      underConstructionMode: Boolean(store.underConstructionMode),
      underConstructionMessage: store.underConstructionMessage
        ? localized(store.underConstructionMessage)
        : undefined,
      paymentMethodsDisplay: asRecord(store.paymentMethodsDisplay) as StoreData['store']['paymentMethodsDisplay'],
      seasonalFloatingIcons: asRecord(store.seasonalFloatingIcons) as StoreData['store']['seasonalFloatingIcons'],
      productsBanner: asRecord(store.productsBanner) as StoreData['store']['productsBanner'],
      liveViewers: asRecord(store.liveViewers) as StoreData['store']['liveViewers'],
      lowStockThreshold: asNumber(store.lowStockThreshold, 5),
      stockInfoThreshold: asNumber(store.stockInfoThreshold, 10),
      googleAnalyticsId: asString(store.googleAnalyticsId) || undefined,
      seoSettings: asRecord(store.seoSettings) as Record<string, unknown>,
      signupWelcome: asRecord(store.signupWelcome) as StoreData['store']['signupWelcome'],
      payment: asRecord(store.payment) as StoreData['store']['payment'],
    },
    categories: normalizeCategories(args.categories),
    heroSlides: normalizeHeroSlides(asRecord(home.hero).sections).length
      ? normalizeHeroSlides(asRecord(home.hero).sections)
      : args.fallback.heroSlides,
    collections: normalizeCollections(home.homeCollections).length
      ? normalizeCollections(home.homeCollections)
      : args.fallback.collections,
    promoBanner: normalizePromoBanner(home.promoBanner, args.fallback.promoBanner),
    newArrivalIds: asArray(home.newArrivals)
      .map((p) => asString(asRecord(p).id, asString(asRecord(p)._id)))
      .filter(Boolean),
    bestSellerIds: asArray(home.bestSellers)
      .map((p) => asString(asRecord(p).id, asString(asRecord(p)._id)))
      .filter(Boolean),
    promoProductIds: asArray(home.promoBannerProducts)
      .map((p) => asString(asRecord(p).id, asString(asRecord(p)._id)))
      .filter(Boolean),
    feedbacks: normalizeFeedbacks(home.feedbacks),
    products: normalizeProducts(args.products),
  };
}
