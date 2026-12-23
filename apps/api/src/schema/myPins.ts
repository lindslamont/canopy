import type { AuthenticatedUser } from '../auth/jwt';
import { getDbPool } from '../db/pool';
import { pinProjectionSql, type Detail } from './pin';
import { invalidPinInput, isUuid } from './pinWrite';

export interface MyPinsInput {
  categoryIds?: string[] | null;
  visibility?: 'PUBLIC' | 'PRIVATE' | null;
  after?: string | null;
  limit?: number | null;
}

function readCursor(after?: string | null) {
  if (after == null) return [null, null];
  if (!/^[A-Za-z0-9_-]{1,140}$/.test(after))
    invalidPinInput('Invalid pin cursor.');
  const [date, id, extra] = Buffer.from(after, 'base64url')
    .toString('utf8')
    .split('|');
  if (
    !date ||
    !id ||
    extra !== undefined ||
    !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?[+-]\d{2}(?::\d{2})?$/.test(
      date
    ) ||
    !Number.isFinite(Date.parse(date)) ||
    !isUuid(id)
  )
    invalidPinInput('Invalid pin cursor.');
  return [date, id];
}

export function myPins(
  input: MyPinsInput | null | undefined,
  user: AuthenticatedUser
) {
  return readPins(user.id, input, false);
}

export function profilePins(
  id: string,
  input: MyPinsInput | null | undefined,
  user: AuthenticatedUser
) {
  if (!isUuid(id)) invalidPinInput('Choose a valid profile.');
  return readPins(id, input, id.toLowerCase() !== user.id);
}

async function readPins(
  ownerId: string,
  input: MyPinsInput | null | undefined,
  publicOnly: boolean
) {
  const limit = input?.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    invalidPinInput('Choose a page size between 1 and 100.');
  if (input?.categoryIds?.some((id) => !isUuid(id)))
    invalidPinInput('Choose valid category IDs.');
  const [date, id] = readCursor(input?.after);
  const { rows } = await getDbPool().query<Detail & { createdCursor: string }>(
    pinProjectionSql +
      `
      WHERE p.creator_user_id=$1 AND p.deleted_at IS NULL
        AND ($2::uuid[] IS NULL OR p.category_id=ANY($2))
        AND ($3::text IS NULL OR p.visibility=$3)
        AND ($4::timestamptz IS NULL OR (p.created_at,p.id) < ($4,$5::uuid))
        AND (NOT $7::boolean OR p.visibility='PUBLIC')
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT $6`,
    [
      ownerId,
      input?.categoryIds?.length ? input.categoryIds : null,
      input?.visibility ?? null,
      date,
      id,
      limit + 1,
      publicOnly,
    ]
  );
  const edges = rows.slice(0, limit).map((node) => ({
    node,
    cursor: Buffer.from(node.createdCursor + '|' + node.id).toString(
      'base64url'
    ),
  }));
  return {
    edges,
    pageInfo: {
      hasNextPage: rows.length > limit,
      endCursor: edges.at(-1)?.cursor ?? null,
    },
  };
}
