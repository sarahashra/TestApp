import { useEffect, useMemo, useRef, useState } from 'react';
import { Heart, Minus, Plus, Star } from 'lucide-react';
import { Lang, Product } from '../types';
import { getColorHex, sanitizeRichHtml, stripHtml, UI_COPY } from '../i18n';
import { api, ApiError } from '../api/client';
import { normalizeProduct, normalizeProducts } from '../api/normalize';
import { ResponsiveImage } from './ResponsiveImage';
import { preloadImages, sharpUrl, thumbnailUrl } from '../utils/responsiveImage';
import { ProductCard } from './ProductCard';

interface ProductViewProps {
  idOrSlug: string;
  color?: string;
  lang: Lang;
  currencySymbol: string;
  lowStockThreshold?: number;
  stockInfoThreshold?: number;
  wishlistIds: string[];
  onToggleWishlist: (productId: string) => void;
  onAddToCart: (product: Product, color: string, size: string, quantity: number) => void;
  onOpenQuickView: (product: Product) => void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product, color: string, size: string) => void;
}

interface FeedbackRow {
  id: string;
  customerName: string;
  title?: string;
  message: string;
  rating: number;
  image?: string;
  verifiedPurchase?: boolean;
  createdAt?: string;
}

const s = {
  field: {
    width: '100%', padding: '10px 12px', border: '1px solid var(--color-border)',
    background: 'var(--color-surface)', color: 'var(--color-text)', fontSize: '0.88rem',
    fontFamily: 'inherit',
  } as React.CSSProperties,
};

