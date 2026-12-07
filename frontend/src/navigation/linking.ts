/**
 * URLs for every screen, web only. Native builds pass no `linking` at all.
 *
 *   /login  /register
 *   /  (Home)
 *   /map  /map/news  /map/journey
 *   /reports  /reports/new  /reports/:reportId  /reports/:reportId/gd  /reports/gd-profile
 *   /profile  /profile/edit  /profile/contacts  /profile/hot-words  /profile/sos-history
 *   /profile/alerts  /profile/guardian  /profile/status  /profile/sms
 *
 * Unknown paths fall through to the initial screen (Home, or Login when signed out).
 */
import { getStateFromPath, type LinkingOptions } from '@react-navigation/native';
import { isWeb } from '../platform/responsive';

export const linkingConfig = {
  screens: {
    Auth: { screens: { Login: 'login', Register: 'register' } },
    Main: {
      screens: {
        Home: '',
        Map: {
          path: 'map',
          // A deep link to a pushed screen also puts the stack's root under it,
          // so the back arrow has somewhere to go.
          initialRouteName: 'MapView',
          screens: { MapView: '', News: 'news', Journey: 'journey' } },
        Reports: {
          path: 'reports',
          initialRouteName: 'MyReports',
          screens: {
            MyReports: '',
            AddReport: 'new',
            GdProfile: 'gd-profile',
            GdDraft: ':reportId/gd',
            ReportDetails: ':reportId',
          },
        },
        Profile: {
          path: 'profile',
          initialRouteName: 'ProfileView',
          screens: {
            ProfileView: '',
            EditProfile: 'edit',
            EmergencyContacts: 'contacts',
            SOSHotWords: 'hot-words',
            SOSHistory: 'sos-history',
            AlertPreferences: 'alerts',
            Guardian: 'guardian',
            SystemStatus: 'status',
            SmsSafetyNet: 'sms',
          },
        },
      },
    },
  },
};

export const linking: LinkingOptions<any> | undefined = isWeb
  ? { prefixes: [], config: linkingConfig as any }
  : undefined;

// A signed-out visitor who opens /reports/42 lands on Login (the Main screens
// are not mounted yet). The path is remembered here so we can go there after login.
let pendingPath: string | null = null;
if (isWeb && typeof window !== 'undefined') {
  const path = window.location.pathname + window.location.search;
  const state = getStateFromPath(path, linkingConfig as any);
  if (state?.routes?.[0]?.name === 'Main' && window.location.pathname !== '/') {
    pendingPath = path;
  }
}

/** The deep link to open once the user is signed in, once. */
export function takePendingState() {
  if (!pendingPath) return undefined;
  const state = getStateFromPath(pendingPath, linkingConfig as any);
  pendingPath = null;
  return state;
}
