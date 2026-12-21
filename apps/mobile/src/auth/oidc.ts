import { Platform } from 'react-native';
import { authorize, refresh } from 'react-native-app-auth';
import { mobileConfig } from '../config/env';
import type { AuthTokens, SocialProvider } from './types';

const redirectUrl = 'geo-content://auth/callback';
const scopes = ['openid', 'profile', 'email'];

function providerHint(
  provider?: SocialProvider
): Record<string, string> | undefined {
  return provider ? { kc_idp_hint: provider } : undefined;
}

function oidcConfig(provider?: SocialProvider) {
  const issuer = mobileConfig.oidcIssuerUrl;
  // The emulator reaches the Compose realm through adb reverse on port 8080.
  const localAndroid =
    __DEV__ &&
    Platform.OS === 'android' &&
    issuer === 'http://localhost:8080/realms/geo-content';
  // Android AppAuth throws on its discovery thread before JS can catch the failure.
  if (
    Platform.OS === 'android' &&
    !localAndroid &&
    !issuer.startsWith('https://')
  ) {
    throw new Error(
      'Android sign-in requires an HTTPS issuer outside local development.'
    );
  }
  return {
    issuer,
    dangerouslyAllowInsecureHttpRequests: localAndroid,
    clientId: mobileConfig.oidcClientId,
    redirectUrl,
    scopes,
    additionalParameters: providerHint(provider),
  };
}

export async function signInWithOidc(
  provider?: SocialProvider
): Promise<AuthTokens> {
  const result = await authorize(oidcConfig(provider));
  return {
    accessToken: result.accessToken,
    refreshToken: result.refreshToken ?? null,
    idToken: result.idToken ?? null,
    accessTokenExpiresAt: result.accessTokenExpirationDate,
  };
}

export async function refreshAuthTokens(
  refreshToken: string
): Promise<AuthTokens> {
  const result = await refresh(oidcConfig(), { refreshToken });
  return {
    accessToken: result.accessToken,
    refreshToken: result.refreshToken ?? refreshToken,
    idToken: result.idToken ?? null,
    accessTokenExpiresAt: result.accessTokenExpirationDate,
  };
}
