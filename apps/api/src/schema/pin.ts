import type { AuthenticatedUser } from '../auth/jwt';
import { getRedisCache } from '../cache/redis';
import { getDbPool } from '../db/pool';
import { getS3Storage } from '../storage/s3';

interface Profile {
  id: string;
  avatarKey: string | null;
}

export interface Media {
  status: string;
  originalKey: string;
  thumbnailKey: string | null;
  owner: Profile;
}

export interface Detail {
  id: string;
  creator: Profile;
  contents: { media: Media | null }[];
}

export const pinProjectionSql = `
  SELECT p.id, p.title, p.visibility, p.created_at AS "createdAt", p.created_at::text AS "createdCursor", p.updated_at AS "updatedAt",
    json_build_object('longitude', ST_X(p.location::geometry),
                      'latitude', ST_Y(p.location::geometry)) AS coordinate,
    json_build_object('id', c.id, 'slug', c.slug, 'name', c.name, 'color', c.color,
      'icon', c.icon, 'description', c.description, 'isActive', c.is_active,
      'sortOrder', c.sort_order, 'createdAt', c.created_at, 'updatedAt', c.updated_at) AS category,
    json_build_object('id', u.id, 'username', u.username, 'displayName', u.display_name,
      'bio', u.bio, 'createdAt', u.created_at, 'avatarKey', a.object_key) AS creator,
    COALESCE((
      SELECT json_agg(json_build_object(
        'id', pc.id, 'kind', pc.kind, 'text', pc.text_body, 'caption', pc.caption,
        'sortOrder', pc.sort_order, 'createdAt', pc.created_at,
        'media', CASE WHEN m.id IS NOT NULL THEN json_build_object(
          'id', m.id, 'kind', m.kind, 'status', m.status, 'contentType', m.content_type,
          'byteSize', m.byte_size, 'width', m.width, 'height', m.height, 'durationMs', m.duration_ms,
          'createdAt', m.created_at, 'updatedAt', m.updated_at,
          'originalKey', m.object_key, 'thumbnailKey', m.thumbnail_object_key,
          'owner', json_build_object('id', u.id, 'username', u.username, 'displayName', u.display_name,
            'bio', u.bio, 'createdAt', u.created_at, 'avatarKey', a.object_key)
        ) END
      ) ORDER BY pc.sort_order, pc.id)
      FROM pin_content pc
      LEFT JOIN media_asset m ON m.id = pc.media_asset_id AND m.owner_user_id = p.creator_user_id
        AND m.deleted_at IS NULL AND m.status <> 'DELETED'
      WHERE pc.pin_id = p.id
    ), '[]') AS contents
  FROM pin p
  JOIN content_category c ON c.id = p.category_id
  JOIN user_profile u ON u.id = p.creator_user_id AND u.deleted_at IS NULL
  LEFT JOIN media_asset a ON a.id = u.avatar_media_asset_id AND a.status = 'READY'
    AND a.deleted_at IS NULL AND a.owner_user_id = u.id
`;

export const detailSql =
  pinProjectionSql +
  `
  WHERE p.id = $1 AND p.deleted_at IS NULL AND p.updated_at = $2
    AND p.visibility = $3 AND p.creator_user_id = $4
`;

export async function pin(id: string, user: AuthenticatedUser) {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) return null;
  // Check current permissions even for a warm projection. Keep timestamp precision in SQL.
  const db = getDbPool();
  const {
    rows: [access],
  } = await db.query(
    `SELECT p.visibility, p.creator_user_id, p.updated_at::text AS version, u.updated_at::text AS "profileVersion"
     FROM pin p JOIN user_profile u ON u.id = p.creator_user_id
     WHERE p.id = $1 AND p.deleted_at IS NULL AND u.deleted_at IS NULL`,
    [id]
  );
  if (
    !access ||
    (access.visibility !== 'PUBLIC' &&
      access.creator_user_id !== user.id &&
      !user.roles.includes('admin'))
  )
    return null;

  const key = 'pin:' + id.toLowerCase();
  const cache = getRedisCache();
  const cached = await cache
    .get<{ version: string; profileVersion?: string; detail: Detail }>(key)
    .catch(() => null);
  if (
    cached &&
    cached.version === access.version &&
    cached.profileVersion === access.profileVersion
  )
    return cached.detail;

  const {
    rows: [detail],
  } = await db.query<Detail>(detailSql, [
    id,
    access.version,
    access.visibility,
    access.creator_user_id,
  ]);
  if (!detail) return null;
  await cache
    .set(
      key,
      {
        version: access.version,
        profileVersion: access.profileVersion,
        detail,
      },
      30
    )
    .catch(() => undefined);
  return detail;
}

function sign(key: string | null, seconds = 900) {
  return key
    ? getS3Storage().generatePresignedGetUrl(
        key,
        Math.min(900, Math.max(1, seconds))
      )
    : null;
}

// Field resolvers run after authorization, so Redis never stores signed URLs.
export const mediaFields = {
  originalUrl: (asset: Media, args: { expiresInSeconds?: number }) =>
    asset.status === 'READY'
      ? sign(asset.originalKey, args.expiresInSeconds)
      : null,
  thumbnailUrl: (asset: Media, args: { expiresInSeconds?: number }) =>
    asset.status === 'READY'
      ? sign(asset.thumbnailKey, args.expiresInSeconds)
      : null,
};

export function avatarUrl(profile: Profile & { avatarUrl?: string | null }) {
  return profile.avatarKey
    ? sign(profile.avatarKey)
    : (profile.avatarUrl ?? null);
}
