/**
 * One line across the top of the app when there is no internet. B18.
 *
 * ## Why a banner at all, when every screen already handles its own failure
 *
 * Because they handle it *silently*, and that was the finding. The risk layer
 * sets a one-word error, the cluster and news layers set an empty array and log
 * a warning, and the net effect on the map is a clean screen with nothing on
 * it. Each of those decisions is locally defensible — an empty cluster layer
 * genuinely is the normal state for most of Dhaka — and together they produce a
 * screen that says "you are fine" when what happened is "I could not ask".
 *
 * One banner at the root fixes the class of problem rather than the instances.
 * A screen that has nothing to add says nothing; the banner has already told
 * the truth.
 *
 * ## Why it is not dismissable
 *
 * Because it is not a notification, it is a status. It goes away when the
 * condition goes away. A dismiss button on it would mean the app had a state in
 * which it was offline and not saying so, which is the state this component was
 * written to delete.
 *
 * The flip side of that is it must never be wrong, which is why `reachability`
 * has three values and this renders for exactly one of them. See
 * `networkStore.ts`.
 *
 * ## Why it does not say "no internet" on wifi
 *
 * `connectionType` is carried through the store so the sentence can be true. A
 * phone on a wifi network with no working backhaul — a captive portal, a dead
 * link, an ISP outage, all of which are ordinary in Dhaka rather than exotic —
 * reports `isConnected: true` and cannot reach anything. "No internet
 * connection" sends that person to look at their wifi icon, which is on. "This
 * network has no internet" sends them somewhere useful.
 */
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '../../theme/ThemeProvider';
import { useStyles } from '../../theme/useStyles';
import type { Palette } from '../../theme/palette';
import { fontFamily, radius, space, type } from '../../theme/type';
// `t` is the palette here, by this codebase's convention; the translator is
// `tr`. See the note on naming in `i18n/useT.ts`.
import { useT, type Translator } from '../../i18n';
import { useNetworkStore } from './networkStore';

/**
 * The string key for a connection type.
 *
 * Exported and separate from the lookup because the *choice* is the feature
 * here -- which of three sentences is true -- and it is worth asserting without
 * dragging a language into the test.
 */
export function offlineMessageKey(
  connectionType: string | null,
): 'offline.networkHasNoInternet' | 'offline.noMobileData' | 'offline.noInternet' {
  switch (connectionType) {
    case 'wifi':
    case 'ethernet':
    case 'wimax':
    case 'vpn':
      // Connected to something, which cannot reach anything. Naming the network
      // rather than the internet is what makes this actionable: "no internet"
      // sends this person to look at a wifi icon that is lit.
      return 'offline.networkHasNoInternet';
    case 'cellular':
      return 'offline.noMobileData';
    case 'none':
    case 'unknown':
    default:
      return 'offline.noInternet';
  }
}

/** The sentence itself, in the current language. */
export function offlineMessage(tr: Translator, connectionType: string | null): string {
  return tr(offlineMessageKey(connectionType));
}

/**
 * The same two sentences, as one string for a screen reader.
 *
 * Built here rather than inline so the wording cannot drift from what is drawn.
 * "will offer to text" is precise and deliberately not "can text": the fallback
 * opens the phone's messaging app with the message written, and the person
 * presses send. Google Play will not let this app send one by itself (see
 * `features/sos/smsFallback.ts`), so any wording that implies it would be
 * promising something that cannot happen.
 */
function ariaLabel(tr: Translator, connectionType: string | null): string {
  return `${offlineMessage(tr, connectionType)}. ${tr('offline.ariaSuffix')}`;
}

