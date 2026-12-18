/**
 * The two location questions an SOS can ask on the web. Never rendered on native
 * (the controller's `locationPrompt` is always null there).
 *
 * `explain` comes before the browser's own prompt so that prompt is not a
 * surprise. `manual` is the fallback when there is no fix and no remembered
 * position: type where you are, pick a match, and the alert goes from there.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Sheet } from '../../components/motion';
import { geoService, type NominatimPlace } from '../../services/geo.service';
import { useTheme } from '../../theme/ThemeProvider';
import { useStyles } from '../../theme/useStyles';
import type { Palette } from '../../theme/palette';
import { fontFamily, radius, space, type } from '../../theme/type';
import type { SosController } from './useSOS';

export const SOSLocationSheet: React.FC<{ sos: SosController }> = ({ sos }) => {
  const { t } = useTheme();
  const styles = useStyles(makeStyles);
  const prompt = sos.locationPrompt;
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<NominatimPlace[] | null>(null);

  const search = async () => {
    if (!query.trim()) return;
    setBusy(true);
    const found = await geoService.search(query);
    setResults(found.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon)).slice(0, 5));
    setBusy(false);
  };

  const reset = () => { setQuery(''); setResults(null); };

  return (
    <Sheet visible={prompt !== null} onClose={sos.cancel} contentStyle={styles.body}>
      {prompt?.kind === 'explain' ? (
        <>
          <View style={[styles.badge, { backgroundColor: t.dangerSoft }]}>
            <Ionicons name="location" size={32} color={t.danger} />
          </View>
          <Text style={styles.title}>Share your location</Text>
          <Text style={styles.text}>
            Meridian sends your position to your emergency contacts so they can find you.
            Your browser will ask for permission next. Choose Allow.
          </Text>
          <Text style={styles.small}>
            Only used for this alert. If you would rather not allow it, you can type where you are instead.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={sos.continueLocation}
            style={({ hovered }: any) => [styles.primary, { backgroundColor: t.danger }, hovered && styles.hover]}
          >
            <Text style={styles.primaryText}>Continue</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={sos.cancel} style={styles.secondary}>
            <Text style={styles.secondaryText}>Cancel</Text>
          </Pressable>
        </>
      ) : prompt?.kind === 'manual' ? (
        <>
          <View style={[styles.badge, { backgroundColor: t.warnSoft ?? t.fillSoft }]}>
            <Ionicons name="navigate-circle-outline" size={32} color={t.warn} />
          </View>
          <Text style={styles.title}>Where are you?</Text>
          <Text style={styles.text}>{prompt.reason} Type a street, area or landmark, then pick the match. Your alert goes out from there.</Text>

          <View style={styles.row}>
            <TextInput
              value={query}
              onChangeText={text => { setQuery(text); setResults(null); }}
              onSubmitEditing={search}
              placeholder="e.g. Mirpur 10, Dhaka"
              placeholderTextColor={t.textFaint}
              accessibilityLabel="Where are you"
              autoFocus
              returnKeyType="search"
              style={styles.input}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Find this place"
              onPress={search}
              style={({ hovered }: any) => [styles.find, { backgroundColor: t.brand }, hovered && styles.hover]}
            >
              {busy ? <ActivityIndicator size="small" color={t.onBrand} /> : <Ionicons name="search" size={18} color={t.onBrand} />}
            </Pressable>
          </View>

          {results && results.length === 0 ? (
            <Text style={styles.small}>Nothing found for that. Try a nearby road or landmark.</Text>
          ) : null}
          {results?.map((place, index) => (
            <Pressable
              key={`${place.lat},${place.lon},${index}`}
              accessibilityRole="button"
              onPress={() => { reset(); sos.useManualLocation(place.lat, place.lon); }}
              style={({ hovered }: any) => [styles.result, hovered && { backgroundColor: t.fillSoft }]}
            >
              <Ionicons name="location-outline" size={16} color={t.textSoft} />
              <Text style={styles.resultText} numberOfLines={2}>{place.display_name ?? `${place.lat}, ${place.lon}`}</Text>
              <Text style={[styles.use, { color: t.danger }]}>Send from here</Text>
            </Pressable>
          ))}

          <Pressable accessibilityRole="button" onPress={() => { reset(); sos.cancel(); }} style={styles.secondary}>
            <Text style={styles.secondaryText}>Cancel</Text>
          </Pressable>
        </>
      ) : null}
    </Sheet>
  );
};

const makeStyles = (t: Palette) =>
  StyleSheet.create({
    body: { alignItems: 'center' },
    badge: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: space.md },
    title: { ...type.title, color: t.text, textAlign: 'center' },
    text: { ...type.small, color: t.textSoft, textAlign: 'center', marginTop: space.sm },
    small: { ...type.caption, color: t.textFaint, textAlign: 'center', marginTop: space.sm },
    primary: { alignSelf: 'stretch', marginTop: space.lg, paddingVertical: space.md, borderRadius: radius.md, alignItems: 'center' },
    primaryText: { ...type.bodyStrong, color: t.onBrand },
    secondary: { alignSelf: 'stretch', marginTop: space.sm, paddingVertical: space.md, borderRadius: radius.md, alignItems: 'center', borderWidth: StyleSheet.hairlineWidth * 2, borderColor: t.line },
    secondaryText: { ...type.bodyStrong, color: t.textSoft },
    hover: { opacity: 0.85 },
    row: { flexDirection: 'row', alignSelf: 'stretch', gap: space.sm, marginTop: space.lg },
    input: {
      flex: 1, minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth * 2, borderColor: t.line, color: t.text,
      backgroundColor: t.fillSoft, fontFamily: fontFamily.body, fontSize: 15,
    },
    find: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
    result: {
      alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: space.sm,
      paddingVertical: space.sm, paddingHorizontal: space.sm, borderRadius: radius.sm, marginTop: space.xs,
    },
    resultText: { ...type.small, color: t.text, flex: 1 },
    use: { ...type.caption, fontFamily: fontFamily.bodySemi },
  });
