/**
 * The web design kit's shared plumbing: the palette as CSS variables, and a
 * helper that injects a component's stylesheet once.
 *
 * The web-only components that are built from DOM and CSS (`PageHeader`,
 * `WebBackdrop`, the Home dashboard, the sidebar) read colour through these
 * variables, so they all follow `useTheme()` and light/dark mode together,
 * and nothing in a stylesheet names a colour of its own.
 */
import type React from 'react';
import type { Palette } from '../../theme/palette';
import type { Gradients } from '../../theme/palette';
import { fontFamily } from '../../theme/type';
import { lineStrong } from '../../theme/surfaces';

export { lineStrong };

/** Every variable the kit's stylesheets use. Spread onto a root element's `style`. */
export function cssVars(t: Palette, g: Gradients): React.CSSProperties {
  return {
    '--bg': t.bg,
    '--surface': t.surface,
    '--inset': t.fillSoft,
    '--ink': t.text,
    '--ink-2': t.textSoft,
    '--ink-3': t.textFaint,
    '--rule': t.line,
    '--rule-2': lineStrong(t),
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
    '--mono': 'ui-monospace, "Cascadia Mono", "SF Mono", Consolas, monospace',
    '--ease': 'cubic-bezier(.2,.7,.1,1)',
  } as React.CSSProperties;
}

/** Adds `<style id>` with `css` to the page once. Safe to call on every render. */
export function injectStylesheet(id: string, css: string): void {
  if (typeof document === 'undefined' || document.getElementById(id)) return;
  const el = document.createElement('style');
  el.id = id;
  el.textContent = css;
  document.head.appendChild(el);
}
