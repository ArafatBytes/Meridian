/**
 * Guardian — the one screen where the automatic protections are armed, tuned
 * and proved. B6a / B8.
 *
 * Three features that share one job: noticing trouble without being asked.
 *
 *   Risk zone alerts   background GPS → a notification as you approach a flagged road
 *   Voice SOS          a shouted hot word → SOS, automatically
 *   Shake SOS          shaking the phone hard → SOS, automatically
 *
 * ## Why they live on one screen
 *
 * Because they are one promise to the user, and because **all three have a
 * threshold that is wrong until it is calibrated on the actual phone**. A shout
 * is a different number on every microphone; a violent shake is a different
 * number on every handset. So each section pairs its switch with a **live meter**
 * and a stepper, and the honest instruction is "watch the number, then set the
 * line just under it".
 *
 * That is also what makes the features demonstrable. Every one of them is
 * invisible by nature — a background geofence, a microphone, an accelerometer —
 * and "I shook it and nothing happened" has several possible causes. The meters
 * turn each of them into something you can point at.
 *
 * ## The limits are on the screen, not in a comment
 *
 * Voice SOS works while the app is open. It cannot run with the app closed:
 * Android has restricted microphone access for background apps since Android 9,
 * and holding the mic needs a foreground service that no Expo module provides.
 * Zone alerts *do* work with the app closed, because the OS does the watching.
 * Shake needs the app open, like voice.
 *
 * A user who believes all three are watching from a pocket is worse off than one
 * who knows which two are, so each section says which it is.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Accelerometer } from 'expo-sensors';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import Dialog from '../../components/Dialog';
import { useDialog } from '../../components/useDialog';
import { useTheme } from '../../theme/ThemeProvider';
import { useStyles } from '../../theme/useStyles';
import type { Palette } from '../../theme/palette';
import { radius as radiusScale, space, type as typeScale } from '../../theme/type';
import { Aurora, Glass, Reveal } from '../../components/motion';
import type { ProfileStackParamList } from '../../types';
import { downloadOfflineModel } from '../voice/recognizer';
import {
  SHAKE_RANGE,
  SHOUT_RANGE,
  useGuardianStore,
} from './guardianStore';
import { useLiveMeters } from './liveMeters';
import {
  refreshZones,
  simulateNearestZoneCrossing,
  stopZones,
  zoneWatchStatus,
  type ZoneWatchStatus,
} from '../geofence/service';
import { clearZoneLog, loadZoneLog, type ZoneEvent } from '../geofence/storage';
// The palette is `t` in this file, so the translator is `tr`. See `i18n/useT.ts`.
import { useT } from '../../i18n';
import { VOICE_BLOCK_KEY } from '../voice/blocks';

type Navigation = NativeStackNavigationProp<ProfileStackParamList, 'Guardian'>;

interface Props {
  navigation: Navigation;
}

/** Live accelerometer reading, for calibrating the shake threshold. */
function useShakeMeter(active: boolean): number {
  const [magnitude, setMagnitude] = useState(1);
  const peak = useRef(1);

  useEffect(() => {
    if (!active) return;
    // Separate from the trigger subscription in `GuardianProvider`, on purpose:
    // this one exists so the number can be *watched*, and it runs while the
    // screen is open whether or not shake-to-SOS is armed — you cannot calibrate
    // a threshold you have to arm first. Two accelerometer listeners is fine;
    // they are independent and the sensor is cheap.
    Accelerometer.setUpdateInterval(120);
    const subscription = Accelerometer.addListener(({ x, y, z }) => {
      const value = Math.sqrt(x * x + y * y + z * z);
      // Decay the peak rather than resetting it: an instantaneous readout of a
      // shake is unreadable, because the number is only high for ~100 ms.
      peak.current = Math.max(value, peak.current * 0.92);
      setMagnitude(peak.current);
    });
    return () => subscription?.remove();
  }, [active]);

  return magnitude;
}

