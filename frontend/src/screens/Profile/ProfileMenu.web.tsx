/**
 * The Profile menu of the web redesign: who is signed in, then every Profile
 * setting as a card button, in the language of the Home dashboard.
 *
 * Same pieces as Home (`HomeDashboard.web.tsx`): ruled section heads with a
 * numbered eyebrow, bordered card buttons with an icon tile and an arrow disc
 * that fills on hover, the Aurora gradient for the one thing that is "you",
 * and a staggered entrance. Colour comes from `cssVars()`, so light and dark
 * follow `useTheme()`.
 *
 * Two layouts, one component:
 *
 * * `rail`, desktop: one column beside the settings pane. The selected
 *   section is marked; rows that open a page of their own (Guardian, Alerts,
 *   System status) carry an outward arrow instead.
 * * `grid`, tablet: the whole page, two columns of cards. Every row pushes its
 *   screen, as on the phone.
 *
 * It changes no behaviour: every row calls the `onPress` ProfileScreen gives
 * it, and the theme control is the app's own `ThemeChoice`, passed in.
 */
import React from 'react';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '../../theme/ThemeProvider';
import { cssVars, injectStylesheet } from '../../components/web/webTheme';
import type { ProfileMenuProps, ProfileMenuUser } from './profileMenu.types';

const CHEVRON = 'M9.5 6l6 6-6 6';
const OUTWARD = 'M7 17 17 7M8.5 7H17v8.5';

function initials(name?: string | null): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '·';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

const Identity: React.FC<{ user: ProfileMenuUser | null | undefined }> = ({ user }) => (
  <div className="pm-id pm-rise" style={{ '--d': '60ms' } as React.CSSProperties}>
    <span className="pm-av" aria-hidden="true">
      {user?.avatar_url ? <img src={user.avatar_url} alt="" /> : <span>{initials(user?.name)}</span>}
    </span>
    <div className="pm-who">
      <span className="mono">
        <i />
        Signed in
      </span>
      <p className="pm-name">{user?.name || 'Your profile'}</p>
      <div className="pm-contact">
        {user?.email ? <span>{user.email}</span> : null}
        <span>{user?.phone || 'No phone number'}</span>
      </div>
    </div>
  </div>
);

