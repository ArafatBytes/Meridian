/**
 * The General Diary review screen. D08, ADR 0007.
 *
 * Generate, read, edit, approve, print or copy. The order matters and so does
 * what is missing: there is no "submit to police" button, because Bangladesh
 * Police has no API and a cognizable offence cannot be closed online anyway.
 * The user takes it to the thana, or pastes it into the police's own app.
 *
 * **The approve gate is real, not decorative.** The button is disabled until the
 * user has scrolled the draft, and that is the courtesy; the rule is that
 * approving sends back the sha256 of the exact narrative the server issued, and
 * the server rejects anything else. Approving text you were never shown, or text
 * that has since changed, fails server-side with this screen's cooperation or
 * without it.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Dialog from '../../components/Dialog';
import { useDialog } from '../../components/useDialog';
import { useTheme } from '../../theme/ThemeProvider';
import { useStyles } from '../../theme/useStyles';
import type { Palette } from '../../theme/palette';
// The palette is `t` in this file, so the translator is `tr`. See `i18n/useT.ts`.
import { useT, type StringKey } from '../../i18n';
import { glassSurface } from '../../theme/surfaces';
import { Aurora } from '../../components/motion';
import { fontFamily, radius, space, type } from '../../theme/type';
import caseworkService, {
  Channel,
  channelsFor,
  GdDraft,
  GdProfile,
} from '../../services/casework.service';
import { crimeService } from '../../services/crime.service';
import { buildGdHtml, narrativeForOnlineGd } from '../../features/casework/gdDocument';

interface Props {
  navigation: any;
  route: { params: { reportId: string } };
}

/** The form's own words for each field, so the warning names what to go and type. */
/**
 * The identity block, by database column.
 *
 * Catalogue keys, and the catalogue keeps the official form's Bangla field name
 * in both languages with only the gloss after the dash translated -- because
 * নাম is what the duty officer's form says, whichever language the person who
 * filled it in was reading.
 */
const FIELD_LABEL: Record<string, StringKey> = {
  full_name: 'gdField.full_name',
  phone: 'gdField.phone',
  gd_nid: 'gdField.gd_nid',
  gd_father_name: 'gdField.gd_father_name',
  gd_mother_name: 'gdField.gd_mother_name',
  gd_permanent_address: 'gdField.gd_permanent_address',
  gd_present_address: 'gdField.gd_present_address',
};