export const GuardianScreen: React.FC<Props> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const tr = useT();
  const styles = useStyles(makeStyles);

  const {
    zoneAlertsEnabled,
    voiceArmed,
    shakeEnabled,
    shoutThreshold,
    shakeThresholdG,
    confirmCountdown,
    setZoneAlertsEnabled,
    setVoiceArmed,
    setShakeEnabled,
    setShoutThreshold,
    setShakeThresholdG,
    setConfirmCountdown,
  } = useGuardianStore();

  const meters = useLiveMeters();
  const shakeMagnitude = useShakeMeter(true);

  const [zoneStatus, setZoneStatus] = useState<ZoneWatchStatus | null>(null);
  const [zoneLog, setZoneLog] = useState<ZoneEvent[]>([]);
  const [zoneBusy, setZoneBusy] = useState(false);

  /**
   * Read the zone state for the status block. Never rejects.
   *
   * This runs on mount, before the user has granted anything, and it is called
   * again by pull-to-refresh. `zoneWatchStatus` is written not to throw, but this
   * is a mount path and the cost of being wrong about that is an unhandled
   * rejection in a red box over the screen — which is how the
   * `hasStartedGeofencingAsync` / "Not authorized to use background location
   * services" rejection first showed up. A status block that renders nothing is
   * recoverable; a screen that throws on open is not.
   */
  const loadZoneState = useCallback(async () => {
    try {
      setZoneStatus(await zoneWatchStatus());
    } catch (problem) {
      console.warn('Could not read zone status:', problem);
    }
    try {
      setZoneLog(await loadZoneLog());
    } catch (problem) {
      console.warn('Could not read the zone log:', problem);
    }
  }, []);

  useEffect(() => {
    void loadZoneState();
  }, [loadZoneState]);

  // -----------------------------------------------------------------------
  // Zone alerts
  // -----------------------------------------------------------------------

  const dialog = useDialog();

  const onToggleZones = async (value: boolean) => {
    setZoneBusy(true);
    try {
      if (!value) {
        await stopZones();
        setZoneAlertsEnabled(false);
        await loadZoneState();
        return;
      }
      const status = await refreshZones();
      setZoneStatus(status);
      if (status.permission !== 'granted') {
        setZoneAlertsEnabled(false);
        dialog.show({
          title: tr('guardian.permNeededTitle'),
          message: tr(
            status.permission === 'no-background'
              ? 'guardian.permNeededBackground'
              : 'guardian.permNeededPlain',
          ),
          tone: 'warn',
          icon: 'location-outline',
          actions: [
            { label: tr('guardian.notNow') },
            {
              label: tr('guardian.openSettings'),
              primary: true,
              onPress: () => Linking.openSettings(),
            },
          ],
        });
        return;
      }
      setZoneAlertsEnabled(true);
      if (status.regionCount === 0) {
        dialog.show({
          title: tr('guardian.nothingToWatchTitle'),
          message: tr('guardian.nothingToWatchMessage'),
          icon: 'shield-checkmark-outline',
        });
      }
      await loadZoneState();
    } catch (problem: any) {
      setZoneAlertsEnabled(false);
      dialog.show({
        title: tr('guardian.zoneStartFailed'),
        message: problem?.message ?? tr('guardian.zoneStartFailedDetail'),
        tone: 'danger',
        icon: 'warning-outline',
      });
    } finally {
      setZoneBusy(false);
    }
  };

  /**
   * Prove the alert path without walking to a flagged road.
   *
   * Runs the same code the background task runs on a real crossing — same zone
   * table, same debounce, same notification. The only thing simulated is Android
   * deciding you moved, which cannot be done in a room.
   */
  const onTestZoneAlert = async () => {
    setZoneBusy(true);
    try {
      const result = await simulateNearestZoneCrossing();
      dialog.show({
        title: tr(result.ok ? 'guardian.testSent' : 'guardian.testNothingSent'),
        message: result.detail,
        tone: result.ok ? 'info' : 'warn',
        icon: result.ok ? 'notifications-outline' : 'notifications-off-outline',
      });
      await loadZoneState();
    } catch (problem: any) {
      dialog.show({
        title: tr('guardian.testFailed'),
        message: problem?.message ?? tr('guardian.testFailedDetail'),
        tone: 'danger',
        icon: 'warning-outline',
      });
    } finally {
      setZoneBusy(false);
    }
  };

  const onRefreshZones = async () => {
    setZoneBusy(true);
    try {
      setZoneStatus(await refreshZones());
      await loadZoneState();
    } catch (problem: any) {
      dialog.show({
        title: tr('guardian.refreshFailed'),
        message: problem?.message ?? tr('guardian.refreshFailedDetail'),
        tone: 'danger',
        icon: 'cloud-offline',
      });
    } finally {
      setZoneBusy(false);
    }
  };

  // -----------------------------------------------------------------------
  // Voice
  // -----------------------------------------------------------------------

  const onToggleVoice = (value: boolean) => {
    // The guard does its own preflight and will switch this back off with a
    // reason if the phone cannot listen privately — so the switch is set
    // optimistically and `meters.unavailable` is what reports the outcome.
    setVoiceArmed(value);
  };

  const onDownloadPack = async () => {
    try {
      const result = await downloadOfflineModel('en-US');
      dialog.show({
        title: tr('guardian.packTitle'),
        message:
          result.status === 'opened_dialog'
            ? tr('guardian.packOpened')
            // Android's own status and message, rendered verbatim. Translating
            // a string the platform produced would mean inventing one.
            : `${result.status.replace('_', ' ')}: ${result.message}`,
        icon: 'download-outline',
      });
    } catch (problem: any) {
      dialog.show({
        title: tr('guardian.packFailed'),
        message: problem?.message ?? tr('guardian.packFailedDetail'),
        tone: 'danger',
        icon: 'warning-outline',
      });
    }
  };

  const shoutReady = meters.peakLoudness >= shoutThreshold;
  const shakeReady = shakeMagnitude >= shakeThresholdG;

  return (
    <Aurora intensity="ambient" style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + space.md }]}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={tr('common.back')}
        >
          <Ionicons name="arrow-back" size={24} color={t.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tr('guardian.title')}</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}
        refreshControl={<RefreshControl refreshing={false} onRefresh={loadZoneState} />}
      >
        <Text style={styles.intro}>{tr('guardian.intro')}</Text>

        {/* ============================= ZONES ============================= */}
        <Text style={styles.sectionTitle}>{tr('guardian.zonesSection')}</Text>
        <Reveal index={0}>
          <Glass style={styles.card} contentStyle={styles.cardBody}>
            <View style={styles.row}>
              <Ionicons name="navigate-circle-outline" size={22} color={t.textSoft} />
              <View style={styles.rowBody}>
                <Text style={styles.rowTitle}>{tr('guardian.zonesRow')}</Text>
                <Text style={styles.rowSubtitle}>{tr('guardian.zonesRowSub')}</Text>
              </View>
              {zoneBusy ? (
                <ActivityIndicator size="small" color={t.brandInk} />
              ) : (
                <Switch
                  value={zoneAlertsEnabled}
                  onValueChange={onToggleZones}
                  trackColor={{ false: t.line, true: t.brandStrong }}
                  thumbColor={zoneAlertsEnabled ? t.brand : t.textFaint}
                  // B19. React Native gives a `Switch` the switch role and its
                  // on/off state for free, and no name at all -- so every one
                  // of these announced as "switch, off", four times down one
                  // screen, with nothing to tell them apart. The heading beside
                  // it is a sibling `Text`, which a screen reader reads
                  // separately and may not reach in the same breath.
                  accessibilityLabel={tr('guardian.zonesSwitch')}
                  accessibilityHint={tr('guardian.zonesSwitchHint')}
                />
              )}
            </View>

            {zoneStatus ? (
              <View style={styles.statusBox}>
                <StatusLine
                  label={tr('guardian.lineMonitoring')}
                  // Three states, not two. "Not running" because nothing qualified
                  // is a correct, healthy outcome — the OS is not asked to watch an
                  // empty region set — and showing it in warning yellow beside
                  // "Zones being watched: 0" made a working app look broken. Which
                  // is exactly what happened on the first run away from Dhaka.
                  value={
                    zoneStatus.monitoring
                      ? tr('guardian.monitoringActive')
                      : zoneStatus.permission === 'granted' && zoneStatus.regionCount === 0
                        ? tr('guardian.monitoringIdle')
                        : tr('guardian.monitoringOff')
                  }
                  good={
                    zoneStatus.monitoring ||
                    (zoneStatus.permission === 'granted' && zoneStatus.regionCount === 0)
                  }
                />
                <StatusLine
                  label={tr('guardian.linePermission')}
                  value={
                    zoneStatus.permission === 'granted'
                      ? tr('guardian.permAlways')
                      : zoneStatus.permission === 'no-background'
                        ? tr('guardian.permForeground')
                        : tr('guardian.permNone')
                  }
                  good={zoneStatus.permission === 'granted'}
                />
                <StatusLine
                  label={tr('guardian.lineWatched')}
                  value={String(zoneStatus.regionCount)}
                  // Zero is only a problem if we were never allowed to look. With
                  // permission granted it means there is no live flag within about
                  // 19 km, which is the honest answer and not a fault.
                  good={zoneStatus.regionCount > 0 || zoneStatus.permission === 'granted'}
                />
                {zoneStatus.dropped > 0 ? (
                  <StatusLine
                    label={tr('guardian.lineDropped')}
                    value={String(zoneStatus.dropped)}
                    good={false}
                  />
                ) : null}
                {/* The "0 zones" case needs its own sentence. Without it the user
                    is left reading "0 skipped for that reason" and concluding the
                    feature is broken, when the truth is that there is no live flag
                    within reach of where they are standing. */}
                {zoneStatus.regionCount === 0 && zoneStatus.permission === 'granted' ? (
                  <Text style={styles.statusNote}>{tr('guardian.noneInRange')}</Text>
                ) : (
                  <Text style={styles.statusNote}>
                    {tr('guardian.chronicNote', {
                      chronic: zoneStatus.skipped.chronic,
                      minor: zoneStatus.skipped.lowSeverity,
                    })}
                  </Text>
                )}
              </View>
            ) : null}

            <View style={styles.buttonRow}>
              <TouchableOpacity
                style={styles.secondaryButton}
                onPress={onRefreshZones}
                disabled={zoneBusy}
                accessibilityRole="button"
                accessibilityLabel={tr('guardian.refreshZones')}
                accessibilityHint={tr('guardian.refreshZonesHint')}
                // `disabled` on the component stops the press; it does not
                // reach the accessibility tree on its own, so a reader would
                // offer this as available while it was busy.
                accessibilityState={{ disabled: zoneBusy, busy: zoneBusy }}
              >
                <Ionicons name="refresh" size={16} color={t.brandInk} />
                <Text style={styles.secondaryButtonText}>{tr('guardian.refreshZones')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.secondaryButton}
                onPress={() => Linking.openSettings()}
                accessibilityRole="button"
                accessibilityLabel={tr('guardian.permissions')}
                // Said out loud, because leaving the app is the kind of thing a
                // screen-reader user should be warned about rather than
                // discover by suddenly being in Settings.
                accessibilityHint={tr('guardian.permissionsHint')}
              >
                <Ionicons name="settings-outline" size={16} color={t.brandInk} />
                <Text style={styles.secondaryButtonText}>{tr('guardian.permissions')}</Text>
              </TouchableOpacity>
            </View>

            {/* The only way to show this feature indoors. A real crossing needs the
                person to physically walk through a boundary hundreds of metres
                wide, which is not a step anybody can run in front of an audience. */}
            <TouchableOpacity
              style={[styles.testButton, zoneBusy && styles.testButtonDisabled]}
              onPress={onTestZoneAlert}
              disabled={zoneBusy}
              accessibilityRole="button"
              accessibilityLabel={tr('guardian.testZone')}
              accessibilityHint={tr('guardian.testZoneHint')}
              accessibilityState={{ disabled: zoneBusy, busy: zoneBusy }}
            >
              <Ionicons name="flash-outline" size={18} color={t.onBrand} />
              <Text style={styles.testButtonText}>{tr('guardian.testZone')}</Text>
            </TouchableOpacity>
            <Text style={styles.statusNote}>{tr('guardian.testZoneNote')}</Text>
          </Glass>
        </Reveal>

        {/* ============================= VOICE ============================= */}
        <Text style={styles.sectionTitle}>{tr('guardian.voiceSection')}</Text>
        <Reveal index={1}>
          <Glass style={styles.card} contentStyle={styles.cardBody}>
            <View style={styles.row}>
              <Ionicons
                name={meters.listening ? 'mic' : 'mic-off-outline'}
                size={22}
                color={meters.listening ? t.dangerInk : t.textSoft}
              />
              <View style={styles.rowBody}>
                <Text style={styles.rowTitle}>
                  {tr(meters.listening ? 'guardian.voiceRowOn' : 'guardian.voiceRowOff')}
                </Text>
                <Text style={styles.rowSubtitle}>{tr('guardian.voiceRowSub')}</Text>
              </View>
              <Switch
                value={voiceArmed}
                onValueChange={onToggleVoice}
                trackColor={{ false: t.line, true: t.brandStrong }}
                thumbColor={voiceArmed ? t.danger : t.textFaint}
                accessibilityLabel={tr('guardian.voiceSwitch')}
                // The hint says what it costs, because this one holds the
                // microphone open and that is not guessable from the label.
                accessibilityHint={tr('guardian.voiceSwitchHint')}
              />
            </View>

            {meters.unavailable ? (
              <View style={styles.problem}>
                <Ionicons name="alert-circle" size={16} color={t.warnInk} />
                <Text style={styles.problemText}>
                  {tr(VOICE_BLOCK_KEY[meters.unavailable])}
                </Text>
              </View>
            ) : null}

            {/* The remedy, for the one refusal that has one.
                This was `meters.unavailable?.includes('language pack')` -- a
                substring test against the sentence itself, which the Bangla
                catalogue would have silently defeated: no English in the
                string, no match, no button, for precisely the users reading
                the Bangla. `blocks.ts` has the long version. */}
            {meters.unavailable === 'noLanguagePack' ? (
              <TouchableOpacity
                style={styles.secondaryButton}
                onPress={onDownloadPack}
                accessibilityRole="button"
                accessibilityLabel={tr('guardian.installPack')}
                accessibilityHint={tr('guardian.installPackHint')}
              >
                <Ionicons name="cloud-download-outline" size={16} color={t.brandInk} />
                <Text style={styles.secondaryButtonText}>{tr('guardian.installPack')}</Text>
              </TouchableOpacity>
            ) : null}

            {/* The meter. Without it the shout threshold is unsettable: the scale is
                Android's RMS value, not decibels, and it means something different
                on every microphone. */}
            <Meter
              label={tr('guardian.loudnessNow')}
              value={meters.loudness}
              peak={meters.peakLoudness}
              min={-2}
              max={10}
              threshold={shoutThreshold}
              ready={shoutReady}
              idle={!meters.listening}
            />
            <Stepper
              label={tr('guardian.shoutThreshold')}
              value={shoutThreshold}
              onChange={setShoutThreshold}
              min={SHOUT_RANGE.min}
              max={SHOUT_RANGE.max}
              step={0.5}
              hint={tr('guardian.shoutThresholdHint')}
            />

            {meters.listening ? (
              <View style={styles.heardBox}>
                <Text style={styles.heardLabel}>{tr('guardian.heardLabel')}</Text>
                <Text style={styles.heardText} numberOfLines={2}>
                  {meters.heard ? `“${meters.heard}”` : tr('guardian.heardNothing')}
                </Text>
              </View>
            ) : null}

            {meters.error ? (
              <View style={styles.problem}>
                <Ionicons name="information-circle-outline" size={16} color={t.infoInk} />
                <Text style={styles.problemText}>{meters.error}</Text>
              </View>
            ) : null}

            <TouchableOpacity
              style={styles.linkRow}
              onPress={() => navigation.navigate('SOSHotWords')}
              accessibilityRole="link"
              accessibilityLabel={tr('guardian.manageHotWords')}
            >
              <Ionicons name="list-outline" size={16} color={t.brandInk} />
              <Text style={styles.linkText}>{tr('guardian.manageHotWords')}</Text>
              <Ionicons name="chevron-forward" size={16} color={t.textFaint} />
            </TouchableOpacity>
          </Glass>
        </Reveal>

        {/* ============================= SHAKE ============================= */}
        <Text style={styles.sectionTitle}>{tr('guardian.shakeSection')}</Text>
        <Reveal index={2}>
          <Glass style={styles.card} contentStyle={styles.cardBody}>
            <View style={styles.row}>
              <Ionicons name="phone-portrait-outline" size={22} color={t.textSoft} />
              <View style={styles.rowBody}>
                <Text style={styles.rowTitle}>{tr('guardian.shakeRow')}</Text>
                <Text style={styles.rowSubtitle}>{tr('guardian.shakeRowSub')}</Text>
              </View>
              <Switch
                value={shakeEnabled}
                onValueChange={setShakeEnabled}
                trackColor={{ false: t.line, true: t.brandStrong }}
                thumbColor={shakeEnabled ? t.danger : t.textFaint}
                accessibilityLabel={tr('guardian.shakeSwitch')}
                accessibilityHint={tr('guardian.shakeSwitchHint')}
              />
            </View>

            <Meter
              label={tr('guardian.shakeForceNow')}
              value={shakeMagnitude}
              peak={shakeMagnitude}
              min={0}
              max={SHAKE_RANGE.max + 2}
              threshold={shakeThresholdG}
              ready={shakeReady}
              unit="g"
            />
            <Stepper
              label={tr('guardian.shakeThreshold')}
              value={shakeThresholdG}
              onChange={setShakeThresholdG}
              min={SHAKE_RANGE.min}
              max={SHAKE_RANGE.max}
              step={0.5}
              unit="g"
              hint={tr('guardian.shakeThresholdHint')}
            />
          </Glass>
        </Reveal>

        {/* ========================== THE SAFETY NET ======================= */}
        <Text style={styles.sectionTitle}>{tr('guardian.netSection')}</Text>
        <Reveal index={3}>
          <Glass style={styles.card} contentStyle={styles.cardBody}>
            <View style={styles.row}>
              <Ionicons name="timer-outline" size={22} color={t.textSoft} />
              <View style={styles.rowBody}>
                <Text style={styles.rowTitle}>{tr('guardian.countdownRow')}</Text>
                <Text style={styles.rowSubtitle}>{tr('guardian.countdownRowSub')}</Text>
              </View>
              <Switch
                value={confirmCountdown}
                onValueChange={setConfirmCountdown}
                trackColor={{ false: t.line, true: t.brandStrong }}
                thumbColor={confirmCountdown ? t.brand : t.textFaint}
                accessibilityLabel={tr('guardian.countdownSwitch')}
                accessibilityHint={tr('guardian.countdownSwitchHint')}
              />
            </View>
            <Text style={styles.statusNote}>{tr('guardian.netNote')}</Text>
          </Glass>
        </Reveal>

        {/* ============================ ZONE LOG =========================== */}
        <Text style={styles.sectionTitle}>{tr('guardian.logSection')}</Text>
        {zoneLog.length === 0 ? (
          <Text style={styles.empty}>{tr('guardian.logEmpty')}</Text>
        ) : (
          <>
            {zoneLog.map((event, index) => (
              <View key={`${event.flagId}-${event.at}-${index}`} style={styles.logRow}>
                <View
                  style={[
                    styles.logDot,
                    { backgroundColor: event.notified ? t.ok : t.textFaint },
                  ]}
                />
                <View style={styles.rowBody}>
                  {/* Server-framed text, rendered verbatim. */}
                  <Text style={styles.logText}>{event.body}</Text>
                  <Text style={styles.logMeta}>
                    {new Date(event.at).toLocaleString()}
                    {' · '}
                    {event.notified
                      ? tr('guardian.logNotified')
                      : tr('guardian.logSuppressed', { reason: event.reason ?? '—' })}
                  </Text>
                </View>
              </View>
            ))}
            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={async () => {
                await clearZoneLog();
                setZoneLog([]);
              }}
              accessibilityRole="button"
              accessibilityLabel={tr('guardian.clearLogAria')}
              accessibilityHint={tr('guardian.clearLogHint')}
            >
              <Ionicons name="trash-outline" size={16} color={t.brandInk} />
              <Text style={styles.secondaryButtonText}>{tr('guardian.clearLog')}</Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>

      <Dialog {...dialog.props} />
    </Aurora>
  );
};

