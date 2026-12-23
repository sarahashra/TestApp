import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { CartItem, Lang, Product } from '../types';
import { UI_COPY } from '../i18n';
import { api, ApiError } from '../api/client';
import { getResponsiveImageProps } from '../utils/responsiveImage';
import { trackPixelEvent } from '../api/account';
import { navigateTo } from '../router';

interface City { _id: string; name: { en: string; ar: string } | string; deliveryFee: number }
interface ShipMethod { _id: string; name: { en: string; ar: string } | string; description?: { en?: string; ar?: string } | string; price: number; freeShippingThreshold: number; estimatedDays?: { min: number; max: number } }
interface PayMethod { id: string; name: { en: string; ar: string } | string; instaPayNumber?: string }

function pickText(val: unknown, lang: Lang): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (typeof obj[lang] === 'string' && obj[lang]) return obj[lang] as string;
    if (typeof obj.en === 'string' && obj.en) return obj.en;
    if (typeof obj.ar === 'string' && obj.ar) return obj.ar;
  }
  return '';
}

interface CheckoutViewProps {
  lang: Lang;
  currencySymbol: string;
  items: CartItem[];
  products: Product[];
  discountCodeSupported: boolean;
  userEmail?: string;
  onUpdateQty: (key: string, delta: number) => void;
  onRemoveItem: (key: string) => void;
  onClearCart: () => void;
  onOrderPlaced: (order: unknown) => void;
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '10px 12px', border: '1px solid var(--color-border)',
  background: 'var(--color-surface)', color: 'var(--color-text)', fontSize: '0.9rem', fontFamily: 'inherit',
};

