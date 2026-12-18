import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { providerRegistry } from '@/services/providerRegistry';
import {
  saveSession,
  loadSession,
  clearSession,
  isSessionStale,
  resolveOriginalQueueTracks,
  STALE_SESSION_MS,
} from '../sessionPersistence';
import type { SessionSnapshot } from '../sessionPersistence';
import type { PlaybackSelection } from '@/types/domain';
import { createStorageMock } from '@/test/storageMock';
import { makeProviderDescriptor, makeTrack } from '@/test/fixtures';

const localStorageMock = createStorageMock();

const baseSelection: PlaybackSelection = {
  type: 'collection',
  ref: { provider: 'spotify', kind: 'playlist', id: 'col-1' },
  name: 'Test Album',
};

const baseSnapshot: SessionSnapshot = {
  selection: baseSelection,
  collectionName: 'Test Album',
  trackIndex: 2,
  trackId: 'track-abc',
  trackTitle: 'My Track',
  trackArtist: 'Artist Name',
};

describe('sessionPersistence', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'localStorage', { value: localStorageMock, writable: true });
    localStorageMock.clear();
  });

  describe('saveSession / loadSession', () => {
    it('persists and restores playbackPosition', () => {
      // #given
      const snapshot: SessionSnapshot = { ...baseSnapshot, playbackPosition: 42.5 };

      // #when
      saveSession(snapshot);
      const loaded = loadSession();

      // #then
      expect(loaded?.playbackPosition).toBe(42.5);
    });

    it('loads session with undefined playbackPosition when not saved', () => {
      // #given
      saveSession(baseSnapshot);

      // #when
      const loaded = loadSession();

      // #then
      expect(loaded?.playbackPosition).toBeUndefined();
    });

    it('persists zero playbackPosition', () => {
      // #given
      const snapshot: SessionSnapshot = { ...baseSnapshot, playbackPosition: 0 };

      // #when
      saveSession(snapshot);
      const loaded = loadSession();

      // #then
      expect(loaded?.playbackPosition).toBe(0);
    });

    it('sets savedAt timestamp on save', () => {
      // #given
      const before = Date.now();

      // #when
      saveSession(baseSnapshot);
      const loaded = loadSession();

      // #then
      expect(loaded?.savedAt).toBeGreaterThanOrEqual(before);
    });

    it('returns null when nothing is saved', () => {
      // #when
      const loaded = loadSession();

      // #then
      expect(loaded).toBeNull();
    });

    it('round-trips all core fields including playbackPosition', () => {
      // #given
      const snapshot: SessionSnapshot = {
        ...baseSnapshot,
        playbackPosition: 123.456,
      };

      // #when
      saveSession(snapshot);
      const loaded = loadSession();

      // #then
      expect(loaded?.selection).toEqual(baseSelection);
      expect(loaded?.trackIndex).toBe(2);
      expect(loaded?.playbackPosition).toBe(123.456);
    });
  });

  describe('legacy snapshot upgrade shim', () => {
    const SESSION_KEY = 'vorbis-player-last-session';

    function saveLegacy(fields: Record<string, unknown>): void {
      localStorageMock.setItem(SESSION_KEY, JSON.stringify({
        collectionName: 'Legacy Name',
        trackIndex: 3,
        ...fields,
      }));
    }

    it("upgrades 'radio' to the radio selection", () => {
      // #given
      saveLegacy({ collectionId: 'radio' });

      // #when
      const loaded = loadSession();

      // #then
      expect(loaded?.selection).toEqual({ type: 'radio' });
      expect(loaded?.collectionName).toBe('Legacy Name');
      expect(loaded?.trackIndex).toBe(3);
    });

    it("upgrades 'liked-songs' with a provider to a provider-pinned liked selection", () => {
      // #given
      saveLegacy({ collectionId: 'liked-songs', collectionProvider: 'spotify' });

      // #when
      const loaded = loadSession();

      // #then
      expect(loaded?.selection).toEqual({ type: 'liked', provider: 'spotify', name: 'Legacy Name' });
    });

    it("upgrades 'liked-songs' without a provider to the unified liked selection", () => {
      // #given
      saveLegacy({ collectionId: 'liked-songs' });

      // #when
      const loaded = loadSession();

      // #then — no provider means unified/auto
      expect(loaded?.selection).toEqual({ type: 'liked', name: 'Legacy Name' });
    });

    it("upgrades 'liked-' prefixed ids to a liked selection", () => {
      // #given
      saveLegacy({ collectionId: 'liked-dropbox', collectionProvider: 'dropbox' });

      // #when
      const loaded = loadSession();

      // #then
      expect(loaded?.selection).toEqual({ type: 'liked', provider: 'dropbox', name: 'Legacy Name' });
    });

    it('parses structured provider:kind:id keys via keyToCollectionRef', () => {
      // #given
      saveLegacy({ collectionId: 'spotify:playlist:abc123' });

      // #when
      const loaded = loadSession();

      // #then
      expect(loaded?.selection).toEqual({
        type: 'collection',
        ref: { provider: 'spotify', kind: 'playlist', id: 'abc123' },
        name: 'Legacy Name',
      });
    });

    it("upgrades 'album:X' ids to an album ref", () => {
      // #given
      saveLegacy({ collectionId: 'album:alb-42', collectionProvider: 'spotify' });

      // #when
      const loaded = loadSession();

      // #then
      expect(loaded?.selection).toEqual({
        type: 'collection',
        ref: { provider: 'spotify', kind: 'album', id: 'alb-42' },
        name: 'Legacy Name',
      });
    });

    it("upgrades 'dbplaylist:/path' ids to a Dropbox playlist ref", () => {
      // #given
      saveLegacy({ collectionId: 'dbplaylist:/playlists/road-trip.m3u', collectionProvider: 'dropbox' });

      // #when
      const loaded = loadSession();

      // #then
      expect(loaded?.selection).toEqual({
        type: 'collection',
        ref: { provider: 'dropbox', kind: 'playlist', id: '/playlists/road-trip.m3u' },
        name: 'Legacy Name',
      });
    });

    it('upgrades a bare id without a provider to a Spotify playlist ref', () => {
      // #given
      saveLegacy({ collectionId: 'plain-playlist-id' });

      // #when
      const loaded = loadSession();

      // #then
      expect(loaded?.selection).toEqual({
        type: 'collection',
        ref: { provider: 'spotify', kind: 'playlist', id: 'plain-playlist-id' },
        name: 'Legacy Name',
      });
    });

    it('upgrades a bare id with the dropbox provider to a folder ref', () => {
      // #given
      saveLegacy({ collectionId: '/Music/Artist/Album', collectionProvider: 'dropbox' });

      // #when
      const loaded = loadSession();

      // #then
      expect(loaded?.selection).toEqual({
        type: 'collection',
        ref: { provider: 'dropbox', kind: 'folder', id: '/Music/Artist/Album' },
        name: 'Legacy Name',
      });
    });

    it('carries optional display fields through the upgrade', () => {
      // #given
      saveLegacy({
        collectionId: 'radio',
        trackId: 'track-1',
        trackTitle: 'My Track',
        trackArtist: 'Artist Name',
        trackImage: 'https://cdn.example/cover.jpg',
        savedAt: 1_700_000_000_000,
        playbackPosition: 42_000,
      });

      // #when
      const loaded = loadSession();

      // #then
      expect(loaded).toEqual({
        selection: { type: 'radio' },
        collectionName: 'Legacy Name',
        trackIndex: 3,
        trackId: 'track-1',
        trackTitle: 'My Track',
        trackArtist: 'Artist Name',
        trackImage: 'https://cdn.example/cover.jpg',
        savedAt: 1_700_000_000_000,
        playbackPosition: 42_000,
      });
    });
  });

  describe('playbackPosition unit contract', () => {
    it('stores playbackPosition as milliseconds (not seconds)', () => {
      // #given — a typical position of 2 minutes 30 seconds = 150,000 ms
      const snapshot: SessionSnapshot = { ...baseSnapshot, playbackPosition: 150_000 };

      // #when
      saveSession(snapshot);
      const loaded = loadSession();

      // #then — value must come back unchanged (milliseconds, not multiplied/divided)
      expect(loaded?.playbackPosition).toBe(150_000);
    });

    it('stores sub-second playbackPosition accurately', () => {
      // #given — position at 500 ms
      const snapshot: SessionSnapshot = { ...baseSnapshot, playbackPosition: 500 };

      // #when
      saveSession(snapshot);
      const loaded = loadSession();

      // #then
      expect(loaded?.playbackPosition).toBe(500);
    });
  });

  describe('isSessionStale', () => {
    const now = 1_700_000_000_000;

    it('returns true for null session', () => {
      // #when / #then
      expect(isSessionStale(null, now)).toBe(true);
    });

    it('returns true for undefined session', () => {
      // #when / #then
      expect(isSessionStale(undefined, now)).toBe(true);
    });

    it('returns true when savedAt is missing', () => {
      // #given
      const session: SessionSnapshot = { ...baseSnapshot };

      // #when / #then
      expect(isSessionStale(session, now)).toBe(true);
    });

    it('returns true when savedAt is undefined explicitly', () => {
      // #given — omit savedAt; exactOptionalPropertyTypes forbids assigning undefined
      const session: SessionSnapshot = { ...baseSnapshot };

      // #when / #then
      expect(isSessionStale(session, now)).toBe(true);
    });

    it('returns false when savedAt is exactly at the 30-day cutoff', () => {
      // #given — "older than 30 days" is strict, so exactly 30 days is still fresh
      const session: SessionSnapshot = { ...baseSnapshot, savedAt: now - STALE_SESSION_MS };

      // #when / #then
      expect(isSessionStale(session, now)).toBe(false);
    });

    it('returns true when savedAt is 1ms past the 30-day cutoff', () => {
      // #given
      const session: SessionSnapshot = { ...baseSnapshot, savedAt: now - STALE_SESSION_MS - 1 };

      // #when / #then
      expect(isSessionStale(session, now)).toBe(true);
    });

    it('returns false for a session saved just now', () => {
      // #given
      const session: SessionSnapshot = { ...baseSnapshot, savedAt: now };

      // #when / #then
      expect(isSessionStale(session, now)).toBe(false);
    });

    it('returns false for a session saved 1 day ago', () => {
      // #given
      const session: SessionSnapshot = {
        ...baseSnapshot,
        savedAt: now - 24 * 60 * 60 * 1000,
      };

      // #when / #then
      expect(isSessionStale(session, now)).toBe(false);
    });

    it('uses Date.now() when now is not provided', () => {
      // #given — savedAt 1 second ago relative to real clock
      const session: SessionSnapshot = { ...baseSnapshot, savedAt: Date.now() - 1000 };

      // #when / #then
      expect(isSessionStale(session)).toBe(false);
    });
  });

  describe('resolveOriginalQueueTracks', () => {
    const t1 = makeTrack({ id: 't1' });
    const t2 = makeTrack({ id: 't2' });
    const t3 = makeTrack({ id: 't3' });

    it('round-trips the unshuffled order alongside a shuffled play order', () => {
      // #given
      saveSession({ ...baseSnapshot, queueTracks: [t3, t1, t2], originalQueueTrackIds: ['t1', 't2', 't3'] });

      // #when
      const loaded = loadSession();

      // #then
      expect(loaded && resolveOriginalQueueTracks(loaded)?.map((t) => t.id)).toEqual(['t1', 't2', 't3']);
    });

    it('returns undefined for a session saved before the original order was persisted', () => {
      // #given
      const session: SessionSnapshot = { ...baseSnapshot, queueTracks: [t3, t1, t2] };

      // #when / #then
      expect(resolveOriginalQueueTracks(session)).toBeUndefined();
    });

    it('drops ids that are not in the persisted queue', () => {
      // #given
      const session: SessionSnapshot = { ...baseSnapshot, queueTracks: [t2, t1], originalQueueTrackIds: ['t1', 'gone', 't2'] };

      // #when / #then
      expect(resolveOriginalQueueTracks(session)?.map((t) => t.id)).toEqual(['t1', 't2']);
    });
  });

  describe('clearSession', () => {
    it('removes persisted session', () => {
      // #given
      saveSession({ ...baseSnapshot, playbackPosition: 10 });

      // #when
      clearSession();

      // #then
      expect(loadSession()).toBeNull();
    });
  });

  describe('saveSession while a provider is signed out', () => {
    let spotify = makeProviderDescriptor();

    beforeEach(() => {
      spotify = makeProviderDescriptor();
      vi.spyOn(providerRegistry, 'getAll').mockReturnValue([spotify]);
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('does not write a session that holds the signed-out provider', () => {
      // #given / #when
      saveSession({ ...baseSnapshot, queueTracks: [makeTrack({ id: 's1', provider: 'spotify' })] });

      // #then
      expect(loadSession()).toBeNull();
    });

    it('writes a session once that provider has signed back in', () => {
      // #given
      vi.mocked(spotify.auth.isAuthenticated).mockReturnValue(true);

      // #when
      saveSession(baseSnapshot);

      // #then
      expect(loadSession()?.collectionName).toBe('Test Album');
    });

    it('writes a session that holds only other providers', () => {
      // #given / #when
      saveSession({
        ...baseSnapshot,
        selection: { type: 'collection', ref: { provider: 'dropbox', kind: 'folder', id: '/music' }, name: 'Music' },
        queueTracks: [makeTrack({ id: 'd1', provider: 'dropbox' })],
      });

      // #then
      expect(loadSession()).not.toBeNull();
    });
  });
});
