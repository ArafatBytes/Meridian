/**
 * Meridian's colour system. **The one file to edit to change how the app looks.**
 *
 * Two complete palettes — light and dark — behind one shape, so a component
 * reads `t.text` and never knows which mode it is in.
 *
 * ## Why it stopped being purple
 *
 * The inherited palette was indigo `#6366F1` → violet → pink `#EC4899`. Purple
 * reads as *consumer social app*, and three problems followed from it:
 *
 * 1. **It fought the data.** Risk severity is drawn in green → amber → red, and
 *    a violet-to-pink chrome puts pink next to red on the same screen. The two
 *    most important colours in a safety product were competing with decoration.
 * 2. **It had no cool anchor.** Everything was warm-ish, so there was no calm
 *    base for an interface whose job is to be trusted when something is wrong.
 * 3. **It was everywhere.** The gradient ran across headers, buttons, the tab
 *    bar and the loading screen identically, so nothing could be emphasised.
 *
 * ## What replaced it: Aurora
 *
 * A cool spectrum — **cyan → sky → azure** — with warm colours reserved
 * exclusively for state. Three things fall out of that:
 *
 * * Cool chrome, warm data. Amber and red mean *something is happening*
 *   wherever they appear, because nothing decorative is warm.
 * * It stays legible against a map. Dhaka's OSM tiles are beige and grey, and a
 *   cyan-to-azure overlay separates from them where violet muddied.
 * * It has depth without hue drift. The three stops differ in luminance as much
 *   as in hue, so a gradient reads as light falling on a surface rather than as
 *   two colours meeting.
 *
 * ## The accent is deliberately not in the gradient
 *
 * `accent` is coral. It appears on exactly one thing per screen — the action
 * that matters most — and because it is the only warm chrome colour, it cannot
 * be missed. A second accent would make it decoration.
 */

export type Mode = 'light' | 'dark';

/** The full token set. Both palettes implement this exactly. */
export interface Palette {
  mode: Mode;

  // ---- Brand ----------------------------------------------------------
  /** The three Aurora stops, cool → cooler. Use for gradients, not fills. */
  auroraStops: readonly [string, string, string];
  /** The single brand colour for a solid fill: the middle Aurora stop. */
  brand: string;
  brandSoft: string;
  brandStrong: string;
  /** Coral. One per screen, on the primary action. Never decorative. */
  accent: string;
  accentSoft: string;

  // ---- Surfaces -------------------------------------------------------
  /** The page. */
  bg: string;
  /** A raised panel that is NOT glass — lists, sheets. */
  surface: string;
  /** One step further forward. */
  surfaceRaised: string;
  /** Fill behind a `Glass` component, under the blur. */
  glassFill: string;
  glassBorder: string;
  /**
   * Fill for a glass surface that has **no backdrop to blur** — the floating
   * tab bar, which is a sibling of the navigator and so has no screen's
   * backdrop in scope (see `BlurTarget.tsx`).
   *
   * **Opaque**, and it has to be. Translucency only reads as material when
   * there is a blur behind it; without one it is simply a window, and the list
   * scrolling underneath reads straight through the tab labels. A translucent
   * panel with nothing blurring is a bug wearing a style's clothes.
   *
   * The bar still reads as glass, because the light edge and the top sheen are
   * what carry that — see the four conditions in `Glass`. This only replaces the
   * one of the four that cannot work here.
   */
  barFill: string;
  /** Scrims behind modals. */
  scrim: string;

  // ---- Text -----------------------------------------------------------
  text: string;
  textSoft: string;
  textFaint: string;
  /** Text that sits on the Aurora gradient or on `brand`. */
  onBrand: string;

  // ---- Lines ----------------------------------------------------------
  line: string;
  lineSoft: string;

