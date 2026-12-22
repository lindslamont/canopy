import { sessionAccessToken, watchSessionExpiry } from '../session';
import { refreshAuthTokens } from '../oidc';
import {
  clearAuthTokens,
  getStoredAuthTokens,
  storeAuthTokens,
} from '../tokenStorage';

jest.mock('../oidc', () => ({ refreshAuthTokens: jest.fn() }));
jest.mock('../tokenStorage', () => ({
  ...jest.requireActual('../tokenStorage'),
  getStoredAuthTokens: jest.fn(),
  storeAuthTokens: jest.fn(),
  clearAuthTokens: jest.fn(),
}));
jest.mock('react-native-keychain', () => ({}));

const at = (seconds: number) => ({
  accessToken: 'old',
  refreshToken: 'renew',
  idToken: null,
  accessTokenExpiresAt: new Date(Date.now() + seconds * 1000).toISOString(),
});
const read = jest.mocked(getStoredAuthTokens);
const refresh = jest.mocked(refreshAuthTokens);
const expired = jest.fn();
let stop: () => void;
beforeEach(() => {
  jest.resetAllMocks();
  stop = watchSessionExpiry(expired);
});
afterEach(() => stop());

it('sends the valid token without refreshing', async () => {
  read.mockResolvedValue(at(300));
  await expect(sessionAccessToken()).resolves.toBe('old');
  expect(refresh).not.toHaveBeenCalled();
});

it.each([30, -120])(
  'shares one rotation for concurrent requests with %i seconds left',
  async (seconds) => {
    read.mockResolvedValue(at(seconds));
    const next = { ...at(300), accessToken: 'new', refreshToken: 'rotated' };
    refresh.mockResolvedValue(next);
    await expect(
      Promise.all([sessionAccessToken(), sessionAccessToken()])
    ).resolves.toEqual(['new', 'new']);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith('renew');
    expect(storeAuthTokens).toHaveBeenCalledWith(next);
  }
);
it('does not restore a session signed out during refresh', async () => {
  read.mockResolvedValueOnce(at(-1)).mockResolvedValueOnce(null);
  refresh.mockResolvedValue(at(300));
  await expect(sessionAccessToken()).resolves.toBeNull();
  expect(storeAuthTokens).not.toHaveBeenCalled();
});
it('keeps a valid token on a network failure and retries on the next request', async () => {
  read.mockResolvedValue(at(25));
  refresh
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ ...at(300), accessToken: 'new' });
  await expect(sessionAccessToken()).resolves.toBe('old');
  await expect(sessionAccessToken()).resolves.toBe('new');
  expect(clearAuthTokens).not.toHaveBeenCalled();
});
it('does not send an expired token or erase credentials when offline', async () => {
  read.mockResolvedValue(at(-1));
  refresh.mockRejectedValue(new Error('offline'));
  await expect(sessionAccessToken()).rejects.toThrow('offline');
  expect(clearAuthTokens).not.toHaveBeenCalled();
  expect(expired).not.toHaveBeenCalled();
});
it.each(['missing', 'rejected'])(
  'requires sign-in for a %s refresh token',
  async (reason) => {
    read.mockResolvedValue({
      ...at(-5),
      refreshToken: reason === 'missing' ? null : 'renew',
    });
    refresh.mockRejectedValue({ code: 'invalid_grant' });
    await expect(sessionAccessToken()).resolves.toBeNull();
    expect(clearAuthTokens).toHaveBeenCalledTimes(1);
    expect(expired).toHaveBeenCalledTimes(1);
  }
);
