/**
 * The emergency contact list, in one place, readable with no network. B18 / B20.
 *
 * ## Why this file exists
 *
 * The list was fetched inline by `EmergencyContactsScreen` and by nothing else,
 * which was fine while the only thing that needed it was the screen that
 * displays it. The SMS fallback changes that: the moment the app has to raise
 * an alarm without a server, it needs phone numbers, and the one copy of them
 * was behind a Supabase call that by definition cannot run.
 *
 * So: one loader, network-first, cache-second, and the cache is written as a
 * side effect of every successful load rather than by a separate "sync" nobody
 * remembers to call.
 *
 * ## The ordering is not cosmetic
 *
 * `created_at` descending is what the screen has always used, and it is kept
 * here so that the first contact in an SMS is the first contact on the screen.
 * A fallback that silently texts a different person from the one at the top of
 * the list the user curated would be a small betrayal of a carefully-made
 * decision.
 */
import { supabase } from '../../lib/supabase';
import { CacheKey, MaxAge, readSnapshot, saveSnapshot, type Snapshot } from '../offline/cache';
import type { EmergencyContact } from '../../types';

/** Where a list came from, so a screen can say so. */
export type ContactsSource =
  | { kind: 'live' }
  /** From disk. `savedAt` is for putting an age on screen. */
  | { kind: 'cached'; savedAt: number }
  /** No network and nothing recent saved. */
  | { kind: 'unavailable' };

export interface ContactsResult {
  contacts: EmergencyContact[];
  source: ContactsSource;
}

/**
 * Fetch from Supabase and refresh the cache. Throws on failure.
 *
 * Kept separate from `loadContacts` so the screen that *edits* contacts can
 * demand live data — showing a cached list on a screen whose next action is
 * "delete this one" would let somebody try to delete a row that no longer
 * exists, or miss one that does.
 */
export async function fetchContacts(userId: string): Promise<EmergencyContact[]> {
  const { data, error } = await supabase
    .from('emergency_contacts')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw error;

  const contacts = (data ?? []) as EmergencyContact[];
  // Fire-and-forget: a failed cache write must not fail a load that worked.
  void saveSnapshot(CacheKey.emergencyContacts, contacts);
  return contacts;
}

/**
 * The list, by whatever means. Never throws.
 *
 * Network first even when the store says offline, because `reachability` is a
 * cached verdict about the last probe and this is the one call in the app where
 * being wrong is expensive. If it works, it works; if it does not, the cache is
 * already there.
 */
export async function loadContacts(userId: string): Promise<ContactsResult> {
  try {
    return { contacts: await fetchContacts(userId), source: { kind: 'live' } };
  } catch {
    const snapshot = await readSnapshot<EmergencyContact[]>(
      CacheKey.emergencyContacts,
      MaxAge.emergencyContacts,
    );
    if (snapshot && snapshot.value.length > 0) {
      return { contacts: snapshot.value, source: { kind: 'cached', savedAt: snapshot.savedAt } };
    }
    return { contacts: [], source: { kind: 'unavailable' } };
  }
}

/**
 * The cached list alone, for the SMS fallback.
 *
 * Does not touch the network: the caller is already in a failure path, and
 * waiting on a second request that is about to time out is time a person
 * raising an alarm does not have.
 */
export async function cachedContacts(): Promise<Snapshot<EmergencyContact[]> | null> {
  return readSnapshot<EmergencyContact[]>(
    CacheKey.emergencyContacts,
    MaxAge.emergencyContacts,
  );
}
