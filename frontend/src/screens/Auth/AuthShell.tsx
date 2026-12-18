/**
 * The frame around the Login and Register forms.
 *
 * * Phone (and all of native): the original layout, unchanged. A centred brand
 *   block, the form on one pane of glass, the footer link underneath.
 * * Tablet: the same, with the form card held to a readable width.
 * * Desktop: a split screen. The Aurora brand panel with the value proposition on
 *   the left, the form on a plain card on the right.
 */
import React from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MeridianMark } from '../../components/MeridianMark';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../../theme/ThemeProvider';
import { Aurora, Glass, Reveal, ThemeToggle } from '../../components/motion';
import { isWeb, useBreakpoint } from '../../platform/responsive';
import { ANDROID_APP_URL } from '../../platform/links';


/**
 * Input props that only matter in a browser: autofill hints for password
 * managers and Enter-to-continue. Native keeps its existing keyboard behaviour.
 */
export const webInput = <T extends object>(props: T): T | Record<string, never> =>
  isWeb ? props : {};

const FEATURES: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string }[] = [
  {
    icon: 'alert-circle',
    title: 'One-tap SOS',
    body: 'Send your location to your emergency contacts by email and SMS.',
  },
  {
    icon: 'map',
    title: 'Live risk map',
    body: 'See community reports and local safety news on the streets around you.',
  },
  {
    icon: 'shield-checkmark',
    title: 'Journey check-ins',
    body: 'Start a journey and your people are told if you do not check in.',
  },
];

interface Props {
  title: string;
  subtitle: string;
  /** The fields and the submit button. */
  children: React.ReactNode;
  /** The "have an account?" link row. */
  footer: React.ReactNode;
}

const BrandMark: React.FC<{ size: number }> = ({ size }) => {
  const { radius } = useTheme();
  return <MeridianMark size={size} radius={size > 48 ? radius.card : radius.md} />;
};

/** Web only: a quiet link to the APK under the form. */
const GetAndroidApp: React.FC = () => {
  const { t, type, space } = useTheme();
  if (!isWeb) return null;
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => Linking.openURL(ANDROID_APP_URL)}
      style={[styles.row, { marginTop: space.lg, justifyContent: 'center' }]}
    >
      <Ionicons name="logo-android" size={16} color={t.brandStrong} />
      <Text style={[type.small, { color: t.brandStrong, marginLeft: 6 }]}>Get the Android app</Text>
    </Pressable>
  );
};

