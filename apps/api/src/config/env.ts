/**
 * Environment variable validation and configuration.
 * The API halts at startup with a clear error if any required variable is missing.
 */

const REQUIRED_ENV_VARS = [
  'NODE_ENV',
  'API_PORT',
  'OIDC_ISSUER_URL',
  'OIDC_AUDIENCE',
  'OIDC_EXPECTED_ISSUER',
] as const;

/**
 * Validates that all required environment variables are present.
 * Logs each missing variable and exits the process if any are absent.
 */
export function validateEnv(): void {
  const missing = REQUIRED_ENV_VARS.filter((key) => {
    const value = process.env[key];
    return value === undefined || value === '';
  });

  if (missing.length > 0) {
    console.error('❌  Startup aborted — required environment variables are missing:');
    for (const key of missing) {
      console.error(`   - ${key}`);
    }
    console.error('\nCopy .env.example to .env and fill in all required values.');
    process.exit(1);
  }
}

export interface Config {
  nodeEnv: string;
  port: number;
  apiBaseUrl: string;
  corsAllowedOrigins: string[];
  apolloSandboxEnabled: boolean;
  oidcIssuerUrl: string;
  oidcJwksUri: string;
  oidcAudience: string;
  oidcExpectedIssuer: string;
  geocoding: GeocodingConfig;
  redis: RedisConfig;
  s3: S3Config;
}

export interface S3Config {
  endpoint: string;
  publicEndpoint?: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  mediaBucket: string;
  forcePathStyle: boolean;
  presignedPutExpiresSeconds: number;
  presignedGetExpiresSeconds: number;
}

export interface RedisConfig {
  host: string;
  port: number;
  password: string | undefined;
  db: number;
  defaultTtlSeconds: number;
}

export type GeocodingAdapterName = 'fixture' | 'photon' | 'nominatim';

export interface GeocodingConfig {
  adapter: GeocodingAdapterName;
  fixturePath: string;
  photonBaseUrl?: string;
  nominatimBaseUrl: string;
  nominatimUserAgent: string;
  maxResults: number;
}

export function getConfig(): Config {
  const provider = process.env.GEOCODING_ADAPTER;
  return {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    port: parseInt(process.env.API_PORT ?? '4000', 10),
    apiBaseUrl: process.env.API_BASE_URL ?? 'http://localhost:4000',
    corsAllowedOrigins: (process.env.CORS_ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    apolloSandboxEnabled:
      process.env.APOLLO_SANDBOX_ENABLED === 'true' ||
      process.env.NODE_ENV === 'development',
    oidcIssuerUrl: process.env.OIDC_ISSUER_URL ?? '',
    oidcJwksUri:
      process.env.OIDC_JWKS_URI ??
      `${process.env.OIDC_ISSUER_URL ?? ''}/protocol/openid-connect/certs`,
    oidcAudience: process.env.OIDC_AUDIENCE ?? '',
    oidcExpectedIssuer: process.env.OIDC_EXPECTED_ISSUER ?? '',
    geocoding: {
      adapter: provider === 'photon' || provider === 'nominatim' ? provider : 'fixture',
      photonBaseUrl: process.env.PHOTON_BASE_URL,
      fixturePath:
        process.env.GEOCODING_FIXTURE_PATH ??
        './apps/api/src/geocoding/fixtures/locations.json',
      nominatimBaseUrl:
        process.env.NOMINATIM_BASE_URL ?? 'https://nominatim.openstreetmap.org',
      nominatimUserAgent:
        process.env.NOMINATIM_USER_AGENT ?? 'geo-content-platform/1.0',
      maxResults: parseInt(process.env.GEOCODING_MAX_RESULTS ?? '10', 10),
    },
    redis: {
      host: process.env.REDIS_HOST ?? 'localhost',
      port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
      password: process.env.REDIS_PASSWORD || undefined,
      db: parseInt(process.env.REDIS_DB ?? '0', 10),
      defaultTtlSeconds: parseInt(process.env.REDIS_DEFAULT_TTL_SECONDS ?? '60', 10),
    },
    s3: {
      publicEndpoint: process.env.S3_PUBLIC_ENDPOINT,
      endpoint: process.env.S3_ENDPOINT ?? 'http://localhost:9000',
      region: process.env.S3_REGION ?? 'us-east-1',
      accessKeyId: process.env.S3_ACCESS_KEY_ID ?? 'minioadmin',
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? 'minioadmin',
      mediaBucket: process.env.S3_MEDIA_BUCKET ?? 'geo-content-media',
      forcePathStyle: (process.env.S3_FORCE_PATH_STYLE ?? 'true') === 'true',
      presignedPutExpiresSeconds: parseInt(process.env.S3_PRESIGNED_PUT_EXPIRES_SECONDS ?? '900', 10),
      presignedGetExpiresSeconds: parseInt(process.env.S3_PRESIGNED_GET_EXPIRES_SECONDS ?? '3600', 10),
    },
  };
}
