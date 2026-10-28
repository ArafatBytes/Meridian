/**
 * WCAG contrast arithmetic, so the palette can be argued with instead of
 * eyeballed. B19.
 *
 * ## Why this is in `src/` and not in a script
 *
 * The light palette shipped with six colour pairings below 4.5:1 and one —
 * white on the primary button — at 2.77, which fails at *every* text size.
 * None of that was visible to anybody reading the diff that introduced it,
 * because a hex code does not look like a number until something divides it.
 *
 * So the ratio function lives beside the palette and `contrast.test.ts` runs it
 * over every pairing the app actually draws. A future edit that darkens a
 * ground or brightens an ink fails the build with the measured number in the
 * message, which is the only mechanism that has ever kept this kind of
 * regression out of a codebase.
 *
 * ## What the thresholds mean
 *
 * WCAG 2.1 SC 1.4.3 (AA):
 *
 * * **4.5:1** for body text.
 * * **3:1** for *large* text — 18 pt and up, or 14 pt and up when bold. Nearly
 *   nothing in this app is large by that definition: `type.body` is 15 and
 *   `type.title` is 22, so the 3:1 allowance applies to titles and to
 *   essentially no other text.
 * * **3:1** for the boundary of a control or a meaningful graphic (SC 1.4.11).
 *
 * This module does not know which threshold applies where; the test does, and
 * it says so per pairing rather than applying one number to everything.
 *
 * ## Not a general checker
 *
 * It takes two colours and returns a ratio. It cannot see that a label is drawn
 * over a camera preview, or over an Aurora gradient whose luminance varies
 * across the element. `theme.ui.test.ts` already makes the same point about why
 * a blanket contrast sweep over every style in the app is not the test to
 * write — the pairings have to be named, because only a human knows what is
 * actually behind a given piece of text.
 */

/** `#RGB`, `#RRGGBB`, `rgb(r, g, b)` or `rgba(r, g, b, a)`. */
export type Colour = string;

export interface Rgba {
  r: number;
  g: number;
  b: number;
  /** 0–1. */
  a: number;
}

/**
 * Parse the colour forms the palette actually contains.
 *
 * Throws rather than returning a default on anything it does not recognise. A
 * silent fallback here would mean a token could stop being measured by
 * misspelling it, which is the one outcome this module exists to prevent.
 */
export function parseColour(input: Colour): Rgba {
  const value = input.trim();

  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const digits = hex[1];
    const full =
      digits.length === 3
        ? digits
            .split('')
            .map(d => d + d)
            .join('')
        : digits;
    return {
      r: parseInt(full.slice(0, 2), 16),
      g: parseInt(full.slice(2, 4), 16),
      b: parseInt(full.slice(4, 6), 16),
      a: 1,
    };
  }

  const fn = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(
    value,
  );
  if (fn) {
    return {
      r: Number(fn[1]),
      g: Number(fn[2]),
      b: Number(fn[3]),
      a: fn[4] === undefined ? 1 : Number(fn[4]),
    };
  }

  throw new Error(`contrast: cannot parse colour ${JSON.stringify(input)}`);
}

/**
 * Flatten a translucent colour onto an opaque one.
 *
 * Half the dark palette is `rgba(148, 163, 184, …)` — `fillSoft`, `line`,
 * `glassFill` — and a ratio against a translucent colour is meaningless,
 * because what the eye receives is the composite. Source-over, in sRGB space:
 * that is what the compositor does, so it is what has to be measured, even
 * though blending gamma-encoded values is not physically correct.
 *
 * The `ground` must be opaque. Two translucent layers over a third is where the
 * glass surfaces live, and the honest answer there is to flatten them in order
 * rather than to pretend one call can.
 */
export function over(top: Colour, ground: Colour): Rgba {
  const f = parseColour(top);
  const b = parseColour(ground);
  if (b.a !== 1) {
    throw new Error('contrast: `over` needs an opaque ground; flatten it first');
  }
  return {
    r: f.r * f.a + b.r * (1 - f.a),
    g: f.g * f.a + b.g * (1 - f.a),
    b: f.b * f.a + b.b * (1 - f.a),
    a: 1,
  };
}

/** The sRGB transfer function, per WCAG 2.1. */
function linearise(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Relative luminance, 0 (black) to 1 (white). */
export function luminance(colour: Colour | Rgba): number {
  const { r, g, b } = typeof colour === 'string' ? parseColour(colour) : colour;
  return 0.2126 * linearise(r) + 0.7152 * linearise(g) + 0.0722 * linearise(b);
}

/**
 * Contrast ratio, 1 (identical) to 21 (black on white).
 *
 * Symmetric: order does not matter, which is why there is no `foreground` and
 * `background` in the signature. A translucent argument is flattened onto the
 * other one first — the common case being faint ink over an opaque surface.
 */
export function ratio(a: Colour | Rgba, b: Colour | Rgba): number {
  const left = typeof a === 'string' ? parseColour(a) : a;
  const right = typeof b === 'string' ? parseColour(b) : b;

  const resolved =
    left.a !== 1 && right.a === 1
      ? [over(toCss(left), toCss(right)), right]
      : right.a !== 1 && left.a === 1
        ? [left, over(toCss(right), toCss(left))]
        : [left, right];

  const la = luminance(resolved[0]);
  const lb = luminance(resolved[1]);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Composite a stack of colours, back to front, and return the opaque result.
 *
 * This is what a ground actually is in this app. A placeholder in a form field
 * is not drawn on `fillSoft`; it is drawn on `fillSoft` *over* `surfaceRaised`
 * *over* the page — and in dark mode `fillSoft` is `rgba(148, 163, 184, 0.13)`,
 * so the colour the eye receives is in none of the three tokens.
 *
 * Getting this wrong is not a rounding error. Measuring an ink against an
 * unflattened tint of its own hue returns **1.00**, because the tint and the
 * ink are nearly the same colour — a number that looks like a catastrophic
 * failure and means nothing at all. The first version of `contrast.test.ts`
 * reported exactly that for seven dark-mode pairings, every one of which
 * actually passes.
 *
 * The first element is the bottom of the stack and must be opaque.
 */
export function flatten(stack: readonly Colour[]): Rgba {
  if (stack.length === 0) {
    throw new Error('contrast: `flatten` needs at least one colour');
  }
  const base = parseColour(stack[0]);
  if (base.a !== 1) {
    throw new Error('contrast: the bottom of a stack must be opaque');
  }
  return stack.slice(1).reduce<Rgba>((ground, top) => over(top, toCss(ground)), base);
}

/** Round-trip helper for the flattening above. */
function toCss(c: Rgba): string {
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a})`;
}

/** Two decimals, for assertion messages that can be read at a glance. */
export function fmt(value: number): string {
  return value.toFixed(2);
}

/** WCAG AA thresholds, named so a test reads as a requirement. */
export const AA = {
  /** Body text: `type.body` and below. */
  text: 4.5,
  /** 18 pt+, or 14 pt+ bold. In this app: titles, and little else. */
  largeText: 3,
  /** Control boundaries and meaningful graphics — SC 1.4.11. */
  graphic: 3,
} as const;