  // ---- Fills ----------------------------------------------------------
  /**
   * A quiet filled chip: an icon disc, a field well, a segmented track.
   *
   * This exists because `lineSoft` was being used for it in 33 places, and
   * `lineSoft` is *ink* — `rgba(15, 23, 42, 0.06)` in light mode. As a border
   * that is correct; as a fill it darkens whatever is behind it, so on the
   * Aurora field every well came out a muddy grey-blue instead of a pale
   * recess. A fill token has to be a fill in both modes, which means it cannot
   * be the line token at a lower alpha.
   *
   * Near-opaque on purpose. A translucent chip on a glass card is sampling the
   * card's own fill sampling the Aurora blobs, and three translucent layers is
   * where a palette turns to mud.
   */
  fillSoft: string;
  /**
   * One step stronger: the unfilled half of a progress bar, a slider track.
   *
   * Needs to be visible *against* `fillSoft`, because a track usually sits
   * inside a well.
   */
  fillStrong: string;

  // ---- State ----------------------------------------------------------
  // The only warm colours in the system. Severity bands read against these.
  ok: string;
  warn: string;
  danger: string;
  info: string;
  okSoft: string;
  warnSoft: string;
  dangerSoft: string;

  // ---- Ink -----------------------------------------------------------
  /**
   * The same meanings as the block above, but **as text and icons on a light
   * ground**. B19.
   *
   * These exist because a colour chosen to be legible as a 40 px fill is not
   * the colour that is legible as 13 px type, and light mode was using one
   * token for both. Measured against `bg` by `theme/contrast.ts`:
   *
   * | as text  | was    | ratio | now    | ratio |
   * |----------|--------|-------|--------|-------|
   * | `brand`  | 0EA5E9 | 2.62  | 0369A1 | 5.62  |
   * | `accent` | FB7185 | 2.55  | BE123C | 5.95  |
   * | `ok`     | 059669 | 3.57  | 047857 | 5.00  |
   * | `warn`   | D97706 | 3.02  | 92400E | 6.71  |
   * | `danger` | DC2626 | 4.57  | B91C1C | 6.12  |
   * | `info`   | 0284C7 | 3.88  | 0369A1 | 5.62  |
   *
   * WCAG AA wants 4.5:1 for body text. Four of those six were under 4:1, which
   * is the band where a colour is visible but not *readable* — and the places
   * they appear are severity labels, warning notes and retry affordances. The
   * one that failed hardest, `warn` at 3.02, was carrying the line on the SOS
   * outcome sheet that tells a person their alert reached nobody.
   *
   * **In dark mode every ink is identical to its fill token**, because the
   * bright-on-navy direction already measures 6.63–11.79. Fixing a light-mode
   * problem by moving the dark palette would be a regression dressed as a fix,
   * so the tokens exist in both and only one side moves.
   *
   * The rule, so the next person need not re-derive it: **a fill or a border
   * takes `warn`; a glyph or a string takes `warnInk`.** The one exception is
   * text drawn over a *dark* ground in light mode — a camera preview, a photo
   * scrim — where the bright token is still correct, because the ink is darker
   * and the ground is not light. `contrast.test.ts` pins the pairings that
   * actually occur rather than every combination of tokens.
   */
  brandInk: string;
  accentInk: string;
  okInk: string;
  warnInk: string;
  dangerInk: string;
  infoInk: string;

  // ---- Elevation ------------------------------------------------------
  shadow: string;
  /** Blur tint for `expo-blur`, which needs to know the mode. */
  blurTint: 'light' | 'dark';
}

/**
 * Light. Not white — `#F6F9FC` with a cool cast.
 *
 * Pure white next to a cyan gradient looks like a missing background; a
 * faintly cool ground makes the glass panels read as floating above something.
 */
