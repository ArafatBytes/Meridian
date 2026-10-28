/**
 * The catalogue and the lookup. B20.
 *
 * The interesting assertions here are the ones about what *cannot* happen:
 * a key present in English and missing in Bangla, a placeholder that silently
 * vanishes, and an interpolation that drops a value. Each would produce a
 * screen that looks finished and is not — which is the characteristic failure
 * of a partially translated app, and the reason this catalogue is typed rather
 * than falling back at runtime.
 */
import {
  bn,
  en,
  interpolate,
  resolveLanguage,
  translate,
  type StringKey,
} from './index';
import { detectDeviceLanguage } from './languageStore';

describe('the catalogue', () => {
  it('has the same keys in both languages', () => {
    // This is also enforced by the compiler -- `bn` is declared as `Catalogue`,
    // the shape derived from `en` -- and asserted anyway, because the type can
    // be widened by one `as any` in a hurry and the test cannot.
    expect(Object.keys(bn).sort()).toEqual(Object.keys(en).sort());
  });

  it('has no empty string in either language', () => {
    for (const [key, value] of Object.entries(en)) {
      expect(value.trim()).not.toBe('');
      expect(bn[key as StringKey].trim()).not.toBe('');
    }
  });

  it('keeps every placeholder a string declares in both languages', () => {
    // The failure this catches is specific and silent: a Bangla string that
    // drops `{age}` produces "saved" with nothing after it, which reads as a
    // complete sentence. Nobody reports it, because it does not look wrong.
    const placeholders = (s: string) => (s.match(/\{(\w+)\}/g) ?? []).sort();

    for (const [key, english] of Object.entries(en)) {
      expect(placeholders(bn[key as StringKey])).toEqual(placeholders(english));
    }
  });

  it('leaves nothing untranslated by copying the English', () => {
    // A Bangla value identical to its English one means that key was skipped.
    // Latin-script loan words are the legitimate exception -- SOS, SMS and GPS
    // are written and spoken that way in Dhaka -- so the check is for a value
    // that is *entirely* Latin script and more than one word.
    //
    // A template made only of placeholders and punctuation is the other
    // legitimate exception, and it is not an exception that needs listing by
    // name: `'{band} · {severity}/100 · {tier}'` has no words in it to
    // translate, and every word the reader sees arrives through a value that
    // was translated on its way in. So the test asks whether there was
    // anything to translate before it complains that nothing was.
    const hasWords = (template: string) =>
      /[A-Za-z]/.test(template.replace(/\{\w+\}/g, ''));

    const suspicious: string[] = [];
    for (const [key, english] of Object.entries(en)) {
      const bangla = bn[key as StringKey];
      if (bangla === english && /\s/.test(english) && hasWords(english)) {
        suspicious.push(key);
      }
    }
    expect(suspicious).toEqual([]);

    // And the exception is narrow on purpose: it must not swallow a key that
    // does have words in it.
    expect(hasWords('{band} · {severity}/100 · {tier}')).toBe(false);
    expect(hasWords('Scheduled · {band}')).toBe(true);
  });

  it('keeps the distinction between a sent alert and a written one', () => {
    // The single most important semantic in this file. `sms.opened` describes a
    // composer that is open with an unsent message, and `sos.sent` describes an
    // alert that has gone. If a translation ever collapses those two, the app
    // will tell somebody help is coming when nothing has left the phone.
    expect(bn['sms.opened']).not.toEqual(bn['sos.sent']);
    expect(en['sms.opened']).not.toEqual(en['sos.sent']);
    // And the unsent one has to carry the instruction to press send.
    expect(en['sms.opened']).toMatch(/press send/i);
    expect(bn['sms.opened']).toContain('সেন্ড');
  });
});

