/**
 * The language picker: English / বাংলা / System. B20.
 *
 * Three states for the same reason `ThemeChoice` has three — "follow the phone"
 * has to be a choice the user can get back to, or a Bangla-locale phone
 * belonging to somebody who once tapped English is stuck in English for
 * reasons they cannot see.
 *
 * ## Why this is not `ThemeChoice` with different options
 *
 * It nearly is, and extracting a shared `SegmentedChoice` was the first
 * instinct. It was not done, for one reason worth recording: `ThemeChoice`'s
 * sliding thumb is an `Animated.spring` driven by the index of the selected
 * option, keyed to a width measured by `onLayout`, and the generic version of
 * that needs the option type, the icon type, the haptic and the label
 * rendering all threaded through as parameters. The result is a component with
 * six props that is harder to read than either of the two things it replaces.
 *
 * This one therefore has **no animated thumb** — the active segment simply
 * takes the raised surface. Visually that is where `ThemeChoice`'s thumb comes
 * to rest, so the two controls look like the same control at rest and differ
 * only in a 400 ms transition. That is the right trade for a setting somebody
 * touches once.
 *
 * ## Each language is written in itself
 *
 * "বাংলা", not "Bengali". A person looking for their own language is scanning
 * for the script they read, and a list that names every language in English is
 * a list that is useless to exactly the people who need it.
 */
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '../theme/ThemeProvider';
import { LANGUAGE_NAMES } from './strings';
import { useLanguageStore, type LanguagePreference } from './languageStore';
// The palette is `t` in this file, so the translator is `tr`. See `useT.ts`.
import { useT } from './useT';

const OPTIONS: readonly { key: LanguagePreference; label: string; icon: string }[] = [
  { key: 'en', label: LANGUAGE_NAMES.en, icon: 'text-outline' },
  { key: 'bn', label: LANGUAGE_NAMES.bn, icon: 'language-outline' },
  // "System" is not translated and is not in the catalogue. Every label in
  // this control has to be legible to somebody who does not read the language
  // the app is currently in -- that is the whole point of a language picker --
  // so translating this one into the language being left behind would defeat
  // it. It matches `ThemeChoice`'s third option for the same reason.
  { key: 'system', label: 'System', icon: 'phone-portrait-outline' },
];

export const LanguageChoice: React.FC = () => {
  const { t, type, space, radius } = useTheme();
  const tr = useT();
  const preference = useLanguageStore(s => s.preference);
  const setPreference = useLanguageStore(s => s.setPreference);

  return (
    <View
      style={[
        styles.segment,
        { borderRadius: radius.pill, backgroundColor: t.fillSoft, borderColor: t.line },
      ]}
      // One radiogroup, so a screen reader announces this as a single choice
      // with three options rather than three unrelated buttons.
      accessibilityRole="radiogroup"
      // The group's label *is* translated, unlike "System" below it. The two
      // are different problems: an option's label has to be legible to
      // somebody who does not read the language the app is in, because they
      // are about to leave it -- while this one only names what the control
      // is for, to a screen reader the user has already set to their own
      // language.
      accessibilityLabel={tr('profile.languageAria')}
    >
      {OPTIONS.map(option => {
        const active = option.key === preference;
        return (
          <Pressable
            key={option.key}
            onPress={() => {
              if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => {});
              setPreference(option.key);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            // The label is the language's own name, which a screen reader set
            // to one language will mispronounce in the other. There is no fix
            // for that from here -- the alternative, naming them in English,
            // would make the control unreadable for the user it is for.
            accessibilityLabel={option.label}
            style={[
              styles.item,
              {
                paddingVertical: space.sm,
                borderRadius: radius.pill,
                ...(active
                  ? {
                      backgroundColor: t.surface,
                      // Inline because the shadow colour is a palette value and
                      // this sheet is module-level, exactly as `ThemeChoice`
                      // does it.
                      boxShadow: [
                        { offsetX: 0, offsetY: 2, blurRadius: 8, color: t.shadow },
                      ],
                    }
                  : null),
              },
            ]}
          >
            <Ionicons
              name={option.icon as never}
              size={14}
              color={active ? t.brandInk : t.textFaint}
            />
            <Text
              style={[type.label, styles.label, { color: active ? t.text : t.textFaint }]}
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  segment: {
    flexDirection: 'row',
    padding: 4,
    borderWidth: StyleSheet.hairlineWidth,
  },
  item: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  label: {
    // No `fontWeight`: on Android a custom family paired with a weight resolves
    // to a variant that is not bundled and falls back to Roboto.
    // `theme.ui.test.ts` fails the build on that pairing.
  },
});

export default LanguageChoice;
