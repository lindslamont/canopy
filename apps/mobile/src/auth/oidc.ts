import { authorize, refresh } from 'react-native-app-auth';
import { mobileConfig } from '../config/env';
import type { AuthTokens, SocialProvider } from './types';

const redirectUrl = 'geo-content://auth/callback';
const scopes = ['openid', 'profile', 'email'];

function providerHint(provider?: SocialProvider): Record<string, string> | undefined {
  return provider ? { kc_idp_hint: provider } : undefined;
}

function oidcConfig(provider?: SocialProvider) {
  return {
    issuer: mobileConfig.oidcIssuerUrl,
    clientId: mobileConfig.oidcClientId,
    redirectUrl,
    scopes,
    additionalParameters: providerHint(provider),
  };
}

export async function signInWithOidc(provider?: SocialProvider): Promise<AuthTokens> {
  const result = await authorize(oidcConfig(provider));
  return {
    accessToken: result.accessToken,
    refreshToken: result.refreshToken ?? null,
    idToken: result.idToken ?? null,
    accessTokenExpiresAt: result.accessTokenExpirationDate,
  };
}

export async function refreshAuthTokens(refreshToken: string): Promise<AuthTokens> {
  const result = await refresh(oidcConfig(), { refreshToken });
  return {
    accessToken: result.accessToken,
    refreshToken: result.refreshToken ?? refreshToken,
    idToken: result.idToken ?? null,
    accessTokenExpiresAt: result.accessTokenExpirationDate,
  };
}
