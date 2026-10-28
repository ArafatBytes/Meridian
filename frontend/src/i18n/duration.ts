/**
 * Durations, distances and ages, in the reader's language. B20.
 *
 * ## Why this is shared rather than per-screen
 *
 * Because it already was not, and the files had drifted *in English*. Before
 * this module the flag sheet wrote "3 h ago", the system status page wrote
 * "3 hours ago", and `progress.ts` wrote "3 h" — three formatters, three
 * spellings, one quantity. Translating each in place would have produced the
 * same divergence again in a second language, where it is harder to notice.
 *
 * ## Singular and plural are separate keys
 *
 * Bangla does not pluralise by adding `s`, so `{count} day{s}` cannot be one
 * string with a conditional letter. Every count that can be 1 therefore has
 * two keys and the call site picks, which is the convention the catalogue uses
 * throughout — see the note above `en` in `strings.ts`.
 *
 * ## These take `tr`, like `vocabulary.ts`
 *
 * Most callers are pure functions with their own tests (`progress.ts`,
 * `instructions.ts`, `agentCatalogue.ts`), and a hook cannot be called from
 * any of them. Passing the translator keeps them pure and keeps their tests
 * able to assert the English without mounting a provider.
 */
import type { Translator } from './useT';

/** "480 m", "1.2 km" — coarsened the way `formatDistance` always has been. */
export function distance(tr: Translator, metres: number): string {
  if (metres < 1000) {
    return tr('dur.metres', { count: Math.max(0, Math.round(metres / 10) * 10) });
  }
  return tr('dur.km', { count: (metres / 1000).toFixed(metres < 10_000 ? 1 : 0) });
}

/** "<1 min", "12 min", "1 h 20 min". Never "0 min", which reads as broken. */
export function duration(tr: Translator, seconds: number): string {
  if (seconds < 60) return tr('dur.underMinute');
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return tr('dur.min', { count: minutes });
  const hours = Math.floor(minutes / 60);
  return tr('dur.hourMin', { hours, minutes: minutes % 60 });
}

/**
 * "18m", "3h 20m", "6 days" — the compact form, for a flag's remaining life.
 *
 * Coarsens as the number grows, because precision that cannot be acted on is
 * noise: a road-works flag with five weeks left does not need its minutes.
 * Returns null once it has expired, so the caller can say so in words rather
 * than print "0m".
 */
export function compactRemaining(tr: Translator, minutes: number): string | null {
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  if (minutes < 60) return tr('dur.minutes', { count: minutes });
  if (minutes < 60 * 24) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest ? tr('dur.hoursMinutes', { hours, minutes: rest }) : tr('dur.hours', { count: hours });
  }
  const days = Math.round(minutes / (60 * 24));
  return days === 1 ? tr('dur.day') : tr('dur.days', { count: days });
}

/** "40 min ago", "3 h ago", "6 days ago" — the compact age, for the flag sheet. */
export function compactAgo(tr: Translator, minutes: number): string | null {
  if (!Number.isFinite(minutes) || minutes < 0) return null;
  if (minutes < 60) return tr('ago.minutes', { count: minutes });
  if (minutes < 60 * 48) return tr('ago.hours', { count: Math.round(minutes / 60) });
  return tr('ago.days', { count: Math.round(minutes / (60 * 24)) });
}

/**
 * "just now", "4 minutes ago", "2 days ago" — the spelled-out age.
 *
 * Takes **seconds the server measured**, not a date, so the handset clock never
 * enters the calculation. A phone twenty minutes out would otherwise report a
 * fresh run as twenty minutes old, or produce a negative age and render "in 20
 * minutes". `null` means it has never run, which is its own sentence.
 */
export function spelledAge(tr: Translator, seconds: number | null): string {
  if (seconds === null) return tr('ago.neverRun');
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) return tr('ago.justNow');
  const minutes = Math.round(safe / 60);
  if (minutes < 60) {
    return minutes === 1 ? tr('ago.oneMinute') : tr('ago.manyMinutes', { count: minutes });
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return hours === 1 ? tr('ago.oneHour') : tr('ago.manyHours', { count: hours });
  }
  const days = Math.round(hours / 24);
  return days === 1 ? tr('ago.oneDay') : tr('ago.manyDays', { count: days });
}
