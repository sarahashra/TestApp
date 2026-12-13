# Nisa Modest Wear — Storefront, Admin Panel & Backend

The public storefront now uses the original versioned Nisa frontend captured from `https://www.nisamodestwear.com/en` on 27 November 2026, including its components, styles, fonts, animations, responsive layouts and English/Arabic routes. The existing React administration panel remains at `/admin`.

The original compiled frontend is in `public/main-QVJBXEMY.js`, `public/chunk-*.js` and `public/styles-KD5V44Q4.css`. `server/reference-storefront.mjs` adapts its public API contracts to the local database. The 36-product catalog, galleries, reviews, store policies and checkout options are captured in `server/data/reference-snapshot.json`; images and fonts are served locally. The original Angular source project is not included in the public deployment, so these storefront assets are compiled distributions, not editable Angular source files.

## Performance & edge delivery

Production traffic is fronted by Cloudflare, and the origin stays on the 1 vCPU host. The hot path is kept off Node:

* Public storefront reads go through `/api-edge/<path>.js?_b=<2-minute bucket>` (see `public/storefront-bootstrap.js`). Cloudflare caches `.js` responses by default, so home/catalog/category/product JSON is served from the edge; the time bucket bounds staleness to two minutes without manual purges. `server/edge-cache.mjs` rewrites the alias back to the real `/api/...` route and only allows an explicit allowlist of public cacheable paths (admin, auth, account, profile, cookie-consent and promotion paths are refused).
* Storefront API responses point at pre-generated WebP variants: `?w=800` for products/collections on desktop and `?w=400` for mobile card views, `?w=1024`/`?w=640` for hero/promo, and `?w=400` for feedback. Product detail galleries keep `?w=800` so zoomed photos stay sharp. `server/responsive-uploads.mjs` serves the matching file, which takes a typical product image from ~400–500 KB down to ~60 KB (800w) or ~17 KB (400w).
* Images keep native lazy loading; only images near the viewport are promoted to eager/high priority. The hero image is preloaded at its exact responsive URL.
* Hashed JS/CSS/fonts are cached immutably and HTML is revalidated. The server sets these headers and `public/_headers` mirrors them for Netlify/Cloudflare Pages.

Run exactly what CI runs:

```bash
npm run verify          # typecheck, tests, build, asset budgets
```

To regenerate responsive variants after adding catalog images (requires ImageMagick):

```bash
node scripts/generate-responsive-assets.mjs
```

Optional Cloudflare dashboard step for navigation HTML: create a Cache Rule for `http.request.uri.path matches "^/(en|ar)(/|$)|^/$"` with **Eligible for cache**, Edge TTL 5 minutes, Browser TTL 0. Public API JSON is already edge-cached by the alias, so a `/api/*` rule is not required.


## Local Development

```bash
npm install
npm run dev
```

* Storefront: `http://127.0.0.1:5173/en` (Arabic: `/ar`)
* Admin Panel: `http://localhost:5173/admin` (default credentials: `admin@nisamodestwear.local` / `nisa-admin-2026`)
* Express API: `http://localhost:8081/api/health`

If needed, set `NISA_API_PORT` in `.env`; both the API server and Vite proxy use this port. The default is `8081`.

Guest browsing, product variants, search/filtering, wishlist, shopping bag, newsletter subscriptions and cash-on-delivery orders use local data. Customer email/password accounts are stored locally with scrypt password hashes and require an email provider for verification and password reset. Google sign-in and AI chat also require their own service integration; the original site's customer database and private service credentials are not copied. Production Google Analytics/Meta tracking IDs are removed, and the original service worker is disabled to prevent it caching a different deployment.

Validation:

```bash
node --test tests/reference-storefront.test.mjs
npm run build
npm run check:budgets
```

To refresh public catalog data and assets without resetting the database:

```bash
node scripts/capture-store-data.mjs
```

`scripts/import-reference.mjs` imports the pinned public frontend assets; `scripts/prepare-reference.mjs` prepares its independent entry point and same-origin API transport. The captured reference HTML and original asset checksum manifest are in `output/reference/`. Run `node scripts/sync-reference-data.mjs` only when you intend to replace local product/settings/feedback values with the captured reference; it preserves orders and subscribers.

The older collector is retained for the original React storefront data format:

```bash
npm run collect
```

## Customer email/password accounts

Set `CUSTOMER_SESSION_SECRET` to a random secret of at least 32 characters and configure either SMTP or Resend for verification and password-reset emails. `npm run dev` defaults `STOREFRONT_URL` to `http://127.0.0.1:5173`; set it explicitly if using another local host or port. Production must set `STOREFRONT_URL` to its public storefront origin. Email signup, verification, sign-in, verification resend, and password reset use the storefront's existing account pages. Verification links expire after 24 hours; password reset links expire after one hour. Passwords must be at least 6 characters and are never stored in plaintext.

