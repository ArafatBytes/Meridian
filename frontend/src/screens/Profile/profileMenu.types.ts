/**
 * Shapes shared by the web Profile menu (`ProfileMenu.web.tsx`) and its native
 * stub (`ProfileMenu.tsx`). In their own file because each of those two would
 * otherwise import the other's types, and on web `./ProfileMenu` resolves to the
 * web file itself.
 */
import type React from 'react';
import type { Ionicons } from '@expo/vector-icons';

export interface ProfileMenuItem {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  hint?: string;
  /** Desktop: the section showing in the pane next to the menu. */
  selected?: boolean;
  /** Opens a page of its own rather than the pane: gets the outward arrow. */
  opensPage?: boolean;
  onPress: () => void;
}

export interface ProfileMenuGroup {
  title: string;
  /** One line under the group's heading. Shown in the `grid` layout only. */
  sub?: string;
  items: ProfileMenuItem[];
}

export interface ProfileMenuUser {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  avatar_url?: string | null;
}

export interface ProfileMenuProps {
  user: ProfileMenuUser | null | undefined;
  groups: ProfileMenuGroup[];
  /** The theme control, drawn inside the Appearance card. */
  appearance: React.ReactNode;
  /** `rail`: one narrow column beside the desktop pane. `grid`: the tablet page. */
  layout: 'rail' | 'grid';
  version: string;
}
