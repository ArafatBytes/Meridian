/**
 * expo-blur on the web writes `backdrop-filter` into the style it hands to
 * react-native-web, which drops the `-webkit-` twin, and WebKit (Safari, every
 * iOS browser) before 18 only honours the prefixed property. The result is a
 * glass bar with no blur there: list text shows straight through. After every
 * render this has expo-blur write `-webkit-backdrop-filter` onto the element.
 */
import React, { useLayoutEffect, useRef } from 'react';
import { BlurView } from 'expo-blur';

export const AppBlurView = React.forwardRef<any, React.ComponentProps<typeof BlurView>>((props, forwarded) => {
  const local = useRef<any>(null);
  // The ref is expo-blur's handle, not the DOM node. Its setNativeProps writes the
  // prefixed property (and the unprefixed one) straight onto the element.
  useLayoutEffect(() => {
    local.current?.setNativeProps?.({});
  });
  // createElement, not JSX: callers already take their props from useBlurProps().
  return React.createElement(BlurView, {
    ...props,
    ref: (node: any) => {
      local.current = node;
      if (typeof forwarded === 'function') forwarded(node);
      else if (forwarded) (forwarded as any).current = node;
    },
  });
});
