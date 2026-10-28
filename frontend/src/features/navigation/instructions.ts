/**
 * Turning a manoeuvre into a sentence.
 *
 * Separate from `progress.ts` because it is not geometry, and separate from
 * `NavigationBanner.tsx` because it is the part worth testing: the whole value of
 * street names is lost if the phrasing is wrong, and the failure mode is a
 * sentence that trails off into nothing on roads OSM has no name for — which in
 * Dhaka is a large share of them.
 *
 * ## Two sources, one sentence
 *
 * The banner can narrate from either:
 *
 * * **OSRM steps** — a manoeuvre type, a modifier and an OSM road name. This is
 *   what gives "Turn left onto Mirpur Road".
 * * **Route geometry** — the bend angles of the polyline, from
 *   `progress.nextTurn`. A reliable side and distance, and no name.
 *
 * Steps are preferred and the geometry is the fallback, and the fallback is not
 * rare: the straight-line route has no steps at all, and a step on an unnamed lane
 * has a type and a modifier but `name === ""`. So the composition degrades in two
 * stages rather than one — named manoeuvre, then unnamed manoeuvre, then pure
 * geometry — and each stage is a sentence that is still true.
 *
 * ## What it will not do
 *
 * It never invents a name, and it never says "onto" without one. "Turn left onto"
 * followed by nothing is the single most likely bug here, and the reason `name` is
 * checked at every use rather than once at the top.
 *
 * ## Why the joins are catalogue keys and not string concatenation
 *
 * B20's second slice. English composes this sentence by appending: verb, then
 * "onto <road>", then "in <distance>". Bangla does not — the road name comes
 * first and takes a postposition, and the distance leads the clause. So
 * `nav.onto`, `nav.now` and `nav.in` are templates with named placeholders and
 * each language puts them in its own order. Translating the words alone and
 * keeping the English glue would have produced fluent-looking nonsense, which
 * on a banner somebody is reading while walking is worse than English.
 */

import { distance as formatDistance } from '../../i18n/duration';
import type { StringKey, Translator } from '../../i18n';
import { type NavStep, type StepHint, type TurnHint } from './progress';

/**
 * Human phrasing for OSRM's modifiers.
 *
 * `uturn` is spelled out: "Make a U-turn" rather than "Turn uturn". `straight` maps
 * to nothing, because the manoeuvre phrase already carries it ("Continue", "Keep
 * going") and "Turn straight" is not a thing.
 */
const MODIFIER_PHRASE: Record<string, StringKey | ''> = {
  left: 'nav.sideLeft',
  right: 'nav.sideRight',
  'slight left': 'nav.sideSlightLeft',
  'slight right': 'nav.sideSlightRight',
  'sharp left': 'nav.sideSharpLeft',
  'sharp right': 'nav.sideSharpRight',
  // Empty on purpose, and load-bearing: the manoeuvre phrase already carries
  // "straight" ("Continue", "Keep going"), and "Turn straight" is not a thing.
  straight: '',
  uturn: 'nav.sideAround',
};

/**
 * The same directions, for the start of a line.
 *
 * `turnInstruction` opens with the direction, and English capitalises there
 * while `MODIFIER_PHRASE` must stay lowercase for mid-sentence use. Two tables
 * rather than `toUpperCase()` on the first letter, because that trick is wrong
 * in Bangla -- it has no capital letters, so it would silently do nothing in
 * one language and be the only thing holding the other together.
 */
const DIRECTION_PHRASE: Record<string, StringKey> = {
  left: 'nav.dirLeft',
  right: 'nav.dirRight',
  'slight left': 'nav.dirSlightLeft',
  'slight right': 'nav.dirSlightRight',
  'sharp left': 'nav.dirSharpLeft',
  'sharp right': 'nav.dirSharpRight',
};

/**
 * The verb for each manoeuvre type.
 *
 * OSRM's full vocabulary is larger than this; anything unlisted falls back to the
 * generic turn phrasing, which is correct for every type that carries a modifier.
 * Adding a type here is a presentation improvement, never a correctness fix.
 */
