/**
 * The web sidebar: a floating sheet of iOS-style glass on the left edge.
 *
 * Rendered by `MainNavigator` as the tab navigator's `tabBar` at tablet width
 * and up (Metro picks this `.web.tsx` file; native has a stub and keeps its
 * floating tab bar).
 *
 * ## Collapsed until you reach for it
 *
 * At rest it is a 72 px column of icons. When the pointer moves over it, or
 * keyboard focus lands inside it, it widens to 264 px **over** the page rather
 * than pushing the page aside, so nothing reflows while you move the mouse. The
 * page only reserves the collapsed width (`SIDEBAR_WIDTH`). Collapsing waits a
 * beat (`transition-delay`) so brushing past the edge doesn't make it flicker.
 *
 * Keyboard focus uses `:has(:focus-visible)`, not `:focus-within`. A mouse
 * click also focuses the button it lands on, so `:focus-within` kept the panel
 * open after a click until the user clicked somewhere else. `:focus-visible`
 * only matches focus the browser would draw a ring for, i.e. from the keyboard.
 *
 * Touch screens have no hover, so on a tablet it stays an icon rail, and every
 * icon still works with one tap.
 *
 * ## The glass
 *
 * Modelled on iOS materials rather than a blurred box. Four things make it read
 * as glass, and each is here on purpose:
 *
 * 1. **Blur and saturation together** (`backdrop-filter: blur saturate`).
 *    Blur alone greys the colours behind it; iOS boosts saturation so the
 *    content underneath shows through as tinted light.
 * 2. **A translucent fill from the palette** (`glassFill`), the same one the
 *    phone app's `Glass` cards use, so the two platforms are one material.
 * 3. **A lit top edge**: an inner highlight along the top, and a sheen that
 *    fades down the panel. That's what makes it look like a surface catching
 *    light instead of a tinted window.
 * 4. **A soft, wide shadow** so it floats off the page.
 *
 * Glass needs something behind it to bend, so a faint wash of the Aurora
 * colours sits behind the panel. When it expands, the page itself is behind it
 * and gets frosted.
 *
 * Every colour comes from `useTheme()`, so it follows light and dark mode.
 */
