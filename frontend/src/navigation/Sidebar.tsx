/**
 * Native stub. The sidebar is web-only (`Sidebar.web.tsx`): `MainNavigator`
 * only renders it when the breakpoint is not `phone`, which is never the case
 * on native, where the floating `TabBar` is used instead. This file exists so
 * the import resolves on native without pulling DOM code into the Android
 * bundle.
 */
import type React from 'react';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';

export const Sidebar: React.FC<BottomTabBarProps> = () => null;

export default Sidebar;
