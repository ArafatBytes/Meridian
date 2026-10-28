/**
 * The SMS fallback's message and URL. B20.
 *
 * Two things here are worth a test, and both are the kind of bug that does not
 * look like one on a phone:
 *
 * 1. **The URL form differs between iOS and Android**, and using the wrong one
 *    still opens a composer — addressed to a "number" with `?body=...` glued to
 *    the end of it. The feature appears to work right up until somebody presses
 *    send on a message that goes nowhere.
 * 2. **The body is read by a stranger in an emergency.** Its order, its
 *    coordinates and its explicit statement when there is no location are the
 *    whole product here, and a regression in the wording is a regression in the
 *    only thing this code does.
 */
import { Platform } from 'react-native';

import type { EmergencyContact } from '../../types';
import {
  MAX_SMS_RECIPIENTS,
  alarmBody,
  normaliseNumber,
  openSmsComposer,
  smsUrl,
  textableContacts,
} from './smsFallback';

const contact = (over: Partial<EmergencyContact> = {}): EmergencyContact => ({
  id: 'c1',
  user_id: 'u1',
  name: 'Ammu',
  phone: '+8801712345678',
  email: 'ammu@example.com',
  created_at: '2026-10-01T00:00:00Z',
  updated_at: '2026-10-01T00:00:00Z',
  ...over,
});

const AT = new Date(2026, 9, 26, 21, 5); // 26 Oct 2026, 21:05 local

describe('normaliseNumber', () => {
  it.each([
    ['+880 1712-345678', '+8801712345678'],
    ['01712 345678', '01712345678'],
    ['(017) 1234-5678', '01712345678'],
    ['  +8801712345678  ', '+8801712345678'],
    ['017-12-34-56-78', '01712345678'],
  ])('reduces %s to %s', (input, expected) => {
    expect(normaliseNumber(input)).toBe(expected);
  });

  it('keeps a leading plus, because it is the difference when roaming', () => {
    expect(normaliseNumber('+8801712345678').startsWith('+')).toBe(true);
    expect(normaliseNumber('8801712345678').startsWith('+')).toBe(false);
  });

  it('does not keep a plus that is not leading', () => {
    expect(normaliseNumber('0171+2345678')).toBe('01712345678');
  });
});

describe('textableContacts', () => {
  it('drops a contact with no usable number', () => {
    // An `sms:` URL with an empty address opens a composer with no recipient,
    // which looks like the feature working until the moment it matters.
    const list = [
      contact({ id: 'a', phone: '' }),
      contact({ id: 'b', phone: '   ' }),
      contact({ id: 'c', phone: '+8801712345678' }),
    ];
    expect(textableContacts(list).map(c => c.id)).toEqual(['c']);
  });

  it('drops a number too short to be one', () => {
    // Shorter than four digits is a typo or a placeholder, not a number. Every
    // real Bangladeshi mobile is eleven digits.
    expect(textableContacts([contact({ phone: '123' })])).toHaveLength(0);
    expect(textableContacts([contact({ phone: '1234' })])).toHaveLength(1);
  });

  it('caps the recipient list', () => {
    // A long list turns a one-to-one text into a group thread on iOS and
    // silently drops recipients on some Android messaging apps.
    const many = Array.from({ length: 10 }, (_, i) => contact({ id: `c${i}` }));
    expect(textableContacts(many)).toHaveLength(MAX_SMS_RECIPIENTS);
  });

  it('preserves the order it was given', () => {
    // `created_at` descending is what the contacts screen shows, so the first
    // contact in the text is the first on the screen the user curated.
    const list = [contact({ id: 'first' }), contact({ id: 'second' })];
    expect(textableContacts(list).map(c => c.id)).toEqual(['first', 'second']);
  });
});

