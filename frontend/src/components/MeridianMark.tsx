/**
 * The Meridian logo: a faceted needle pointing north inside a thin ring.
 *
 * The same drawing as the app icon (`assets/brand/north-mark-tile.svg`), so the
 * mark a person taps on their home screen is the one they see inside the app.
 * It is drawn on a 100-unit grid and scales to any size.
 *
 * - `tile` (default): the mark on a tile that follows the theme: a white tile
 *   in light mode, the navy home-screen tile in dark mode. A dark tile on a
 *   light page read as a hole in it.
 * - `bare`: the mark alone, in colours that read on a light or a dark page.
 *
 * `tone` forces the light or dark tile whatever the theme.
 */
import React, { useId } from 'react';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { useTheme } from '../theme/ThemeProvider';

interface Props {
  size: number;
  variant?: 'tile' | 'bare';
  tone?: 'light' | 'dark';
  /** Corner radius of the tile, in points. Defaults to the iOS icon's 22.37%. */
  radius?: number;
}

const DARK = { ring: 'rgba(125,211,252,0.35)', f1: '#67E8F9', f2: '#3B82F6', f3: 'rgba(255,255,255,0.28)', f4: 'rgba(255,255,255,0.14)' };
const LIGHT = { ring: 'rgba(14,165,233,0.32)', f1: '#22D3EE', f2: '#2563EB', f3: '#CBD5E1', f4: '#94A3B8' };
const BARE = { ring: 'rgba(56,189,248,0.5)', f1: '#22D3EE', f2: '#2563EB', f3: '#94A3B8', f4: '#64748B' };

export const MeridianMark: React.FC<Props> = ({ size, variant = 'tile', tone, radius }) => {
  const { isDark } = useTheme();
  // One gradient id per instance; `useId` gives ":r1:", which is not safe in url(#…).
  const id = `mm${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const dark = (tone ?? (isDark ? 'dark' : 'light')) === 'dark';
  const c = variant === 'bare' ? BARE : dark ? DARK : LIGHT;
  // Below ~40 pt the 2.5-unit ring is under a point wide, so thicken it.
  const ringW = size < 40 ? 4.5 : 2.5;
  const r = radius === undefined ? 22.37 : (radius / size) * 100;

  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel="Meridian">
      {variant === 'tile' && (
        <>
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="0" y2="100" gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={dark ? '#0E2142' : '#FFFFFF'} />
              <Stop offset="1" stopColor={dark ? '#060C19' : '#EEF6FD'} />
            </LinearGradient>
          </Defs>
          <Rect
            x="0.75"
            y="0.75"
            width="98.5"
            height="98.5"
            rx={r}
            fill={`url(#${id})`}
            // The white tile needs an edge to stand off a near-white page.
            stroke={dark ? 'none' : 'rgba(14,165,233,0.22)'}
            strokeWidth={1.5}
          />
        </>
      )}
      <Circle cx="50" cy="50" r="32" fill="none" stroke={c.ring} strokeWidth={ringW} />
      <Path d="M50 18 L50 50 L39 50 Z" fill={c.f1} />
      <Path d="M50 18 L61 50 L50 50 Z" fill={c.f2} />
      <Path d="M39 50 L50 50 L50 82 Z" fill={c.f3} />
      <Path d="M50 50 L61 50 L50 82 Z" fill={c.f4} />
    </Svg>
  );
};
