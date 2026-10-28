/**
 * Offline behaviour. B18.
 *
 * The feature is one idea in three files: know whether there is a connection
 * (`networkStore`), keep the last answer that came back (`cache`), and say so on
 * screen (`OfflineBanner`). Nothing here fetches anything — the screens still
 * own their own requests, and each one decides what its own cached state means.
 */
export {
  startNetworkWatch,
  useNetworkStore,
  reachabilityFrom,
  selectIsOffline,
  type NetworkState,
  type Reachability,
} from './networkStore';

export {
  CacheKey,
  MaxAge,
  clearAllSnapshots,
  clearSnapshot,
  describeAge,
  readSnapshot,
  saveSnapshot,
  type CacheKeyName,
  type Snapshot,
} from './cache';

export { OfflineBanner, offlineMessage, offlineMessageKey } from './OfflineBanner';
