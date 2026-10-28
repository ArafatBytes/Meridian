/**
 * Every tappable thing in the app has a name a screen reader can read. B19.
 *
 * Read out of the source tree, like `features/risk/clusters.test.ts` and
 * `theme/theme.ui.test.ts`, because what is being checked is how the code is
 * *written* — there is no rendered tree to query without mounting 48 screens.
 *
 * ## What this found when it was written
 *
 * 138 touchables across the app; **52 of them had a label**. The 86 without one
 * included:
 *
 * * the four switches that arm zone alerts, Voice SOS, Shake SOS and the
 *   confirmation countdown — announced as "switch, off", four times down one
 *   screen, with nothing to tell them apart;
 * * every control on `EmergencyContactsScreen`, so there was no way to add a
 *   contact or tell which row's delete button belonged to whom;
 * * the eleven crime-category cards on the report form, which are a set of
 *   radio buttons distinguished only by a fill colour;
 * * the approve button on a General Diary, whose whole behaviour is a gate that
 *   opens when you scroll to the end — a visual instruction with no audible
 *   equivalent.
 *
 * Taken together: a blind user could not arm the app's automatic protections,
 * could not add the contact those protections alert, and could not file a
 * General Diary. The SOS *button* was labelled, which is how this went
 * unnoticed — the one control everybody tests by hand was fine.
 *
 * ## Why a label and not just visible text
 *
 * React Native does read a touchable's child `Text` when there is no label, so
 * a button reading "Save" is not silent. The cases that break are the ones this
 * app is full of:
 *
 * * **Icon-only controls.** A bare `<Ionicons name="trash-outline" />` has no
 *   text at all. This was the most common failure.
 * * **Repeated rows.** Thirteen delete buttons that all announce "Delete" are
 *   thirteen identical buttons.
 * * **Multiple children.** A card with a publisher, a timestamp, a headline and
 *   a claim reads as four separate stops with nothing joining them.
 *
 * So the rule is a label on every touchable, with `accessible={false}` or
 * `importantForAccessibility="no"` as the deliberate opt-out for a wrapper that
 * is not a control — the keyboard-dismiss overlay on the contacts form being
 * the one real instance.
 */

import fs from 'fs';
import path from 'path';

import { en, translate } from './i18n';

const SRC = __dirname;

/** Every .ts/.tsx under src/, so a new screen is covered without being listed. */
function sourceFiles(dir: string = SRC): string[] {
  const found: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...sourceFiles(full));
    } else if (/\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name)) {
      found.push(full);
    }
  }
  return found;
}

const TOUCHABLES = [
  'TouchableOpacity',
  'TouchableWithoutFeedback',
  'TouchableHighlight',
  'Pressable3D',
  'Pressable',
];

const OPEN_TAG = new RegExp(`<(${TOUCHABLES.join('|')})\\b`, 'g');

/**
 * The attribute text of the JSX tag that starts at `start`.
 *
 * Brace-counting rather than a regex, because attribute values in this codebase
 * routinely contain `>` — every arrow function in an `onPress`, and a few
 * comparisons inside template literals. `/<Touchable[^>]*>/` stops at the first
 * one of those and reports a labelled tag as unlabelled.
 */
function attributesOf(source: string, start: number): string {
  let depth = 0;
  for (let i = start; i < source.length; i++) {
    const c = source[i];
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0) return source.slice(start, i + 1);
  }
  return source.slice(start);
}

const HAS_NAME =
  /accessibilityLabel\s*=|accessibilityLabelledBy\s*=|aria-label\s*=/;

/**
 * Deliberately not a control.
 *
 * `accessible={false}` and `importantForAccessibility="no"` both mean "this is
 * layout, not an interactive element", which is a legitimate answer for a
 * wrapper whose job is to catch a stray tap. The opt-out is explicit so that it
 * reads as a decision in the diff rather than as an omission.
 */
const OPTED_OUT =
  /accessible=\{false\}|accessibilityElementsHidden|importantForAccessibility\s*=\s*["']no/;

interface Finding {
  file: string;
  line: number;
  component: string;
}

function unlabelledTouchables(): Finding[] {
  const findings: Finding[] = [];

  for (const file of sourceFiles()) {
    const source = fs.readFileSync(file, 'utf8');
    OPEN_TAG.lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = OPEN_TAG.exec(source)) !== null) {
      const attributes = attributesOf(source, match.index);
      if (HAS_NAME.test(attributes) || OPTED_OUT.test(attributes)) continue;

      findings.push({
        file: path.relative(SRC, file).split(path.sep).join('/'),
        line: source.slice(0, match.index).split('\n').length,
        component: match[1],
      });
    }
  }

  return findings;
}

