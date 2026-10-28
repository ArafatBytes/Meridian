/**
 * The one line on the map that says what is being shown. B18.
 *
 * ## Why this is its own file with its own test
 *
 * Because it is the sentence that was wrong, and it was wrong in the most
 * expensive way a sentence in this app can be.
 *
 * The badge used to read `${riskFlags.length} risk flags`, with a `riskError`
 * string shown in its place when the flag fetch had failed. That covers one of
 * the three things that can happen and misreports the other two:
 *
 * * The flag fetch *succeeded* with nothing in range → `0 risk flags`. Correct.
 * * The flag fetch *failed* → `Risk layer unavailable`. Correct, but the cluster
 *   and news layers had already been set to `[]` with only a console warning, so
 *   the map beneath the badge was empty for a reason the badge did not give.
 * * There was **no connection at all** → the flag fetch threw, so the badge said
 *   `Risk layer unavailable` — four words that a person reads as *a feature of
 *   the app is broken*, not as *you are looking at a map that does not know
 *   anything about where you are standing*.
 *
 * The third case is the one that mattered. Separating the label from the screen
 * means it can be asserted directly, and it is: a safety claim that only exists
 * inside a 3,500-line component's JSX is a safety claim nothing is checking.
 *
 * ## The rule it enforces
 *
 * **A count is only ever printed for a layer that actually loaded.** Everything
 * else says why there is no count. There is no state in which this function
 * returns a number it did not get from the server.
 *
 * ## Why the translator is a parameter
 *
 * Same reason `describeAge` is: this function stays pure and testable, and the
 * test can assert the English without mounting a provider. It is injected
 * rather than imported because `useT()` is a hook and this is not a component.
 *
 * Before B20's second slice this file built its sentences from English
 * literals, which meant the Bangla written for `map.*` in the catalogue was
 * never shown to anybody -- the badge was the one line on the map that could
 * not be translated, and it is the line that carries the safety claim.
 */
import type { Translator } from '../../i18n';

/** Where the layer on screen came from. Mirrors `MapScreen`'s own state. */
export type LayerSource =
  | { kind: 'live' }
  | { kind: 'cached'; savedAt: number }
  | { kind: 'unavailable' };

export interface RiskBadgeInput {
  source: LayerSource;
  /** True when NetInfo says there is no route to the internet. */
  offline: boolean;
  flagCount: number;
  clusterCount: number;
  /** `newsLabel()`'s output, or null when there is nothing to say about news. */
  news: string | null;
  /** Hours ahead of now the dev-only time control is set to. 0 is live. */
  asOfOffsetHours: number;
  /** `describeAge` from the offline cache, injected so this stays pure. */
  describeAge: (savedAt: number) => string;
  /** The translator, injected for the same reason. */
  tr: Translator;
}

/** What the badge says, and how alarmed its dot should look. */
export interface RiskBadge {
  text: string;
  /**
   * Which palette token the dot takes.
   *
   * `ok` for a live layer, `info` for the time control, `warn` for a dated
   * snapshot, `danger` for no data at all. Deliberately four values rather than
   * a boolean: "showing you something an hour old" and "showing you nothing"
   * are different enough that one colour for both would waste the only
   * pre-attentive channel this badge has.
   */
  tone: 'ok' | 'info' | 'warn' | 'danger';
}

export function riskBadge({
  source,
  offline,
  flagCount,
  clusterCount,
  news,
  asOfOffsetHours,
  describeAge,
  tr,
}: RiskBadgeInput): RiskBadge {
  // ---- Nothing loaded -------------------------------------------------
  //
  // Checked first, and worded by *cause* rather than by symptom. "No internet"
  // tells a person something they can act on; "Risk layer unavailable" invites
  // them to conclude the area is clear, which is the inference this whole
  // feature exists to stop them making.
  if (source.kind === 'unavailable') {
    return {
      text: tr(offline ? 'map.offlineNoWarnings' : 'map.couldNotLoad'),
      tone: 'danger',
    };
  }

  // ---- A snapshot -----------------------------------------------------
  //
  // The age goes first, not the counts. The counts are real — they came from
  // the server, for this area — but they are a reading from a past instant, and
  // severity decays continuously on the server side (the device holds no decay
  // arithmetic at all; see `types/contracts/risk.ts`). Leading with the age is
  // what stops a number from being read as current.
  if (source.kind === 'cached') {
    const age = describeAge(source.savedAt);
    const counts = [
      tr('map.riskFlags', { count: flagCount }),
      clusterCount > 0 ? tr('map.reportAreas', { count: clusterCount }) : '',
    ]
      .filter(Boolean)
      .join(' · ');
    // The age phrase and the dash live in the catalogue together, because the
    // em dash is an English typographic habit and a translator may not want it.
    const prefix = tr(offline ? 'map.savedAge' : 'map.notUpdatingAge', { age });
    return {
      text: `${prefix} · ${counts}`,
      tone: 'warn',
    };
  }

  // ---- Live -----------------------------------------------------------
  //
  // The original line, unchanged. Counted separately and never summed: they are
  // different claims, and "14 things on the map" would be exactly the number
  // that hides the distinction these layers exist to make.
  const text = [
    tr('map.riskFlags', { count: flagCount }),
    clusterCount > 0 ? tr('map.reportAreas', { count: clusterCount }) : '',
    news,
  ]
    .filter(Boolean)
    .join(' · ');

  return { text, tone: asOfOffsetHours > 0 ? 'info' : 'ok' };
}
