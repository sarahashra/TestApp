export type Lang = 'en' | 'ar';

export interface LocalizedText {
  en: string;
  ar: string;
}

export interface ProductColor {
  color: string;
  available: boolean;
  outOfStock: boolean;
  imageUrl: string;
}

export interface ProductVariant {
  color: string;
  size: string;
  stock: number;
  outOfStock: boolean;
}

export interface ProductMedia {
  type: string;
  url: string;
  urlMobile?: string;
}

export interface Product {
  id: string;
  name: LocalizedText;
  slug: LocalizedText;
  description: LocalizedText;
  details: LocalizedText;
  washingTips: LocalizedText;
  categoryId: string;
  categoryIds?: string[];
  categoryName: LocalizedText;
  price: number;
  discountPrice: number | null;
  discountPercent?: number;
  defaultImage: string;
  hoverImage: string;
  images?: string[];
  imagesMobile?: string[];
  imageColors?: string[];
  media?: { default?: ProductMedia; hover?: ProductMedia };
  colorMedia?: Record<string, { default?: ProductMedia; hover?: ProductMedia }>;
  videos?: string[];
  vendor?: string;
  costPerItem?: number | null;
  soldQty?: number;
  deliveredBuyerCount?: number;
  sizePrices?: number[];
  sizeChartImage?: string;
  sizes: string[];
  colors: ProductColor[];
  variants: ProductVariant[];
  stock: number;
  status?: string;
  isNewArrival: boolean;
  preOrderEnabled?: boolean;
  preOrderNote?: LocalizedText;
  averageRating: number | null;
  ratingCount: number;
}

export interface Category {
  id: string;
  name: LocalizedText;
  description: LocalizedText;
  slug: string;
  comingSoon?: boolean;
}

export interface HeroSlide {
  image: string;
  title: LocalizedText;
  subtitle: LocalizedText;
  ctaLabel: LocalizedText;
  ctaCategory: string;
  enabled?: boolean;
  mediaType?: string;
  imageMobile?: string;
  video?: string;
  ctaUrl?: string;
}

export interface CollectionTile {
  title: LocalizedText;
  image: string;
  hoverImage: string;
  ctaCategory: string;
  imageMobile?: string;
  url?: string;
  video?: string;
  hoverVideo?: string;
  defaultMediaType?: string;
  hoverMediaType?: string;
}

export interface PromoBanner {
  enabled: boolean;
  image: string;
  imageMobile?: string;
  title: LocalizedText;
  subtitle: LocalizedText;
  ctaLabel: LocalizedText;
  ctaUrl: string;
}

export interface Feedback {
  product: { name: LocalizedText };
  customerName: string;
  message: string;
  rating: number;
  image?: string;
}

export interface SocialLinks {
  facebook?: string;
  instagram?: string;
  whatsapp?: string;
  telegram?: string;
  twitter?: string;
  x?: string;
  tiktok?: string;
  youtube?: string;
}

export interface QuickLink {
  label: LocalizedText;
  url: string;
  section?: string;
}

export interface StoreData {
  store: {
    name: LocalizedText;
    logo: string;
    favicon: string;
    currency: string;
    currencySymbol: string;
    announcementBar: {
      text: LocalizedText;
      enabled: boolean;
      backgroundColor: string;
    };
    socialLinks: SocialLinks;
    showSocialLinks?: boolean;
    quickLinks: QuickLink[];
    newsletterEnabled?: boolean;
    discountCodeSupported?: boolean;
    comingSoonMode?: boolean;
    comingSoonMessage?: LocalizedText;
    underConstructionMode?: boolean;
    underConstructionMessage?: LocalizedText;
    paymentMethodsDisplay?: { enabled: boolean; icons: string[] };
    seasonalFloatingIcons?: { enabled: boolean; mode: string; icons: string[] };
    productsBanner?: {
      enabled: boolean;
      image: string;
      imageMobile?: string;
      text?: { en: string; ar: string };
    };
    liveViewers?: { enabled: boolean; minThreshold: number };
    lowStockThreshold?: number;
    stockInfoThreshold?: number;
    googleAnalyticsId?: string;
    seoSettings?: Record<string, unknown>;
    signupWelcome?: { enabled: boolean; percent: number; minOrderAmount: number; code?: string };
    payment?: { cod?: boolean; instapay?: boolean; instapayNumber?: string };
  };
  categories: Category[];
  heroSlides: HeroSlide[];
  collections: CollectionTile[];
  promoBanner: PromoBanner;
  newArrivalIds: string[];
  bestSellerIds: string[];
  promoProductIds: string[];
  feedbacks: Feedback[];
  products: Product[];
}

export interface CartItem {
  key: string;
  productId: string;
  color: string;
  size: string;
  quantity: number;
  price?: number;
  originalPrice?: number | null;
  maxStock?: number;
  isPreOrder?: boolean;
  /** Bundle variant label ("Color / Size" normalized); key derivation aid. */
  variant?: string;
}

export interface CatalogQuery {
  category?: string;
  search?: string;
  color?: string;
  size?: string;
  minPrice?: number;
  maxPrice?: number;
  availability?: string;
  newArrival?: boolean;
  minRating?: number;
  sort?: string;
  page?: number;
  allProducts?: boolean;
}

export type AccountPage =
  | 'dashboard'
  | 'login'
  | 'register'
  | 'verify-email'
  | 'forgot-password'
  | 'reset-password'
  | 'orders'
  | 'order-detail'
  | 'order-refund'
  | 'profile'
  | 'addresses'
  | 'wishlist'
  | 'loyalty';

export type RouteState =
  | { view: 'home'; lang: Lang }
  | { view: 'catalog'; lang: Lang; query: CatalogQuery }
  | { view: 'product'; lang: Lang; idOrSlug: string; color?: string }
  | { view: 'page'; lang: Lang; slug?: string }
  | { view: 'contact'; lang: Lang }
  | { view: 'cart'; lang: Lang }
  | { view: 'checkout'; lang: Lang }
  | { view: 'order-confirmation'; lang: Lang }
  | { view: 'track-order'; lang: Lang }
  | { view: 'wishlist'; lang: Lang }
  | { view: 'feedback-invite'; lang: Lang; token: string }
  | { view: 'pricing'; lang: Lang }
  | { view: 'coming-soon'; lang: Lang }
  | { view: 'under-construction'; lang: Lang }
  | { view: 'store-not-found'; lang: Lang }
  | { view: 'not-found'; lang: Lang }
  | { view: 'account'; lang: Lang; page: AccountPage; id?: string };

/** @deprecated navigation shim — prefer router helpers in src/router.ts */
export type LegacyRouteState =
  | { view: 'home' }
  | { view: 'catalog'; category?: string; search?: string; allProducts?: boolean }
  | { view: 'wishlist' }
  | { view: 'page'; slug: string };
