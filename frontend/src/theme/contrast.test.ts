/**
 * The palette's contrast, pinned. B19.
 *
 * ## What this found
 *
 * Before B19, light mode failed WCAG AA on seven pairings the app draws on
 * every screen:
 *
 * | pairing                      | ratio | needed |
 * |------------------------------|-------|--------|
 * | `textFaint` on `bg`          | 2.43  | 4.5    |
 * | `brand` as text on `bg`      | 2.62  | 4.5    |
 * | `accent` as text on `bg`     | 2.55  | 4.5    |
 * | `warn` as text on `bg`       | 3.02  | 4.5    |
 * | `ok` as text on `bg`         | 3.57  | 4.5    |
 * | `info` as text on `bg`       | 3.88  | 4.5    |
 * | `onBrand` (white) on `brand` | 2.77  | 3.0    |
 *
 * The last is the worst of them and the least obvious: it is the label on the
 * primary button, and 2.77 fails even the large-text allowance, so there was no
 * text size at which that button was compliant.
 *
 * Dark mode passed everything except `textFaint` on `surfaceRaised`, at 3.42.
 *
 * ## Why the pairings are listed by hand
 *
 * A loop over every ink against every ground would produce a few hundred
 * assertions, most of them about combinations that never occur — green text on
 * a red tint, faint ink on a brand fill — and the failures would be noise.
 * `theme.ui.test.ts` makes the same argument about why there is no blanket
 * contrast sweep in this codebase: only a human knows what is actually drawn
 * behind a given string.
 *
 * So each row below is a pairing that exists in the app, with the threshold
 * that applies to it. Adding a pairing to the UI means adding a row here.
 *
 * ## The one thing this cannot check
 *
 * Text over the Aurora gradient. `onGradient` is used on five screens, and
 * white on the three stops measures 1.81 / 2.77 / 5.17 — so a white string
 * crossing the gradient is unreadable at one end and fine at the other. That is
 * not a token pairing; it is a layout question about where on the gradient the
 * text sits, and pretending one assertion settles it would be worse than
 * leaving it recorded here in words.
 */
import { AA, flatten, fmt, luminance, over, parseColour, ratio } from './contrast';
import { dark, light, type Palette } from './palette';

/** A pairing the UI actually draws, with the rule that applies to it. */
interface Pairing {
  ink: keyof Palette;
  ground: keyof Palette;
  /**
   * The opaque surface beneath `ground`, when `ground` is translucent.
   *
   * Required for every soft tint and every fill token, because in dark mode all
   * of them are `rgba`. Leaving it off and measuring against the raw token is
   * not a small inaccuracy: an ink against an unflattened tint **of its own
   * hue** returns 1.00, which reads as a total failure and is simply the wrong
   * question. The first draft of this file reported that for seven dark-mode
   * pairings, every one of which passes once the tint is composited.
   *
   * `surfaceRaised` is the choice wherever a tint could sit on more than one
   * surface, because it is the deepest ground in the app and therefore the
   * worst case for a light ink in dark mode.
   */
  under?: keyof Palette;
  /** Which AA threshold. `text` unless the type is genuinely large. */
  rule: keyof typeof AA;
  /** Where this is drawn, so a failure is actionable. */
  where: string;
}

/**
 * Both palettes are held to the same list.
 *
 * That is the point of the ink tokens: one list of requirements, satisfied by
 * two palettes — rather than dark mode being held to a lower standard because
 * it happens to pass.
 */
