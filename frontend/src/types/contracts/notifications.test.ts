/**
 * `blockingPushProblem` — the one sentence to show when push is not working.
 *
 * B6a / S16. This is the only logic in the notification feature that is pure
 * enough to test on the client, and it is worth testing because of what it is
 * for: four prerequisites must hold before a notification arrives and **three of
 * them fail silently**. Get the ordering wrong and the screen tells somebody to
 * allow notifications when the real problem is that they are running Expo Go,
 * which cannot deliver them however many times permission is granted.
 *
 * The ordering is therefore the test: most fundamental cause first, so the advice
 * is always actionable.
 */

import { blockingPushProblem, type PushDiagnosis } from './notifications';
import { bn, en, translate } from '../../i18n';

/** Everything satisfied. Each test breaks exactly one thing. */
const healthy: PushDiagnosis = {
  isPhysicalDevice: true,
  isExpoGo: false,
  permissionGranted: true,
  canAskAgain: true,
  hasProjectId: true,
  projectId: 'abc-123',
  tokenObtained: true,
  serverPushEnabled: true,
  serverProjectId: 'abc-123',
  registeredDevices: 1,
  locatedDevices: 1,
  lastRejection: null,
  maxAlertsPerHour: 3,
  alertRadiusM: 500,
  batteryOptimized: false,
};

/**
 * The sentence a diagnosis produces, in English.
 *
 * `blockingPushProblem` returns a catalogue key since B20, and every
 * expectation below is unchanged from before that -- which is the point. The
 * helper resolves the key through the real catalogue rather than a stub,
 * because the words are what these tests are about: the ordering of the
 * prerequisites is checked by which key comes back, and the wording of each
 * one by what the catalogue says it is.
 */
const say = (diagnosis: PushDiagnosis): string | null => {
  const problem = blockingPushProblem(diagnosis);
  return problem ? translate('en', problem.key, problem.values) : null;
};

