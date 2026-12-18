/**
 * The web Home dashboard, tablet width and up. Nakib's redesign mockup
 * (`docs/web/redesign/home-demo.html`) built for real, on live data, in
 * Meridian's Aurora palette instead of the mockup's paper-and-ink one.
 *
 * ## Why DOM and a stylesheet, not React Native views
 *
 * This file only ever runs in a browser (Metro picks `.web.tsx` on web; native
 * gets the stub in `HomeDashboard.tsx`). The design leans on things RN styles
 * cannot express: container queries for the columns, CSS keyframes for the
 * radar and the entrance, `:hover` / `:focus-visible` on every control, and
 * `background-clip: text`. `platform/maps.web.tsx` set the precedent of a
 * scoped stylesheet plus raw elements for exactly this reason.
 *
 * Colour still comes from `useTheme()`: the palette is handed to the
 * stylesheet as CSS variables on the root element, so light/dark and any
 * future palette change follow automatically. The only literals are the
 * severity colours, which come from `RISK_SEVERITY_BANDS` so Home and the Map
 * pins agree.
 *
 * ## What changed from the mockup, on purpose
 *
 * * **Colour:** Aurora (cyan → sky → azure) for chrome, the alarm gradient for
 *   SOS only. The mockup's signal orange is gone, so warm still means danger.
 * * **Type:** Sora and Inter (the app's faces) instead of Newsreader and
 *   Schibsted Grotesk. Same sizes and rhythm. The CSP only allows self-hosted
 *   fonts anyway.
 * * **Buttons look like buttons.** In the mockup the quick actions, the
 *   "Open the map" links and the headlines were plain text until hovered. Here
 *   each is a bordered, filled control with a visible arrow, a hover state and a
 *   pressed state, so it reads as clickable before the pointer gets there.
 * * **No paper grain, no demo panel, no toasts.** Every control navigates for
 *   real; SOS starts the real SOS flow.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { useTheme } from '../../theme/ThemeProvider';
import { fontFamily } from '../../theme/type';
import { riskBand } from '../../components/RiskFlagSheet';
import { outletName } from '../../features/risk/news';
import { DEFAULT_MAP_REGION } from '../../constants';
import {
  bandCounts,
  greetingFor,
  guardianRows,
  guardianTitle,
  isBangla,
  plotBox,
  worstFlag,
  type GuardianIcon,
  type HomeDashboardProps,
} from './dashboard';

// ---------------------------------------------------------------------------
// Icons: the mockup's line set, drawn inline so they take `currentColor`.
// ---------------------------------------------------------------------------

const ICONS = {
  flag: 'M5.5 21V4h11.5l-2 4.2 2 4.3H5.5',
  pin: 'M12 21s-7-6-7-11.4a7 7 0 0 1 14 0C19 15 12 21 12 21z',
  arrow: 'M4.5 12h15M13.5 6l6 6-6 6',
  ne: 'M7 17 17 7M8.5 7H17v8.5',
  alert: 'M12 7v6M12 16.8v.2',
  mic: 'M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21',
} as const;

const Icon: React.FC<{ name: keyof typeof ICONS | 'route' | 'people' | GuardianIcon; className?: string }> = ({
  name,
  className = 'i',
}) => {
  const svg = (children: React.ReactNode) => (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
  switch (name) {
    case 'route':
      return svg(
        <>
          <circle cx="6" cy="18" r="2.2" />
          <circle cx="18" cy="6" r="2.2" />
          <path d="M6 15.8V14a4 4 0 0 1 4-4h4a4 4 0 0 0 4-4" strokeDasharray="2.2 2.4" />
        </>,
      );
    case 'people':
      return svg(
        <>
          <circle cx="9" cy="8" r="3.4" />
          <path d="M2.8 20c.8-3.4 3.3-5.4 6.2-5.4s5.4 2 6.2 5.4M15.8 4.8a3.4 3.4 0 0 1 0 6.4M17.6 14.9c1.9.8 3.1 2.4 3.6 5.1" />
        </>,
      );
    case 'pin':
      return svg(
        <>
          <path d={ICONS.pin} />
          <circle cx="12" cy="9.6" r="2.4" />
        </>,
      );
    case 'target':
      return svg(
        <>
          <circle cx="12" cy="12" r="7" />
          <circle cx="12" cy="12" r="2.2" />
          <path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5" />
        </>,
      );
    case 'mic':
      return svg(
        <>
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d={ICONS.mic} />
        </>,
      );
    case 'shake':
      return svg(
        <>
          <rect x="7.5" y="3" width="9" height="18" rx="2" />
          <path d="M3.5 8.5v7M20.5 8.5v7M11 17.5h2" />
        </>,
      );
    default:
      return svg(<path d={ICONS[name]} />);
  }
};

// ---------------------------------------------------------------------------
// Contour lines: decorative, generated, so there is no image to load.
// ---------------------------------------------------------------------------

function contours(centres: [number, number, number][], rings: number, seed: number) {
  const out: { d: string; delay: number }[] = [];
  centres.forEach(([cx, cy, step], c) => {
    for (let k = 1; k <= rings; k += 1) {
      const r = k * step;
      let d = '';
      for (let a = 0; a <= 120; a += 1) {
        const t = (a / 120) * Math.PI * 2;
        const rr = r * (1 + 0.16 * Math.sin(3 * t + seed + k * 0.35 + c) + 0.07 * Math.sin(5 * t - seed * 2 + k * 0.6));
        d += `${a ? 'L' : 'M'}${(cx + rr * Math.cos(t) * 1.25).toFixed(1)} ${(cy + rr * Math.sin(t)).toFixed(1)}`;
      }
      out.push({ d: `${d}Z`, delay: (c * rings + k) * 60 });
    }
  });
  return out;
}

const BG_CONTOURS = contours([[620, 260, 34]], 9, 0.4);
const PLOT_CONTOURS = contours([[140, 150, 26], [300, 290, 20]], 7, 1.3);

// ---------------------------------------------------------------------------
// Small hooks
// ---------------------------------------------------------------------------

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Counts from 0 to `to`. Starts shortly after the data arrives rather than on a
 * fixed entrance schedule: the mockup's delays assumed data that was already
 * there, and live data can land seconds after the page.
 */
