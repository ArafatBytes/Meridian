/**
 * `useT()` — the hook a screen uses to get its strings. B20.
 *
 *     const t = useT();
 *     <Text>{t('sos.notSent')}</Text>
 *     <Text>{t('map.savedAge', { age: '12 min ago' })}</Text>
 *
 * The returned function is memoised on the resolved language, so it is a stable
 * dependency for `useCallback` and `useMemo` and changes identity exactly when
 * the language does — which is also what makes every translated screen
 * re-render on a language switch without any of them subscribing to anything.
 *
 * ## The name
 *
 * `t` collides with the palette, which is also `t` by long-standing convention
 * in this codebase (`const { t } = useTheme()`). That is a real nuisance and
 * the alternative was worse: every i18n library in the ecosystem calls this `t`
 * and renaming it would make every example on the internet wrong for this
 * codebase.
 *
 * The convention adopted here is that **a file which needs both destructures
 * the palette as `t` and names the translator `tr`**, because the palette
 * appears in a file three times as often. The files that do this say so at
 * their import.
 */
import { useMemo } from 'react';

import { resolveLanguage, translate, useLanguageStore } from './languageStore';
import type { LanguageCode, StringKey } from './strings';

export type Translator = (
  key: StringKey,
  values?: Record<string, string | number>,
) => string;

export interface Localisation {
  t: Translator;
  /** The language actually in use, after `system` has been resolved. */
  language: LanguageCode;
}

/** The translator and the resolved language. */
export function useLocalisation(): Localisation {
  const preference = useLanguageStore(s => s.preference);
  const language = resolveLanguage(preference);

  const t = useMemo<Translator>(
    () => (key, values) => translate(language, key, values),
    [language],
  );

  return { t, language };
}

/** Just the translator, for the common case. */
export function useT(): Translator {
  return useLocalisation().t;
}

export default useT;
