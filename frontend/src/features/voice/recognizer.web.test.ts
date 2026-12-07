import { rmsToLoudness } from './recognizer.web';

describe('rmsToLoudness', () => {
  it('maps silence to the bottom of the phone scale', () => {
    expect(rmsToLoudness(0)).toBe(-2);
  });
  it('puts talking below, and shouting above, the default threshold of 6', () => {
    expect(rmsToLoudness(0.02)).toBeLessThan(6); // about -34 dB, conversation
    expect(rmsToLoudness(0.2)).toBeGreaterThan(6); // about -14 dB, a shout
  });
  it('never leaves the -2..10 range', () => {
    expect(rmsToLoudness(5)).toBe(10);
  });
});
