import { GraphQLError } from 'graphql';
import { isUuid } from './pinWrite';
import type { AuthenticatedUser } from '../auth/jwt';
import { getRedisCache } from '../cache/redis';
import { getDbPool } from '../db/pool';
import { getS3Storage } from '../storage/s3';

export interface PinsInput {
  bounds: { west: number; south: number; east: number; north: number };
  zoom: number;
  categoryIds?: string[] | null;
  contentKinds?: string[] | null;
  creatorId?: string | null;
  publicCreatorOnly?: boolean | null;
  after?: string | null;
  sort?: 'NEWEST' | 'OLDEST' | 'NEAREST' | null;
  limit?: number | null;
  includeClusters?: boolean | null;
}

function invalid(message: string): never {
  throw new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}

function decodeCursor(
  after: string | null | undefined
): [string, string] | [null, null] {
  if (after == null) return [null, null];
  const [rank, id, extra] = Buffer.from(after, 'base64url')
    .toString()
    .split('|');
  if (!/^-?\d+(\.\d+)?$/.test(rank) || !id || extra !== undefined) {
    invalid('Invalid map cursor.');
  }
  return [rank, id];
}

// Group before pagination so a dense cell is never split between pages.
// Compare point geometry to rectangular bounds (geography edges curve at high latitudes).
const viewportSql = `
  WITH visible AS (
    SELECT p.id, p.title, p.category_id, p.creator_user_id, p.created_at,
           ST_X(p.location::geometry) AS lon, ST_Y(p.location::geometry) AS lat,
           pc.kind, pc.media_asset_id,
           CASE $10::text
             WHEN 'NEAREST' THEN ST_Distance(p.location, ST_SetSRID(ST_Point($11,$12),4326)::geography)::numeric
             WHEN 'OLDEST' THEN extract(epoch FROM p.created_at)
             ELSE -extract(epoch FROM p.created_at)
           END AS rank
    FROM pin p
    JOIN user_profile u ON u.id = p.creator_user_id AND u.deleted_at IS NULL
    CROSS JOIN LATERAL (
      SELECT kind, media_asset_id FROM pin_content
      WHERE pin_id = p.id ORDER BY sort_order LIMIT 1
    ) pc
    WHERE p.deleted_at IS NULL
      AND (p.visibility = 'PUBLIC' OR p.creator_user_id = $5 OR $6)
      AND ($7::uuid[] IS NULL OR p.category_id = ANY($7))
      AND ($8::text[] IS NULL OR pc.kind = ANY($8))
      AND ($9::uuid IS NULL OR p.creator_user_id = $9)
      AND (NOT $17::boolean OR p.visibility = 'PUBLIC')
      AND CASE WHEN $1::float8 <= $3::float8 THEN
        ST_Intersects(p.location::geometry, ST_MakeEnvelope($1,$2,$3,$4,4326))
      ELSE
        ST_Intersects(p.location::geometry, ST_MakeEnvelope($1,$2,180,$4,4326))
        OR ST_Intersects(p.location::geometry, ST_MakeEnvelope(-180,$2,$3,$4,4326))
      END
  ), cells AS (
    SELECT *, CASE WHEN $13::float8 IS NULL THEN id::text
      ELSE concat('cell:', floor(lon / $13), ':', floor(lat / $13)) END AS cell
    FROM visible
  ), grouped AS (
    SELECT cell, min(rank) AS rank, count(*)::int AS count,
           avg(lon) AS longitude, avg(lat) AS latitude,
           array_agg(DISTINCT category_id) AS categories
    FROM cells GROUP BY cell
  ), page AS (
    SELECT * FROM grouped
    WHERE $14::numeric IS NULL OR (rank,cell) > ($14,$15::text)
    ORDER BY rank,cell LIMIT $16
  )
  SELECT g.*, p.id, p.title, p.created_at, p.kind, m.thumbnail_object_key, a.object_key AS avatar,
         json_build_object('id',u.id,'username',u.username,'displayName',u.display_name,
           'bio',u.bio,'createdAt',u.created_at) AS creator,
         json_build_object('id',c.id,'slug',c.slug,'name',c.name,'color',c.color,
           'icon',c.icon,'description',c.description,'isActive',c.is_active,
           'sortOrder',c.sort_order,'createdAt',c.created_at,'updatedAt',c.updated_at) AS category
  FROM page g
  LEFT JOIN cells p ON g.count = 1 AND p.cell = g.cell
  LEFT JOIN content_category c ON c.id = p.category_id
  LEFT JOIN user_profile u ON u.id = p.creator_user_id
  LEFT JOIN media_asset m ON m.id = p.media_asset_id AND m.deleted_at IS NULL AND m.status = 'READY'
  LEFT JOIN media_asset a ON a.id = u.avatar_media_asset_id AND a.deleted_at IS NULL AND a.status = 'READY'
  ORDER BY g.rank,g.cell
`;

