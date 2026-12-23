import { createHash, randomUUID } from 'crypto';
import { GraphQLError } from 'graphql';
import type { PoolClient } from 'pg';

// Stable, user-scoped IDs make a replay safe even after a Redis restart.
export async function mutationId(
  client: PoolClient,
  scope: string,
  user: string,
  key?: string | null
) {
  if (key == null) return randomUUID();
  if (!key.trim() || key.length > 128)
    throw new GraphQLError('Invalid idempotency key.', {
      extensions: { code: 'BAD_USER_INPUT' },
    });
  const bytes = createHash('sha256')
    .update(JSON.stringify([scope, user, key]))
    .digest();
  bytes[6] = (bytes[6] & 15) | 128;
  bytes[8] = (bytes[8] & 63) | 128;
  const id = bytes
    .subarray(0, 16)
    .toString('hex')
    .replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
    id,
  ]);
  return id;
}
