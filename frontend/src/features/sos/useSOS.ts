/**
 * The SOS flow, in one place. D09, defect 14.
 *
 * Before this, `HomeScreen` had a working SOS — token refresh, forced location
 * fetch, upload progress, the two-phase "uploading / sending" distinction — and
 * `MapScreen`'s identically-styled red button was a `// TODO` that popped an alert
 * saying SOS was activated. Two buttons, one of them a lie, on the screen a user is
 * most likely to be looking at when something is happening around them.
 *
 * This is a straight extraction of the working one, not a rewrite. Every comment
 * below describing a bug that was fixed on a phone came with the code, and the
 * behaviour is unchanged — which is the point: the fix for defect 14 must not also
 * be the day SOS changed.
 *
 * `useSOS()` owns the state and the network call. `SOSFlow` renders the two modals.
 * A screen wires SOS in three lines:
 *
 *     const sos = useSOS();
 *     <TouchableOpacity onPress={() => sos.start('button')} />
 *     <SOSFlow sos={sos} />
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthStore, useLocationStore } from '../../store';
import AuthService from '../../services/auth.service';
import { API_BASE_URL } from '../../constants/app.constants';
import { currentLanguage, translate } from '../../i18n';
import { cachedContacts } from './emergencyContacts';
import { openSmsComposer, type SmsOutcome } from './smsFallback';

/** Which half of the send we are in. The upload finishes long before the alert does. */
export type SosStage = 'uploading' | 'sending';

/**
 * What set this SOS off.
 *
 * Carried to the server as `voice_activated` and stored on the incident, so the
 * history screen can say which it was. B8 / S18 — `sos_service` had
 * `voice_activated=False  # the voice path sets this once S18 lands` sitting in
 * it, and this is that path.
 */
export type SosTrigger = 'button' | 'shake' | 'hot-word';

/**
 * How the send ended, for the screen to render.
 *
 * State rather than `Alert.alert`, for two reasons beyond appearance. The
 * native dialog cannot say *what was sent* in any structured way — it takes one
 * string, so the counts had to be jammed into a sentence with a `\n` in it —
 * and it cannot be styled, so the most important moment in the product looked
 * like a system error.
 *
 * `videoAttached` is carried because "SOS sent" while the video was silently
 * dropped is the kind of quiet lie this codebase keeps refusing to tell: on a
 * phone whose camera cannot record, the alert still goes out, and the person
 * should be able to see which half arrived.
 */
export interface SosResult {
  ok: boolean;
  contactsNotified: number;
  videoAttached: boolean;
  /**
   * The police station that was emailed, or `null` when none was.
   *
   * A *name*, not the count this used to be. `police_stations_found` read `0`
   * on every SOS ever sent, because police emailing was off — so the screen was
   * telling the user, at the most frightening moment the app has, that it had
   * looked for police near them and found none. It had not looked.
   *
   * It looks now. `POLICE_ROUTING_ENABLED` is on and the server emails the one
   * Dhaka city thana whose jurisdiction the caller's coordinates fall in. Null
   * is still the honest answer outside Dhaka city, and the screen says so
   * rather than showing a zero.
   */
  policeStation: string | null;
  /**
   * How many contacts the **server** texted, and how many it tried.
   *
   * Two numbers rather than one, and never collapsed into a boolean, because
   * the screen has to be able to say three different things:
   *
   * * `attempted > 0, sent > 0` -- "2 of 3 texted". The honest claim is that
   *   the gateway accepted them; delivery to the handset is reported later and
   *   the app does not wait for it, so no string here says "delivered".
   * * `attempted > 0, sent === 0` -- nobody was texted, and there is a reason
   *   in `smsError` worth showing (an empty SMS balance, a gateway outage).
   * * `attempted === 0` -- SMS never ran: no API key on the server, or no
   *   contact has a number that parses. **The tile then says "Not sent"
   *   rather than "0"**, which is B18's rule arriving in a second place: a
   *   count is never printed for a channel that did not run, because `0`
   *   reads as a measurement and this is an absence of one.
   *
   * This is separate from `SmsFallbackState`, which is about the *device*
   * opening a composer. The server texting somebody and this phone offering to
   * is not the same event, and merging them would let one stand in for the
   * other.
   */
  smsSent: number;
  smsAttempted: number;
  /** The server's own words for why no text went out, or undefined. */
  smsError?: string;
  /** Why it failed. Only set when `ok` is false. */
  message?: string;
}