async function readPage(params: unknown[], limit: number, zoom: number) {
  const { rows } = await getDbPool().query(viewportSql, params);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const pins = [];
  const clusters = [];
  for (const row of page) {
    const coordinate = { longitude: row.longitude, latitude: row.latitude };
    if (row.count > 1) {
      clusters.push({
        id: zoom + ':' + row.cell,
        coordinate,
        count: row.count,
        categoryIds: row.categories,
      });
    } else {
      pins.push({
        id: row.id,
        title: row.title,
        coordinate,
        category: row.category,
        createdAt: row.created_at,
        primaryContentKind: row.kind,
        thumbnailUrl: row.thumbnail_object_key
          ? await getS3Storage().generatePresignedGetUrl(
              row.thumbnail_object_key
            )
          : null,
        creator: {
          ...row.creator,
          avatarUrl: row.avatar
            ? await getS3Storage().generatePresignedGetUrl(row.avatar)
            : null,
        },
      });
    }
  }
  return {
    pins,
    clusters,
    pageInfo: {
      hasNextPage: rows.length > limit,
      endCursor: last
        ? Buffer.from(last.rank + '|' + last.cell).toString('base64url')
        : null,
    },
  };
}

// Every zoom, filter and pagination cursor inside the viewport can be affected.
// Round the point just like the key so a boundary point is never excluded.
export async function invalidatePinViewports(point: {
  latitude: number;
  longitude: number;
}) {
  const x = Number(point.longitude.toFixed(4));
  const y = Number(point.latitude.toFixed(4));
  await getRedisCache().invalidatePattern('pins:*', (key) => {
    try {
      const [, , bounds] = JSON.parse(key.slice('pins:'.length));
      const [west, south, east, north] = bounds.map(Number);
      if (y < south || y > north) return false;
      return west < east ? x >= west && x <= east : x >= west || x <= east;
    } catch {
      return true;
    }
  });
}

export async function pinsInBounds(input: PinsInput, user: AuthenticatedUser) {
  const { west, south, east, north } = input.bounds;
  const { zoom } = input;
  const limit = input.limit ?? 250;
  const admin = user.roles.includes('admin');
  const creator = input.creatorId?.toLowerCase() ?? null;
  const publicCreatorOnly = input.publicCreatorOnly === true;
  if (creator && !isUuid(creator)) invalid('Choose a valid creator.');
  if (publicCreatorOnly && !creator)
    invalid('Choose a creator for the public pin filter.');
  if (creator != null && creator !== user.id && !admin && !publicCreatorOnly) {
    throw new GraphQLError('Cannot filter by another creator.', {
      extensions: { code: 'FORBIDDEN' },
    });
  }
  if (
    Math.abs(west) > 180 ||
    Math.abs(east) > 180 ||
    south < -90 ||
    north > 90 ||
    south >= north ||
    west === east ||
    (west === 180 && east === -180) ||
    zoom < 0 ||
    zoom > 22 ||
    limit < 1 ||
    limit > 500
  ) {
    invalid('Invalid map bounds, zoom or page size.');
  }
  const categories = input.categoryIds?.length
    ? [...new Set(input.categoryIds)].sort()
    : null;
  const kinds = input.contentKinds?.length
    ? [...new Set(input.contentKinds)].sort()
    : null;
  const sort = input.sort ?? 'NEWEST';
  const cursor = decodeCursor(input.after);
  const center = (west + east + (west > east ? 360 : 0)) / 2;
  const cellSize =
    input.includeClusters !== false && zoom < 12 ? 45 / 2 ** zoom : null;
  const bounds = [west, south, east, north];
  const exact = JSON.stringify(bounds);
  const key =
    'pins:' +
    JSON.stringify([
      user.id,
      admin,
      bounds.map((n) => n.toFixed(4)),
      zoom,
      categories,
      kinds,
      creator,
      sort,
      cellSize,
      limit,
      cursor,
      publicCreatorOnly,
    ]);
  type CachedPage = {
    exact: string;
    result: Awaited<ReturnType<typeof readPage>>;
  };
  const cache = getRedisCache();
  const cached = await cache.get<CachedPage>(key).catch(() => null);
  if (cached?.exact === exact) return cached.result;

  const result = await readPage(
    [
      ...bounds,
      user.id,
      admin,
      categories,
      kinds,
      creator,
      sort,
      center > 180 ? center - 360 : center,
      (south + north) / 2,
      cellSize,
      ...cursor,
      limit + 1,
      publicCreatorOnly,
    ],
    limit,
    zoom
  );
  await cache.set(key, { exact, result }, 30).catch(() => undefined);
  return result;
}
