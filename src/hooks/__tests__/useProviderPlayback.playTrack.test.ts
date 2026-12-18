import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { MediaTrack, ProviderId } from '@/types/domain';
import type { ProviderCapabilities } from '@/types/providers';

const mockOnQueueChanged = vi.fn();
const mockPlayTrack = vi.fn().mockResolvedValue(undefined);
const mockPause = vi.fn().mockResolvedValue(undefined);
const mockResume = vi.fn().mockResolvedValue(undefined);

function makeDescriptor(capabilities: Partial<ProviderCapabilities> = {}) {
  return {
    id: 'spotify' as ProviderId,
    name: 'Spotify',
    capabilities: {
      hasNativeQueueSync: false,
      hasExternalLink: false,
      ...capabilities,
    },
    playback: {
      providerId: 'spotify' as ProviderId,
      playTrack: mockPlayTrack,
      onQueueChanged: mockOnQueueChanged,
      pause: mockPause,
      resume: mockResume,
      seek: vi.fn(),
      next: vi.fn(),
      previous: vi.fn(),
      setVolume: vi.fn(),
      getState: vi.fn(),
      subscribe: vi.fn(),
    },
  };
}

const mockRegistryGet = vi.fn();

vi.mock('@/providers/registry', () => ({
  providerRegistry: { get: (...args: unknown[]) => mockRegistryGet(...args) },
}));

const mockToast = vi.fn();
vi.mock('sonner', () => ({ toast: (...args: unknown[]) => mockToast(...args) }));

vi.mock('@/services/sessionPersistence', () => ({
  loadSession: () => null,
}));

import { useProviderPlayback } from '../useProviderPlayback';
import { queueStore } from '@/stores/queueStore';
import { makeTrack as makeFixtureTrack } from '@/test/fixtures';
import { QuotaExceededError } from '@/providers/errors';

function makeTrack(id = 'track-1', provider: ProviderId = 'spotify'): MediaTrack {
  return makeFixtureTrack({
    id,
    provider,
    playbackRef: { provider, ref: `spotify:track:${id}` },
    durationMs: 180000,
    image: '',
  });
}

describe('useProviderPlayback — onQueueChanged capability gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls onQueueChanged when hasNativeQueueSync is true', async () => {
    // #given — provider declares hasNativeQueueSync
    const track = makeTrack();
    queueStore.replaceQueue([track], { currentIndex: 0 });
    mockRegistryGet.mockReturnValue(makeDescriptor({ hasNativeQueueSync: true }));

    const { result } = renderHook(() =>
      useProviderPlayback({}),
    );

    // #when
    await act(async () => {
      await result.current.playTrack(0);
    });

    // #then
    expect(mockOnQueueChanged).toHaveBeenCalledTimes(1);
    expect(mockOnQueueChanged).toHaveBeenCalledWith([track], 0);
  });

  it('does NOT call onQueueChanged when hasNativeQueueSync is false', async () => {
    // #given — provider does not declare hasNativeQueueSync
    const track = makeTrack();
    queueStore.replaceQueue([track], { currentIndex: 0 });
    mockRegistryGet.mockReturnValue(makeDescriptor({ hasNativeQueueSync: false }));

    const { result } = renderHook(() =>
      useProviderPlayback({}),
    );

    // #when
    await act(async () => {
      await result.current.playTrack(0);
    });

    // #then
    expect(mockOnQueueChanged).not.toHaveBeenCalled();
  });

  it('does NOT call onQueueChanged when hasNativeQueueSync is absent', async () => {
    // #given — provider omits hasNativeQueueSync entirely
    const track = makeTrack();
    queueStore.replaceQueue([track], { currentIndex: 0 });
    mockRegistryGet.mockReturnValue(makeDescriptor({}));

    const { result } = renderHook(() =>
      useProviderPlayback({}),
    );

    // #when
    await act(async () => {
      await result.current.playTrack(0);
    });

    // #then
    expect(mockOnQueueChanged).not.toHaveBeenCalled();
  });
});

describe('useProviderPlayback — quota exceeded', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows a toast and does not skip ahead when the provider quota is used up', async () => {
    // #given
    vi.useFakeTimers();
    queueStore.replaceQueue([makeTrack('a'), makeTrack('b'), makeTrack('c')], { currentIndex: 0 });
    mockRegistryGet.mockReturnValue(makeDescriptor());
    mockPlayTrack.mockRejectedValueOnce(new QuotaExceededError('spotify', Date.now() + 600_000));
    const { result } = renderHook(() => useProviderPlayback({}));

    // #when
    await act(async () => {
      await result.current.playTrack(0, true);
      await vi.advanceTimersByTimeAsync(10_000);
    });

    // #then
    expect(mockPlayTrack).toHaveBeenCalledTimes(1);
    expect(mockToast).toHaveBeenCalledWith(
      expect.stringContaining("Spotify isn't accepting requests right now"),
      { id: 'provider-quota-toast' },
    );
    vi.useRealTimers();
  });
});
