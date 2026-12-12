import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { STORAGE_KEYS, LEGACY_SPOTIFY_STORAGE_KEYS } from '@/constants/storage';
import { writeLocalStorageRaw, writeLocalStorageJson } from '@/utils/persistedStorage';
import {
  purgeProviderPersistedData,
  remainingProviderLocalStorageKeys,
  PROVIDER_PURGE_LOCAL_STORAGE_KEYS,
  SPOTIFY_PROCESSED_CODE_SESSION_KEY,
} from '@/providers/providerDataPurge';
import {
  clearAll,
  initCache,
  putPlaylist,
  putAlbum,
  putTrackList,
  getAllPlaylists,
  getAllAlbums,
  getTrackList,
  putMeta,
  getMeta,
} from '../libraryCache';
import { writeLikedCountSnapshot, readLikedCountSnapshots } from '../likedCountSnapshot';
import {
  trackSavedCache,
  setLikedSongsCountCache,
  getLikedSongsCountCache,
} from '@/services/spotify/cache';
import { dropboxIdbHandle } from '@/providers/dropbox/dropboxIdb';
import type { MediaCollection, MediaTrack, ProviderId } from '@/types/domain';

function makeCollection(
  id: string,
  provider: ProviderId,
  kind: 'playlist' | 'album' = 'playlist',
): MediaCollection {
  return { id, provider, kind, name: `Collection ${id}`, genres: [] };
}

function makeTrack(id: string, provider: ProviderId): MediaTrack {
  return {
    id,
    provider,
    playbackRef: { provider, ref: `${provider}:track:${id}` },
    name: `Track ${id}`,
    artists: 'Artist',
    album: 'Album',
    durationMs: 1000,
    genres: [],
  };
}

