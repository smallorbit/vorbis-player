import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { STORAGE_KEYS } from '@/constants/storage';
import { removeLocalStorageKey, writeLocalStorageJson } from '@/utils/persistedStorage';
import { useSessionPersistence } from '../useSessionPersistence';

function renderSessionHook() {
  return renderHook(() =>
    useSessionPersistence(null, '', [], [], 0, undefined, undefined, undefined, undefined, 0),
  );
}

describe('useSessionPersistence — lastSession', () => {
  it('drops the saved session when the logout purge removes it', () => {
    // #given — a saved session shown on the Resume card
    writeLocalStorageJson(STORAGE_KEYS.LAST_SESSION, {
      selection: { type: 'collection', ref: { provider: 'spotify', kind: 'playlist', id: 'p1' } },
      collectionName: 'Mix',
      trackIndex: 0,
      savedAt: Date.now(),
    });
    const { result } = renderSessionHook();
    expect(result.current.lastSession?.collectionName).toBe('Mix');

    // #when
    act(() => {
      removeLocalStorageKey(STORAGE_KEYS.LAST_SESSION);
    });

    // #then
    expect(result.current.lastSession).toBeNull();
  });
});