describe('smsUrl', () => {
  it('uses a question mark on Android', () => {
    expect(smsUrl(['+8801712345678'], 'help', 'android')).toBe(
      'sms:+8801712345678?body=help',
    );
  });

  it('uses an ampersand on iOS', () => {
    // Not interchangeable. iOS treats everything after the scheme as the
    // recipient list, so `?body=` becomes part of the phone number and the
    // composer opens addressed to nonsense — a silent failure.
    expect(smsUrl(['+8801712345678'], 'help', 'ios')).toBe('sms:+8801712345678&body=help');
  });

  it('separates several recipients with commas', () => {
    expect(smsUrl(['+8801712345678', '01812345678'], 'x', 'android')).toBe(
      'sms:+8801712345678,01812345678?body=x',
    );
  });

  it('percent-encodes the body, newlines included', () => {
    // The body is multi-line by design and contains a URL with its own `?` and
    // `&`. Unencoded, those would be parsed as further SMS parameters and the
    // message would arrive truncated at the first one.
    const url = smsUrl(['01712345678'], 'line one\nline two & more?', 'android');
    expect(url).toContain('%0A');
    expect(url).toContain('%26');
    expect(url).toContain('%3F');
    expect(url).not.toMatch(/body=.*[\n]/);
  });

  it('normalises the numbers it is handed', () => {
    expect(smsUrl(['+880 1712-345678'], 'x', 'android')).toBe('sms:+8801712345678?body=x');
  });

  it('defaults to the running platform', () => {
    // Guards against the argument becoming required and the default being lost,
    // which would make every call site responsible for a detail it should not
    // know about.
    const expected = Platform.OS === 'ios' ? '&' : '?';
    expect(smsUrl(['01712345678'], 'x')).toContain(`345678${expected}body=`);
  });
});

describe('alarmBody', () => {
  it('leads with the word emergency and the sender name', () => {
    // A recipient sees the first line as a lock-screen preview without opening
    // the message. That line has to carry who and what.
    const body = alarmBody({ senderName: 'Arafat', location: null, at: AT });
    expect(body.split('\n')[0]).toBe('EMERGENCY: Arafat needs help.');
  });

  it('includes the coordinates twice, as a link and as plain numbers', () => {
    // The link is what somebody taps. The numbers are what survives being read
    // aloud down a phone line to someone who is driving, which is the use this
    // is actually for.
    const body = alarmBody({
      senderName: 'Arafat',
      location: { latitude: 23.7383, longitude: 90.3954 },
      at: AT,
    });
    expect(body).toContain('Location: 23.738300, 90.395400');
    expect(body).toContain('https://maps.google.com/?q=23.738300,90.395400');
  });

  it('says so explicitly when there is no location', () => {
    // Said, not omitted. A message with no location, where the recipient cannot
    // tell whether that means "indoors" or "the app left it out", wastes the
    // first minute of a response.
    const body = alarmBody({ senderName: 'Arafat', location: null, at: AT });
    expect(body).toContain('Location: unavailable');
    expect(body).not.toContain('maps.google.com');
  });

  it('falls back to a neutral name rather than an empty sentence', () => {
    for (const name of [null, '', '   ']) {
      expect(alarmBody({ senderName: name, location: null, at: AT })).toContain(
        'EMERGENCY: A Meridian user needs help.',
      );
    }
  });

  it('carries the local time, zero-padded', () => {
    expect(alarmBody({ senderName: 'A', location: null, at: AT })).toContain(
      'Time: 21:05, 26 Oct',
    );
    expect(
      alarmBody({ senderName: 'A', location: null, at: new Date(2026, 0, 3, 9, 7) }),
    ).toContain('Time: 09:07, 3 Jan');
  });

  it('includes the reason when one is given, and omits the line when not', () => {
    // The recipient needs to know this arrived by SMS because nothing else got
    // through — it tells them no police station was emailed and no other
    // contact was notified automatically, so following up is on them.
    const withReason = alarmBody({
      senderName: 'A',
      location: null,
      at: AT,
      reason: 'the app could not reach its server',
    });
    expect(withReason).toContain('Sent by SMS because: the app could not reach its server');

    const without = alarmBody({ senderName: 'A', location: null, at: AT, reason: null });
    expect(without).not.toContain('Sent by SMS because');
  });

  it('stays inside two SMS segments', () => {
    // 320 characters. Past it the message is split, and a split emergency text
    // can arrive out of order — with the coordinates in the half that shows up
    // second.
    const body = alarmBody({
      senderName: 'Mohammad Arafatul Islam Shikder',
      location: { latitude: 23.738312, longitude: 90.395412 },
      at: AT,
      reason: 'Network request failed',
    });
    expect(body.length).toBeLessThanOrEqual(320);
  });
});

describe('openSmsComposer', () => {
  it('reports when there are no contacts at all', async () => {
    // Four distinct outcomes, because the UI's answer differs for each: press
    // send / add a number / add a contact / this phone cannot text.
    expect(await openSmsComposer([], { senderName: 'A', location: null, at: AT })).toEqual({
      kind: 'no-contacts',
    });
  });

  it('reports when the contacts have no usable number', async () => {
    const outcome = await openSmsComposer([contact({ phone: 'n/a' })], {
      senderName: 'A',
      location: null,
      at: AT,
    });
    expect(outcome).toEqual({ kind: 'no-usable-number' });
  });
});
