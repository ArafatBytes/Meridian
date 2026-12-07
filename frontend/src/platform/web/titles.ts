/** Document titles per screen, for the browser tab and history. */
const TITLES: Record<string, string> = {
  Login: 'Log in',
  Register: 'Create account',
  Home: 'Home',
  // Tab names, before a tab's own stack has reported its screen.
  Map: 'Map',
  Reports: 'Reports',
  Profile: 'Profile',
  MapView: 'Map',
  News: 'News',
  Journey: 'Journey',
  MyReports: 'Reports',
  AddReport: 'New report',
  ReportDetails: 'Report',
  GdDraft: 'General Diary draft',
  GdProfile: 'General Diary details',
  ProfileView: 'Profile',
  EditProfile: 'Edit profile',
  EmergencyContacts: 'Emergency contacts',
  SOSHotWords: 'SOS hot words',
  SOSHistory: 'SOS history',
  AlertPreferences: 'Alert preferences',
  Guardian: 'Guardian',
  SystemStatus: 'System status',
  SmsSafetyNet: 'SMS Safety Net',
};

export function titleForRoute(name?: string): string {
  const page = name ? TITLES[name] : undefined;
  return page ? `${page} · Meridian` : 'Meridian';
}