describe('purgeProviderPersistedData', () => {
  let store: Record<string, string>;
  let sessionStore: Record<string, string>;

  beforeEach(async () => {
    store = {};
    sessionStore = {};
    vi.mocked(localStorage.getItem).mockImplementation((key: string) => store[key] ?? null);
    vi.mocked(localStorage.setItem).mockImplementation((key: string, val: string) => {
      store[key] = val;
    });
    vi.mocked(localStorage.removeItem).mockImplementation((key: string) => {
      delete store[key];
    });
    vi.mocked(localStorage.clear).mockImplementation(() => {
      store = {};
    });
    vi.mocked(sessionStorage.getItem).mockImplementation((key: string) => sessionStore[key] ?? null);
    vi.mocked(sessionStorage.setItem).mockImplementation((key: string, val: string) => {
      sessionStore[key] = val;
    });
    vi.mocked(sessionStorage.removeItem).mockImplementation((key: string) => {
      delete sessionStore[key];
    });
    vi.mocked(sessionStorage.clear).mockImplementation(() => {
      sessionStore = {};
    });

    await initCache();
    await clearAll();
    await dropboxIdbHandle.deleteDatabase();
  });

  afterEach(async () => {
    await clearAll();
    await dropboxIdbHandle.deleteDatabase();
  });

  it('enumerates Spotify and Dropbox purge keys from STORAGE_KEYS', () => {
    // #then — registry is the logout contract's enumerable set (legacy keys included for #1706)
    expect(PROVIDER_PURGE_LOCAL_STORAGE_KEYS.spotify).toEqual([
      STORAGE_KEYS.SPOTIFY_TOKEN,
      STORAGE_KEYS.SPOTIFY_CODE_VERIFIER,
      STORAGE_KEYS.SPOTIFY_OAUTH_STATE,
      LEGACY_SPOTIFY_STORAGE_KEYS.TOKEN,
      LEGACY_SPOTIFY_STORAGE_KEYS.CODE_VERIFIER,
    ]);
    expect(PROVIDER_PURGE_LOCAL_STORAGE_KEYS.dropbox).toContain(STORAGE_KEYS.DROPBOX_TOKEN);
    expect(PROVIDER_PURGE_LOCAL_STORAGE_KEYS.dropbox).toContain(
      STORAGE_KEYS.PREFERENCES_SYNC_UPDATED_AT,
    );
  });

  describe('spotify', () => {
    it('leaves zero Spotify-scoped localStorage keys, library rows, and in-memory caches', async () => {
      // #given
      writeLocalStorageJson(STORAGE_KEYS.SPOTIFY_TOKEN, {
        access_token: 'tok',
        refresh_token: 'ref',
        expires_at: Date.now() + 60_000,
      });
      writeLocalStorageRaw(STORAGE_KEYS.SPOTIFY_CODE_VERIFIER, 'verifier');
      writeLocalStorageRaw(STORAGE_KEYS.VOLUME, '50'); // app-global — must survive
      sessionStorage.setItem(SPOTIFY_PROCESSED_CODE_SESSION_KEY, 'code-1');
      writeLikedCountSnapshot('spotify', 12);
      writeLikedCountSnapshot('dropbox', 3);
      trackSavedCache.set('t1', { value: true, timestamp: Date.now() });
      setLikedSongsCountCache({ count: 12, timestamp: Date.now() });
      await putPlaylist(makeCollection('sp-pl', 'spotify'));
      await putPlaylist(makeCollection('db-pl', 'dropbox'));
      await putTrackList({ provider: 'spotify', kind: 'liked' }, [makeTrack('t1', 'spotify')]);

      // #when
      await purgeProviderPersistedData('spotify');

      // #then
      expect(remainingProviderLocalStorageKeys('spotify')).toEqual([]);
      expect(localStorage.getItem(STORAGE_KEYS.VOLUME)).toBe('50');
      expect(sessionStorage.getItem(SPOTIFY_PROCESSED_CODE_SESSION_KEY)).toBeNull();
      expect(readLikedCountSnapshots().spotify).toBeUndefined();
      expect(readLikedCountSnapshots().dropbox?.count).toBe(3);
      expect(trackSavedCache.size).toBe(0);
      expect(getLikedSongsCountCache()).toBeNull();
      expect((await getAllPlaylists()).map((c) => c.id)).toEqual(['db-pl']);
      expect(await getTrackList({ provider: 'spotify', kind: 'liked' })).toBeUndefined();
    });

    it('removes Spotify entries from recently played and keeps Dropbox ones', async () => {
      // #given
      writeLocalStorageJson(STORAGE_KEYS.RECENTLY_PLAYED, [
        { ref: { provider: 'spotify', kind: 'playlist', id: 'sp1' }, name: 'Spotify list' },
        { ref: { provider: 'dropbox', kind: 'folder', id: '/music' }, name: 'Music' },
      ]);

      // #when
      await purgeProviderPersistedData('spotify');

      // #then
      const kept = JSON.parse(localStorage.getItem(STORAGE_KEYS.RECENTLY_PLAYED) ?? '[]') as Array<{
        ref: { provider: string };
      }>;
      expect(kept.map((e) => e.ref.provider)).toEqual(['dropbox']);
    });

    it('clears a saved session that holds Spotify tracks', async () => {
      // #given
      writeLocalStorageJson(STORAGE_KEYS.LAST_SESSION, {
        selection: { type: 'collection', ref: { provider: 'dropbox', kind: 'folder', id: '/music' } },
        collectionName: 'Music',
        trackIndex: 0,
        queueTracks: [makeTrack('d1', 'dropbox'), makeTrack('s1', 'spotify')],
        savedAt: Date.now(),
      });

      // #when
      await purgeProviderPersistedData('spotify');

      // #then
      expect(localStorage.getItem(STORAGE_KEYS.LAST_SESSION)).toBeNull();
    });

    it('keeps a saved session with only Dropbox content', async () => {
      // #given
      writeLocalStorageJson(STORAGE_KEYS.LAST_SESSION, {
        selection: { type: 'collection', ref: { provider: 'dropbox', kind: 'folder', id: '/music' } },
        collectionName: 'Music',
        trackIndex: 0,
        queueTracks: [makeTrack('d1', 'dropbox')],
        savedAt: Date.now(),
      });

      // #when
      await purgeProviderPersistedData('spotify');

      // #then
      expect(localStorage.getItem(STORAGE_KEYS.LAST_SESSION)).not.toBeNull();
    });

    it('removes the Spotify sync bookkeeping from the meta store', async () => {
      // #given
      await putMeta('playlists', { lastValidated: Date.now(), totalCount: 3, revisions: { sp1: 'rev' } });
      await putMeta('likedSongs', { lastValidated: Date.now(), totalCount: 12 });

      // #when
      await purgeProviderPersistedData('spotify');

      // #then
      expect(await getMeta('playlists')).toBeUndefined();
      expect(await getMeta('likedSongs')).toBeUndefined();
    });

    it('also clears leftover unprefixed Spotify auth keys', async () => {
      // #given — pre-#1706 keys still on disk
      writeLocalStorageRaw(LEGACY_SPOTIFY_STORAGE_KEYS.TOKEN, JSON.stringify({ access_token: 'old' }));
      writeLocalStorageRaw(LEGACY_SPOTIFY_STORAGE_KEYS.CODE_VERIFIER, 'old-verifier');

      // #when
      await purgeProviderPersistedData('spotify');

      // #then
      expect(localStorage.getItem(LEGACY_SPOTIFY_STORAGE_KEYS.TOKEN)).toBeNull();
      expect(localStorage.getItem(LEGACY_SPOTIFY_STORAGE_KEYS.CODE_VERIFIER)).toBeNull();
      expect(remainingProviderLocalStorageKeys('spotify')).toEqual([]);
    });

    it('drops service-worker runtime caches but keeps the app-shell precache', async () => {
      // #given
      const cacheNames = new Set(['workbox-precache-v2-http://127.0.0.1:3000/', 'spotify-artwork']);
      vi.stubGlobal('caches', {
        keys: async () => [...cacheNames],
        delete: async (name: string) => cacheNames.delete(name),
      });

      // #when
      await purgeProviderPersistedData('spotify');

      // #then
      expect([...cacheNames]).toEqual(['workbox-precache-v2-http://127.0.0.1:3000/']);
      vi.unstubAllGlobals();
    });
  });

  describe('dropbox', () => {
    it('leaves zero Dropbox-scoped keys and deletes the Dropbox IndexedDB', async () => {
      // #given
      for (const key of PROVIDER_PURGE_LOCAL_STORAGE_KEYS.dropbox) {
        writeLocalStorageRaw(key, `value-for-${key}`);
      }
      writeLocalStorageRaw(STORAGE_KEYS.VOLUME, '40');
      writeLikedCountSnapshot('dropbox', 7);
      writeLikedCountSnapshot('spotify', 2);
      await putPlaylist(makeCollection('db-pl', 'dropbox'));
      await putAlbum(makeCollection('sp-al', 'spotify', 'album'));
      await putTrackList({ provider: 'dropbox', kind: 'folder', id: '/music' }, [
        makeTrack('t2', 'dropbox'),
      ]);

      await dropboxIdbHandle.init();
      const art = dropboxIdbHandle.getStore<{ path: string; dataUrl: string; cachedAt: number }>('art');
      const artPath = '/album/cover.jpg';
      await art.put(artPath, { path: artPath, dataUrl: 'data:image/png;base64,xx', cachedAt: Date.now() });
      expect(await art.get(artPath)).toBeDefined();

      // #when
      await purgeProviderPersistedData('dropbox');

      // #then — no Dropbox localStorage leftovers
      expect(remainingProviderLocalStorageKeys('dropbox')).toEqual([]);
      expect(localStorage.getItem(STORAGE_KEYS.VOLUME)).toBe('40');
      expect(readLikedCountSnapshots().dropbox).toBeUndefined();
      expect(readLikedCountSnapshots().spotify?.count).toBe(2);

      // library rows for Dropbox gone; Spotify intact
      expect((await getAllPlaylists()).map((c) => c.id)).toEqual([]);
      expect((await getAllAlbums()).map((c) => c.id)).toEqual(['sp-al']);
      expect(
        await getTrackList({ provider: 'dropbox', kind: 'folder', id: '/music' }),
      ).toBeUndefined();

      // Dropbox IDB deleted (handle closed); reopen is empty
      expect(dropboxIdbHandle.getDb()).toBeNull();
      await dropboxIdbHandle.init();
      const artAfter = dropboxIdbHandle.getStore<{ path: string }>('art');
      expect(await artAfter.get(artPath)).toBeUndefined();
    });
  });
});
