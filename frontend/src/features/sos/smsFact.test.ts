/**
 * The outcome sheet never prints a count for a channel that did not run.
 *
 * Same rule and same reason as `screens/Map/riskBadgeLabel.test.ts`. There, the
 * map said `0 risk flags` with no connection, and a person standing on a street
 * read it as "nothing near me is flagged". Here, a tile reading `0` next to
 * "Contacts texted" claims the server tried and failed, when what actually
 * happened may be that SMS is not switched on at all.
 *
 * `0 of 3` is the opposite case and is allowed through: three messages were
 * genuinely attempted and none was accepted, which is a measurement and worth
 * showing.
 */
import { offerSmsFallback, smsFact } from './smsFact';

describe('smsFact', () => {
  it('prints no digit when the channel never ran', () => {
    // No API key on the server, or no contact whose number parses. Nothing was
    // measured, so there is no number to show.
    expect(smsFact({ smsSent: 0, smsAttempted: 0 })).toEqual({ kind: 'not-sent' });
  });

  it('does print a zero when messages were genuinely tried and refused', () => {
    // The distinction the whole file exists for. The gateway was asked three
    // times and said no three times — that is information, unlike the case
    // above.
    expect(smsFact({ smsSent: 0, smsAttempted: 3 })).toEqual({
      kind: 'count',
      sent: 0,
      attempted: 3,
    });
  });

  it('reports a partial send as what it is', () => {
    expect(smsFact({ smsSent: 2, smsAttempted: 3 })).toEqual({
      kind: 'count',
      sent: 2,
      attempted: 3,
    });
  });

  it('reports a complete send', () => {
    expect(smsFact({ smsSent: 3, smsAttempted: 3 })).toEqual({
      kind: 'count',
      sent: 3,
      attempted: 3,
    });
  });

  it('never claims more were texted than were tried', () => {
    // "4 of 3 texted" on a sheet somebody is reading for reassurance discredits
    // every other number on it.
    expect(smsFact({ smsSent: 4, smsAttempted: 3 })).toEqual({
      kind: 'count',
      sent: 3,
      attempted: 3,
    });
  });

  it('refuses to claim a send when the server reported no attempts', () => {
    // Contradictory, so it cannot be this backend talking. Of the two ways to
    // resolve it, under-claiming is the only safe one: a sheet saying "5
    // texted" when nothing was tried is the exact lie this file prevents.
    expect(smsFact({ smsSent: 5, smsAttempted: 0 })).toEqual({ kind: 'not-sent' });
  });

  it('treats missing or nonsense numbers as a channel that did not run', () => {
    // An older server omits these fields entirely, `useSOS` defaults them to 0,
    // and a stale deployment must not be able to render as a success.
    for (const counts of [
      { smsSent: NaN, smsAttempted: NaN },
      { smsSent: 0, smsAttempted: Infinity },
      { smsSent: 0, smsAttempted: -3 },
    ]) {
      expect(smsFact(counts)).toEqual({ kind: 'not-sent' });
    }
  });

  it('floors a fractional count rather than showing one', () => {
    expect(smsFact({ smsSent: 1.8, smsAttempted: 2.2 })).toEqual({
      kind: 'count',
      sent: 1,
      attempted: 2,
    });
  });

  it('never rounds a negative send up into a claim', () => {
    expect(smsFact({ smsSent: -1, smsAttempted: 2 })).toEqual({
      kind: 'count',
      sent: 0,
      attempted: 2,
    });
  });
});

describe('offerSmsFallback', () => {
  it('is offered when the alert itself failed', () => {
    // The server was never reached, so neither channel ran. This is the case
    // B20 built the composer for.
    expect(offerSmsFallback({ ok: false, smsSent: 0, smsAttempted: 0 })).toBe(true);
  });

  it('is offered when the alert went out but no text did', () => {
    // Emails sent, gateway out of balance. The alert succeeded and the person
    // still has nobody texted, which they can fix by hand in one tap.
    expect(offerSmsFallback({ ok: true, smsSent: 0, smsAttempted: 3 })).toBe(true);
    expect(offerSmsFallback({ ok: true, smsSent: 0, smsAttempted: 0 })).toBe(true);
  });

  it('is not offered when the server already texted somebody', () => {
    // Including a partial send. Inviting the user to redo by hand something that
    // has already happened is how a contact gets two alarms and starts treating
    // them as noise.
    expect(offerSmsFallback({ ok: true, smsSent: 1, smsAttempted: 3 })).toBe(false);
    expect(offerSmsFallback({ ok: true, smsSent: 3, smsAttempted: 3 })).toBe(false);
  });

  it('is still offered on a failed alert that somehow reports a send', () => {
    // `ok: false` means this phone never got a confirmation, so nothing it was
    // told about SMS can be trusted either.
    expect(offerSmsFallback({ ok: false, smsSent: 3, smsAttempted: 3 })).toBe(true);
  });
});