// ---------------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------------

const StatusLine: React.FC<{ label: string; value: string; good: boolean }> = ({
  label,
  value,
  good,
}) => {
  const { t } = useTheme();
  const styles = useStyles(makeStyles);
  return (
  <View style={styles.statusLine}>
    <Ionicons
      name={good ? 'checkmark-circle' : 'close-circle'}
      size={14}
      color={good ? t.okInk : t.warnInk}
    />
    <Text style={styles.statusLabel}>{label}</Text>
    <Text style={[styles.statusValue, { color: good ? t.okInk : t.warnInk }]}>
      {value}
    </Text>
  </View>
  );
};

/**
 * A live bar with the threshold drawn on it.
 *
 * The threshold marker is the whole point: a number on its own tells you nothing
 * about whether you can reach it, and "shout and see if the bar passes the line"
 * is a calibration anybody can do in five seconds.
 */
const Meter: React.FC<{
  label: string;
  value: number;
  peak: number;
  min: number;
  max: number;
  threshold: number;
  ready: boolean;
  unit?: string;
  idle?: boolean;
}> = ({ label, value, peak, min, max, threshold, ready, unit = '', idle = false }) => {
  const { t } = useTheme();
  const tr = useT();
  const styles = useStyles(makeStyles);
  const pct = (input: number) =>
    Math.max(0, Math.min(100, ((input - min) / (max - min)) * 100));
  return (
    <View
      style={styles.meterWrap}
      // B19. A meter is a bar, a peak marker and a threshold line -- three
      // pieces of purely visual information, and the screen's own instructions
      // tell the user to "watch the live reading, then set the line". A
      // screen-reader user cannot watch anything, so the reading, the
      // threshold and whether the threshold is currently being met are stated
      // instead. Without this, the calibration this screen exists for is
      // impossible without sight rather than merely awkward.
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{
        min: Math.round(min),
        max: Math.round(max),
        now: idle ? Math.round(min) : Math.round(value),
        text: idle
          ? tr('guardian.meterIdleAria', {
              label,
              threshold: threshold.toFixed(1),
              unit,
            })
          : tr('guardian.meterLiveAria', {
              value: value.toFixed(1),
              threshold: threshold.toFixed(1),
              unit,
              state: ready
                ? tr('guardian.aboveThreshold')
                : tr('guardian.belowThreshold'),
            }),
      }}
    >
      <View style={styles.meterHead}>
        <Text style={styles.meterLabel}>{label}</Text>
        <Text style={[styles.meterValue, ready && !idle && styles.meterValueHot]}>
          {idle ? '—' : `${value.toFixed(1)}${unit}`}
          {!idle && peak > value
            ? `  ${tr('guardian.meterPeak', { peak: peak.toFixed(1), unit })}`
            : ''}
        </Text>
      </View>
      <View style={styles.meterTrack}>
        <View
          style={[
            styles.meterFill,
            {
              width: `${idle ? 0 : pct(value)}%`,
              backgroundColor: ready && !idle ? t.danger : t.brand,
            },
          ]}
        />
        {!idle && peak > value ? (
          <View style={[styles.meterPeak, { left: `${pct(peak)}%` }]} />
        ) : null}
        <View style={[styles.meterThreshold, { left: `${pct(threshold)}%` }]} />
      </View>
    </View>
  );
};

