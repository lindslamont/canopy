import * as Keychain from 'react-native-keychain';
import type { AuthTokens } from './types';

const TOKEN_SERVICE = 'geo-content.auth-tokens';
const TOKEN_USERNAME = 'oidc-session';

export function isAccessTokenExpired(
  expiresAt: string,
  now: Date = new Date(),
  skewMs = 60_000,
): boolean {
  const expiryTime = Date.parse(expiresAt);
  if (Number.isNaN(expiryTime)) {
    return true;
  }

  return expiryTime - skewMs <= now.getTime();
}

export async function storeAuthTokens(tokens: AuthTokens): Promise<void> {
  await Keychain.setGenericPassword(TOKEN_USERNAME, JSON.stringify(tokens), {
    service: TOKEN_SERVICE,
  });
}

export async function getStoredAuthTokens(): Promise<AuthTokens | null> {
  const credentials = await Keychain.getGenericPassword({ service: TOKEN_SERVICE });
  if (!credentials) {
    return null;
  }

  try {
    return JSON.parse(credentials.password) as AuthTokens;
  } catch {
    await clearAuthTokens();
    return null;
  }
}

export async function getStoredAccessToken(): Promise<string | null> {
  const tokens = await getStoredAuthTokens();
  if (!tokens || isAccessTokenExpired(tokens.accessTokenExpiresAt)) {
    return null;
  }

  return tokens.accessToken;
}

export async function clearAuthTokens(): Promise<void> {
  await Keychain.resetGenericPassword({ service: TOKEN_SERVICE });
}