import React, { useRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';

import { useTheme } from '../theme/ThemeProvider';
import { fontFamily } from '../theme/type';
import { switchThemeAnimated } from '../platform/themeTransition';
import { useSosController } from '../features/guardian/GuardianProvider';
import { useAuthStore } from '../store';

/** Shortcuts into the Profile stack: the safety screens people come back to. */
const SAFETY_LINKS = [
  { screen: 'Guardian', label: 'Guardian', icon: 'shield-checkmark-outline' as const },
  { screen: 'EmergencyContacts', label: 'Emergency contacts', icon: 'people-outline' as const },
  { screen: 'SOSHistory', label: 'SOS history', icon: 'time-outline' as const },
  { screen: 'SmsSafetyNet', label: 'SMS Safety Net', icon: 'chatbubble-ellipses-outline' as const },
];

const initialsOf = (name?: string | null) =>
  (name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || 'M';

export const Sidebar: React.FC<BottomTabBarProps> = ({ state, descriptors, navigation }) => {
  const { t, g, mode, setPreference } = useTheme();
  const sos = useSosController();
  const { user } = useAuthStore();
  useStylesheet();

  const dark = mode === 'dark';
  const focusedRoute = state.routes[state.index];
  // Which screen is open inside the focused tab, so a shortcut can light up.
  const nested = (focusedRoute.state as any)?.routes?.[(focusedRoute.state as any)?.index ?? 0]?.name as
    | string
    | undefined;

  const goTab = (index: number) => {
    const route = state.routes[index];
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    // A press on the current tab pops its stack, which the navigators handle
    // from the event above.
    if (state.index !== index && !event.defaultPrevented) navigation.navigate(route.name);
  };

  const goProfile = (screen: string) =>
    // `initial: false` keeps the Profile page underneath, so Back works.
    (navigation as any).navigate('Profile', { screen, initial: false });

  const vars = {
    '--bg': t.bg,
    '--fill': t.glassFill,
    '--edge': t.glassBorder,
    '--hi': dark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(255, 255, 255, 0.85)',
    '--sheen': dark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(255, 255, 255, 0.45)',
    '--ink': t.text,
    '--ink-2': t.textSoft,
    '--ink-3': t.textFaint,
    '--hover': dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.05)',
    '--rule': t.line,
    '--brand': t.brand,
    '--brand-strong': t.brandStrong,
    '--on-brand': t.onBrand,
    '--a1': t.auroraStops[0],
    '--a2': t.auroraStops[1],
    '--a3': t.auroraStops[2],
    '--alarm-1': g.alarm[0],
    '--alarm-2': g.alarm[1],
    '--shadow': t.shadow,
    '--ok': t.ok,
    '--body': `${fontFamily.body}, system-ui, sans-serif`,
    '--body-semi': `${fontFamily.bodySemi}, system-ui, sans-serif`,
    '--display': `${fontFamily.display}, system-ui, sans-serif`,
  } as React.CSSProperties;

  // Tab order: the sidebar comes after the screen in the DOM, so positive
  // indexes put it first, where it sits on screen.
  let tab = 0;
  const nextTab = () => (tab += 1);

  return (
    <>
      <div className="msb-wash" style={vars} aria-hidden="true" />
      <nav className="msb" style={vars} aria-label="Main">
        <button
          type="button"
          className="msb-user"
          tabIndex={nextTab()}
          title="Your profile"
          onClick={() => goTab(state.routes.findIndex((r) => r.name === 'Profile'))}
        >
          <span className="msb-avatar">
            {user?.avatar_url ? <img src={user.avatar_url} alt="" /> : initialsOf(user?.name)}
          </span>
          <span className="msb-txt msb-user-txt">
            <small>Meridian</small>
            <b>{user?.name ?? 'Your profile'}</b>
          </span>
          <span className="msb-txt msb-chev" aria-hidden="true">
            <Ionicons name="chevron-forward" size={14} color={t.textFaint} />
          </span>
        </button>

        <div className="msb-cap">
          <span className="msb-txt">Main</span>
        </div>
        <div className="msb-list">
          {state.routes.map((route, index) => {
            const { options } = descriptors[route.key];
            const focused = state.index === index;
            const label = typeof options.tabBarLabel === 'string' ? options.tabBarLabel : route.name;
            return (
              <button
                key={route.key}
                type="button"
                className={`msb-item${focused ? ' on' : ''}`}
                aria-current={focused ? 'page' : undefined}
                title={label}
                tabIndex={nextTab()}
                onClick={() => goTab(index)}
              >
                <span className="msb-ic">
                  {options.tabBarIcon?.({ focused, color: focused ? t.brand : t.textSoft, size: 20 })}
                </span>
                <span className="msb-txt">{label}</span>
              </button>
            );
          })}
        </div>

        <div className="msb-cap">
          <span className="msb-txt">Safety</span>
        </div>
        <div className="msb-list">
          {SAFETY_LINKS.map((link) => {
            const on = focusedRoute.name === 'Profile' && nested === link.screen;
            return (
              <button
                key={link.screen}
                type="button"
                className={`msb-item${on ? ' on' : ''}`}
                aria-current={on ? 'page' : undefined}
                title={link.label}
                tabIndex={nextTab()}
                onClick={() => goProfile(link.screen)}
              >
                <span className="msb-ic">
                  <Ionicons name={link.icon} size={20} color={on ? t.brand : t.textSoft} />
                </span>
                <span className="msb-txt">{link.label}</span>
              </button>
            );
          })}
        </div>

        <div className="msb-grow" />

        <ThemeSwitch dark={dark} tabIndex={nextTab()} onFlip={(x, y) =>
          switchThemeAnimated(() => setPreference(dark ? 'light' : 'dark'), x, y)
        } />

        <div className="msb-help">
          <div className="msb-help-txt">
            <b>Need help now?</b>
            <span>Alerts your emergency contacts with your location.</span>
          </div>
          <button
            type="button"
            className="msb-sos"
            title="Send an SOS"
            aria-label="Send an SOS"
            tabIndex={nextTab()}
            onClick={() => sos.start('button')}
          >
            <Ionicons name="alert-circle" size={20} color="#FFFFFF" />
            <span className="msb-txt">Send SOS</span>
          </button>
        </div>
      </nav>
    </>
  );
};

/** An iOS switch: the row toggles the theme, and the new one spreads from the click. */
const ThemeSwitch: React.FC<{ dark: boolean; tabIndex: number; onFlip: (x: number, y: number) => void }> = ({
  dark,
  tabIndex,
  onFlip,
}) => {
  const { t } = useTheme();
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <button
      ref={ref}
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="msb-item msb-theme"
      tabIndex={tabIndex}
      onClick={(e) => {
        // A keyboard press reports 0,0; spread from the button instead.
        const box = ref.current?.getBoundingClientRect();
        const x = e.clientX || (box ? box.left + 36 : 0);
        const y = e.clientY || (box ? box.top + box.height / 2 : 0);
        onFlip(x, y);
      }}
    >
      <span className="msb-ic">
        <Ionicons name={dark ? 'moon' : 'sunny-outline'} size={20} color={t.textSoft} />
      </span>
      <span className="msb-txt">Dark mode</span>
      <span className={`msb-txt msb-switch${dark ? ' on' : ''}`} aria-hidden="true">
        <i />
      </span>
    </button>
  );
};

