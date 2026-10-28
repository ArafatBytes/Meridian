/**
 * Localisation. B20.
 *
 * English and Bangla, across the whole app: every screen, dialog, validation
 * message and screen-reader label, plus the notification channel names Android
 * shows in its own settings. `strings.ts` lists the handful of things left in
 * English on purpose — chiefly the prose the backend composes, which is
 * forwarded verbatim rather than rewritten on the device.
 *
 * Four entry points, depending on where the caller stands:
 *
 * * `useT()` — a component. Re-renders on a language switch.
 * * `translate(currentLanguage(), ...)` — a service, a callback or a
 *   background task, where there is no render and no hook.
 * * a `tr: Translator` parameter — a pure function with its own tests. The
 *   duration helpers, `vocabulary.ts`, `riskBadgeLabel`, the navigation
 *   instruction builder and `composeZoneAlert` all take one, which is what
 *   lets their tests assert the English without mounting a provider.
 * * a `StringKey` in a returned value — a contract or a table that names a
 *   string without rendering it (`blockingPushProblem`, `VOICE_BLOCK_KEY`,
 *   `ALERT_CHANNELS`). The caller translates, so the words follow a switch and
 *   the branch is on a code rather than on English inside a sentence.
 */
export {
  LANGUAGE_NAMES,
  bn,
  catalogues,
  en,
  type Catalogue,
  type LanguageCode,
  type StringKey,
} from './strings';

export {
  currentLanguage,
  detectDeviceLanguage,
  interpolate,
  resolveLanguage,
  translate,
  useLanguageStore,
  type LanguagePreference,
  type LanguageState,
} from './languageStore';

export { useLocalisation, useT, type Localisation, type Translator } from './useT';

export { crimeLabel, monthLong, monthShort, statusLabel } from './vocabulary';

export {
  compactAgo,
  compactRemaining,
  distance,
  duration,
  spelledAge,
} from './duration';

export { LanguageChoice } from './LanguageChoice';
