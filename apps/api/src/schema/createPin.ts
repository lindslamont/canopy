import { GraphQLError } from 'graphql';
import type { AuthenticatedUser } from '../auth/jwt';
import { getDbPool } from '../db/pool';
import { detailSql, type Detail } from './pin';
import { invalidatePinViewports } from './pinsInBounds';

export interface CreatePinInput {
  coordinate: { latitude: number; longitude: number };
  categoryId: string;
  title?: string | null;
  visibility?: 'PUBLIC' | 'PRIVATE' | null;
  contents: {
    kind: string;
    text?: string | null;
    mediaAssetId?: string | null;
    caption?: string | null;
    sortOrder?: number | null;
  }[];
}

function invalid(message: string): never {
  throw new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}

export async function createPin(
  input: CreatePinInput,
  user: AuthenticatedUser
) {
  const { latitude, longitude } = input.coordinate;
  if (
    !Number.isFinite(latitude) ||
    Math.abs(latitude) > 90 ||
    !Number.isFinite(longitude) ||
    Math.abs(longitude) > 180
  ) {
    invalid('Choose a valid location on the map.');
  }
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(input.categoryId)) {
    invalid('Choose an active category.');
  }
  if (!input.contents.length) invalid('Add at least one note.');
  const orders = new Set<number>();
  const notes = input.contents.map((item, index) => {
    if (item.kind !== 'TEXT' || item.mediaAssetId != null)
      invalid('Only text notes are supported.');
    if (!item.text?.trim() || Array.from(item.text).length > 1000) {
      invalid('Enter a note of up to 1,000 characters.');
    }
    const order = item.sortOrder ?? index;
    if (orders.has(order)) invalid('Each note needs a unique sort order.');
    orders.add(order);
    return { body: item.text, caption: item.caption, position: order };
  });

  const client = await getDbPool().connect();
  let detail: Detail;
  try {
    await client.query('BEGIN');
    const category = await client.query(
      'SELECT id FROM content_category WHERE id = $1 AND is_active FOR SHARE',
      [input.categoryId]
    );
    if (!category.rows.length) invalid('Choose an active category.');
    const {
      rows: [row],
    } = await client.query(
      `INSERT INTO pin (creator_user_id, category_id, title, visibility, location)
       VALUES ($1, $2, $3, $4, ST_SetSRID(ST_Point($5, $6), 4326)::geography)
       RETURNING id, updated_at::text AS version, visibility`,
      [
        user.id,
        input.categoryId,
        input.title ?? null,
        input.visibility ?? 'PUBLIC',
        longitude,
        latitude,
      ]
    );
    await client.query(
      `INSERT INTO pin_content (pin_id, kind, text_body, caption, sort_order)
       SELECT $1, 'TEXT', body, caption, position
       FROM jsonb_to_recordset($2::jsonb) AS notes(body text, caption text, position int)`,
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