/**
 * What the SMS fallback did, once it has been tried. B20.
 *
 * Separate from `SosResult` rather than folded into it, for the same reason
 * `cameraNotice` is separate: these are two different events with two different
 * truths, and merging them would let "the composer opened" read as "the alert
 * was sent". It was not. The person still has to press send, and no state in
 * this app may imply otherwise.
 */
export type SmsFallbackState =
  | { phase: 'idle' }
  | { phase: 'preparing' }
  | { phase: 'done'; outcome: SmsOutcome };

export interface SosController {
  cameraVisible: boolean;
  sending: boolean;
  progress: number;
  stage: SosStage;
  /**
   * Whether the send has been put in the corner.
   *
   * The upload is unaffected either way: it is an in-flight `XMLHttpRequest`
   * held by this hook, which lives in `GuardianProvider` at the app root, so it
   * neither knows nor cares what is on screen. Minimising hides a modal; it
   * does not pause, cancel or restart anything.
   */
  minimized: boolean;
  /** Put the send in the corner and give the app back. */
  minimize: () => void;
  /** Bring the full progress card back. */
  expand: () => void;
  /** The outcome sheet's contents, or null when there is nothing to show. */
  result: SosResult | null;
  /** Close the outcome sheet. */
  dismissResult: () => void;
  /**
   * What the camera could not do, while the alert goes out anyway — or null.
   *
   * Not an outcome: the SOS may still be in flight when this appears, and
   * folding it into `result` would make a camera failure look like a finished
   * alert at the one moment that distinction matters most.
   */
  cameraNotice: string | null;
  /** Close that notice. */
  dismissCameraNotice: () => void;
  /**
   * The SMS fallback's state. B20.
   *
   * `idle` until the user asks for it. It is never started automatically, and
   * that is a decision rather than an omission -- see `sendBySms`.
   */
  sms: SmsFallbackState;
  /**
   * Open the phone's messaging app with an alarm addressed to the emergency
   * contacts, prefilled.
   *
   * Reads the **cached** contact list, because the case this exists for is the
   * one where the network is gone. See `emergencyContacts.ts`.
   */
  sendBySms: () => Promise<void>;
  /** Put the fallback back to `idle`, after the user has read the outcome. */
  dismissSms: () => void;
  /**
   * Open the camera. Safe to call from a button, the shake listener, or the
   * hot-word listener.
   *
   * The trigger source is remembered until the send completes rather than passed
   * to `onVideoRecorded`, because the camera screen sits between the two and has
   * no business knowing or forwarding it.
   */
  start: (trigger?: SosTrigger) => void;
  cancel: () => void;
  /** `null` sends the SOS with location only — see the implementation. */
  onVideoRecorded: (uri: string | null) => Promise<void>;
  onCameraError: (message: string) => void;
}

// The shake threshold now lives in `features/guardian/guardianStore` as a
// user-calibrated setting. See the note where the listener used to be.

