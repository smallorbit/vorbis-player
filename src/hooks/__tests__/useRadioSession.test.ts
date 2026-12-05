import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Mock } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useRadioSession } from '../useRadioSession';
import type { RadioResult } from '@/types/radio';
import { makeTrack, makeProviderDescriptor, makeCapabilities, makePlaybackProvider, makeRadioResult } from '@/test/fixtures';
import type { MediaTrack } from '@/types/domain';
import type { ProviderDescriptor } from '@/types/providers';
import { createDeferredFn } from '@/test/asyncRace';

vi.mock('@/providers/registry', () => ({
  providerRegistry: {
    get: vi.fn(),
    getAll: vi.fn(() => []),
    register: vi.fn(),
  },
}));

vi.mock('@/utils/shuffleArray', () => ({
  shuffleArray: vi.fn((arr: unknown[]) => [...arr]),
}));

vi.mock('@/lib/debugLog', () => ({
  logRadio: vi.fn(),
  logQueue: vi.fn(),
}));

vi.mock('../playerLogicUtils', () => ({
  queueSnapshot: vi.fn(),
}));

import { providerRegistry } from '@/providers/registry';
import { queueStore } from '@/stores/queueStore';
import type { RadioProgress, RadioSeed } from '@/types/radio';
import type { ProviderId } from '@/types/domain';

function makeTrackOps() {
  return {
    setError: vi.fn(),
    setSelection: vi.fn(),
  };
}

function track(id: string, name: string, artists: string): MediaTrack {
  return makeTrack({ id, name, artists, provider: 'spotify' });
}

