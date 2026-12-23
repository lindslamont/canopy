import crypto from 'crypto';
import { GraphQLError } from 'graphql';
import jwt, { JwtHeader, JwtPayload, SigningKeyCallback } from 'jsonwebtoken';
import jwksClient from 'jwks-rsa';
import type { Config } from '../config/env';
import { getDbPool } from '../db/pool';

export interface AuthenticatedUser {
  id: string;
  subject: string;
  username: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  avatarKey?: string | null;
  createdAt: Date;
  roles: string[];
  claims: JwtPayload;
}

export interface AuthContext {
  token: string | null;
  user: AuthenticatedUser | null;
}

const USERNAME_PATTERN = /[^a-z0-9._-]/g;

function unauthorized(message: string): GraphQLError {
  return new GraphQLError(message, {
    extensions: { code: 'UNAUTHENTICATED' },
  });
}

function extractBearerToken(authorization: string | undefined): string | null {
  if (!authorization) return null;

  const [scheme, token] = authorization.split(' ');
  if (!scheme || !token || scheme.toLowerCase() !== 'bearer') {
    throw unauthorized('Authorization header must use Bearer token format.');
  }

  return token;
}

function getSigningKey(config: Config) {
  const client = jwksClient({
    jwksUri: config.oidcJwksUri,
    cache: true,
    cacheMaxEntries: 5,
    cacheMaxAge: 10 * 60 * 1000,
    rateLimit: true,
    jwksRequestsPerMinute: 10,
  });

  return (header: JwtHeader, callback: SigningKeyCallback) => {
    if (!header.kid) {
      callback(new Error('JWT header is missing kid.'));
      return;
    }

    client.getSigningKey(header.kid, (err, key) => {
      if (err) {
        callback(err);
        return;
      }

      callback(null, key?.getPublicKey());
    });
  };
}

function verifyJwt(token: string, config: Config): Promise<JwtPayload> {
  return new Promise((resolve, reject) => {
    jwt.verify(
      token,
      getSigningKey(config),
      {
        audience: config.oidcAudience,
        issuer: config.oidcExpectedIssuer || config.oidcIssuerUrl,
        algorithms: ['RS256'],
      },
      (err, decoded) => {
        if (err) {
          reject(unauthorized(`Invalid access token: ${err.message}`));
          return;
        }

        if (!decoded || typeof decoded === 'string') {
          reject(unauthorized('Invalid access token payload.'));
          return;
        }

        resolve(decoded);
      },
    );
  });
}

function getRoles(claims: JwtPayload): string[] {
  const realmRoles = claims.realm_access;
  if (
    realmRoles &&
    typeof realmRoles === 'object' &&
    Array.isArray((realmRoles as { roles?: unknown }).roles)
  ) {
    return (realmRoles as { roles: string[] }).roles;
  }

  return [];
}

function claimString(claims: JwtPayload, key: string): string | null {
  const value = claims[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function baseUsername(claims: JwtPayload): string {
  const preferred =
    claimString(claims, 'preferred_username') ??
    claimString(claims, 'email')?.split('@')[0] ??
    'user';

  const normalized = preferred.toLowerCase().replace(USERNAME_PATTERN, '').slice(0, 32);
  return normalized || 'user';
}

function suffixForSubject(subject: string): string {
  return crypto.createHash('sha256').update(subject).digest('hex').slice(0, 8);
}

async function getOrCreateUserProfile(
  subject: string,
  claims: JwtPayload,
  roles: string[],
): Promise<AuthenticatedUser> {
  const pool = getDbPool();
  const existing = await pool.query(
    `
    SELECT u.id, u.auth_subject, u.username, u.display_name, u.bio, u.created_at,
           a.object_key AS avatar_key
    FROM user_profile u
    LEFT JOIN media_asset a ON a.id=u.avatar_media_asset_id AND a.owner_user_id=u.id
      AND a.kind='IMAGE' AND a.status='READY' AND a.deleted_at IS NULL
    WHERE u.auth_subject = $1 AND u.deleted_at IS NULL
    `,
    [subject],
  );

  if (existing.rowCount && existing.rows[0]) {
    const row = existing.rows[0];
    return {
      id: row.id,
      subject: row.auth_subject,
      username: row.username,
      displayName: row.display_name,
      bio: row.bio,
      avatarUrl: null,
      avatarKey: row.avatar_key,
      createdAt: row.created_at,
      roles,
      claims,
    };
  }

  const username = baseUsername(claims);
  const nameFromParts = [
    claimString(claims, 'given_name'),
    claimString(claims, 'family_name'),
  ]
    .filter(Boolean)
    .join(' ');
  const displayName = claimString(claims, 'name') ?? (nameFromParts || null);

  const created = await pool.query(
    `
    INSERT INTO user_profile (auth_subject, username, display_name)
    VALUES ($1, $2, $3)
    ON CONFLICT (username) DO NOTHING
    RETURNING id, auth_subject, username, display_name, bio, created_at
    `,
    [subject, username, displayName],
  );

  if (created.rowCount && created.rows[0]) {
    const row = created.rows[0];
    return {
      id: row.id,
      subject: row.auth_subject,
      username: row.username,
      displayName: row.display_name,
      bio: row.bio,
      avatarUrl: null,
      createdAt: row.created_at,
      roles,
      claims,
    };
  }

  const fallbackUsername = `${username}-${suffixForSubject(subject)}`.slice(0, 64);
  const fallback = await pool.query(
    `
    INSERT INTO user_profile (auth_subject, username, display_name)
    VALUES ($1, $2, $3)
    ON CONFLICT (auth_subject) DO UPDATE
      SET updated_at = user_profile.updated_at
    RETURNING id, auth_subject, username, display_name, bio, created_at
    `,
    [subject, fallbackUsername, displayName],
  );

  const row = fallback.rows[0];
  return {
    id: row.id,
    subject: row.auth_subject,
    username: row.username,
    displayName: row.display_name,
    bio: row.bio,
    avatarUrl: null,
    createdAt: row.created_at,
    roles,
    claims,
  };
}

export async function authenticateRequest(
  authorization: string | undefined,
  config: Config,
): Promise<AuthContext> {
  const token = extractBearerToken(authorization);
  if (!token) {
    return { token: null, user: null };
  }

  const claims = await verifyJwt(token, config);
  if (!claims.sub) {
    throw unauthorized('Access token is missing subject.');
  }

  const roles = getRoles(claims);
  const user = await getOrCreateUserProfile(claims.sub, claims, roles);

  return { token, user };
}
