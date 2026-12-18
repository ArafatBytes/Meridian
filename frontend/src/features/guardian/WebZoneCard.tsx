/**
 * The web stand-in for the phone's background zone alerts: zones checked while
 * this page is open. Honest about the limit: close the tab and it stops.
 */
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Glass } from '../../components/motion';
import { useTheme } from '../../theme/ThemeProvider';
import { useStyles } from '../../theme/useStyles';
import type { Palette } from '../../theme/palette';
import { fontFamily, radius, space, type } from '../../theme/type';
import { useWebZoneCheck } from './webZones';

const km = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);

export const WebZoneCard: React.FC<{ cardStyle?: any }> = ({ cardStyle }) => {
  const { t } = useTheme();
  const styles = useStyles(makeStyles);
  const { state, watching, setWatching, checkNow } = useWebZoneCheck();
  const busy = state.phase === 'locating';
  const inside = state.zones.filter(z => z.inside);

  return (
    <Glass style={cardStyle} contentStyle={styles.body}>
      <View style={styles.row}>
        <Ionicons name="navigate-circle-outline" size={22} color={t.textSoft} />
        <View style={styles.rowBody}>
          <Text style={styles.title}>Warn me while this page is open</Text>
          <Text style={styles.sub}>
            Checks your position against live risk zones. It stops when you close or leave this tab.
          </Text>
        </View>
        <Switch
          accessibilityLabel="Keep checking risk zones while this page is open"
          value={watching}
          onValueChange={setWatching}
          trackColor={{ false: t.line, true: t.brandStrong }}
          thumbColor={watching ? t.brand : t.textFaint}
        />
      </View>

      {state.error ? (
        <View style={styles.problem}>
          <Ionicons name="alert-circle" size={16} color={t.warn} />
          <Text style={styles.problemText}>{state.error} Allow location for this site in your browser to use zone checks.</Text>
        </View>
      ) : null}

      {state.phase === 'ready' ? (
        <View style={styles.status}>
          {inside.length > 0 ? (
            <View style={[styles.banner, { backgroundColor: t.dangerSoft }]}>
              <Ionicons name="warning" size={18} color={t.danger} />
              <Text style={[styles.bannerText, { color: t.danger }]}>
                You are inside {inside.length === 1 ? 'a risk zone' : `${inside.length} risk zones`}.
              </Text>
            </View>
          ) : (
            <Text style={styles.sub}>
              {state.watchedCount === 0
                ? 'No live risk flag within about 19 km of you, so there is nothing to watch. That is a good sign.'
                : `Watching ${state.watchedCount} zone${state.watchedCount === 1 ? '' : 's'}. You are not inside any of them.`}
            </Text>
          )}
          {state.zones.slice(0, 4).map(zone => (
            <View key={zone.id} style={styles.zone}>
              <View style={[styles.dot, { backgroundColor: zone.inside ? t.danger : t.textFaint }]} />
              <Text style={styles.zoneText} numberOfLines={2}>{zone.statement}</Text>
              <Text style={styles.zoneDist}>{zone.inside ? 'inside' : km(zone.distanceM)}</Text>
            </View>
          ))}
          {state.checkedAt ? (
            <Text style={styles.note}>Checked at {new Date(state.checkedAt).toLocaleTimeString()}</Text>
          ) : null}
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        onPress={checkNow}
        disabled={busy}
        style={({ hovered }: any) => [styles.button, hovered && { backgroundColor: t.fillStrong }]}
      >
        {busy ? <ActivityIndicator size="small" color={t.brand} /> : <Ionicons name="refresh" size={16} color={t.brand} />}
        <Text style={styles.buttonText}>Check zones near me now</Text>
      </Pressable>
    </Glass>
  );
};

const makeStyles = (t: Palette) =>
  StyleSheet.create({
    body: { gap: space.sm },
    row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
    rowBody: { flex: 1 },
    title: { ...type.bodyStrong, color: t.text },
    sub: { ...type.caption, color: t.textSoft, marginTop: 2, lineHeight: 16 },
    problem: { flexDirection: 'row', gap: space.xs, alignItems: 'flex-start' },
    problemText: { ...type.caption, color: t.textSoft, flex: 1 },
    status: { backgroundColor: t.fillSoft, borderRadius: radius.sm, padding: space.md, gap: space.xs },
    banner: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.sm, borderRadius: radius.sm },
    bannerText: { ...type.small, fontFamily: fontFamily.bodySemi },
    zone: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    dot: { width: 8, height: 8, borderRadius: 4 },
    zoneText: { ...type.caption, color: t.text, flex: 1 },
    zoneDist: { ...type.caption, color: t.textSoft, fontFamily: fontFamily.bodySemi },
    note: { ...type.caption, color: t.textFaint, marginTop: space.xs },
    button: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs,
      paddingVertical: space.md, borderRadius: radius.md, backgroundColor: t.fillSoft,
    },
    buttonText: { ...type.label, color: t.brand },
  });
