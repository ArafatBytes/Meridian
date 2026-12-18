/**
 * The page background of the web redesign: a faint Aurora glow in the top
 * right and slowly drifting contour lines, behind everything. The same backdrop
 * the Home dashboard draws, so every page sits on one surface.
 *
 * Decorative only: `aria-hidden`, no pointer events, absolutely positioned to
 * fill its parent.
 */
import React from 'react';
import { useTheme } from '../../theme/ThemeProvider';
import { cssVars, injectStylesheet } from './webTheme';

function contours(cx: number, cy: number, step: number, rings: number, seed: number) {
  const out: string[] = [];
  for (let k = 1; k <= rings; k += 1) {
    const r = k * step;
    let d = '';
    for (let a = 0; a <= 120; a += 1) {
      const t = (a / 120) * Math.PI * 2;
      const rr = r * (1 + 0.16 * Math.sin(3 * t + seed + k * 0.35) + 0.07 * Math.sin(5 * t - seed * 2 + k * 0.6));
      d += `${a ? 'L' : 'M'}${(cx + rr * Math.cos(t) * 1.25).toFixed(1)} ${(cy + rr * Math.sin(t)).toFixed(1)}`;
    }
    out.push(`${d}Z`);
  }
  return out;
}

const PATHS = contours(620, 260, 34, 9, 0.4);

export const WebBackdrop: React.FC = () => {
  const { t, g } = useTheme();
  injectStylesheet('meridian-web-backdrop', CSS);
  return (
    <div className="wbd" style={cssVars(t, g)} aria-hidden="true">
      <div className="wbd-glow" />
      <svg className="wbd-lines" viewBox="0 0 900 640">
        {PATHS.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </svg>
    </div>
  );
};

const CSS = `
.wbd{position:absolute;inset:0;overflow:hidden;pointer-events:none;background:var(--bg)}
.wbd-glow{position:absolute;right:-260px;top:-300px;width:980px;height:820px;
  background:radial-gradient(closest-side,color-mix(in srgb,var(--a1) 24%,transparent),color-mix(in srgb,var(--a3) 7%,transparent) 60%,transparent);
  filter:blur(10px)}
.wbd-lines{position:absolute;right:-120px;top:-40px;width:900px;height:640px;fill:none;stroke:var(--brand);stroke-width:1;opacity:.14;
  animation:wbd-drift 38s ease-in-out infinite alternate}
@keyframes wbd-drift{to{transform:translate(-50px,18px) rotate(-2deg)}}
@media (prefers-reduced-motion:reduce){.wbd-lines{animation:none}}
`;

export default WebBackdrop;
