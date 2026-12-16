import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import { Lang } from '../types';
import { api } from '../api/client';
import { navigateTo } from '../router';

interface ChatSettings { enabled: boolean; greeting: { en: string; ar: string }; suggestedQuestions: Array<{ en: string; ar: string }>; name: string }
interface ChatMsg { role: 'customer' | 'assistant' | 'admin' | 'user'; text: string; productCards?: Array<{ id?: string; _id?: string; name?: { en: string; ar: string }; image?: string; price?: number }>; imageUrl?: string }
interface Promo {
  _id: string; title: { en: string; ar: string }; message: { en: string; ar: string };
  ctaLabel: { en: string; ar: string }; ctaUrl: string; image: string;
  backgroundColor?: string; textColor?: string; accentColor?: string; frequency?: string;
}

const promoDismissedKey = 'nisa_promo_dismissed';
const promoSessionKey = 'nisa_promo_session_dismissed';
const ONE_DAY = 86_400_000;

function persisted<T>(storage: 'localStorage' | 'sessionStorage', key: string, fallback: T): T {
  try {
    const raw = window[storage].getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch { return fallback; }
}
function remember(storage: 'localStorage' | 'sessionStorage', key: string, value: unknown): void {
  try { window[storage].setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
}

export function ChatWidget({ lang }: { lang: Lang }) {
  const [settings, setSettings] = useState<ChatSettings | null>(null);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [agentTyping, setAgentTyping] = useState(false);
  const pollRef = useRef<number | null>(null);
  const afterRef = useRef('');
  const transcriptRef = useRef<HTMLDivElement | null>(null);
  const stickRef = useRef(true);

  useEffect(() => {
    let active = true;
    api.get<ChatSettings>('/api/ai/settings').then((r) => {
      if (!active) return;
      const s = r.data as ChatSettings;
      if (s?.enabled) setSettings(s);
    }).catch(() => {});
    try {
      const saved = localStorage.getItem('nisa_chat_session');
      if (saved) setSessionId(saved);
      const stateRaw = localStorage.getItem('nisa_chat_state');
      if (stateRaw) {
        const st = JSON.parse(stateRaw) as { messages?: ChatMsg[]; pollAfter?: string };
        if (st.messages?.length) setMessages(st.messages);
        if (st.pollAfter) afterRef.current = st.pollAfter;
      }
    } catch { /* fresh chat */ }
    return () => { active = false; };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('nisa_chat_state', JSON.stringify({ messages, pollAfter: afterRef.current }));
    } catch { /* ignore */ }
    const box = transcriptRef.current;
    if (box && stickRef.current) box.scrollTop = box.scrollHeight;
  }, [messages]);

  useEffect(() => {
    if (!open || !sessionId) return;
    const poll = async () => {
      try {
        const res = await api.get(`/api/ai/poll/${encodeURIComponent(sessionId)}?after=${encodeURIComponent(afterRef.current)}`, { skipCache: true });
        const d = res.data as { messages?: Array<{ content?: string; timestamp?: string; imageUrl?: string }>; agentTyping?: boolean; status?: string };
        setAgentTyping(Boolean(d.agentTyping));
        for (const m of d.messages || []) {
          if (m.timestamp) afterRef.current = m.timestamp;
          setMessages((prev) => [...prev, { role: 'admin', text: m.content || '', imageUrl: m.imageUrl }]);
        }
      } catch { /* keep polling */ }
    };
    void poll();
    pollRef.current = window.setInterval(() => void poll(), 4000);
    return () => { if (pollRef.current) window.clearInterval(pollRef.current); };
  }, [open, sessionId]);

  if (!settings) return null;

  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setMessages((prev) => [...prev, { role: 'customer', text: trimmed }]);
    setDraft('');
    try {
      const res = await api.post<{ sessionId: string; response: string; productCards?: ChatMsg['productCards']; needsHuman?: boolean; offerHuman?: boolean; humanControl?: boolean }>(
        '/api/ai/chat',
        { message: trimmed, ...(sessionId ? { sessionId } : {}), locale: lang }
      );
      const d = res.data as { sessionId: string; response?: string; productCards?: ChatMsg['productCards'] };
      if (d.sessionId) {
        setSessionId(d.sessionId);
        try { localStorage.setItem('nisa_chat_session', d.sessionId); } catch { /* ignore */ }
        afterRef.current = new Date().toISOString();
      }
      if ((d.response || '').trim() || d.productCards?.length) {
        setMessages((prev) => [...prev, { role: 'assistant', text: d.response || '', productCards: d.productCards }]);
      }
    } catch {
      setMessages((prev) => [...prev, { role: 'assistant', text: lang === 'ar' ? 'حدث خطأ، حاولي مرة أخرى.' : 'Something went wrong, please try again.' }]);
    } finally { setBusy(false); }
  };

  const typingPing = () => {
    if (sessionId) void api.post(`/api/ai/typing/${encodeURIComponent(sessionId)}`, {}).catch(() => {});
  };

  const endChat = async () => {
    if (sessionId) { try { await api.post(`/api/ai/end/${encodeURIComponent(sessionId)}`, {}); } catch { /* noop */ } }
    try { localStorage.removeItem('nisa_chat_session'); localStorage.removeItem('nisa_chat_state'); } catch { /* noop */ }
    setSessionId(null); setMessages([]); setOpen(false);
  };

  const greeting = settings.greeting[lang] || settings.greeting.en || '';
  const suggestions = (settings.suggestedQuestions || []).map((q) => q[lang] || q.en).filter(Boolean);

  return (
    <>
      <button type="button" className="chat-toggle" aria-label={lang === 'ar' ? 'المحادثة' : 'Chat'}
        onClick={() => setOpen((v) => !v)} style={{ position: 'fixed', bottom: 20, insetInlineEnd: 20, zIndex: 120, width: 52, height: 52, borderRadius: '50%', border: '1px solid var(--color-border)', background: 'var(--color-primary)', color: '#fffaf0', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: 'var(--shadow-card)' }}>
        {open ? <X size={22} /> : <MessageCircle size={22} />}
      </button>
      {open && (
        <div className="chat-panel" role="dialog" aria-label={settings.name || 'Nisa assistant'}
          style={{ position: 'fixed', bottom: 84, insetInlineEnd: 20, zIndex: 120, width: 'min(360px, calc(100vw - 32px))', maxHeight: '70dvh', display: 'flex', flexDirection: 'column', border: '1px solid var(--color-border)', background: 'var(--color-surface)', boxShadow: 'var(--shadow-card)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', borderBottom: '1px solid var(--color-border)' }}>
            <strong style={{ fontSize: '0.92rem' }}>{settings.name || 'Nisa'}</strong>
            <button type="button" className="btn" style={{ padding: '4px 10px', fontSize: '0.78rem' }} onClick={endChat}>{lang === 'ar' ? 'إنهاء' : 'End'}</button>
          </div>
          <div ref={transcriptRef} tabIndex={0} aria-label="Messages"
            onScroll={(e) => { const b = e.currentTarget; stickRef.current = b.scrollHeight - b.clientHeight - b.scrollTop < 70; }}
            style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'grid', gap: 8, alignContent: 'start' }}>
            {messages.length === 0 && greeting && <div style={{ fontSize: '0.88rem', background: 'var(--color-surface-tint)', padding: '8px 12px', borderRadius: 12, maxWidth: '85%' }}>{greeting}</div>}
            {messages.map((m, i) => (
              <div key={i} style={{ justifySelf: m.role === 'customer' ? 'end' : 'start', maxWidth: '85%', background: m.role === 'customer' ? 'var(--color-primary)' : 'var(--color-surface-tint)', color: m.role === 'customer' ? '#fffaf0' : 'var(--color-text)', padding: '8px 12px', borderRadius: 12, fontSize: '0.88rem' }}>
                {m.text && <div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>}
                {m.imageUrl && <img src={m.imageUrl} alt="" loading="eager" style={{ maxWidth: '100%', marginTop: 6 }} />}
                {m.productCards?.map((c) => (
                  <button key={String(c.id || c._id)} type="button"
                    onClick={() => { navigateTo({ view: 'product', lang, idOrSlug: String(c.id || c._id || '') }); setOpen(false); }}
                    style={{ display: 'flex', gap: 8, alignItems: 'center', width: '100%', textAlign: 'start', marginTop: 6, padding: 8, border: '1px solid var(--color-border)', background: 'var(--color-surface)', cursor: 'pointer', color: 'var(--color-text)' }}>
                    {c.image && <img src={c.image} alt="" loading="eager" style={{ width: 40, height: 52, objectFit: 'cover' }} />}
                    <span><strong style={{ display: 'block', fontSize: '0.82rem' }}>{c.name?.[lang] || c.name?.en}</strong>{c.price != null && <span style={{ fontSize: '0.8rem' }}>{c.price} </span>}</span>
                  </button>
                ))}
              </div>
            ))}
            {agentTyping && <div style={{ fontSize: '0.8rem', color: 'var(--color-neutral-muted)' }}>{lang === 'ar' ? 'يكتب…' : 'typing…'}</div>}
            {busy && <div style={{ fontSize: '0.8rem', color: 'var(--color-neutral-muted)' }}>…</div>}
          </div>
          {suggestions.length > 0 && messages.length === 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '0 12px 8px' }}>
              {suggestions.map((q) => (
                <button key={q} type="button" className="cat-pill" onClick={() => void send(q)}>{q}</button>
              ))}
            </div>
          )}
          <form onSubmit={(e) => { e.preventDefault(); void send(draft); }} style={{ display: 'flex', gap: 8, padding: 10, borderTop: '1px solid var(--color-border)' }}>
            <input value={draft} onChange={(e) => { setDraft(e.target.value); typingPing(); }} placeholder={lang === 'ar' ? 'اكتبي رسالتك…' : 'Type your message…'}
              style={{ flex: 1, padding: '9px 12px', border: '1px solid var(--color-border)', fontSize: '0.88rem', fontFamily: 'inherit', background: 'var(--color-surface)', color: 'var(--color-text)' }} />
            <button type="submit" className="btn btn-primary" style={{ paddingInline: 12 }} aria-label="Send" disabled={busy}><Send size={16} /></button>
          </form>
        </div>
      )}
    </>
  );
}

