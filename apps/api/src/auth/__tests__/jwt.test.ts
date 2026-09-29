import crypto from 'crypto';
import { GraphQLError } from 'graphql';
import jwt from 'jsonwebtoken';
import jwksClient from 'jwks-rsa';
import type { Config } from '../../config/env';
import { getDbPool } from '../../db/pool';
import { authenticateRequest } from '../jwt';

jest.mock('jwks-rsa', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../../db/pool', () => ({
  getDbPool: jest.fn(),
}));

const mockedJwksClient = jwksClient as jest.MockedFunction<typeof jwksClient>;
const mockedGetDbPool = getDbPool as jest.MockedFunction<typeof getDbPool>;

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const testConfig: Config = {
  nodeEnv: 'test',
  port: 4000,
  apiBaseUrl: 'http://localhost:4000',
  corsAllowedOrigins: [],
  apolloSandboxEnabled: false,
  oidcIssuerUrl: 'http://localhost:8080/realms/geo-content',
  oidcJwksUri: 'http://localhost:8080/realms/geo-content/protocol/openid-connect/certs',
  oidcAudience: 'geo-content-api',
  oidcExpectedIssuer: 'http://localhost:8080/realms/geo-content',
  geocoding: {
    adapter: 'fixture',
    fixturePath: './src/geocoding/fixtures/locations.json',
    nominatimBaseUrl: 'https://nominatim.openstreetmap.org',
    nominatimUserAgent: 'geo-content-platform-test/1.0',
    maxResults: 10,
  },
  redis: {
    host: 'localhost',
    port: 6379,
    password: undefined,
    db: 0,
    defaultTtlSeconds: 60,
  },
  s3: {
    endpoint: 'http://localhost:9000',
    region: 'us-east-1',
    accessKeyId: 'minioadmin',
    secretAccessKey: 'minioadmin',
    mediaBucket: 'geo-content-media',
    forcePathStyle: true,
    presignedPutExpiresSeconds: 900,
    presignedGetExpiresSeconds: 3600,
  },
};

function signAccessToken(
  payload: Record<string, unknown> = {},
  options: jwt.SignOptions = {},
): string {
  return jwt.sign(
    {
      sub: 'auth-subject-1',
      preferred_username: 'Test.User',
      name: 'Test User',
      realm_access: { roles: ['user'] },
      ...payload,
    },
    privateKey,
    {
      algorithm: 'RS256',
      audience: testConfig.oidcAudience,
      expiresIn: '5m',
      issuer: testConfig.oidcExpectedIssuer,
      keyid: 'test-key-id',
      ...options,
    },
  );
}

function expectUnauthenticated(error: unknown, messagePart: string): void {
  expect(error).toBeInstanceOf(GraphQLError);
  const graphQLError = error as GraphQLError;
  expect(graphQLError.message).toContain(messagePart);
  expect(graphQLError.extensions.code).toBe('UNAUTHENTICATED');
}

describe('authenticateRequest', () => {
  const query = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();

    mockedJwksClient.mockReturnValue({
      getSigningKey: jest.fn((_kid, callback) => {
        callback(null, { getPublicKey: () => publicKey });
      }),
    } as unknown as ReturnType<typeof jwksClient>);

    mockedGetDbPool.mockReturnValue({
      query,
    } as unknown as ReturnType<typeof getDbPool>);
  });

  it('returns an authenticated context for a valid Bearer token', async () => {
    query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [
        {
          id: 'profile-1',
          auth_subject: 'auth-subject-1',
          username: 'test.user',
          display_name: 'Test User',
        },
      ],
    });
    const token = signAccessToken();

    const context = await authenticateRequest(`Bearer ${token}`, testConfig);

    expect(context.token).toBe(token);
    expect(context.user).toMatchObject({
      id: 'profile-1',
      subject: 'auth-subject-1',
      username: 'test.user',
      displayName: 'Test User',
      roles: ['user'],
    });
    expect(context.user?.claims.sub).toBe('auth-subject-1');
    expect(query).toHaveBeenCalledWith(expect.stringContaining('FROM user_profile'), [
      'auth-subject-1',
    ]);
  });

  it('rejects an expired token', async () => {
    const token = signAccessToken({}, { expiresIn: -10 });

    try {
      await authenticateRequest(`Bearer ${token}`, testConfig);
      throw new Error('Expected authenticateRequest to reject.');
    } catch (error) {
      expectUnauthenticated(error, 'jwt expired');
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects a token from the wrong issuer', async () => {
    const token = signAccessToken({}, { issuer: 'http://localhost:8080/realms/other' });

    try {
      await authenticateRequest(`Bearer ${token}`, testConfig);
      throw new Error('Expected authenticateRequest to reject.');
    } catch (error) {
      expectUnauthenticated(error, 'jwt issuer invalid');
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('returns an anonymous context when the Authorization header is missing', async () => {
    await expect(authenticateRequest(undefined, testConfig)).resolves.toEqual({
      token: null,
      user: null,
    });
    expect(mockedJwksClient).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });
});
