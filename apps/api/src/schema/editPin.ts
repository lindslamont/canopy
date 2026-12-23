import { GraphQLError } from 'graphql';
import type { PoolClient } from 'pg';
import type { AuthenticatedUser } from '../auth/jwt';
import { getRedisCache } from '../cache/redis';
import { getDbPool } from '../db/pool';
import { detailSql, type Detail } from './pin';
import { invalidatePinViewports } from './pinsInBounds';
import {
  attachPinMedia,
  invalidPinInput,
  isUuid,
  lockPinMedia,
  markDetachedMedia,
  normalizePinContents,
  requireActiveCategory,
  validateCoordinate,
  type Coordinate,
  type PinContentInput,
} from './pinWrite';

interface EditContent extends PinContentInput {
  id?: string | null;
}

export interface UpdatePinInput {
  id: string;
  title?: string | null;
  coordinate?: Coordinate | null;
  categoryId?: string | null;
  visibility?: 'PUBLIC' | 'PRIVATE' | null;
  contents?: EditContent[] | null;
}

interface LockedPin extends Coordinate {
  id: string;
  creator_user_id: string;
  deleted_at: Date | null;
}

interface ExistingContent {
  id: string;
  kind: string;
  text_body: string | null;
  media_asset_id: string | null;
  caption: string | null;
  created_at: string;
}

async function lockPin(
  client: PoolClient,
  id: string,
  user: AuthenticatedUser
) {
  if (!isUuid(id)) invalidPinInput('Choose a valid pin.');
  const {
    rows: [pin],
  } = await client.query<LockedPin>(
    `SELECT id,creator_user_id,deleted_at,ST_X(location::geometry) AS longitude,
      ST_Y(location::geometry) AS latitude FROM pin WHERE id=$1 FOR UPDATE`,
    [id]
  );
  if (!pin)
    throw new GraphQLError('Pin not found.', {
      extensions: { code: 'NOT_FOUND' },
    });
  if (pin.creator_user_id !== user.id && !user.roles.includes('admin'))
    throw new GraphQLError(
      'Only the pin owner or an administrator can change this pin.',
      {
        extensions: { code: 'FORBIDDEN' },
      }
    );
  return pin;
}

async function pinTransaction<T>(run: (client: PoolClient) => Promise<T>) {
  const client = await getDbPool().connect();
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function invalidatePin(
  id: string,
  previous: Coordinate,
  next?: Coordinate | null
) {
  await Promise.allSettled([
    Promise.resolve().then(() => getRedisCache().del('pin:' + id)),
    invalidatePinViewports(previous),
    ...(next ? [invalidatePinViewports(next)] : []),
  ]);
}

async function replaceContents(
  client: PoolClient,
  pin: LockedPin,
  contents: EditContent[]
) {
  const { rows } = await client.query<ExistingContent>(
    'SELECT id,kind,text_body,media_asset_id,caption,created_at::text FROM pin_content WHERE pin_id=$1',
    [pin.id]
  );
  const existing = new Map(rows.map((item) => [item.id, item]));
  const seen = new Set<string>();
  const notes = normalizePinContents(
    contents.map((item) => {
      if (item.id == null) return { ...item, id: null, created: null };
      const id = item.id.toLowerCase();
      const old = existing.get(id);
      if (!old || seen.has(id))
        invalidPinInput('Choose distinct content items from this pin.');
      seen.add(id);
      return {
        ...item,
        id,
        created: old.created_at,
        text:
          item.text === undefined && item.kind === old.kind
            ? old.text_body
            : item.text,
        mediaAssetId:
          item.mediaAssetId === undefined && item.kind === old.kind
            ? old.media_asset_id
            : item.mediaAssetId,
        caption: item.caption === undefined ? old.caption : item.caption,
      };
    })
  );
  const formerAssets = rows.flatMap((item) =>
    item.media_asset_id ? [item.media_asset_id] : []
  );
  const nextAssets = new Set(
    notes.flatMap((note) => (note.asset ? [note.asset] : []))
  );
  await lockPinMedia(client, [...formerAssets, ...nextAssets]);
  await attachPinMedia(client, pin.creator_user_id, notes);
  // Reinsert in one transaction so swapping positions cannot hit the unique index.
  await client.query('DELETE FROM pin_content WHERE pin_id=$1', [pin.id]);
  await client.query(
    `INSERT INTO pin_content (id,pin_id,kind,text_body,caption,sort_order,media_asset_id,created_at)
     SELECT COALESCE(id,gen_random_uuid()),$1,kind,body,caption,position,asset,COALESCE(created,now())
     FROM jsonb_to_recordset($2::jsonb) AS items(id uuid,kind text,body text,caption text,position int,asset uuid,created timestamptz)`,
    [pin.id, JSON.stringify(notes)]
  );
  await markDetachedMedia(
    client,
    formerAssets.filter((id) => !nextAssets.has(id))
  );
}

export async function updatePin(
  input: UpdatePinInput,
  user: AuthenticatedUser
) {
  if (input.coordinate) validateCoordinate(input.coordinate);
  if (input.categoryId != null && !isUuid(input.categoryId))
    invalidPinInput('Choose an active category.');
  const { pin, detail } = await pinTransaction(async (client) => {
    const pin = await lockPin(client, input.id, user);
    if (pin.deleted_at)
      throw new GraphQLError('Pin not found.', {
        extensions: { code: 'NOT_FOUND' },
      });
    if (input.categoryId != null)
      await requireActiveCategory(client, input.categoryId);
    if (input.contents != null)
      await replaceContents(client, pin, input.contents);
    const {
      rows: [row],
    } = await client.query(
      `UPDATE pin SET title=CASE WHEN $2 THEN $3 ELSE title END,
         category_id=COALESCE($4,category_id), visibility=COALESCE($5,visibility),
         location=CASE WHEN $6::float8 IS NULL THEN location
           ELSE ST_SetSRID(ST_Point($6,$7),4326)::geography END,
         updated_at=now()
       WHERE id=$1 RETURNING visibility,updated_at::text AS version`,
      [
        pin.id,
        input.title !== undefined,
        input.title ?? null,
        input.categoryId ?? null,
        input.visibility ?? null,
        input.coordinate?.longitude ?? null,
        input.coordinate?.latitude ?? null,
      ]
    );
    const {
      rows: [detail],
    } = await client.query<Detail>(detailSql, [
      pin.id,
      row.version,
      row.visibility,
      pin.creator_user_id,
    ]);
    if (!detail)
      throw new GraphQLError('Pin not found.', {
        extensions: { code: 'NOT_FOUND' },
      });
    return { pin, detail };
  });
  await invalidatePin(pin.id, pin, input.coordinate);
  return detail;
}

export async function deletePin(id: string, user: AuthenticatedUser) {
  const pin = await pinTransaction(async (client) => {
    const pin = await lockPin(client, id, user);
    if (pin.deleted_at) return pin;
    const { rows } = await client.query<{ media_asset_id: string }>(
      'SELECT DISTINCT media_asset_id FROM pin_content WHERE pin_id=$1 AND media_asset_id IS NOT NULL',
      [pin.id]
    );
    const assets = rows.map((item) => item.media_asset_id);
    await lockPinMedia(client, assets);
    await client.query(
      'UPDATE pin SET deleted_at=now(),updated_at=now() WHERE id=$1',
      [pin.id]
    );
    await markDetachedMedia(client, assets);
    return pin;
  });
  await invalidatePin(pin.id, pin);
  return { deletedPinId: pin.id };
}