const PAIRINGS: readonly Pairing[] = [
  // ---- The text ramp, on each ground it is drawn on -------------------
  { ink: 'text', ground: 'bg', rule: 'text', where: 'body copy on the page' },
  { ink: 'text', ground: 'surface', rule: 'text', where: 'body copy in a card' },
  { ink: 'textSoft', ground: 'bg', rule: 'text', where: 'secondary copy' },
  { ink: 'textSoft', ground: 'surface', rule: 'text', where: 'secondary copy in a card' },
  {
    ink: 'textSoft',
    ground: 'fillSoft',
    under: 'surfaceRaised',
    rule: 'text',
    where: 'a label in a field well',
  },
  { ink: 'textFaint', ground: 'bg', rule: 'text', where: 'timestamps, units, placeholders' },
  { ink: 'textFaint', ground: 'surface', rule: 'text', where: 'the same, inside a card' },
  {
    ink: 'textFaint',
    ground: 'surfaceRaised',
    rule: 'text',
    where: 'the muted value on the SOS outcome sheet',
  },
  {
    ink: 'textFaint',
    ground: 'fillSoft',
    under: 'surfaceRaised',
    rule: 'text',
    where: 'a placeholder in a field well, the deepest ground in the app',
  },

  // ---- Ink on the page and on cards -----------------------------------
  { ink: 'brandInk', ground: 'bg', rule: 'text', where: 'links, the active tab label, Re-centre' },
  { ink: 'brandInk', ground: 'surface', rule: 'text', where: 'the same, inside a card' },
  {
    ink: 'brandInk',
    ground: 'fillSoft',
    under: 'surfaceRaised',
    rule: 'text',
    where: 'an icon in a chip',
  },
  {
    ink: 'brandInk',
    ground: 'brandSoft',
    under: 'surfaceRaised',
    rule: 'text',
    where: 'an icon on a brand-tinted disc',
  },
  { ink: 'accentInk', ground: 'bg', rule: 'text', where: 'the one accent string per screen' },
  { ink: 'accentInk', ground: 'surface', rule: 'text', where: 'the same, inside a card' },
  { ink: 'okInk', ground: 'bg', rule: 'text', where: 'Low risk, Verified' },
  { ink: 'okInk', ground: 'surface', rule: 'text', where: 'the same, inside a card' },
  { ink: 'okInk', ground: 'okSoft', under: 'surfaceRaised', rule: 'text', where: 'a success pill' },
  { ink: 'warnInk', ground: 'bg', rule: 'text', where: 'the nobody-was-reachable note' },
  { ink: 'warnInk', ground: 'surface', rule: 'text', where: 'the same, inside a card' },
  {
    ink: 'warnInk',
    ground: 'warnSoft',
    under: 'surfaceRaised',
    rule: 'text',
    where: 'a warning pill',
  },
  { ink: 'dangerInk', ground: 'bg', rule: 'text', where: 'Alert not sent, severity labels' },
  { ink: 'dangerInk', ground: 'surface', rule: 'text', where: 'the same, inside a card' },
  {
    ink: 'dangerInk',
    ground: 'dangerSoft',
    under: 'surfaceRaised',
    rule: 'text',
    where: 'a danger pill',
  },
  { ink: 'infoInk', ground: 'bg', rule: 'text', where: 'the as-of notice on the map' },
  { ink: 'infoInk', ground: 'surface', rule: 'text', where: 'the same, inside a card' },

  // ---- Labels on solid fills ------------------------------------------
  // `onBrand` is the token that flips — white in light mode, near-black in
  // dark — which is what lets a filled button name one colour for its label
  // and be correct in both.
  { ink: 'onBrand', ground: 'brand', rule: 'text', where: 'the primary button label' },
  { ink: 'onBrand', ground: 'danger', rule: 'text', where: 'Close, on a failed SOS' },
  { ink: 'onBrand', ground: 'ok', rule: 'largeText', where: 'Done, on a sent SOS' },

  // ---- Boundaries — SC 1.4.11, 3:1 ------------------------------------
  //
  // The pairing here is the *bar* against its track, not the track against the
  // well it sits in. That distinction came out of getting it wrong first:
  // `fillStrong` on `fillSoft` measures 1.15 in light mode, which looks like a
  // failure until you ask what the 3:1 rule is for. SC 1.4.11 covers visual
  // information needed to identify a component or its state, and for a progress
  // bar that is the filled portion, because the filled portion *is* the value.
  // The track's own edge against the well is decoration, and holding decoration
  // to 3:1 would mean no recessed surface in the app could ever be subtle.
  {
    ink: 'brand',
    ground: 'fillStrong',
    under: 'surfaceRaised',
    rule: 'graphic',
    where: 'the filled portion of the SOS upload bar, against its track',
  },
];

describe.each([
  ['light', light],
  ['dark', dark],
])('%s palette meets WCAG AA', (_name, palette) => {
  it.each(PAIRINGS)('$ink on $ground — $where', ({ ink, ground, under, rule }: Pairing) => {
    const fg = palette[ink] as string;
    const raw = palette[ground] as string;
    // Composited, not raw. See the note on `Pairing.under`.
    const bg = under ? flatten([palette[under] as string, raw]) : raw;
    const measured = ratio(fg, bg);
    const required = AA[rule];

    // The numbers go in the failure message, because
    // "expected 4.21 to be >= 4.5" does not say which hex to change.
    if (measured < required) {
      const groundLabel = under
        ? `${String(ground)} (${raw}) over ${String(under)}`
        : `${String(ground)} (${raw})`;
      throw new Error(
        `${String(ink)} (${fg}) on ${groundLabel} measures ` +
          `${fmt(measured)}:1, and needs ${fmt(required)}:1`,
      );
    }

    expect(measured).toBeGreaterThanOrEqual(required);
  });
});