export const light: Palette = {
  mode: 'light',

  auroraStops: ['#22D3EE', '#0EA5E9', '#2563EB'],
  // Deepened one step from `#0EA5E9` (B19). This token is now a *fill* — every
  // place it was a glyph or a string moved to `brandInk` — and as a fill its
  // contrast requirement is the label sitting on top of it. `onBrand` is white,
  // and white on `#0EA5E9` measured **2.77**, which fails AA at every text
  // size, large included: the primary button in light mode had an unreadable
  // label. `#027CBB` takes that to **4.56** and is still recognisably the sky
  // blue this palette is built around. The gradient stops are untouched, so the
  // brand itself did not move — only the one solid fill cut from it.
  brand: '#027CBB',
  brandSoft: '#E0F2FE',
  brandStrong: '#0369A1',
  accent: '#FB7185',
  accentSoft: '#FFE4E6',

  bg: '#F6F9FC',
  surface: '#FFFFFF',
  surfaceRaised: '#FFFFFF',
  glassFill: 'rgba(255, 255, 255, 0.62)',
  glassBorder: 'rgba(255, 255, 255, 0.85)',
  barFill: '#FBFCFE',
  scrim: 'rgba(15, 23, 42, 0.45)',

  text: '#0F172A',
  textSoft: '#475569',
  // `#94A3B8` measured **2.43** against `bg` — the worst number in the light
  // palette, on the token carrying 46 pieces of secondary type: timestamps,
  // units, placeholders, the "Not recorded" state on the SOS outcome sheet.
  // `#5A6B82` is **5.15**, and stays clearly fainter than `textSoft` at 7.17,
  // so the ramp still has three distinguishable steps — which is the only
  // reason this token exists at all.
  textFaint: '#5A6B82',
  onBrand: '#FFFFFF',

  line: 'rgba(15, 23, 42, 0.10)',
  lineSoft: 'rgba(15, 23, 42, 0.06)',

  // Pale cool grey, not ink-at-low-alpha. Slate 100/200, which keeps wells in
  // the same colour family as the text ramp and the borders.
  fillSoft: '#EDF2F8',
  fillStrong: '#DBE3EC',

  ok: '#059669',
  warn: '#D97706',
  danger: '#DC2626',
  info: '#0284C7',
  okSoft: '#D1FAE5',
  warnSoft: '#FEF3C7',
  dangerSoft: '#FEE2E2',

  // Darker than their fills, because they are read rather than seen. The table
  // is on `Palette.brandInk`.
  brandInk: '#0369A1',
  accentInk: '#BE123C',
  okInk: '#047857',
  warnInk: '#92400E',
  dangerInk: '#B91C1C',
  infoInk: '#0369A1',

  shadow: 'rgba(15, 23, 42, 0.14)',
  blurTint: 'light',
};

/**
 * Dark. Navy, not black.
 *
 * `#070B14` rather than `#000`: OLED black makes a glass panel's edge vanish,
 * and the whole look depends on being able to see the edge of the glass. A navy
 * ground also keeps the cyan gradient from glowing like neon.
 */
