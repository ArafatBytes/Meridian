/**
 * Web version of `secureStore.ts`.
 *
 * A browser has no keystore. Values go to `localStorage`, the same place
 * supabase-js keeps the session on web, so this holds nothing the browser
 * doesn't already have. Keys are prefixed so a sign-out can't clear another
 * app's data on the same origin. Storage can be unavailable (private mode,
 * blocked cookies), so every call fails soft: a read returns null, a write is
 * dropped, and the app falls back to fetching from Supabase.
 */
const PREFIX = 'meridian.secure.';

function store(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export async function getItemAsync(key: string): Promise<string | null> {
  try {
    return store()?.getItem(PREFIX + key) ?? null;
  } catch {
    return null;
  }
}

export async function setItemAsync(key: string, value: string): Promise<void> {
  try {
    store()?.setItem(PREFIX + key, value);
  } catch {
    // Quota or disabled storage: the value is a cache, so losing it is safe.
  }
}

export async function deleteItemAsync(key: string): Promise<void> {
  try {
    store()?.removeItem(PREFIX + key);
  } catch {
    // Nothing to clear.
  }
}
