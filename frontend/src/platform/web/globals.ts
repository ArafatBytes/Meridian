/**
 * Page-level polish for the web build. Does nothing on native.
 *
 * react-native-web renders into a bare `<div id="root">`, so the things a
 * native app gets from the OS (a window background, no horizontal scroll,
 * a focus ring, selection colour) have to be set on the document.
 *
 * The page background follows the theme, so a dark-mode user never sees a
 * white flash behind the app, in overscroll or between route changes.
 */
import { useEffect } from 'react';
import { Platform } from 'react-native';

const STYLE_ID = 'meridian-web-globals';

const css = `
html, body { margin: 0; padding: 0; height: 100%; overflow-x: hidden; }
body { -webkit-tap-highlight-color: transparent; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; text-rendering: optimizeLegibility; overscroll-behavior-y: none; }
#root { min-height: 100%; }
* { -webkit-tap-highlight-color: transparent; }
::selection { background: var(--m-selection); color: var(--m-selection-text); }
/* Keyboard focus only: mouse clicks stay clean, Tab shows a clear ring. */
:focus { outline: none; }
:focus-visible { outline: 2px solid var(--m-brand); outline-offset: 2px; border-radius: 6px; }
/* Bare inputs get an inset ring; Field draws its own and switches this one off inline. */
input:focus-visible, textarea:focus-visible { outline: 2px solid var(--m-brand); outline-offset: -2px; }
/* Slim scrollbars that follow the theme. */
* { scrollbar-width: thin; scrollbar-color: var(--m-thumb) transparent; }
*::-webkit-scrollbar { width: 10px; height: 10px; }
*::-webkit-scrollbar-track { background: transparent; }
*::-webkit-scrollbar-thumb { background: var(--m-thumb); border-radius: 10px; border: 3px solid transparent; background-clip: content-box; }
*::-webkit-scrollbar-thumb:hover { background: var(--m-thumb-hover); background-clip: content-box; border: 3px solid transparent; }
/* Browser autofill paints a yellow/blue wash over themed inputs. */
input:-webkit-autofill { -webkit-text-fill-color: var(--m-text); transition: background-color 9999s ease-out 0s; }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; }
}
`;

export interface WebTheme {
  bg: string;
  text: string;
  brand: string;
  isDark: boolean;
}

export function applyWebTheme({ bg, text, brand, isDark }: WebTheme): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  if (!document.getElementById(STYLE_ID)) {
    const el = document.createElement('style');
    el.id = STYLE_ID;
    el.textContent = css;
    document.head.appendChild(el);
  }
  const root = document.documentElement;
  root.style.setProperty('--m-brand', brand);
  root.style.setProperty('--m-text', text);
  root.style.setProperty('--m-selection', isDark ? 'rgba(56,189,248,0.35)' : 'rgba(14,165,233,0.25)');
  root.style.setProperty('--m-selection-text', text);
  root.style.setProperty('--m-thumb', isDark ? 'rgba(148,163,184,0.28)' : 'rgba(15,23,42,0.22)');
  root.style.setProperty('--m-thumb-hover', isDark ? 'rgba(148,163,184,0.5)' : 'rgba(15,23,42,0.4)');
  root.style.backgroundColor = bg;
  document.body.style.backgroundColor = bg;
  root.style.colorScheme = isDark ? 'dark' : 'light';
  // Mobile browser chrome (address bar) matches the page.
  let meta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = bg;
}

/** Call once under `ThemeProvider`. */
export function useWebGlobals(theme: WebTheme): void {
  const { bg, text, brand, isDark } = theme;
  useEffect(() => {
    applyWebTheme({ bg, text, brand, isDark });
  }, [bg, text, brand, isDark]);
}
