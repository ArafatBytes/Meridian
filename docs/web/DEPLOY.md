# Deploying the Meridian web app

The web app is static files (`expo export -p web`) served by the Caddy that already
runs on the Contabo host. It talks to the same API and Supabase project as the
Android app. Nothing here touches the running containers except two env vars on the
API (step 3) and, once, a database migration (step 4).

## 0. What gets deployed

| Piece | Where |
|---|---|
| Static site | `/opt/meridian/web/releases/<stamp>-<sha>/`, `current` symlink points at the live one |
| Caddy site block | `deploy/web/Caddyfile.site`, appended to `/etc/caddy/Caddyfile` |
| Deploy script | `deploy/web/deploy.sh` (build, brotli/gzip copies, upload, symlink swap, health check) |
| Brotli/gzip step | `frontend/scripts/web/postexport.mjs` (run by `deploy.sh`) |

## 1. DNS

Pick a host name and point an `A` record at the VPS (`169.58.64.97`). The API already
uses `meridian-backend.duckdns.org`; a second DuckDNS name is fine, e.g.
`meridian-web.duckdns.org`. Caddy gets the TLS certificate by itself on first request
(ports 80 and 443 are already open).

Browsers only allow geolocation, camera, microphone, the service worker and web push
on HTTPS, so there is no useful HTTP-only deployment.

## 2. Caddy site block

On the server, as root:

```bash
cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak-before-meridian-web
sed 's/{\$WEB_DOMAIN}/meridian-web.duckdns.org/' Caddyfile.site >> /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile
systemctl reload caddy      # reload, not restart: the API block keeps serving
```

Notes:

- The block contains `{$API_ORIGIN:https://meridian-backend.duckdns.org}` (used in the
  Content-Security-Policy). With the default it needs no env var; set `API_ORIGIN` in
  Caddy's environment only if the API moves.
- `file_server { precompressed br gzip }` serves the `.br`/`.gz` files that
  `postexport.mjs` writes next to each bundle (about 20% smaller than gzip).
- `deploy/web/Caddyfile.site` was checked on a Windows dev machine without Caddy, so
  `caddy validate` on the server is the real syntax check. If it complains about a
  header line, the CSP value is the only long one.

## 3. Backend env vars

In the API's env file on the server (the one `docker-compose.contabo.yml` points at), then
`docker compose up -d api worker` to recreate the containers with it:

```bash
# Allow the web origin (no trailing slash, no path). Keep the existing entries.
ALLOWED_ORIGINS=<existing>,https://meridian-web.duckdns.org

# Web push (optional; without these the app works and the Alerts screen says push is off).
# Make the keypair once, anywhere pywebpush is installed:
#   vapid --gen            # writes private_key.pem and public_key.pem
#   vapid --applicationServerKey   # prints the public key, base64url
WEB_PUSH_VAPID_PRIVATE_KEY=<raw base64url private key, or a path to private_key.pem>
WEB_PUSH_VAPID_PUBLIC_KEY=<base64url public key>
WEB_PUSH_SUBJECT=mailto:you@example.com
```

Keep the private key out of git. The browser fetches the public key from the API, so
the web build has no VAPID variable. Never change the keypair after people have
subscribed: every existing subscription stops working.

## 4. Database migration

Web push needs one new table. Apply it **before** setting the `WEB_PUSH_*` vars:

```bash
python backend/scripts/migrate.py up
# or paste backend/migrations/versions/20261207120000__web_push_subscriptions.sql into the
# Supabase SQL editor, then:  python backend/scripts/migrate.py mark 20261207120000
```

It only creates `web_push_subscriptions` (RLS on, no policies: backend only). Safe to
re-run (`create table if not exists`).

## 5. Supabase settings

Dashboard, Authentication, URL Configuration:

- **Site URL**: `https://meridian-web.duckdns.org`
- **Redirect URLs**: add `https://meridian-web.duckdns.org/**`. Keep the existing
  Android scheme entry (`meridian://...`). Keep `http://localhost:8081/**` for dev only if
  wanted.

The client uses `detectSessionInUrl` on web, so email confirmation and password-reset
links land on the site root and sign the user in.

## 6. Build and ship

From the repo root on a machine with Node and the SSH key:

```bash
WEB_DOMAIN=meridian-web.duckdns.org ./deploy/web/deploy.sh
```

What it does: `expo export -p web` into `frontend/dist-web` (public `EXPO_PUBLIC_*`
values from `frontend/.env` are inlined; `EXPO_PUBLIC_API_BASE_URL` defaults to the
Contabo API), writes `.br`/`.gz` copies, uploads to a new release folder, swaps the
`current` symlink atomically, keeps the last 5 releases, and fetches the site once.

## 7. Check after deploy

- `https://<domain>/` shows the login screen; sign in; Home loads data.
- Hard-reload `/map`, `/reports`, `/profile/sms`: each opens that screen.
- DevTools, Application: service worker `activated`, manifest valid, icons load.
- DevTools, Console: no `Refused to ...` (Content-Security-Policy) errors. If a new
  third-party host is added to the app later (another tile server, an image CDN), it
  must be added to `img-src` / `connect-src` in `Caddyfile.site` and Caddy reloaded.
- `curl -sI https://<domain>/map` shows `cache-control: no-cache` and the security
  headers; `curl -sI https://<domain>/_expo/static/js/web/<file>.js` shows
  `immutable` and `content-encoding: br` (send `-H 'accept-encoding: br'`).

## 8. Rollback

Releases are folders; rollback is moving the symlink back (instant, no rebuild):

```bash
ssh root@169.58.64.97 'ls -1dt /opt/meridian/web/releases/*'      # newest first
ssh root@169.58.64.97 'ln -sfn /opt/meridian/web/releases/<previous> /opt/meridian/web/current'
```

People who already loaded the broken release pick up the old one on their next load:
the page and `sw.js` are `no-cache`, the service worker takes over on activation.

To take the site down entirely: restore `/etc/caddy/Caddyfile.bak-before-meridian-web`,
`caddy validate`, `systemctl reload caddy`. The API and the Android app are unaffected
either way. The `web_push_subscriptions` table can stay (it is unused when no VAPID
keys are set).

## Performance notes

Measured on the production build, Chrome with Fast 3G (1.6 Mbps, 562 ms RTT) and 4x CPU
slowdown, cold cache, login form visible:

| | Time | Transferred |
|---|---|---|
| Original single bundle, gzip | about 9.3 s | 814 KB |
| Signed-in app and map split out, fonts no longer hold first paint, gzip | about 6.5 s | 636 KB |
| Same, Brotli | about 5.9 s | 513 KB |

The remaining cost is the shared 2.2 MB (585 KB gzip) JavaScript bundle (react-native-web,
gesture handler, Supabase, react-query, axios) and the five text fonts, which are
unsubsetted TTFs (about 160 KB gzipped each for Inter). Further wins need a font subset
(woff2) and trimming shared dependencies; both are larger changes.
