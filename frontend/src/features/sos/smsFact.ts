/**
 * What the SOS outcome sheet is allowed to say about the text message.
 *
 * A pure function with its own test, for the same reason
 * `screens/Map/riskBadgeLabel.ts` is one: the rule it carries is a rule about
 * honesty, it has exactly one correct answer per input, and the first version
 * of it in this app lived inside JSX where nothing could check it.
 *
 * ## The rule
 *
 * **A count is never printed for a channel that did not run.**
 *
 * This is B18's finding arriving in a second place. There, the map drew
 * `0 risk flags` when it had not managed to ask the server anything, and a
 * person reading it concluded that nothing near them was flagged. Here the
 * shape is identical: if the server has no SMS gateway configured, or no
 * contact has a number that parses, then `sms_attempted` is 0 — and a tile
 * reading `0` claims a measurement was taken. It was not. "Not sent" is the
 * true statement, and it is also the one that prompts the right next move,
 * because the composer button appears directly beneath it.
 *
 * `0 of 3` is a different thing and is allowed: the channel ran, three messages
 * were tried, none was accepted. That is a measurement, and a useful one.
 */

/** What the server said about the SMS half of one alert. */
export interface SmsCounts {
  /** Messages the gateway accepted. Never a claim about the handset. */
  smsSent: number;
  /** Usable numbers the server tried. 0 means the channel never ran. */
  smsAttempted: number;
}

export type SmsFact =
  /** No digit may be shown. The channel did not run. */
  | { kind: 'not-sent' }
  /** It ran, and these are the numbers. `sent` may legitimately be 0. */
  | { kind: 'count'; sent: number; attempted: number };

/** Integers only, and never negative. `NaN` and `Infinity` collapse to 0. */
function whole(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

export function smsFact(counts: SmsCounts): SmsFact {
  const attempted = whole(counts.smsAttempted);
  if (attempted === 0) {
    // Deliberately reached even when `smsSent` is positive. That combination
    // cannot come from this backend, so it means the field is wrong rather than
    // that messages went out — and of the two ways to be wrong here, claiming a
    // text was sent when it was not is the one that gets somebody hurt.
    return { kind: 'not-sent' };
  }

  // Clamped to `attempted`, because "4 of 3 texted" is visibly broken and
  // undermines every other number on a sheet somebody is reading for
  // reassurance.
  return { kind: 'count', sent: Math.min(whole(counts.smsSent), attempted), attempted };
}

/**
 * Whether to offer the device's own SMS composer underneath.
 *
 * Offered when **nobody has been texted**, which is two situations:
 *
 * * the alert itself failed, so the server was never reached and neither
 *   channel ran;
 * * the alert succeeded but its text messages did not — unconfigured gateway,
 *   no usable number, an empty SMS balance, a refused message.
 *
 * Not offered when the server already texted somebody, even partially. A button
 * inviting someone to do again, by hand, a thing that has already happened is
 * how a contact receives two alarms and starts treating them as noise.
 */
export function offerSmsFallback(result: SmsCounts & { ok: boolean }): boolean {
  return !result.ok || whole(result.smsSent) === 0;
}
