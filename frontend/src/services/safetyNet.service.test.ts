/**
 * What the app tells people before they pay for SMS.
 *
 * Live test, 30 Nov: the instructions left out Applink's "reply A" step and
 * called a plan free that charged Tk 1.39 a day. These pin both.
 */
import { DEFAULT_PRICE, isBanglalink, joinSteps, tidyPhone } from './safetyNet.service';

describe('joinSteps', () => {
  it('is START, then A, then the code, in that order', () => {
    expect(joinSteps('MERIDIAN', '21213', '482913')).toEqual([
      'Text START meridian to 21213',
      'Reply A to the SMS they get, within 60 minutes',
      'Text meridian join 482913 to 21213',
    ]);
  });

  it('still makes sense before there is a code', () => {
    expect(joinSteps('meridian', '21213')[2]).toBe('Text meridian join CODE to 21213');
    expect(joinSteps('meridian', '21213', null)[2]).toBe('Text meridian join CODE to 21213');
  });

  it('uses the keyword and short code from the server', () => {
    const steps = joinSteps('OTHER', '999', '123456').join(' ');
    expect(steps).toContain('START other to 999');
    expect(steps).toContain('other join 123456 to 999');
    expect(steps).not.toMatch(/mguard|meridian/i);
  });
});

describe('DEFAULT_PRICE', () => {
  it('is a daily price with tax, and never "free"', () => {
    expect(DEFAULT_PRICE).toMatch(/^Tk \d+\.\d{2} a day incl\. tax$/);
    expect(DEFAULT_PRICE).not.toMatch(/free/i);
  });
});

describe('phone numbers', () => {
  it.each(['01912345678', '+880 1912-345678', '01412345678'])('accepts Banglalink %s', n => {
    expect(isBanglalink(n)).toBe(true);
  });

  it.each(['01712345678', '0191234567', ''])('refuses "%s"', n => {
    expect(isBanglalink(n)).toBe(false);
  });

  it('keeps only digits and +', () => {
    expect(tidyPhone('+880 1912-345678')).toBe('+8801912345678');
  });
});
