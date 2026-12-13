# React Migration Parity Checklist

Branch: `feat/react-storefront-migration` · Source of truth: Angular bundle in
`public/` (main-7B2C8OWX.js route table) + live server contracts in
`server/reference-storefront.mjs` / `server/customer-auth.mjs` etc.
Merge gate: every row implemented + verified.

## Routes (/{:lang=en|ar}/...), exact from bundle route table

- [ ] `/` → redirect `en` (pathMatch full). Root `/reset-password`, `/verify-email` → redirect components (legacy email links).
- [ ] `:lang` parent (guard sets locale), children:
  - [ ] `coming-soon` (guard: settings mode), `under-construction`, `store-not-found`, `not-found`
  - [ ] `checkout` (single page; sections contact/delivery/shipping/payment/billing, saved-address picker when logged in)
  - [ ] `` (shell, guard) → home (resolver homeData), `catalog` (resolver catalogData, reruns on query change),
        `product/:id` (resolver productDetailData: by id, else slug lookup limit=1 + related), `cart` (full cart PAGE, not only drawer),
        `order-confirmation`, `track-order` (lookup by order id/phone — endpoint TBD Phase 0b), `contact` (form page),
        `feedback/:token` (loyalty feedback invite), `pricing` (guard: pricingPageEnabled, currently false server-side),
        `page`, `page/:slug`
  - [ ] `account` children: `` dashboard (guard auth), `login`/`register`/`verify-email`/`forgot-password`
        (guard: guest-only), `reset-password`, `orders`, `orders/:id`, `orders/:id/refund`, `profile`,
        `addresses`, `wishlist`, `loyalty` (all auth-guarded except wishlist)
  - [ ] `**` → not-found; top-level `**` → `en/not-found`
- [ ] Guards: `be`=auth required (redirect login w/ returnUrl), `$e`=guest only, `Qt`=store-open gate (comingSoon/underConstruction), `ho`=lang valid (en|ar else redirect en), `Jt`=mode pages, `Co`=pricing flag.
- [ ] Interceptor behavior: 401 on non-auth/profile APIs → clear session + redirect login (throttled 2s); auth/profile 401/403/0 → synthesize `{user:null}`.

## Storage (adopt Angular keys for continuity)

- [ ] `nisa_cart` (line key `productId__variantLabel normalized`, `nisa_cart_instructions`) — item shape needs Phase 0b extraction (price/originalPrice/maxStock snapshot fields).
- [ ] `nisa_wishlist` (guest array of product snapshots; member mode via server — see Server gaps)
- [ ] `nisa_locale` (en|ar; bundle) — React seeds from it on bare `/`, URL wins after
- [ ] `nisa_visitor` (analytics sessionId), `nisa_live_viewer_id` (viewers), `nisa_chat_session` + chat state key (extract Phase 0b)
- [ ] `nisa_cookie_consent_v1` legacy mirror (accepted|rejected; server cookie authoritative)
- [ ] `nisa.cache.storeHome.v1` / `nisa.cache.storeSettings.v1` {value,expiresAt} 300s; `nisa.version.snapshot.v1`,
      `nisa.version.reloadGuard.v1`, `nisa.version.bannerShownCount.v1`, `nisa.version.bannerGuestId.v1`
- [ ] `nisa_promo_dismissed` (local {id:ts}), `nisa_promo_session_dismissed` (session []), `nisa.meta.purchases.<pixelId>` last-100 order ids
- [ ] `sessionStorage nisa_last_order` (guest order-confirmation); `nisa.theme.v1` dark (bootstrap layer)

## API calls (bundle contract; base /api)

- [ ] Core: store/settings, store/home, store/version (+app-update-prompt), store/promotion, store/page/:slug,
      store/cookie-consent GET/PUT, categories, store/settings-media/:id, store/feedback-image/:id, store/promotion-image/:id
