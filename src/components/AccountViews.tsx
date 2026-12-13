import { useEffect, useState } from 'react';
import { Lang } from '../types';
import { api, ApiError } from '../api/client';
import { navigateTo } from '../router';
import { getProfile, signOut, type CustomerUser } from '../api/account';

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '10px 12px', border: '1px solid var(--color-border)',
  background: 'var(--color-surface)', color: 'var(--color-text)', fontSize: '0.9rem', fontFamily: 'inherit',
};

interface AccountViewsProps {
  lang: Lang;
  page: string;
  id?: string;
  onAuthChange: (user: CustomerUser | null) => void;
  currentUser: CustomerUser | null;
}

const copy = {
  en: {
    login: 'Sign in', register: 'Create account', name: 'Full name', email: 'Email', password: 'Password',
    signIn: 'Sign in', signUp: 'Create account', forgot: 'Forgot password?', sendReset: 'Send reset link',
    continueLabel: 'Continue', referral: 'Referral code (optional)', verifyTitle: 'Verify your email',
    resetTitle: 'Set a new password', newPassword: 'New password', confirmPassword: 'Confirm password',
    resend: 'Resend verification email', account: 'Account', profile: 'Profile', orders: 'Orders',
    loyalty: 'Loyalty', addresses: 'Addresses', wishlist: 'Wishlist', signOut: 'Sign out',
    loading: 'Loading…', noOrders: 'No orders yet.', welcome: 'Welcome discount available',
  },
  ar: {
    login: 'تسجيل الدخول', register: 'إنشاء حساب', name: 'الاسم بالكامل', email: 'البريد الإلكتروني', password: 'كلمة المرور',
    signIn: 'تسجيل الدخول', signUp: 'إنشاء حساب', forgot: 'نسيت كلمة المرور؟', sendReset: 'إرسال رابط الاستعادة',
    continueLabel: 'متابعة', referral: 'كود الإحالة (اختياري)', verifyTitle: 'تأكيد البريد الإلكتروني',
    resetTitle: 'تعيين كلمة مرور جديدة', newPassword: 'كلمة المرور الجديدة', confirmPassword: 'تأكيد كلمة المرور',
    resend: 'إعادة إرسال رسالة التأكيد', account: 'حسابي', profile: 'الملف الشخصي', orders: 'طلباتي',
    loyalty: 'الولاء', addresses: 'العناوين', wishlist: 'المفضلة', signOut: 'تسجيل الخروج',
    loading: 'جاري التحميل…', noOrders: 'لا توجد طلبات بعد.', welcome: 'خصم ترحيبي متاح',
  },
} as const;

