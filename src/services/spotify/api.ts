import type { PaginatedResponse } from './types';
import { SPOTIFY_QUOTA_WAIT_S, SPOTIFY_RATE_LIMIT_WAIT_S } from '@/constants/spotify';
import { spotifyAuth } from './auth';
import { AuthExpiredError } from '@/types/providerErrors';
import { STORAGE_KEYS } from '@/constants/storage';
import { parseSpotifyApiErrorBody } from '@/utils/spotifyApiErrorBody';
import { readLocalStorageRaw, writeLocalStorageRaw } from '@/utils/persistedStorage';
import { logCaughtError } from '@/utils/logCaughtError';

/**
 * Structured error thrown for any non-OK Spotify Web API response.
 * Carries the HTTP `status` so downstream consumers can branch on the status
 * code without parsing the error message string. The message format is kept
 * stable (`Spotify API error: <status> <statusText>`) so log/breadcrumb queries
 * targeting the legacy generic-Error message continue to match.
 */
export class SpotifyApiError extends Error {
  readonly status: number;
  readonly statusText: string;
  constructor(status: number, statusText: string, message?: string) {
    super(message ?? `Spotify API error: ${status} ${statusText}`);
    this.name = 'SpotifyApiError';
    this.status = status;
    this.statusText = statusText;
  }
}

/**
 * Thrown when Spotify reports the developer account's shared quota is used up
 * (a 429 whose body has `reason: "QUOTA_EXCEEDED"`), and for every request
 * until `retryAt`. Spotify asks apps not to retry these automatically, so
 * requests fail fast instead of waiting out the window.
 */
export class SpotifyQuotaExceededError extends SpotifyApiError {
  readonly retryAt: number;
  constructor(retryAt: number) {
    super(429, 'Too Many Requests', 'Spotify API quota exceeded');
    this.name = 'SpotifyQuotaExceededError';
    this.retryAt = retryAt;
  }
}

// =============================================================================
// Rate Limiting & Request Deduplication
// =============================================================================

/**
 * In-flight request deduplication: if the same URL+method combo is already
 * being fetched, return the existing promise instead of firing a second request.
 */
const inflightRequests = new Map<string, Promise<unknown>>();

function getInflightKey(url: string, method: string): string {
  return `${method}:${url}`;
}

/**
 * Rate-limit state: tracks 429 back-off per domain.
 * When we receive a 429, we record a "retry-after" timestamp and
 * reject immediately until that timestamp has passed.
 */
let rateLimitedUntil = 0;

/**
 * Quota state: no requests are sent until this timestamp passes. Persisted so a
 * reload doesn't resend the library loads against a quota that is still used up.
 */
let quotaExceededUntil = readPersistedQuotaUntil();

function readPersistedQuotaUntil(): number {
  const until = Number(readLocalStorageRaw(STORAGE_KEYS.SPOTIFY_QUOTA_UNTIL));
  return Number.isFinite(until) && until > Date.now() ? until : 0;
}

function retryAfterMs(response: Response, fallbackS: number): number {
  const seconds = parseInt(response.headers.get('Retry-After') ?? '', 10);
  return (isNaN(seconds) ? fallbackS : Math.max(seconds, 1)) * 1000;
}

/**
 * Records that the account's quota is used up, so no request is sent until
 * Retry-After has passed, and returns the error to throw.
 */
export function markQuotaExceeded(retryAfterHeader: string | null): SpotifyQuotaExceededError {
  const seconds = parseInt(retryAfterHeader ?? '', 10);
  const waitS = isNaN(seconds) ? SPOTIFY_QUOTA_WAIT_S : Math.max(seconds, 1);
  quotaExceededUntil = Date.now() + waitS * 1000;
  writeLocalStorageRaw(STORAGE_KEYS.SPOTIFY_QUOTA_UNTIL, String(quotaExceededUntil));
  console.warn(`[spotify] 429 quota exceeded — pausing requests until ${new Date(quotaExceededUntil).toISOString()}`);
  return new SpotifyQuotaExceededError(quotaExceededUntil);
}

/** Throws while the account's quota is used up; Spotify asks apps not to retry automatically. */
export function assertQuotaAvailable(): void {
  if (Date.now() < quotaExceededUntil) {
    throw new SpotifyQuotaExceededError(quotaExceededUntil);
  }
}

async function isQuotaExceeded(response: Response): Promise<boolean> {
  if (response.status !== 429) return false;
  try {
    const text = await response.clone().text();
    return parseSpotifyApiErrorBody(text)?.reason === 'QUOTA_EXCEEDED';
  } catch (err) {
    // An unreadable body falls through to ordinary rate-limit handling.
    logCaughtError('spotify.api.isQuotaExceeded', err);
    return false;
  }
}

/**
 * The only way the app calls the Spotify Web API. Fails fast while the quota is
 * used up, and records a QUOTA_EXCEEDED response so every later call does too.
 * The check runs immediately before `fetch`, so a request that slept through a
 * rate-limit backoff can't slip out after another request opened the window.
 */
export async function spotifyFetch(url: string, init: RequestInit): Promise<Response> {
  assertQuotaAvailable();
  const response = await fetch(url, init);
  if (await isQuotaExceeded(response)) {
    throw markQuotaExceeded(response.headers.get('Retry-After'));
  }
  return response;
}

function isRateLimited(): boolean {
  return Date.now() < rateLimitedUntil;
}

function handleRateLimitResponse(response: Response): void {
  if (response.status === 429) {
    const waitMs = retryAfterMs(response, SPOTIFY_RATE_LIMIT_WAIT_S);
    rateLimitedUntil = Date.now() + waitMs;
    console.warn(`[spotify] 429 rate-limited — backing off for ${waitMs}ms`);
  }
}

