import { GraphQLError } from 'graphql';
import type { PoolClient } from 'pg';

export type Coordinate = { latitude: number; longitude: number };

export interface PinContentInput {
  kind: string;
  text?: string | null;
  mediaAssetId?: string | null;
  caption?: string | null;
  sortOrder?: number | null;
}

export function invalidPinInput(message: string): never {
  throw new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}

export function isUuid(id: string) {
  return /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id);
}

export function validateCoordinate({ latitude, longitude }: Coordinate) {
  if (
    !Number.isFinite(latitude) ||
    Math.abs(latitude) > 90 ||
    !Number.isFinite(longitude) ||
    Math.abs(longitude) > 180
  ) {
    invalidPinInput('Choose a valid location on the map.');
  }
}

export async function requireActiveCategory(client: PoolClient, id: string) {
  const category = await client.query(
    'SELECT id FROM content_category WHERE id=$1 AND is_active FOR SHARE',
    [id]
  );
  if (!category.rowCount) invalidPinInput('Choose an active category.');
}

export function normalizePinContents<T extends PinContentInput>(contents: T[]) {
  if (!contents.length) invalidPinInput('Add at least one content item.');
  const orders = new Set<number>();
  return contents.map((item, index) => {
    if (item.kind === 'TEXT') {
      if (
        item.mediaAssetId != null ||
        !item.text?.trim() ||
        Array.from(item.text).length > 1000
      )
        invalidPinInput('Enter a note of up to 1,000 characters.');
    } else if (
      !['IMAGE', 'AUDIO', 'VIDEO'].includes(item.kind) ||
      item.text != null ||
      !item.mediaAssetId ||
      !isUuid(item.mediaAssetId)
    ) {
      invalidPinInput('Choose an uploaded media file.');
    }
    const position = item.sortOrder ?? index;
    if (orders.has(position))
      invalidPinInput('Each content item needs a unique sort order.');
    orders.add(position);
    return {
      ...item,
      asset: item.mediaAssetId?.toLowerCase() ?? null,
      body: item.text,
      position,
    };
  });
}

// Lock assets in a consistent order across creation, edits and deletes.
export async function lockPinMedia(client: PoolClient, ids: string[]) {
  if (ids.length) {
    await client.query(
      'SELECT id FROM media_asset WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE',
      [ids]
    );
  }
}

export async function attachPinMedia(
  client: PoolClient,
  owner: string,
  contents: { asset: string | null; kind: string }[]
) {
  for (const { asset, kind } of contents) {
    if (!asset) continue;
    const result = await client.query(
      "UPDATE media_asset SET status='READY',cleanup_pending_at=NULL,updated_at=now() WHERE id=$1 AND owner_user_id=$2 AND kind=$3 AND status IN ('UPLOADED','READY') AND deleted_at IS NULL RETURNING id",
      [asset, owner, kind]
    );
    if (!result.rowCount)
      invalidPinInput('Upload this file before attaching it to a pin.');
  }
}

export async function markDetachedMedia(client: PoolClient, ids: string[]) {
  if (!ids.length) return;
  await client.query(
    `UPDATE media_asset AS m SET cleanup_pending_at=now()
    WHERE m.id=ANY($1::uuid[]) AND m.deleted_at IS NULL AND m.cleanup_pending_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM pin_content c JOIN pin p ON p.id=c.pin_id
        WHERE c.media_asset_id=m.id AND p.deleted_at IS NULL
      )
      AND NOT EXISTS (
        SELECT 1 FROM user_profile u
        WHERE u.avatar_media_asset_id=m.id AND u.deleted_at IS NULL
      )`,
    [ids]
  );
}
