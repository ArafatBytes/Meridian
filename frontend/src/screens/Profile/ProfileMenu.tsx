/**
 * Native stub. The redesigned Profile menu is web-only (`ProfileMenu.web.tsx`)
 * and ProfileScreen only renders it on wide web screens, which Android never
 * is. This file keeps the import resolving without DOM code in the native bundle.
 */
import React from 'react';
import type { ProfileMenuProps } from './profileMenu.types';

export const ProfileMenu: React.FC<ProfileMenuProps> = () => null;

/** On web, fades a newly chosen section into the pane. Native: a pass-through. */
export const PaneReveal: React.FC<{ children: React.ReactNode }> = ({ children }) => <>{children}</>;

export default ProfileMenu;