function verbFor(tr: Translator, step: NavStep): string {
  const sideKey = MODIFIER_PHRASE[step.modifier] ?? '';
  const side = sideKey ? tr(sideKey) : '';

  switch (step.maneuver_type) {
    case 'arrive':
      return tr('nav.arrive');
    case 'depart':
      return tr('nav.depart');
    case 'roundabout':
    case 'rotary':
      return side ? tr('nav.roundaboutGo', { side }) : tr('nav.roundaboutPlain');
    case 'roundabout turn':
      return side ? tr('nav.roundaboutTurn', { side }) : tr('nav.roundaboutPlain');
    case 'fork':
      return side ? tr('nav.keep', { side }) : tr('nav.keepGoing');
    case 'merge':
      return side ? tr('nav.merge', { side }) : tr('nav.mergePlain');
    case 'on ramp':
      return side ? tr('nav.ramp', { side }) : tr('nav.rampPlain');
    case 'off ramp':
      return side ? tr('nav.exit', { side }) : tr('nav.exitPlain');
    case 'end of road':
      return side ? tr('nav.endOfRoadTurn', { side }) : tr('nav.endOfRoad');
    case 'new name':
    case 'continue':
      return side && step.modifier !== 'straight'
        ? tr('nav.continueSide', { side })
        : tr('nav.continue');
    case 'turn':
    default:
      if (step.modifier === 'uturn') return tr('nav.uturn');
      if (side) return tr('nav.turnSide', { side });
      // No modifier at all, on a manoeuvre OSRM calls a turn. Saying "Continue
      // onto Mirpur Road" at a corner the user has to turn at is the one wrong
      // answer available here, because it is confidently the opposite. "Turn"
      // names the manoeuvre and invents no direction.
      //
      // `!step.modifier` rather than `!side`, and the difference is the whole
      // correctness of this line: `straight` maps to an empty phrase on purpose,
      // so `side` is also empty for a `turn` that goes straight through a
      // junction -- which is a continuation, and "Continue" is right for it.
      // Every other type reaching this branch is a continuation too.
      return tr(
        step.maneuver_type === 'turn' && !step.modifier ? 'nav.turnPlain' : 'nav.continue',
      );
  }
}

/**
 * The instruction for a step, with its distance.
 *
 * Shape: `<verb> onto <name> in <distance>`, with each clause dropped when the
 * data for it is absent:
 *
 * ```
 *   Turn left onto Mirpur Road in 120 m     name present
 *   Turn left in 120 m                      name empty — most Dhaka lanes
 *   Turn left now                           within 20 m
 *   Arrive in 60 m                          the final step
 * ```
 *
 * Under 20 m the distance is inside the GPS error, so naming it is false precision
 * — "turn left in 10 m" while you are already standing at the corner.
 */
export function stepInstruction(tr: Translator, hint: StepHint): string | null {
  const step = hint.next ?? hint.current;
  if (!step) return null;

  const verb = verbFor(tr, step);
  // Still never "onto" without a name: the template is only reached when there
  // is one, which is the same check this always made.
  const named = step.name ? tr('nav.onto', { verb, road: step.name }) : verb;

  if (step.maneuver_type === 'arrive') {
    return hint.distanceM < 20
      ? tr('nav.arriveAtDestination')
      : tr('nav.arriveIn', { distance: formatDistance(tr, hint.distanceM) });
  }

  if (hint.distanceM < 20) return tr('nav.now', { phrase: named });
  return tr('nav.in', { phrase: named, distance: formatDistance(tr, hint.distanceM) });
}

/**
 * The instruction from geometry alone. The fallback, and the only narration
 * available on a route with no steps.
 *
 * "Continue" rather than "Go straight" when there is no turn within the lookahead:
 * `nextTurn` returns `straight` both for a genuinely straight road and for "no turn
 * found in the next 500 m", and "continue for 1.2 km" is true in both cases where
 * "go straight for 1.2 km" implies the road does not bend at all.
 */
export function turnInstruction(tr: Translator, turn: TurnHint | null): string {
  if (!turn) return tr('nav.followingRoute');
  if (turn.direction === 'straight') {
    return tr('nav.continueFor', { distance: formatDistance(tr, turn.distanceM) });
  }
  if (turn.distanceM < 20) {
    // The coarse side, because "turn slightly left now" is not actionable at
    // ten metres -- the bend is already under your feet.
    const coarse = turn.direction.replace('slight ', '').replace('sharp ', '');
    return tr('nav.turnNowGeometry', {
      side: tr(coarse === 'left' ? 'nav.sideLeft' : 'nav.sideRight'),
    });
  }
  const direction = tr(DIRECTION_PHRASE[turn.direction] ?? 'nav.continue');
  return tr('nav.directionIn', {
    direction,
    distance: formatDistance(tr, turn.distanceM),
  });
}

/**
 * The instruction to show, from whichever source has one.
 *
 * Steps win when they exist. The geometry is not merely a fallback for a missing
 * router, though — it is what covers the straight-line estimate and a route whose
 * steps arrived empty, both of which are states this app really reaches.
 */
export function instructionFor(
  tr: Translator,
  step: StepHint | null,
  turn: TurnHint | null,
): string {
  if (step) {
    const fromStep = stepInstruction(tr, step);
    if (fromStep) return fromStep;
  }
  return turnInstruction(tr, turn);
}

/**
 * The road currently being travelled, or null.
 *
 * Shown as a secondary line — "on Kazi Nazrul Islam Avenue" — which is what makes
 * a named route legible at a glance without the instruction having to carry two
 * names at once. Null when the current way is unnamed, which is the common case on
 * a lane.
 */
export function currentRoadName(step: StepHint | null): string | null {
  const name = step?.current?.name;
  return name ? name : null;
}
