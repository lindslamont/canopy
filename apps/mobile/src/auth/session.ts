import { refreshAuthTokens } from './oidc';
import {
  clearAuthTokens,
  getStoredAuthTokens,
  isAccessTokenExpired,
  storeAuthTokens,
} from './tokenStorage';

let pending: Promise<string | null> | undefined;
let onExpired: (() => void) | undefined;

export function watchSessionExpiry(handler: () => void) {
  onExpired = handler;
  return () => {
    if (onExpired === handler) onExpired = undefined;
  };
}

async function resolveToken(): Promise<string | null> {
  const tokens = await getStoredAuthTokens();
  if (!tokens) return null;
  if (!isAccessTokenExpired(tokens.accessTokenExpiresAt))
    return tokens.accessToken;

  if (tokens.refreshToken) {
    try {
      const renewed = await refreshAuthTokens(tokens.refreshToken);
      // A sign-out or new login during the request supersedes this session.
      const current = await getStoredAuthTokens();
      if (current?.accessToken !== tokens.accessToken) return null;
      await storeAuthTokens(renewed);
      return renewed.accessToken;
    } catch (error) {
      const { code, message } = error as { code?: string; message?: string };
      if (code !== 'invalid_grant' && message !== 'invalid_grant') {
        // Keep the session during temporary network failures.
        if (!isAccessTokenExpired(tokens.accessTokenExpiresAt, new Date(), 0)) {
          return tokens.accessToken;
        }
        throw error;
      }
    }
  }

  const current = await getStoredAuthTokens();
  if (current?.accessToken === tokens.accessToken) {
    await clearAuthTokens();
    onExpired?.();
  }
  return null;
}

// Concurrent map, search and detail requests share a single token rotation.
export function sessionAccessToken(): Promise<string | null> {
  pending ??= resolveToken().finally(() => {
    pending = undefined;
  });
  return pending;
}
