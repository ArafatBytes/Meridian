# Meridian for the web: phase plan

Branch: `web` (cut from `feature/applink-sms-safety-net` at `bcc6159`).
Status: Phases 0–8 built and tested on this branch (8 Dec 2026). Phase 9 (deploy)
is ready but not run: see [DEPLOY.md](DEPLOY.md) and "Where it stands" at the end.

## Goal

A full Meridian web app that runs in any browser, on phones and laptops, for real
users, not a demo. It uses the same Contabo API, Supabase accounts and data as the
Android app, so a user can sign in on either and see the same contacts, reports,
journeys and SOS history.

Every feature that a browser can run is in the web app. Only features that need
the phone to work in the background stay Android-only, and the web app says so
where they would appear.

## Approach

- **Same Expo project, same code.** The web app is the existing `frontend/` built
  for web (Expo SDK 57 + `react-native-web`, already installed). No second
  codebase.
- **Web-only code sits beside the native code**, in `*.web.tsx` / `*.web.ts`
  files and a `src/platform/` layer, so shared files change as little as possible.
  `MapScreen.web.tsx` and `MapComponent.web.tsx` already follow this pattern.
- **The backend stays the same, apart from additions**: CORS for the web origin,
  web push, and anything else the web needs is added, nothing is replaced.
