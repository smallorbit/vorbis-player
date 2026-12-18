/**
 * Spotify slice of the logout data-purge contract (#1704).
 * Callable from `services/spotify/auth` without importing provider modules.
 */

import {
  PROVIDER_PURGE_LOCAL_STORAGE_KEYS,
  SPOTIFY_PROCESSED_CODE_SESSION_KEY,
} from '@/constants/providerPurge';
import { STORAGE_KEYS } from '@/constants/storage';
import {
  readLocalStorageRaw,
  removeLocalStorageKey,
  writeLocalStorageJson,
} from '@/utils/persistedStorage';
import { logCaughtError } from '@/utils/logCaughtError';
import { clearLikedCountSnapshot } from '@/services/cache/likedCountSnapshot';
import {
  clearProviderData,
  removeMeta,
  SPOTIFY_SYNC_META_KEYS,
} from '@/services/cache/libraryCache';
import { clearSessionIfContainsProvider } from '@/services/sessionPersistence';
import { clearAllSpotifyInMemoryCaches } from '@/services/spotify/cache';
import { purgeRuntimeCaches } from '@/services/serviceWorkerCaches';

/** Keep only non-Spotify entries in the recently played collections list. */
function purgeSpotifyRecentlyPlayed(): void {
  const key = STORAGE_KEYS.RECENTLY_PLAYED;
  const raw = readLocalStorageRaw(key);
  if (raw == null) return;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      removeLocalStorageKey(key);
      return;
    }
    const kept = parsed.filter((entry: unknown) => {
      const ref = (entry as { ref?: { provider?: unknown } } | null)?.ref;
      return ref?.provider !== 'spotify';
    });
    if (kept.length === parsed.length) return;
    if (kept.length === 0) removeLocalStorageKey(key);
    else writeLocalStorageJson(key, kept);
  } catch (err) {
    logCaughtError('purgeSpotifyPersistedData.recentlyPlayed', err);
    removeLocalStorageKey(key);
  }
}

export async function purgeSpotifyPersistedData(): Promise<void> {
  for (const key of PROVIDER_PURGE_LOCAL_STORAGE_KEYS.spotify) {
    removeLocalStorageKey(key);
  }

  clearLikedCountSnapshot('spotify');
  clearSessionIfContainsProvider('spotify');
  purgeSpotifyRecentlyPlayed();

  try {
    await clearProviderData('spotify');
  } catch (err) {
    logCaughtError('purgeSpotifyPersistedData.clearProviderData', err);
  }

  try {
    await Promise.all(SPOTIFY_SYNC_META_KEYS.map((key) => removeMeta(key)));
  } catch (err) {
    logCaughtError('purgeSpotifyPersistedData.meta', err);
  }

  clearAllSpotifyInMemoryCaches();
  await purgeRuntimeCaches();
  try {
    sessionStorage.removeItem(SPOTIFY_PROCESSED_CODE_SESSION_KEY);
  } catch (err) {
    logCaughtError('purgeSpotifyPersistedData.sessionStorage', err);
  }
}
