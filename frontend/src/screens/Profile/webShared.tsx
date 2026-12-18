/**
 * Small pieces the Profile screens share on the web build.
 *
 * ## Embedded mode
 *
 * On desktop, ProfileScreen is a settings page: the section list on the left
 * and the chosen section on the right. The section screens are the same
 * components the phone pushes, so they need to know when they are sitting in
 * a pane: no back arrow (there is nothing to go back to), no header (the pane
 * draws the title), a see-through background, and "go to another section"
 * switches the pane instead of pushing a route. `EmbeddedContext` carries that.
 * On native and on phone-width web it is never provided, so nothing changes.
 */
import React, { createContext, useContext } from 'react';
import { Platform, ViewStyle } from 'react-native';
import * as Clipboard from 'expo-clipboard';

import { CONTENT_MAX, useIsWide } from '../../platform/responsive';

export type SectionKey =
  | 'EditProfile'
  | 'EmergencyContacts'
  | 'SmsSafetyNet'
  | 'SOSHistory'
  | 'SOSHotWords';

export interface EmbeddedValue {
  embedded: boolean;
  /** Switch the right-hand pane to another section. */
  openSection?: (key: SectionKey) => void;
}

export const EmbeddedContext = createContext<EmbeddedValue>({ embedded: false });

export const useEmbedded = (): EmbeddedValue => useContext(EmbeddedContext);

/**
 * Width limit for a pushed screen's body on a wide web screen, so forms don't
 * run across a monitor. Empty on phone width and native: today's layout.
 */
export function useBodyWidth(max: keyof typeof CONTENT_MAX = 'form'): ViewStyle | undefined {
  const wide = useIsWide();
  const { embedded } = useEmbedded();
  if (!wide) return undefined;
  // In the desktop Profile pane the body hangs from the pane's title on the
  // left, a little wider than a lone form, rather than floating in the middle.
  if (embedded) return { width: '100%', maxWidth: Math.max(CONTENT_MAX[max], 720), alignSelf: 'flex-start' };
  return { width: '100%', maxWidth: CONTENT_MAX[max], alignSelf: 'center' };
}

/** Copy text to the clipboard. Resolves false if the browser refused. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await Clipboard.setStringAsync(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Web Share needs a secure page and a browser that has it (phones, mostly).
 * Always false on native, which uses the system `Share` instead.
 */
export function canWebShare(): boolean {
  return (
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    typeof (navigator as any).share === 'function'
  );
}

/** Open the browser's share sheet. Resolves false if the user closed it. */
export async function webShare(text: string): Promise<boolean> {
  try {
    await (navigator as any).share({ text });
    return true;
  } catch {
    return false;
  }
}