- **The `web` branch is long-lived.** `develop` is merged into `web` regularly
  (weekly, and after every backend or shared-feature change), so the two don't
  drift apart. `web` is not merged into `main` until we decide to (see "Open
  decisions").

## What the web can and cannot do

| Feature | Web | How |
|---|---|---|
| Sign up, log in, profile | Full | Supabase JS. Session in browser storage (Phase 2) |
| Home, risk score, news | Full | Same API |
| Map, risk areas, markers, search | Full | Web map library replaces `react-native-maps` |
| Community reports (add, view, upload photo) | Full | File input instead of image picker |
| Casework / GD draft | Full | Browser print / PDF instead of `expo-print` |
| Emergency contacts | Full | Typed in. Phone contacts can't be read, except with Chrome Android's picker |
| SMS Safety Net (OTP, status, invites) | Full | Server-side. `sms:` links on phones, copy button on laptops |
| SOS History | Full | Same API |
| SOS button (location, email, SMS) | Full | Browser geolocation + same API |
| SOS video | Full while open | Camera + MediaRecorder |
| Voice SOS hot word | While the tab is open | Web Speech API (Chrome, Edge, Safari partly) |
| Journey planning and check-in | Full | Server runs the deadlines, SMS and email |
| Live navigation and tracking | While the tab is open | `watchPosition` + screen wake lock |
| Notifications | Android, desktop; iPhone only once installed to the home screen | Web push (new backend channel) |
| Geofence alerts in the background | No | Android app only |
| Journey tracking with the app closed | No | Android app only. Server-side check-ins still reach the user |
| Always-listening voice SOS | No | Android app only |
| Haptics, battery level | No | Dropped quietly on web |

---

## Phases

### Phase 0: Find out what breaks (1–2 days)

- First web build: `npx expo export -p web` and `npx expo start --web`.
- List every import that fails or crashes on web, and every screen that renders
  wrong.
- Turn the table above into the confirmed list, one row per screen and feature.
- **Exit:** a written list of breakages and a confirmed web feature list.

### Phase 1: Foundations (3–4 days)

- **Platform layer** `src/platform/`: one web and one native version for each of
  storage, secure storage, location, notifications, camera, speech, contacts,
  haptics, battery, background tasks, file and print. Screens call this layer
  instead of `expo-*` directly.
- Stub or remove native-only modules on web (`expo-task-manager`,
  `expo-intent-launcher`, `lottie-react-native` if needed) so the bundle
  loads.
- **Config:** web env vars (`EXPO_PUBLIC_*`), `app.json` web section (name,
  colours, favicon, output `single`), router linking so every screen has a URL
  and the browser back button works.
- **Backend:** CORS for the web origin (dev + production), Supabase redirect
  URLs for the site, rate limits checked against browser traffic.
- **Exit:** every screen opens in the browser without crashing, logged in, on
  real data.

### Phase 2: Auth and security for the browser (2–3 days)

- Supabase session in the browser: PKCE flow, auto-refresh, sign-out clears
  everything. `expo-secure-store` has no web version, so decide token storage
  (see "Open decisions").
- Email confirmation and password-reset links that open the web app.
- Content Security Policy, no secrets in the bundle (only public `EXPO_PUBLIC_*`
  values), XSS review of anything that renders user text (reports, news).
- **Exit:** sign up, log in, reset password and sign out all work in Chrome,
  Safari and Firefox.

### Phase 3: Redesign: responsive design system (1–1.5 weeks)

The phone layout stretched across a laptop looks cheap. This phase makes the web
app look like it was built for the web.

- **Breakpoints:** phone (< 640 px), tablet (640–1024), laptop (> 1024).
- **App shell:** bottom tabs on phone; a sidebar on tablet and laptop. Content
  width limits, so text lines don't run the full width of a monitor.
- **Design tokens:** extend the current theme (`src/theme/`) with spacing,
  type scale and elevation that scale per breakpoint. Light and dark both.
- **Components:** buttons, inputs, cards, modals and toasts with hover, focus and
  keyboard states, which the phone never needed.
- **Screen redesigns, highest-traffic first:**
  1. Home: dashboard layout on laptop (risk, journey, quick SOS, recent alerts
     side by side).
  2. Map: full-height map, collapsible side panel for search, layers and
     details instead of bottom sheets.
  3. Reports and News: list + detail side by side on laptop.
  4. Profile area (contacts, SMS Safety Net, SOS history, hot words): settings
     layout with a section nav.
  5. Auth, Journey, Casework.
- **Accessibility:** keyboard navigation, visible focus, labels, contrast
  checks, `prefers-reduced-motion`.
- **Exit:** every screen reviewed at all three widths, in light and dark.

### Phase 4: Core features on the web (1 week)

Features that need no special browser API.

- **Map:** pick a web map library (Google Maps JS or MapLibre; see "Open
  decisions") and port markers, clusters, risk layers, route lines and the
  follow marker to it, behind the same component props as the native map.
- **Reports:** photo upload by file input and drag-and-drop; camera capture on
  phones.
- **Casework / GD:** print and save as PDF through the browser.
- **Emergency contacts:** manual entry; Chrome Android's contact picker
  where it exists.
- **SMS Safety Net:** OTP flow as is; "Text it" opens `sms:` on phones and shows
  copy on laptops.
- Home, News, Search, Profile, SOS History, Journey planning.
- **Exit:** everything in the table marked "Full" works on web.

### Phase 5: Safety features adapted to the browser (1 week)

- **SOS:** browser geolocation with a clear permission prompt; a fallback when
  the user refuses (last known location, or ask them to type where they are).
- **SOS video:** record through the camera and MediaRecorder, upload with the
  same endpoint (check the format the backend accepts; browsers record
  WebM/MP4).
- **Voice SOS:** hot word through the Web Speech API while the page is open, with
  a visible "listening" indicator and an off switch; hidden where the browser
  doesn't support it.
- **Journey / live navigation:** foreground tracking with `watchPosition` and a
  screen wake lock; warn the user that closing the tab stops tracking, and that
  the server-side check-ins (SMS, email) still run.
- **Geofence:** checked while the tab is open; zones shown on the map.
- **Labels for Android-only features:** one consistent card, e.g.
  "Background protection runs in the Android app", with the download link.
  Never a dead button.
- **Exit:** SOS end to end from a phone browser and a laptop: email, SMS, history.

### Phase 6: Feature tweaks for the web (3–4 days)

Changes that make features fit the web instead of copying the phone.

- Keyboard shortcuts on laptop (e.g. open search, start SOS with a confirm step).
- Hover previews on map markers and report cards.
- Wider tables where lists are dense (SOS history, reports).
- Copy-link and share for reports and journeys (Web Share API on phones).
- Device-aware text: "Tap" vs "Click", `sms:` vs copy, camera vs file upload.
- Remove or hide anything that only makes sense on a phone (haptics, battery).
- **Exit:** a pass over every screen for wording and interactions on laptop.

### Phase 7: Installable app and notifications (4–5 days)

- **PWA:** web manifest, icons, splash colours, service worker for offline
  shell and cached assets, install prompt.
- **Web push:** Expo push tokens don't work in browsers, so the backend gets a
  second channel: VAPID keys, a `web_push_subscriptions` table (with a retention
  rule), and sending through the Web Push protocol next to Expo push. The
  notification service sends to whichever the user has registered.
- iPhone: explain "Add to Home Screen" to get notifications.
- **Exit:** a Journey Guardian or SOS notification reaches a desktop browser and
  an installed Android PWA.

### Phase 8: Testing and hardening (4–5 days)

- **Browsers:** Chrome, Edge, Firefox, Safari (macOS and iOS), Samsung Internet.
- **Devices:** a mid-range Android phone, an iPhone, a laptop.
- **Tests:** existing Jest suites still pass; add tests for the platform layer;
  end-to-end tests (Playwright) for sign-in, SOS, contacts and SMS Safety Net.
- **Performance:** bundle size, split the map into its own chunk, load time on 3G.
- **Security review:** auth storage, CSP, CORS, rate limits, no secrets in the
  bundle.
- **Exit:** no blocking bugs on the browser list; load under ~3 s on mid-range
  mobile.

### Phase 9: Deploy (1–2 days)

- Static export (`npx expo export -p web`) served by the host Caddy on Contabo
  at a subdomain (e.g. `app.<domain>`), HTTPS, cache headers, SPA fallback to
  `index.html`. The n8n services and the API stay untouched.
- A deploy script or CI job that builds from the `web` branch.
- Link the web app from the README and the APK page, and the APK from the web
  app.
- **Exit:** the web app is live and signed-in users share data with the Android
  app.

**Total: roughly 5–7 weeks** for one developer. Phases 3 and 4 can overlap once
Phase 1 is done.

---

## Open decisions

1. **Does the redesign also go to the Android app?** If yes, Phase 3 is shared
   code and belongs on `develop`, not only `web`. That changes how long `web` can
   live apart.
2. **When does `web` merge back to `main`?** Keeping it apart is safe now, but
   the longer it lives, the harder merges get. Suggest: merge once Phase 8
   passes.
3. **Web map library:** Google Maps JS (matches Android, needs a billed key) or
   MapLibre / Leaflet with OpenStreetMap (free, no key, looks different).
4. **Token storage on web:** browser storage with a short session (simple), or
   cookie-based sessions through the backend (safer against XSS, more work).
5. **Domain** for the web app.
6. **iPhone support level:** full support including Safari quirks, or "best
   effort" while Android browsers and desktop come first.

## Risks

- **Long-lived branch drift.** Shared files change on `develop` while `web`
  changes them too. Mitigation: platform layer and `.web.tsx` files, regular
  merges from `develop`.
- **Libraries with no web support** may be found in Phase 0 that this plan
  hasn't accounted for.
- **iOS Safari** limits speech, push (home screen only) and background work.
- **Browser permissions:** users who deny location make SOS weaker. The SOS flow
  needs a good answer for that, not an error.
- **Web push** adds a new backend channel to run and monitor.

---

## Where it stands (8 Dec 2026)

**Done:** every phase up to deploy. Web app with sidebar shell, URLs and deep
links, Leaflet map with routes and live navigation, Home dashboard, Reports and
News list + detail, Profile as a settings page, SOS with browser location /
video / voice, Guardian with in-tab zone checks, web push (backend + browser),
installable PWA with offline launch, code splitting, CSP. Android checked on a
Pixel 7 Pro: unchanged. 595 frontend tests, backend suite green.

**Not verifiable without a real deployment:** real push delivery, real speech
recognition, the print dialog, Safari against the live API.

**To go live (needs the owner):**
1. A domain for the web app (e.g. a DuckDNS name pointing at the server).
2. Server changes per DEPLOY.md: Caddy site, `ALLOWED_ORIGINS`, `WEB_PUSH_*`
   keys, rebuild the API image (pywebpush), apply
   `20261207120000__web_push_subscriptions.sql`, Supabase redirect URLs.
3. `WEB_DOMAIN=... ./deploy/web/deploy.sh`.

**Known follow-ups:** first load on slow 3G is ~6 s (woff2 font subsets and a
smaller shared bundle would help); OSM's public tiles are fine for light use
but a tile provider is needed at scale (`EXPO_PUBLIC_MAP_TILES_*`); zone alerts
for a closed tab would need server-side web push by location.
