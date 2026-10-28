/**
 * SOS by text message, for when the server cannot be reached. B20.
 *
 * ## Why SMS is the right fallback and not a nice extra
 *
 * The normal SOS path is an authenticated multipart upload to `/sos/trigger`,
 * which emails the contacts and the jurisdiction thana. Every part of that
 * needs a working data connection: the token refresh, the upload, the SMTP
 * relay. SMS needs none of it. It rides the control channel, works at one bar,
 * works with no data plan, and works when the backend is down — which, for an
 * app whose VPS is a single $9.99 KVM instance, is a state worth having an
 * answer for.
 *
 * It is also the only path in this app that does not depend on Meridian's own
 * infrastructure existing. That is worth something on its own.
 *
 * ## Why it opens the composer instead of sending silently
 *
 * Android can send an SMS without user interaction, with the `SEND_SMS`
 * permission. **Google Play will not allow this app to have it.** The
 * Permissions policy restricts `SEND_SMS` to apps whose core function is SMS or
 * which are the user's chosen default handler, and an "emergency" use case is
 * not one of the listed exceptions — a declaration would be rejected, and a
 * rejected declaration on a submitted build is a worse outcome than a tap.
 * iOS has never allowed it at all.
 *
 * So this hands the composer a prefilled message and the person presses send.
 * Two consequences, both of which the UI must be honest about:
 *
 * 1. **It is not automatic.** Nothing may describe it as "sent".
 * 2. **It needs a conscious person.** It is therefore the wrong fallback for a
 *    shake or hot-word trigger, where the premise is that the user may not be
 *    able to act, and the right one for a failed send they are looking at.
 *
 * `expo-sms` is not used, and not installed. It wraps the same composer intent
 * and would add a native module for an `isAvailableAsync` check that
 * `Linking.canOpenURL` already answers.
 *
 * ## The URL form differs per platform, and this is where it goes wrong
 *
 * There is no single `sms:` syntax both platforms honour:
 *
 * * **Android** parses `sms:<numbers>?body=<text>`, numbers comma-separated.
 * * **iOS** parses `sms:<numbers>&body=<text>` — an ampersand, with no question
 *   mark anywhere, because the whole thing after the scheme is treated as the
 *   recipient list and `&` begins the parameters.
 *
 * Using the Android form on iOS opens a composer addressed to a "number" that
 * is the phone number with `?body=...` glued to it, which is a silent failure:
 * the composer opens, so the app looks like it worked. That is why `smsUrl` is
 * a pure function with its own test rather than a template literal at the call
 * site.
 */
import { Linking, Platform } from 'react-native';

import { currentLanguage, translate } from '../../i18n';
import type { Coordinates, EmergencyContact } from '../../types';

/** What the message needs to say. */
export interface AlarmMessage {
  /** The user's own name, so the recipient knows who is asking. */
  senderName: string | null;
  /** Where they are, or null if there is no fix. */
  location: Coordinates | null;
  /** When the alarm was raised. Passed in so the text is deterministic in tests. */
  at: Date;
  /** Why the normal path did not work, in a few words, or null. */
  reason?: string | null;
  /**
   * Which language to write the message in. B20.
   *
   * Defaults to the app's current language rather than taking it as required,
   * so a call site that has no opinion gets the right answer. Passed explicitly
   * by the tests, which must not depend on a store.
   *
   * It is the *sender's* language, which is a guess about the recipient's --
   * and the right guess: these are the sender's own family, chosen by them, in
   * the country they set their phone's language for.
   */
  language?: 'en' | 'bn';
}

/**
 * How many contacts one message goes to.
 *
 * Both composers take a list, but a long recipient list turns a one-to-one text
 * into a group thread on iOS and silently drops recipients on some Android OEM
 * messaging apps. Three is enough to be a real alarm and short enough to behave
 * the same everywhere.
 */
export const MAX_SMS_RECIPIENTS = 3;

/**
 * The message body.
 *
 * Deliberately plain text, under 320 characters (two SMS segments), and in this
 * order: who, what, where, when. A recipient reading it on a lock screen sees
 * the name and the word "emergency" in the preview without opening it.
 *
 * The coordinates are given twice — as a maps link and as raw numbers. The link
 * is what somebody taps; the numbers are what survives being read aloud down a
 * phone line to someone who is driving, which is the use this is actually for.
 */
export function alarmBody({
  senderName,
  location,
  at,
  reason,
  language = currentLanguage(),
}: AlarmMessage): string {
  const tr = (key: Parameters<typeof translate>[1], values?: Record<string, string | number>) =>
    translate(language, key, values);

  const who = senderName?.trim() ? senderName.trim() : tr('sms.bodyAnonymous');
  const lines: string[] = [tr('sms.bodyHeadline', { who })];

  if (location) {
    // Six decimal places is about 11 cm, which is past the point of any
    // consumer GPS and well past the point of usefulness; it is used because it
    // is what Google Maps round-trips without reformatting.
    const lat = location.latitude.toFixed(6);
    const lon = location.longitude.toFixed(6);
    lines.push(tr('sms.bodyLocation', { lat, lon }));
    // The URL is not translated and must not be. It is a machine address, and
    // the one line of this message that has to survive being forwarded,
    // re-encoded and opened by software that does not read Bangla.
    lines.push(`https://maps.google.com/?q=${lat},${lon}`);
  } else {
    // Said, not omitted. A message with no location where the recipient cannot
    // tell whether that means "indoors" or "the app did not include it" is a
    // message that wastes the first minute of a response.
    lines.push(tr('sms.bodyNoLocation'));
  }

  lines.push(tr('sms.bodyTime', { time: formatLocalTime(at) }));

  if (reason) {
    // The recipient does not need the stack trace, but they do need to know
    // this is a fallback -- because it tells them nobody else was notified
    // automatically, so calling back is on them.
    lines.push(tr('sms.bodyReason', { reason }));
  }

  lines.push(tr('sms.bodySignature'));
  return lines.join('\n');
}

