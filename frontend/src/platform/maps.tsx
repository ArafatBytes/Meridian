/**
 * The one import for the map. On Android and iOS this is `react-native-maps`
 * untouched; on the web Metro picks `maps.web.tsx`, a Leaflet implementation of
 * the subset of the API this app uses. Never import `react-native-maps`
 * directly for values, or the web bundle pulls in a native-only module.
 */
export { default } from 'react-native-maps';
export * from 'react-native-maps';