describe('the ink tokens', () => {
  const INKS = ['brandInk', 'accentInk', 'okInk', 'warnInk', 'dangerInk', 'infoInk'] as const;

  it.each(INKS)('%s exists in both palettes', key => {
    // The failure this guards is specific: React Native ignores an undefined
    // colour rather than throwing, so a token present in one palette and
    // missing from the other is a dark-mode bug that nothing reports.
    expect(typeof light[key]).toBe('string');
    expect(typeof dark[key]).toBe('string');
  });

  it('passes dark mode through unchanged, and darkens light mode', () => {
    // Dark mode needed no correction — bright-on-navy already measures 6.63
    // and up — so the inks are deliberately pass-through there. If a later
    // edit starts moving them, that is a decision worth making on purpose.
    expect(dark.brandInk).toBe(dark.brand);
    expect(dark.accentInk).toBe(dark.accent);
    expect(dark.okInk).toBe(dark.ok);
    expect(dark.warnInk).toBe(dark.warn);
    expect(dark.dangerInk).toBe(dark.danger);
    expect(dark.infoInk).toBe(dark.info);

    // In light mode each ink is strictly darker than the fill it stands for,
    // which is what buys the contrast.
    expect(luminance(light.brandInk)).toBeLessThan(luminance(light.brand));
    expect(luminance(light.accentInk)).toBeLessThan(luminance(light.accent));
    expect(luminance(light.okInk)).toBeLessThan(luminance(light.ok));
    expect(luminance(light.warnInk)).toBeLessThan(luminance(light.warn));
    expect(luminance(light.dangerInk)).toBeLessThan(luminance(light.danger));
    expect(luminance(light.infoInk)).toBeLessThan(luminance(light.info));
  });

  it.each([
    ['light', light],
    ['dark', dark],
  ])('keeps the %s text ramp in three distinguishable steps', (_name, palette) => {
    // Moving `textFaint` to pass AA is only correct if it stays a step away
    // from `textSoft`. Collapsing the ramp would fix the contrast number and
    // lose the hierarchy the token exists to express — a different bug, not a
    // fix. It nearly happened in dark mode: the value that cleared 4.5 on the
    // deepest ground landed 0.49 from `textSoft`, which is why `textSoft` had
    // to move up as well.
    const faint = ratio(palette.textFaint, palette.bg);
    const soft = ratio(palette.textSoft, palette.bg);
    const strong = ratio(palette.text, palette.bg);

    expect(faint).toBeLessThan(soft);
    expect(soft).toBeLessThan(strong);
    // A real gap, not a rounding difference.
    expect(soft - faint).toBeGreaterThan(1);
    expect(strong - soft).toBeGreaterThan(1);
  });
});

describe('the ratio function itself', () => {
  it('is 21 for black on white, and 1 for a colour on itself', () => {
    // Pinned against the two values every implementation agrees on, so a bug
    // in the arithmetic cannot quietly make the palette look compliant.
    expect(ratio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(ratio('#0EA5E9', '#0EA5E9')).toBeCloseTo(1, 10);
  });

  it('is symmetric', () => {
    expect(ratio('#0369A1', '#F6F9FC')).toBeCloseTo(ratio('#F6F9FC', '#0369A1'), 10);
  });

  it('matches the WCAG reference value for mid grey on white', () => {
    // #767676 on white is the canonical 4.54:1 example from the WCAG
    // understanding documents.
    expect(ratio('#767676', '#FFFFFF')).toBeCloseTo(4.54, 2);
  });

  it('flattens a translucent ink onto its ground before measuring', () => {
    // Half the dark palette is rgba. A ratio taken against the unflattened
    // colour would be arithmetic on a number no eye ever receives.
    const flattened = over('rgba(148, 163, 184, 0.13)', '#0F172A');
    expect(flattened.a).toBe(1);
    expect(ratio('rgba(148, 163, 184, 0.13)', '#0F172A')).toBeCloseTo(
      ratio(flattened, '#0F172A'),
      10,
    );
  });

  it('parses every colour form the palette uses', () => {
    expect(parseColour('#FFF')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColour('#0EA5E9')).toEqual({ r: 14, g: 165, b: 233, a: 1 });
    expect(parseColour('rgba(15, 23, 42, 0.45)')).toEqual({ r: 15, g: 23, b: 42, a: 0.45 });
    expect(parseColour('rgb(15,23,42)')).toEqual({ r: 15, g: 23, b: 42, a: 1 });
  });

  it('throws on anything it cannot parse, rather than defaulting', () => {
    // A silent fallback would let a token drop out of the measured set by
    // being misspelled, which is the one outcome this module exists to stop.
    expect(() => parseColour('rebeccapurple')).toThrow(/cannot parse/);
    expect(() => parseColour('')).toThrow(/cannot parse/);
  });

  it('refuses to composite onto a translucent ground', () => {
    expect(() => over('rgba(0,0,0,0.5)', 'rgba(0,0,0,0.5)')).toThrow(/opaque ground/);
  });

  it('flattens a stack back to front, and needs an opaque bottom', () => {
    // Order matters, and the bottom has to be real. A stack whose base is
    // translucent has no defined colour, and returning something anyway is how
    // a measurement quietly stops meaning anything.
    expect(flatten(['#000000'])).toEqual({ r: 0, g: 0, b: 0, a: 1 });
    expect(flatten(['#000000', 'rgba(255, 255, 255, 1)'])).toEqual({
      r: 255,
      g: 255,
      b: 255,
      a: 1,
    });
    // Half white over black is 127.5; half black over that is 63.75.
    const stacked = flatten(['#000000', 'rgba(255,255,255,0.5)', 'rgba(0,0,0,0.5)']);
    expect(stacked.r).toBeCloseTo(63.75, 5);

    expect(() => flatten([])).toThrow(/at least one/);
    expect(() => flatten(['rgba(0,0,0,0.5)', '#FFFFFF'])).toThrow(/must be opaque/);
  });
});