For SMTP, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` (if required), `SMTP_PASS` (if required), and `SMTP_FROM`. `NOTIFICATION_FROM` may also be used as the sender. Alternatively, configure `RESEND_API_KEY` and `NEWSLETTER_FROM` (or `LOYALTY_FROM`) for Resend. Do not commit credentials or secrets.

The local API returns `503` for signup/sign-in/reset when `CUSTOMER_SESSION_SECRET` is missing or too short. Signup also requires a working email provider; configure one before creating customer accounts.

## Google Sign-In for customers

In Google Auth Platform, create a **Web application** OAuth client. Add the exact storefront origins under **Authorized JavaScript origins**. For a local server on port 5187, Google recommends adding both `http://localhost` and `http://localhost:5187`. Open the site at `http://localhost:5187` and add your HTTPS storefront domain separately for production. Use origins without page paths.

Set these variables in a local `.env` file or in the Vercel project's environment:

| Variable | Value |
| --- | --- |
| `GOOGLE_CLIENT_ID` | The Web application client ID ending in `.apps.googleusercontent.com`. |
| `GOOGLE_SIGN_IN_ORIGINS` | Comma-separated origins registered for this client, such as `http://localhost:5187`. |
| `CUSTOMER_SESSION_SECRET` | A random secret of at least 32 characters, also used to sign customer sessions. |

Restart the local server or redeploy. The Google button is enabled on matching origins. The server verifies Google's ID token and issues the same secure customer session cookie used for email/password accounts. Account services such as saved addresses require separate integrations.

## Newsletter announcements

Loyalty reward emails reuse `RESEND_API_KEY` and the verified `NEWSLETTER_FROM` sender. Set `LOYALTY_FROM` to use a separate verified sender. Referrals use Google sign-in with the customer's referral link and award points after the referred customer's first delivered order.

Set `RESEND_API_KEY`, `NEWSLETTER_FROM` with a verified sender, and `STOREFRONT_URL` with the public HTTPS storefront URL. Set `NEWSLETTER_UNSUBSCRIBE_SECRET` to a stable secret so existing unsubscribe links remain valid when the provider key is rotated. In **Admin → Subscribers**, open **Send announcement** and review the recipient count before confirming.

## Meta Pixel for storefront ads

Open **Admin → Settings → Meta Pixel**, enter the Nisa Pixel ID from Meta Events Manager, and save. Clear the field and save to disable tracking. The storefront reads changes on the next full page load. The optional `META_PIXEL_ID` environment variable serves as the initial value until an admin saves a value. Use a separate test Pixel for demos.

After consent, the storefront sends PageView, ViewContent, AddToCart, InitiateCheckout, and Purchase. Purchase uses the confirmed order total in EGP and the order ID to suppress repeat events on a confirmation-page refresh. Validate the account's Pixel in Meta Events Manager under Test Events before using Purchase as an ad optimization event. These events are sent by the browser.

## Deploying to Vercel

Import the repository into Vercel. The configuration uses Vite, Node.js 22, and `npm run build`. Vercel serves the English and Arabic storefronts and `/admin` from `dist`. Requests under `/api` run in a Node.js function.

Connect a managed PostgreSQL database, such as Neon, and set these variables in the Vercel project before deploying.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | The provider's pooled PostgreSQL connection string with TLS enabled. The database user needs permission to create the initial table. |
| `ADMIN_EMAIL` | The deployed admin login email. |
| `ADMIN_PASSWORD` | A new admin password with at least 12 characters. |
| `ADMIN_SESSION_SECRET` | A random secret with at least 32 characters. |

Use a separate database for Preview deployments. The API creates and seeds its state table on first use from the checked-in catalog snapshot. Orders, stock changes, subscriptions, and admin edits persist in PostgreSQL across invocations and deployments. Existing local SQLite orders and admin changes require a separate migration.

After deployment, check `/api/health`, `/en/catalog`, `/ar/catalog`, and `/admin`.

## Deploying to Netlify

This project is pre-configured via `netlify.toml`, `public/_redirects`, and `netlify/functions/api.mjs`:

1. **Git Deploy (Recommended):** Push this folder to GitHub/GitLab/Bitbucket and import it in Netlify. Build command (`npm run build`), publish directory (`dist`), and functions directory (`netlify/functions`) are detected automatically from `netlify.toml`.
2. **Netlify CLI Deploy:**
   ```bash
   npx netlify-cli login
   npx netlify-cli deploy --build --prod
   ```

> **Note on Netlify serverless persistence:** Locally (`npm run dev` / `npm start`), data is stored persistently in SQLite (`server/data/nisa.db`). On Netlify Functions, the API uses `server/memory-store.mjs` seeded from `server/data/collected-snapshot.json` and writes mutations to `/tmp/nisa-netlify-store.json` (which persists across warm function invocations and resets on cold starts). For durable cloud database writes across cold starts, swap `createMemoryStore()` in `netlify/functions/api.mjs` for an external database such as Turso/LibSQL or Neon Postgres.
"# TestApp" 
"# fff" 
"# fff" 
"# asrah" 
"# tetsjh" 
"# tetsjh" 
"# fff" 
"# nisa-modest-wear" 
