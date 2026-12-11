/**
 * Responsive layout for the web build.
 *
 * The redesign is web-only (decision, 7 Dec 2026): the Android app keeps its
 * phone layout exactly as it is. So on native every hook here reports `phone`,
 * whatever the screen size, and code written as
 *
 *     const wide = useIsWide();
 *     return wide ? <TwoPane .../> : <ExistingPhoneLayout />;
 *
 * can never change what Android renders. On web the browser width decides.
 *
 * Breakpoints: phone < 640 px <= tablet < 1024 px <= desktop.
 */
import React from 'react';
import { Platform, StyleProp, View, ViewStyle, useWindowDimensions } from 'react-native';

export const isWeb = Platform.OS === 'web';

export const BREAKPOINTS = { tablet: 640, desktop: 1024 } as const;

/**
 * Space the page reserves for the web sidebar on tablet and desktop. Content
 * starts after it.
 *
 * The sidebar floats 12 px from the edge and is 72 px wide while collapsed, so
 * 12 + 72 + 12. When the pointer is over it, it widens **over** the page
 * instead of pushing it, so this does not change (see `Sidebar.web.tsx`).
 */
export const SIDEBAR_WIDTH = { tablet: 96, desktop: 96 } as const;

/** Readable widths for centred content on wide screens. */
export const CONTENT_MAX = { form: 560, page: 1120, wide: 1360 } as const;

export type Breakpoint = 'phone' | 'tablet' | 'desktop';

export function breakpointFor(width: number): Breakpoint {
  if (width >= BREAKPOINTS.desktop) return 'desktop';
  if (width >= BREAKPOINTS.tablet) return 'tablet';
  return 'phone';
}

/** `phone` on native, always. On web, from the window width. */
export function useBreakpoint(): Breakpoint {
  const { width } = useWindowDimensions();
  return isWeb ? breakpointFor(width) : 'phone';
}

/** True on web at tablet width and up: use the wide layout. Always false on native. */
export function useIsWide(): boolean {
  return useBreakpoint() !== 'phone';
}

/** True on web at desktop width and up. Always false on native. */
export function useIsDesktop(): boolean {
  return useBreakpoint() === 'desktop';
}

/**
 * Centres its children with a maximum width on wide web screens, so lines and
 * cards don't stretch across a monitor. On phone widths and native it is a
 * plain pass-through `View` with the given style.
 */
export const ContentWidth: React.FC<{
  max?: keyof typeof CONTENT_MAX | number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({ max = 'page', style, children }) => {
  const wide = useIsWide();
  const maxWidth = typeof max === 'number' ? max : CONTENT_MAX[max];
  return (
    <View style={[wide && { width: '100%', maxWidth, alignSelf: 'center' }, style]}>
      {children}
    </View>
  );
};