describe('interpolate', () => {
  it('fills a placeholder', () => {
    expect(interpolate('saved {age}', { age: '5 min ago' })).toBe('saved 5 min ago');
  });

  it('fills the same placeholder more than once', () => {
    expect(interpolate('{a} and {a}', { a: 'x' })).toBe('x and x');
  });

  it('accepts numbers', () => {
    expect(interpolate('{count} flags', { count: 7 })).toBe('7 flags');
    // Zero is a value, not an absence. `{count}` with `0` must not be left in.
    expect(interpolate('{count} flags', { count: 0 })).toBe('0 flags');
  });

  it('leaves an unmatched placeholder visible rather than blanking it', () => {
    // "saved {age}" on screen is obviously a bug and gets reported; "saved "
    // reads as a finished sentence and does not. Same argument the palette
    // makes about React Native silently ignoring an undefined colour.
    expect(interpolate('saved {age}', {})).toBe('saved {age}');
    expect(interpolate('saved {age}', { other: 'x' })).toBe('saved {age}');
    expect(interpolate('saved {age}')).toBe('saved {age}');
  });
});

describe('translate', () => {
  it('returns the string for the language asked for', () => {
    expect(translate('en', 'common.cancel')).toBe('Cancel');
    expect(translate('bn', 'common.cancel')).toBe('বাতিল');
  });

  it('interpolates', () => {
    expect(translate('en', 'map.riskFlags', { count: 3 })).toBe('3 risk flags');
    expect(translate('bn', 'map.riskFlags', { count: 3 })).toContain('3');
  });

  it('shows the key rather than undefined for a key that does not exist', () => {
    // Unreachable through the types; reachable from untyped JavaScript. A key on
    // screen is debuggable, `undefined` is a blank.
    expect(translate('bn', 'nope.not.a.key' as StringKey)).toBe('nope.not.a.key');
  });
});

describe('language resolution', () => {
  it('passes an explicit choice through', () => {
    expect(resolveLanguage('en')).toBe('en');
    expect(resolveLanguage('bn')).toBe('bn');
  });

  it('asks the device when the preference is `system`', () => {
    expect(['en', 'bn']).toContain(resolveLanguage('system'));
  });

  it('never throws, even where Intl is unavailable', () => {
    // `Intl` is a build-time flag in Hermes. A release build without it would
    // throw here at module scope during startup, in a store the whole app
    // imports -- so this falls back rather than failing to launch.
    const original = global.Intl;
    try {
      // @ts-expect-error -- deliberately removing it, which is the condition
      // being tested.
      delete global.Intl;
      expect(detectDeviceLanguage()).toBe('en');
    } finally {
      global.Intl = original;
    }
  });

  it('treats every Bangla locale tag as Bangla', () => {
    // bn-BD, bn-IN and a bare bn all mean Bangla here: the catalogue has one
    // Bangla, and the difference between Dhaka and Kolkata usage is not
    // something a locale tag is going to settle.
    //
    // `DateTimeFormat` is stubbed with a `function`, not an arrow, because
    // `detectDeviceLanguage` calls it with `new` and an arrow function is not
    // constructible. The first version of this test used an arrow, every case
    // threw, and the catch returned 'en' — so it failed on the Bangla locales
    // for a reason that had nothing to do with locale matching. Worth recording:
    // a stub that throws makes a defensive fallback look like a logic bug.
    const stub = (locale: string) =>
      ({
        DateTimeFormat: function DateTimeFormat() {
          return { resolvedOptions: () => ({ locale }) };
        },
      }) as unknown as typeof Intl;

    const original = global.Intl;
    try {
      for (const locale of ['bn', 'bn-BD', 'bn-IN', 'BN-bd']) {
        global.Intl = stub(locale);
        expect(detectDeviceLanguage()).toBe('bn');
      }
      for (const locale of ['en-US', 'en-GB', 'hi-IN', 'ar-EG', '']) {
        global.Intl = stub(locale);
        expect(detectDeviceLanguage()).toBe('en');
      }
    } finally {
      global.Intl = original;
    }
  });
});
