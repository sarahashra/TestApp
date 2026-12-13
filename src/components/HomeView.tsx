import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Star } from 'lucide-react';
import { Lang, Product, LegacyRouteState, StoreData } from '../types';
import { UI_COPY } from '../i18n';
import { HeroOverlay } from './HeroOverlay';
import { ProductCard } from './ProductCard';
import { ResponsiveImage } from './ResponsiveImage';

interface HomeViewProps {
  isActive?: boolean;
  storeData: StoreData;
  lang: Lang;
  wishlistIds: string[];
  onNavigate: (route: LegacyRouteState) => void;
  onSelectProduct: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
  onQuickAdd: (product: Product, color: string, size: string) => void;
}

export function HomeView({
  isActive = true,
  storeData,
  lang,
  wishlistIds,
  onNavigate,
  onSelectProduct,
  onToggleWishlist,
  onQuickAdd,
}: HomeViewProps) {
  const t = UI_COPY[lang];
  const slides = storeData.heroSlides;
  const [slideIdx, setSlideIdx] = useState(0);
  const arrivalsRef = useRef<HTMLDivElement | null>(null);
  const promoSliderRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isActive || slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % slides.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [isActive, slides.length]);

  const { newArrivals, bestSellers, promoProducts } = useMemo(() => {
    const productMap = new Map(storeData.products.map((p) => [p.id, p]));
    const pick = (ids: string[]) =>
      ids.map((id) => productMap.get(id)).filter((p): p is Product => Boolean(p));
    return {
      newArrivals: pick(storeData.newArrivalIds),
      bestSellers: pick(storeData.bestSellerIds),
      promoProducts: pick(storeData.promoProductIds),
    };
  }, [storeData.products, storeData.newArrivalIds, storeData.bestSellerIds, storeData.promoProductIds]);

  const activeSlide = slides[slideIdx] || slides[0];
  const heroTitleText = activeSlide?.title[lang] || activeSlide?.title.en || 'Not for every eye.';
  const words = heroTitleText.split(' ');
  const splitIdx = Math.max(1, words.length - 2);
  const titleLead = words.slice(0, splitIdx).join(' ');
  const titleTail = words.slice(splitIdx).join(' ');

  const scrollTrack = (ref: React.RefObject<HTMLDivElement | null>, dir: -1 | 1) => {
    if (!ref.current) return;
    const step = ref.current.clientWidth * 0.78;
    ref.current.scrollBy({ left: dir * step * (lang === 'ar' ? -1 : 1), behavior: 'smooth' });
  };

  return (
    <div className="home-view">
      {/* 1. Hero Carousel */}
      {activeSlide && (
        <section className="hero" aria-label="Hero showcase">
          {slides.map((s, idx) => (
            <ResponsiveImage
              key={s.image}
              src={s.image}
              fallbackSizes="100vw"
              alt={s.subtitle[lang] || s.subtitle.en}
              decoding="async"
              fetchPriority={idx === slideIdx ? 'high' : 'low'}
              className={`hero-slide-img ${idx === slideIdx ? 'active' : ''}`}
            />
          ))}
          <HeroOverlay />

          {slides.length > 1 && (
            <>
              <button
                type="button"
                className="hero-nav hero-prev"
                onClick={() => setSlideIdx((prev) => (prev - 1 + slides.length) % slides.length)}
                aria-label="Previous slide"
              >
                <ChevronLeft size={20} />
              </button>
              <button
                type="button"
                className="hero-nav hero-next"
                onClick={() => setSlideIdx((prev) => (prev + 1) % slides.length)}
                aria-label="Next slide"
              >
                <ChevronRight size={20} />
              </button>
            </>
          )}

          <div className="hero-content">
            <h1 className="hero-title">
              {titleLead} <span className="hero-title-last">{titleTail}</span>
            </h1>
            <p className="hero-subtitle">{activeSlide.subtitle[lang] || activeSlide.subtitle.en}</p>
            <button
              type="button"
              className="btn hero-btn"
              onClick={() =>
                onNavigate({ view: 'catalog', category: activeSlide.ctaCategory || undefined })
              }
            >
              {activeSlide.ctaLabel[lang] || activeSlide.ctaLabel.en}
            </button>
          </div>

          {slides.length > 1 && (
            <div className="hero-dots">
              {slides.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  className={`hero-dot ${idx === slideIdx ? 'active' : ''}`}
                  aria-label={`Slide ${idx + 1}`}
                  onClick={() => setSlideIdx(idx)}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* 2. New Arrivals Slider */}
      {newArrivals.length > 0 && (
        <section className="section home-arrivals">
          <div className="section-header">
            <h2 className="section-title">{t.newArrivals}</h2>
            <button
              type="button"
              className="section-link"
              onClick={() => onNavigate({ view: 'catalog' })}
            >
              {t.viewAll}
            </button>
          </div>
          <div className="slider-wrapper">
            <button
              type="button"
              className="slider-arrow slider-arrow-left"
              onClick={() => scrollTrack(arrivalsRef, -1)}
              aria-label="Scroll left"
            >
              <ChevronLeft size={18} />
            </button>
            <div ref={arrivalsRef} className="slider-track">
              {newArrivals.map((product) => (
                <div key={product.id} className="slider-item">
                  <ProductCard
                    product={product}
                    lang={lang}
                    currencySymbol={storeData.store.currencySymbol}
                    isWishlisted={wishlistIds.includes(product.id)}
                    onSelect={onSelectProduct}
                    onToggleWishlist={onToggleWishlist}
                    onQuickAdd={onQuickAdd}
                  />
                </div>
              ))}
            </div>
            <button
              type="button"
              className="slider-arrow slider-arrow-right"
              onClick={() => scrollTrack(arrivalsRef, 1)}
              aria-label="Scroll right"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </section>
      )}

      {/* 3. Collections Showcase */}
      {storeData.collections.length > 0 && (
        <section className="section home-collections">
          <div className="section-header">
            <h2 className="section-title">{lang === 'ar' ? 'تسوق حسب المجموعة' : 'Shop By Collection'}</h2>
            <button
              type="button"
              className="section-link"
              onClick={() => onNavigate({ view: 'catalog' })}
            >
              {t.viewAll}
            </button>
          </div>
          <div className="collections-grid">
            {storeData.collections.map((col) => (
              <div
                key={col.title.en}
                className="collection-card"
                role="button"
                tabIndex={0}
                onClick={() =>
                  onNavigate({ view: 'catalog', category: col.ctaCategory || undefined })
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    onNavigate({ view: 'catalog', category: col.ctaCategory || undefined });
                  }
                }}
              >
                <ResponsiveImage
                  src={col.image}
                  fallbackSizes="(max-width: 768px) 100vw, 50vw"
                  alt={col.title[lang] || col.title.en}
                  loading="eager"
                  decoding="async"
                  className="collection-img-main"
                />
                {col.hoverImage && (
                  <ResponsiveImage
                    src={col.hoverImage}
                    fallbackSizes="(max-width: 768px) 100vw, 50vw"
                    alt=""
                    loading="eager"
                    decoding="async"
                    className="collection-img-hover"
                  />
                )}
                <div className="collection-overlay" />
                <div className="collection-content">
                  <h3>{col.title[lang] || col.title.en}</h3>
                  <span className="collection-cta">{lang === 'ar' ? 'تسوق الآن' : 'Shop Now'}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. Editorial Promo Banner */}
      {storeData.promoBanner?.enabled && (
        <section className="promo-banner home-promo" aria-label={storeData.promoBanner.title.en}>
          <ResponsiveImage
            src={storeData.promoBanner.image}
            fallbackSizes="100vw"
            alt={storeData.promoBanner.title[lang] || storeData.promoBanner.title.en}
            loading="eager"
            decoding="async"
          />
          <div className="promo-banner-overlay" />
          <div className="promo-banner-content">
            <h2 className="promo-banner-title">
              {storeData.promoBanner.title[lang] || storeData.promoBanner.title.en}
            </h2>
            <p className="promo-banner-subtitle">
              {storeData.promoBanner.subtitle[lang] || storeData.promoBanner.subtitle.en}
            </p>
            <button
              type="button"
              className="btn hero-btn"
              onClick={() => onNavigate({ view: 'catalog' })}
            >
              {storeData.promoBanner.ctaLabel[lang] || storeData.promoBanner.ctaLabel.en}
            </button>
          </div>
        </section>
      )}

      {/* 5. Featured Promo Products */}
      {promoProducts.length > 0 && (
        <section className="section home-featured">
          <div className="section-header">
            <h2 className="section-title">{t.featuredPieces}</h2>
            <button
              type="button"
              className="section-link"
              onClick={() => onNavigate({ view: 'catalog' })}
            >
              {t.viewAll}
            </button>
          </div>
          <div className="slider-wrapper">
            <button
              type="button"
              className="slider-arrow slider-arrow-left"
              onClick={() => scrollTrack(promoSliderRef, -1)}
              aria-label="Scroll left"
            >
              <ChevronLeft size={18} />
            </button>
            <div ref={promoSliderRef} className="slider-track">
              {promoProducts.map((product) => (
                <div key={product.id} className="slider-item">
                  <ProductCard
                    product={product}
                    lang={lang}
                    currencySymbol={storeData.store.currencySymbol}
                    isWishlisted={wishlistIds.includes(product.id)}
                    onSelect={onSelectProduct}
                    onToggleWishlist={onToggleWishlist}
                    onQuickAdd={onQuickAdd}
                  />
                </div>
              ))}
            </div>
            <button
              type="button"
              className="slider-arrow slider-arrow-right"
              onClick={() => scrollTrack(promoSliderRef, 1)}
              aria-label="Scroll right"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </section>
      )}

      {/* 6. Best Sellers */}
      {bestSellers.length > 0 && (
        <section className="section home-best-sellers">
          <div className="best-sellers-header">
            <span className="kicker-pill">{lang === 'ar' ? 'الأكثر حباً لدى عملائنا' : 'LOVED BY OUR CUSTOMERS'}</span>
            <h2 className="section-title">{t.bestSellers}</h2>
            <p className="best-sellers-copy">{lang === 'ar' ? t.bestSellersSubtitle : 'Discover the pieces shoppers choose again and again.'}</p>
          </div>
          <div className="best-sellers-grid">
            {bestSellers.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                lang={lang}
                currencySymbol={storeData.store.currencySymbol}
                isWishlisted={wishlistIds.includes(product.id)}
                onSelect={onSelectProduct}
                onToggleWishlist={onToggleWishlist}
                onQuickAdd={onQuickAdd}
              />
            ))}
          </div>
        </section>
      )}

      {/* 7. Customer Feedback */}
      {storeData.feedbacks.length > 0 && (
        <section className="section home-feedback">
          <div className="best-sellers-header">
            <h2 className="section-title">{t.customerLove}</h2>
          </div>
          {storeData.feedbacks.map((fb, idx) => (
            <div key={idx} className="testimonial-card">
              {fb.image && (
                <ResponsiveImage
                  src={fb.image}
                  fallbackSizes="(max-width: 768px) 100vw, 240px"
                  alt={fb.product.name[lang] || fb.product.name.en}
                  loading="eager"
                  decoding="async"
                />
              )}
              <div>
                <div className="stars" aria-label={`${fb.rating} stars`}>
                  {Array.from({ length: fb.rating }).map((_, i) => (
                    <Star key={i} size={15} fill="currentColor" />
                  ))}
                </div>
                <p style={{ margin: '0 0 10px', fontSize: '1.05rem', fontStyle: 'italic' }}>
                  “{fb.message}”
                </p>
                <div style={{ fontSize: '0.84rem', color: 'var(--color-neutral-muted)' }}>
                  <strong>{fb.customerName}</strong> — {fb.product.name[lang] || fb.product.name.en}
                </div>
              </div>
            </div>
          ))}
        </section>
      )}
      <section className="home-app-intro"><div><h2>nisa</h2><p>Secure sign-in and account access for nisa customers.</p><p>nisa is our online store: you can browse the catalog, add products to your cart, check out with your chosen payment and delivery options, and manage your customer account.</p><p>If you use Sign in with Google, we use your Google account only to create or link your nisa customer account. Information Google shares with us (such as your name and email address) is used for sign-in, account management, and order-related communication, as explained in our <a href={`/${lang}/page/privacy`}>Privacy Policy</a>.</p></div></section>
    </div>
  );
}
