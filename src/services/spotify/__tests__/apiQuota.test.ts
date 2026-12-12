import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../auth', () => ({
  spotifyAuth: {
    refreshAccessToken: vi.fn(),
    getAccessToken: vi.fn(),
    reportUnauthorized: vi.fn(),
  },
}));

function quotaResponse(retryAfter?: string): Response {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (retryAfter) headers['Retry-After'] = retryAfter;
  return new Response(
    JSON.stringify({ error: { status: 429, message: 'Quota exceeded', reason: 'QUOTA_EXCEEDED' } }),
    { status: 429, statusText: 'Too Many Requests', headers },
  );
}

function okResponse(body: unknown = { ok: true }): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function freshApi() {
  vi.resetModules();
  return await import('../api');
}

const URL = 'https://api.spotify.com/v1/me';

describe('spotifyApiRequest — QUOTA_EXCEEDED', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-07T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('throws SpotifyQuotaExceededError with retryAt from Retry-After', async () => {
    // #given
    const api = await freshApi();
    fetchMock.mockResolvedValueOnce(quotaResponse('120'));

    // #when
    const promise = api.spotifyApiRequest(URL, 'token');

    // #then
    await expect(promise).rejects.toBeInstanceOf(api.SpotifyQuotaExceededError);
    await expect(promise).rejects.toMatchObject({
      status: 429,
      retryAt: Date.now() + 120_000,
    });
  });

  it('fails fast without calling fetch while the quota window is open', async () => {
    // #given
    const api = await freshApi();
    fetchMock.mockResolvedValueOnce(quotaResponse('120'));
    await expect(api.spotifyApiRequest(URL, 'token')).rejects.toBeInstanceOf(api.SpotifyQuotaExceededError);

    // #when
    vi.setSystemTime(Date.now() + 60_000);
    const second = api.spotifyApiRequest(URL, 'token', { method: 'POST' });

    // #then
    await expect(second).rejects.toBeInstanceOf(api.SpotifyQuotaExceededError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sends requests again once Retry-After has passed', async () => {
    // #given
    const api = await freshApi();
    fetchMock.mockResolvedValueOnce(quotaResponse('120'));
    await expect(api.spotifyApiRequest(URL, 'token')).rejects.toBeInstanceOf(api.SpotifyQuotaExceededError);

    // #when
    vi.setSystemTime(Date.now() + 121_000);
    fetchMock.mockResolvedValueOnce(okResponse({ id: 'me' }));
    const result = await api.spotifyApiRequest<{ id: string }>(URL, 'token');

    // #then
    expect(result).toEqual({ id: 'me' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('waits an hour when Retry-After is missing', async () => {
    // #given
    const api = await freshApi();
    fetchMock.mockResolvedValueOnce(quotaResponse());

    // #when / #then
    await expect(api.spotifyApiRequest(URL, 'token')).rejects.toMatchObject({
      retryAt: Date.now() + 60 * 60 * 1000,
    });
  });

  it('treats a plain 429 as rate limiting, not quota', async () => {
    // #given
    const api = await freshApi();
    fetchMock.mockResolvedValueOnce(
      new Response('rate limited', { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '1' } }),
    );

    // #when
    const promise = api.spotifyApiRequest(URL, 'token');

    // #then
    await expect(promise).rejects.toBeInstanceOf(api.SpotifyApiError);
    await expect(promise).rejects.not.toBeInstanceOf(api.SpotifyQuotaExceededError);
    expect(() => api.assertQuotaAvailable()).not.toThrow();
  });

  it('markQuotaExceeded makes assertQuotaAvailable throw until the window passes', async () => {
    // #given
    const api = await freshApi();

    // #when
    const err = api.markQuotaExceeded('30');

    // #then
    expect(err).toBeInstanceOf(api.SpotifyQuotaExceededError);
    expect(() => api.assertQuotaAvailable()).toThrow(api.SpotifyQuotaExceededError);
    vi.setSystemTime(Date.now() + 31_000);
    expect(() => api.assertQuotaAvailable()).not.toThrow();
  });
});
