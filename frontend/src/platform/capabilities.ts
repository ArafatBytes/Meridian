/**
 * What this platform can do, for screens that must label or hide a feature
 * rather than offer a button that can't work. Native: everything the app
 * already uses. Web: see `capabilities.web.ts`.
 */
export const capabilities = {
  /** Work continues with the app closed: geofences, Journey Guardian tracking. */
  backgroundTasks: true,
  /** Always-on voice SOS (hot word while the app is in the background). */
  backgroundVoice: true,
  /** Shake to trigger SOS. */
  shake: true,
  /** Read the phone's address book. */
  deviceContacts: true,
  haptics: true,
  battery: true,
  /** Native push through Expo. */
  expoPush: true,
} as const;

export type Capabilities = { [K in keyof typeof capabilities]: boolean };