describe('screen-reader labels', () => {
  it('are on every touchable in the app', () => {
    const findings = unlabelledTouchables();

    // Listed in the failure rather than counted, because the useful output is
    // "add a label at NewsScreen.tsx:232", not "87 !== 0".
    const message = findings
      .map(f => `  ${f.file}:${f.line}  <${f.component}>`)
      .join('\n');

    expect(message).toBe('');
    expect(findings).toEqual([]);
  });

  it('are on the switches that arm an automatic SOS', () => {
    // Called out separately from the sweep above because these are the reason
    // the sweep exists, and because a `Switch` is not in `TOUCHABLES` — it is a
    // different component and would not be caught by it.
    //
    // Zone alerts, Voice SOS, Shake SOS and the countdown. Four switches, each
    // of which arms something that acts without being asked; unlabelled, a
    // screen reader gives a user four identical "switch, off" controls and no
    // way to know which is which.
    const guardian = fs.readFileSync(
      path.join(SRC, 'features', 'guardian', 'GuardianScreen.tsx'),
      'utf8',
    );

    const switches = guardian.match(/<Switch\b/g) ?? [];
    expect(switches.length).toBeGreaterThan(0);

    let index = 0;
    let found = 0;
    while ((index = guardian.indexOf('<Switch', index)) !== -1) {
      expect(attributesOf(guardian, index)).toMatch(HAS_NAME);
      found++;
      index += 7;
    }
    expect(found).toBe(switches.length);
  });

  it('are on the live meters, which carry information no reader can see', () => {
    // A meter is a bar, a peak marker and a threshold line, and this screen's
    // own instructions tell the user to "watch the live reading, then set the
    // line". A screen-reader user cannot watch anything, so the reading and
    // whether it is over the threshold have to be announced — otherwise the
    // calibration the screen exists for is impossible rather than awkward.
    const guardian = fs.readFileSync(
      path.join(SRC, 'features', 'guardian', 'GuardianScreen.tsx'),
      'utf8',
    );
    expect(guardian).toContain('accessibilityRole="progressbar"');
    expect(guardian).toMatch(/accessibilityValue=\{\{/);
    // The sentence moved into the catalogue with B20, so both halves are
    // pinned: the screen must reach for the keys, and the keys must still say
    // which side of the line the reading is on. Checked in both languages,
    // because a reader using the Bangla needs the announcement just as much.
    expect(guardian).toMatch(/guardian\.aboveThreshold|guardian\.belowThreshold/);
    for (const language of ['en', 'bn'] as const) {
      expect(translate(language, 'guardian.aboveThreshold').trim()).not.toBe('');
      expect(translate(language, 'guardian.belowThreshold')).not.toBe(
        translate(language, 'guardian.aboveThreshold'),
      );
    }
    expect(en['guardian.aboveThreshold']).toContain('Above the threshold');
    expect(en['guardian.belowThreshold']).toContain('Below the threshold');
  });
});

describe('the attribute scanner itself', () => {
  // The scanner is the thing standing between this rule and a regression, and
  // a scanner that silently passes everything is worse than no test. These pin
  // the two cases that made the first version of it wrong.
  it('reads past a `>` inside an arrow function', () => {
    const source = '<Pressable onPress={() => go()} accessibilityLabel="x" />';
    expect(attributesOf(source, 0)).toMatch(HAS_NAME);
  });

  it('reads past a `>` inside a comparison in an attribute', () => {
    const source =
      '<Pressable disabled={count > 0} accessibilityLabel="x">child</Pressable>';
    expect(attributesOf(source, 0)).toMatch(HAS_NAME);
  });

  it('does not run past the end of the tag into a later label', () => {
    // The opposite failure: a greedy scanner would find the label on the
    // *second* element and call the first one labelled.
    const source = '<Pressable onPress={go} /><Pressable accessibilityLabel="x" />';
    expect(attributesOf(source, 0)).not.toMatch(HAS_NAME);
  });

  it('finds nothing to report in a file with no touchables', () => {
    expect(attributesOf('<View />', 0)).toBe('<View />');
  });
});