export const ProfileMenu: React.FC<ProfileMenuProps> = ({ user, groups, appearance, layout, version }) => {
  const { t, g } = useTheme();
  injectStylesheet('meridian-profile-menu', CSS);

  let n = 0; // running index for the entrance stagger
  const delay = () => ({ '--d': `${140 + 45 * n++}ms` }) as React.CSSProperties;

  return (
    <div className={`pm ${layout}`} style={cssVars(t, g)}>
      <Identity user={user} />

      {groups.map((group, gi) => (
        <section key={group.title} className="pm-sec" aria-label={group.title}>
          <div className="pm-head pm-rise" style={delay()}>
            <span className="mono k">{String(gi + 1).padStart(2, '0')}</span>
            <h2>{group.title}</h2>
            {layout === 'grid' && group.sub ? <span className="pm-sub">{group.sub}</span> : null}
          </div>
          <div className="pm-list">
            {group.items.map((item) => (
              <button
                key={item.title}
                type="button"
                className={`pm-item pm-rise${item.selected ? ' sel' : ''}${item.opensPage ? ' ext' : ''}`}
                style={delay()}
                onClick={item.onPress}
                aria-current={item.selected ? 'true' : undefined}
                aria-label={item.opensPage ? `${item.title}, opens a page` : item.title}
              >
                <span className="pm-ic">
                  <Ionicons name={item.icon} size={20} color={item.selected ? t.onBrand : t.brandStrong} />
                </span>
                <span className="pm-t">
                  <b>{item.title}</b>
                  {item.hint ? <small>{item.hint}</small> : null}
                </span>
                <span className="pm-go" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d={item.opensPage ? OUTWARD : CHEVRON} />
                  </svg>
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}

      <section className="pm-sec" aria-label="Appearance">
        <div className="pm-head pm-rise" style={delay()}>
          <span className="mono k">{String(groups.length + 1).padStart(2, '0')}</span>
          <h2>Appearance</h2>
        </div>
        <div className="pm-card pm-rise" style={delay()}>
          <p>System follows your device's light and dark setting.</p>
          {appearance}
        </div>
      </section>

      <div className="pm-foot mono pm-rise" style={delay()}>
        <span className="pm-dot" />
        {version}
      </div>
    </div>
  );
};

/** Fades a newly chosen section into the desktop pane. Key it by section. */
export const PaneReveal: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  injectStylesheet('meridian-profile-menu', CSS);
  return <div className="pm-pane">{children}</div>;
};

const CSS = `
.pm{font-family:var(--body);font-size:15px;line-height:1.5;color:var(--ink);container-type:inline-size;-webkit-font-smoothing:antialiased}
.pm *{box-sizing:border-box}
.pm p,.pm h2{margin:0}
.pm :where(button){font:inherit;color:inherit;background:none;border:0;margin:0;padding:0;cursor:pointer;text-align:left}
.pm :focus-visible{outline:2px solid var(--brand);outline-offset:3px}
.pm .mono{font-family:var(--mono);font-size:11px;letter-spacing:.09em;text-transform:uppercase}
.pm-rise{animation:pm-rise .8s var(--ease) both;animation-delay:var(--d,0ms)}
@keyframes pm-rise{from{opacity:0;transform:translateY(14px)}}

/* who is signed in: the one surface that carries the Aurora */
.pm-id{position:relative;overflow:hidden;isolation:isolate;display:flex;align-items:center;gap:16px;padding:18px;border-radius:18px;
  background:var(--surface);border:1px solid var(--rule-2);box-shadow:0 1px 2px var(--rule),0 14px 30px -18px var(--shadow)}
.pm-id::before{content:"";position:absolute;z-index:-1;right:-110px;top:-120px;width:300px;height:260px;pointer-events:none;
  background:radial-gradient(closest-side,color-mix(in srgb,var(--a1) 32%,transparent),color-mix(in srgb,var(--a3) 8%,transparent) 65%,transparent)}
.pm-av{position:relative;flex:none;width:62px;height:62px;border-radius:50%;padding:2.5px;
  background:conic-gradient(from 210deg,var(--a1),var(--a2),var(--a3),var(--a1))}
.pm-av>span,.pm-av>img{display:grid;place-items:center;width:100%;height:100%;border-radius:50%;border:2.5px solid var(--surface);object-fit:cover;
  background:linear-gradient(135deg,var(--a1),var(--a3));color:var(--on-brand);font-family:var(--display-semi);font-size:21px;letter-spacing:-.02em}
.pm-av::after{content:"";position:absolute;inset:-5px;border-radius:50%;border:1.5px solid var(--a2);opacity:0;animation:pm-halo 3.4s var(--ease) 1s infinite}
@keyframes pm-halo{0%{transform:scale(.92);opacity:.55}100%{transform:scale(1.28);opacity:0}}
.pm-who{min-width:0;flex:1}
.pm-who .mono{display:flex;align-items:center;gap:7px;color:var(--ink-3)}
.pm-who .mono i{width:7px;height:7px;border-radius:50%;background:var(--ok);animation:pm-beat 2.4s infinite}
@keyframes pm-beat{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--ok) 55%,transparent)}70%,100%{box-shadow:0 0 0 7px transparent}}
.pm-name{margin-top:3px!important;font-family:var(--display-semi);font-size:22px;line-height:1.15;letter-spacing:-.025em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pm-contact{display:flex;flex-wrap:wrap;gap:2px 16px;margin-top:4px;font-size:13px;color:var(--ink-2)}
.pm-contact span{max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pm.rail .pm-contact{flex-direction:column}

/* section heads, as on Home */
.pm-sec{margin-top:26px}
.pm-head{display:flex;align-items:center;gap:12px;min-height:40px;padding-top:12px;margin-bottom:12px;border-top:1px solid var(--rule-2)}
.pm-head .k{color:var(--brand)}
.pm-head h2{font-family:var(--body-semi);font-weight:normal;font-size:14px;line-height:1;color:var(--ink)}
.pm-sub{color:var(--ink-3);font-size:13px}

/* every setting is a card button: tile, title and hint, arrow disc */
.pm-list{display:grid;gap:8px}
.pm.grid .pm-list{grid-template-columns:1fr 1fr;gap:12px}
@container (max-width:560px){.pm.grid .pm-list{grid-template-columns:1fr}}
.pm-item{position:relative;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px;width:100%;min-height:66px;
  padding:11px 12px;border-radius:14px;background:var(--surface);border:1px solid var(--rule-2);box-shadow:0 1px 2px var(--rule);
  transition:transform .25s var(--ease),border-color .25s,box-shadow .25s,background-color .25s}
.pm.grid .pm-item{min-height:80px;padding:14px 14px 14px 16px;border-radius:16px;box-shadow:0 1px 2px var(--rule),0 10px 22px -16px var(--shadow)}
.pm-ic{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:var(--brand-soft);transition:transform .45s var(--ease)}
.pm.grid .pm-ic{width:44px;height:44px}
.pm-t{display:flex;flex-direction:column;min-width:0}
.pm-t b{font-family:var(--body-semi);font-weight:normal;font-size:15px;line-height:1.3;letter-spacing:-.01em;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pm.grid .pm-t b{font-size:16px}
.pm-t small{margin-top:1px;font-size:12.5px;line-height:1.35;color:var(--ink-3);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.pm-go{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;border:1px solid var(--rule-2);color:var(--ink-2);
  transition:background-color .25s,border-color .25s,color .25s}
.pm.grid .pm-go{width:34px;height:34px}
.pm-go svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;transition:transform .35s var(--ease)}
.pm-item:hover{transform:translateY(-2px);border-color:var(--brand);box-shadow:0 14px 26px -16px color-mix(in srgb,var(--brand) 60%,transparent)}
.pm-item:hover .pm-ic{transform:rotate(-8deg)}
.pm-item:hover .pm-go{background:var(--brand);border-color:var(--brand);color:var(--on-brand)}
.pm-item:hover .pm-go svg{transform:translateX(2px)}
.pm-item.ext:hover .pm-go svg{transform:translate(2px,-2px)}
.pm-item:active{transform:translateY(0) scale(.985)}

/* the section open in the pane */
.pm-item.sel{border-color:var(--brand);background:linear-gradient(100deg,var(--brand-soft),var(--surface) 75%);
  box-shadow:0 0 0 3px color-mix(in srgb,var(--brand) 14%,transparent)}
.pm-item.sel::before{content:"";position:absolute;left:-1px;top:14px;bottom:14px;width:3px;border-radius:0 3px 3px 0;background:linear-gradient(var(--a1),var(--a3))}
.pm-item.sel .pm-ic{background:linear-gradient(135deg,var(--a2),var(--a3))}
.pm-item.sel .pm-go{background:var(--brand);border-color:var(--brand);color:var(--on-brand)}
.pm-item.sel:hover{transform:none}
.pm-item.sel:hover .pm-ic{transform:none}

.pm-card{padding:16px;border-radius:16px;background:var(--surface);border:1px solid var(--rule-2);box-shadow:0 1px 2px var(--rule)}
.pm-card p{margin-bottom:12px;font-size:13px;color:var(--ink-3)}
.pm-foot{display:flex;align-items:center;gap:8px;margin-top:20px;color:var(--ink-3)}
.pm-dot{width:6px;height:6px;border-radius:50%;background:linear-gradient(135deg,var(--a1),var(--a3))}

.pm-pane{display:flex;flex-direction:column;flex:1;min-height:0;animation:pm-pane .55s cubic-bezier(.2,.7,.1,1) both}
@keyframes pm-pane{from{opacity:0;transform:translateY(10px)}}
@media (prefers-reduced-motion:reduce){.pm *,.pm-pane{animation:none!important;transition:none!important}}
`;

export default ProfileMenu;
