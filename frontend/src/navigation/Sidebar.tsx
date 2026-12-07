/**
 * The web sidebar: replaces the floating tab bar at tablet width and up.
 *
 * Rendered by `MainNavigator` as the tab navigator's `tabBar`, pinned to the
 * left edge (the scenes are pushed right by `sceneContainerStyle`). It never
 * runs on native, where `useIsWide()` is always false.
 *
 * Tablet: 84 px, icon over a small caption. Desktop: 248 px, brand mark on top,
 * labelled rows, the SOS button and the theme switch at the bottom.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';

import { useTheme } from '../theme/ThemeProvider';
import { ThemeToggle } from '../components/motion';
import { SIDEBAR_WIDTH, useIsDesktop } from '../platform/responsive';
import { useSosController } from '../features/guardian/GuardianProvider';

// @ts-ignore - generated types fight `style` in this RN version
const Grad = LinearGradient as any;

// Sets a native tooltip on web; icon-only items need one.
const withTitle = (title: string, tabIndex?: number, showTitle = true) => (el: any) => {
  if (!el || typeof el.setAttribute !== 'function') return;
  if (showTitle) el.setAttribute('title', title);
  // The sidebar comes after the screen in the DOM, so Tab would reach it last.
  // Positive indexes put it first, where it sits on screen. react-native-web
  // does not pass `tabIndex` through, hence the attribute.
  if (tabIndex !== undefined) el.setAttribute('tabindex', String(tabIndex));
};

export const Sidebar: React.FC<BottomTabBarProps> = ({ state, descriptors, navigation }) => {
  const { t, g, type, space, radius } = useTheme();
  const desktop = useIsDesktop();
  const sos = useSosController();
  const width = desktop ? SIDEBAR_WIDTH.desktop : SIDEBAR_WIDTH.tablet;

  return (
    <View
      accessibilityRole={'navigation' as any}
      accessibilityLabel="Main"
      style={[
        styles.wrap,
        {
          width,
          backgroundColor: t.surface,
          borderRightColor: t.line,
          paddingHorizontal: desktop ? space.lg : space.sm,
          paddingTop: space.xl,
          paddingBottom: space.lg,
        },
      ]}
    >
      <View style={[styles.brand, desktop ? styles.brandRow : styles.brandCol]}>
        <Grad
          colors={g.aurora}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.mark, { borderRadius: radius.md }]}
        >
          <Ionicons name="shield-checkmark" size={20} color="#FFFFFF" />
        </Grad>
        {desktop ? (
          <Text style={[type.heading, { color: t.text, marginLeft: space.md }]}>Meridian</Text>
        ) : null}
      </View>

      <View style={{ marginTop: space.xl, gap: space.xs }}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const focused = state.index === index;
          const label = typeof options.tabBarLabel === 'string' ? options.tabBarLabel : route.name;
          const color = focused ? t.onBrand : t.textSoft;
          return (
            <Pressable
              key={route.key}
              ref={withTitle(label, index + 1, !desktop) as any}
              accessibilityRole="link"
              accessibilityLabel={label}
              accessibilityState={{ selected: focused }}
              onPress={() => {
                const event = navigation.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                // A tab press on the current tab pops its stack, which the
                // navigators handle from the event above.
                if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
              }}
              style={(s: any) => [
                desktop ? styles.itemRow : styles.itemCol,
                {
                  borderRadius: radius.md,
                  backgroundColor: focused ? 'transparent' : s.hovered ? t.fillSoft : 'transparent',
                },
              ]}
            >
              {focused ? (
                <Grad
                  colors={g.aurora}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[StyleSheet.absoluteFill, { borderRadius: radius.md }]}
                />
              ) : null}
              {options.tabBarIcon?.({ focused, color, size: 22 })}
              <Text
                numberOfLines={1}
                style={[
                  desktop ? type.label : type.caption,
                  { color },
                  desktop ? { marginLeft: space.md } : { marginTop: 4 },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.spacer} />

      <Pressable
        ref={withTitle('Send an SOS', state.routes.length + 1, !desktop) as any}
        accessibilityRole="button"
        accessibilityLabel="Send an SOS"
        onPress={() => sos.start('button')}
        style={(s: any) => [
          desktop ? styles.sosRow : styles.sosCol,
          { borderRadius: radius.md, opacity: s.pressed ? 0.85 : 1 },
          {
            boxShadow: [
              {
                offsetX: 0,
                offsetY: s.hovered ? 10 : 6,
                blurRadius: s.hovered ? 24 : 16,
                color: 'rgba(225, 29, 72, 0.40)',
              },
            ],
          },
        ]}
      >
        <Grad
          colors={g.alarm}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: radius.md }]}
        />
        <Ionicons name="alert-circle" size={desktop ? 22 : 24} color="#FFFFFF" />
        {desktop ? (
          <View style={{ marginLeft: space.md }}>
            <Text style={[type.bodyStrong, styles.onAlarm]}>SOS Emergency</Text>
            <Text style={[type.caption, styles.onAlarm, { opacity: 0.85 }]}>Alert your contacts</Text>
          </View>
        ) : (
          <Text style={[type.caption, styles.onAlarm, { marginTop: 2 }]}>SOS</Text>
        )}
      </Pressable>

      <View
        style={[
          desktop ? styles.themeRow : styles.themeCol,
          { marginTop: space.lg },
        ]}
      >
        {desktop ? (
          <Text style={[type.small, { color: t.textSoft }]}>Appearance</Text>
        ) : null}
        <ThemeToggle size={38} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRightWidth: StyleSheet.hairlineWidth * 2,
    zIndex: 5,
  },
  brand: { minHeight: 40 },
  brandRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 6 },
  brandCol: { alignItems: 'center' },
  mark: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    paddingHorizontal: 12,
    overflow: 'hidden',
  },
  itemCol: { alignItems: 'center', justifyContent: 'center', height: 62, overflow: 'hidden' },
  spacer: { flex: 1 },
  sosRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 56,
    paddingHorizontal: 14,
  },
  sosCol: { alignItems: 'center', justifyContent: 'center', height: 62 },
  onAlarm: { color: '#FFFFFF' },
  themeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  themeCol: { alignItems: 'center' },
});

export default Sidebar;
