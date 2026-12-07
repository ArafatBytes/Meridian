/**
 * Web version of `capabilities.ts`. A browser can't run anything once the tab
 * is closed, and has no shake sensor API worth relying on or address book.
 * `deviceContacts` is true only where Chrome's Contact Picker exists (Android).
 */
import type { Capabilities } from './capabilities';

const hasContactPicker =
  typeof navigator !== 'undefined' && 'contacts' in navigator && 'ContactsManager' in globalThis;

export const capabilities: Capabilities = {
  backgroundTasks: false,
  backgroundVoice: false,
  shake: false,
  deviceContacts: hasContactPicker,
  haptics: false,
  battery: false,
  expoPush: false,
};

