/**
 * Labels for the values that come out of the database. B20.
 *
 * Crime categories, report statuses and month names are not screen text. They
 * are *data* — `crime_reports.category` is a Postgres enum, `status` is a check
 * constraint — and the same eight categories are drawn on the map, in the
 * report list, on the report sheet, inside a cluster marker and inside each of
 * those surfaces' screen-reader labels.
 *
 * So the translation cannot live in a screen. `types/contracts/crime.ts` says
 * as much in its own header — *"so that Bangla localisation (Track B, B20) has
 * one place to go"* — and this is that place, sitting beside the catalogue
 * rather than inside the contract so the contract stays free of UI imports.
 *
 * ## Why these take `tr` instead of calling `useT`
 *
 * Several callers are not components. `MapScreen` builds a marker description
 * inside a `.map()`, `ReportsScreen` builds one inside `renderReport`, and
 * `riskBadgeLabel` is a pure function with its own test. A hook cannot be
 * called from any of those, and a module-level `translate(currentLanguage(), …)`
 * would read the language once and never re-render on a switch.
 *
 * ## The fallback is load-bearing
 *
 * Reports are read straight from Supabase with no validation step, so a row
 * written before an enum change — or by a tool that bypassed the app — can
 * carry a category this client has never heard of. Both functions fall back to
 * the raw string, exactly as `crimeCategoryLabel` already did, because showing
 * a person `burglary` is true and showing them `undefined` is not. That
 * behaviour is Defect 3's and it is kept deliberately.
 */
import {
  crimeCategoryLabel,
  isCrimeCategory,
  isReportStatus,
  reportStatusLabel,
} from '../types/contracts/crime';
import type { Translator } from './useT';

/** A crime category, in the reader's language. */
export function crimeLabel(tr: Translator, category: string): string {
  return isCrimeCategory(category)
    ? tr(`crime.${category}`)
    : crimeCategoryLabel(category);
}

/** A report's status, in the reader's language. */
export function statusLabel(tr: Translator, status: string): string {
  return isReportStatus(status) ? tr(`status.${status}`) : reportStatusLabel(status);
}

/**
 * A Gregorian month's short name, 1–12.
 *
 * Bangla uses abbreviations of the Gregorian months here rather than the
 * Bengali calendar's own month names — বৈশাখ is not April, it starts in the
 * middle of it, so using those names would quietly restate every incident date
 * as a different date.
 */
export function monthShort(tr: Translator, month: number): string {
  if (!Number.isInteger(month) || month < 1 || month > 12) return String(month);
  // The cast is safe for 1..12 and the guard above is what makes it so.
  return tr(`month.${month}` as `month.${1}`);
}

/** The same month, spelled out, for the report sheet. */
export function monthLong(tr: Translator, month: number): string {
  if (!Number.isInteger(month) || month < 1 || month > 12) return String(month);
  return tr(`monthLong.${month}` as `monthLong.${1}`);
}
