/**
 * Where the Android app is, for "this needs the Android app" notes on web.
 *
 * The APK itself, served by the backend server (Caddy, /opt/meridian/downloads
 * on Contabo). Replacing that file publishes a new build at the same address.
 */
export const ANDROID_APP_URL = 'https://meridian-backend.duckdns.org/download/meridian.apk';