export function useSOS(): SosController {
  const { currentLocation, getCurrentLocation } = useLocationStore();

  const [cameraVisible, setCameraVisible] = useState(false);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<SosStage>('uploading');
  const [result, setResult] = useState<SosResult | null>(null);
  /**
   * What the camera could not do, when the alert went out anyway.
   *
   * Separate from `result` because it is not the outcome of the SOS -- the
   * SOS may still be in flight -- and conflating them would mean a camera
   * failure reading as a finished alert.
   */
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [sms, setSms] = useState<SmsFallbackState>({ phase: 'idle' });

  // A ref, not state: it is read inside `onVideoRecorded`, which was created on
  // an earlier render, and the whole reason this file exists is that reading
  // changing values out of a stale closure is how SOS broke before (defect 14).
  const triggerRef = useRef<SosTrigger>('button');

  const start = useCallback((trigger: SosTrigger = 'button') => {
    triggerRef.current = trigger;
    setCameraVisible(true);
    // Ask for a fix now rather than discovering we have none after the recording.
    if (!currentLocation) {
      getCurrentLocation().catch(err => console.log('Bg location fetch failed:', err));
    }
  }, [currentLocation, getCurrentLocation]);

  /**
   * Send the SOS. `uri` is null when there is no video to send.
   *
   * **A failed recording must not kill the alert.** `/sos/trigger` has always
   * taken the video as optional (`video: Optional[UploadFile] = File(None)`),
   * and the SOS's actual job is to tell somebody where you are. The clip is
   * evidence — valuable, and not a prerequisite.
   *
   * This matters beyond defensiveness: on the Vivo V2344 (Unisoc ums9230) this
   * app was tested on, CameraX never delivers a single video frame to its
   * VideoCapture surface. Measured from logcat: the recording runs its full ten
   * seconds, audio is captured throughout, and `Recorder` logs "waiting for
   * video keyframe" 43 times a second for the entire duration at every quality
   * offered — LOWEST, SD and the 1080p default. Audio works; video never
   * arrives. Before this change, that meant the SOS did nothing at all on that
   * handset.
   */
  const onVideoRecorded = useCallback(async (uri: string | null) => {
    setCameraVisible(false);
    setSending(true);
    // Each send starts in the foreground. Inheriting `minimized` from the
    // last one would mean an SOS that reported itself only in a corner —
    // and the one before it was minimised by somebody who is no longer
    // necessarily holding the phone.
    setMinimized(false);

    try {
      // Fetched at trigger time, not read from the store.
      //
      // `useAuthStore().token` is captured once by `initialize()` and never
      // updated, and a Supabase access token lasts an hour -- so an SOS sent from a
      // session older than that went out with a dead token and the backend answered
      // 401 after the video had already uploaded. `getAuthToken()` asks Supabase,
      // which refreshes if needed. This is the single most important call in the
      // app to get right; it must not depend on how long the app has been open.
      const token = await AuthService.getAuthToken();
      if (!token) {
        throw new Error('You are not logged in. Please Logout and Login again.');
      }

      // Read straight from the store rather than through the closure: this
      // function was created on an earlier render and `currentLocation` captured
      // there can be stale, or null from before the fetch above returned.
      let finalLocation = useLocationStore.getState().currentLocation;
      if (!finalLocation) {
        try {
          await getCurrentLocation();
          finalLocation = useLocationStore.getState().currentLocation;
        } catch (e: any) {
          throw new Error(
            e.message || translate(currentLanguage(), 'sos.noLocation'),
          );
        }
      }
      if (!finalLocation) {
        throw new Error('Location not available. Please enable GPS and try again.');
      }

      const formData = new FormData();
      formData.append('latitude', String(finalLocation.latitude));
      formData.append('longitude', String(finalLocation.longitude));
      // B8 / S18. Provenance, not a credential -- nothing is authorised on it.
      formData.append('voice_activated', String(triggerRef.current === 'hot-word'));

      if (uri) {
        const fileType = uri.split('.').pop() || 'mp4';
        // @ts-ignore - React Native's FormData takes this shape for a file
        formData.append('video', {
          uri,
          name: `sos_video.${fileType}`,
          type: `video/${fileType}`,
        });
      } else {
        console.warn('SOS: sending location only — no video was captured.');
      }

      setProgress(0);
      setStage('uploading');

      // Progress simulation, so the bar moves even on a fast local network where
      // `onprogress` may fire once at 100%.
      let simulated = 0;
      const ticker = setInterval(() => {
        simulated += Math.random() * 5;
        if (simulated > 98) simulated = 98;
        setProgress(prev => Math.max(prev, Math.floor(simulated)));
      }, 200);

      // XHR rather than the api.service axios client, deliberately: this is the one
      // request in the app that needs real upload progress, and `onUploadProgress`
      // does not fire on React Native's axios adapter.
      const data: any = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `${API_BASE_URL}/sos/trigger`);
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);

        xhr.upload.onprogress = event => {
          // `event.total > 0`, not `event.lengthComputable`: React Native
          // hardcodes `lengthComputable: true` on upload progress
          // (`Libraries/Network/XMLHttpRequest.js:329`), so the flag says
          // nothing about whether `total` is usable.
          if (event.total > 0) {
            // Clamped. `loaded` and `total` are counted by different pieces of
            // the platform -- a counting sink on the request body against the
            // multipart body's own computed length -- and on a real Android
            // handset `loaded` ran past `total`, so the overlay read "192%
            // Completed" during a working SOS. A progress bar that can read
            // 192% is one nobody believes at 40% either.
            const realPercent = Math.min(
              100,
              Math.round((event.loaded / event.total) * 100),
            );
            setProgress(prev => {
              const next = Math.max(prev, realPercent);
              simulated = next;
              return next;
            });
            // Once the bytes are gone, the wait is the server's: it is talking to
            // the SMTP relay. Saying "uploading 98%" through that is how a working
            // SOS looks broken -- which is exactly how it read the first time this
            // was run on a phone. Tell the truth instead.
            if (event.loaded >= event.total) {
              setStage('sending');
            }
          }
        };

        xhr.onload = () => {
          clearInterval(ticker);
          if (xhr.status >= 200 && xhr.status < 300) {
            setProgress(100);
            try {
              resolve(JSON.parse(xhr.response));
            } catch {
              reject(new Error(translate(currentLanguage(), 'sos.badResponse')));
            }
          } else if (xhr.status === 401) {
            reject(new Error('Session expired. Please start the App again or Logout/Login.'));
          } else {
            try {
              const errData = JSON.parse(xhr.response);
              reject(
                new Error(
                  errData.detail ||
                    errData.message ||
                    translate(currentLanguage(), 'sos.sendFailed'),
                ),
              );
            } catch {
              reject(new Error(`Server Error: ${xhr.status}`));
            }
          }
        };

        xhr.onerror = () => {
          clearInterval(ticker);
          reject(new Error('Network request failed. Please check internet connection.'));
        };

        xhr.send(formData);
      });

      setResult({
        ok: true,
        contactsNotified: data.contacts_notified ?? 0,
        videoAttached: Boolean(uri),
        policeStation: data.police_station ?? null,
        // Defaulted to 0 rather than to a truthy guess. An older server that
        // does not send these fields has not texted anybody, and the sheet
        // saying so is correct for it.
        smsSent: data.sms_sent ?? 0,
        smsAttempted: data.sms_attempted ?? 0,
        smsError: data.sms_error ?? undefined,
      });
    } catch (error: any) {
      console.error('SOS Error:', error);
      setResult({
        ok: false,
        contactsNotified: 0,
        videoAttached: false,
        policeStation: null,
        // The request never reached the server, so no server-side text was
        // sent either. This is exactly the case the device-side composer in
        // `smsFallback.ts` exists for.
        smsSent: 0,
        smsAttempted: 0,
        message: error.message || 'Could not send the alert. Please try again.',
      });
    } finally {
      setSending(false);
    }
  }, [getCurrentLocation]);

  /**
   * The SMS fallback. B20.
   *
   * ## Why this is a button and not an automatic retry
   *
   * It would be easy to fire this from the `catch` above, and it would be
   * wrong. Three reasons, in order of how much they matter:
   *
   * 1. **It opens another app.** `Linking.openURL` puts the messaging app in
   *    the foreground, which backgrounds Meridian. Doing that unprompted, on a
   *    phone whose owner may be in the middle of something, is the app taking
   *    the screen away at the worst possible moment.
   * 2. **It cannot complete on its own.** Google Play will not grant this app
   *    `SEND_SMS` (see the note in `smsFallback.ts`), so a human has to press
   *    send. An automatic fallback that still needs a tap is a fallback that
   *    looks finished and is not -- the exact failure mode this codebase keeps
   *    refusing to ship.
   * 3. **The upload may still land.** A 500 is final; a timeout is not. Firing
   *    an SMS the instant a request fails risks a double alarm from a send that
   *    was merely slow.
   *
   * So the outcome sheet offers it and the person chooses. The gate is the
   * sheet itself: reaching this function requires somebody to read a failure
   * and tap a button, which is exactly the condition a shake or hot-word
   * trigger cannot be assumed to satisfy. Where nobody is looking, no SMS goes
   * out -- which is the right answer, because an unread composer sitting open
   * on a locked phone has told no one anything.
   *
   * ## Contacts come from the cache, deliberately
   *
   * `cachedContacts()` does not touch the network. The caller is already in a
   * failure path; waiting on a second Supabase request that is about to time
   * out spends the one resource a person raising an alarm does not have. The
   * cache is written on every successful load of the contacts screen.
   */
  const sendBySms = useCallback(async () => {
    setSms({ phase: 'preparing' });
    try {
      const snapshot = await cachedContacts();
      const contacts = snapshot?.value ?? [];

      // Straight from the store rather than through this closure, for the same
      // reason the send path does it: this callback was created on an earlier
      // render and a location captured there can be stale or null.
      const location = useLocationStore.getState().currentLocation;
      const user = useAuthStore.getState().user;

      const outcome = await openSmsComposer(contacts, {
        senderName: user?.name ?? null,
        location: location
          ? { latitude: location.latitude, longitude: location.longitude }
          : null,
        at: new Date(),
        // The server's own words, trimmed. The recipient needs to know this
        // arrived by SMS because nothing else got through -- it tells them no
        // police station was emailed and no other contact was notified
        // automatically, so following up is on them.
        reason: result?.message ? shortReason(result.message) : null,
      });

      setSms({ phase: 'done', outcome });
    } catch (error: any) {
      // `openSmsComposer` already returns rather than throws, so reaching here
      // means something below it did -- reading the cache, most likely. Still
      // reported as an outcome: a person looking at this screen needs an answer,
      // not a silent no-op.
      setSms({
        phase: 'done',
        outcome: {
          kind: 'unavailable',
          message:
            error?.message ?? 'Could not prepare a text message. Call your contact directly.',
        },
      });
    }
  }, [result]);

  const dismissSms = useCallback(() => setSms({ phase: 'idle' }), []);

  const cancel = useCallback(() => setCameraVisible(false), []);

  const dismissResult = useCallback(() => {
    setResult(null);
    // The fallback belongs to the result that prompted it. Leaving it behind
    // would mean the next SOS opened with the last one's SMS outcome on screen.
    setSms({ phase: 'idle' });
  }, []);
  const dismissCameraNotice = useCallback(() => setCameraNotice(null), []);

  const minimize = useCallback(() => setMinimized(true), []);
  const expand = useCallback(() => setMinimized(false), []);

  /**
   * The camera failed. Send the SOS anyway, with location only.
   *
   * This used to close the camera, show "Recording Error" and stop — so a
   * device that cannot record video could not raise an SOS at all. The alert is
   * the point; the video is a bonus. The user is told what was and was not sent,
   * because "SOS sent" when the video was dropped would be a quiet lie.
   */
  const onCameraError = useCallback(
    (message: string) => {
      setCameraVisible(false);
      // State, not `Alert.alert`, for the reason this hook already gives about
      // the result panel: the OS dialog is the one piece of this flow that is
      // not the app's own, and it appears at the worst possible moment to look
      // like something else. `SOSFlow` renders it.
      setCameraNotice(
        `The camera could not record on this phone, so your location is being sent `
          + `to your emergency contacts without a video.

${message}`,
      );
      void onVideoRecorded(null);
    },
    [onVideoRecorded],
  );

  // Shake-to-SOS used to live here, and that was the bug.
  //
  // `useSOS()` was called in HomeScreen, MapScreen and SOSHotWordsScreen, and the
  // app's root is a bottom-tab navigator that keeps visited screens mounted. So
  // after a user had looked at two tabs there were **two accelerometer
  // subscriptions and two shake handlers**, and one shake opened two camera
  // modals and sent two alerts.
  //
  // It is now a single subscription in `features/guardian/GuardianProvider`,
  // which is mounted exactly once at the app root and is also where the voice
  // guard lives — a shouted hot word has to work on whatever screen the person is
  // on, which is impossible from inside a screen component. The threshold moved
  // with it, into `guardianStore`, where the user can calibrate it against a live
  // reading instead of inheriting a constant that disagreed with its own comment
  // (3.5 in the comment, 6.0 in the code).

  return {
    cameraVisible,
    sending,
    progress,
    stage,
    minimized,
    minimize,
    expand,
    result,
    dismissResult,
    cameraNotice,
    dismissCameraNotice,
    start,
    cancel,
    onVideoRecorded,
    onCameraError,
    sms,
    sendBySms,
    dismissSms,
  };
}

/**
 * Trim a server error down to something worth putting in a stranger's text.
 *
 * The messages this hook produces are written for the person holding the phone
 * -- "Session expired. Please start the App again or Logout/Login." -- and that
 * sentence in an SMS to somebody's mother is noise at best. One short clause,
 * no instructions, no punctuation games.
 */
function shortReason(message: string): string {
  const firstSentence = message.split(/[.!?]/)[0]?.trim() ?? '';
  if (!firstSentence) return 'the app could not reach its server';
  return firstSentence.length > 60 ? `${firstSentence.slice(0, 57)}...` : firstSentence;
}