function useCountUp(to: number, delayMs = 250) {
  const [value, setValue] = useState(reducedMotion() ? to : 0);
  useEffect(() => {
    if (reducedMotion()) {
      setValue(to);
      return;
    }
    let frame = 0;
    const start = setTimeout(() => {
      const t0 = performance.now();
      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / 1100);
        setValue(Math.round(to * (p === 1 ? 1 : 1 - Math.pow(2, -10 * p))));
        if (p < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    }, delayMs);
    // A background tab pauses requestAnimationFrame, which would leave the
    // number stuck part-way. Whatever happens, it ends on the real count.
    const settle = setTimeout(() => setValue(to), delayMs + 1300);
    return () => {
      clearTimeout(start);
      clearTimeout(settle);
      cancelAnimationFrame(frame);
    };
  }, [to, delayMs]);
  return value;
}

/** Its own component so the once-a-second tick re-renders two spans, not the page. */
const Clock: React.FC = () => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <>
      <span className="live">
        <i />
        <span className="num">
          {now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
        </span>
      </span>
      <span className="sep" />
      <span className="date">
        {now.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
      </span>
    </>
  );
};

function when(iso: string | null): string {
  if (!iso) return '';
  const at = new Date(iso);
  const today = new Date().toDateString() === at.toDateString();
  return today
    ? at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

export const HomeDashboard: React.FC<HomeDashboardProps> = (props) => {
  const { t, g, mode } = useTheme();
  useStylesheet();

  // The palette, handed to the stylesheet. `rule-2` is a stronger hairline
  // than any palette token: control borders need to show on both `bg` and
  // `surface`, and `line` is tuned to disappear into a card edge.
  const vars = {
    '--bg': t.bg,
    '--surface': t.surface,
    '--inset': t.fillSoft,
    '--ink': t.text,
    '--ink-2': t.textSoft,
    '--ink-3': t.textFaint,
    '--rule': t.line,
    '--rule-2': mode === 'dark' ? 'rgba(148, 163, 184, 0.30)' : 'rgba(15, 23, 42, 0.17)',
    '--brand': t.brand,
    '--brand-strong': t.brandStrong,
    '--brand-soft': t.brandSoft,
    '--on-brand': t.onBrand,
    '--a1': t.auroraStops[0],
    '--a2': t.auroraStops[1],
    '--a3': t.auroraStops[2],
    '--alarm-1': g.alarm[0],
    '--alarm-2': g.alarm[1],
    '--ok': t.ok,
    '--ok-soft': t.okSoft,
    '--warn': t.warn,
    '--warn-soft': t.warnSoft,
    '--danger': t.danger,
    '--shadow': t.shadow,
    '--display': `${fontFamily.display}, system-ui, sans-serif`,
    '--display-semi': `${fontFamily.displaySemi}, system-ui, sans-serif`,
    '--body': `${fontFamily.body}, system-ui, sans-serif`,
    '--body-med': `${fontFamily.bodyMedium}, system-ui, sans-serif`,
    '--body-semi': `${fontFamily.bodySemi}, system-ui, sans-serif`,
  } as React.CSSProperties;

  return (
    <View style={{ flex: 1 }}>
      <div className="mhd" style={vars}>
        <div className="glow" aria-hidden="true" />
        <svg className="contours-bg" viewBox="0 0 900 640" aria-hidden="true">
          {BG_CONTOURS.map((p, i) => (
            <path key={i} d={p.d} />
          ))}
        </svg>

        <div className="wrap">
          <header className="masthead mono fade">
            <Clock />
            <div className="right">
              <span className="coords">
                Reading Dhaka · {DEFAULT_MAP_REGION.latitude.toFixed(4)}° N{' '}
                {DEFAULT_MAP_REGION.longitude.toFixed(4)}° E
              </span>
            </div>
          </header>

          <Hero {...props} />

          <div className="row2">
            <section className="rise" style={{ '--d': '900ms' } as React.CSSProperties} aria-labelledby="mhd-risk">
              <SectionHead index="01" id="mhd-risk" title="Risk on the map" sub="Dhaka, right now" action="Open the map" onAction={props.onMap} />
              <Risk {...props} />
            </section>

            <section className="rise" style={{ '--d': '1000ms' } as React.CSSProperties} aria-labelledby="mhd-guard">
              <SectionHead index="02" id="mhd-guard" title="Guardian" action="Open Guardian" onAction={props.onGuardian} />
              <Guardian {...props} />
            </section>
          </div>

          <section className="rise news-sec" style={{ '--d': '1100ms' } as React.CSSProperties} aria-labelledby="mhd-news">
            <SectionHead
              index="03"
              id="mhd-news"
              title="In the news"
              sub="Headlines that put a flag on the map"
              action="See everything we read"
              onAction={props.onNews}
            />
            <News {...props} />
          </section>
        </div>
      </div>
    </View>
  );
};

// ---------------------------------------------------------------------------
// Hero: greeting, status line, quick actions, SOS
// ---------------------------------------------------------------------------

const Hero: React.FC<HomeDashboardProps> = ({ firstName, summary, guardian, onSos, onReport, onRoute, onMap, onContacts }) => {
  const greeting = greetingFor(new Date().getHours());
  const words = `${greeting},`.split(' ');

  const actions = [
    { key: 'report', icon: 'flag' as const, label: 'Report crime', hint: 'Add a flag', onPress: onReport },
    { key: 'route', icon: 'route' as const, label: 'Plan a route', hint: 'Safer path', onPress: onRoute },
    { key: 'map', icon: 'pin' as const, label: 'Live map', hint: 'Risk nearby', onPress: onMap },
    { key: 'contacts', icon: 'people' as const, label: 'Contacts', hint: 'Who we call', onPress: onContacts },
  ];

  return (
    <section className="hero">
      <div className="intro">
        <h1 className="hello">
          {words.map((w, i) => (
            <React.Fragment key={i}>
              <span className="w">
                <span style={{ '--i': i } as React.CSSProperties}>{w}</span>
              </span>{' '}
            </React.Fragment>
          ))}
          <span className="w">
            <span className="name" style={{ '--i': words.length } as React.CSSProperties}>
              {firstName}.
            </span>
          </span>
        </h1>
        <p className="lede rise" style={{ '--d': '520ms' } as React.CSSProperties}>
          <Lede summary={summary} guardian={guardian} />
        </p>
      </div>

      <nav className="actions" aria-label="Quick actions">
        {actions.map((a, i) => (
          <button
            key={a.key}
            type="button"
            className="act rise"
            style={{ '--d': `${620 + i * 60}ms` } as React.CSSProperties}
            onClick={a.onPress}
          >
            <span className="ic">
              <Icon name={a.icon} />
            </span>
            <span className="t">
              <b>{a.label}</b>
              <small>{a.hint}</small>
            </span>
            <span className="go">
              <Icon name="ne" />
            </span>
          </button>
        ))}
      </nav>

      <div className="sos-cell rise" style={{ '--d': '300ms' } as React.CSSProperties}>
        <button type="button" className="sos" onClick={onSos} aria-label="Send an SOS">
          <span className="radar" aria-hidden="true">
            <span className="ring" />
            <span className="ring" />
            <span className="ring" />
            <span className="static" />
            <span className="static" />
            <span className="static" />
            <span className="sweep" />
            <span className="core" />
          </span>
          <span className="top">
            <span className="mono ready">
              <i />
              Emergency · Ready
            </span>
          </span>
          <span className="word">SOS</span>
          <span className="foot">
            <span className="foot-text">Sends your location to your emergency contacts.</span>
            <span className="press">
              Press to start <Icon name="arrow" />
            </span>
          </span>
        </button>
      </div>
    </section>
  );
};

const Lede: React.FC<Pick<HomeDashboardProps, 'summary' | 'guardian'>> = ({ summary, guardian }) => {
  const rows = guardianRows(guardian);
  const active = rows.filter((r) => r.on).length;
  const warn = rows.some((r) => r.warn);

  const g = warn ? (
    <>
      Risk zone alerts are <span className="tag warn">ON · NOT RUNNING</span>
    </>
  ) : active === 0 ? (
    'Nothing is armed on this device'
  ) : active === rows.length ? (
    'All three protections are armed'
  ) : (
    `${active} of ${rows.length} protections armed`
  );

  let map: React.ReactNode;
  if (summary.loading) map = '. Reading the map…';
  else if (summary.failed) map = '. The map could not be read just now.';
  else if (summary.flags.length === 0) map = ' and nothing is flagged on the map.';
  else {
    const top = worstFlag(summary.flags);
    const n = summary.flags.length;
    map = (
      <>
        {' '}and the map shows{' '}
        <b>
          {n} active {n === 1 ? 'flag' : 'flags'}
        </b>{' '}
        around Dhaka, the highest at {top ? riskBand(top.severityNow).label.toLowerCase() : 'low'}.
      </>
    );
  }
  return (
    <>
      {g}
      {map}
    </>
  );
};

// ---------------------------------------------------------------------------
// Section head, with its action as a real button
// ---------------------------------------------------------------------------

const SectionHead: React.FC<{
  index: string;
  id: string;
  title: string;
  sub?: string;
  action: string;
  onAction: () => void;
}> = ({ index, id, title, sub, action, onAction }) => (
  <div className="sec-head">
    <span className="mono k">{index}</span>
    <h2 id={id}>{title}</h2>
    {sub ? <span className="sub">{sub}</span> : null}
    <button type="button" className="more" onClick={onAction}>
      {action} <Icon name="arrow" />
    </button>
  </div>
);

// ---------------------------------------------------------------------------
// Risk
// ---------------------------------------------------------------------------

const Risk: React.FC<HomeDashboardProps> = ({ summary, onMap }) => {
  const { loading, failed, flags } = summary;
  const [tip, setTip] = useState<number | null>(null);
  const count = useCountUp(flags.length);

  const box = useMemo(() => plotBox(flags), [flags]);
  // Low severity drawn first, so the worst dots sit on top.
  const order = useMemo(() => [...flags].sort((a, b) => a.severityNow - b.severityNow), [flags]);
  const top = worstFlag(flags);
  const counts = bandCounts(flags);

  if (loading) {
    return (
      <div className="risk-body">
        <div>
          <span className="sk" style={{ width: 120, height: 96 }} />
          <span className="sk" style={{ width: '70%', height: 14, marginTop: 18 }} />
          <span className="sk" style={{ width: '100%', height: 10, marginTop: 26 }} />
          <span className="sk" style={{ width: '85%', height: 14, marginTop: 30 }} />
        </div>
        <div className="plot">
          <div className="grid" />
          <div className="scan" />
        </div>
      </div>
    );
  }

  if (failed) {
    return <p className="note err">Could not load the map's risk reading. Open the map to try again.</p>;
  }

  const tipFlag = tip !== null ? order[tip] : undefined;
  const tipX = tipFlag ? box.x(tipFlag.lon) : 0;
  const tipY = tipFlag ? box.y(tipFlag.lat) : 0;

  return (
    <div className="risk-body">
      <div>
        {flags.length ? (
          <>
            <p className="big num">{count}</p>
            <div className="big-cap">
              <b>active {flags.length === 1 ? 'flag' : 'flags'}</b> across the city
            </div>
            <div className="bar" aria-hidden="true">
              {counts.map((c, i) => (
                <span
                  key={c.label}
                  style={{ flex: c.count, background: c.color, animationDelay: `${300 + i * 150}ms` }}
                />
              ))}
            </div>
            <div className="legend">
              {counts.map((c) => (
                <span key={c.label}>
                  <i style={{ background: c.color }} />
                  <b>{c.count}</b> {c.label}
                </span>
              ))}
            </div>
            {top ? (
              <div className="worst">
                <span className="mono">Highest right now · {riskBand(top.severityNow).label}</span>
                <q>{top.mobilityStatement}</q>
              </div>
            ) : null}
          </>
        ) : (
          <>
            <p className="empty-title">Nothing flagged right now</p>
            <div className="big-cap">The map is clear for the area we read.</div>
          </>
        )}
      </div>

      <div className="plot">
        <div className="grid" />
        <svg className="topo" viewBox="0 0 400 400" preserveAspectRatio="none" aria-hidden="true">
          {PLOT_CONTOURS.map((p, i) => (
            <path key={i} d={p.d} pathLength={1} style={{ animationDelay: `${p.delay}ms` }} />
          ))}
        </svg>
        <span className="tick" style={{ left: 10, top: 10 }}>
          {box.maxLat.toFixed(2)}°N
        </span>
        <span className="tick" style={{ left: 10, bottom: 10 }}>
          {box.minLat.toFixed(2)}°N
        </span>
        <span className="tick" style={{ right: 10, bottom: 10 }}>
          {box.maxLon.toFixed(2)}°E
        </span>
        <span
          className="cross"
          style={{ left: `${box.x(DEFAULT_MAP_REGION.longitude)}%`, top: `${box.y(DEFAULT_MAP_REGION.latitude)}%` }}
        />
        {order.map((f, i) => {
          const band = riskBand(f.severityNow);
          const size = 9 + f.severityNow / 4;
          return (
            <button
              key={f.flagId}
              type="button"
              className={`dot${f === top ? ' top' : ''}`}
              aria-label={`${band.label}: ${f.mobilityStatement}. Open the map`}
              onMouseEnter={() => setTip(i)}
              onMouseLeave={() => setTip(null)}
              onFocus={() => setTip(i)}
              onBlur={() => setTip(null)}
              onClick={onMap}
              style={{
                left: `${box.x(f.lon)}%`,
                top: `${box.y(f.lat)}%`,
                width: size,
                height: size,
                background: band.color,
                color: band.color,
                animationDelay: `${400 + i * 50}ms`,
              }}
            />
          );
        })}
        {tipFlag ? (
          <div
            className="tip on"
            role="tooltip"
            style={{
              // Flip to the dot's left once it is past the middle, and above it
              // near the bottom, so the tip never runs off the plot.
              ...(tipX > 55 ? { right: `calc(${100 - tipX}% + 14px)` } : { left: `calc(${tipX}% + 14px)` }),
              ...(tipY > 70 ? { bottom: `calc(${100 - tipY}% + 8px)` } : { top: `calc(${tipY}% - 8px)` }),
            }}
          >
            <span className="mono">
              {riskBand(tipFlag.severityNow).label} · {Math.round(tipFlag.severityNow)}/100
            </span>
            {tipFlag.mobilityStatement}
          </div>
        ) : null}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Guardian
// ---------------------------------------------------------------------------

const Guardian: React.FC<HomeDashboardProps> = ({ guardian, onGuardian }) => {
  const rows = guardianRows(guardian);
  const active = rows.filter((r) => r.on).length;
  return (
    <div className="guard">
      <p className="g-title">{guardianTitle(rows)}</p>
      <div className="meter" aria-hidden="true">
        {rows.map((r, i) => (
          <span
            key={r.key}
            className={r.on ? 'on' : r.warn ? 'warn' : ''}
            style={{ '--d': `${1200 + i * 120}ms` } as React.CSSProperties}
          />
        ))}
      </div>
      <div className="meter-cap mono">
        <span>Armed</span>
        <span className="num">
          {active} / {rows.length}
        </span>
      </div>
      <div className="g-rows">
        {rows.map((r) => (
          <div key={r.key} className={`g-row${r.warn ? ' warn' : r.on ? ' on' : ''}`}>
            <span className="ic">
              <Icon name={r.icon} />
            </span>
            <span>
              <b>{r.label}</b>
              <small>{r.detail}</small>
            </span>
            <span className="state">{r.warn ? 'CHECK' : r.on ? 'ON' : 'OFF'}</span>
          </div>
        ))}
      </div>
      <button type="button" className="g-cta" onClick={onGuardian}>
        {active === rows.length ? 'Review protections' : 'Turn on protections'}
        <Icon name="arrow" />
      </button>
    </div>
  );
};

// ---------------------------------------------------------------------------
// News
// ---------------------------------------------------------------------------

const News: React.FC<HomeDashboardProps> = ({ summary, onNews }) => {
  const { loading, failed, news } = summary;
  if (loading) {
    return (
      <div className="news">
        {[0, 1, 2].map((i) => (
          <div key={i} className="story skel">
            <span className="sk" style={{ width: '45%', height: 11 }} />
            <span className="sk" style={{ width: '95%', height: 20 }} />
            <span className="sk" style={{ width: '70%', height: 20 }} />
          </div>
        ))}
      </div>
    );
  }
  if (news.length === 0) {
    return (
      <p className="note">
        {failed
          ? 'Could not load the headlines.'
          : 'No articles read yet. Headlines that produce a flag on the map show up here.'}
      </p>
    );
  }
  return (
    <div className="news">
      {news.slice(0, 3).map((entry, i) => {
        const title = entry.title ?? 'Untitled article';
        return (
          <button key={entry.key} type="button" className="story" onClick={onNews}>
            <span className="meta mono">
              <span className="o">{outletName(entry.outletId)}</span>
              <span>·</span>
              <span>{when(entry.publishedAt)}</span>
            </span>
            <span className="h3" lang={isBangla(title) ? 'bn' : undefined}>
              {title}
            </span>
            <span className="story-foot">
              <span className="n num">0{i + 1}</span>
              <span className="read">
                Read <Icon name="arrow" />
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Stylesheet
// ---------------------------------------------------------------------------

const STYLE_ID = 'meridian-home-dashboard';

/** Injected once, on first mount, and left in place: it is scoped to `.mhd`. */
function useStylesheet() {
  const done = useRef(false);
  if (!done.current && typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
    const el = document.createElement('style');
    el.id = STYLE_ID;
    el.textContent = CSS;
    document.head.appendChild(el);
  }
  done.current = true;
}

const CSS = `
.mhd{
  --mono:ui-monospace,"Cascadia Mono","SF Mono",Consolas,monospace;
  --bangla:"Noto Sans Bengali","Hind Siliguri","Nirmala UI",var(--body);
  --ease:cubic-bezier(.2,.7,.1,1);
  position:relative;height:100%;overflow-x:hidden;overflow-y:auto;
  background:var(--bg);color:var(--ink);
  font-family:var(--body);font-size:15px;line-height:1.5;
  -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;
  container-type:inline-size;
}
.mhd *,.mhd *::before,.mhd *::after{box-sizing:border-box}
.mhd p,.mhd h1,.mhd h2{margin:0}
.mhd b{font-family:var(--body-semi);font-weight:normal}
.mhd button{font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer;text-align:inherit}
.mhd :focus-visible{outline:2px solid var(--brand);outline-offset:3px}
.mhd svg.i{width:20px;height:20px;flex:none;stroke:currentColor;fill:none;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.mhd .mono{font-family:var(--mono);font-size:11px;letter-spacing:.09em;text-transform:uppercase}
.mhd .num{font-variant-numeric:tabular-nums}

/* Aurora light in the corner, and the contour lines, both behind everything */
.mhd .glow{position:absolute;right:-260px;top:-300px;width:980px;height:820px;pointer-events:none;
  background:radial-gradient(closest-side,color-mix(in srgb,var(--a1) 26%,transparent),color-mix(in srgb,var(--a3) 8%,transparent) 60%,transparent);
  filter:blur(10px)}
.mhd .contours-bg{position:absolute;right:-120px;top:-40px;width:900px;height:640px;pointer-events:none;
  stroke:var(--brand);opacity:.16;fill:none;stroke-width:1;animation:mhd-drift 38s ease-in-out infinite alternate}
@keyframes mhd-drift{to{transform:translate(-50px,18px) rotate(-2deg)}}

.mhd .wrap{position:relative;max-width:1280px;margin:0 auto;padding:0 48px 72px}

/* masthead */
.mhd .masthead{display:flex;align-items:center;gap:18px;height:52px;border-bottom:1px solid var(--rule);color:var(--ink-3)}
.mhd .masthead .live{display:inline-flex;align-items:center;gap:8px;color:var(--ink-2)}
.mhd .masthead .live i{width:7px;height:7px;border-radius:50%;background:var(--ok);animation:mhd-beat 2.4s infinite}
.mhd .masthead .sep{width:1px;height:14px;background:var(--rule-2)}
.mhd .masthead .right{margin-left:auto;display:flex;gap:18px;align-items:center}
@keyframes mhd-beat{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--ok) 55%,transparent)}70%,100%{box-shadow:0 0 0 7px transparent}}

/* hero */
.mhd .hero{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);grid-template-areas:"intro sos" "acts sos";
  grid-template-rows:auto 1fr;column-gap:40px;padding:44px 0 52px}
.mhd .hero .intro{grid-area:intro}
.mhd .hero .actions{grid-area:acts;align-self:start}
.mhd .hero .sos-cell{grid-area:sos}

.mhd .hello{font-family:var(--display-semi);font-weight:normal;font-size:clamp(40px,5.2cqi,74px);line-height:1.04;letter-spacing:-.035em;margin-top:6px;color:var(--ink)}
.mhd .hello .w{display:inline-block;overflow:hidden;vertical-align:top;padding:0 .06em .1em 0;margin-right:-.06em}
.mhd .hello .w>span{display:inline-block;animation:mhd-word 1.05s var(--ease) both;animation-delay:calc(var(--i) * 80ms + 120ms)}
.mhd .hello .name{background:linear-gradient(100deg,var(--a1),var(--a2) 45%,var(--a3));-webkit-background-clip:text;background-clip:text;color:transparent}
@keyframes mhd-word{from{transform:translateY(108%)}}
.mhd .lede{font-size:18px;line-height:1.55;color:var(--ink-2);max-width:46ch;margin-top:20px;text-wrap:pretty}
.mhd .lede b{color:var(--ink)}
.mhd .tag{display:inline-block;font-family:var(--mono);font-size:11px;line-height:1;letter-spacing:.06em;padding:4px 7px 3px;border-radius:4px;vertical-align:2px;margin:0 2px}
.mhd .tag.warn{background:var(--warn-soft);color:var(--warn)}

/* quick actions: real buttons. Filled, bordered, an arrow disc on the right,
   and a hover that lifts and turns the arrow blue -- clickable before hover. */
.mhd .actions{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:36px}
.mhd .act{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:14px;min-height:78px;
  padding:14px 14px 14px 16px;border-radius:16px;background:var(--surface);border:1px solid var(--rule-2);
  box-shadow:0 1px 2px var(--rule),0 10px 22px -16px var(--shadow);
  transition:transform .25s var(--ease),border-color .25s,box-shadow .25s,background-color .25s}
.mhd .act .ic{width:44px;height:44px;border-radius:12px;display:grid;place-items:center;background:var(--brand-soft);color:var(--brand-strong);transition:transform .45s var(--ease)}
.mhd .act .ic svg{width:22px;height:22px}
.mhd .act .t{display:flex;flex-direction:column;min-width:0}
.mhd .act .t b{font-size:16px;letter-spacing:-.01em;color:var(--ink)}
.mhd .act .t small{font-size:13px;color:var(--ink-3)}
.mhd .act .go{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;border:1px solid var(--rule-2);color:var(--ink-2);
  transition:background-color .25s,border-color .25s,color .25s}
.mhd .act .go svg{width:16px;height:16px;transition:transform .35s var(--ease)}
.mhd .act:hover{transform:translateY(-2px);border-color:var(--brand);box-shadow:0 16px 30px -16px color-mix(in srgb,var(--brand) 60%,transparent)}
.mhd .act:hover .ic{transform:rotate(-8deg)}
.mhd .act:hover .go{background:var(--brand);border-color:var(--brand);color:var(--on-brand)}
.mhd .act:hover .go svg{transform:translate(2px,-2px)}
.mhd .act:active{transform:translateY(0) scale(.985)}

/* SOS: the one warm thing on the page, in the app's alarm gradient */
.mhd .sos{position:relative;overflow:hidden;isolation:isolate;width:100%;height:100%;min-height:420px;border-radius:22px;
  display:flex;flex-direction:column;justify-content:space-between;padding:26px 28px 28px;color:#fff;
  background:radial-gradient(120% 90% at 85% 45%,color-mix(in srgb,var(--alarm-1) 80%,#ffd1d8) 0%,transparent 55%),
    linear-gradient(140deg,var(--alarm-1),var(--alarm-2));
  box-shadow:0 30px 60px -30px color-mix(in srgb,var(--alarm-2) 75%,transparent);
  transition:transform .5s var(--ease),box-shadow .5s var(--ease)}
.mhd .sos:hover{transform:translateY(-3px);box-shadow:0 36px 70px -30px color-mix(in srgb,var(--alarm-2) 85%,transparent)}
.mhd .sos:active{transform:translateY(0) scale(.99)}
.mhd .sos:focus-visible{outline-color:var(--alarm-2);outline-offset:4px}
.mhd .sos .top,.mhd .sos .word,.mhd .sos .foot{position:relative;z-index:2}
.mhd .sos .top{display:flex;justify-content:space-between;align-items:center}
.mhd .sos .ready{display:inline-flex;align-items:center;gap:7px;opacity:.9}
.mhd .sos .ready i{width:7px;height:7px;border-radius:50%;background:#fff;animation:mhd-blink 1.6s steps(2) infinite}
@keyframes mhd-blink{50%{opacity:.25}}
.mhd .sos .word{display:block;font-family:var(--display);font-weight:normal;font-size:clamp(100px,12cqi,168px);line-height:.8;letter-spacing:-.06em;margin-left:-6px}
.mhd .sos .foot{display:flex;align-items:flex-end;justify-content:space-between;gap:20px}
.mhd .sos .foot-text{font-size:16px;line-height:1.4;max-width:24ch;opacity:.95}
.mhd .sos .press{display:inline-flex;align-items:center;gap:10px;padding:12px 16px 12px 18px;border-radius:99px;background:#fff;color:var(--alarm-2);
  font-family:var(--body-semi);white-space:nowrap;box-shadow:0 6px 16px -6px rgba(0,0,0,.25);transition:gap .35s var(--ease)}
.mhd .sos:hover .press{gap:16px}
.mhd .sos .radar{position:absolute;width:520px;height:520px;right:-200px;top:-190px;z-index:1;pointer-events:none}
.mhd .sos .ring{position:absolute;inset:0;border-radius:50%;border:1.5px solid rgba(255,255,255,.6);animation:mhd-ping 3.6s cubic-bezier(.15,.5,.35,1) infinite;opacity:0}
.mhd .sos .ring:nth-child(2){animation-delay:1.2s}
.mhd .sos .ring:nth-child(3){animation-delay:2.4s}
.mhd .sos .static{position:absolute;inset:0;border-radius:50%;border:1px dashed rgba(255,255,255,.24)}
.mhd .sos .static:nth-child(5){inset:22%}
.mhd .sos .static:nth-child(6){inset:38%;border-style:solid;border-color:rgba(255,255,255,.2)}
.mhd .sos .core{position:absolute;inset:44%;border-radius:50%;background:#fff;box-shadow:0 0 0 10px rgba(255,255,255,.16);transition:transform .5s var(--ease)}
.mhd .sos:hover .core{transform:scale(1.15)}
.mhd .sos .sweep{position:absolute;inset:0;border-radius:50%;background:conic-gradient(from 0deg,rgba(255,255,255,.24),transparent 22%);
  animation:mhd-spin 5s linear infinite;-webkit-mask:radial-gradient(circle,#000 0 69%,transparent 70%);mask:radial-gradient(circle,#000 0 69%,transparent 70%)}
@keyframes mhd-ping{0%{transform:scale(.12);opacity:.95}100%{transform:scale(1);opacity:0}}
@keyframes mhd-spin{to{transform:rotate(1turn)}}

/* section heads; the action is an outlined pill button that fills on hover */
.mhd .sec-head{display:flex;align-items:center;gap:14px;padding-top:14px;border-top:1px solid var(--rule-2);min-height:54px;flex-wrap:wrap}
.mhd .sec-head .k{color:var(--brand)}
.mhd .sec-head h2{font-family:var(--body-semi);font-weight:normal;font-size:14px;line-height:1;color:var(--ink)}
.mhd .sec-head .sub{color:var(--ink-3);font-size:13px}
.mhd .more{margin-left:auto;display:inline-flex;align-items:center;gap:8px;padding:8px 14px 8px 16px;border-radius:999px;
  border:1px solid var(--rule-2);background:var(--surface);color:var(--brand-strong);font-family:var(--body-semi);font-size:13.5px;white-space:nowrap;
  box-shadow:0 1px 2px var(--rule);transition:background-color .2s,border-color .2s,color .2s,box-shadow .2s}
.mhd .more svg{width:16px;height:16px;transition:transform .35s var(--ease)}
.mhd .more:hover{background:var(--brand);border-color:var(--brand);color:var(--on-brand);box-shadow:0 10px 20px -12px color-mix(in srgb,var(--brand) 70%,transparent)}
.mhd .more:hover svg{transform:translateX(3px)}
.mhd .more:active{transform:scale(.98)}

.mhd .row2{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);gap:40px}
.mhd .news-sec{margin-top:56px}

/* risk */
.mhd .risk-body{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:28px;padding:26px 0 8px}
.mhd .big{font-family:var(--display-semi);font-weight:normal;font-size:112px;line-height:.86;letter-spacing:-.05em;color:var(--ink)}
.mhd .big-cap{margin-top:14px;color:var(--ink-2);font-size:15px}
.mhd .big-cap b{color:var(--ink)}
.mhd .empty-title{font-family:var(--display-semi);font-weight:normal;font-size:34px;line-height:1.08;letter-spacing:-.02em}
.mhd .bar{display:flex;gap:3px;height:10px;margin-top:26px}
.mhd .bar span{height:100%;border-radius:2px;transform-origin:left;animation:mhd-grow .9s var(--ease) both}
@keyframes mhd-grow{from{transform:scaleX(0)}}
.mhd .legend{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:12px;font-size:13px;color:var(--ink-2)}
.mhd .legend i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:7px;vertical-align:1px}
.mhd .legend b{color:var(--ink);font-variant-numeric:tabular-nums}
.mhd .worst{margin-top:24px;padding-top:16px;border-top:1px dashed var(--rule-2)}
.mhd .worst .mono{color:var(--ink-3)}
.mhd .worst q{display:block;margin-top:8px;font-family:var(--body-med);font-size:18px;line-height:1.4;color:var(--ink);quotes:"\\201C" "\\201D"}

.mhd .plot{position:relative;aspect-ratio:1/1.02;border-radius:16px;background:var(--inset);border:1px solid var(--rule);overflow:hidden}
.mhd .plot svg.topo{position:absolute;inset:0;width:100%;height:100%;fill:none;stroke:var(--brand);stroke-width:.8;opacity:.3}
.mhd .plot svg.topo path{stroke-dasharray:1;stroke-dashoffset:1;animation:mhd-draw 2.4s var(--ease) forwards}
@keyframes mhd-draw{to{stroke-dashoffset:0}}
.mhd .plot .grid{position:absolute;inset:0;background-image:linear-gradient(var(--rule) 1px,transparent 1px),linear-gradient(90deg,var(--rule) 1px,transparent 1px);background-size:25% 25%;background-position:-1px -1px}
.mhd .plot .tick{position:absolute;font-family:var(--mono);font-size:9.5px;line-height:1;color:var(--ink-3);letter-spacing:.04em}
.mhd .plot .cross{position:absolute;width:22px;height:22px;translate:-50% -50%;pointer-events:none}
.mhd .plot .cross::before,.mhd .plot .cross::after{content:"";position:absolute;background:var(--ink-3)}
.mhd .plot .cross::before{left:50%;top:0;bottom:0;width:1px}
.mhd .plot .cross::after{top:50%;left:0;right:0;height:1px}
.mhd .dot{position:absolute;translate:-50% -50%;border-radius:50%;border:2px solid var(--inset);animation:mhd-pop .7s var(--ease) both;transition:transform .3s var(--ease)}
.mhd .dot:hover,.mhd .dot:focus-visible{transform:scale(1.6);z-index:3}
.mhd .dot.top::after{content:"";position:absolute;inset:-9px;border-radius:50%;border:1.5px solid currentColor;animation:mhd-halo 2.2s var(--ease) infinite}
@keyframes mhd-pop{from{transform:scale(0)}}
@keyframes mhd-halo{from{transform:scale(.4);opacity:1}to{transform:scale(1.6);opacity:0}}
.mhd .tip{position:absolute;z-index:4;pointer-events:none;max-width:220px;padding:9px 11px;border-radius:8px;background:var(--ink);color:var(--bg);font-size:12.5px;line-height:1.35;
  box-shadow:0 12px 24px -12px var(--shadow)}
.mhd .tip .mono{display:block;font-size:9.5px;opacity:.65;margin-bottom:3px}
.mhd .plot .scan{position:absolute;left:0;right:0;height:40%;top:-40%;background:linear-gradient(transparent,color-mix(in srgb,var(--brand) 10%,transparent));animation:mhd-scan 6s linear infinite;pointer-events:none}
@keyframes mhd-scan{to{top:100%}}

/* guardian */
.mhd .guard{padding:26px 0 8px}
.mhd .g-title{font-family:var(--display-semi);font-weight:normal;font-size:36px;line-height:1.05;letter-spacing:-.025em}
.mhd .meter{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:20px}
.mhd .meter span{height:6px;border-radius:2px;background:var(--rule);position:relative;overflow:hidden}
.mhd .meter span.on::after{content:"";position:absolute;inset:0;background:var(--ok);transform-origin:left;animation:mhd-grow .8s var(--ease) both;animation-delay:var(--d,0ms)}
.mhd .meter span.warn::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(135deg,var(--warn) 0 4px,transparent 4px 8px)}
.mhd .meter-cap{display:flex;justify-content:space-between;margin-top:8px;color:var(--ink-3)}
.mhd .g-rows{margin-top:18px}
.mhd .g-row{display:grid;grid-template-columns:36px 1fr auto;gap:14px;align-items:center;padding:13px 0;border-top:1px solid var(--rule)}
.mhd .g-row:last-child{border-bottom:1px solid var(--rule)}
.mhd .g-row .ic{width:36px;height:36px;border-radius:10px;display:grid;place-items:center;background:var(--inset);color:var(--ink-3)}
.mhd .g-row .ic svg{width:18px;height:18px}
.mhd .g-row.on .ic{background:var(--ok-soft);color:var(--ok)}
.mhd .g-row.warn .ic{background:var(--warn-soft);color:var(--warn)}
.mhd .g-row b{display:block;font-size:15px}
.mhd .g-row small{display:block;color:var(--ink-3);font-size:13px}
.mhd .g-row.warn small{color:var(--warn)}
.mhd .state{font-family:var(--mono);font-size:10px;line-height:1;letter-spacing:.1em;padding:6px 8px 5px;border-radius:5px;border:1px solid var(--rule-2);color:var(--ink-3)}
.mhd .g-row.on .state{border-color:transparent;background:var(--ok);color:var(--bg)}
.mhd .g-row.warn .state{border-color:transparent;background:var(--warn);color:var(--bg)}
/* the Guardian's own call to action: a solid brand button */
.mhd .g-cta{display:inline-flex;align-items:center;gap:10px;margin-top:20px;padding:12px 18px 12px 20px;border-radius:999px;
  background:linear-gradient(100deg,var(--a2),var(--a3));color:#fff;font-family:var(--body-semi);font-size:14.5px;
  box-shadow:0 12px 24px -14px color-mix(in srgb,var(--a3) 80%,transparent);transition:transform .25s var(--ease),box-shadow .25s,gap .35s var(--ease)}
.mhd .g-cta svg{width:17px;height:17px}
.mhd .g-cta:hover{transform:translateY(-2px);gap:14px;box-shadow:0 18px 30px -14px color-mix(in srgb,var(--a3) 90%,transparent)}
.mhd .g-cta:active{transform:translateY(0) scale(.98)}

/* news: each headline is a card button */
.mhd .news{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:22px}
.mhd .story{display:flex;flex-direction:column;gap:12px;min-height:190px;padding:18px 20px;border-radius:16px;background:var(--surface);
  border:1px solid var(--rule-2);box-shadow:0 1px 2px var(--rule);transition:transform .25s var(--ease),border-color .25s,box-shadow .25s}
.mhd .story.skel{cursor:default}
.mhd .story .meta{display:flex;gap:10px;align-items:center;color:var(--ink-3)}
.mhd .story .meta .o{color:var(--brand-strong)}
.mhd .story .h3{display:block;font-family:var(--body-med);font-size:19px;line-height:1.5;color:var(--ink);text-wrap:pretty}
.mhd .story .h3:lang(bn){font-family:var(--bangla);font-size:20px}
.mhd .story-foot{margin-top:auto;display:flex;align-items:flex-end;justify-content:space-between}
.mhd .story .n{font-family:var(--display-semi);font-size:34px;line-height:1;color:var(--rule-2)}
.mhd .story .read{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;border:1px solid var(--rule-2);
  color:var(--brand-strong);font-family:var(--body-semi);font-size:13px;transition:background-color .2s,color .2s,border-color .2s}
.mhd .story .read svg{width:15px;height:15px}
.mhd .story:not(.skel):hover{transform:translateY(-3px);border-color:var(--brand);box-shadow:0 18px 32px -18px color-mix(in srgb,var(--brand) 60%,transparent)}
.mhd .story:not(.skel):hover .read{background:var(--brand);border-color:var(--brand);color:var(--on-brand)}
.mhd .note{margin:26px 0 6px;color:var(--ink-2);font-size:15px;max-width:60ch}
.mhd .note.err{color:var(--danger)}

/* skeletons */
.mhd .sk{display:block;border-radius:4px;background:linear-gradient(90deg,var(--rule) 0 40%,color-mix(in srgb,var(--rule) 40%,transparent) 50%,var(--rule) 60% 100%);
  background-size:250% 100%;animation:mhd-shimmer 1.4s linear infinite}
@keyframes mhd-shimmer{from{background-position:100% 0}to{background-position:-150% 0}}

/* entrance */
.mhd .rise{animation:mhd-rise 1s var(--ease) both;animation-delay:var(--d,0ms)}
@keyframes mhd-rise{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:none}}
.mhd .fade{animation:mhd-fade .8s var(--ease) both}
@keyframes mhd-fade{from{opacity:0}}

/* narrower content: the column layouts fold, in the mockup's two steps */
@container (max-width:1060px){
  .mhd .hero{grid-template-columns:1fr;grid-template-areas:"intro" "sos" "acts";grid-template-rows:auto}
  .mhd .hero .sos-cell{margin-top:32px}
  .mhd .sos{min-height:300px}
  .mhd .row2{grid-template-columns:1fr;gap:48px}
}
@container (max-width:760px){
  .mhd .wrap{padding:0 24px 72px}
  .mhd .actions{grid-template-columns:1fr}
  .mhd .risk-body{grid-template-columns:1fr}
  .mhd .plot{aspect-ratio:4/3}
  .mhd .news{grid-template-columns:1fr}
  .mhd .story{min-height:0}
  .mhd .story .n{display:none}
  .mhd .masthead .coords{display:none}
  .mhd .sos .foot{flex-direction:column;align-items:flex-start;gap:16px}
}
@media (prefers-reduced-motion:reduce){
  .mhd *,.mhd *::before,.mhd *::after{animation:none!important;transition:none!important}
}
`;

export default HomeDashboard;