export function AccountViews({ lang, page, id, onAuthChange, currentUser }: AccountViewsProps) {
  const t = copy[lang];
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [referral, setReferral] = useState(() => {
    try { return new URLSearchParams(window.location.search).get('ref') || ''; } catch { return ''; }
  });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [isCheckedAccount, setIsCheckedAccount] = useState(false);
  const [orders, setOrders] = useState<unknown[]>([]);
  const [loyalty, setLoyalty] = useState<Record<string, unknown> | null>(null);
  const [addresses, setAddresses] = useState<unknown[]>([]);
  const [addrForm, setAddrForm] = useState({ name: '', phone: '', governorate: '', city: '', address: '' });

  useEffect(() => {
    if (page === 'login' || page === 'register' || page === 'verify-email' || page === 'forgot-password') {
      setIsCheckedAccount(false);
      setNote('');
    }
  }, [page]);

  useEffect(() => {
    if (!['dashboard', 'orders', 'order-detail', 'profile', 'loyalty', 'addresses', 'order-refund'].includes(page)) return;
    let active = true;
    (async () => {
      const user = await getProfile();
      if (!active) return;
      onAuthChange(user);
      if (!user) {
        navigateTo({ view: 'account', lang, page: 'login' });
        return;
      }
      try {
        if (page === 'orders' || page === 'dashboard' || page === 'order-detail') {
          const res = await api.get('/api/account/orders', { skipCache: true }).catch(() => null);
          if (active && res?.data) {
            const list = (res.data as { orders?: unknown[] }).orders || (Array.isArray(res.data) ? (res.data as unknown[]) : []);
            setOrders(Array.isArray(list) ? list : []);
          }
        }
        if (page === 'loyalty') {
          const res = await api.get('/api/account/loyalty', { skipCache: true }).catch(() => null);
          if (active && res?.data) setLoyalty(res.data as Record<string, unknown>);
        }
        if (page === 'addresses') {
          const res = await api.get('/api/account/addresses', { skipCache: true }).catch(() => null);
          if (active && res?.data) {
            const list = (res.data as { addresses?: unknown[] }).addresses || [];
            setAddresses(Array.isArray(list) ? list : []);
          }
        }
      } catch { /* optional panels */ }
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, lang]);

  const go = (target: string) => navigateTo({ view: 'account', lang, page: target as never });

  const checkEmailContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setNote('');
    try {
      const res = await api.post<{ available: boolean }>('/api/auth/check-email', { email: email.trim() });
      const available = (res.data as { available?: boolean } | undefined)?.available;
      if (available === false) go('login');
      else if (available === true) go('register');
      else go('login');
      setIsCheckedAccount(true);
    } catch {
      go('login');
    } finally { setBusy(false); }
  };

  const doSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setNote('');
    try {
      const res = await api.post<{ user: CustomerUser }>('/api/auth/sign-in', { email: email.trim(), password });
      const user = (res.data as { user?: CustomerUser } | undefined)?.user || null;
      onAuthChange(user);
      navigateTo({ view: 'account', lang, page: 'dashboard' });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setNote(lang === 'ar' ? 'يرجى تأكيد بريدك الإلكتروني أولاً.' : 'Please verify your email first.');
      } else {
        setNote(err instanceof Error ? err.message : (lang === 'ar' ? 'تعذر تسجيل الدخول.' : 'Sign in failed.'));
      }
    } finally { setBusy(false); }
  };

  const doSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setNote('');
    try {
      await api.post('/api/auth/sign-up', {
        name: name.trim(), email: email.trim(), password,
        ...(referral.trim() ? { referralCode: referral.trim() } : {}),
      });
      setNote(lang === 'ar' ? 'أرسلنا رابط التأكيد إلى بريدك.' : 'Verification link sent to your email.');
      go('verify-email');
    } catch (err) {
      setNote(err instanceof Error ? err.message : (lang === 'ar' ? 'تعذر إنشاء الحساب.' : 'Could not create account.'));
    } finally { setBusy(false); }
  };

  const doForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setNote('');
    try {
      await api.post('/api/auth/forgot-password', { email: email.trim() });
      setNote(lang === 'ar' ? 'تم إرسال رابط الاستعادة.' : 'Reset link sent.');
    } catch (err) {
      setNote(err instanceof Error ? err.message : (lang === 'ar' ? 'تعذر إرسال الرابط.' : 'Could not send reset link.'));
    } finally { setBusy(false); }
  };

  const doResend = async () => {
    setBusy(true); setNote('');
    try {
      await api.post('/api/auth/resend-verification', { email: email.trim() });
      setNote(lang === 'ar' ? 'تم إعادة إرسال رابط التأكيد.' : 'Verification email resent.');
    } catch (err) {
      setNote(err instanceof Error ? err.message : '');
    } finally { setBusy(false); }
  };

  const doTokenAction = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = new URLSearchParams(window.location.search).get('token') || '';
    setBusy(true); setNote('');
    try {
      if (page === 'verify-email') {
        await api.post('/api/auth/verify-email', { token });
        const user = await getProfile();
        onAuthChange(user);
        setNote(lang === 'ar' ? 'تم تأكيد بريدك ✓' : 'Email verified ✓');
      } else {
        await api.post('/api/auth/reset-password', { token, password, confirmPassword: password });
        const user = await getProfile();
        onAuthChange(user);
        navigateTo({ view: 'account', lang, page: 'dashboard' });
        return;
      }
    } catch (err) {
      setNote(err instanceof Error ? err.message : (lang === 'ar' ? 'انتهت صلاحية الرابط.' : 'Link expired.'));
    } finally { setBusy(false); }
  };

  const doSignOut = async () => {
    await signOut();
    onAuthChange(null);
    navigateTo({ view: 'home', lang });
  };

  const saveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/api/account/addresses', addrForm);
      const res = await api.get<{ addresses: unknown[] }>('/api/account/addresses', { skipCache: true });
      setAddresses(((res.data as { addresses?: unknown[] } | undefined)?.addresses || []) as unknown[]);
      setAddrForm({ name: '', phone: '', governorate: '', city: '', address: '' });
    } catch (err) {
      setNote(err instanceof Error ? err.message : '');
    } finally { setBusy(false); }
  };

  if (page === 'login' || page === 'register' || page === 'verify-email' || page === 'forgot-password' || page === 'reset-password') {
    return (
      <section className="section" style={{ maxWidth: 460 }}>
        <h1 className="section-title" style={{ marginBottom: 18 }}>
          {page === 'login' ? t.login : page === 'register' ? t.register : page === 'forgot-password' ? t.forgot : page === 'verify-email' ? t.verifyTitle : t.resetTitle}
        </h1>
        {page === 'verify-email' ? (
          <form onSubmit={doTokenAction} style={{ display: 'grid', gap: 10 }}>
            <p style={{ fontSize: '0.9rem' }}>{lang === 'ar' ? 'اضغطي للتأكيد باستخدام الرابط المرسل إلى بريدك.' : 'Confirm using the link sent to your email.'}</p>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? '…' : (lang === 'ar' ? 'تأكيد البريد' : 'Verify email')}</button>
          </form>
        ) : page === 'reset-password' ? (
          <form onSubmit={doTokenAction} style={{ display: 'grid', gap: 10 }}>
            <input required type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t.newPassword} style={inputStyle} />
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? '…' : t.resetTitle}</button>
          </form>
        ) : page === 'forgot-password' ? (
          <form onSubmit={doForgot} style={{ display: 'grid', gap: 10 }}>
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t.email} style={inputStyle} />
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? '…' : t.sendReset}</button>
          </form>
        ) : page === 'login' && !isCheckedAccount ? (
          <form onSubmit={checkEmailContinue} style={{ display: 'grid', gap: 10 }}>
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t.email} style={inputStyle} />
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? '…' : t.continueLabel}</button>
            <button type="button" className="btn" onClick={() => go('forgot-password')}>{t.forgot}</button>
          </form>
        ) : page === 'login' ? (
          <form onSubmit={doSignIn} style={{ display: 'grid', gap: 10 }}>
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t.email} style={inputStyle} />
            <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t.password} style={inputStyle} />
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? '…' : t.signIn}</button>
            <button type="button" className="btn" onClick={doResend} disabled={busy || !email.trim()}>{t.resend}</button>
          </form>
        ) : (
          <form onSubmit={doSignUp} style={{ display: 'grid', gap: 10 }}>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder={t.name} style={inputStyle} />
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t.email} style={inputStyle} />
            <input required type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t.password} style={inputStyle} />
            <input value={referral} onChange={(e) => setReferral(e.target.value)} placeholder={t.referral} style={inputStyle} />
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? '…' : t.signUp}</button>
          </form>
        )}
        <GoogleButton lang={lang} onDone={(user) => { onAuthChange(user); navigateTo({ view: 'account', lang, page: 'dashboard' }); }} />
        {note && <p role="status" style={{ fontSize: '0.88rem', marginTop: 12 }}>{note}</p>}
        {page === 'login' && (
          <p style={{ fontSize: '0.88rem', marginTop: 12 }}>
            {lang === 'ar' ? 'ليس لديك حساب؟' : 'New here?'}{' '}
            <button type="button" onClick={() => go('register')} style={{ background: 'none', border: 'none', color: 'var(--color-primary)', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}>{t.register}</button>
          </p>
        )}
      </section>
    );
  }

  // Protected account pages
  return (
    <section className="section">
      <h1 className="section-title" style={{ marginBottom: 16 }}>
        {page === 'dashboard' ? t.account : page === 'profile' ? t.profile : page === 'orders' || page === 'order-detail' ? t.orders : page === 'loyalty' ? t.loyalty : page === 'addresses' ? t.addresses : page === 'order-refund' ? (lang === 'ar' ? 'طلب استرجاع' : 'Request refund') : t.account}
      </h1>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
        {(['dashboard', 'orders', 'profile', 'addresses', 'loyalty', 'wishlist'] as const).map((p) => (
          <button key={p} type="button" className="btn" onClick={() => go(p)} aria-pressed={page === p || (p === 'orders' && page.startsWith('order'))}>
            {p === 'dashboard' ? t.account : p === 'orders' ? t.orders : p === 'profile' ? t.profile : p === 'addresses' ? t.addresses : p === 'loyalty' ? t.loyalty : t.wishlist}
          </button>
        ))}
        <button type="button" className="btn" onClick={doSignOut}>{t.signOut}</button>
      </div>

      {page === 'dashboard' && currentUser && (
        <div style={{ display: 'grid', gap: 6 }}>
          <p style={{ margin: 0 }}><strong>{currentUser.name}</strong> · {currentUser.email}</p>
          {currentUser.signupWelcomeEligible && <p style={{ color: 'var(--color-success)' }}>🎁 {t.welcome}</p>}
        </div>
      )}

      {page === 'profile' && currentUser && (
        <div style={{ display: 'grid', gap: 6 }}>
          <p style={{ margin: 0 }}><strong>{currentUser.name}</strong></p>
          <p style={{ margin: 0 }}>{currentUser.email}</p>
        </div>
      )}

      {(page === 'orders' || page === 'dashboard') && (
        <div style={{ marginTop: 16 }}>
          <h2 style={{ fontSize: '1rem' }}>{t.orders}</h2>
          {orders.length === 0 ? <p style={{ color: 'var(--color-neutral-muted)' }}>{t.noOrders}</p> : (
            <div style={{ display: 'grid', gap: 8 }}>
              {(orders as Array<Record<string, unknown>>).map((o) => (
                <button key={String(o.id)} type="button" onClick={() => navigateTo({ view: 'account', lang, page: 'order-detail', id: String(o.id) })}
                  style={{ textAlign: 'start', border: '1px solid var(--color-border)', background: 'var(--color-surface)', padding: 12, cursor: 'pointer' }}>
                  <strong>#{String(o.orderNumber || o.id || '')}</strong> — {String(o.status || '')} · {String(o.total ?? '')}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {page === 'order-detail' && id && (
        <OrderDetail lang={lang} orderId={id} orders={orders} />
      )}

      {page === 'order-refund' && id && (
        <RefundForm lang={lang} orderId={id} />
      )}

      {page === 'loyalty' && loyalty && (
        <div style={{ display: 'grid', gap: 10 }}>
          <p style={{ margin: 0, fontSize: '1.05rem' }}>{lang === 'ar' ? 'رصيد النقاط:' : 'Points balance:'} <strong>{String(loyalty.balance ?? 0)}</strong></p>
          {Array.isArray(loyalty.transactions) && (loyalty.transactions as unknown[]).length > 0 && (
            <div style={{ display: 'grid', gap: 4 }}>
              {(loyalty.transactions as Array<Record<string, unknown>>).map((tx, i) => (
                <div key={i} style={{ fontSize: '0.88rem', border: '1px solid var(--color-border)', padding: '8px 12px', background: 'var(--color-surface)' }}>
                  {String(tx.description || tx.type || '')} · {String(tx.points ?? tx.amount ?? '')}
                </div>
              ))}
            </div>
          )}
          {Boolean(loyalty.coupons) && typeof loyalty.coupons === 'object' && (
            <div>
              <h3 style={{ fontSize: '0.95rem' }}>{lang === 'ar' ? 'الكوبونات' : 'Coupons'}</h3>
              {(['available', 'used', 'expired'] as const).map((bucket) => {
                const rows = ((loyalty.coupons as Record<string, unknown[]>)[bucket] || []) as Array<Record<string, unknown>>;
                if (!rows.length) return null;
                return (
                  <div key={String(bucket)} style={{ marginBottom: 8 }}>
                    <strong style={{ fontSize: '0.84rem', textTransform: 'capitalize' }}>{String(bucket)}</strong>
                    {rows.map((c) => (
                      <div key={String(c._id || c.code)} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.88rem' }}>
                        <code>{String(c.code || '')}</code>
                        <button type="button" className="btn" onClick={() => { void navigator.clipboard?.writeText(String(c.code || '')); }}>{lang === 'ar' ? 'نسخ' : 'Copy'}</button>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
          {Boolean(loyalty.referral) && typeof loyalty.referral === 'object' && (
            <p style={{ margin: 0, fontSize: '0.9rem' }}>
              {lang === 'ar' ? 'كود الإحالة:' : 'Referral code:'} <code>{String((loyalty.referral as Record<string, unknown>).code || '')}</code>
            </p>
          )}
        </div>
      )}

      {page === 'addresses' && (
        <div style={{ display: 'grid', gap: 14 }}>
          <div style={{ display: 'grid', gap: 8 }}>
            {(addresses as Array<Record<string, unknown>>).map((a) => (
              <div key={String(a.id || a._id)} style={{ border: '1px solid var(--color-border)', padding: 12, background: 'var(--color-surface)' }}>
                <strong>{String(a.name || '')}</strong> · {String(a.phone || '')}
                <div style={{ fontSize: '0.86rem', color: 'var(--color-neutral-muted)' }}>{String(a.governorate || a.city || '')} — {String(a.address || '')}</div>
              </div>
            ))}
            {addresses.length === 0 && <p style={{ color: 'var(--color-neutral-muted)' }}>{lang === 'ar' ? 'لا توجد عناوين محفوظة.' : 'No saved addresses.'}</p>}
          </div>
          <form onSubmit={saveAddress} style={{ display: 'grid', gap: 8, maxWidth: 480 }}>
            <input required value={addrForm.name} onChange={(e) => setAddrForm({ ...addrForm, name: e.target.value })} placeholder={lang === 'ar' ? 'الاسم' : 'Name'} style={inputStyle} />
            <input required value={addrForm.phone} onChange={(e) => setAddrForm({ ...addrForm, phone: e.target.value })} placeholder={lang === 'ar' ? 'الهاتف' : 'Phone'} style={inputStyle} />
            <input value={addrForm.governorate} onChange={(e) => setAddrForm({ ...addrForm, governorate: e.target.value })} placeholder={lang === 'ar' ? 'المحافظة' : 'Governorate'} style={inputStyle} />
            <input value={addrForm.city} onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })} placeholder={lang === 'ar' ? 'المدينة' : 'City'} style={inputStyle} />
            <textarea required rows={3} value={addrForm.address} onChange={(e) => setAddrForm({ ...addrForm, address: e.target.value })} placeholder={lang === 'ar' ? 'العنوان' : 'Address'} style={inputStyle} />
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? '…' : (lang === 'ar' ? 'حفظ العنوان' : 'Save address')}</button>
          </form>
        </div>
      )}
      {note && <p role="status" style={{ fontSize: '0.88rem', marginTop: 12 }}>{note}</p>}
    </section>
  );
}

function OrderDetail({ lang, orderId, orders }: { lang: Lang; orderId: string; orders: unknown[] }) {
  const order = (orders as Array<Record<string, unknown>>).find((o) => String(o.id) === orderId) || null;
  const [reorderNote, setReorderNote] = useState('');
  if (!order) return <p>{lang === 'ar' ? 'الطلب غير موجود.' : 'Order not found.'}</p>;
  const reorder = async () => {
    try {
      const res = await api.post(`/api/account/orders/${encodeURIComponent(orderId)}/reorder`, {});
      setReorderNote(lang === 'ar' ? 'تمت إضافة المنتجات إلى الحقيبة.' : 'Items added to bag.');
      void res;
    } catch (err) {
      setReorderNote(err instanceof Error ? err.message : '');
    }
  };
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <p style={{ margin: 0 }}><strong>#{String(order.orderNumber || orderId)}</strong> · {String(order.status || '')}</p>
      <p style={{ margin: 0 }}>{lang === 'ar' ? 'الإجمالي:' : 'Total:'} {String(order.total ?? '')}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn" onClick={reorder}>{lang === 'ar' ? 'إعادة الطلب' : 'Reorder'}</button>
        <button type="button" className="btn" onClick={() => navigateTo({ view: 'account', lang, page: 'order-refund', id: orderId })}>{lang === 'ar' ? 'طلب استرجاع' : 'Request refund'}</button>
      </div>
      {reorderNote && <p role="status" style={{ fontSize: '0.86rem' }}>{reorderNote}</p>}
    </div>
  );
}

function RefundForm({ lang, orderId }: { lang: Lang; orderId: string }) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/api/account/orders/${encodeURIComponent(orderId)}/refund`, { reason });
      setNote(lang === 'ar' ? 'تم إرسال طلب الاسترجاع ✓' : 'Refund requested ✓');
    } catch (err) {
      setNote(err instanceof Error ? err.message : (lang === 'ar' ? 'تعذر الإرسال.' : 'Could not submit.'));
    } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 10, maxWidth: 480 }}>
      <textarea required rows={4} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={lang === 'ar' ? 'سبب الاسترجاع…' : 'Reason for refund…'} style={inputStyle} />
      <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? '…' : (lang === 'ar' ? 'إرسال الطلب' : 'Submit request')}</button>
      {note && <p role="status" style={{ fontSize: '0.88rem' }}>{note}</p>}
    </form>
  );
}

function GoogleButton({ lang, onDone }: { lang: Lang; onDone: (u: CustomerUser | null) => void }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const cfg = window.nisaGoogleSignIn;
    if (!cfg?.clientId) return;
    // Load GIS script once.
    if (!document.querySelector('script[src*="accounts.google.com/gsi"]')) {
      const sc = document.createElement('script');
      sc.src = 'https://accounts.google.com/gsi/client';
      sc.async = true;
      document.head.appendChild(sc);
    }
    const tryRender = () => {
      const google = (window as unknown as { google?: { accounts: { id: { initialize: (o: unknown) => void; renderButton: (el: HTMLElement, o: unknown) => void } } } }).google;
      if (!google?.accounts?.id) return false;
      const host = document.getElementById('google-signin-btn');
      if (!host) return false;
      google.accounts.id.initialize({
        client_id: cfg.clientId,
        callback: async (resp: { credential: string }) => {
          try {
            const res = await api.post<{ user: CustomerUser }>('/api/auth/google-sign-in', { credential: resp.credential });
            onDone((res.data as { user?: CustomerUser } | undefined)?.user || null);
          } catch { /* stay on page */ }
        },
      });
      google.accounts.id.renderButton(host, { theme: 'outline', size: 'large', width: 320, text: lang === 'ar' ? 'signin_with' : 'signin_with' });
      setShown(true);
      return true;
    };
    if (!tryRender()) {
      const t = window.setInterval(() => { if (tryRender()) window.clearInterval(t); }, 400);
      const stop = window.setTimeout(() => window.clearInterval(t), 6000);
      return () => { window.clearInterval(t); window.clearTimeout(stop); };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);
  if (!shown && !window.nisaGoogleSignIn?.clientId) return null;
  return <div id="google-signin-btn" style={{ marginTop: 14 }} aria-label="Google sign in" />;
}