describe('blockingPushProblem', () => {
  it('has a sentence in both languages for every prerequisite it can name', () => {
    // Worth its own test now that the diagnosis is a key: a prerequisite added
    // later gets a key with no Bangla, the compiler is satisfied because the
    // key exists in `en`, and the one screen that explains why alerts are not
    // arriving falls back to English for the reader who needs it most.
    const everyBlocker: PushDiagnosis[] = [
      { ...healthy, isPhysicalDevice: false },
      { ...healthy, isExpoGo: true },
      { ...healthy, hasProjectId: false, projectId: null },
      { ...healthy, permissionGranted: false, canAskAgain: true },
      { ...healthy, permissionGranted: false, canAskAgain: false },
      { ...healthy, tokenObtained: false },
      { ...healthy, serverPushEnabled: false },
      { ...healthy, serverPushEnabled: null },
      { ...healthy, registeredDevices: 0 },
      { ...healthy, lastRejection: 'InvalidCredentials: no FCM key' },
      { ...healthy, batteryOptimized: true },
    ];
    for (const diagnosis of everyBlocker) {
      const problem = blockingPushProblem(diagnosis);
      expect(problem).not.toBeNull();
      const key = problem!.key;
      expect(en[key]).toBeTruthy();
      expect(bn[key].trim()).not.toBe('');
      // And the Bangla is Bangla, not the English left in place. `PUSH_ENABLED`
      // and `EAS` stay Latin inside it, so the test looks for Bengali script
      // rather than for inequality with the English.
      expect(bn[key]).toMatch(/[ঀ-৿]/);
    }
  });

  it('reports nothing when every prerequisite is satisfied', () => {
    expect(blockingPushProblem(healthy)).toBeNull();
    expect(say(healthy)).toBeNull();
  });

  it('names the simulator before anything else', () => {
    const problem = say({ ...healthy, isPhysicalDevice: false });
    expect(problem).toMatch(/real phone/i);
  });

  /**
   * Expo Go outranks permission, and that ordering is the point.
   *
   * Android remote push was removed from Expo Go in SDK 53. Someone testing in
   * Expo Go with notifications allowed would otherwise be told everything is
   * fine while nothing ever arrives — or, worse, be sent round the permission
   * loop repeatedly. The fix is a development build and the message says so.
   */
  it('names Expo Go even when permission is granted', () => {
    const problem = say({ ...healthy, isExpoGo: true });
    expect(problem).toMatch(/Expo Go/);
    expect(problem).toMatch(/development build/i);
  });

  it('names a missing EAS project id before permission', () => {
    const problem = say({
      ...healthy,
      hasProjectId: false,
      projectId: null,
      permissionGranted: false,
    });
    expect(problem).toMatch(/EAS project id/i);
  });

  /**
   * A soft denial and a hard one need different advice.
   *
   * After a hard denial `canAskAgain` is false and `requestPermissionsAsync`
   * resolves immediately with the same denial — so "Allow notifications" would be
   * a button that visibly does nothing. The only route back is the OS settings
   * app, and the message has to say that.
   */
  it('distinguishes a refusable prompt from a blocked one', () => {
    expect(
      say({ ...healthy, permissionGranted: false, canAskAgain: true }),
    ).toMatch(/^Allow notifications/);

    const blocked = say({
      ...healthy,
      permissionGranted: false,
      canAskAgain: false,
    });
    expect(blocked).toMatch(/blocked/i);
    expect(blocked).toMatch(/settings/i);
  });

  it('reports a missing token', () => {
    expect(say({ ...healthy, tokenObtained: false })).toMatch(/push token/i);
  });

  it('reports delivery being switched off server-side', () => {
    expect(say({ ...healthy, serverPushEnabled: false })).toMatch(
      /PUSH_ENABLED/,
    );
  });

  /**
   * `null` is not `false`.
   *
   * `serverPushEnabled: null` means the config request failed, which is a
   * different problem from delivery being deliberately off — and reporting it as
   * "switched off on the server" would send somebody to edit a setting that is
   * already correct.
   */
  it('separates an unreachable server from a disabled one', () => {
    expect(say({ ...healthy, serverPushEnabled: null })).toMatch(
      /reach the server/i,
    );
  });

  it('reports a device that never registered', () => {
    expect(say({ ...healthy, registeredDevices: 0 })).toMatch(
      /not registered/i,
    );
  });

  /**
   * A rejection is reported last, and it is the only signal for the one
   * prerequisite nothing can check directly.
   *
   * Missing FCM credentials on the EAS project are invisible to both the app and
   * the backend — Expo reports it per message. So once everything else is
   * satisfied, the error from the most recent rejected send is the diagnosis, and
   * it is surfaced verbatim rather than paraphrased.
   */
  it('surfaces the last rejection once everything else is satisfied', () => {
    const problem = say({
      ...healthy,
      lastRejection: 'InvalidCredentials: no FCM key',
    });
    expect(problem).toContain('InvalidCredentials: no FCM key');
  });

  it('does not let a stale rejection mask a current blocker', () => {
    const problem = say({
      ...healthy,
      permissionGranted: false,
      lastRejection: 'InvalidCredentials: no FCM key',
    });
    expect(problem).toMatch(/notifications/i);
    expect(problem).not.toContain('InvalidCredentials');
  });

  /**
   * Battery optimisation. The ninth prerequisite, added after a device run
   * where every other one was green: Expo said `ok`, the FCM receipt said `ok`,
   * and the notification still did not arrive until the screen was woken --
   * because Android had frozen the app process, and `expo-notifications` builds
   * the notification inside it. See `features/alerts/background.ts`.
   */
  describe('battery optimisation', () => {
    it('is reported when nothing else is wrong', () => {
      const problem = say({ ...healthy, batteryOptimized: true });
      expect(problem).toMatch(/wake the phone/i);
    });

    it('names the symptom the person noticed, not the Android setting', () => {
      // Somebody reading this has observed notifications arriving when they
      // pick the phone up. A sentence opening with "battery optimisation" is
      // about Android; one opening with what they saw is about them.
      const problem = say({ ...healthy, batteryOptimized: true }) ?? '';
      expect(problem.toLowerCase().indexOf('wake the phone')).toBeLessThan(
        problem.toLowerCase().indexOf('android'),
      );
    });

    it('comes last, because every other blocker means nothing arrives at all', () => {
      // This one means the notification arrives and waits. Anything above it
      // means there is no notification, which is the worse problem and the one
      // to name first.
      const problem = say({
        ...healthy,
        batteryOptimized: true,
        lastRejection: 'InvalidCredentials: no FCM key',
      });
      expect(problem).toContain('InvalidCredentials');
    });

    it('says nothing on a phone that is already exempt, or where it cannot be asked', () => {
      // `null` is iOS, or a query that threw. Telling an iPhone user to find an
      // Android battery setting is worse than saying nothing, and so is nagging
      // somebody who has already granted it.
      expect(say({ ...healthy, batteryOptimized: false })).toBeNull();
      expect(say({ ...healthy, batteryOptimized: null })).toBeNull();
    });
  });
});