/**
 * `HH:MM, D MMM`, in the phone's own timezone.
 *
 * Not ISO: this is read by a family member, not parsed. Not `date-fns`, which
 * is in the tree but would be a 20 KB import for one format string in a path
 * that has to work when everything else has failed.
 */
function formatLocalTime(at: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${pad(at.getHours())}:${pad(at.getMinutes())}, ${at.getDate()} ${months[at.getMonth()]}`;
}

/**
 * Reduce a phone number to what a dialler will accept.
 *
 * Contacts in this app are typed by hand or taken from the device's contact
 * picker, so they arrive as `+880 1712-345678`, `01712 345678`, `(017)
 * 12345678`. Spaces, brackets and dashes inside an `sms:` URL are the kind of
 * thing that works on one Android messaging app and opens an empty composer on
 * another.
 *
 * A leading `+` is kept — it is meaningful, and it is the difference between a
 * number that works while roaming and one that does not. Everything else that
 * is not a digit goes.
 */
export function normaliseNumber(raw: string): string {
  const trimmed = raw.trim();
  const plus = trimmed.startsWith('+') ? '+' : '';
  return plus + trimmed.replace(/\D/g, '');
}

/**
 * Which contacts can actually be texted.
 *
 * A contact with no usable number is dropped rather than carried through as an
 * empty recipient, because an `sms:` URL with an empty address opens a composer
 * with no recipient — which looks like the feature working right up until the
 * person presses send.
 *
 * Four digits is the floor: shorter than that is not a number, it is a typo or
 * a placeholder, and every real Bangladeshi mobile is eleven digits.
 */
export function textableContacts(contacts: readonly EmergencyContact[]): EmergencyContact[] {
  return contacts
    .filter(c => normaliseNumber(c.phone ?? '').replace('+', '').length >= 4)
    .slice(0, MAX_SMS_RECIPIENTS);
}

/**
 * The platform's composer URL.
 *
 * See the note at the top of this file for why the two forms differ. Kept pure
 * and exported so `smsFallback.test.ts` can assert both without a device.
 */
export function smsUrl(numbers: readonly string[], body: string, platform: string = Platform.OS): string {
  const recipients = numbers.map(normaliseNumber).filter(Boolean).join(',');
  const encoded = encodeURIComponent(body);

  // `&body=` on iOS, `?body=` everywhere else. Not interchangeable; the wrong
  // one opens a composer addressed to nonsense rather than failing visibly.
  const separator = platform === 'ios' ? '&' : '?';
  return `sms:${recipients}${separator}body=${encoded}`;
}

/** What happened, for the UI to report without guessing. */
export type SmsOutcome =
  /** The composer opened. The user still has to press send. */
  | { kind: 'composer-opened'; recipients: EmergencyContact[] }
  /** There are contacts, but none of them has a usable phone number. */
  | { kind: 'no-usable-number' }
  /** There are no contacts at all, cached or otherwise. */
  | { kind: 'no-contacts' }
  /** This device has no SMS app, or refused the intent. */
  | { kind: 'unavailable'; message: string };

/**
 * Open the composer, prefilled.
 *
 * Returns rather than throws, and the four outcomes are distinct because the
 * UI's answer differs for each: "press send" / "add a number to your contact" /
 * "add a contact" / "this phone cannot text".
 *
 * `canOpenURL` is checked first but a `false` is not treated as fatal on
 * Android, where it returns false for a scheme absent from the manifest's
 * `queries` element even when an app that handles it is installed. The honest
 * order is therefore: ask, and if asked nicely fails, try anyway and report
 * what the attempt said.
 */
export async function openSmsComposer(
  contacts: readonly EmergencyContact[],
  message: AlarmMessage,
): Promise<SmsOutcome> {
  if (contacts.length === 0) return { kind: 'no-contacts' };

  const recipients = textableContacts(contacts);
  if (recipients.length === 0) return { kind: 'no-usable-number' };

  const body = alarmBody(message);
  const url = smsUrl(recipients.map(c => c.phone), body);

  try {
    await Linking.openURL(url);
    return { kind: 'composer-opened', recipients };
  } catch (error: any) {
    return {
      kind: 'unavailable',
      // The platform's own message when there is one -- it is occasionally
      // specific and useful -- and a translated sentence when there is not.
      message: error?.message ?? translate(currentLanguage(), 'sms.unavailable'),
    };
  }
}
