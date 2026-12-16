# Nisa Design System

Reverse-engineered from the source styles (`src/styles/tokens.css`, `src/styles/global.css`,
`src/styles/admin.css` and the per-feature admin sheets). This is the reference for anyone touching
the UI: use the tokens, don't hard-code hex values.

There are **two surfaces sharing one brand language**:

| Surface | Feel | Entry |
| --- | --- | --- |
| **Storefront** | Warm, editorial, modest-fashion | `index.html` → `src/main.tsx` |
| **Admin** | Cool, dense, SaaS dashboard | `admin.html` → `src/admin-main.tsx` |

---

## 1. Brand & concept

Nisa is a modest-wear storefront with an Arabic-first, bilingual (EN/AR) audience. The look is
quiet and editorial: a warm cream canvas, navy ink, hairline borders, sharp image-led product
cards, generous whitespace, and a serif italic reserved for editorial moments. Color is used
sparingly — sale red, gold stars, and the navy primary are the only accents in the storefront.
The admin deliberately reads as a *tool*: cool gray canvas, blue actions, dark navy sidebar.

---

## 2. Color

### 2.1 Storefront tokens (light)

Defined in `:root` (`tokens.css`). The `--site-main-*` layer is the raw brand palette; the
`--color-*` layer is what components consume.

```css
--site-main-primary:      #204566  /* navy ink — text, borders, primary actions */
--site-main-accent:       #1a3a57  /* deeper navy — hover/active */
--site-main-text:         #204566
--site-main-muted:        #1a3a57
--site-main-bg:           #fffaf0  /* warm cream canvas */
--site-main-bg-soft:      #fffaf0
--site-main-surface:      #ffffff
--site-main-border:       #d6e0ea  /* hairline blue-gray */
--site-main-surface-tint: #edf3f9  /* hover wash */
```

Semantic aliases:

```css
--color-primary:   var(--site-main-primary)   /* #204566 */
--color-accent:    var(--site-main-accent)    /* #1a3a57 */
--color-text:      var(--site-main-text)
--color-text-muted:var(--site-main-muted)
--color-bg:        var(--site-main-bg)        /* #fffaf0 */
--color-surface:   var(--site-main-surface)   /* #ffffff */
--color-border:    var(--site-main-border)    /* #d6e0ea */
--color-surface-tint: var(--site-main-surface-tint) /* #edf3f9 */
--color-sale:      #c4384a   /* sale price, discount badge, wishlist filled */
--color-success:   #0a7c42
--color-gold:      #c9a34f   /* testimonial stars, scroll progress */
--color-neutral-text:  #212121
--color-neutral-muted: #6e7781
```

Cream `#fffaf0` is the recurring "on-dark" ink color (button text on navy, hero copy) — treat it as
the inverse of the primary, not as white.

### 2.2 Storefront dark theme

Toggled by `data-nisa-theme="dark"` on `<html>` (persisted in `localStorage` key `nisa.theme.v1`,
applied pre-paint by an inline script in `index.html`). It re-maps the same `--color-*` names, so
components need no dark-specific rules.

```css
html[data-nisa-theme='dark'] {
  color-scheme: dark;
  --color-primary: #b9d6f2;  --color-accent: #d0e3f5;
  --color-bg: #0f1722;       --color-surface: #182536;
  --color-surface-tint: #1d2c40; --color-border: #2a3b52;
  --color-text: #e8eef5;     --color-text-muted: #9fb0c3;
  --color-neutral-text: #e8eef5; --color-neutral-muted: #9fb0c3;
}
```

Rule: dark mode **inverts roles** (primary becomes pale blue) rather than just darkening the
background. Never assume `--color-primary` is dark.

### 2.3 Admin palette

Cool, slate-based, independent of the storefront tokens (`admin.css`).

```css
--admin-blue:  #2563eb   /* actions, links, active nav */
--admin-muted: #667588   /* secondary text */

/* canvas & text */
background #f6f7f9   color #111827
/* sidebar */
linear-gradient(150deg, #111827, #1c293b)   text #a4b2c5   dividers #ffffff12
/* borders */
#e2e8f0 (default)  #e6ecf2 (table rows)  #f1f5f9 (soft)
/* status tints */
info    #edf4ff / #294f8a
success #dcfce7 / #176044
warning #fef3c7 / #92400e
danger  #fee2e2 / #992b2b
```