export function CheckoutView(props: CheckoutViewProps) {
  const { lang, currencySymbol } = props;
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState(props.userEmail || '');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [newsletterOptIn, setNewsletterOptIn] = useState(false);
  const [cities, setCities] = useState<City[]>([]);
  const [cityId, setCityId] = useState('');
  const [methods, setMethods] = useState<ShipMethod[]>([]);
  const [methodId, setMethodId] = useState('');
  const [payments, setPayments] = useState<PayMethod[]>([]);
  const [paymentId, setPaymentId] = useState('COD');
  const [discountInput, setDiscountInput] = useState('');
  const [discount, setDiscount] = useState<{ code: string; amount: number } | null>(null);
  const [discountNote, setDiscountNote] = useState('');
  const [welcome, setWelcome] = useState<{ eligible: boolean; discountAmount: number; percent: number; publicCode?: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [promoBusy, setPromoBusy] = useState(false);

  const productMap = useMemo(() => new Map(props.products.map((p) => [p.id, p])), [props.products]);
  const enriched = props.items
    .map((item) => ({ item, product: productMap.get(item.productId) }))
    .filter((x): x is { item: CartItem; product: Product } => Boolean(x.product));
  const subtotal = enriched.reduce((sum, { item, product }) => sum + (product.discountPrice ?? product.price) * item.quantity, 0);

  useEffect(() => {
    trackPixelEvent('InitiateCheckout', { value: subtotal, currency: 'EGP' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [cityRes, methRes, payRes] = await Promise.all([
          api.get<{ cities: City[] }>('/api/cities'),
          api.get<{ shippingMethods: ShipMethod[] }>('/api/shipping-methods'),
          api.get<{ paymentMethods: PayMethod[] }>('/api/payment-methods'),
        ]);
        if (!active) return;
        const cityList = ((cityRes.data as { cities?: City[] } | undefined)?.cities || []) as City[];
        const methList = ((methRes as unknown as { shippingMethods?: ShipMethod[] }).shippingMethods || []) as ShipMethod[];
        const payList = ((payRes.data as { paymentMethods?: PayMethod[] } | undefined)?.paymentMethods || []) as PayMethod[];
        setCities(cityList);
        if (cityList[0]) setCityId(cityList[0]._id);
        setMethods(methList);
        if (methList[0]) setMethodId(methList[0]._id);
        setPayments(payList);
        if (payList[0]) setPaymentId(payList[0].id);
      } catch { /* checkout degrades to server validation errors */ }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (subtotal <= 0) return;
    let active = true;
    api
      .get(`/api/checkout/welcome-discount-preview?subtotal=${subtotal}`, { skipCache: true })
      .then((res) => {
        if (active && res.data) setWelcome(res.data as typeof welcome);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [subtotal]);

  const city = cities.find((c) => c._id === cityId);
  const method = methods.find((m) => m._id === methodId);
  const rawDelivery = (city?.deliveryFee || 0) + (method?.price || 0);
  const deliveryFee = method && method.freeShippingThreshold > 0 && subtotal >= method.freeShippingThreshold ? 0 : rawDelivery;
  const welcomeAmount = welcome?.eligible ? welcome.discountAmount : 0;
  const effectiveDiscount = discount ? discount.amount : welcomeAmount;
  const total = Math.max(0, subtotal - effectiveDiscount + deliveryFee);

  const applyDiscount = async () => {
    setPromoBusy(true);
    setDiscountNote('');
    try {
      const res = await api.post<{ valid: boolean; discountCode: string; discountAmount: number }>(
        '/api/checkout/apply-discount',
        { discountCode: discountInput.trim(), email: email.trim(), subtotal }
      );
      const d = res.data as { discountCode: string; discountAmount: number };
      setDiscount({ code: d.discountCode, amount: d.discountAmount });
      setDiscountNote(lang === 'ar' ? 'تم تطبيق الخصم ✓' : 'Discount applied ✓');
    } catch (err) {
      setDiscount(null);
      setDiscountNote(err instanceof Error ? err.message : (lang === 'ar' ? 'كود غير صالح' : 'Invalid code'));
    } finally {
      setPromoBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!cityId) { setError(lang === 'ar' ? 'اختاري المحافظة' : 'Select your governorate.'); return; }
    setSubmitting(true);
    try {
      const res = await api.post<{ order: Record<string, unknown> }>('/api/checkout', {
        firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim(), phone: phone.trim(),
        cityId,
        shippingAddress: { address: address.trim(), city: pickText(city?.name, 'en') },
        ...(methodId ? { shippingMethodId: methodId } : {}),
        paymentMethod: paymentId,
        ...(discount ? { discountCode: discount.code } : welcome?.publicCode && welcomeAmount > 0 ? { discountCode: welcome.publicCode } : {}),
        ...(specialInstructions.trim() ? { specialInstructions: specialInstructions.trim() } : {}),
        items: enriched.map(({ item, product }) => ({
          product: product.id,
          variantLabel: `${item.color} / ${item.size}`,
          quantity: item.quantity,
        })),
      });
      const order = (res.data as { order: Record<string, unknown> }).order;
      if (newsletterOptIn && email.trim()) {
        void api.post('/api/newsletter/subscribe', { email: email.trim() }).catch(() => {});
      }
      try { sessionStorage.setItem('nisa_last_order', JSON.stringify(order)); } catch { /* private mode */ }
      trackPixelEvent('Purchase', { value: total, currency: 'EGP' }, String(order.id || order._id || ''));
      props.onOrderPlaced(order);
      props.onClearCart();
      navigateTo({ view: 'order-confirmation', lang });
    } catch (err) {
      setError(err instanceof Error ? err.message : (lang === 'ar' ? 'تعذر إتمام الطلب.' : 'Could not place order.'));
      if (err instanceof ApiError && err.status === 401) {
        navigateTo({ view: 'account', lang, page: 'login' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (enriched.length === 0) {
    return (
      <section className="section" style={{ textAlign: 'center', padding: '56px 12px' }}>
        <h1 className="section-title">{lang === 'ar' ? 'حقيبتك فارغة' : 'Your bag is empty'}</h1>
        <button type="button" className="btn btn-primary" onClick={() => navigateTo({ view: 'catalog', lang, query: {} })}>
          {UI_COPY[lang].keepShopping}
        </button>
      </section>
    );
  }

  return (
    <section className="section">
      <h1 className="section-title" style={{ marginBottom: 24 }}>{lang === 'ar' ? 'إتمام الطلب' : 'Checkout'}</h1>
      <form onSubmit={submit} className="checkout-layout">
        <div style={{ display: 'grid', gap: 28, minWidth: 0 }}>
          <fieldset style={{ border: '1px solid var(--color-border)', padding: 16, display: 'grid', gap: 10 }}>
            <legend style={{ fontWeight: 600, paddingInline: 6 }}>{lang === 'ar' ? 'بيانات التواصل' : 'Contact'}</legend>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 10 }}>
              <input required value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder={lang === 'ar' ? 'الاسم الأول' : 'First name'} style={inputStyle} />
              <input value={lastName} onChange={(e) => setLastName(e.target.value)} placeholder={lang === 'ar' ? 'اسم العائلة' : 'Last name'} style={inputStyle} />
            </div>
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={lang === 'ar' ? 'البريد الإلكتروني' : 'Email'} style={inputStyle} />
            <input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={lang === 'ar' ? 'رقم الهاتف (واتساب)' : 'Phone (WhatsApp)'} style={inputStyle} />
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.86rem' }}>
              <input type="checkbox" checked={newsletterOptIn} onChange={(e) => setNewsletterOptIn(e.target.checked)} />
              {lang === 'ar' ? 'اشترك في النشرة البريدية' : 'Subscribe to our emails'}
            </label>
          </fieldset>

          <fieldset style={{ border: '1px solid var(--color-border)', padding: 16, display: 'grid', gap: 10 }}>
            <legend style={{ fontWeight: 600, paddingInline: 6 }}>{lang === 'ar' ? 'التوصيل' : 'Delivery'}</legend>
            <select required value={cityId} onChange={(e) => setCityId(e.target.value)} style={inputStyle} aria-label={lang === 'ar' ? 'المحافظة' : 'Governorate'}>
              {cities.map((c) => (
                <option key={c._id} value={c._id}>{pickText(c.name, lang)} — {c.deliveryFee} {currencySymbol}</option>
              ))}
            </select>
            <textarea required rows={3} value={address} onChange={(e) => setAddress(e.target.value)} placeholder={lang === 'ar' ? 'العنوان بالتفصيل' : 'Full address'} style={inputStyle} />
            {methods.length > 0 && (
              <div style={{ display: 'grid', gap: 8 }}>
                {methods.map((m) => {
                  const desc = pickText(m.description, lang);
                  return (
                  <label key={m._id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', border: methodId === m._id ? '1.5px solid var(--color-primary)' : '1px solid var(--color-border)', padding: 10, cursor: 'pointer' }}>
                    <input type="radio" name="shipping-method" checked={methodId === m._id} onChange={() => setMethodId(m._id)} />
                    <span style={{ flex: 1 }}>
                      <strong style={{ display: 'block', fontSize: '0.9rem' }}>{pickText(m.name, lang)}</strong>
                      {desc && <span style={{ fontSize: '0.82rem', color: 'var(--color-neutral-muted)' }}>{desc}</span>}
                      {m.estimatedDays && <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--color-neutral-muted)' }}>{m.estimatedDays.min}–{m.estimatedDays.max} {lang === 'ar' ? 'أيام' : 'days'}</span>}
                    </span>
                    <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>{m.freeShippingThreshold > 0 && subtotal >= m.freeShippingThreshold ? (lang === 'ar' ? 'مجاني' : 'Free') : `${m.price} ${currencySymbol}`}</span>
                  </label>
                  );
                })}
              </div>
            )}
            <input value={specialInstructions} onChange={(e) => setSpecialInstructions(e.target.value)} placeholder={lang === 'ar' ? 'ملاحظات خاصة (اختياري)' : 'Special instructions (optional)'} style={inputStyle} />
          </fieldset>

          <fieldset style={{ border: '1px solid var(--color-border)', padding: 16, display: 'grid', gap: 10 }}>
            <legend style={{ fontWeight: 600, paddingInline: 6 }}>{lang === 'ar' ? 'الدفع' : 'Payment'}</legend>
            {payments.map((p) => (
              <label key={p.id} style={{ display: 'flex', gap: 10, alignItems: 'center', border: paymentId === p.id ? '1.5px solid var(--color-primary)' : '1px solid var(--color-border)', padding: 10, cursor: 'pointer' }}>
                <input type="radio" name="payment" checked={paymentId === p.id} onChange={() => setPaymentId(p.id)} />
                <span>{pickText(p.name, lang)}{p.instaPayNumber ? ` · ${p.instaPayNumber}` : ''}</span>
              </label>
            ))}
            {payments.length === 0 && <p style={{ fontSize: '0.86rem' }}>COD</p>}
          </fieldset>

          {props.discountCodeSupported !== false && (
            <fieldset style={{ border: '1px solid var(--color-border)', padding: 16, display: 'grid', gap: 8 }}>
              <legend style={{ fontWeight: 600, paddingInline: 6 }}>{lang === 'ar' ? 'كود الخصم' : 'Discount code'}</legend>
              {welcome?.eligible && welcomeAmount > 0 && (
                <p style={{ fontSize: '0.86rem', color: 'var(--color-success)', margin: 0 }}>
                  🎁 {lang === 'ar' ? `خصم ترحيبي ${welcome.percent}%` : `Welcome discount ${welcome.percent}%`} — {welcomeAmount.toLocaleString()} {currencySymbol}
                  {welcome.publicCode ? ` (${welcome.publicCode})` : ''}
                </p>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (discountInput.trim() && !promoBusy) void applyDiscount();
                    }
                  }}
                  placeholder={lang === 'ar' ? 'كود الخصم' : 'Discount code'}
                  style={{ ...inputStyle, flex: 1, minWidth: 0 }}
                />
                <button type="button" className="btn" onClick={applyDiscount} disabled={promoBusy || !discountInput.trim()}>
                  {promoBusy ? '…' : (lang === 'ar' ? 'تطبيق' : 'Apply')}
                </button>
                {discount && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => { setDiscount(null); setDiscountInput(''); setDiscountNote(''); }}
                  >
                    {lang === 'ar' ? 'إزالة' : 'Remove'}
                  </button>
                )}
              </div>
              {discountNote && <div style={{ fontSize: '0.84rem' }}>{discountNote}</div>}
            </fieldset>
          )}
        </div>

        <aside style={{ border: '1px solid var(--color-border)', padding: 18, background: 'var(--color-surface)', height: 'fit-content' }}>
          <h2 style={{ margin: '0 0 12px', fontSize: '1rem' }}>{lang === 'ar' ? 'ملخص الطلب' : 'Order summary'}</h2>
          <div style={{ display: 'grid', gap: 12 }}>
            {enriched.map(({ item, product }) => {
              const unit = product.discountPrice ?? product.price;
              const img = product.colors.find((c) => c.color === item.color)?.imageUrl || product.defaultImage;
              return (
                <div key={item.key} style={{ display: 'grid', gridTemplateColumns: '52px 1fr auto', gap: 10, alignItems: 'start' }}>
                  <img {...getResponsiveImageProps(img, '52px')} alt="" loading="eager" decoding="async" style={{ width: 52, height: 68, objectFit: 'cover', background: '#efeaea' }} />
                  <div>
                    <strong style={{ fontSize: '0.86rem', display: 'block' }}>{product.name[lang] || product.name.en}</strong>
                    <span style={{ fontSize: '0.78rem', color: 'var(--color-neutral-muted)' }}>
                      {item.color} · {item.size}
                      {item.isPreOrder && (
                        <span style={{ marginInlineStart: 6, padding: '1px 6px', fontSize: '0.7rem', border: '1px solid var(--color-border)', background: 'var(--color-bg)' }}>
                          {lang === 'ar' ? 'طلب مسبق' : 'Pre-order'}
                        </span>
                      )}
                    </span>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}>
                      <button type="button" aria-label="Decrease" onClick={() => props.onUpdateQty(item.key, -1)} style={{ background: 'none', border: '1px solid var(--color-border)', padding: '3px 8px', cursor: 'pointer' }}><Minus size={12} /></button>
                      <span style={{ fontSize: '0.84rem' }}>{item.quantity}</span>
                      <button type="button" aria-label="Increase" onClick={() => props.onUpdateQty(item.key, 1)} style={{ background: 'none', border: '1px solid var(--color-border)', padding: '3px 8px', cursor: 'pointer' }}><Plus size={12} /></button>
                      <button type="button" aria-label="Remove" onClick={() => props.onRemoveItem(item.key)} style={{ background: 'none', border: 'none', color: 'var(--color-neutral-muted)', cursor: 'pointer' }}><Trash2 size={14} /></button>
                    </div>
                  </div>
                  <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>{(unit * item.quantity).toLocaleString()} {currencySymbol}</span>
                </div>
              );
            })}
          </div>
          <div style={{ borderTop: '1px solid var(--color-border)', marginTop: 14, paddingTop: 12, display: 'grid', gap: 6, fontSize: '0.9rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{UI_COPY[lang].subtotal}</span><span>{subtotal.toLocaleString()} {currencySymbol}</span></div>
            {effectiveDiscount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-success)' }}>
                <span>{lang === 'ar' ? 'الخصم' : 'Discount'}{discount ? ` (${discount.code})` : ''}</span>
                <span>-{effectiveDiscount.toLocaleString()} {currencySymbol}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{lang === 'ar' ? 'التوصيل' : 'Delivery'}</span>
              <span>{deliveryFee === 0 && (city || method) ? (lang === 'ar' ? 'مجاني' : 'Free') : `${deliveryFee.toLocaleString()} ${currencySymbol}`}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '1.02rem', borderTop: '1px solid var(--color-border)', paddingTop: 8 }}>
              <span>{lang === 'ar' ? 'الإجمالي' : 'Total'}</span><span>{total.toLocaleString()} {currencySymbol}</span>
            </div>
          </div>
          {error && <div role="alert" style={{ color: 'var(--color-sale)', fontSize: '0.86rem', marginTop: 10 }}>{error}</div>}
          <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: 14 }} disabled={submitting}>
            {submitting ? '…' : (lang === 'ar' ? 'تأكيد الطلب' : 'Place order')}
          </button>
        </aside>
      </form>
    </section>
  );
}