function viewerId(): string {
  try {
    let v = localStorage.getItem('nisa_live_viewer_id')?.trim();
    if (!v) {
      v = `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem('nisa_live_viewer_id', v);
    }
    return v.slice(0, 80);
  } catch {
    return 'guest-viewer';
  }
}

export function ProductView(props: ProductViewProps) {
  const { idOrSlug, color: initialColor, lang, currencySymbol } = props;
  const t = UI_COPY[lang];
  const [product, setProduct] = useState<Product | null>(null);
  const [related, setRelated] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [activeImg, setActiveImg] = useState('');
  const [viewers, setViewers] = useState<{ show: boolean; count: number }>({ show: false, count: 0 });
  const [restockPhone, setRestockPhone] = useState('');
  const [restockEmail, setRestockEmail] = useState('');
  const [restockBusy, setRestockBusy] = useState(false);
  const [restockMsg, setRestockMsg] = useState('');
  const [restockErr, setRestockErr] = useState('');
  const [reviews, setReviews] = useState<FeedbackRow[]>([]);
  const [summary, setSummary] = useState<{ averageRating: number | null; totalReviews: number; distribution: Record<string, number> } | null>(null);
  const [eligibility, setEligibility] = useState<{ canWrite: boolean; reason: string } | null>(null);
  const [reviewName, setReviewName] = useState('');
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewMessage, setReviewMessage] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewImage] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewNote, setReviewNote] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const galleryTrackRef = useRef<HTMLDivElement | null>(null);
  const isProgrammaticScroll = useRef(false);
  const targetScrollLeftRef = useRef<number | null>(null);
  const scrollTimerRef = useRef<number | null>(null);

  const resolveColorImage = (p: Product, colorName: string): string => {
    const key = colorName.trim().toLowerCase();
    const colorEntry = p.colors.find((c) => c.color.trim().toLowerCase() === key);
    const mediaUrl =
      p.colorMedia?.[colorEntry?.color || colorName]?.default?.url ||
      Object.entries(p.colorMedia || {}).find(([k]) => k.trim().toLowerCase() === key)?.[1]?.default?.url;
    const imgIdx = (p.imageColors || []).findIndex((ic) => ic.trim().toLowerCase() === key);
    const taggedImg = imgIdx >= 0 ? p.images?.[imgIdx] : undefined;
    const rawUrl = colorEntry?.imageUrl || mediaUrl || taggedImg || '';
    if (!rawUrl) return '';
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    if (isMobile && p.images?.length && p.imagesMobile?.length) {
      const idx = p.images.indexOf(rawUrl);
      if (idx >= 0 && p.imagesMobile[idx]) return p.imagesMobile[idx];
    }
    return rawUrl;
  };

  useEffect(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    let active = true;
    setLoading(true);
    setError('');
    api
      .get<{ product: unknown }>(`/api/products/${encodeURIComponent(idOrSlug)}`, { signal: controller.signal, skipCache: true })
      .then(async (res) => {
        const raw = (res.data as { product?: unknown } | undefined)?.product;
        if (!raw) throw new ApiError(404, undefined, 'Product not found');
        const p = normalizeProduct(raw);
        if (!active) return;
        setProduct(p);
        const matchedInitial = initialColor
          ? p.colors.find((c) => c.color.trim().toLowerCase() === initialColor.trim().toLowerCase())
          : undefined;
        const defColor =
          matchedInitial?.color ||
          (p.defaultImage && p.colors.find((c) => c.imageUrl && c.imageUrl === p.defaultImage)?.color) ||
          p.colors.find((c) => c.available && !c.outOfStock)?.color ||
          p.colors[0]?.color ||
          'Default';
        const defImg =
          resolveColorImage(p, defColor) ||
          p.defaultImage ||
          p.images?.[0] ||
          '';
        setSelectedColor(defColor);
        setSelectedSize(p.sizes[0] || 'One Size');
        setQuantity(1);
        setActiveImg(defImg);
        setLoading(false);
        // Warm every variant up front (no scroll/hover gating).
        preloadImages([
          sharpUrl(p.defaultImage), sharpUrl(p.hoverImage),
          ...(p.images || []).map((u) => sharpUrl(u)),
          ...p.colors.map((c) => sharpUrl(c.imageUrl)),
        ]);
        // Related (best-effort)
        try {
          const rel = await api.get<unknown>(`/api/products/${encodeURIComponent(p.id)}/related`, { signal: controller.signal });
          if (active) setRelated(normalizeProducts(rel.data).slice(0, 8));
        } catch { /* related is decorative */ }
        // Reviews (best-effort)
        try {
          const [sum, list, elig] = await Promise.all([
            api.get(`/api/products/${encodeURIComponent(p.id)}/feedback/summary`, { signal: controller.signal }).catch(() => null),
            api.get(`/api/products/${encodeURIComponent(p.id)}/feedback?limit=5`, { signal: controller.signal }).catch(() => null),
            api.get(`/api/products/${encodeURIComponent(p.id)}/feedback/eligibility`, { signal: controller.signal }).catch(() => null),
          ]);
          if (!active) return;
          if (sum?.data) setSummary(sum.data as typeof summary);
          const rows = ((list?.data as { feedbacks?: FeedbackRow[] } | undefined)?.feedbacks ||
            (list?.data as FeedbackRow[] | undefined) || []) as FeedbackRow[];
          setReviews(Array.isArray(rows) ? rows : []);
          if (elig?.data) setEligibility(elig.data as { canWrite: boolean; reason: string });
        } catch { /* reviews optional */ }
      })
      .catch((e) => {
        if (!active || controller.signal.aborted) return;
        setError(e instanceof Error ? e.message : 'Product not found');
        setLoading(false);
      });
    return () => { active = false; controller.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idOrSlug, initialColor]);

  // Live viewers heartbeat (~45s cadence like the optimized bundle).
  useEffect(() => {
    if (!product) return;
    const id = viewerId();
    let stopped = false;
    const beat = async (leave = false) => {
      try {
        const action = leave ? 'leave' : 'heartbeat';
        const res = await api.post<{ show: boolean; count: number }>(
          `/api/products/${encodeURIComponent(product.id)}/viewers/${action}`,
          { visitorId: id }
        );
        if (!stopped && !leave && res.data) {
          setViewers({ show: Boolean(res.data.show), count: Number(res.data.count || 0) });
        }
      } catch { /* viewers optional */ }
    };
    void beat();
    const timer = window.setInterval(() => void beat(), 45_000);
    return () => { stopped = true; window.clearInterval(timer); void beat(true); };
  }, [product]);

  const gallery = useMemo(() => {
    if (!product) return [];
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const baseImages = product.images || [];
    const fromImages = baseImages.map((url, i) => {
      const mobile = product.imagesMobile?.[i];
      return isMobile && mobile ? mobile : url;
    });
    const baseSet = new Set(baseImages);
    const extraColorImages = product.colors
      .map((c) => c.imageUrl)
      .filter((url) => url && !baseSet.has(url));
    const all = [
      ...fromImages,
      ...(baseSet.has(product.defaultImage) ? [] : [product.defaultImage]),
      ...(baseSet.has(product.hoverImage) ? [] : [product.hoverImage]),
      ...extraColorImages,
    ].filter(Boolean);
    return Array.from(new Set(all));
  }, [product]);

  const activeColorObj = product?.colors.find((c) => c.color === selectedColor);
  const colorGallery = activeColorObj?.imageUrl;

  const displayGallery = useMemo(() => {
    if (!product) return [];
    if (gallery.length > 0) return gallery;
    const fallback = activeImg || colorGallery || product.defaultImage;
    return fallback ? [fallback] : [];
  }, [product, gallery, activeImg, colorGallery]);

  useEffect(() => {
    const el = galleryTrackRef.current;
    if (!el || !product || displayGallery.length <= 1) return;
    const targetUrl = activeImg || colorGallery || product.defaultImage;
    const idx = displayGallery.indexOf(targetUrl);
    if (idx < 0) return;
    const targetLeft = idx * el.clientWidth;
    if (Math.abs(el.scrollLeft - targetLeft) < 4) return;
    isProgrammaticScroll.current = true;
    targetScrollLeftRef.current = targetLeft;
    el.scrollTo({ left: targetLeft, behavior: 'smooth' });
    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => {
      isProgrammaticScroll.current = false;
      targetScrollLeftRef.current = null;
    }, 1000);
  }, [product, activeImg, colorGallery, displayGallery]);

  if (loading) {
    return (
      <section
        className="section"
        style={{ minHeight: '75vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        <p role="status" style={{ color: 'var(--color-text-muted)', letterSpacing: '0.08em' }}>…</p>
      </section>
    );
  }
  if (!product) {
    return (
      <section className="section" style={{ textAlign: 'center', padding: '56px 12px' }}>
        <h1 className="section-title">{lang === 'ar' ? 'المنتج غير موجود' : 'Product not found'}</h1>
        <p>{error || (lang === 'ar' ? 'لم يتم العثور على هذا المنتج.' : 'This product could not be found.')}</p>
      </section>
    );
  }

  const hasSale = product.discountPrice != null && product.discountPrice < product.price;
  const matchedVariant = product.variants.find((v) => v.color === selectedColor && v.size === selectedSize);
  const variantStock = matchedVariant ? matchedVariant.stock : product.stock;
  const canAdd = variantStock > 0;
  const canPreOrder = !canAdd && Boolean(product.preOrderEnabled);
  const lowStockAt = props.lowStockThreshold ?? 5;
  const stockInfoAt = props.stockInfoThreshold ?? 10;

  const submitRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockPhone.trim()) {
      setRestockErr(lang === 'ar' ? 'يرجى إدخال رقم الواتساب.' : 'Please enter your WhatsApp number.');
      return;
    }
    setRestockBusy(true);
    setRestockErr(''); setRestockMsg('');
    try {
      const res = await api.post(`/api/store/restock-notifications`, {
        productId: product.id, color: selectedColor, size: selectedSize,
        phone: restockPhone.trim(), email: restockEmail.trim(), locale: lang,
      });
      const pos = (res.data as { queuePosition?: number } | undefined)?.queuePosition ?? 1;
      setRestockMsg(lang === 'ar' ? `تم تسجيل طلبك! ترتيبك #${pos}.` : `You are on the restock queue (#${pos}).`);
      setRestockPhone(''); setRestockEmail('');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const pos = (err.body?.data as { queuePosition?: number } | undefined)?.queuePosition;
        setRestockMsg(lang === 'ar' ? `أنت مسجل بالفعل (#${pos ?? ''}).` : `Already on the queue${pos ? ` (#${pos})` : ''}.`);
      } else {
        setRestockErr(err instanceof Error ? err.message : (lang === 'ar' ? 'تعذر إرسال الطلب.' : 'Could not join the queue.'));
      }
    } finally {
      setRestockBusy(false);
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewBusy(true); setReviewNote('');
    try {
      let image = reviewImage;
      const fileInput = document.getElementById('review-photo') as HTMLInputElement | null;
      const file = fileInput?.files?.[0];
      if (file) {
        const fd = new FormData();
        fd.append('image', file);
        const up = await apiRequestForm(`/api/products/${encodeURIComponent(product.id)}/feedback/upload-image`, fd);
        image = (up.data as { image?: string } | undefined)?.image || image;
      }
      await api.post(`/api/products/${encodeURIComponent(product.id)}/feedback`, {
        customerName: reviewName.trim(), title: reviewTitle.trim(),
        message: reviewMessage.trim(), rating: reviewRating,
        ...(image ? { image } : {}),
      });
      setReviewNote(lang === 'ar' ? 'شكراً! سيظهر تقييمك بعد المراجعة.' : 'Thanks! Your review will appear after moderation.');
      setReviewMessage(''); setReviewTitle('');
    } catch (err) {
      setReviewNote(err instanceof Error ? err.message : (lang === 'ar' ? 'تعذر إرسال التقييم.' : 'Could not submit review.'));
    } finally {
      setReviewBusy(false);
    }
  };

  const handleGalleryScroll = () => {
    const el = galleryTrackRef.current;
    if (!el || el.clientWidth <= 0) return;
    if (isProgrammaticScroll.current) {
      if (targetScrollLeftRef.current !== null && Math.abs(el.scrollLeft - targetScrollLeftRef.current) < 4) {
        isProgrammaticScroll.current = false;
        targetScrollLeftRef.current = null;
      }
      return;
    }
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    const nextImg = displayGallery[idx];
    if (nextImg && nextImg !== activeImg) {
      setActiveImg(nextImg);
    }
  };

  return (
    <section className="section product-detail-page">
      <nav className="product-breadcrumb"><a href={`/${lang}`}>{lang === 'ar' ? 'الرئيسية' : 'Home'}</a> › <a href={`/${lang}/catalog`}>{lang === 'ar' ? 'المتجر' : 'Shop'}</a> › {product.name[lang] || product.name.en}</nav>
      <div className="product-page-grid">
        <div>
          <div
            ref={galleryTrackRef}
            dir="ltr"
            className="product-gallery-track"
            onScroll={handleGalleryScroll}
          >
            {displayGallery.map((img, i) => (
              <div key={img} className="product-gallery-slide">
                <ResponsiveImage
                  src={sharpUrl(img)}
                  fallbackSizes="(max-width: 768px) 92vw, 620px"
                  alt={product.name[lang] || product.name.en}
                  loading="eager"
                  fetchPriority={i === 0 ? 'high' : 'auto'}
                  decoding="async"
                  style={{ width: '100%', aspectRatio: '3 / 4', objectFit: 'cover', display: 'block' }}
                />
              </div>
            ))}
          </div>
          {(product.videos || []).length > 0 && (
            <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
              {(product.videos || []).map((v) => (
                <video key={v} src={v} controls preload="metadata" style={{ width: '100%' }} />
              ))}
            </div>
          )}
          {gallery.length > 1 && (
            <div dir="ltr" className="product-gallery-thumbs">
              {gallery.map((img) => (
                <button
                  key={img}
                  type="button"
                  onClick={() => setActiveImg(img)}
                  className={`product-gallery-thumb ${activeImg === img ? 'active' : ''}`}
                >
                  <img src={thumbnailUrl(img)} alt="" loading="eager" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                </button>
              ))}
            </div>
          )}
          {product.sizeChartImage && (
            <img src={product.sizeChartImage} alt={lang === 'ar' ? 'دليل المقاسات' : 'Size guide'} loading="eager" decoding="async" style={{ width: '100%', marginTop: 8 }} />
          )}
        </div>

        <div className="product-detail-info" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="product-detail-heading">
            <div className="product-category" style={{ marginBottom: 6 }}>
              {product.categoryName[lang] || product.categoryName.en}
            </div>
            <h1 className="section-title" style={{ margin: '0 0 10px' }}>
              {product.name[lang] || product.name.en}
            </h1>
            <div className="product-price-row" style={{ fontSize: '1.2rem' }}>
              {hasSale ? (
                <>
                  <span className="price-sale">{currencySymbol === 'LE' ? 'EGP' : currencySymbol} {product.discountPrice?.toLocaleString()}</span>
                  <span className="price-original">{currencySymbol === 'LE' ? 'EGP' : currencySymbol} {product.price.toLocaleString()}</span>
                  {product.discountPercent ? <span className="product-detail-save">SAVE {product.discountPercent}%</span> : null}
                </>
              ) : (
                <span className="price-current">{currencySymbol === 'LE' ? 'EGP' : currencySymbol} {product.price.toLocaleString()}</span>
              )}
            </div>
            {summary && summary.totalReviews > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.86rem' }}>
                <span aria-label={`${summary.averageRating} stars`} style={{ display: 'inline-flex' }}>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star key={i} size={15} fill={summary.averageRating != null && i < Math.round(summary.averageRating) ? 'currentColor' : 'none'} />
                  ))}
                </span>
                <span>{summary.averageRating} ({summary.totalReviews})</span>
              </div>
            )}
          </div>

          {viewers.show && (
            <p role="status" style={{ fontSize: '0.84rem', color: 'var(--color-sale)', margin: 0 }}>
              {lang === 'ar' ? `👀 ${viewers.count} يشاهدون هذا المنتج الآن` : `👀 ${viewers.count} people are viewing this now`}
            </p>
          )}
          {product.deliveredBuyerCount ? (
            <p className="product-detail-delivered" style={{ fontSize: '0.84rem', color: 'var(--color-neutral-muted)', margin: 0 }}>
              {lang === 'ar' ? `تم تسليم ${product.deliveredBuyerCount} قطعة` : `${product.deliveredBuyerCount} delivered`}
            </p>
          ) : null}
          {canAdd && variantStock <= lowStockAt ? (
            <p className="product-detail-stock" style={{ fontSize: '0.84rem', color: 'var(--color-sale)', margin: 0 }}>
              {lang === 'ar' ? `بقي ${variantStock} فقط — اطلبي الآن` : `Only ${variantStock} left — order soon`}
            </p>
          ) : canAdd && variantStock <= stockInfoAt ? (
            <p style={{ fontSize: '0.84rem', color: 'var(--color-neutral-muted)', margin: 0 }}>
              {lang === 'ar' ? `متوفر: ${variantStock}` : `${variantStock} available`}
            </p>
          ) : null}

          {stripHtml(product.description[lang] || product.description.en) && (
            <div className="rich-content product-detail-description" style={{ fontSize: '0.92rem' }}
              dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(product.description[lang] || product.description.en) }} />
          )}

          {product.colors.length > 0 && (
            <div className="product-detail-colors">
              <div style={{ fontSize: '0.8rem', fontWeight: 400, marginBottom: 8 }}>{t.color}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {product.colors.map((c) => (
                  <button className="product-detail-color" key={c.color} type="button" title={c.color} aria-label={c.color}
                    onClick={() => {
                      setSelectedColor(c.color);
                      const nextImg = resolveColorImage(product, c.color);
                      if (nextImg) setActiveImg(nextImg);
                    }}
                    aria-pressed={selectedColor === c.color}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '6px 12px', cursor: 'pointer',
                      border: selectedColor === c.color ? '1.5px solid var(--color-primary)' : '1px solid var(--color-border)',
                      background: 'var(--color-surface)', color: 'var(--color-text)', fontSize: '0.82rem', opacity: c.outOfStock ? 0.5 : 1 }}>
                    <span style={{ width: 12, height: 12, borderRadius: '50%', backgroundColor: getColorHex(c.color), border: '1px solid rgba(0,0,0,0.2)' }} />
                  </button>
                ))}
              </div>
            </div>
          )}

          {product.sizes.length > 0 && (
            <div className="product-detail-sizes">
              <div style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: 8 }}>{t.size}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {product.sizes.map((size) => {
                  const v = product.variants.find((x) => x.color === selectedColor && x.size === size);
                  const oos = v ? (v.outOfStock || v.stock <= 0) : false;
                  return (
                    <button key={size} type="button" onClick={() => setSelectedSize(size)} aria-pressed={selectedSize === size}
                      style={{ padding: '8px 16px', cursor: 'pointer', fontSize: '0.84rem',
                        border: selectedSize === size ? '1.5px solid var(--color-primary)' : '1px solid var(--color-border)',
                        background: selectedSize === size ? 'var(--color-primary)' : 'var(--color-surface)',
                        color: selectedSize === size ? '#fffaf0' : 'var(--color-text)',
                        opacity: oos ? 0.45 : 1, textDecoration: oos ? 'line-through' : 'none' }}>
                      {size}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="product-detail-actions" style={{ display: 'flex', gap: 10, alignItems: 'stretch', flexWrap: 'wrap' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', border: '1px solid var(--color-border)' }}>
              <button type="button" aria-label="Decrease quantity" onClick={() => setQuantity((q) => Math.max(1, q - 1))} style={{ padding: '10px 12px', background: 'none', border: 'none', cursor: 'pointer' }}><Minus size={14} /></button>
              <span style={{ padding: '0 10px' }}>{quantity}</span>
              <button type="button" aria-label="Increase quantity" onClick={() => setQuantity((q) => Math.min(canPreOrder ? 20 : Math.max(variantStock, 1), q + 1))} style={{ padding: '10px 12px', background: 'none', border: 'none', cursor: 'pointer' }}><Plus size={14} /></button>
            </div>
            <button type="button" className="btn btn-primary" style={{ flex: 1, minWidth: 180 }} disabled={!canAdd && !canPreOrder}
              onClick={() => props.onAddToCart(product, selectedColor, selectedSize, quantity)}>
              {canAdd ? t.addToBag : canPreOrder ? t.preOrder : t.outOfStock}
            </button>
            <button type="button" className="btn" style={{ paddingInline: 16 }} aria-label={t.wishlist}
              onClick={() => props.onToggleWishlist(product.id)}>
              <Heart size={18} fill={props.wishlistIds.includes(product.id) ? '#c4384a' : 'none'} color={props.wishlistIds.includes(product.id) ? '#c4384a' : 'currentColor'} />
            </button>
          </div>

          {canPreOrder && (
            <div style={{ border: '1px solid var(--color-border)', padding: '10px 12px', fontSize: '0.84rem', background: 'var(--color-surface)', color: 'var(--color-text)' }}>
              <strong>{t.preOrderBadge}:</strong>{' '}
              {product.preOrderNote?.[lang] || product.preOrderNote?.en || t.preOrderDefaultNote}
            </div>
          )}

          {!canAdd && !canPreOrder && (
            <form onSubmit={submitRestock} style={{ border: '1px solid var(--color-border)', padding: 12, display: 'grid', gap: 8, background: 'var(--color-surface)' }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>{lang === 'ar' ? 'أبلغني عند التوفر' : 'Notify me when back in stock'}</div>
              <input type="tel" required value={restockPhone} onChange={(e) => setRestockPhone(e.target.value)} placeholder={lang === 'ar' ? 'رقم الواتساب (مثال: 010...)' : 'WhatsApp number (e.g. 010...)'} style={s.field} />
              <input type="email" value={restockEmail} onChange={(e) => setRestockEmail(e.target.value)} placeholder={lang === 'ar' ? 'البريد الإلكتروني (اختياري)' : 'Email (optional)'} style={s.field} />
              <button type="submit" className="btn btn-primary" disabled={restockBusy}>{restockBusy ? '…' : (lang === 'ar' ? 'أبلغني عند التوفر' : 'Notify Me')}</button>
              {restockMsg && <div style={{ fontSize: '0.82rem', color: '#15803d' }}>{restockMsg}</div>}
              {restockErr && <div style={{ fontSize: '0.82rem', color: '#b91c1c' }}>{restockErr}</div>}
            </form>
          )}

          {(stripHtml(product.details[lang] || product.details.en) || stripHtml(product.washingTips[lang] || product.washingTips.en)) && (
            <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: 14, display: 'grid', gap: 14 }}>
              {stripHtml(product.details[lang] || product.details.en) && (
                <div>
                  <h3 style={{ margin: '0 0 8px', fontSize: '0.95rem' }}>{t.details}</h3>
                  <div className="rich-content" style={{ fontSize: '0.88rem', color: 'var(--color-neutral-muted)' }}
                    dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(product.details[lang] || product.details.en) }} />
                </div>
              )}
              {stripHtml(product.washingTips[lang] || product.washingTips.en) && (
                <div>
                  <h3 style={{ margin: '0 0 8px', fontSize: '0.95rem' }}>{t.washingTips}</h3>
                  <div className="rich-content" style={{ fontSize: '0.88rem', color: 'var(--color-neutral-muted)' }}
                    dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(product.washingTips[lang] || product.washingTips.en) }} />
                </div>
              )}
            </div>
          )}

          <ProductReviews
            lang={lang} productId={product.id} reviews={reviews} summary={summary}
            eligibility={eligibility} reviewName={reviewName} setReviewName={setReviewName}
            reviewTitle={reviewTitle} setReviewTitle={setReviewTitle}
            reviewMessage={reviewMessage} setReviewMessage={setReviewMessage}
            reviewRating={reviewRating} setReviewRating={setReviewRating}
            reviewBusy={reviewBusy} reviewNote={reviewNote} onSubmit={submitReview}
          />
        </div>
      </div>

      {related.length > 0 && (
        <div style={{ marginTop: 48 }}>
          <h2 className="section-title">{lang === 'ar' ? 'قد يعجبك أيضاً' : 'You may also like'}</h2>
          <div className="product-grid" style={{ marginTop: 18 }}>
            {related.map((p) => (
              <ProductCard key={p.id} product={p} lang={lang} currencySymbol={currencySymbol}
                isWishlisted={props.wishlistIds.includes(p.id)}
                onSelect={props.onSelectProduct} onToggleWishlist={props.onToggleWishlist} onQuickAdd={props.onQuickAdd} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

async function apiRequestForm(path: string, body: FormData) {
  const res = await fetch(path, { method: 'POST', credentials: 'same-origin', body });
  const json = await res.json().catch(() => ({ success: false }));
  if (!res.ok) throw new ApiError(res.status, json);
  return json as { success: boolean; data?: { image?: string } };
}

function ProductReviews(props: {
  lang: Lang; productId: string;
  reviews: FeedbackRow[];
  summary: { averageRating: number | null; totalReviews: number; distribution: Record<string, number> } | null;
  eligibility: { canWrite: boolean; reason: string } | null;
  reviewName: string; setReviewName: (v: string) => void;
  reviewTitle: string; setReviewTitle: (v: string) => void;
  reviewMessage: string; setReviewMessage: (v: string) => void;
  reviewRating: number; setReviewRating: (v: number) => void;
  reviewBusy: boolean; reviewNote: string; onSubmit: (e: React.FormEvent) => void;
}) {
  const { lang } = props;
  return (
    <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: 18 }}>
      <h3 style={{ margin: '0 0 10px', fontSize: '1rem' }}>{lang === 'ar' ? 'التقييمات' : 'Reviews'}</h3>
      {props.summary && props.summary.totalReviews > 0 && (
        <div style={{ display: 'grid', gap: 4, marginBottom: 14, maxWidth: 320 }}>
          {[5, 4, 3, 2, 1].map((star) => (
            <div key={star} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem' }}>
              <span>{star}★</span>
              <div style={{ flex: 1, height: 6, background: 'var(--color-border)' }}>
                <div style={{ height: '100%', width: `${props.summary!.totalReviews ? ((props.summary!.distribution[String(star)] || 0) / props.summary!.totalReviews) * 100 : 0}%`, background: 'var(--color-gold)' }} />
              </div>
              <span>{props.summary!.distribution[String(star)] || 0}</span>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: 'grid', gap: 12 }}>
        {props.reviews.map((r) => (
          <article key={r.id} style={{ border: '1px solid var(--color-border)', padding: 12, background: 'var(--color-surface)' }}>
            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              {Array.from({ length: r.rating }).map((_, i) => (<Star key={i} size={14} fill="currentColor" />))}
              {r.verifiedPurchase && <span style={{ fontSize: '0.75rem', color: 'var(--color-success)' }}>✓ {lang === 'ar' ? 'شراء موثّق' : 'Verified purchase'}</span>}
            </div>
            {r.title && <strong style={{ display: 'block', marginTop: 6 }}>{r.title}</strong>}
            <p style={{ margin: '6px 0', fontSize: '0.88rem' }}>{r.message}</p>
            <div style={{ fontSize: '0.78rem', color: 'var(--color-neutral-muted)' }}>{r.customerName}</div>
            {r.image && <img src={r.image} alt="" loading="eager" decoding="async" style={{ marginTop: 8, maxWidth: 220 }} />}
          </article>
        ))}
        {props.reviews.length === 0 && <p style={{ fontSize: '0.86rem', color: 'var(--color-neutral-muted)' }}>{lang === 'ar' ? 'لا توجد تقييمات بعد.' : 'No reviews yet.'}</p>}
      </div>

      {props.eligibility?.reason === 'already_reviewed' ? (
        <p style={{ fontSize: '0.84rem', marginTop: 12 }}>{lang === 'ar' ? 'لقد قيّمتِ هذا المنتج بالفعل.' : 'You already reviewed this product.'}</p>
      ) : (
        <form onSubmit={props.onSubmit} style={{ display: 'grid', gap: 10, marginTop: 18, padding: 16, border: '1px solid var(--color-border)', background: 'var(--color-surface)' }}>
          <strong style={{ fontSize: '0.92rem' }}>{lang === 'ar' ? 'أضيفي تقييمك' : 'Write a review'}</strong>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <span style={{ fontSize: '0.84rem', marginInlineEnd: 6 }}>{lang === 'ar' ? 'تقييمك:' : 'Your rating:'}</span>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                aria-label={`${n} stars`}
                onClick={() => props.setReviewRating(n)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: 2,
                  color: n <= props.reviewRating ? '#c99c39' : '#c5cdd4',
                }}
              >
                <Star size={22} fill={n <= props.reviewRating ? 'currentColor' : 'none'} />
              </button>
            ))}
          </div>
          <input required value={props.reviewName} onChange={(e) => props.setReviewName(e.target.value)} placeholder={lang === 'ar' ? 'الاسم' : 'Your name'} style={s.field} />
          <input value={props.reviewTitle} onChange={(e) => props.setReviewTitle(e.target.value)} placeholder={lang === 'ar' ? 'عنوان التقييم (اختياري)' : 'Review title (optional)'} style={s.field} />
          <textarea required rows={3} value={props.reviewMessage} onChange={(e) => props.setReviewMessage(e.target.value)} placeholder={lang === 'ar' ? 'شاركينا تجربتك…' : 'Share your experience…'} style={s.field} />
          <label style={{ fontSize: '0.82rem' }}>
            {lang === 'ar' ? 'صورة (اختياري):' : 'Photo (optional):'}{' '}
            <input id="review-photo" type="file" accept="image/*" />
          </label>
          <button type="submit" className="btn btn-primary" disabled={props.reviewBusy}>{props.reviewBusy ? '…' : (lang === 'ar' ? 'إرسال التقييم' : 'Submit review')}</button>
          {props.reviewNote && <div style={{ fontSize: '0.82rem', color: 'var(--color-primary)' }}>{props.reviewNote}</div>}
        </form>
      )}
    </div>
  );
}