Admin status pills (`.admin-pill.*`): default blue, `sale/cancelled/rejected` red,
`pending` amber, `confirmed/approved` blue, `shipped/processing` indigo, `delivered/active` green,
`refunded` slate.

---

## 3. Typography

### 3.1 Families

```css
--font-heading:   'Noto Sans', 'Cairo', system-ui, sans-serif;
--font-body:      'Noto Sans', 'Cairo', system-ui, sans-serif;
--font-arabic:    'Cairo', system-ui, sans-serif;
--font-editorial: 'Cormorant Garamond', Georgia, serif;  /* promo titles, "more" cards */
```

Also `@font-face 'Palisade'` (`/fonts/Palisade.woff2`) for display use. Under `[lang='ar']` /
`[dir='rtl']` **all three** font variables are remapped to `--font-arabic`, so Arabic copy renders in
Cairo everywhere. The admin uses plain `system-ui, sans-serif` (no webfonts loaded in `admin.html`).

### 3.2 Storefront scale

| Role | Size | Weight | Notes |
| --- | --- | --- | --- |
| Hero title | `clamp(2.25rem, 5.5vw, 4.1rem)` | 400 | line-height 1.08, cream on image |
| Promo banner title | `clamp(2rem, 4.5vw, 3.3rem)` | 400 | editorial serif, italic |
| Section title | `clamp(1.35rem, 2.3vw, 1.85rem)` | 400 | home overrides to `clamp(2rem,3vw,3rem)` |
| Product detail title | 28px | 500 | |
| Collection heading | `clamp(1.15rem, 1.8vw, 1.55rem)` | 400 | |
| Product name | 0.92rem | 500 | |
| Price | 0.88rem | 600 | sale variant in `--color-sale` |
| Category / kicker | 0.7–0.72rem | 600 | uppercase, `letter-spacing` .08–.14em |
| Button | 0.78rem | 600 | uppercase, `letter-spacing` .1em |
| Body / copy | 0.88–0.95rem | 300–400 | |

Editorial voice = large, light weight, tight leading. Product/utility voice = small caps labels and
600-weight numerals.

### 3.3 Admin scale

Base `14px/1.4 system-ui`. Page titles 24px/750, nav 16px/500, group headings 12px/700 uppercase
with `letter-spacing: .1em`, table headers 11.5–12px/700 uppercase, KPI values 26px/700.

---

## 4. Layout & spacing

### 4.1 Storefront

```css
--section-pad-x: clamp(1rem, 4vw, 3.5rem);   /* horizontal gutter for sections */
```

- Content container: `max-width: 1380px` (`.container`).
- Wide sections/header: `max-width: 1520px`.
- Header: sticky, 72px tall, 3-column grid `1fr auto 1fr` (menu/theme · logo · actions).
- Announcement bar: 36px marquee.
- Grids: products `repeat(4,…)` → 3 (≤1024) → 2 (≤720); collections 4 → 2 (≤1024).
- Slider items: 25% → 33.3% (≤1024) → 50% (≤768) → 70% (≤480); home sliders 3-up → 2-up → 1-up.
- Section padding: 60px desktop / 40px mobile.

### 4.2 Admin

- Shell: CSS grid, sidebar 320px (`--admin-sidebar-width`) when open; collapses to a fixed drawer
  with scrim under 760px.
- Main gutters: `clamp(16px, 2.5vw, 34px)`; topbar min-height 135px.
- Standard card grid breakpoints: 950px, 760px, 640px.

---

## 5. Shape, borders & elevation

- **Storefront is mostly square**: product media and thumbs use 4px radius, badges/buttons are
  pills (`999px`), and the base `.btn` is sharp (0 radius). Pills (`cat-pill`, `kicker-pill`,
  `theme-toggle`, newsletter input, product-detail CTA, auth `.btn`) are fully rounded.
- **Hairline borders everywhere**: 1px `--color-border`. Cards are defined by border + whitespace,
  not heavy fills.
- **Admin is rounder**: 6–10px controls, 9px nav items, 12–16px cards, 999px chips/pills, 15–21px dialogs.

Shadows (used sparingly):

```css
--shadow-soft: 0 2px 10px rgba(0,0,0,0.08);
--shadow-card: 0 8px 24px rgba(26,58,87,0.08);   /* navy-tinted */
```