// ---------------------------------------------------------------------------
// Stylesheet
// ---------------------------------------------------------------------------

const STYLE_ID = 'meridian-sidebar';

function useStylesheet() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  document.head.appendChild(el);
}

// Sizes: 12 px from the window edge, 72 px collapsed, 264 px open. The page
// reserves 12 + 72 + 12 = 96 px (`SIDEBAR_WIDTH` in platform/responsive.tsx).
const CSS = `
/* The strip the page reserves for the sidebar is otherwise unpainted (white,
   even in dark mode), and glass frosts whatever is behind it. So the strip
   gets the page colour, plus a faint Aurora wash for the glass to bend. */
.msb-wash{position:fixed;left:0;top:0;bottom:0;width:96px;pointer-events:none;z-index:40;
  background:
    radial-gradient(60px 160px at 30% 18%,color-mix(in srgb,var(--a1) 22%,transparent),transparent),
    radial-gradient(70px 180px at 60% 62%,color-mix(in srgb,var(--a3) 16%,transparent),transparent),
    radial-gradient(60px 140px at 25% 92%,color-mix(in srgb,var(--alarm-1) 14%,transparent),transparent),
    var(--bg)}

.msb{
  --ease:cubic-bezier(.32,.72,0,1);
  position:fixed;left:12px;top:12px;bottom:12px;z-index:50;width:72px;box-sizing:border-box;
  display:flex;flex-direction:column;padding:12px;gap:2px;overflow:hidden;
  border-radius:24px;border:1px solid var(--edge);
  background:linear-gradient(180deg,var(--sheen),transparent 38%),var(--fill);
  -webkit-backdrop-filter:blur(30px) saturate(180%);backdrop-filter:blur(30px) saturate(180%);
  box-shadow:inset 0 1px 0 var(--hi),0 1px 2px color-mix(in srgb,var(--shadow) 60%,transparent),0 24px 60px -28px var(--shadow);
  font-family:var(--body);color:var(--ink);
  transition:width .38s var(--ease) .14s,box-shadow .38s var(--ease) .14s;
}
.msb:hover,.msb:has(:focus-visible){width:264px;transition-delay:0s;
  box-shadow:inset 0 1px 0 var(--hi),0 1px 2px color-mix(in srgb,var(--shadow) 60%,transparent),0 30px 80px -24px var(--shadow)}
.msb *{box-sizing:border-box}
.msb :where(button){font:inherit;color:inherit;background:none;border:0;margin:0;padding:0;cursor:pointer;text-align:left}
.msb :where(button):focus-visible{outline:2px solid var(--brand);outline-offset:2px}

/* Labels: fixed position, faded and clipped while collapsed, so the icons
   never move when the panel opens. */
.msb .msb-txt{white-space:nowrap;opacity:0;transition:opacity .2s ease .05s}
.msb:hover .msb-txt,.msb:has(:focus-visible) .msb-txt{opacity:1;transition-delay:.12s}

/* user */
.msb-user{display:flex;align-items:center;gap:10px;width:100%;padding:4px;border-radius:16px;margin-bottom:10px;transition:background-color .2s}
.msb-user:hover{background:var(--hover)}
.msb-avatar{flex:none;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;overflow:hidden;
  background:linear-gradient(135deg,var(--a1),var(--a2) 50%,var(--a3));color:#fff;font-family:var(--body-semi);font-size:15px;
  box-shadow:0 0 0 2px var(--fill),0 0 0 3px var(--edge)}
.msb-avatar img{width:100%;height:100%;object-fit:cover}
.msb-user-txt{display:flex;flex-direction:column;min-width:0;flex:1;line-height:1.25}
.msb-user-txt small{font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:var(--brand-strong);font-family:var(--body-semi)}
.msb-user-txt b{font-family:var(--body-semi);font-weight:normal;font-size:14.5px;overflow:hidden;text-overflow:ellipsis}
.msb-chev{display:grid;place-items:center;width:26px;height:26px;border-radius:50%;border:1px solid var(--edge);flex:none}

/* section captions: text when open, a short rule when collapsed */
.msb-cap{position:relative;height:30px;display:flex;align-items:flex-end;padding:0 12px 7px;
  font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:color-mix(in srgb,var(--ink-2) 80%,transparent);font-family:var(--body-semi)}
.msb-cap::before{content:"";position:absolute;left:14px;width:20px;bottom:12px;height:1px;background:var(--rule);transition:opacity .2s}
.msb:hover .msb-cap::before,.msb:has(:focus-visible) .msb-cap::before{opacity:0}

.msb-list{display:flex;flex-direction:column;gap:2px}
.msb-item{position:relative;display:flex;align-items:center;width:100%;height:44px;border-radius:13px;color:var(--ink-2);
  font-size:14.5px;transition:background-color .18s,color .18s}
.msb-item .msb-ic{flex:none;width:48px;height:44px;display:grid;place-items:center}
.msb-item .msb-txt{font-family:var(--body-semi)}
.msb-item:hover{background:var(--hover);color:var(--ink)}
/* the open screen: a tinted, lit pill, like a selected row in an iOS sidebar */
.msb-item.on{color:var(--brand-strong);
  background:color-mix(in srgb,var(--brand) 15%,transparent);
  box-shadow:inset 0 1px 0 var(--hi),inset 0 0 0 1px color-mix(in srgb,var(--brand) 22%,transparent)}

.msb-grow{flex:1;min-height:12px}

/* theme switch */
.msb-theme{margin-bottom:8px}
.msb-switch{margin-left:auto;margin-right:10px;flex:none;position:relative;width:40px;height:24px;border-radius:99px;
  background:color-mix(in srgb,var(--ink-3) 45%,transparent);transition:opacity .2s ease .05s,background-color .25s}
.msb-switch i{position:absolute;top:2px;left:2px;width:20px;height:20px;border-radius:50%;background:#fff;
  box-shadow:0 2px 6px rgba(0,0,0,.25);transition:transform .3s var(--ease)}
.msb-switch.on{background:var(--ok)}
.msb-switch.on i{transform:translateX(16px)}

/* help card: just the SOS square when collapsed, a card with copy when open */
.msb-help{border-radius:18px;padding:0;border:1px solid transparent;
  transition:padding .38s var(--ease) .14s,background-color .3s .14s,border-color .3s .14s}
.msb:hover .msb-help,.msb:has(:focus-visible) .msb-help{padding:14px;transition-delay:0s;
  background:color-mix(in srgb,var(--alarm-1) 9%,transparent);border-color:color-mix(in srgb,var(--alarm-1) 22%,transparent)}
.msb-help-txt{display:flex;flex-direction:column;max-height:0;opacity:0;overflow:hidden;text-align:center;
  transition:max-height .38s var(--ease) .14s,opacity .2s,margin .38s var(--ease) .14s}
.msb:hover .msb-help-txt,.msb:has(:focus-visible) .msb-help-txt{max-height:90px;opacity:1;margin-bottom:12px;transition-delay:0s,.15s,0s}
.msb-help-txt b{font-family:var(--body-semi);font-weight:normal;font-size:14.5px;color:var(--ink)}
.msb-help-txt span{font-size:12.5px;line-height:1.4;color:var(--ink-2);margin-top:3px;white-space:normal;min-width:212px}
.msb-sos{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:46px;border-radius:14px;color:#fff;
  background:linear-gradient(135deg,var(--alarm-1),var(--alarm-2));
  box-shadow:inset 0 1px 0 rgba(255,255,255,.35),0 10px 22px -10px color-mix(in srgb,var(--alarm-2) 80%,transparent);
  transition:transform .2s,box-shadow .2s,filter .2s}
.msb .msb-sos{text-align:center}
.msb-sos .msb-txt{font-family:var(--body-semi);font-size:14.5px;display:none}
.msb:hover .msb-sos .msb-txt,.msb:has(:focus-visible) .msb-sos .msb-txt{display:inline}
.msb-sos:hover{filter:brightness(1.06);box-shadow:inset 0 1px 0 rgba(255,255,255,.35),0 14px 28px -10px color-mix(in srgb,var(--alarm-2) 90%,transparent)}
.msb-sos:active{transform:scale(.97)}

@media (prefers-reduced-motion:reduce){.msb,.msb *{transition:none!important}}
`;

export default Sidebar;
