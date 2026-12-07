// Web only: React.lazy + Suspense wrapper used by lazyMain.web.ts and lazyMap.web.ts.
import React, { Suspense } from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

// Plain background only: SplashScreen would call auth initialize() a second time.
const TabFallback: React.FC = () => {
  const { t } = useTheme();
  return React.createElement(View, { style: { flex: 1, backgroundColor: t.bg } });
};

export function lazyComponent(
  load: () => Promise<{ default: React.ComponentType<any> }>,
): React.ComponentType<any> {
  const Lazy = React.lazy(load);
  const Wrapped: React.FC<any> = props =>
    React.createElement(
      Suspense,
      { fallback: React.createElement(TabFallback) },
      React.createElement(Lazy, props),
    );
  return Wrapped;
}