Admin equivalents are per-component: `0 3px 12px #0f172a0c` (cards), `0 10px 25px #0f172a1f` (popovers),
`0 24px 80px #10271a38` (dialogs).

---

## 6. Motion

```css
--transition-smooth: cubic-bezier(0.16, 1, 0.3, 1);   /* the house easing */
```

- Hover transitions 0.15–0.25s; image swaps 0.45–0.6s; hero cross-fade 0.8s opacity / 1.2s transform.
- Signature moves: hero button float (`hero-float` 2.6s), marquee (26s linear, pauses on hover),
  product image cross-fade, card hover scale 1.04–1.05.
- Respect `prefers-reduced-motion` (seasonal layer slows to 36s; keep new animations gated too).
- `scroll-behavior: smooth` on `html`; sliders use `scroll-snap-type: x mandatory`.

---

## 7. Components

### Storefront
- **Buttons** `.btn` (outline navy, uppercase, sharp) / `.btn-primary` (navy fill, hover→accent).
- **Icon buttons** `.icon-btn` 40px circle, transparent → `--color-surface-tint` on hover; count
  badge `.badge-count` navy pill.
- **Product card** `.product-card`: 3:4 media, hover second image, sale badge top-left, wishlist
  top-right, quick-add slides up on hover (always visible on touch via `@media (hover:none)`),
  swatch dots, size chips, price row (sale + struck original).
- **Chips/pills** `.cat-pill` (active = navy fill), `.kicker-pill`, `.admin-chip` (admin).
- **Drawers** `.sidebar-drawer` 360px / `.cart-drawer` 420px, fixed, bordered, z-index 200 over
  `.backdrop` (190).
- **Modal** `.product-modal` `min(920px,100%)`, 2-column → 1 under 768px; overlay z-index 250.
- **Toast** bottom-center navy pill, z-index 300.

### Admin
- **Shell** `.admin-shell` / `.admin-sidebar` / `.admin-main` / `.admin-topbar`.
- **Nav** `.admin-nav-btn` with active left-bar (`::before` 4px blue), collapsible `.admin-subnav`.
- **Cards** `.admin-card` (white, 1px `#e3e7ee`, 14px radius).
- **Tables** `.admin-table` (uppercase headers on `#f9fbfd`, row dividers `#e6ecf2`).
- **Controls** `.admin-input/.admin-select/.admin-textarea` (6px radius, `#d6e0ea` border),
  `.admin-btn` (blue → `#111827` on hover), `-outline`, `-danger`.
- **Dialogs** native `<dialog>` with `::backdrop` blur, e.g. `.promo-admin-dialog`, `.ai-chat-dialog`.

---

## 8. Internationalization & RTL

- Bilingual EN/AR; `<html lang dir>` swapped at runtime. All spacing uses logical properties
  (`margin-inline`, `inset-inline-start`, `padding-block`) so it mirrors automatically.
- In RTL: fonts collapse to Cairo (see §3.1), marquee reverses (`marquee-rtl`), drawers flip sides.
- Never use `left`/`right` for layout in new code; use logical equivalents.

---

## 9. Accessibility

- Aim for AA contrast: navy on cream and cream on navy both pass; muted `#6e7781` is for
  secondary text only.
- Interactive elements carry `aria-label` / `aria-pressed` / `aria-expanded` (theme toggle,
  wishlist, language, nav). Keep this up for new controls.
- Dialogs use `role="dialog"` + `aria-modal` (or native `<dialog>`), and focus is moved in.
- Always honor `prefers-reduced-motion`.

---

## 10. Rules of thumb

1. **Use tokens, not hex.** `var(--color-primary)`, not `#204566` (except inside a token definition).
2. **Cream is ink, white is surface.** Don't use `#fff` as text on navy.
3. **Navy is the only storefront accent** (plus sale red, gold stars). Don't introduce new hues.
4. **Borders over shadows** in the storefront; shadows over borders in the admin.
5. **Square for imagery, pill for chips/actions, sharp for the base button.**
6. **Uppercase + letter-spacing for labels**, sentence case for prose.
7. **Logical CSS properties only** so Arabic keeps working.
8. **Editorial serif is a garnish** — promo titles and "view more" cards, not body copy.
