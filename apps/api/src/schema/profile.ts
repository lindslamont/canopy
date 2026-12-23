import { GraphQLError } from 'graphql';
import type { AuthenticatedUser } from '../auth/jwt';
import { getRedisCache } from '../cache/redis';
import { getDbPool } from '../db/pool';
import {
  attachPinMedia,
  isUuid,
  lockPinMedia,
  markDetachedMedia,
} from './pinWrite';

export interface UpdateMyProfileInput {
  username?: string | null;
  displayName?: string | null;
  bio?: string | null;
  avatarMediaId?: string | null;
}

export interface Profile {
  id: string;
  username: string;
  displayName: string | null;
  bio: string | null;
  avatarKey: string | null;
  createdAt: Date;
}

const profileSql = `
  SELECT u.id, u.username, u.display_name AS "displayName", u.bio,
         a.object_key AS "avatarKey", u.created_at AS "createdAt"
  FROM user_profile u
  LEFT JOIN media_asset a ON a.id=u.avatar_media_asset_id
    AND a.owner_user_id=u.id AND a.kind='IMAGE' AND a.status='READY' AND a.deleted_at IS NULL
  WHERE u.id=$1 AND u.deleted_at IS NULL
`;

export async function userProfile(id: string) {
  if (!isUuid(id)) return null;
  const { rows } = await getDbPool().query<Profile>(profileSql, [id]);
  return rows[0] ?? null;
}

function invalid(message: string): never {
  throw new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}

export async function updateMyProfile(
  input: UpdateMyProfileInput,
  user: AuthenticatedUser
) {
  const username = input.username?.trim().toLowerCase();
  const bio = input.bio?.trim() || null;
  const displayName = input.displayName?.trim() || null;
  const avatar = input.avatarMediaId?.toLowerCase() ?? null;
  if (
    input.username !== undefined &&
    (!username || !/^[a-z0-9._-]{1,64}$/.test(username))
  )
    invalid(
      'Use 1 to 64 letters, numbers, periods, underscores, or hyphens for your username.'
    );
  if (bio && Array.from(bio).length > 500)
    invalid('Your bio must be 500 characters or fewer.');
  if (avatar !== null && !isUuid(avatar))
    invalid('Choose a valid profile photo.');

  const client = await getDbPool().connect();
  let profile: Profile;
  try {
    await client.query('BEGIN');
    const {
      rows: [existing],
    } = await client.query<{ avatar_media_asset_id: string | null }>(
      'SELECT avatar_media_asset_id FROM user_profile WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',
      [user.id]
    );
    if (!existing)
      throw new GraphQLError('Profile not found.', {
        extensions: { code: 'NOT_FOUND' },
      });
    const oldAvatar = existing.avatar_media_asset_id;
    const changeAvatar =
      input.avatarMediaId !== undefined && oldAvatar !== avatar;
    if (changeAvatar) {
      await lockPinMedia(
        client,
        [oldAvatar, avatar].filter((id): id is string => id !== null)
      );
      if (avatar)
        await attachPinMedia(client, user.id, [
          { asset: avatar, kind: 'IMAGE' },
        ]);
    }
    await client.query(
      `UPDATE user_profile
       SET username=COALESCE($2::citext,username),
           display_name=CASE WHEN $3 THEN $4 ELSE display_name END,
           bio=CASE WHEN $5 THEN $6 ELSE bio END,
           avatar_media_asset_id=CASE WHEN $7 THEN $8 ELSE avatar_media_asset_id END,
           updated_at=now()
       WHERE id=$1`,
      [
        user.id,
        username ?? null,
        input.displayName !== undefined,
        displayName,
        input.bio !== undefined,
        bio,
        changeAvatar,
        avatar,
      ]
    );
    if (changeAvatar && oldAvatar) await markDetachedMedia(client, [oldAvatar]);
    const result = await client.query<Profile>(profileSql, [user.id]);
    profile = result.rows[0];
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    if ((error as { code?: string }).code === '23505')
      throw new GraphQLError('This username is already taken.', {
        extensions: { code: 'USERNAME_TAKEN' },
      });
    throw error;
  } finally {
    client.release();
  }

  // Any viewport can contain the updated creator. Pin detail checks the profile version on read.
  await Promise.resolve()
    .then(() => getRedisCache().invalidatePattern('pins:*'))
    .catch(() => undefined);
  return profile;
}
