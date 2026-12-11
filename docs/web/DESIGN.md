# Meridian web: design and engineering rules

Companion to [PLAN.md](PLAN.md). Everyone building the web version follows this.

## Hard rules

1. **Android must not change.** The redesign is web-only. Every new layout is
   behind `useIsWide()` / `useIsDesktop()` / `isWeb` from `src/platform`, which
   are always false on native. At phone width on the web, the existing phone
   layout is used. When a screen needs a completely different web
   implementation, put it in `Screen.web.tsx` next to `Screen.tsx`; Metro picks
   it on web only.
2. **No phone-only API runs on web.** Use `src/platform` (`SecureStore`,
   `capabilities`) or guard with `Platform.OS === 'web'`. A feature the browser
   can't do shows `<AndroidOnlyNote feature="..." />`
   (`src/components/web/AndroidOnlyNote.tsx`), never a dead button and never a
   silent gap.
3. **Same backend, same data.** The web app calls the same API and Supabase as
   Android. No mock data in the app.
4. **Keep the existing style of the code**: TypeScript, `useTheme()` /
   `useStyles()` for colours, `fontFamily` / `type` from `src/theme/type.ts`,
   comments that say *why*.

## Breakpoints and shell

| Name | Width | Navigation | Content |
|---|---|---|---|
| phone | < 640 | existing floating bottom tab bar | existing phone layout |
| tablet | 640–1023 | glass sidebar, icons only (72 px) | single column, max 1120 |
| desktop | ≥ 1024 | glass sidebar, icons only; opens to 264 px over the page on hover or keyboard focus | multi-column where it helps |

- The sidebar (`navigation/Sidebar.web.tsx`) floats 12 px from the edge and
  follows light/dark mode. The page reserves only its collapsed width (96 px,
  `SIDEBAR_WIDTH`), so opening it never reflows the page.
- On tablet/desktop the bottom tab bar is gone, so screens don't need
  `TAB_BAR_CLEARANCE` there (use `useTabBarClearance()` from
  `src/navigation/metrics`, which returns 0 when the sidebar shows).
- `ContentWidth` (`src/platform/responsive.tsx`) centres content:
  `form` 560, `page` 1120, `wide` 1360.
- Fonts don't get bigger on desktop. Space and columns change, type stays.

## Page kit (the Home redesign, on every page)

Every wide page uses the same pieces, so the app reads as one design:

- **`PageHeader`** (`src/components/web/PageHeader`): Home's masthead (clock,
  date, where you are), a numbered eyebrow, a large Sora title whose `accent`
  words take the Aurora gradient, a lede, a Back pill, and the page's actions as
  pill buttons (`primary` filled, `secondary` outlined). `compact` for a header
  inside a pane. Render it only on wide web, in the same container as the page
  content so the title lines up with it.
- **Background:** `Aurora` draws Home's backdrop (glow and contour lines,
  `WebBackdrop`) on wide web instead of the drifting blobs.
- **Cards:** `Glass` and `glassSurface()` are the opaque redesign card on wide
  web (`webCardSurface` in `theme/surfaces.ts`): a translucent fill over a flat
  page only looks washed out.
- **Colours in CSS:** DOM components take the palette as CSS variables from
  `cssVars()` (`src/components/web/webTheme.ts`); never a colour literal.
- **Buttons look like buttons:** bordered or filled, with hover and pressed
  states. Never a bare text link for an action.

## Layout patterns

- **Dashboard (Home):** grid of cards, 2–3 columns on desktop. SOS stays the
  most prominent element, top left.
- **List + detail (Reports, News, SOS History):** list on the left (~380 px),
  selected item on the right on desktop; on phone the existing push navigation.
- **Map:** map fills the content area; search, layers and details in a
  collapsible side panel (~380 px) instead of bottom sheets on desktop.
- **Settings (Profile area):** section list on the left, the section on the
  right on desktop; forms limited to `form` width.
- **Forms (Auth, Add report, Edit profile):** centred card, `form` width. Auth
  on desktop: brand panel on one side, form on the other.

## Web interaction

- Every pressable shows `cursor: pointer` (RN-web does this for `Pressable` with
  `onPress`) and a hover state: use `Pressable`'s `({ hovered, pressed })` style
  callback; a subtle `fillSoft` background or opacity change.
- Visible keyboard focus (`focused` in the style callback, or the browser
  default outline: don't remove it).
- Icons-only buttons get `accessibilityLabel`.
- Text the user may want to copy (commands, codes, addresses) is selectable.
- Wording: "Click" vs "Tap" only where it matters; prefer neutral ("Select",
  "Open").
- On laptops, `sms:` links do nothing useful: show the command with a copy
  button instead (phones on the web can use `sms:`).

## Map

Leaflet (`leaflet` package) with CARTO basemaps (light: `light_all`, dark:
`dark_all`) and the OpenStreetMap + CARTO attribution. No API key. The map
follows the app theme.

## Testing

Headless Chrome against the Metro dev server. The test harness answers every
write to the live backend and Supabase with a fake success, so nothing is ever
sent. Check each screen at 390×844, 820×1180 and 1440×900, light and dark, with
no new console errors.
