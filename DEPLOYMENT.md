# Deploy Nisa with the custom domain and Google sign-in

This guide uses the existing GitHub Actions workflow and **Podman**, not Docker Compose. The workflow builds the Dockerfile, publishes an image to GHCR, and deploys the app and Caddy to the host. Point `nisamodestwear.com`, `www.nisamodestwear.com`, and `nisamodestwear.duckdns.org` to `104.168.6.232`. Caddy serves all three and obtains certificates for them. The apex and www DNS changes were observed in Namecheap, but verify public resolution before deploying.

## 1. Prepare the host

Connect to the host with SSH using the account that will run the deployment. It needs Podman, curl, Python 3, permission to create `/opt/nisa`, and the ability to bind ports 80 and 443. The same account must run the setup and GitHub Actions deployment: Podman volumes are scoped to that account. The firewall and hosting provider must allow inbound TCP ports 80 and 443; ensure no other service already uses them. Caddy obtains and renews a certificate once DNS and ports are reachable.

Run this block on the **server**. It preserves unrelated environment settings and existing session secrets. It does not move any existing database or uploads.

```bash
set -eu
command -v podman >/dev/null && command -v curl >/dev/null && command -v python3 >/dev/null
mkdir -p /opt/nisa
umask 077
python3 - <<'PY'
from pathlib import Path
import secrets

path = Path('/opt/nisa/.env')
lines = path.read_text().splitlines() if path.exists() else []
values = {
    'GOOGLE_CLIENT_ID': '692266626858-h8ea12kithc42b6hlp8tuk2pk72mvb8b.apps.googleusercontent.com',
    'GOOGLE_SIGN_IN_ORIGINS': 'https://nisamodestwear.com,https://www.nisamodestwear.com,https://nisamodestwear.duckdns.org',
    'STOREFRONT_URL': 'https://nisamodestwear.com',
}
for key in ('CUSTOMER_SESSION_SECRET', 'ADMIN_SESSION_SECRET'):
    if not any(line.startswith(key + '=') and line.split('=', 1)[1].strip() for line in lines):
        values[key] = secrets.token_hex(32)
lines = [line for line in lines if not any(line.startswith(key + '=') for key in values)]
lines.extend(f'{key}={value}' for key, value in values.items())
path.write_text('\n'.join(lines) + '\n')
path.chmod(0o600)
PY
podman volume exists nisa-data || podman volume create nisa-data >/dev/null
podman volume exists nisa-uploads || podman volume create nisa-uploads >/dev/null
echo 'Host configuration prepared. Configure GitHub secrets and run the workflow next.'
```

If an earlier deployment uses a different Podman account, data directory, or volumes, migrate its SQLite database and uploads into these volumes before deploying. Back up the database and uploads first; otherwise the new app can start with an empty store. Do not replace existing session secrets unnecessarily, as doing so invalidates sessions.

Register `https://nisamodestwear.com` and `https://www.nisamodestwear.com` as authorized JavaScript origins for the existing Google OAuth web client, keeping the DuckDNS origin if it is still used. Changing the server environment alone does not change the Google Cloud configuration. Do not expose session secrets when inspecting the environment.

## 2. Configure GitHub Actions

In the repository, open **Settings → Environments → DEPLOY_HOST**, or use repository-level **Settings → Secrets and variables → Actions**. Add `DEPLOY_HOST` (`104.168.6.232`), `DEPLOY_USER` (the host account used above), and `DEPLOY_SSH_KEY` (its private deployment key). Optionally set `DEPLOY_PORT` and `DEPLOY_PATH`; their defaults are `22` and `/opt/nisa`. The SSH public key must already be authorized on the host. If you change `DEPLOY_PATH`, place the `.env` there instead.

Push these changes to `main` or run **Actions → Deploy → Run workflow** after the changes reach the branch. The workflow uses GHCR and deploys by immutable image digest. The deploy account must be able to bind privileged ports and run containers that persist after logout; rootless Podman may require host-specific configuration such as lingering and permission to bind ports 80/443. Check any existing service on those ports before deploying.

## 3. Verify

Open [the storefront](https://nisamodestwear.com/en) and [the www address](https://www.nisamodestwear.com/en), then verify the temporary DuckDNS address and try **Sign in with Google** using a permitted test account. Check the current Google Auth Platform publishing status and test-user list in [OAuth audience settings](https://console.cloud.google.com/auth/audience?project=cosmic-tenure-516516-r4). Changes to Google origins can take time to propagate.

If HTTPS is unavailable, inspect the **Deploy** workflow logs and, on the server, `podman logs nisa-caddy` and `podman logs nisa-app`. Confirm DNS points to the server and ports 80 and 443 are reachable. Do not disable certificate checks. Database and uploads are stored in `nisa-data` and `nisa-uploads`; back them up regularly.

## Performance verification

The deployment workflow fails if the public edge alias is not cacheable or if the first responsive product image is not a small WebP. Reproduce the checks from any machine:

```bash
base=https://nisamodestwear.com
bucket=$(date +%s)
curl -fsS "$base/api/health"
curl -sSI "$base/api-edge/store/home.js?_b=$bucket" | grep -iE 'cache-control|x-edge-cache'
img=$(curl -fsS "$base/api-edge/store/home.js?_b=$bucket" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const h=JSON.parse(s).data.home;const u=[];const w=v=>{if(typeof v==="string"&&v.startsWith("/uploads/products/")&&/\?w=800$/.test(v))u.push(v);else if(Array.isArray(v))v.forEach(w);else if(v&&typeof v==="object")Object.values(v).forEach(w)};w(h);console.log(u[0]||"")})')
curl -sSI "$base$img" | grep -iE 'content-length|content-type|cache-control'
```

Expect `cache-control: public`, `x-edge-cache: alias`, `content-type: image/webp` and a `content-length` well under 200 KB.

What is automatic versus what needs a dashboard or a live network:

* **Automatic:** build, typecheck, tests, asset budgets, immutable/edge cache headers, the `/api-edge` alias, responsive image URLs and variants, viewport-aware lazy loading, container deploy and the post-deploy edge smoke test.
* **Human/dashboard:** the optional Cloudflare Cache Rule for navigation HTML (see README) and any future DNS/zone changes.
* **Live from-Egypt measurement:** run a real trace from an Egyptian network (Chrome DevTools or `curl`) for transfer speed; the GitHub runner cannot measure Egypt RTT.

