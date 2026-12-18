/**
 * The page header of the web redesign, shared by every screen's wide layout.
 *
 * It carries Home's masthead (live clock, date, where you are) and its type: a
 * small numbered eyebrow, a large Sora title whose last words can take the
 * Aurora gradient, a lede, and the page's actions as real pill buttons. Back is
 * a button too, never a bare arrow.
 *
 * Web-only DOM (Metro picks this file on web); native gets the stub in
 * `PageHeader.tsx`, and screens only render it on wide web screens, so the
 * phone layout and Android keep their own headers.
 *
 * It sets no width or outer padding of its own: put it in the same container
 * as the page content, so the title lines up with what is under it.
 */
import React, { useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeProvider';
import { cssVars, injectStylesheet } from './webTheme';

export interface PageAction {
  label: string;
  onPress: () => void;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  /** `primary`: filled Aurora. `secondary` (default): outlined. `danger`: the alarm gradient. */
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
}

export interface PageHeaderProps {
  /** Where this page sits, shown in the masthead and the eyebrow, e.g. "Profile". */
  section?: string;
  /** The eyebrow number, e.g. "03". */
  index?: string;
  title: string;
  /** Words after the title, drawn in the Aurora gradient. */
  accent?: string;
  lede?: React.ReactNode;
  onBack?: () => void;
  backLabel?: string;
  actions?: PageAction[];
  /** Smaller title, no masthead: for a header inside a pane. */
  compact?: boolean;
}

const Clock: React.FC = () => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <>
      <span className="ph-live">
        <i />
        <span className="ph-num">
          {now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
        </span>
      </span>
      <span className="ph-sep" />
      <span>{now.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</span>
    </>
  );
};

export const PageHeader: React.FC<PageHeaderProps> = ({
  section,
  index,
  title,
  accent,
  lede,
  onBack,
  backLabel = 'Back',
  actions = [],
  compact,
}) => {
  const { t, g } = useTheme();
  injectStylesheet('meridian-page-header', CSS);

  return (
    <div className={`ph${compact ? ' compact' : ''}`} style={cssVars(t, g)}>
      {compact ? null : (
        <div className="ph-mast">
          <Clock />
          {section ? <span className="ph-crumb">Meridian · {section}</span> : null}
        </div>
      )}
      <div className="ph-row">
        <div className="ph-text">
          {onBack ? (
            <button type="button" className="ph-back" onClick={onBack}>
              <Ionicons name="arrow-back" size={16} color={t.text} />
              {backLabel}
            </button>
          ) : null}
          {index || (section && !compact) ? (
            <div className="ph-eyebrow">
              {index ? <span className="ph-k">{index}</span> : null}
              {section && !compact ? <span>{section}</span> : null}
            </div>
          ) : null}
          <h1 className="ph-title">
            {title}
            {accent ? (
              <>
                {' '}
                <span className="ph-accent">{accent}</span>
              </>
            ) : null}
          </h1>
          {lede ? <p className="ph-lede">{lede}</p> : null}
        </div>
        {actions.length ? (
          <div className="ph-actions">
            {actions.map((a) => (
              <button
                key={a.label}
                type="button"
                className={`ph-btn ${a.kind ?? 'secondary'}`}
                onClick={a.onPress}
                disabled={a.disabled}
              >
                {a.icon ? (
                  <Ionicons
                    name={a.icon}
                    size={17}
                    color={a.kind === 'primary' || a.kind === 'danger' ? '#FFFFFF' : t.brandStrong}
                  />
                ) : null}
                {a.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
};

const CSS = `
.ph{position:relative;font-family:var(--body);color:var(--ink);padding-bottom:28px;margin-bottom:28px;border-bottom:1px solid var(--rule)}
.ph *{box-sizing:border-box}
.ph.compact{padding-bottom:18px;margin-bottom:22px}
.ph :where(button){font:inherit;color:inherit;background:none;border:0;margin:0;padding:0;cursor:pointer}
.ph :where(button):focus-visible{outline:2px solid var(--brand);outline-offset:3px}
.ph-mast{display:flex;align-items:center;gap:18px;height:52px;margin-bottom:30px;border-bottom:1px solid var(--rule);
  font-family:var(--mono);font-size:11px;letter-spacing:.09em;text-transform:uppercase;color:var(--ink-3)}
.ph-live{display:inline-flex;align-items:center;gap:8px;color:var(--ink-2)}
.ph-live i{width:7px;height:7px;border-radius:50%;background:var(--ok);animation:ph-beat 2.4s infinite}
@keyframes ph-beat{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--ok) 55%,transparent)}70%,100%{box-shadow:0 0 0 7px transparent}}
.ph-num{font-variant-numeric:tabular-nums}
.ph-sep{width:1px;height:14px;background:var(--rule-2)}
.ph-crumb{margin-left:auto}
.ph-row{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;flex-wrap:wrap}
.ph-text{min-width:0;flex:1 1 420px;animation:ph-rise .8s var(--ease) both}
@keyframes ph-rise{from{opacity:0;transform:translateY(14px)}}
.ph-back{display:inline-flex;align-items:center;gap:8px;margin-bottom:18px;padding:7px 14px 7px 11px;border-radius:999px;
  border:1px solid var(--rule-2);background:var(--surface);font-family:var(--body-semi);font-size:13.5px;
  box-shadow:0 1px 2px var(--rule);transition:border-color .2s,transform .2s var(--ease)}
.ph-back:hover{border-color:var(--brand);transform:translateX(-2px)}
.ph-eyebrow{display:flex;align-items:center;gap:12px;margin-bottom:10px;font-family:var(--mono);font-size:11px;letter-spacing:.09em;
  text-transform:uppercase;color:var(--ink-3)}
.ph-k{color:var(--brand)}
.ph-title{margin:0;font-family:var(--display-semi);font-weight:normal;font-size:clamp(34px,4vw,54px);line-height:1.04;letter-spacing:-.035em;color:var(--ink)}
.ph.compact .ph-title{font-size:28px;letter-spacing:-.025em}
.ph-accent{background:linear-gradient(100deg,var(--a1),var(--a2) 45%,var(--a3));-webkit-background-clip:text;background-clip:text;color:transparent}
.ph-lede{margin:14px 0 0;max-width:62ch;font-size:16.5px;line-height:1.55;color:var(--ink-2)}
.ph.compact .ph-lede{font-size:14.5px;margin-top:8px}
.ph-actions{display:flex;gap:10px;flex-wrap:wrap;animation:ph-rise .8s var(--ease) .12s both}
.ph-btn{display:inline-flex;align-items:center;gap:8px;height:44px;padding:0 18px;border-radius:999px;font-family:var(--body-semi);font-size:14.5px;
  white-space:nowrap;transition:transform .25s var(--ease),box-shadow .25s,background-color .2s,border-color .2s,color .2s}
.ph-btn.secondary{border:1px solid var(--rule-2);background:var(--surface);color:var(--brand-strong);box-shadow:0 1px 2px var(--rule)}
.ph-btn.secondary:hover{border-color:var(--brand);transform:translateY(-1px);box-shadow:0 10px 20px -12px color-mix(in srgb,var(--brand) 60%,transparent)}
.ph-btn.primary{background:linear-gradient(100deg,var(--a2),var(--a3));color:#fff;
  box-shadow:0 12px 24px -14px color-mix(in srgb,var(--a3) 80%,transparent)}
.ph-btn.danger{background:linear-gradient(135deg,var(--alarm-1),var(--alarm-2));color:#fff;
  box-shadow:0 12px 24px -14px color-mix(in srgb,var(--alarm-2) 80%,transparent)}
.ph-btn.primary:hover,.ph-btn.danger:hover{transform:translateY(-2px)}
.ph-btn:active{transform:scale(.98)}
.ph-btn:disabled{opacity:.5;cursor:default;transform:none}
@media (prefers-reduced-motion:reduce){.ph *{animation:none!important;transition:none!important}}
`;

export default PageHeader;
