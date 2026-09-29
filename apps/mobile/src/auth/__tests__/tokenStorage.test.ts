import * as Keychain from 'react-native-keychain';
import {
  clearAuthTokens,
  getStoredAccessToken,
  getStoredAuthTokens,
  isAccessTokenExpired,
  storeAuthTokens,
} from '../tokenStorage';
import type { AuthTokens } from '../types';

jest.mock('react-native-keychain', () => ({
  getGenericPassword: jest.fn(),
  resetGenericPassword: jest.fn(),
  setGenericPassword: jest.fn(),
}));

const mockedKeychain = Keychain as jest.Mocked<typeof Keychain>;

const tokens: AuthTokens = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  idToken: 'id-token',
  accessTokenExpiresAt: '2026-09-29T13:00:00.000Z',
};

describe('tokenStorage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('stores and reads auth tokens from secure storage', async () => {
    mockedKeychain.getGenericPassword.mockResolvedValueOnce({
      username: 'oidc-session',
      password: JSON.stringify(tokens),
      service: 'geo-content.auth-tokens',
      storage: 'mock',
    });

    await storeAuthTokens(tokens);
    await expect(getStoredAuthTokens()).resolves.toEqual(tokens);

    expect(mockedKeychain.setGenericPassword).toHaveBeenCalledWith(
      'oidc-session',
      JSON.stringify(tokens),
      { service: 'geo-content.auth-tokens' },
    );
  });

  it('returns null access token when the stored token is expired', async () => {
    mockedKeychain.getGenericPassword.mockResolvedValueOnce({
      username: 'oidc-session',
      password: JSON.stringify({
        ...tokens,
        accessTokenExpiresAt: '2026-09-29T11:00:00.000Z',
      }),
      service: 'geo-content.auth-tokens',
      storage: 'mock',
    });

    jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00.000Z'));

    await expect(getStoredAccessToken()).resolves.toBeNull();

    jest.useRealTimers();
  });

  it('returns access token when it is still valid outside the expiry skew', async () => {
    mockedKeychain.getGenericPassword.mockResolvedValueOnce({
      username: 'oidc-session',
      password: JSON.stringify(tokens),
      service: 'geo-content.auth-tokens',
      storage: 'mock',
    });

    jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:58:00.000Z'));

    await expect(getStoredAccessToken()).resolves.toBe('access-token');

    jest.useRealTimers();
  });

  it('treats invalid expiry strings as expired', () => {
    expect(isAccessTokenExpired('not-a-date')).toBe(true);
  });

  it('clears auth tokens from secure storage', async () => {
    await clearAuthTokens();
    expect(mockedKeychain.resetGenericPassword).toHaveBeenCalledWith({
      service: 'geo-content.auth-tokens',
    });
  });
});