export const AuthShell: React.FC<Props> = ({ title, subtitle, children, footer }) => {
  const { t, type, space, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const breakpoint = useBreakpoint();

  if (breakpoint === 'desktop') {
    return (
      <View style={[styles.fill, styles.split, { backgroundColor: t.bg }]}>
        {/* Aurora fills its parent (absolute), so it needs a sized wrapper. */}
        <View style={styles.brandPanel}>
        <Aurora intensity="vivid">
          <View style={[styles.brandInner, { padding: 56 }]}>
            <Reveal index={0}>
              <View style={styles.row}>
                <BrandMark size={44} />
                <Text style={[type.title, { color: t.text, marginLeft: space.md }]}>Meridian</Text>
              </View>
            </Reveal>

            <View style={styles.pitch}>
              <Reveal index={1}>
                <Text style={[type.hero, styles.headline, { color: t.text }]}>
                  Get where you are going, and get home safe.
                </Text>
                <Text style={[type.body, { color: t.textSoft, marginTop: space.md, maxWidth: 460 }]}>
                  Meridian is a safety companion for getting around: it shows where trouble is,
                  and tells your people when you need them.
                </Text>
              </Reveal>

              <View style={{ marginTop: space.xxl, gap: space.md, maxWidth: 480 }}>
                {FEATURES.map((f, i) => (
                  <Reveal key={f.title} index={2 + i}>
                    <Glass padding={space.lg} radius={radius.card} blur>
                      <View style={styles.row}>
                        <View
                          style={[
                            styles.featureIcon,
                            { backgroundColor: t.brandSoft, borderRadius: radius.md },
                          ]}
                        >
                          <Ionicons name={f.icon} size={20} color={t.brandStrong} />
                        </View>
                        <View style={{ flex: 1, marginLeft: space.md }}>
                          <Text style={[type.bodyStrong, { color: t.text }]}>{f.title}</Text>
                          <Text style={[type.small, { color: t.textSoft, marginTop: 2 }]}>
                            {f.body}
                          </Text>
                        </View>
                      </View>
                    </Glass>
                  </Reveal>
                ))}
              </View>
            </View>
          </View>
        </Aurora>
        </View>

        <View style={[styles.formPanel, { backgroundColor: t.bg }]}>
          <View style={[styles.toggle, { top: space.lg, right: space.xl }]}>
            <ThemeToggle size={38} />
          </View>
          <ScrollView
            contentContainerStyle={styles.formScroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Reveal index={1}>
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: t.surface,
                    borderColor: t.line,
                    borderRadius: radius.sheet,
                    padding: space.xl + 8,
                    boxShadow: [{ offsetX: 0, offsetY: 16, blurRadius: 40, color: t.shadow }],
                  },
                ]}
              >
                <Text style={[type.title, { color: t.text }]}>{title}</Text>
                <Text style={[type.body, { color: t.textSoft, marginTop: space.xs, marginBottom: space.xl }]}>
                  {subtitle}
                </Text>
                {children}
              </View>
            </Reveal>
            <Reveal index={2}>
              <View style={{ marginTop: space.xl, alignItems: 'center' }}>{footer}</View>
              <GetAndroidApp />
            </Reveal>
          </ScrollView>
        </View>
      </View>
    );
  }

  // Phone and tablet. On tablet the content column is held to 480 px.
  const tablet = breakpoint === 'tablet';
  return (
    <Aurora intensity="vivid" style={styles.fill}>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {/* Absolute so it does not take part in the centred layout below. */}
        <View style={[styles.toggle, { top: insets.top + space.sm, right: space.lg }]}>
          <ThemeToggle size={38} />
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            {
              padding: space.lg,
              paddingTop: insets.top + space.huge,
              paddingBottom: insets.bottom + space.xl,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={tablet ? styles.tabletColumn : null}>
            <Reveal index={0} from="scale">
              <View style={[styles.brand, { marginBottom: space.xl }]}>
                <BrandMark size={60} />
                <Text style={[type.hero, { color: t.text, marginTop: space.lg }]}>{title}</Text>
                <Text style={[type.body, { color: t.textSoft, marginTop: space.xs }]}>
                  {subtitle}
                </Text>
              </View>
            </Reveal>

            <Reveal index={1}>
              <Glass padding={space.lg} radius={radius.sheet} elevated>
                {children}
              </Glass>
            </Reveal>

            <Reveal index={2}>
              <View style={{ marginTop: space.xl, alignItems: 'center' }}>{footer}</View>
              <GetAndroidApp />
            </Reveal>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Aurora>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  split: { flexDirection: 'row' },
  row: { flexDirection: 'row', alignItems: 'center' },
  toggle: { position: 'absolute', zIndex: 2 },
  scrollContent: { flexGrow: 1, justifyContent: 'center' },
  tabletColumn: { width: '100%', maxWidth: 480, alignSelf: 'center' },
  brand: { alignItems: 'center' },
  brandPanel: { flex: 1.15 },
  brandInner: { flex: 1, justifyContent: 'space-between' },
  pitch: { flex: 1, justifyContent: 'center', paddingVertical: 32 },
  headline: { maxWidth: 520 },
  featureIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  formPanel: { flex: 1, minWidth: 480 },
  formScroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
  card: { width: '100%', maxWidth: 460, borderWidth: StyleSheet.hairlineWidth * 2 },
});

export default AuthShell;
