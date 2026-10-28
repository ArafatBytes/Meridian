/**
 * Notification contracts. B6a / S16.
 *
 * Mirrors the shapes in `backend/app/api/v1/endpoints/notifications.py`. Hand-kept,
 * like `contracts/risk.ts` — the contract-drift CI check is B2 and does not exist
 * yet, so the only thing stopping these from diverging is that they are small and
 * sit next to each other in a diff.
 *
 * Fields are **snake_case here on purpose**, unlike `RiskFlag`. The risk endpoint
 * is read on a hot path and `risk.service.ts` maps it to camelCase once; these are
 * read on a settings screen and written straight back by `PUT /preferences`, so a
 * mapping layer would be two translations for no benefit and one more place for a
 * field to be dropped silently.
 */

import type { StringKey } from '../../i18n';

/**
 * What may interrupt this user. Mirrors `AlertPreferences` in
 * `app/alerts/policy.py` and the `notification_preferences` table.
 *
 * The defaults live on the server — in the dataclass and in the column defaults,
 * which a backend test pins to each other — so there are deliberately none here.
 * A client-side default would be a third source of truth and the one most likely
 * to drift.
 */
export interface AlertPreferences {
  /** Something affecting movement now, near where the app last had your location. */
  corridor_alerts: boolean;
  /** D09's forward-dated windows: a road expected to be affected later today. */
  scheduled_alerts: boolean;
  /**
   * Historical patterns. Off by default on the server, and the one switch worth
   * hesitating over — a chronic flag covers ~2 km and never expires, so turning
   * this on means a slow drip of "this area has a history" that shares the same
   * hourly budget as alerts about things actually happening.
   */
  chronic_alerts: boolean;
  /** 0–100, after decay and after confidence damping. Not a percentage. */
  min_severity: number;
  /** Dhaka-local hour, 0–23, inclusive. Null together with `quiet_hours_end`. */
  quiet_hours_start: number | null;
  /** Dhaka-local hour, 0–23, exclusive. May be lower than the start (a night). */
  quiet_hours_end: number | null;
  /** A self-imposed cap. May only be stricter than the server's; null = use theirs. */
  max_per_hour: number | null;
}

/** One row of `sent_alerts`, as `GET /notifications/history` returns it. */
export interface AlertHistoryEntry {
  flag_id: string;
  category: 'corridor' | 'scheduled' | 'chronic' | 'test';
  severity_at_send: number;
  /**
   * What was actually shown, stored at send time rather than re-derived.
   *
   * The flag decays and may later be confirmed, so rendering the history from
   * the live flag would show the alert as it would read *today* instead of as it
   * was sent — which defeats the point of having a record.
   */
  title: string;
  body: string;
  delivery: 'queued' | 'accepted' | 'rejected';
  error: string | null;
  sent_at: string;
}

/** `GET /notifications/config`. Server-side prerequisites, plus the live settings. */
export interface NotificationConfig {
  push_enabled: boolean;
  expo_project_id: string | null;
  max_alerts_per_hour: number;
  alert_radius_m: number;
  location_max_age_hours: number;
  devices: { active: number; disabled: number; located: number };
  /** The error from the most recent rejected send, or null. */
  last_rejection: string | null;
}

/**
 * Every prerequisite for remote push, device-side and server-side, in one object.
 *
 * Not a server shape — `NotificationService.diagnose()` assembles it. It exists
 * because four separate things have to be true before a notification arrives and
 * **three of them fail silently**:
 *
 *   1. a physical device (simulators cannot receive remote push)
 *   2. a development build, not Expo Go — Android push was removed from Expo Go
 *      in SDK 53
 *   3. notification permission granted
 *   4. an EAS `projectId`, a token, `PUSH_ENABLED` on, and FCM credentials
 *      uploaded to the EAS project
 *
 * Only the third produces a visible prompt. The rest just mean nothing arrives,
 * which is indistinguishable from the backend having decided not to send —
 * exactly the ambiguity the alert history and this object exist to remove.
 */
export interface PushDiagnosis {
  isPhysicalDevice: boolean;
  isExpoGo: boolean;
  permissionGranted: boolean;
  canAskAgain: boolean;
  hasProjectId: boolean;
  projectId: string | null;
  tokenObtained: boolean;
  /** Null when the server could not be reached. Distinct from false. */
  serverPushEnabled: boolean | null;
  serverProjectId: string | null;
  registeredDevices: number | null;
  locatedDevices: number | null;
  lastRejection: string | null;
  maxAlertsPerHour: number | null;
  alertRadiusM: number | null;
  /**
   * Whether Android may freeze the app in the background, or null where the
   * question does not apply — off Android, or when the query failed.
   *
   * Unlike every other field here, this one does not stop a notification being
   * *delivered*; it stops it being delivered *on time*, which for a journey
   * check-in is the same thing. See `features/alerts/background.ts`.
   */
  batteryOptimized: boolean | null;
}

/**
 * The one blocking problem to show the user, or null when push should work.
 *
 * Ordered by what to fix first, and it returns a single problem rather than a
 * list because a settings screen showing four simultaneous complaints gets
 * ignored. Each message names the thing to do, not the thing that is wrong.
 *
 * ## Why it returns a key and not a sentence
 *
 * B20. The words live in the catalogue, so the Alerts screen looks them up and
 * the sentence follows a language switch without this contract taking a
 * dependency on the i18n hook -- the same arrangement `types/contracts/crime.ts`
 * asked for in its own header. `lastRejection` is the one case with a value in
 * it, so the return carries optional `values` for the interpolation.
 */
export interface PushProblem {
  key: StringKey;
  values?: Record<string, string | number>;
}

export function blockingPushProblem(diagnosis: PushDiagnosis): PushProblem | null {
  if (!diagnosis.isPhysicalDevice) {
    return { key: 'push.needsRealPhone' };
  }
  if (diagnosis.isExpoGo) {
    return { key: 'push.expoGo' };
  }
  if (!diagnosis.hasProjectId) {
    return { key: 'push.noProjectId' };
  }
  if (!diagnosis.permissionGranted) {
    return diagnosis.canAskAgain ? { key: 'push.allowThem' } : { key: 'push.blocked' };
  }
  if (!diagnosis.tokenObtained) {
    return { key: 'push.noToken' };
  }
  if (diagnosis.serverPushEnabled === false) {
    return { key: 'push.serverOff' };
  }
  if (diagnosis.serverPushEnabled === null) {
    return { key: 'push.serverUnreachable' };
  }
  if (diagnosis.registeredDevices === 0) {
    return { key: 'push.notRegistered' };
  }
  // A rejection is reported last among the hard failures: push is configured,
  // and this is the only signal that FCM credentials are missing on the EAS
  // project — the one prerequisite the server cannot check directly.
  if (diagnosis.lastRejection) {
    // The rejection text is FCM's or Expo's own and arrives in English; the
    // sentence around it does not have to be.
    return { key: 'push.lastRejected', values: { detail: diagnosis.lastRejection } };
  }
  // Last of all, and deliberately after `lastRejection`: everything above this
  // means no notification arrives at all, while this one means it arrives and
  // then waits for the phone to be woken. It is the least wrong state to be in
  // and the only one the user can fix in two taps, so it is the thing to say
  // once nothing else is broken.
  if (diagnosis.batteryOptimized === true) {
    // The string names the symptom before the cause, because the symptom is
    // what the person has noticed: notifications that turn up when they pick
    // the phone up. A sentence opening with "battery optimisation" is about
    // Android rather than about them.
    return { key: 'push.batteryOptimised' };
  }
  return null;
}
