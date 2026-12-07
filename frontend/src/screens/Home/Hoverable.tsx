/**
 * A pressable card for the web build: lifts and gains an edge on hover, shows
 * the browser's focus ring for keyboard users. On native it is a plain
 * `Pressable` that does nothing extra (`hovered` is never true there).
 */
import React from 'react';
import { Pressable, StyleProp, ViewStyle } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';

interface Props {
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  /** Corner radius, so the hover edge follows the card. */
  radius?: number;
  disabled?: boolean;
  children: React.ReactNode;
}

export const Hoverable: React.FC<Props> = ({
  onPress,
  accessibilityLabel,
  style,
  radius = 20,
  disabled,
  children,
}) => {
  const { t } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={(state: any) => [
        {
          borderRadius: radius,
          transitionProperty: 'transform, box-shadow',
          transitionDuration: '140ms',
        } as ViewStyle,
        state.hovered && !disabled
          ? ({
              transform: [{ translateY: -2 }],
              boxShadow: [{ offsetX: 0, offsetY: 10, blurRadius: 26, color: t.shadow }],
            } as ViewStyle)
          : null,
        state.pressed ? { opacity: 0.92 } : null,
        style,
      ]}
    >
      {children}
    </Pressable>
  );
};
