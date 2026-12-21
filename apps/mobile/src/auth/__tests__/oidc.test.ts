import { authorize, refresh } from 'react-native-app-auth';
import { mobileConfig } from '../../config/env';
import { refreshAuthTokens, signInWithOidc } from '../oidc';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('react-native-app-auth', () => ({
  authorize: jest.fn().mockResolvedValue({}),
  refresh: jest.fn().mockResolvedValue({}),
}));

const originalIssuer = mobileConfig.oidcIssuerUrl;
const localIssuer = 'http://localhost:8080/realms/geo-content';

afterEach(() => {
  mobileConfig.oidcIssuerUrl = originalIssuer;
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

it('allows the Android debug realm for login and refresh', async () => {
  mobileConfig.oidcIssuerUrl = localIssuer;
  await signInWithOidc();
  await refreshAuthTokens('test-token');
  const config = expect.objectContaining({
    issuer: localIssuer,
    redirectUrl: 'geo-content://auth/callback',
    dangerouslyAllowInsecureHttpRequests: true,
  });
  expect(authorize).toHaveBeenCalledWith(config);
  expect(refresh).toHaveBeenCalledWith(config, { refreshToken: 'test-token' });
});

it('rejects even the local HTTP realm in release builds', async () => {
  jest.replaceProperty(
    globalThis as typeof globalThis & { __DEV__: boolean },
    '__DEV__',
    false
  );
  mobileConfig.oidcIssuerUrl = localIssuer;
  await expect(signInWithOidc()).rejects.toThrow('HTTPS');
  await expect(refreshAuthTokens('test-token')).rejects.toThrow('HTTPS');
  expect(authorize).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
});

it('rejects other HTTP issuers before starting native discovery', async () => {
  mobileConfig.oidcIssuerUrl = 'http://example.org/realms/geo-content';
  await expect(signInWithOidc()).rejects.toThrow('HTTPS');
  expect(authorize).not.toHaveBeenCalled();
});

it('keeps transport checks enabled for HTTPS issuers', async () => {
  mobileConfig.oidcIssuerUrl = 'https://example.org/realms/geo-content';
  await signInWithOidc();
  expect(authorize).toHaveBeenCalledWith(
    expect.objectContaining({ dangerouslyAllowInsecureHttpRequests: false })
  );
});
