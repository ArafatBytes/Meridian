import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  Keyboard,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { useStyles } from '../theme/useStyles';
import type { Palette } from '../theme/palette';
// The palette is `t` in this file, so the translator is `tr`. See `i18n/useT.ts`.
import { useT, type StringKey } from '../i18n';
import { fontFamily, radius, space, type } from '../theme/type';
import { lift } from '../theme/surfaces';
import { geoService } from '../services/geo.service';
import type { GeoResolution, GeoMethod } from '../types/contracts/geo';

/**
 * Bangla place search — demo beat 3.
 *
 * Type "Mirpur 10 golchattar", or মিরপুর ১০ গোলচত্বর, and the map flies there. A
 * chip says how it resolved. Type a place that does not exist and it says so
 * rather than guessing.
 *
 * Two deliberate decisions about what is on screen:
 *
 * **The method chip is a feature, not debug output.** It is the difference
 * between "a map found something" and "our gazetteer knew this, a general map
 * would not". A judge should be able to see which tier answered.
 *
 * **"Could not find that place" is shown proudly.** It is the discard invariant
 * made visible — unresolvable locations are discarded, never guessed — and it is
 * a far better answer to a judge than a pin in a plausible-looking wrong spot.
 * Do not replace it with a silent no-op or a nearest guess.
 *
 * All judgment is server-side. This component renders an answer; it does not
 * second-guess one.
 */

interface PlaceSearchProps {
  /** Called only when a place actually resolved. Never called for `unresolved`. */
  onResolved: (resolution: GeoResolution) => void;
  placeholder?: string;
}

interface ChipStyle {
  label: string;
  colour: string;
  icon: keyof typeof Ionicons.glyphMap;
}

/**
 * How each resolution method is presented.
 *
 * `gazetteer` reads as certain because it is: a hand-reviewed entry with real
 * coordinates. `llm_gazetteer` reads as provisional on purpose — it is a model's
 * answer that passed a bounding-box check, which is weaker, and the interface
 * should not flatten that difference.
 */
const methodChip = (
  t: Palette,
): Record<Exclude<GeoMethod, 'unresolved'>, ChipStyle> => ({
  gazetteer: { label: 'place.gazetteer', colour: t.ok, icon: 'book-outline' },
  llm_gazetteer: { label: 'place.llm', colour: t.info, icon: 'sparkles-outline' },
  nominatim: { label: 'place.nominatim', colour: t.info, icon: 'globe-outline' },
});

export default function PlaceSearch({ onResolved, placeholder }: PlaceSearchProps) {
  const { t } = useTheme();
  const tr = useT();
  const styles = useStyles(makeStyles);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GeoResolution | null>(null);
  const [failedQuery, setFailedQuery] = useState<string | null>(null);

  const submit = async () => {
    const text = query.trim();
    if (!text || busy) {
      return;
    }
    Keyboard.dismiss();
    setBusy(true);
    setResult(null);
    setFailedQuery(null);

    const answer = await geoService.resolve(text);

    // The box may have moved on while the request was in flight. Showing a stale
    // answer against a newer query is worse than showing none.
    if (answer.query.trim() !== text) {
      setBusy(false);
      return;
    }

    if (answer.resolution.method === 'unresolved') {
      setFailedQuery(text);
    } else {
      setResult(answer.resolution);
      onResolved(answer.resolution);
    }
    setBusy(false);
  };

  const clear = () => {
    setQuery('');
    setResult(null);
    setFailedQuery(null);
  };

  const chip = result && result.method !== 'unresolved' ? methodChip(t)[result.method] : null;

  return (
    <View style={styles.container}>
      <View style={styles.inputRow}>
        <Ionicons name="search" size={18} color={t.textFaint} />
        <TextInput
          style={styles.input}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={submit}
          placeholder={placeholder ?? tr('place.placeholder')}
          placeholderTextColor={t.textFaint}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
        />
        {busy ? (
          <ActivityIndicator size="small" color={t.textSoft} />
        ) : query.length > 0 ? (
          <TouchableOpacity
            onPress={clear}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={tr('place.clearAria')}
          >
            <Ionicons name="close-circle" size={18} color={t.textFaint} />
          </TouchableOpacity>
        ) : null}
      </View>

      {chip && result && (
        <View style={styles.resultRow}>
          <Text style={styles.resolvedName} numberOfLines={1}>
            {result.resolvedName}
          </Text>
          <View style={[styles.chip, { borderColor: chip.colour }]}>
            <Ionicons name={chip.icon} size={11} color={chip.colour} />
            <Text style={[styles.chipText, { color: chip.colour }]}>{chip.label}</Text>
          </View>
        </View>
      )}

      {failedQuery && (
        <View style={styles.failRow}>
          <Ionicons name="help-circle-outline" size={15} color={t.textSoft} />
          <Text style={styles.failText}>
            Could not find “{failedQuery}”. We will not guess a location.
          </Text>
        </View>
      )}
    </View>
  );
}

const makeStyles = (t: Palette) =>
StyleSheet.create({
    container: {
      backgroundColor: t.surface,
      borderRadius: radius.card,
      paddingHorizontal: space.lg,
      paddingVertical: space.sm,
      ...lift(t, 3),
    },
    inputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
    },
    input: {
      ...type.small,
      flex: 1,
      paddingVertical: space.xs,
      color: t.text,
    },
    resultRow: {
      marginTop: space.sm,
      paddingTop: space.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.line,
      gap: space.xs,
    },
    resolvedName: {
      ...type.label,
      color: t.text,
    },
    chip: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      borderWidth: 1,
      borderRadius: radius.pill,
      paddingHorizontal: space.sm,
      paddingVertical: 2,
    },
    chipText: {
      ...type.caption,
    },
    failRow: {
      marginTop: space.sm,
      paddingTop: space.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.line,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.xs,
    },
    failText: {
      ...type.caption,
      flex: 1,
      color: t.textSoft,
    },
  });
