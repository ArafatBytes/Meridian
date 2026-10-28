/**
 * The three-state reachability rule. B18.
 *
 * The subtlety worth testing is the one that is easy to get wrong by writing
 * the obvious thing: `isInternetReachable` is nullable, and treating `null` as
 * `false` makes an offline banner flash on every cold start. A banner that
 * cries wolf on launch is one people learn to ignore, which costs exactly the
 * thing it was added to buy.
 */
import type { NetInfoState } from '@react-native-community/netinfo';

import { reachabilityFrom, selectIsOffline, type NetworkState } from './networkStore';

type Probe = Pick<NetInfoState, 'isConnected' | 'isInternetReachable'>;

const probe = (isConnected: boolean | null, isInternetReachable: boolean | null): Probe =>
  ({ isConnected, isInternetReachable }) as Probe;

describe('reachabilityFrom', () => {
  it('is offline when there is no interface up at all', () => {
    // Airplane mode. NetInfo leaves `isInternetReachable` null here rather than
    // false, so a rule that only looked at reachability would return
    // `previous` — and a phone that went into airplane mode while the app was
    // open would still claim to be online.
    expect(reachabilityFrom(probe(false, null), 'online')).toBe('offline');
    expect(reachabilityFrom(probe(false, false), 'online')).toBe('offline');
  });

  it('is online when the internet is confirmed reachable', () => {
    expect(reachabilityFrom(probe(true, true), 'unknown')).toBe('online');
    expect(reachabilityFrom(probe(true, true), 'offline')).toBe('online');
  });

  it('is offline on a connected network that cannot reach anything', () => {
    // The case that actually matters: wifi joined, backhaul dead, or a captive
    // portal. `isConnected` is true and there is no route to anything. In Dhaka
    // this is an ordinary Tuesday, not an edge case — and it is the state in
    // which the old map drew an empty, reassuring screen.
    expect(reachabilityFrom(probe(true, false), 'online')).toBe('offline');
  });

  it('keeps the previous answer while NetInfo is still deciding', () => {
    // `null` means "not determined yet", which is not evidence of anything. The
    // first few hundred milliseconds of a cold start look like this.
    expect(reachabilityFrom(probe(true, null), 'unknown')).toBe('unknown');
    expect(reachabilityFrom(probe(true, null), 'online')).toBe('online');
    expect(reachabilityFrom(probe(true, null), 'offline')).toBe('offline');
  });

  it('does not guess from a null connection with a null reachability', () => {
    expect(reachabilityFrom(probe(null, null), 'unknown')).toBe('unknown');
  });
});

describe('selectIsOffline', () => {
  const state = (reachability: NetworkState['reachability']) =>
    ({ reachability }) as NetworkState;

  it('treats the undetermined state as online, deliberately', () => {
    // Optimistic before the first answer. Every network call in this app
    // already handles its own failure, so being wrong this way costs one failed
    // request; being wrong the other way shows a false "you are offline" on
    // every launch.
    expect(selectIsOffline(state('unknown'))).toBe(false);
    expect(selectIsOffline(state('online'))).toBe(false);
    expect(selectIsOffline(state('offline'))).toBe(true);
  });
});