export function PromoModal({ lang }: { lang: Lang }) {
  const [promo, setPromo] = useState<Promo | null>(null);
  const [open, setOpen] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    api.get<{ promotion: Promo | null; openDelayMs?: number; expiresAt?: string | null; shouldAutoHide?: boolean }>('/api/store/promotion')
      .then((res) => {
        if (!active) return;
        const d = res.data as { promotion: Promo | null; openDelayMs?: number; expiresAt?: string | null; shouldAutoHide?: boolean };
        const p = d.promotion;
        if (!p?._id) return;
        // Frequency gating (bundle-exact).
        const freq = p.frequency || 'once';
        let show = true;
        if (Date.parse(d.expiresAt || '') && Date.now() >= Date.parse(d.expiresAt || '')) show = false;
        if (freq === 'session') {
          const seen = persisted<string[]>('sessionStorage', promoSessionKey, []);
          show = !Array.isArray(seen) || !seen.includes(p._id);
        } else if (freq !== 'every_visit') {
          const seen = persisted<Record<string, number>>('localStorage', promoDismissedKey, {});
          const last = seen[p._id];
          show = !last || (freq !== 'once' && Date.now() - last >= ONE_DAY);
        }
        if (!show) return;
        setPromo(p);
        const delay = Math.max(0, Number(d.openDelayMs ?? 1500));
        timerRef.current = window.setTimeout(() => {
          if (!active) return;
          setOpen(true);
          if (freq === 'session') {
            const seen = persisted<string[]>('sessionStorage', promoSessionKey, []);
            remember('sessionStorage', promoSessionKey, [...(Array.isArray(seen) ? seen : []), p._id]);
          } else if (freq !== 'every_visit') {
            const seen = persisted<Record<string, number>>('localStorage', promoDismissedKey, {});
            remember('localStorage', promoDismissedKey, { ...seen, [p._id]: Date.now() });
          }
          if (d.shouldAutoHide && d.expiresAt) {
            const remain = Date.parse(d.expiresAt) - Date.now();
            if (remain > 0) window.setTimeout(() => setOpen(false), remain);
          }
        }, delay);
      })
      .catch(() => {});
    return () => { active = false; if (timerRef.current) window.clearTimeout(timerRef.current); };
  }, []);

  if (!open || !promo) return null;
  const cta = () => {
    setOpen(false);
    const url = promo.ctaUrl || `/${lang}/catalog`;
    const path = url.startsWith('/') ? url : `/${url}`;
    window.location.href = path;
  };
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="promo-title" onClick={() => setOpen(false)}
      style={{ position: 'fixed', inset: 0, zIndex: 130, background: 'rgba(12,18,26,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ width: 'min(440px, 100%)', background: promo.backgroundColor || 'var(--color-surface)', color: promo.textColor || 'var(--color-text)', padding: 28, position: 'relative', textAlign: 'center' }}>
        <button type="button" aria-label="Close" onClick={() => setOpen(false)} style={{ position: 'absolute', top: 10, insetInlineEnd: 10, background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}><X size={18} /></button>
        {promo.image && <img src={promo.image} alt="" loading="eager" style={{ width: '100%', maxHeight: 320, objectFit: 'cover', marginBottom: 16 }} />}
        <h2 id="promo-title" style={{ margin: '0 0 8px' }}>{promo.title[lang] || promo.title.en}</h2>
        <p style={{ margin: '0 0 18px', whiteSpace: 'pre-wrap' }}>{promo.message[lang] || promo.message.en}</p>
        {promo.ctaLabel?.en || promo.ctaLabel?.ar ? (
          <button type="button" className="btn btn-primary" onClick={cta} style={{ background: promo.accentColor || undefined }}>
            {promo.ctaLabel[lang] || promo.ctaLabel.en}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function CookieConsent({ lang, onConsent }: { lang: Lang; onConsent: (v: string) => void }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let active = true;
    const legacy = (() => { try { return localStorage.getItem('nisa_cookie_consent_v1'); } catch { return null; } })();
    if (legacy === 'accepted' || legacy === 'rejected') {
      onConsent(legacy);
      return;
    }
    api.get<{ consent: string }>('/api/store/cookie-consent').then((r) => {
      if (!active) return;
      const v = (r.data as { consent?: string } | undefined)?.consent || 'unset';
      onConsent(v);
      if (v === 'unset') setVisible(true);
    }).catch(() => { if (active) setVisible(true); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const choose = async (v: 'all' | 'necessary') => {
    try { localStorage.setItem('nisa_cookie_consent_v1', v === 'all' ? 'accepted' : 'necessary'); } catch { /* noop */ }
    onConsent(v);
    setVisible(false);
    try { await api.put('/api/store/cookie-consent', { consent: v }); } catch { /* cookie still set by server on success only */ }
  };

  if (!visible) return null;
  return (
    <div role="region" aria-label="Cookies" style={{ position: 'fixed', bottom: 16, insetInlineStart: 16, zIndex: 125, maxWidth: 380, border: '1px solid var(--color-border)', background: 'var(--color-surface)', boxShadow: 'var(--shadow-card)', padding: 16 }}>
      <p style={{ margin: '0 0 12px', fontSize: '0.88rem' }}>
        {lang === 'ar'
          ? 'نستخدم ملفات تعريف الارتباط لتحسين تجربتك وتحليل الزيارات.'
          : 'We use cookies to improve your experience and analyze traffic.'}
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary" onClick={() => void choose('all')}>{lang === 'ar' ? 'قبول الكل' : 'Accept all'}</button>
        <button type="button" className="btn" onClick={() => void choose('necessary')}>{lang === 'ar' ? 'الضروري فقط' : 'Necessary only'}</button>
      </div>
    </div>
  );
}

export function DarkToggle({ lang }: { lang: Lang }) {
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem('nisa.theme.v1') === 'dark'; } catch { return false; }
  });
  useEffect(() => {
    if (dark) document.documentElement.setAttribute('data-nisa-theme', 'dark');
    else document.documentElement.removeAttribute('data-nisa-theme');
    try { localStorage.setItem('nisa.theme.v1', dark ? 'dark' : 'light'); } catch { /* noop */ }
  }, [dark]);
  return (
    <button type="button" className="theme-toggle" aria-pressed={dark}
      aria-label={dark ? (lang === 'ar' ? 'الوضع النهاري' : 'Light') : (lang === 'ar' ? 'الوضع الليلي' : 'Dark')}
      onClick={() => setDark((v) => !v)}>
      <span aria-hidden="true">{dark ? '☀' : '☾'}</span>
      <span>{dark ? (lang === 'ar' ? 'فاتح' : 'Light') : (lang === 'ar' ? 'داكن' : 'Dark')}</span>
    </button>
  );
}

export function ScrollChrome() {
  const [showTop, setShowTop] = useState(false);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        setProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
        setShowTop(window.scrollY > 420);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    onScroll();
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (raf) cancelAnimationFrame(raf); };
  }, []);
  return (
    <>
      <div aria-hidden="true" style={{ position: 'fixed', top: 0, left: 0, right: 0, height: 2, zIndex: 1400, background: 'var(--color-gold)', transformOrigin: 'left center', transform: `scaleX(${progress})`, opacity: progress > 0 ? 0.9 : 0 }} />
      {showTop && (
        <button type="button" aria-label="Back to top"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          style={{ position: 'fixed', bottom: 84, insetInlineEnd: 20, zIndex: 110, width: 44, height: 44, borderRadius: '50%', border: '1px solid var(--color-border)', background: 'var(--color-surface)', color: 'var(--color-text)', cursor: 'pointer', boxShadow: 'var(--shadow-soft)' }}>
          ↑
        </button>
      )}
    </>
  );
}

const LEAF_COLORS = ['#c9a96e', '#8c9674', '#b5a48b'] as const;

function DelicateLeafSvg({ variant, color }: { variant: number; color: string }) {
  if (variant % 3 === 0) {
    return (
      <svg width="18" height="24" viewBox="0 0 18 24" fill="none" aria-hidden="true">
        <path
          d="M9 1C5 5.5 3.5 11.5 9 20.5C14.5 11.5 13 5.5 9 1Z"
          fill={color}
          fillOpacity="0.16"
          stroke={color}
          strokeWidth="1.15"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M9 4V23" stroke={color} strokeWidth="1" strokeLinecap="round" />
      </svg>
    );
  }
  if (variant % 3 === 1) {
    return (
      <svg width="20" height="22" viewBox="0 0 20 22" fill="none" aria-hidden="true">
        <path
          d="M16.5 2.5C9.5 3 4.5 8 3.5 16.5C11.5 15.5 16 10.5 16.5 2.5Z"
          fill={color}
          fillOpacity="0.15"
          stroke={color}
          strokeWidth="1.15"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M15 4L2 20" stroke={color} strokeWidth="1" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width="16" height="24" viewBox="0 0 16 24" fill="none" aria-hidden="true">
      <path
        d="M8 1.5C4.5 6.5 4.2 13 8 19.5C11.8 13 11.5 6.5 8 1.5Z"
        fill={color}
        fillOpacity="0.14"
        stroke={color}
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M8 5V22.5M8 10L5.8 7.8M8 13.5L10.2 11.3" stroke={color} strokeWidth="0.95" strokeLinecap="round" />
    </svg>
  );
}

export function SeasonalLayer({ enabled, icons }: { enabled?: boolean; icons?: string[] }) {
  if (!enabled || !icons?.length) return null;
  return (
    <div aria-hidden="true" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 1, overflow: 'hidden' }}>
      {Array.from({ length: 12 }, (_, i) => (
        <span
          key={i}
          className="seasonal-floating-icon"
          style={{
            position: 'absolute',
            top: -50,
            left: `${(i * 39 + 5) % 94}%`,
            lineHeight: 0,
            willChange: 'transform, opacity',
            animationName: i % 2 === 0 ? 'nisa-float-a' : 'nisa-float-b',
            animationTimingFunction: 'linear',
            animationDelay: `${i * 0.65}s`,
            animationDuration: `${15 + (i % 5) * 2.5}s`,
            animationIterationCount: 'infinite',
          }}
        >
          <DelicateLeafSvg variant={i} color={LEAF_COLORS[i % LEAF_COLORS.length]} />
        </span>
      ))}
      <style>{`
        @keyframes nisa-float-a {
          0% { transform: translate3d(0, -8vh, 0) rotate(-12deg) scale(.9); opacity: 0; }
          8% { transform: translate3d(8px, 4vh, 0) rotate(6deg) scale(1); opacity: .38; }
          28% { transform: translate3d(-12px, 28vh, 0) rotate(-16deg) scale(1.02); opacity: .52; }
          52% { transform: translate3d(14px, 55vh, 0) rotate(14deg) scale(.96); opacity: .52; }
          76% { transform: translate3d(-9px, 82vh, 0) rotate(-10deg) scale(1); opacity: .4; }
          94% { transform: translate3d(6px, 102vh, 0) rotate(8deg) scale(.94); opacity: .18; }
          100% { transform: translate3d(-2px, 108vh, 0) rotate(-4deg) scale(.9); opacity: 0; }
        }
        @keyframes nisa-float-b {
          0% { transform: translate3d(0, -6vh, 0) rotate(10deg) scale(.92); opacity: 0; }
          10% { transform: translate3d(-7px, 6vh, 0) rotate(-8deg) scale(1); opacity: .4; }
          32% { transform: translate3d(12px, 32vh, 0) rotate(16deg) scale(.96); opacity: .5; }
          56% { transform: translate3d(-14px, 58vh, 0) rotate(-14deg) scale(1.02); opacity: .5; }
          78% { transform: translate3d(9px, 85vh, 0) rotate(10deg) scale(.98); opacity: .35; }
          96% { transform: translate3d(-5px, 104vh, 0) rotate(-6deg) scale(.94); opacity: .14; }
          100% { transform: translate3d(2px, 110vh, 0) rotate(4deg) scale(.9); opacity: 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .seasonal-floating-icon { animation-duration: 36s !important; }
        }
      `}</style>
    </div>
  );
}
