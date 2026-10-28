/**
 * Which language the app is in, and the lookup itself. B20.
 *
 * ## Three states, for the same reason the theme has three
 *
 * `system` / `en` / `bn`. "Follow the phone" has to be the default *and* has to
 * be distinguishable from "the user chose English", or a Bangla-locale phone
 * belonging to someone who once tapped English would be stuck in English after
 * a reinstall for reasons they could not see. `ThemeProvider` makes the same
 * argument about dusk; it is the same shape of mistake.
 *
 * ## How the device language is detected, and why it is defensive
 *
 * `expo-localization` is not installed, and adding a native module to read one
 * string is not worth it. The locale is taken from `Intl`, which Hermes enables
 * by default on both platforms in React Native 0.86.
 *
 * It is still wrapped in a try/catch that falls back to English. `Intl` is a
 * build-time flag in Hermes and a release build with it disabled would throw
 * here — at module scope, during startup, in a store the whole app imports. An
 * app that will not launch because it could not work out what language to greet
 * you in is a worse outcome than one that greets you in the wrong one.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { catalogues, type LanguageCode, type StringKey } from './strings';

export type LanguagePreference = LanguageCode | 'system';

/**
 * The phone's language, as one of ours.
 *
 * Matches on the language subtag only: `bn-BD`, `bn-IN` and a bare `bn` all
 * mean Bangla here, because this catalogue has one Bangla and the difference
 * between Dhaka and Kolkata usage is not something a locale tag is going to
 * settle.
 */
export function detectDeviceLanguage(): LanguageCode {
  try {
    const locale = new Intl.DateTimeFormat().resolvedOptions().locale ?? '';
    return locale.toLowerCase().startsWith('bn') ? 'bn' : 'en';
  } catch {
    // See the note above: a missing `Intl` must not stop the app starting.
    return 'en';
  }
}

export interface LanguageState {
  /** What the user asked for, which may be `system`. */
  preference: LanguagePreference;
  setPreference: (next: LanguagePreference) => void;
}

export const useLanguageStore = create<LanguageState>()(
  persist(
    set => ({
      preference: 'system',
      setPreference: preference => set({ preference }),
    }),
    {
      name: 'meridian.language.v1',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);

/** Resolve a preference to an actual catalogue. */
export function resolveLanguage(preference: LanguagePreference): LanguageCode {
  return preference === 'system' ? detectDeviceLanguage() : preference;
}

/**
 * Fill `{name}` placeholders.
 *
 * A placeholder with no matching value is **left in the string** rather than
 * replaced with an empty space. "saved {age}" on screen is obviously a bug and
 * gets reported; "saved " reads as a finished sentence and does not. The same
 * argument the palette makes about an undefined colour being silently ignored.
 */
export function interpolate(
  template: string,
  values?: Record<string, string | number>,
): string {
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  );
}

/**
 * Look a key up in a language. The function `useT` wraps.
 *
 * Separate from the hook so that the SMS body — which is built inside a
 * callback in `useSOS`, not during a render — can be translated by the same
 * path as everything on screen.
 */
export function translate(
  language: LanguageCode,
  key: StringKey,
  values?: Record<string, string | number>,
): string {
  // `bn` is typed as the full catalogue shape, so a missing key is a compile
  // error rather than something to handle here. The `?? key` is for the one
  // case types cannot cover: a key arriving from untyped JavaScript, where
  // showing the key is more useful than showing `undefined`.
  const template = catalogues[language][key] ?? catalogues.en[key] ?? key;
  return interpolate(template, values);
}

/** The current language, outside a component. For callbacks and services. */
export function currentLanguage(): LanguageCode {
  return resolveLanguage(useLanguageStore.getState().preference);
}