export const OfflineBanner: React.FC = () => {
  const { t } = useTheme();
  const tr = useT();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();

  // Subscribed field by field rather than taking the whole store, so a
  // `checkedAt` tick every time NetInfo re-answers does not re-render this.
  const reachability = useNetworkStore(s => s.reachability);
  const connectionType = useNetworkStore(s => s.connectionType);
  const rechecking = useNetworkStore(s => s.rechecking);
  const recheck = useNetworkStore(s => s.recheck);

  // Exactly one of the three states renders. `unknown` draws nothing — see the
  // note on cold starts in `networkStore.ts`.
  if (reachability !== 'offline') return null;

  return (
    <View
      // `box-none`, not `none`: the bar's own retry button has to be pressable
      // while the rest of the overlay lets touches through to the screen
      // underneath. Without this the banner would be a transparent lid over the
      // top of every screen in the app.
      pointerEvents="box-none"
      style={[styles.wrap, { paddingTop: insets.top + space.xs }]}
    >
      <View
        style={styles.bar}
        // One live region for the whole bar, so a screen reader announces the
        // state once when it appears instead of reading three separate nodes.
        // `polite` rather than `assertive`: losing signal should not interrupt
        // someone mid-sentence, and the SOS button still works offline.
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        accessibilityLabel={ariaLabel(tr, connectionType)}
      >
        <Ionicons name="cloud-offline" size={16} color={t.warnInk} />
        <View style={styles.body}>
          <Text style={styles.title} numberOfLines={1}>
            {offlineMessage(tr, connectionType)}
          </Text>
          {/*
            The consequence, not just the condition. "Offline" alone leaves the
            person to work out what it means for the map they are looking at,
            and the whole reason this feature exists is that they were getting
            that inference wrong in the dangerous direction.
          */}
          <Text style={styles.detail} numberOfLines={1}>
            {tr('offline.consequence')}
          </Text>
        </View>

        <Pressable
          onPress={recheck}
          disabled={rechecking}
          hitSlop={8}
          style={styles.retry}
          accessibilityRole="button"
          accessibilityLabel={tr('offline.recheck')}
          accessibilityState={{ disabled: rechecking, busy: rechecking }}
        >
          {rechecking ? (
            <ActivityIndicator size="small" color={t.warnInk} />
          ) : (
            <Text style={styles.retryText}>{tr('common.retry')}</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
};

const makeStyles = (t: Palette) =>
  StyleSheet.create({
    // Absolute, at the app root, above the navigator. It deliberately does not
    // push the layout down: every screen in this app draws behind the status
    // bar (see `ThemedStatusBar`), and reflowing all of them when signal drops
    // would move the SOS button under somebody's thumb at the worst moment.
    wrap: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      paddingHorizontal: space.md,
      // Above the tab bar and every screen, below the SOS modals — which are
      // `Modal`s and so sit in their own window regardless.
      zIndex: 100,
      elevation: 100,
    },
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: space.sm,
      paddingHorizontal: space.md,
      borderRadius: radius.md,
      // `warnSoft`, not `dangerSoft`. Being offline is a degraded state, not an
      // emergency, and red is reserved in this palette for things that are
      // actually wrong — severity bands and the SOS button. Spending red here
      // would cost it meaning everywhere else.
      backgroundColor: t.warnSoft,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.warn,
      // `boxShadow`, not `elevation`: see the note in `Glass.tsx`.
      boxShadow: [{ offsetX: 0, offsetY: 4, blurRadius: 12, color: t.shadow }],
    },
    body: {
      flex: 1,
      marginLeft: space.sm,
      marginRight: space.sm,
    },
    title: {
      ...type.caption,
      fontFamily: fontFamily.bodySemi,
      color: t.warnInk,
    },
    detail: {
      ...type.caption,
      color: t.warnInk,
      // The one piece of this bar that is allowed to be quieter than the rest.
      // Not `textFaint`: on `warnSoft` the grey ramp has no business being
      // measured against a tinted ground, and `warnInk` at a lower opacity
      // stays in the band `contrast.test.ts` pins.
      opacity: 0.85,
    },
    retry: {
      paddingVertical: space.xs,
      paddingHorizontal: space.sm,
      borderRadius: radius.pill,
      backgroundColor: t.surface,
      // 44×44 is the platform minimum for a touch target, and this is the one
      // control on the bar. `hitSlop` above does the rest.
      minWidth: 56,
      minHeight: 28,
      alignItems: 'center',
      justifyContent: 'center',
    },
    retryText: {
      ...type.caption,
      fontFamily: fontFamily.bodySemi,
      color: t.warnInk,
    },
  });

export default OfflineBanner;
