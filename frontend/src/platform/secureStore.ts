/**
 * Small secrets (the API access token, the cached user) on the device.
 *
 * Native: the OS keystore through `expo-secure-store`. The web build resolves
 * `secureStore.web.ts` instead, because `expo-secure-store` has no web
 * implementation and throws on the first call. Import from here, never from
 * `expo-secure-store` directly.
 */
export { getItemAsync, setItemAsync, deleteItemAsync } from 'expo-secure-store';