export const dark: Palette = {
  mode: 'dark',

  // Brightened a step: the same stops that read as confident on white look
  // muddy on navy.
  auroraStops: ['#67E8F9', '#38BDF8', '#3B82F6'],
  brand: '#38BDF8',
  brandSoft: 'rgba(56, 189, 248, 0.16)',
  brandStrong: '#7DD3FC',
  accent: '#FDA4AF',
  accentSoft: 'rgba(253, 164, 175, 0.16)',

  bg: '#070B14',
  surface: '#0F172A',
  surfaceRaised: '#172033',
  glassFill: 'rgba(23, 32, 51, 0.58)',
  glassBorder: 'rgba(148, 163, 184, 0.22)',
  barFill: '#111A2B',
  scrim: 'rgba(2, 6, 14, 0.66)',

  text: '#F1F5F9',
  // Lightened from `#94A3B8`, to keep the ramp three steps wide after
  // `textFaint` moved. See the note below.
  textSoft: '#AEBAC9',
  /**
   * Lightened from `#64748B` (B19).
   *
   * Dark mode was the half of the app that passed — with one exception, and it
   * took flattening the translucent tokens to see it. The deepest ground in the
   * app is a field well inside a raised card: `fillSoft` is
   * `rgba(148, 163, 184, 0.13)` composited over `surfaceRaised`, which resolves
   * to about `#272F44`. Against that, `#64748B` measured **2.93** and the first
   * replacement tried, `#78889F`, still only reached **3.61**. A placeholder in
   * a form field was the least readable text in either palette.
   *
   * `#8A9BB0` is **4.59** on that ground and 6.93 on `bg`. Lifting it that far
   * pushed it within 0.49 of `textSoft`, which would have fixed the number and
   * flattened the hierarchy the token exists to express — so `textSoft` moved
   * up too, and the dark ramp now reads 17.97 / 10.00 / 6.93 against `bg`.
   */
  textFaint: '#8A9BB0',
  onBrand: '#04121F',

  line: 'rgba(148, 163, 184, 0.18)',
  lineSoft: 'rgba(148, 163, 184, 0.10)',

  // Lightening the navy rather than darkening it: on a dark ground a recess
  // reads as *less* dark, which is the opposite of the light-mode instinct.
  fillSoft: 'rgba(148, 163, 184, 0.13)',
  fillStrong: 'rgba(148, 163, 184, 0.24)',

  // Lightened for contrast against navy. The same hues, so a user switching
  // modes does not have to relearn what amber means.
  ok: '#34D399',
  warn: '#FBBF24',
  danger: '#FB7185',
  info: '#38BDF8',
  okSoft: 'rgba(52, 211, 153, 0.16)',
  warnSoft: 'rgba(251, 191, 36, 0.16)',
  dangerSoft: 'rgba(251, 113, 133, 0.16)',

  // Identical to the fills above, on purpose. Bright-on-navy already measures
  // 6.63–11.79, so there is nothing to correct here — and the tokens must exist
  // in this palette regardless, or every `t.warnInk` in the app would be
  // `undefined` in dark mode. React Native ignores an undefined colour silently
  // rather than erroring, which is exactly the failure `theme.test.ts` was
  // written to catch.
  brandInk: '#38BDF8',
  accentInk: '#FDA4AF',
  okInk: '#34D399',
  warnInk: '#FBBF24',
  dangerInk: '#FB7185',
  infoInk: '#38BDF8',

  shadow: 'rgba(0, 0, 0, 0.55)',
  blurTint: 'dark',
};

export const palettes: Record<Mode, Palette> = { light, dark };

/**
 * Named gradients, derived from the palette so they switch with the mode.
 *
 * `aurora` is the brand. The rest exist so that a gradient never has to be
 * written inline — an inline array is how a fourth shade of blue gets invented
 * at one in the morning.
 */
export function gradientsFor(t: Palette) {
  return {
    /** The brand. Headers, the active tab pill, hero surfaces. */
    aurora: t.auroraStops,
    /** Two-stop, for small fills where three stops turn to mud. */
    auroraShort: [t.auroraStops[0], t.auroraStops[2]] as const,
    /** The one warm gradient: the SOS button and nothing else. */
    alarm: ['#FB7185', '#E11D48'] as const,
    /** Fades a photo or map into the page so text stays readable on top. */
    scrimDown:
      t.mode === 'light'
        ? (['rgba(246,249,252,0)', 'rgba(246,249,252,0.92)'] as const)
        : (['rgba(7,11,20,0)', 'rgba(7,11,20,0.94)'] as const),
    /** Barely-there sheen on a glass card. Sells the material. */
    sheen:
      t.mode === 'light'
        ? (['rgba(255,255,255,0.55)', 'rgba(255,255,255,0)'] as const)
        : (['rgba(255,255,255,0.10)', 'rgba(255,255,255,0)'] as const),
  };
}

export type Gradients = ReturnType<typeof gradientsFor>;