const Stepper: React.FC<{
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step: number;
  unit?: string;
  hint?: string;
}> = ({ label, value, onChange, min, max, step, unit = '', hint }) => {
  const { t } = useTheme();
  const tr = useT();
  const styles = useStyles(makeStyles);
  return (
  <View style={styles.stepperWrap}>
    <View style={styles.stepperRow}>
      <Text style={styles.stepperLabel}>{label}</Text>
      <View style={styles.stepperControls}>
        {/*
          B19. The labels name the setting, not the glyph. "Decrease" alone,
          repeated on three steppers down this screen, tells a screen-reader
          user which direction they are going and nothing about what they are
          changing -- and what they are changing here is the threshold at which
          the phone raises an alarm by itself.

          The value is announced by `accessibilityValue` on the row rather than
          by both buttons, so moving a threshold does not read the number twice.
        */}
        <TouchableOpacity
          style={styles.stepperButton}
          onPress={() => onChange(Math.max(min, Number((value - step).toFixed(1))))}
          disabled={value <= min}
          accessibilityRole="button"
          accessibilityLabel={tr('guardian.decrease', { label })}
          accessibilityState={{ disabled: value <= min }}
        >
          <Ionicons name="remove" size={18} color={t.brandInk} />
        </TouchableOpacity>
        <Text
          style={styles.stepperValue}
          // The number is the state of the pair of buttons either side of it,
          // so it is announced as a value with its unit spelled out rather than
          // as a bare numeral followed by "g".
          accessibilityLabel={`${label}: ${value.toFixed(1)}${unit}`}
        >
          {value.toFixed(1)}
          {unit}
        </Text>
        <TouchableOpacity
          style={styles.stepperButton}
          onPress={() => onChange(Math.min(max, Number((value + step).toFixed(1))))}
          disabled={value >= max}
          accessibilityRole="button"
          accessibilityLabel={tr('guardian.increase', { label })}
          accessibilityState={{ disabled: value >= max }}
        >
          <Ionicons name="add" size={18} color={t.brandInk} />
        </TouchableOpacity>
      </View>
    </View>
    {hint ? <Text style={styles.stepperHint}>{hint}</Text> : null}
  </View>
  );
};

