import { useMemo, useState } from 'react';
import { Minus, Plus, Trash2, ShoppingBag } from 'lucide-react';
import { CartItem, Lang, Product } from '../types';
import { UI_COPY } from '../i18n';
import { getResponsiveImageProps } from '../utils/responsiveImage';
import { navigateTo } from '../router';
import { api } from '../api/client';
import { ProductCard } from './ProductCard';

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '10px 12px', border: '1px solid var(--color-border)',
  background: 'var(--color-surface)', color: 'var(--color-text)', fontSize: '0.9rem', fontFamily: 'inherit',
};

/* ---------------- Cart page (/{lang}/cart) ---------------- */
export function CartPageView(props: {
  lang: Lang; currencySymbol: string;
  items: CartItem[]; products: Product[];
  onUpdateQty: (key: string, delta: number) => void;
  onRemoveItem: (key: string) => void;
  onClearCart: () => void;
}) {
  const { lang, currencySymbol } = props;
  const t = UI_COPY[lang];
  const map = useMemo(() => new Map(props.products.map((p) => [p.id, p])), [props.products]);
  const enriched = props.items
    .map((item) => ({ item, product: map.get(item.productId) }))
    .filter((x): x is { item: CartItem; product: Product } => Boolean(x.product));
  const subtotal = enriched.reduce((s2, { item, product }) => s2 + (product.discountPrice ?? product.price) * item.quantity, 0);

  if (enriched.length === 0) {
    return (
      <section className="section cart-empty-page">
        <nav><a href={`/${lang}`}>{lang === 'ar' ? 'الرئيسية' : 'Home'}</a> › {t.cartTitle}</nav>
        <h1>{t.cartTitle}</h1>
        <div className="cart-empty-content"><ShoppingBag size={56} strokeWidth={1} /><p>{lang === 'ar' ? 'سلة التسوق فارغة.' : 'Your cart is empty.'}</p>
        <button type="button" onClick={() => navigateTo({ view: 'catalog', lang, query: {} })}>{lang === 'ar' ? t.keepShopping : 'Continue shopping'}</button></div>
      </section>
    );
  }
  return (
    <section className="section">
      <h1 className="section-title" style={{ marginBottom: 24 }}>{t.cartTitle}</h1>
      <div style={{ display: 'grid', gap: 16, maxWidth: 860 }}>
        {enriched.map(({ item, product }) => {
          const unit = product.discountPrice ?? product.price;
          const img = product.colors.find((c) => c.color === item.color)?.imageUrl || product.defaultImage;
          return (
            <div key={item.key} style={{ display: 'grid', gridTemplateColumns: '84px 1fr auto', gap: 14, border: '1px solid var(--color-border)', padding: 12, background: 'var(--color-surface)' }}>
              <img {...getResponsiveImageProps(img, '84px')} alt="" loading="eager" decoding="async" style={{ width: 84, height: 112, objectFit: 'cover', background: '#efeaea' }} />
              <div>
                <strong>{product.name[lang] || product.name.en}</strong>
                <div style={{ fontSize: '0.82rem', color: 'var(--color-neutral-muted)' }}>{item.color} · {item.size}</div>
                <div style={{ fontSize: '0.86rem', marginTop: 4 }}>{unit.toLocaleString()} {currencySymbol}</div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
                  <button type="button" aria-label="Decrease" onClick={() => props.onUpdateQty(item.key, -1)} style={{ border: '1px solid var(--color-border)', background: 'none', padding: '4px 9px', cursor: 'pointer' }}><Minus size={13} /></button>
                  <span>{item.quantity}</span>
                  <button type="button" aria-label="Increase" onClick={() => props.onUpdateQty(item.key, 1)} style={{ border: '1px solid var(--color-border)', background: 'none', padding: '4px 9px', cursor: 'pointer' }}><Plus size={13} /></button>
                  <button type="button" aria-label="Remove" onClick={() => props.onRemoveItem(item.key)} style={{ background: 'none', border: 'none', color: 'var(--color-neutral-muted)', cursor: 'pointer' }}><Trash2 size={15} /></button>
                </div>
              </div>
              <strong>{(unit * item.quantity).toLocaleString()} {currencySymbol}</strong>
            </div>
          );
        })}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <strong>{t.subtotal}: {subtotal.toLocaleString()} {currencySymbol}</strong>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={() => navigateTo({ view: 'catalog', lang, query: {} })}>{t.keepShopping}</button>
            <button type="button" className="btn btn-primary" onClick={() => navigateTo({ view: 'checkout', lang })}>{t.checkout}</button>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------------- Order confirmation ---------------- */
export function OrderConfirmationView({ lang }: { lang: Lang }) {
  const [order] = useState<Record<string, unknown> | null>(() => {
    try {
      const raw = sessionStorage.getItem('nisa_last_order');
      return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    } catch { return null; }
  });
  const number = String(order?.orderNumber || order?.id || order?._id || '');
  return (
    <section className="section" style={{ textAlign: 'center', padding: '64px 12px' }}>
      <h1 className="section-title">{lang === 'ar' ? 'تم استلام طلبك ✓' : 'Order confirmed ✓'}</h1>
      {number && <p style={{ fontSize: '1rem' }}>{lang === 'ar' ? 'رقم الطلب' : 'Order'} #{number}</p>}
      <p style={{ color: 'var(--color-neutral-muted)' }}>
        {lang === 'ar' ? 'سنرسل لك تأكيداً قريباً. شكراً لتسوقك من نيسا.' : 'We will confirm shortly. Thank you for shopping with Nisa.'}
      </p>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary" onClick={() => navigateTo({ view: 'catalog', lang, query: {} })}>{UI_COPY[lang].keepShopping}</button>
        <button type="button" className="btn" onClick={() => navigateTo({ view: 'track-order', lang })}>{lang === 'ar' ? 'تتبع الطلب' : 'Track order'}</button>
      </div>
    </section>
  );
}

/* ---------------- Contact ---------------- */
export function ContactView({ lang }: { lang: Lang }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setNote('');
    try {
      await api.post('/api/store/contact', { name, email, phone: phone || undefined, comment });
      setNote(lang === 'ar' ? 'تم إرسال رسالتك ✓' : 'Message sent ✓');
      setName(''); setEmail(''); setPhone(''); setComment('');
    } catch (err) {
      setNote(err instanceof Error ? err.message : (lang === 'ar' ? 'تعذر الإرسال.' : 'Could not send.'));
    } finally { setBusy(false); }
  };
  return (
    <section className="section" style={{ maxWidth: 640 }}>
      <h1 className="section-title" style={{ marginBottom: 8 }}>{UI_COPY[lang].contactUs}</h1>
      <p style={{ color: 'var(--color-neutral-muted)' }}>
        {lang === 'ar' ? 'واتساب: ‎+20 101 180 0886‎ · انستغرام: ‎@nisa.modest.wear‎' : 'WhatsApp: +20 101 180 0886 · Instagram: @nisa.modest.wear'}
      </p>
      <form onSubmit={submit} style={{ display: 'grid', gap: 10, marginTop: 16 }}>
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder={lang === 'ar' ? 'الاسم' : 'Name'} style={inputStyle} />
        <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={lang === 'ar' ? 'البريد الإلكتروني' : 'Email'} style={inputStyle} />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={lang === 'ar' ? 'الهاتف (اختياري)' : 'Phone (optional)'} style={inputStyle} />
        <textarea required rows={5} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={lang === 'ar' ? 'رسالتك…' : 'Your message…'} style={inputStyle} />
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? '…' : (lang === 'ar' ? 'إرسال' : 'Send')}</button>
        {note && <div role="status" style={{ fontSize: '0.86rem' }}>{note}</div>}
      </form>
    </section>
  );
}

/* ---------------- Track order ---------------- */
export function TrackOrderView({ lang }: { lang: Lang }) {
  const [orderId, setOrderId] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(''); setResult(null);
    try {
      const res = await api.get(`/api/orders/track?orderId=${encodeURIComponent(orderId.trim())}&phone=${encodeURIComponent(phone.trim())}`, { skipCache: true });
      setResult((res.data as { order?: Record<string, unknown> } | undefined)?.order || (res.data as Record<string, unknown>));
    } catch (err) {
      setError(err instanceof Error ? err.message : (lang === 'ar' ? 'لم يتم العثور على الطلب.' : 'Order not found.'));
    } finally { setBusy(false); }
  };
  return (
    <section className="section" style={{ maxWidth: 560 }}>
      <h1 className="section-title" style={{ marginBottom: 16 }}>{lang === 'ar' ? 'تتبع الطلب' : 'Track order'}</h1>
      <form onSubmit={submit} style={{ display: 'grid', gap: 10 }}>
        <input required value={orderId} onChange={(e) => setOrderId(e.target.value)} placeholder={lang === 'ar' ? 'رقم الطلب' : 'Order number / ID'} style={inputStyle} />
        <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={lang === 'ar' ? 'رقم الهاتف' : 'Phone'} style={inputStyle} />
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? '…' : (lang === 'ar' ? 'تتبع' : 'Track')}</button>
      </form>
      {error && <p role="alert" style={{ color: 'var(--color-sale)' }}>{error}</p>}
      {result && (
        <div style={{ border: '1px solid var(--color-border)', padding: 16, marginTop: 16, background: 'var(--color-surface)' }}>
          <strong>#{String(result.orderNumber || result.id || '')}</strong>
          <div style={{ fontSize: '0.9rem', marginTop: 6 }}>
            {lang === 'ar' ? 'الحالة:' : 'Status:'} <b>{String(result.status || '')}</b>
          </div>
          {result.total != null && <div style={{ fontSize: '0.9rem' }}>{lang === 'ar' ? 'الإجمالي:' : 'Total:'} {String(result.total)}</div>}
        </div>
      )}
    </section>
  );
}