- [ ] Catalog: products (full filter contract), products/:idOrSlug?color=, /related, /filters/colors, /filters/sort
- [ ] Checkout: cities, shipping-methods, payment-methods, checkout/welcome-discount-preview, checkout/apply-discount, checkout POST
- [ ] Auth: auth/google-config.js (+store/runtime-config.js alias), auth/check-email|sign-in|sign-up|google-sign-in|
      verify-email|resend-verification|forgot-password|reset-password|sign-out, store/profile, account/loyalty
- [ ] Reviews: products/:id/feedback CRUD+summary+eligibility+upload-image
- [ ] Viewers: products/:id/viewers/heartbeat|leave; restock-notifications; contact; newsletter/subscribe
- [ ] AI: ai/settings, ai/chat, ai/poll/:id, ai/typing/:id, ai/end/:id, ai/media/:chatId/:messageId
- [ ] Analytics: analytics/ping (sanitized page, session format), logs/frontend-errors (verify bundle calls it)

## Server gaps discovered (bundle calls, local server lacks — parity requires building)

- [ ] `GET /api/orders` (account orders list) + order detail — bundle `getOrders()`; server has POST /api/orders only (legacy React) and POST /api/checkout. Checkout orders must be queryable by owner email/session for account pages.
- [ ] `account/orders/:id/reorder` POST, refund request flow (orders/:id/refund page; server refund admin exists — customer submit endpoint TBD)
- [ ] `account/wishlist` GET/POST/DELETE + `account/wishlist/merge` (member mode; bundle tolerates failure → local fallback — replicate tolerance, implement server endpoints for 1:1)
- [ ] `account/addresses` CRUD + `/:id/default` (saved addresses; checkout picker consumes them)
- [ ] `track-order` endpoint (order lookup — TBD Phase 0b: likely orders by id+phone; implement server-side if missing)

## Features

- [ ] Shell: announcement (backgroundColor), header (account btn, badges), sidebar (quickLinks sections, social normalization, comingSoon cats), footer (payment icons, quickLinks sections, newsletter gate), seasonal icons, loading indicator, app-update modal, cookie banner (REPROMPT_WHEN_REJECTED=false; legacy local mirror)
- [ ] Home: hero enabled/video/mobile/ctaUrl, collections hover media, promoBanner+products rail, productsBanner (settings) surface, limits/flags, feedback rail
- [ ] Catalog: server filters incl. color chips/counts, price, rating, sort labels; comingSoon cats; pager only if totalPages>1
- [ ] Product: gallery per color + mobile + video + zoom, ?color= refetch, variant-required toasts, qty, related, viewers, restock, reviews section, size guide (source TBD), stock thresholds, quick-view shares logic
- [ ] Cart page + drawer, free-shipping progress, special instructions persisted
- [ ] Checkout: saved addresses, billing-same-as-shipping, newsletter opt-in, discount/welcome/loyalty precedence, InstaPay, order-confirmation (logged-in → account/orders/:id; guest → sessionStorage + confirmation page), track-order
- [ ] Auth/account: check-email branching, Google GSI, verify/reset token pages, profile, addresses CRUD, loyalty (balance/ledger/coupons/referral), orders+detail+refund+reorder, wishlist guest/member modes + merge on login
- [ ] Chat: greeting/suggested, productCards, instaPayCta, human handoff polling/typing/end, persisted session+state
- [ ] Promo modal: delay/deadline/frequency (once 1-day rule bug-compatible: `frequency!=='once' && elapsed>=1day` shows again), focus trap, CTA
- [ ] SEO/meta per route + JSON-LD, OG defaults in index.html; coming-soon/under-construction/store-not-found/not-found pages; pricing page (flag-gated)
- [ ] Bootstrap extras: dark toggle, starfield, scroll progress, gated scroll-top, title hairlines, star bursts, missing-variant toasts (native copy), eager images (no lazy anywhere)
- [ ] Fonts: Noto Sans/Arabic (Google link), Palisade/Vonique woff2 preloads + @font-face

## Cutover

- [ ] index.html → Vite React shell; delete bundle/scripts; budgets+tests rewritten; SW shim kept one cycle
