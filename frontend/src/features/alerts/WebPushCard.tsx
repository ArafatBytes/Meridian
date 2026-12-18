/**
 * "Notifications in this browser", on the Alerts screen. Web only.
 *
 * The one place the browser permission prompt is triggered, from the button below.
 * Also where iPhone users are told that notifications need Meridian on the Home
 * Screen, because a Safari tab simply has no push support and silence would look
 * like a bug.
 */

import React, { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '../../theme/ThemeProvider';
import { useStyles } from '../../theme/useStyles';
import type { Palette } from '../../theme/palette';
import { glassSurface } from '../../theme/surfaces';
import { radius, space, type } from '../../theme/type';
import type { PushDiagnosis } from '../../types/contracts/notifications';
import { disableWebPush, enableWebPush, webPushProblem, webPushSupport } from './webPush';

interface Props {
  diagnosis: PushDiagnosis | null;
  /** Re-read the diagnosis after the state changed. */
  onChanged: () => void;
}

const WebPushCard: React.FC<Props> = ({ diagnosis, onChanged }) => {
  const { t } = useTheme();
  const styles = useStyles(makeStyles);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  if (Platform.OS !== 'web') return null;

  const support = diagnosis?.web ?? { ...webPushSupport(), subscribed: false };
  const subscribed = diagnosis?.web?.subscribed ?? false;
  const problem = webPushProblem({
    support,
    subscribed,
    serverEnabled: diagnosis?.serverPushEnabled ?? null,
  });
  const on = !problem && subscribed;
  // Nothing to offer when the browser can't do it or the server is off.
  const canTurnOn =
    support.supported && !support.needsInstall && diagnosis?.serverPushEnabled !== false && support.permission !== 'denied';

  const turnOn = async () => {
    setBusy(true);
    setNote(null);
    const result = await enableWebPush();
    if (!result.ok) setNote(result.message);
    setBusy(false);
    onChanged();
  };

  const turnOff = async () => {
    setBusy(true);
    setNote(null);
    await disableWebPush(true);
    setBusy(false);
    onChanged();
  };

  return (
    <View style={styles.card}>
      <View style={styles.titleRow}>
        <Ionicons name={on ? 'notifications' : 'notifications-outline'} size={20} color={on ? t.ok : t.textSoft} />
        <Text style={styles.title}>Notifications in this browser</Text>
      </View>
      <Text style={styles.body}>
        {on
          ? 'On. This browser will show Meridian alerts and journey check-ins, even when the tab is in the background.'
          : (problem ?? 'Turn on notifications to hear about roads near you.')}
      </Text>
      {support.isIos && !support.standalone ? (
        <Text style={styles.hint}>
          iPhone and iPad only deliver web notifications to apps on the Home Screen. In Safari tap Share, then Add to
          Home Screen, and open Meridian from the new icon.
        </Text>
      ) : null}
      {note ? <Text style={styles.note}>{note}</Text> : null}
      {canTurnOn && !on ? (
        <Pressable
          onPress={turnOn}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Turn on notifications in this browser"
          style={({ hovered, pressed }: any) => [styles.button, (hovered || pressed) && styles.buttonHover, busy && styles.disabled]}
        >
          {busy ? <ActivityIndicator size="small" color={t.onBrand} /> : <Ionicons name="notifications" size={18} color={t.onBrand} />}
          <Text style={styles.buttonText}>Turn on notifications</Text>
        </Pressable>
      ) : null}
      {on ? (
        <Pressable
          onPress={turnOff}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Turn off notifications in this browser"
          style={({ hovered, pressed }: any) => [styles.link, (hovered || pressed) && styles.linkHover]}
        >
          <Text style={styles.linkText}>{busy ? 'Turning off…' : 'Turn off in this browser'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};

export default WebPushCard;

const makeStyles = (t: Palette) =>
  StyleSheet.create({
    card: {
      ...glassSurface(t),
      padding: space.xl,
      marginHorizontal: space.xl,
      marginTop: space.lg,
      gap: space.sm,
    },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    title: { ...type.bodyStrong, color: t.text },
    body: { ...type.small, color: t.textSoft, lineHeight: 19 },
    hint: { ...type.caption, color: t.textSoft, lineHeight: 17, backgroundColor: t.fillSoft, padding: space.md, borderRadius: radius.md },
    note: { ...type.caption, color: t.warn },
    button: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.sm,
      backgroundColor: t.brand,
      paddingVertical: space.md,
      borderRadius: radius.md,
      marginTop: space.sm,
    },
    buttonHover: { opacity: 0.9 },
    buttonText: { ...type.bodyStrong, color: t.onBrand },
    disabled: { opacity: 0.6 },
    link: { alignSelf: 'flex-start', paddingVertical: space.xs, paddingHorizontal: space.sm, borderRadius: radius.sm },
    linkHover: { backgroundColor: t.fillSoft },
    linkText: { ...type.label, color: t.textSoft },
  });