// =============================================================================
// Library URLs
// =============================================================================

const LIBRARY_URL = 'https://api.spotify.com/v1/me/library';

function urisQuery(uris: string[]): string {
  return `uris=${uris.map(encodeURIComponent).join(',')}`;
}

/** `PUT` saves and `DELETE` removes these items (at most 40 Spotify URIs). */
export function libraryItemsUrl(uris: string[]): string {
  return `${LIBRARY_URL}?${urisQuery(uris)}`;
}

/** Returns one boolean per URI, in order (at most 40 Spotify URIs). */
export function libraryContainsUrl(uris: string[]): string {
  return `${LIBRARY_URL}/contains?${urisQuery(uris)}`;
}

// =============================================================================
// API Request Functions
// =============================================================================

async function executeApiRequest<T>(
  url: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await spotifyFetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });

  // Track 429s and set backoff
  handleRateLimitResponse(response);

  if (!response.ok) {
    throw new SpotifyApiError(response.status, response.statusText);
  }

  // TODO: callers' return-type generic `T` should widen to `T | undefined`
  // to honestly model 204/empty-body responses. Ripple touches 7+ files (every caller of
  // `spotifyApiRequest`), so deferred.
  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }
  try {
    return JSON.parse(text) as T;
  } catch (err) {
    // Some successful write endpoints (e.g. player seek/pause) occasionally
    // return a non-JSON body instead of a clean 204, so a void-returning caller
    // has nothing to parse. Only swallow when the body wasn't declared JSON —
    // a malformed *application/json* body is a real error and still throws.
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return undefined as T;
    }
    throw err;
  }
}

/**
 * Wrap a single `executeApiRequest` call with one-shot retry-after-refresh on
 * 401: on the first 401 we force a token refresh and re-issue the request with
 * the freshly-minted access token; on a second 401 we throw `AuthExpiredError`
 * and notify the auth layer via `reportUnauthorized()`, which logs out and
 * dispatches `SESSION_EXPIRED_EVENT`.
 *
 * Refresh-endpoint failures are split: a terminal 400/401 from
 * `accounts.spotify.com/api/token` (`performRefresh` already cleared
 * `tokenData` and called `reportUnauthorized()`) escalates to
 * `AuthExpiredError`. Any other refresh exception (network blip, 5xx) is
 * treated as transient — we rethrow the original `SpotifyApiError(401)` so
 * the caller can retry later without the user being logged out. This mirrors
 * `performRefresh`'s policy of only treating 400/401 from the refresh
 * endpoint as terminal.
 *
 * Non-401 errors from the resource request propagate as `SpotifyApiError`
 * (transient — no logout).
 */
async function executeWithAuthRetry<T>(
  url: string,
  token: string,
  options: RequestInit,
): Promise<T> {
  try {
    return await executeApiRequest<T>(url, token, options);
  } catch (err) {
    if (!(err instanceof SpotifyApiError) || err.status !== 401) {
      throw err;
    }

    let refreshedToken: string;
    try {
      await spotifyAuth.refreshAccessToken();
      const next = spotifyAuth.getAccessToken();
      if (!next) {
        spotifyAuth.reportUnauthorized();
        throw new AuthExpiredError('spotify');
      }
      refreshedToken = next;
    } catch (refreshErr) {
      if (refreshErr instanceof AuthExpiredError) throw refreshErr;
      if (spotifyAuth.getAccessToken() === null) {
        throw new AuthExpiredError('spotify');
      }
      throw err;
    }

    try {
      return await executeApiRequest<T>(url, refreshedToken, options);
    } catch (retryErr) {
      if (retryErr instanceof SpotifyApiError && retryErr.status === 401) {
        spotifyAuth.reportUnauthorized();
        throw new AuthExpiredError('spotify');
      }
      throw retryErr;
    }
  }
}

export async function spotifyApiRequest<T>(
  url: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  assertQuotaAvailable();

  // Reject immediately if we're in a rate-limit back-off window
  if (isRateLimited()) {
    const waitMs = rateLimitedUntil - Date.now();
    console.warn(`[spotify] Rate-limited — waiting ${waitMs}ms before retrying`);
    await new Promise(resolve => setTimeout(resolve, waitMs));
  }

  const method = (options.method ?? 'GET').toUpperCase();

  // Deduplicate concurrent GET requests for the same URL
  if (method === 'GET') {
    const key = getInflightKey(url, method);
    const existing = inflightRequests.get(key);
    if (existing) {
      return existing as Promise<T>;
    }

    const promise = executeWithAuthRetry<T>(url, token, options).finally(() => {
      inflightRequests.delete(key);
    });
    inflightRequests.set(key, promise);
    return promise;
  }

  return executeWithAuthRetry<T>(url, token, options);
}

export async function fetchAllPaginated<TItem, TResult>(
  initialUrl: string,
  token: string,
  transformItem: (item: TItem) => TResult | null,
  options?: { signal?: AbortSignal; maxItems?: number }
): Promise<TResult[]> {
  const results: TResult[] = [];
  let nextUrl: string | null = initialUrl;

  while (nextUrl) {
    if (options?.signal?.aborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }

    const data: PaginatedResponse<TItem> = await spotifyApiRequest<PaginatedResponse<TItem>>(
      nextUrl,
      token,
      options?.signal ? { signal: options.signal } : {},
    );

    for (const item of data.items ?? []) {
      if (options?.maxItems && results.length >= options.maxItems) {
        return results;
      }
      const transformed = transformItem(item);
      if (transformed !== null) {
        results.push(transformed);
      }
    }

    nextUrl = data.next;
  }

  return results;
}
