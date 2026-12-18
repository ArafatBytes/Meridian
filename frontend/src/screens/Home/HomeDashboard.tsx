/**
 * Native stub. The dashboard is web-only (`HomeDashboard.web.tsx`): HomeScreen
 * only renders it when `useBreakpoint()` is not `phone`, which is never the case
 * on Android. This file exists so the import resolves on native without pulling
 * DOM code into the Android bundle.
 */
import type React from 'react';
import type { HomeDashboardProps } from './dashboard';

export const HomeDashboard: React.FC<HomeDashboardProps> = () => null;

export default HomeDashboard;
