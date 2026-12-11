/**
 * Switch light/dark with the new theme spreading out in a circle from where the
 * user clicked (the redesign mockup's appearance switch).
 *
 * Uses the View Transitions API: the browser snapshots the page, `apply()` runs
 * and must finish updating the DOM synchronously (hence `flushSync`, since a
 * React state update is otherwise batched for later), then the new page is
 * revealed through a growing `clip-path` circle.
 *
 * Falls back to an instant switch where the API is missing (Firefox before
 * 144, older Safari) or the user prefers reduced motion. Never throws: a theme
 * switch is not worth an error.
 */
// `@types/react-dom` isn't installed and this is the only function needed from
// it, so it is typed here rather than adding a dependency.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { flushSync } = require('react-dom') as { flushSync: (fn: () => void) => void };

type ViewTransitionDocument = Document & {
  startViewTransition?: (cb: () => void) => { ready: Promise<void> };
};

const STYLE_ID = 'meridian-theme-transition';

/** The default view transition cross-fades; the circle reveal replaces it. */
function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent =
    '::view-transition-old(root),::view-transition-new(root){animation:none;mix-blend-mode:normal}';
  document.head.appendChild(el);
}

export function switchThemeAnimated(apply: () => void, x?: number, y?: number): void {
  const doc = document as ViewTransitionDocument;
  ensureStyle();
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!doc.startViewTransition || reduced) {
    apply();
    return;
  }

  const cx = x ?? window.innerWidth / 2;
  const cy = y ?? window.innerHeight / 2;
  const r = Math.hypot(Math.max(cx, window.innerWidth - cx), Math.max(cy, window.innerHeight - cy));

  try {
    doc
      .startViewTransition(() => flushSync(apply))
      .ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${cx}px ${cy}px)`, `circle(${r}px at ${cx}px ${cy}px)`] },
          { duration: 700, easing: 'cubic-bezier(.2,.7,.1,1)', pseudoElement: '::view-transition-new(root)' },
        );
      })
      .catch(() => {});
  } catch {
    apply();
  }
}
