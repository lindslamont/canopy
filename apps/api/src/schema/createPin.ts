import { mutationId } from './mutationId';
import {
  attachPinMedia,
  invalidPinInput,
  isUuid,
  lockPinMedia,
  normalizePinContents,
  requireActiveCategory,
  validateCoordinate,
  type Coordinate,
  type PinContentInput,
} from './pinWrite';
import type { AuthenticatedUser } from '../auth/jwt';
import { getDbPool } from '../db/pool';
import { detailSql, type Detail } from './pin';
import { invalidatePinViewports } from './pinsInBounds';

export interface CreatePinInput {
  coordinate: Coordinate;
  categoryId: string;
  idempotencyKey?: string | null;
  title?: string | null;
  visibility?: 'PUBLIC' | 'PRIVATE' | null;
  contents: PinContentInput[];
}

export async function createPin(
  input: CreatePinInput,
  user: AuthenticatedUser
) {
  const { latitude, longitude } = input.coordinate;
  validateCoordinate(input.coordinate);
  if (!isUuid(input.categoryId)) invalidPinInput('Choose an active category.');
  const notes = normalizePinContents(input.contents);

  const client = await getDbPool().connect();
  let detail: Detail;
  try {
    await client.query('BEGIN');
    const id = await mutationId(client, 'pin', user.id, input.idempotencyKey);
    if (input.idempotencyKey) {
      const existing = await client.query(
        'SELECT updated_at::text AS version, visibility FROM pin WHERE id=$1 AND creator_user_id=$2 AND deleted_at IS NULL',
        [id, user.id]
      );
      if (existing.rows.length) {
        const prior = existing.rows[0];
        const read = await client.query<Detail>(detailSql, [
          id,
          prior.version,
          prior.visibility,
          user.id,
        ]);
        await client.query('COMMIT');
        return read.rows[0];
      }
    }
    await requireActiveCategory(client, input.categoryId);
    await lockPinMedia(
      client,
      notes.flatMap(({ asset }) => (asset ? [asset] : []))
    );
    await attachPinMedia(client, user.id, notes);
    const {
      rows: [row],
    } = await client.query(
      `INSERT INTO pin (creator_user_id, category_id, title, visibility, location,id)
       VALUES ($1, $2, $3, $4, ST_SetSRID(ST_Point($5, $6), 4326)::geography,$7)
       RETURNING id, updated_at::text AS version, visibility`,
      [
        user.id,
        input.categoryId,
        input.title ?? null,
        input.visibility ?? 'PUBLIC',
        longitude,
        latitude,
        id,
      ]
    );
    await client.query(
      `INSERT INTO pin_content (pin_id, kind, text_body, caption, sort_order,media_asset_id)
       SELECT $1, kind, body, caption, position, asset
       FROM jsonb_to_recordset($2::jsonb) AS notes(kind text,body text, caption text, position int,asset uuid)`,
      [row.id, JSON.stringify(notes)]
    );
    const result = await client.query<Detail>(detailSql, [
      row.id,
      row.version,
      row.visibility,
      user.id,
    ]);
    if (!result.rows[0]) throw new Error('Unable to read the new pin.');
    detail = result.rows[0];
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  // Cache failures must not turn a committed insert into a retry.
  await invalidatePinViewports(input.coordinate).catch(() => undefined);
  return detail;
}
