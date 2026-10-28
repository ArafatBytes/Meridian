/**
 * Every SOS this user has sent. D09, the second half of demo beat 9.
 *
 * The beat is "trigger SOS, the email arrives — **and here is the record**". An
 * alert that vanishes after the alert is an alert nobody can check: not the person
 * who sent it, not a contact asking whether it really went out, not us. So each row
 * says when, where, how many people were notified, and whether it was delivered.
 *
 * Two things this screen deliberately does not show.
 *
 * **Who was notified.** The audit row holds contact *ids* and a count, never email
 * addresses — the addresses live in `emergency_contacts` and copying them into a
 * second table with its own lifetime would be duplicating personal data for a line
 * of text. "2 contacts notified" is the whole requirement.
 *
 * **The video.** It is attached to the alert and then deleted; nothing retains
 * footage recorded under duress, because that would need a bucket, a retention
 * window and an access policy that do not exist. The row records that a clip *was*
 * attached, which is the honest amount to claim.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeProvider';
import { useStyles } from '../../theme/useStyles';
import type { Palette } from '../../theme/palette';
// The palette is `t` in this file, so the translator is `tr`. See `i18n/useT.ts`.
import { useT, type Translator } from '../../i18n';
import { glassSurface } from '../../theme/surfaces';
import { Aurora } from '../../components/motion';
import { fontFamily, radius, space, type } from '../../theme/type';
import { sosService, type SosHistoryEntry } from '../../services/sos.service';
import { messageOf } from '../../services/casework.service';

/** "10 Oct 2026, 21:40" — a date, because an SOS from last month is not "3 weeks ago". */
function sentAt(iso: string): string {
  const at = new Date(iso);
  return `${at.toLocaleDateString([], {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })}, ${at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

/**
 * How the delivery state reads. Three states, not two.
 *
 * `null` is a row written before the audit blob existed, and it says so rather than
 * resolving to "failed" — telling someone their emergency alert failed when it did
 * not is the worse of the two errors available here.
 */
function delivery(entry: SosHistoryEntry, t: Palette, tr: Translator): {
  label: string;
  colour: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
} {
  if (entry.delivered === true) {
    return { label: tr('history.delivered'), colour: t.ok, icon: 'checkmark-circle' };
  }
  if (entry.delivered === false) {
    return { label: tr('history.notDelivered'), colour: t.danger, icon: 'close-circle' };
  }
  return { label: tr('history.notRecorded'), colour: t.textSoft, icon: 'help-circle' };
}

const SOSHistoryScreen: React.FC = () => {
  const { t } = useTheme();
  const tr = useT();
  const styles = useStyles(makeStyles);
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();

  const [entries, setEntries] = useState<SosHistoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await sosService.getHistory();
      setEntries(result.incidents);
      setError(null);
    } catch (problem: any) {
      // No 404 special case: the endpoint answers an empty list for someone who
      // has never sent one, because "no alerts" is a fact about them, not a
      // missing resource.
      setError(messageOf(problem, tr('history.loadFailed')));
      setEntries([]);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* The ambient field, behind everything. `glassSurface` is a
          translucent fill and needs something to be translucent over —
          see the note in theme/surfaces.ts. */}
      <Aurora intensity="ambient" />
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={tr('common.back')}
        >
          <Ionicons name="arrow-back" size={24} color={t.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tr('history.title')}</Text>
        <View style={{ width: 24 }} />
      </View>

      {entries === null ? (
        <View style={styles.centre}>
          <ActivityIndicator size="large" color={t.brandInk} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + space.xxl }]}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
        >
          {error && (
            <View style={styles.errorCard}>
              <Ionicons name="warning-outline" size={18} color={t.dangerInk} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {!error && entries.length === 0 && (
            <View style={styles.emptyCard}>
              <Ionicons name="shield-checkmark-outline" size={40} color={t.textSoft} />
              <Text style={styles.emptyTitle}>{tr('history.empty')}</Text>
              <Text style={styles.emptyText}>
                When you trigger an SOS, the record of it appears here — when it was sent,
                where you were, and whether it reached your contacts.
              </Text>
            </View>
          )}

          {entries.map(entry => {
            const state = delivery(entry, t, tr);
            return (
              <View key={entry.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.when}>{sentAt(entry.timestamp)}</Text>
                  <View style={[styles.pill, { backgroundColor: `${state.colour}22` }]}>
                    <Ionicons name={state.icon} size={13} color={state.colour} />
                    <Text style={[styles.pillText, { color: state.colour }]}>{state.label}</Text>
                  </View>
                </View>

                <Text style={styles.detail}>
                  {entry.recipient_count === 0
                    ? tr('history.nobodyNotified')
                    : `${entry.recipient_count} ${
                        entry.recipient_count === 1 ? 'contact' : 'contacts'
                      } notified`}
                </Text>

                <Text style={styles.coords}>
                  {/* Six decimals is about 10 cm, which is more precision than the
                      fix has. Five is the honest width for a phone GPS reading. */}
                  {entry.latitude.toFixed(5)}, {entry.longitude.toFixed(5)}
                </Text>

                <View style={styles.tags}>
                  {entry.video_attached && (
                    <View style={styles.tag}>
                      <Ionicons name="videocam-outline" size={12} color={t.textSoft} />
                      <Text style={styles.tagText}>{tr('history.videoAttached')}</Text>
                    </View>
                  )}
                  {entry.voice_activated && (
                    <View style={styles.tag}>
                      <Ionicons name="mic-outline" size={12} color={t.textSoft} />
                      <Text style={styles.tagText}>{tr('history.voiceActivated')}</Text>
                    </View>
                  )}
                  {entry.police_station_count > 0 && (
                    <View style={styles.tag}>
                      <Ionicons name="business-outline" size={12} color={t.textSoft} />
                      <Text style={styles.tagText}>
                        {entry.police_station_count} station
                        {entry.police_station_count === 1 ? '' : 's'}
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            );
          })}

          {entries.length > 0 && (
            <Text style={styles.footnote}>
              The video recorded with an alert is sent and then deleted — nothing keeps
              footage taken under duress. Contacts are recorded as a count, not as
              addresses.
            </Text>
          )}
        </ScrollView>
      )}
    </View>
  );
};

const makeStyles = (t: Palette) =>
StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: space.xl,
      paddingVertical: space.lg,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.line,
    },
    headerTitle: { ...type.heading, color: t.text },
    centre: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    body: { padding: space.xl, gap: space.lg },

    card: {
      ...glassSurface(t),
      padding: space.lg,
      gap: space.xs,
    },
    cardTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space.sm,
    },
    when: { ...type.body, fontFamily: fontFamily.bodySemi, color: t.text, flexShrink: 1 },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: space.sm,
      paddingVertical: 3,
      borderRadius: radius.sm,
    },
    pillText: { ...type.caption, fontFamily: fontFamily.bodySemi,},
    detail: { ...type.small, color: t.text },
    coords: { ...type.caption, color: t.textSoft },
    tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: 2 },
    tag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: t.fillSoft,
      paddingHorizontal: space.sm,
      paddingVertical: 2,
      borderRadius: radius.sm,
    },
    tagText: { ...type.caption, color: t.textSoft },

    errorCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      backgroundColor: `${t.danger}11`,
      borderRadius: radius.md,
      padding: space.lg,
    },
    errorText: { ...type.small, color: t.dangerInk, flex: 1 },

    emptyCard: {
      alignItems: 'center',
      gap: space.sm,
      paddingVertical: space.huge,
      paddingHorizontal: space.xl,
    },
    emptyTitle: { ...type.heading, color: t.text },
    emptyText: { ...type.small, color: t.textSoft, textAlign: 'center' },

    footnote: {
      ...type.caption,
      color: t.textSoft,
      marginTop: space.sm,
      lineHeight: 16,
    },
  });

export default SOSHistoryScreen;