export default GuardianScreen;

/**
 * Styles, as a factory rather than a module constant.
 *
 * `StyleSheet.create` at module scope cannot see the theme, which is why every
 * un-migrated screen in this app is light-only. This one takes the palette and
 * is memoised per mode inside the component, so Guardian follows the dark/light
 * toggle — and it is the screen that most needs to, because it is the one a user
 * opens at night.
 *
 * Type comes from `typeScale`, so the Sora/Inter pairing and the tabular figures
 * on the meters arrive with it. The meter readouts in particular have to be
 * tabular: they update several times a second, and a proportional digit set
 * makes the number jitter sideways while you are trying to read a threshold off
 * it.
 */
const makeStyles = (t: Palette) =>
StyleSheet.create({
    container: { flex: 1 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: space.lg,
      paddingBottom: space.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.line,
    },
    backButton: { padding: space.sm },
    headerTitle: { ...typeScale.heading, color: t.text },
    headerSpacer: { width: 40 },
    intro: {
      ...typeScale.small,
      color: t.textSoft,
      marginHorizontal: space.lg,
      marginTop: space.md,
    },
    sectionTitle: {
      ...typeScale.overline,
      color: t.textFaint,
      marginTop: space.xl,
      marginBottom: space.sm,
      marginHorizontal: space.lg,
    },
    // The card is now a `Glass` pane; this carries only its placement. Padding
    // and the inter-row gap moved to `cardBody`, because `style` on `Glass`
    // lands on the shell that holds the blur, not on the content.
    card: { marginHorizontal: space.lg },
    cardBody: { gap: space.sm },
    row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
    rowBody: { flex: 1 },
    rowTitle: { ...typeScale.bodyStrong, color: t.text },
    rowSubtitle: { ...typeScale.caption, color: t.textSoft, marginTop: 2, lineHeight: 16 },
    statusBox: {
      backgroundColor: t.fillSoft,
      borderRadius: radiusScale.sm,
      padding: space.md,
      gap: 4,
    },
    statusLine: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
    statusLabel: { flex: 1, ...typeScale.caption, color: t.textSoft },
    statusValue: { ...typeScale.caption, fontFamily: typeScale.label.fontFamily },
    statusNote: {
      ...typeScale.caption,
      color: t.textFaint,
      marginTop: space.xs,
    },
    buttonRow: { flexDirection: 'row', gap: space.sm },
    secondaryButton: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.xs,
      paddingVertical: space.sm,
      borderRadius: radiusScale.pill,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: t.brand,
    },
    secondaryButtonText: { ...typeScale.label, color: t.brandInk },
    problem: {
      flexDirection: 'row',
      gap: space.sm,
      alignItems: 'flex-start',
      backgroundColor: t.warnSoft,
      padding: space.md,
      borderRadius: radiusScale.sm,
    },
    problemText: { flex: 1, ...typeScale.small, color: t.text },
    meterWrap: { gap: 4, marginTop: space.xs },
    meterHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
    meterLabel: { ...typeScale.caption, color: t.textSoft },
    // Tabular, and it matters here more than anywhere: this number changes ~7
    // times a second while the user watches it to pick a threshold.
    meterValue: { ...typeScale.metricSmall, fontSize: 13, color: t.text },
    meterValueHot: { color: t.dangerInk },
    meterTrack: {
      height: 10,
      borderRadius: 5,
      backgroundColor: t.fillSoft,
      overflow: 'visible',
      justifyContent: 'center',
    },
    meterFill: { height: 10, borderRadius: 5 },
    meterPeak: {
      position: 'absolute',
      width: 2,
      height: 10,
      backgroundColor: t.textFaint,
    },
    meterThreshold: {
      position: 'absolute',
      width: 3,
      height: 18,
      borderRadius: 2,
      backgroundColor: t.text,
    },
    stepperWrap: { marginTop: space.sm },
    stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    stepperLabel: { ...typeScale.bodyStrong, color: t.text },
    stepperControls: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    stepperButton: {
      width: 34,
      height: 34,
      borderRadius: radiusScale.pill,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: t.brand,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepperValue: {
      minWidth: 52,
      textAlign: 'center',
      ...typeScale.metricSmall,
      color: t.text,
    },
    stepperHint: { ...typeScale.caption, color: t.textFaint, marginTop: 4 },
    heardBox: {
      backgroundColor: t.fillSoft,
      borderRadius: radiusScale.sm,
      padding: space.md,
    },
    heardLabel: { ...typeScale.overline, color: t.textFaint },
    heardText: { ...typeScale.small, color: t.text, marginTop: 2, fontStyle: 'italic' },
    testButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.sm,
      backgroundColor: t.brand,
      paddingVertical: space.md,
      borderRadius: radiusScale.md,
      marginTop: space.xs,
    },
    testButtonDisabled: { opacity: 0.6 },
    testButtonText: { ...typeScale.label, color: t.onBrand },
    linkRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      paddingTop: space.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.lineSoft,
    },
    linkText: { flex: 1, ...typeScale.bodyStrong, color: t.brandInk },
    empty: {
      ...typeScale.small,
      color: t.textFaint,
      marginHorizontal: space.lg,
    },
    logRow: {
      flexDirection: 'row',
      gap: space.sm,
      alignItems: 'flex-start',
      backgroundColor: t.glassFill,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.glassBorder,
      padding: space.md,
      marginHorizontal: space.lg,
      marginBottom: space.sm,
      borderRadius: radiusScale.md,
    },
    logDot: { width: 8, height: 8, borderRadius: 4, marginTop: 5 },
    logText: { ...typeScale.small, color: t.text },
    logMeta: { ...typeScale.caption, color: t.textFaint, marginTop: 3 },
  });
