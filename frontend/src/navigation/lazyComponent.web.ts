// Web only: React.lazy + Suspense wrapper used by lazyMain.web.ts and lazyMap.web.ts.
import React, { Suspense, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

// Plain background only: SplashScreen would call auth initialize() a second time.
/**
 * Shown while a chunk downloads. The spinner waits 300 ms, so a fast load
 * (prefetched chunk, warm cache) shows nothing rather than a flash.
 */
const TabFallback: React.FC = () => {
  const { t } = useTheme();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setShow(true), 300);
    return () => clearTimeout(id);
  }, []);
  return React.createElement(
    View,
    {
      style: { flex: 1, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' },
      accessibilityLabel: show ? 'Loading' : undefined,
    },
    show ? React.createElement(ActivityIndicator, { size: 'large', color: t.brand }) : null,
  );
};

const RELOADED_KEY = 'meridian.chunkReload';

/**
 * A chunk that fails to load is almost always a page opened before a deploy:
 * its hashed file names are gone from the server. Reload once to pick up the
 * new build. The flag stops a loop when the network is simply down; it is
 * cleared after the next successful load.
 */
function withReloadOnce(
  load: () => Promise<{ default: React.ComponentType<any> }>,
): () => Promise<{ default: React.ComponentType<any> }> {
  return () =>
    load().then(
      mod => {
        try { sessionStorage.removeItem(RELOADED_KEY); } catch {}
        return mod;
      },
      error => {
        let reloaded = false;
        try { reloaded = sessionStorage.getItem(RELOADED_KEY) === '1'; } catch {}
        if (!reloaded && typeof window !== 'undefined') {
          try { sessionStorage.setItem(RELOADED_KEY, '1'); } catch {}
          window.location.reload();
          return new Promise<never>(() => {});
        }
        throw error;
      },
    );
}

export function lazyComponent(
  load: () => Promise<{ default: React.ComponentType<any> }>,
): React.ComponentType<any> {
  const Lazy = React.lazy(withReloadOnce(load));
  const Wrapped: React.FC<any> = props =>
    React.createElement(
      Suspense,
      { fallback: React.createElement(TabFallback) },
      React.createElement(Lazy, props),
    );
  return Wrapped;
}