const GdDraftScreen: React.FC<Props> = ({ navigation, route }) => {
  const { t } = useTheme();
  const tr = useT();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { reportId } = route.params;

  const [draft, setDraft] = useState<GdDraft | null>(null);
  const [profile, setProfile] = useState<GdProfile | null>(null);
  const [report, setReport] = useState<any>(null);
  const [thanas, setThanas] = useState<string[]>([]);

  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [narrative, setNarrative] = useState('');
  const [readToEnd, setReadToEnd] = useState(false);
  const [pickingThana, setPickingThana] = useState(false);
  const [thanaQuery, setThanaQuery] = useState('');
  const [gdNumber, setGdNumber] = useState('');

  const approved = draft?.state === 'ready_to_file';
  // Null means the profile call failed, which for this purpose is the same as
  // empty: we cannot fill the form from it either way.
  const profileIncomplete = !profile || !profile.is_complete;

  const { show: showDialog, props: dialogProps } = useDialog();

  const load = useCallback(async () => {
    // Settled, not all. These three are independent, and the profile in
    // particular is only needed to *print* — a draft can be generated, read,
    // edited and approved without one. An earlier version used Promise.all, so
    // a user with no profile row got "Could not load" instead of the screen.
    const [draftResult, profileResult, reportResult] = await Promise.allSettled([
      caseworkService.getDraft(reportId),
      caseworkService.getProfile(),
      crimeService.getReportById(reportId),
    ]);

    if (draftResult.status === 'fulfilled') {
      setDraft(draftResult.value);
      if (draftResult.value) {
        setNarrative(draftResult.value.narrative_bn);
        setGdNumber(draftResult.value.gd_number ?? '');
      }
    }
    setProfile(profileResult.status === 'fulfilled' ? profileResult.value : null);
    setReport(reportResult.status === 'fulfilled' ? reportResult.value : null);

    // Only the draft failing is worth interrupting for; the rest degrade.
    if (draftResult.status === 'rejected') {
      showDialog({
        title: tr('gd.loadFailed'),
        message: draftResult.reason?.message ?? tr('gd.loadFailedDetail'),
        tone: 'danger',
        icon: 'cloud-offline',
      });
    }
    setLoading(false);
  }, [reportId, showDialog]);

  useEffect(() => {
    load();
  }, [load]);

  // Coming back from the details screen must show the result. `load` runs once
  // on mount, so without this the warning stayed up after the user had just
  // filled everything in.
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        caseworkService
          .getProfile()
          .then(setProfile)
          .catch(() => undefined);
      }),
    [navigation],
  );

  const generate = async () => {
    setWorking(tr('gd.working'));
    try {
      const fresh = await caseworkService.generateDraft(reportId);
      setDraft(fresh);
      setNarrative(fresh.narrative_bn);
      setReadToEnd(false);
    } catch (error: any) {
      showDialog({
        title: tr('gd.writeFailed'),
        message: error.message,
        tone: 'danger',
        icon: 'cloud-offline',
      });
    } finally {
      setWorking(null);
    }
  };

  const saveEdit = async () => {
    if (!draft) return;
    setWorking(tr('gd.saving'));
    try {
      const updated = await caseworkService.editDraft(draft.id, {
        narrative_bn: narrative,
      });
      setDraft(updated);
      setEditing(false);
      // The text changed, so its hash changed. Whatever was read before is not
      // what would be approved now.
      setReadToEnd(false);
    } catch (error: any) {
      showDialog({
        title: tr('gd.saveFailed'),
        message: error.message,
        tone: 'danger',
        icon: 'cloud-offline',
      });
    } finally {
      setWorking(null);
    }
  };

  const chooseThana = async (name: string) => {
    if (!draft) return;
    setPickingThana(false);
    setWorking(tr('gd.saving'));
    try {
      const updated = await caseworkService.editDraft(draft.id, { thana_name: name });
      setDraft(updated);
    } catch (error: any) {
      showDialog({
        title: tr('gd.saveFailed'),
        message: error.message,
        tone: 'danger',
        icon: 'cloud-offline',
      });
    } finally {
      setWorking(null);
    }
  };

  const approve = async () => {
    if (!draft) return;
    setWorking(tr('gd.approving'));
    try {
      const updated = await caseworkService.approve(draft.id, draft.narrative_sha256);
      setDraft(updated);
    } catch (error: any) {
      showDialog({
        title: tr('gd.approveFailed'),
        message: error.message,
        tone: 'danger',
        icon: 'alert-circle-outline',
      });
      await load();
    } finally {
      setWorking(null);
    }
  };

  const print = async () => {
    if (!draft) return;
    if (!profile || !profile.is_complete) {
      showDialog({
        title: tr('gd.printBlocked'),
        message: tr('gd.printBlockedDetail'),
        tone: 'warn',
        icon: 'document-text-outline',
        actions: [
          { label: tr('gd.notNow') },
          {
            label: tr('gd.addThem'),
            primary: true,
            onPress: () => navigation.navigate('GdProfile'),
          },
        ],
      });
      return;
    }
    try {
      await Print.printAsync({ html: buildGdHtml({ draft, profile }) });
    } catch (error: any) {
      showDialog({
        title: tr('gd.printFailed'),
        message: error?.message ?? tr('gd.printFailedDetail'),
        tone: 'danger',
        icon: 'print-outline',
      });
    }
  };

  const copyNarrative = async () => {
    if (!draft) return;
    await Clipboard.setStringAsync(narrativeForOnlineGd(draft));
    showDialog({
      title: tr('gd.copied'),
      message: tr('gd.copiedDetail'),
      icon: 'clipboard-outline',
    });
  };

  const saveGdNumber = async () => {
    if (!draft || !gdNumber.trim()) return;
    setWorking(tr('gd.saving'));
    try {
      const updated = await caseworkService.recordGdNumber(draft.id, gdNumber.trim());
      setDraft(updated);
    } catch (error: any) {
      showDialog({
        title: tr('gd.saveFailed'),
        message: error.message,
        tone: 'danger',
        icon: 'cloud-offline',
      });
    } finally {
      setWorking(null);
    }
  };

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
    if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 48) {
      setReadToEnd(true);
    }
  };

  const channels: Channel[] = useMemo(
    () => channelsFor(report?.category ?? 'other'),
    [report?.category],
  );

  const filteredThanas = useMemo(() => {
    const query = thanaQuery.trim().toLowerCase();
    const list = query
      ? thanas.filter(name => name.toLowerCase().includes(query))
      : thanas;
    return list.slice(0, 40);
  }, [thanas, thanaQuery]);

  const openThanaPicker = async () => {
    if (!thanas.length) setThanas(await caseworkService.listThanas());
    setPickingThana(true);
  };

  if (loading) {
    return (
      <View style={styles.centre}>
        <ActivityIndicator size="large" color={t.brandInk} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* The ambient field, behind everything. `glassSurface` is a
          translucent fill and needs something to be translucent over —
          see the note in theme/surfaces.ts. */}
      <Aurora intensity="ambient" />
      <View style={[styles.header, { paddingTop: insets.top + space.sm }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel={tr('common.back')}
        >
          <Ionicons name="arrow-back" size={24} color={t.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tr('gd.title')}</Text>
        <TouchableOpacity
          onPress={() => navigation.navigate('GdProfile')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel={tr('gd.yourDetailsAria')}
        >
          <Ionicons name="person-circle-outline" size={24} color={t.text} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + space.xxl }]}
        onScroll={onScroll}
        scrollEventThrottle={64}
        keyboardShouldPersistTaps="handled"
      >
        {/* The official form has an identity block above the narrative, and we
            store none of it. Saying so here — before anything is generated —
            rather than at the print button, where it arrives as a refusal. */}
        {profileIncomplete && (
          <View style={[styles.card, styles.cardWarn]}>
            <View style={styles.warnHead}>
              <Ionicons name="alert-circle-outline" size={20} color={t.warnInk} />
              <Text style={styles.warnTitle}>{tr('gd.detailsMissing')}</Text>
            </View>
            <Text style={styles.cardHint}>{tr('gd.detailsMissingHint')}</Text>
            {(profile?.missing_fields ?? Object.keys(FIELD_LABEL)).map(field => (
              <Text key={field} style={styles.missingItem}>
                •  {FIELD_LABEL[field] ? tr(FIELD_LABEL[field]) : field}
              </Text>
            ))}
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => navigation.navigate('GdProfile')}
              accessibilityRole="button"
              accessibilityLabel={tr('gd.addDetails')}
              accessibilityHint={tr('gd.addDetailsHint')}
            >
              <Ionicons name="person-add-outline" size={18} color={t.onBrand} />
              <Text style={styles.primaryButtonText}>{tr('gd.addDetails')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {!draft ? (
          <View style={styles.emptyCard}>
            <MaterialCommunityIcons
              name="file-document-edit-outline"
              size={44}
              color={t.brandInk}
            />
            <Text style={styles.emptyTitle}>{tr('gd.writeTitle')}</Text>
            <Text style={styles.emptyBody}>
              Your report becomes a formal Bangla GD application addressed to the
              right thana. You read it, change anything you want, and approve it.
              {'\n\n'}
              Meridian does not file it. You print it and take it to the thana, or
              paste it into the police’s own Online GD app.
            </Text>
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={generate}
              accessibilityRole="button"
              accessibilityLabel={tr('gd.generateAria')}
              accessibilityHint={tr('gd.generateHint')}
            >
              <Text style={styles.primaryButtonText}>{tr('gd.generate')}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* Thana */}
            <View style={styles.card}>
              <Text style={styles.cardLabel}>{tr('gd.addressedTo')}</Text>
              <View style={styles.thanaRow}>
                <Text style={styles.thanaName}>
                  {draft.thana_name || tr('gd.noStation')}
                </Text>
                {!approved && (
                  <TouchableOpacity
                    onPress={openThanaPicker}
                    accessibilityRole="button"
                    // "Change" alone appears on a screen with several things
                    // that could be changed. The label names the one.
                    accessibilityLabel={tr('gd.changeStationAria')}
                  >
                    <Text style={styles.link}>{tr('gd.change')}</Text>
                  </TouchableOpacity>
                )}
              </View>
              <Text style={styles.cardHint}>
                Nearest station to where it happened. Check it — thana boundaries
                are not circles, and the duty officer will send you away if it is
                the wrong one.
              </Text>
            </View>

            {pickingThana && (
              <View style={styles.card}>
                <TextInput
                  style={styles.input}
                  value={thanaQuery}
                  onChangeText={setThanaQuery}
                  placeholder={tr('gd.searchStations')}
                  placeholderTextColor={t.textFaint}
                  autoFocus
                />
                {filteredThanas.map(name => (
                  <TouchableOpacity
                    key={name}
                    style={styles.thanaOption}
                    onPress={() => chooseThana(name)}
                    accessibilityRole="button"
                    // The station name is a proper noun and is read as it is
                    // written; the label adds what choosing it does.
                    accessibilityLabel={tr('gd.fileAtAria', { name })}
                  >
                    <Text style={styles.thanaOptionText}>{name}</Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity
                  onPress={() => setPickingThana(false)}
                  accessibilityRole="button"
                  accessibilityLabel={tr('gd.cancelStationAria')}
                >
                  <Text style={[styles.link, { marginTop: space.sm }]}>
                    {tr('common.cancel')}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* The narrative */}
            <View style={styles.card}>
              <View style={styles.thanaRow}>
                <Text style={styles.cardLabel}>আপনার বিবরণ</Text>
                {!approved && !editing && (
                  <TouchableOpacity
                    onPress={() => setEditing(true)}
                    accessibilityRole="button"
                    accessibilityLabel={tr('gd.editStatementAria')}
                  >
                    <Text style={styles.link}>{tr('gd.edit')}</Text>
                  </TouchableOpacity>
                )}
              </View>

              {editing ? (
                <>
                  <TextInput
                    style={styles.narrativeInput}
                    value={narrative}
                    onChangeText={setNarrative}
                    multiline
                    textAlignVertical="top"
                  />
                  <View style={styles.editActions}>
                    <TouchableOpacity
                      onPress={() => {
                        setNarrative(draft.narrative_bn);
                        setEditing(false);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={tr('gd.discardAria')}
                    >
                      <Text style={styles.link}>{tr('common.cancel')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={saveEdit}
                      accessibilityRole="button"
                      accessibilityLabel={tr('gd.saveStatementAria')}
                    >
                      <Text style={[styles.link, styles.linkStrong]}>
                        {tr('common.save')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </>
              ) : (
                <Text style={styles.narrative}>{draft.narrative_bn}</Text>
              )}

              <Text style={styles.summary}>{draft.summary_en}</Text>
            </View>

            {/* What the officer will ask for */}
            {draft.missing_details.length > 0 && !approved && (
              <View style={[styles.card, styles.cardWarn]}>
                <Text style={styles.cardLabel}>{tr('gd.officerWillAsk')}</Text>
                {draft.missing_details.map(item => (
                  <Text key={item} style={styles.missingItem}>
                    •  {item}
                  </Text>
                ))}
                <Text style={styles.cardHint}>{tr('gd.officerWillAskHint')}</Text>
              </View>
            )}

            {/* The gate */}
            {!approved ? (
              <View style={styles.card}>
                <Text style={styles.cardLabel}>{tr('gd.beforePrint')}</Text>
                <Text style={styles.cardHint}>{tr('gd.beforePrintHint')}</Text>
                <TouchableOpacity
                  style={[styles.primaryButton, !readToEnd && styles.buttonDisabled]}
                  onPress={approve}
                  disabled={!readToEnd || editing}
                  accessibilityRole="button"
                  // The gate is the point of this control, so the label says
                  // which gate is shut. A screen reader announcing "dimmed" and
                  // nothing else leaves the user with no way to work out that
                  // scrolling is what unlocks it -- and "scroll to the end" is a
                  // visual instruction that a reader satisfies differently.
                  accessibilityLabel={
                    readToEnd
                      ? tr('gd.approveReadAria')
                      : tr('gd.approveScrollAria')
                  }
                  accessibilityState={{ disabled: !readToEnd || editing }}
                >
                  <Text style={styles.primaryButtonText}>
                    {readToEnd ? tr('gd.approveRead') : tr('gd.approveScroll')}
                  </Text>
                </TouchableOpacity>
                {editing && (
                  <Text style={styles.blockedReason}>{tr('gd.saveEditFirst')}</Text>
                )}
              </View>
            ) : (
              <View style={[styles.card, styles.cardOk]}>
                <View style={styles.thanaRow}>
                  <Ionicons name="checkmark-circle" size={20} color={t.okInk} />
                  <Text style={styles.approvedText}>{tr('gd.approved')}</Text>
                </View>

                <TouchableOpacity
                  style={styles.primaryButton}
                  onPress={print}
                  accessibilityRole="button"
                  accessibilityLabel={tr('gd.print')}
                  accessibilityHint={tr('gd.printHint')}
                >
                  <Ionicons name="print-outline" size={18} color={t.onBrand} />
                  <Text style={styles.primaryButtonText}>{tr('gd.print')}</Text>
                </TouchableOpacity>
                <Text style={styles.cardHint}>
                  Print two copies, sign both, and hand them to the duty officer.
                  He keeps one and signs the other back to you with the GD number.
                </Text>

                <TouchableOpacity
                  style={styles.secondaryButton}
                  onPress={copyNarrative}
                  accessibilityRole="button"
                  accessibilityLabel={tr('gd.copyAria')}
                  accessibilityHint={tr('gd.copyHint')}
                >
                  <Ionicons name="copy-outline" size={18} color={t.brandInk} />
                  <Text style={styles.secondaryButtonText}>{tr('gd.copy')}</Text>
                </TouchableOpacity>
                <Text style={styles.cardHint}>
                  অন্যান্য আবেদন → সাধারন ডায়রী করার আবেদন → paste into বিবরণ.
                  You sign in there with your own NID and OTP.
                </Text>
              </View>
            )}

            {/* Closing the loop */}
            {approved && (
              <View style={styles.card}>
                <Text style={styles.cardLabel}>{tr('gd.gotNumber')}</Text>
                <Text style={styles.cardHint}>
                  Whatever the thana wrote on your copy. We did not file it, so
                  this is the only record we have that it happened.
                </Text>
                <View style={styles.gdNumberRow}>
                  <TextInput
                    style={[styles.input, styles.gdNumberInput]}
                    value={gdNumber}
                    onChangeText={setGdNumber}
                    placeholder={tr('gd.numberPlaceholder')}
                    placeholderTextColor={t.textFaint}
                  />
                  <TouchableOpacity
                    style={styles.saveSmall}
                    onPress={saveGdNumber}
                    accessibilityRole="button"
                    accessibilityLabel={tr('gd.saveNumberAria')}
                  >
                    <Text style={styles.saveSmallText}>{tr('common.save')}</Text>
                  </TouchableOpacity>
                </View>
                {draft.gd_number ? (
                  <Text style={styles.recorded}>
                    {tr('gd.recorded', { number: draft.gd_number })}
                  </Text>
                ) : null}
              </View>
            )}

            {/* Where else */}
            <View style={styles.card}>
              <Text style={styles.cardLabel}>{tr('gd.whereElse')}</Text>
              {channels.map(channel => (
                <TouchableOpacity
                  key={channel.number}
                  style={styles.channel}
                  onPress={() => Linking.openURL(`tel:${channel.number.replace(/[^0-9+]/g, '')}`)}
                  accessibilityRole="button"
                  // The number is spelled out digit by digit so a reader does
                  // not say "nine hundred and ninety-nine", and the reason is
                  // included because the three rows differ only by it.
                  accessibilityLabel={tr('gd.callAria', {
                    label: tr(channel.label),
                    digits: channel.number
                      .replace(/[^0-9+]/g, '')
                      .split('')
                      .join(' '),
                    reason: tr(channel.reason),
                  })}
                >
                  <Ionicons name="call-outline" size={18} color={t.brandInk} />
                  <View style={styles.channelText}>
                    <Text style={styles.channelLabel}>
                      {tr(channel.label)} · {channel.number}
                    </Text>
                    <Text style={styles.channelReason}>{tr(channel.reason)}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>

            {!approved && (
              <TouchableOpacity
                style={styles.regenerate}
                onPress={generate}
                accessibilityRole="button"
                accessibilityLabel={tr('gd.regenerateAria')}
                accessibilityHint={tr('gd.regenerateHint')}
              >
                <Text style={styles.link}>{tr('gd.regenerate')}</Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>

      {working && (
        <View style={styles.overlay}>
          <ActivityIndicator size="large" color={t.brandInk} />
          <Text style={styles.overlayText}>{working}</Text>
        </View>
      )}

      <Dialog {...dialogProps} />
    </View>
  );
};

const makeStyles = (t: Palette) =>
StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    centre: {
      flex: 1,
      backgroundColor: t.bg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: space.lg,
      paddingBottom: space.sm,
    },
    iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    headerTitle: {      ...type.bodyStrong, color: t.text,},
    body: { paddingHorizontal: space.lg },

    emptyCard: {
      ...glassSurface(t),
      padding: space.xl,
      alignItems: 'center',
      marginTop: space.xl,
    },
    emptyTitle: {
      ...type.heading,
      color: t.text,
      marginTop: space.lg,
      marginBottom: space.sm,
    },
    emptyBody: {
      ...type.small,
      color: t.textSoft,
      textAlign: 'center',
      marginBottom: space.xl,
    },

    card: {
      ...glassSurface(t),
      padding: space.lg,
      marginBottom: space.lg,
    },
    cardWarn: { borderColor: t.warn },
    warnHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    warnTitle: {      ...type.bodyStrong, color: t.warnInk,},
    cardOk: { borderColor: t.ok },
    cardLabel: {
      ...type.overline,
      color: t.textFaint,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
      marginBottom: space.xs,
    },
    cardHint: {
      ...type.caption,
      color: t.textFaint,
      marginTop: space.sm,
    },

    thanaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    thanaName: {      ...type.bodyStrong, color: t.text,flex: 1 },
    link: {      ...type.label, color: t.brandInk,},
    linkStrong: { fontFamily: fontFamily.bodySemi,},
    thanaOption: {
      paddingVertical: space.sm,
      borderBottomWidth: 1,
      borderBottomColor: t.lineSoft,
    },
    thanaOptionText: { ...type.small, color: t.text },

    narrative: {
      ...type.body,
      color: t.text,
      marginTop: space.sm,
    },
    narrativeInput: {
      ...type.body,
      color: t.text,
      marginTop: space.sm,
      minHeight: 200,
      backgroundColor: t.fillSoft,
      borderRadius: radius.md,
      padding: space.sm,
    },
    editActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: space.xl,
      marginTop: space.sm,
    },
    summary: {
      ...type.caption,
      color: t.textFaint,
      fontStyle: 'italic',
      marginTop: space.lg,
    },
    missingItem: {
      ...type.small,
      color: t.textSoft,
    },

    primaryButton: {
      flexDirection: 'row',
      backgroundColor: t.brand,
      borderRadius: radius.md,
      paddingVertical: space.lg,
      paddingHorizontal: space.xl,
      alignItems: 'center',
      justifyContent: 'center',
      // The empty card centres its children, which makes anything inside it
      // shrink-wrap to its text. Without this the label sits against the button's
      // own edges.
      alignSelf: 'stretch',
      gap: space.sm,
      marginTop: space.lg,
    },
    primaryButtonText: {
      ...type.bodyStrong,
      color: t.onBrand,
      textAlign: 'center',
    },
    buttonDisabled: { backgroundColor: t.surfaceRaised },
    blockedReason: {
      ...type.caption,
      color: t.warnInk,
      marginTop: space.sm,
      textAlign: 'center',
    },
    secondaryButton: {
      flexDirection: 'row',
      borderWidth: 1,
      borderColor: t.brand,
      borderRadius: radius.md,
      paddingVertical: space.lg,
      paddingHorizontal: space.xl,
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'stretch',
      gap: space.sm,
      marginTop: space.lg,
    },
    secondaryButtonText: {      ...type.bodyStrong, color: t.brandInk,},
    approvedText: {
      ...type.bodyStrong,
      color: t.okInk,
      marginLeft: space.sm,
      flex: 1,
    },

    input: {
      ...type.body,
      backgroundColor: t.fillSoft,
      borderWidth: 1,
      borderColor: t.line,
      borderRadius: radius.md,
      paddingHorizontal: space.lg,
      paddingVertical: space.sm + 2,
      color: t.text,
    },
    gdNumberRow: { flexDirection: 'row', gap: space.sm, marginTop: space.lg },
    gdNumberInput: { flex: 1 },
    saveSmall: {
      backgroundColor: t.brand,
      borderRadius: radius.md,
      paddingHorizontal: space.xl,
      justifyContent: 'center',
    },
    saveSmallText: { fontFamily: fontFamily.bodySemi, color: t.onBrand,},
    recorded: {      ...type.small, color: t.okInk, marginTop: space.sm },

    channel: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: space.sm,
      borderBottomWidth: 1,
      borderBottomColor: t.lineSoft,
    },
    channelText: { marginLeft: space.sm, flex: 1 },
    channelLabel: {      ...type.label, color: t.text,},
    channelReason: {      ...type.caption, color: t.textFaint, marginTop: 1 },

    regenerate: { alignItems: 'center', paddingVertical: space.lg },

    overlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(15, 23, 42, 0.78)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    overlayText: { ...type.small, color: t.text, marginTop: space.lg },
  });

export default GdDraftScreen;