/* ---------------- Simple content pages ---------------- */
export function SimplePageView({ lang, title }: { lang: Lang; title: string }) {
  return (
    <section className="section" style={{ textAlign: 'center', padding: '64px 12px' }}>
      <h1 className="section-title">{title}</h1>
      <p style={{ color: 'var(--color-neutral-muted)' }}>
        {lang === 'ar' ? 'صفحة قيد التطوير ضمن الترحيل إلى React.' : 'Page in progress as part of the React migration.'}
      </p>
      <button type="button" className="btn btn-primary" onClick={() => navigateTo({ view: 'catalog', lang, query: {} })}>
        {UI_COPY[lang].keepShopping}
      </button>
    </section>
  );
}

export function WishlistPageView(props: {
  lang: Lang; currencySymbol: string;
  products: Product[]; wishlistIds: string[];
  onToggleWishlist: (id: string) => void;
  onSelectProduct: (p: Product) => void;
  onQuickAdd: (p: Product, color: string, size: string) => void;
}) {
  const { lang } = props;
  const saved = props.products.filter((p) => props.wishlistIds.includes(p.id));
  return (
    <section className="section">
      <h1 className="section-title" style={{ marginBottom: 24 }}>{UI_COPY[lang].wishlist}</h1>
      {saved.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px 12px' }}>
          <p style={{ color: 'var(--color-neutral-muted)' }}>{UI_COPY[lang].wishlistEmpty}</p>
          <button type="button" className="btn btn-primary" onClick={() => navigateTo({ view: 'catalog', lang, query: {} })}>{UI_COPY[lang].shopNow}</button>
        </div>
      ) : (
        <div className="product-grid">
          {saved.map((p) => (
            <ProductCard key={p.id} product={p} lang={lang} currencySymbol={props.currencySymbol}
              isWishlisted onSelect={props.onSelectProduct} onToggleWishlist={props.onToggleWishlist} onQuickAdd={props.onQuickAdd} />
          ))}
        </div>
      )}
    </section>
  );
}
