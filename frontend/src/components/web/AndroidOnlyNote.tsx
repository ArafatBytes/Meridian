/**
 * The one way the web app says "this part needs the Android app".
 *
 * Used wherever a feature can't run in a browser (background geofences, Journey
 * Guardian tracking with the tab closed, always-on voice SOS, shake). Never a
 * dead button and never a silent gap: one sentence on why, and a link to the
 * APK. Renders nothing on native, so a shared screen can include it
 * unconditionally.
 */
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { ANDROID_APP_URL } from '../../platform/links';
import { useTheme } from '../../theme/ThemeProvider';
import { fontFamily } from '../../theme/type';

export interface AndroidOnlyNoteProps {
  /** What needs the app, e.g. "Risk zone alerts with the tab closed". */
  feature: string;
  /** Optional second sentence, e.g. what still works on the web. */
  detail?: string;
  compact?: boolean;
}

export const AndroidOnlyNote: React.FC<AndroidOnlyNoteProps> = ({ feature, detail, compact }) => {
  const { t } = useTheme();
  if (Platform.OS !== 'web') return null;
  return (
    <View
      role="note"
      style={[
        styles.box,
        compact && styles.compact,
        { backgroundColor: t.fillSoft, borderColor: t.lineSoft },
      ]}
    >
      <Ionicons name="phone-portrait-outline" size={compact ? 16 : 18} color={t.brand} />
      <View style={styles.body}>
        <Text style={[styles.title, { color: t.text }]}>
          {feature} needs the Android app.
        </Text>
        {detail ? <Text style={[styles.detail, { color: t.textSoft }]}>{detail}</Text> : null}
        <Pressable
          accessibilityRole="link"
          onPress={() => Linking.openURL(ANDROID_APP_URL)}
          style={({ hovered }: any) => [hovered && { opacity: 0.75 }]}
        >
          <Text style={[styles.link, { color: t.brand }]}>Get the Android app</Text>
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'flex-start',
  },
  compact: { padding: 10, gap: 8 },
  body: { flex: 1, gap: 4 },
  title: { fontFamily: fontFamily.bodySemi, fontSize: 14, lineHeight: 20 },
  detail: { fontFamily: fontFamily.body, fontSize: 13, lineHeight: 19 },
  link: { fontFamily: fontFamily.bodySemi, fontSize: 13, marginTop: 2 },
});

export default AndroidOnlyNote;