describe('useRadioSession', () => {
  let trackOps: ReturnType<typeof makeTrackOps>;
  let descriptor: ProviderDescriptor;
  let mockStartRadio: Mock<(seed: RadioSeed, catalogTracks: MediaTrack[]) => Promise<RadioResult | null>>;
  let mockStopRadioBase: Mock<() => void>;
  let mockOnProgress: Mock<(progress: RadioProgress | null) => void>;
  let mockSetAuthExpired: Mock<(providerId: ProviderId | null) => void>;
  let seedTrack: MediaTrack;

  beforeEach(() => {
    vi.clearAllMocks();
    trackOps = makeTrackOps();
    descriptor = makeProviderDescriptor({
      id: 'spotify',
      catalog: {
        providerId: 'spotify',
        listCollections: vi.fn().mockResolvedValue([]),
        listTracks: vi.fn().mockResolvedValue([]),
      },
    });
    mockStartRadio = vi.fn<(seed: RadioSeed, catalogTracks: MediaTrack[]) => Promise<RadioResult | null>>();
    mockStopRadioBase = vi.fn<() => void>();
    mockOnProgress = vi.fn<(progress: RadioProgress | null) => void>();
    mockSetAuthExpired = vi.fn<(providerId: ProviderId | null) => void>();
    seedTrack = track('seed-1', 'Creep', 'Radiohead');
    queueStore.__resetForTests();
    queueStore.replaceQueue([seedTrack], { currentIndex: 0 });
  });

  function renderSession(overrides?: Partial<Parameters<typeof useRadioSession>[0]>) {
    return renderHook(() =>
      useRadioSession({
        trackOps,
        activeDescriptor: descriptor,
        currentTrack: seedTrack,
        currentTrackIndex: 0,
        startRadio: mockStartRadio,
        stopRadioBase: mockStopRadioBase,
        onProgress: mockOnProgress,
        authExpired: null,
        setAuthExpired: mockSetAuthExpired,
        ...overrides,
      }),
    );
  }

  it('returns early when activeDescriptor is undefined', async () => {
    // #given
    const { result } = renderSession({ activeDescriptor: undefined });

    // #when
    await act(async () => {
      await result.current.handleStartRadio();
    });

    // #then
    expect(mockStartRadio).not.toHaveBeenCalled();
    expect(mockOnProgress).not.toHaveBeenCalled();
  });

  it('returns early when currentTrack is null', async () => {
    // #given
    const { result } = renderSession({ currentTrack: null });

    // #when
    await act(async () => {
      await result.current.handleStartRadio();
    });

    // #then
    expect(mockStartRadio).not.toHaveBeenCalled();
  });

  it('fetches all-music catalog first, falls back to liked when empty', async () => {
    // #given
    const likedTracks = [track('l1', 'Lucky', 'Radiohead')];
    const listTracksMock = vi.fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(likedTracks);
    descriptor = makeProviderDescriptor({
      id: 'spotify',
      catalog: { providerId: 'spotify', listCollections: vi.fn(), listTracks: listTracksMock },
    });

    mockStartRadio.mockResolvedValue(makeRadioResult({
      queue: [track('g1', 'Karma Police', 'Radiohead')],
      unmatchedSuggestions: [],
    }));

    const { result } = renderSession();

    // #when
    await act(async () => {
      await result.current.handleStartRadio();
    });

    // #then
    expect(listTracksMock).toHaveBeenCalledTimes(2);
    expect(listTracksMock).toHaveBeenCalledWith({ provider: 'spotify', kind: 'folder', id: '' });
    expect(listTracksMock).toHaveBeenCalledWith({ provider: 'spotify', kind: 'liked', id: '' });
    expect(mockStartRadio).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'track', artist: 'Radiohead', track: 'Creep' }),
      likedTracks,
    );
  });

  it('uses all-music catalog when it returns tracks', async () => {
    // #given
    const allMusicTracks = [track('a1', 'OK Computer', 'Radiohead')];
    const listTracksMock = vi.fn().mockResolvedValueOnce(allMusicTracks);
    descriptor = makeProviderDescriptor({
      id: 'spotify',
      catalog: { providerId: 'spotify', listCollections: vi.fn(), listTracks: listTracksMock },
    });

    mockStartRadio.mockResolvedValue(makeRadioResult({
      queue: [track('g1', 'Karma Police', 'Radiohead')],
      unmatchedSuggestions: [],
    }));

    const { result } = renderSession();

    // #when
    await act(async () => {
      await result.current.handleStartRadio();
    });

    // #then
    expect(listTracksMock).toHaveBeenCalledTimes(1);
    expect(mockStartRadio).toHaveBeenCalledWith(
      expect.anything(),
      allMusicTracks,
    );
  });

  it('reports progress through all phases', async () => {
    // #given
    mockStartRadio.mockResolvedValue(makeRadioResult({
      queue: [track('g1', 'Karma Police', 'Radiohead')],
      unmatchedSuggestions: [],
    }));

    const { result } = renderSession();

    // #when
    await act(async () => {
      await result.current.handleStartRadio();
    });

    // #then
    const phases = mockOnProgress.mock.calls.map((c) => {
      const progress = c[0];
      return progress == null ? null : progress.phase;
    });
    expect(phases).toEqual(['fetching-catalog', 'generating', 'done']);
    // Committing the radio queue marks the playback selection as radio mode.
    expect(trackOps.setSelection).toHaveBeenCalledWith({ type: 'radio' });
  });

  it('includes resolving phase when there are unmatched suggestions', async () => {
    // #given
    const searchProvider = makeProviderDescriptor({
      id: 'spotify',
      capabilities: makeCapabilities({ hasSaveTrack: true, hasExternalLink: true, hasLikedCollection: true, hasTrackSearch: true }),
      auth: {
        providerId: 'spotify',
        isAuthenticated: vi.fn().mockReturnValue(true),
        getAccessToken: vi.fn(),
        beginLogin: vi.fn(),
        handleCallback: vi.fn(),
        logout: vi.fn(),
      },
      catalog: {
        providerId: 'spotify',
        listCollections: vi.fn(),
        listTracks: vi.fn().mockResolvedValue([]),
        searchTrack: vi.fn().mockResolvedValue(track('resolved-1', 'Fake Plastic Trees', 'Radiohead')),
      },
    });
    vi.mocked(providerRegistry.getAll).mockReturnValue([searchProvider]);

    mockStartRadio.mockResolvedValue(makeRadioResult({
      queue: [track('g1', 'Karma Police', 'Radiohead')],
      unmatchedSuggestions: [{ name: 'Fake Plastic Trees', artist: 'Radiohead', matchScore: 0.8 }],
    }));

    const { result } = renderSession();

    // #when
    await act(async () => {
      await result.current.handleStartRadio();
    });

    // #then
    const phases = mockOnProgress.mock.calls.map((c) => {
      const progress = c[0];
      return progress == null ? null : progress.phase;
    });
    expect(phases).toContain('resolving');
  });

  it('resolves unmatched suggestions via search-capable providers', async () => {
    // #given
    const resolvedTrack = track('resolved-1', 'Fake Plastic Trees', 'Radiohead');
    const searchProvider = makeProviderDescriptor({
      id: 'spotify',
      capabilities: makeCapabilities({ hasSaveTrack: true, hasExternalLink: true, hasLikedCollection: true, hasTrackSearch: true }),
      auth: {
        providerId: 'spotify',
        isAuthenticated: vi.fn().mockReturnValue(true),
        getAccessToken: vi.fn(),
        beginLogin: vi.fn(),
        handleCallback: vi.fn(),
        logout: vi.fn(),
      },
      catalog: {
        providerId: 'spotify',
        listCollections: vi.fn(),
        listTracks: vi.fn().mockResolvedValue([]),
        searchTrack: vi.fn().mockResolvedValue(resolvedTrack),
      },
    });
    vi.mocked(providerRegistry.getAll).mockReturnValue([searchProvider]);

    mockStartRadio.mockResolvedValue(makeRadioResult({
      queue: [track('g1', 'Karma Police', 'Radiohead')],
      unmatchedSuggestions: [{ name: 'Fake Plastic Trees', artist: 'Radiohead', matchScore: 0.8 }],
    }));

    const { result } = renderSession();

    // #when
    await act(async () => {
      await result.current.handleStartRadio();
    });

    // #then
    const names = queueStore.getTracks().map(t => t.name);
    expect(names).toContain('Fake Plastic Trees');
    expect(names).toContain('Karma Police');
  });

  it('deduplicates resolved tracks that already exist in generated queue', async () => {
    // #given
    const existingTrack = track('g1', 'Karma Police', 'Radiohead');
    const duplicateResolved = track('resolved-dup', 'Karma Police', 'Radiohead');
    const searchProvider = makeProviderDescriptor({
      id: 'spotify',
      capabilities: makeCapabilities({ hasSaveTrack: true, hasExternalLink: true, hasLikedCollection: true, hasTrackSearch: true }),
      auth: {
        providerId: 'spotify',
        isAuthenticated: vi.fn().mockReturnValue(true),
        getAccessToken: vi.fn(),
        beginLogin: vi.fn(),
        handleCallback: vi.fn(),
        logout: vi.fn(),
      },
      catalog: {
        providerId: 'spotify',
        listCollections: vi.fn(),
        listTracks: vi.fn().mockResolvedValue([]),
        searchTrack: vi.fn().mockResolvedValue(duplicateResolved),
      },
    });
    vi.mocked(providerRegistry.getAll).mockReturnValue([searchProvider]);

    mockStartRadio.mockResolvedValue(makeRadioResult({
      queue: [existingTrack],
      unmatchedSuggestions: [{ name: 'Karma Police', artist: 'Radiohead', matchScore: 0.7 }],
    }));

    const { result } = renderSession();

    // #when
    await act(async () => {
      await result.current.handleStartRadio();
    });

    // #then
    const karmaCount = queueStore.getTracks().filter(t => t.name === 'Karma Police').length;
    expect(karmaCount).toBe(1);
  });

  it('clears progress when startRadio returns null', async () => {
    // #given
    mockStartRadio.mockResolvedValue(null);

    const { result } = renderSession();

    // #when
    await act(async () => {
      await result.current.handleStartRadio();
    });

    // #then
    expect(mockOnProgress).toHaveBeenLastCalledWith(null);
    expect(queueStore.getTracks()).toEqual([seedTrack]);
  });

  it('sets error state when generation throws', async () => {
    // #given
    mockStartRadio.mockRejectedValue(new Error('Last.fm API down'));

    const { result } = renderSession();

    // #when
    await act(async () => {
      await result.current.handleStartRadio();
    });

    // #then
    expect(trackOps.setError).toHaveBeenCalledWith('Last.fm API down');
    expect(mockOnProgress).toHaveBeenLastCalledWith(null);
  });

  it('sets generic error message for non-Error throws', async () => {
    // #given
    mockStartRadio.mockRejectedValue('network failure');

    const { result } = renderSession();

    // #when
    await act(async () => {
      await result.current.handleStartRadio();
    });

    // #then
    expect(trackOps.setError).toHaveBeenCalledWith('Failed to start radio.');
  });

  it('uses currentTrack as seed when the queue entry does not match', async () => {
    // #given
    queueStore.replaceQueue([track('other-id', 'Other Song', 'Other Artist')], { currentIndex: 0 });

    mockStartRadio.mockResolvedValue(makeRadioResult({
      queue: [track('g1', 'Karma Police', 'Radiohead')],
      unmatchedSuggestions: [],
    }));

    const { result } = renderSession({ currentTrackIndex: 0 });

    // #when
    await act(async () => {
      await result.current.handleStartRadio();
    });

    // #then
    const committed = queueStore.getTracks();
    expect(committed[0]?.id).toBe('seed-1');
    expect(committed[0]?.name).toBe('Creep');
  });

  it('stopRadio delegates to stopRadioBase and clears authExpired', () => {
    // #given
    const { result } = renderSession({ authExpired: 'spotify' });

    // #when
    act(() => {
      result.current.stopRadio();
    });

    // #then
    expect(mockStopRadioBase).toHaveBeenCalled();
    expect(mockSetAuthExpired).toHaveBeenCalledWith(null);
  });

  it('clearAuthExpired sets authExpired to null', () => {
    // #given
    const { result } = renderSession({ authExpired: 'spotify' });

    // #when
    act(() => {
      result.current.clearAuthExpired();
    });

    // #then
    expect(mockSetAuthExpired).toHaveBeenCalledWith(null);
  });

  it('initializes search-capable providers for playback', async () => {
    // #given
    const initMock = vi.fn().mockResolvedValue(undefined);
    const searchProvider = makeProviderDescriptor({
      id: 'spotify',
      capabilities: makeCapabilities({ hasSaveTrack: true, hasExternalLink: true, hasLikedCollection: true, hasTrackSearch: true }),
      auth: {
        providerId: 'spotify',
        isAuthenticated: vi.fn().mockReturnValue(true),
        getAccessToken: vi.fn(),
        beginLogin: vi.fn(),
        handleCallback: vi.fn(),
        logout: vi.fn(),
      },
      playback: makePlaybackProvider({
        providerId: 'spotify',
        initialize: initMock,
        playTrack: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
        seek: vi.fn(),
        setVolume: vi.fn(),
        getState: vi.fn(),
        subscribe: vi.fn().mockReturnValue(vi.fn()),
        getLastPlayTime: vi.fn(),
      }),
    });
    vi.mocked(providerRegistry.getAll).mockReturnValue([searchProvider]);

    mockStartRadio.mockResolvedValue(makeRadioResult({
      queue: [track('g1', 'Karma Police', 'Radiohead')],
      unmatchedSuggestions: [],
    }));

    const { result } = renderSession();

    // #when
    await act(async () => {
      await result.current.handleStartRadio();
    });

    // #then
    expect(initMock).toHaveBeenCalled();
  });

  it('newer radio generation wins when an older one resolves later (stale-write race)', async () => {
    // #given a catalog with tracks so the pipeline proceeds to generateQueue,
    // and a generateQueue whose two invocations we settle out of order.
    descriptor = makeProviderDescriptor({
      id: 'spotify',
      catalog: {
        providerId: 'spotify',
        listCollections: vi.fn(),
        listTracks: vi.fn().mockResolvedValue([track('a1', 'OK Computer', 'Radiohead')]),
      },
    });

    const gen = createDeferredFn<[unknown, MediaTrack[]], RadioResult | null>();
    const queueA = [track('A1', 'Stale Song', 'Old Seed')];
    const queueB = [track('B1', 'Fresh Song', 'New Seed')];
    const asResult = (queue: MediaTrack[]): RadioResult => ({
      queue,
      seedDescription: 'seed',
      matchStats: { lastfmCandidates: queue.length, matched: queue.length, byMbid: 0, byName: queue.length },
      unmatchedSuggestions: [],
    });

    const { result } = renderSession({ startRadio: gen.fn });

    // #when two radio generations overlap — the second (B) supersedes the first
    // (A). Sequence the starts so each reaches the awaited generateQueue before
    // the next begins: this pins call index 0 → A (older), index 1 → B (newer).
    let pA!: Promise<void>;
    let pB!: Promise<void>;
    await act(async () => {
      pA = result.current.handleStartRadio();
      await waitFor(() => expect(gen.callCount).toBe(1));
      pB = result.current.handleStartRadio();
      await waitFor(() => expect(gen.callCount).toBe(2));
    });

    // ...and B (the newer, call index 1) resolves BEFORE the stale A (index 0).
    await act(async () => {
      gen.resolve(1, asResult(queueB));
      gen.resolve(0, asResult(queueA));
      await Promise.all([pA, pB]);
    });

    // #then the committed queue must reflect the newer generation B, not the
    // stale A that resolved last. (runRadioPipeline prepends the seed and returns
    // a new combined array, so assert on content, not reference.) Without a
    // generation guard the late A clobbers B.
    const committedNames = queueStore.getTracks().map((t) => t.name);
    expect(committedNames).toContain('Fresh Song');
    expect(committedNames).not.toContain('Stale Song');
  });

  it('does not commit a radio queue that finishes generating after stopRadio', async () => {
    // #given a generation in flight
    descriptor = makeProviderDescriptor({
      id: 'spotify',
      catalog: {
        providerId: 'spotify',
        listCollections: vi.fn(),
        listTracks: vi.fn().mockResolvedValue([track('a1', 'OK Computer', 'Radiohead')]),
      },
    });
    const gen = createDeferredFn<[unknown, MediaTrack[]], RadioResult | null>();
    const queue = [track('g1', 'Karma Police', 'Radiohead')];
    const { result } = renderSession({ startRadio: gen.fn });

    let started!: Promise<void>;
    await act(async () => {
      started = result.current.handleStartRadio();
      await waitFor(() => expect(gen.callCount).toBe(1));
    });

    // #when the user stops radio before generation completes, then it completes
    await act(async () => {
      result.current.stopRadio();
      gen.resolve(0, {
        queue,
        seedDescription: 'seed',
        matchStats: { lastfmCandidates: 1, matched: 1, byMbid: 0, byName: 1 },
        unmatchedSuggestions: [],
      });
      await started;
    });

    // #then the stale result must not populate the queue
    expect(queueStore.getTracks()).toEqual([seedTrack]);
  });

  it('does not invoke searchTrack on a provider whose hasTrackSearch is false', async () => {
    // #given — provider with searchTrack method present but hasTrackSearch capability false
    const searchTrack = vi.fn().mockResolvedValue(track('resolved-1', 'Fake Plastic Trees', 'Radiohead'));
    const nonSearchProvider = makeProviderDescriptor({
      id: 'spotify',
      capabilities: makeCapabilities({ hasSaveTrack: true, hasExternalLink: true, hasLikedCollection: true, hasTrackSearch: false }),
      auth: {
        providerId: 'spotify',
        isAuthenticated: vi.fn().mockReturnValue(true),
        getAccessToken: vi.fn(),
        beginLogin: vi.fn(),
        handleCallback: vi.fn(),
        logout: vi.fn(),
      },
      catalog: {
        providerId: 'spotify',
        listCollections: vi.fn(),
        listTracks: vi.fn().mockResolvedValue([]),
        searchTrack,
      },
    });
    vi.mocked(providerRegistry.getAll).mockReturnValue([nonSearchProvider]);

    mockStartRadio.mockResolvedValue(makeRadioResult({
      queue: [track('g1', 'Karma Police', 'Radiohead')],
      unmatchedSuggestions: [{ name: 'Fake Plastic Trees', artist: 'Radiohead', matchScore: 0.8 }],
    }));

    const { result } = renderSession();

    // #when
    await act(async () => {
      await result.current.handleStartRadio();
    });

    // #then — searchTrack not invoked because hasTrackSearch is false
    expect(searchTrack).not.toHaveBeenCalled();
  });
});
