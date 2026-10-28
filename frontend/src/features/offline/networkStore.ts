/**
 * Whether this phone can reach the internet. B18.
 *
 * ## What this is for
 *
 * `@react-native-community/netinfo` has been a dependency of this app since the
 * first commit and was imported by nothing. The consequence was not a missing
 * banner; it was that **the map could not tell "nowhere near you is flagged"
 * apart from "I could not ask"**, and it drew both the same way — an empty map
 * and a badge reading `0 risk flags`.
 *
 * On a safety product that is the worst available failure. A person standing on
 * a street with no signal got a confident, clean, reassuring screen. Every other
 * kind of bug in this app is visible as a bug; this one is invisible, and it
 * reads as good news.
 *
 * ## Three states, not two
 *
 * `reachability` is `unknown` until NetInfo has answered once, and nothing may
 * treat `unknown` as `offline`. NetInfo reports `isInternetReachable: null`
 * while it is still deciding, which on a cold start is the first few hundred
 * milliseconds — long enough that a two-state boolean makes an offline banner
 * flash on every launch. A banner that cries wolf on launch is a banner people
 * learn to ignore, which costs exactly the thing it was added to buy.
 *
 * ## `isConnected` is not the question
 *
 * The one that matters here is `isInternetReachable`, and the gap between them
 * is not academic. A phone joined to a wifi network whose backhaul is down, or
 * sitting on a captive portal, reports `isConnected: true` with no route to
 * anything — and in Dhaka that is an ordinary Tuesday, not an edge case. So:
 *
 * * `isInternetReachable === false` → **offline**, whatever `isConnected` says.
 * * `isInternetReachable === true` → **online**.
 * * `isInternetReachable === null` → keep whatever we had; do not guess.
 *
 * ## One subscription, at the app root
 *
 * `startNetworkWatch()` is called once from `App.tsx` and returns its own
 * unsubscribe. It is deliberately not a hook that a screen can call.
 *
 * That shape is not a preference, it is a scar: shake-to-SOS used to live in
 * `useSOS()`, which three screens called, and because the tab navigator keeps
 * visited screens mounted, a user who had looked at two tabs had two
 * accelerometer subscriptions and one shake sent two alerts. See the long note
 * at the bottom of `useSOS.ts`. A duplicated NetInfo listener would be cheaper
 * than that — it is idempotent state, not an action — but the pattern is the
 * same and there is no reason to repeat it.
 */
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { create } from 'zustand';

export type Reachability = 'unknown' | 'online' | 'offline';

export interface NetworkState {
  reachability: Reachability;
  /**
   * `wifi`, `cellular`, `none`, `unknown`… straight from NetInfo.
   *
   * Carried because the honest banner wording differs: "no internet" is right
   * for `none`, but on `wifi` the truthful sentence is that the network is
   * reachable and the internet behind it is not, which is a different thing for
   * a person to go and fix.
   */
  connectionType: string | null;
  /** `Date.now()` when NetInfo last answered, or null before it ever has. */
  checkedAt: number | null;
  /** True while a manual `recheck()` is in flight, for the retry affordance. */
  rechecking: boolean;

  /** Fold a NetInfo payload into state. Exported for the tests. */
  applyNetInfo: (state: NetInfoState) => void;
  /** Ask NetInfo again, now. What the banner's retry calls. */
  recheck: () => Promise<void>;
}

/**
 * Collapse a NetInfo payload to one of three answers.
 *
 * Pulled out of the store so it can be tested without a native module, and
 * because the `null` case is the whole subtlety and deserves to be readable in
 * one place. `previous` is returned unchanged for `null`, which is what makes
 * "do not guess" a property of the function rather than a convention.
 */
export function reachabilityFrom(
  state: Pick<NetInfoState, 'isConnected' | 'isInternetReachable'>,
  previous: Reachability,
): Reachability {
  // `isConnected: false` is unambiguous — there is no interface up at all — and
  // NetInfo leaves `isInternetReachable` null in that case rather than false,
  // so checking reachability alone would return `previous` for a phone in
  // airplane mode.
  if (state.isConnected === false) return 'offline';
  if (state.isInternetReachable === true) return 'online';
  if (state.isInternetReachable === false) return 'offline';
  return previous;
}

export const useNetworkStore = create<NetworkState>(set => ({
  reachability: 'unknown',
  connectionType: null,
  checkedAt: null,
  rechecking: false,

  applyNetInfo: state =>
    set(current => ({
      reachability: reachabilityFrom(state, current.reachability),
      connectionType: state.type ?? null,
      checkedAt: Date.now(),
    })),

  recheck: async () => {
    set({ rechecking: true });
    try {
      // `fetch()` here is NetInfo's own name for "re-measure", not the global
      // `fetch`. On Android it re-runs the reachability probe rather than
      // returning the cached verdict, which is the point of a retry button.
      const state = await NetInfo.fetch();
      set(current => ({
        reachability: reachabilityFrom(state, current.reachability),
        connectionType: state.type ?? null,
        checkedAt: Date.now(),
      }));
    } catch {
      // A failed probe is not evidence of being offline — it is evidence of
      // nothing — and flipping the banner on because a native call threw would
      // be inventing a fact. Leave the last known answer standing.
    } finally {
      set({ rechecking: false });
    }
  },
}));

/**
 * Start the one subscription. Returns its unsubscribe, for `App.tsx` to hold.
 *
 * `addEventListener` fires once immediately with the current state on both
 * platforms, so there is no separate priming `fetch()` call here.
 */
export function startNetworkWatch(): () => void {
  return NetInfo.addEventListener(state => {
    useNetworkStore.getState().applyNetInfo(state);
  });
}

/**
 * The selector a screen should use, rather than comparing strings itself.
 *
 * `unknown` counts as online, deliberately. Every network call in this app
 * already handles its own failure, so being optimistic before the first NetInfo
 * answer costs one failed request; being pessimistic costs a false "you are
 * offline" on every cold start.
 */
export function selectIsOffline(state: NetworkState): boolean {
  return state.reachability === 'offline';
}
