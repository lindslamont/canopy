import { GraphQLError } from 'graphql';
import type { AuthenticatedUser } from '../auth/jwt';
import { getConfig } from '../config/env';
import { getDbPool } from '../db/pool';
import { getRedisCache } from '../cache/redis';
import { getS3Storage } from '../storage/s3';
import { verifyUpload } from '../storage/verifyUpload';
import { mutationId } from './mutationId';

const formats = {
  IMAGE: { types: ['image/jpeg', 'image/png', 'image/webp'], mb: 10 },
  AUDIO: { types: ['audio/mpeg', 'audio/aac', 'audio/ogg'], mb: 25 },
  VIDEO: { types: ['video/mp4', 'video/webm'], mb: 100 },
};
export interface UploadInput {
  kind: keyof typeof formats;
  fileName: string;
  contentType: string;
  byteSize: number;
  checksumSha256?: string | null;
  idempotencyKey?: string | null;
}
export interface CompleteInput {
  mediaAssetId: string;
  checksumSha256?: string | null;
}

function fail(message: string, code = 'BAD_USER_INPUT'): never {
  throw new GraphQLError(message, { extensions: { code } });
}
function checksum(value?: string | null) {
  if (value == null) return null;
  if (!/^[a-f0-9]{64}$/i.test(value))
    fail('Expected a hexadecimal SHA-256 checksum.');
  return value.toLowerCase();
}

async function rateLimit(user: string) {
  const count = await getRedisCache().ioredis.eval(
    "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
    1,
    'upload-rate:' + user
  );
  if (Number(count) > 20)
    fail('Upload limit reached. Try again in one minute.', 'RATE_LIMITED');
}

const lookup = `SELECT m.*,s.completed_at,s.expires_at FROM media_asset m
 JOIN upload_session s ON s.media_asset_id=m.id AND s.owner_user_id=m.owner_user_id
 WHERE m.id=$1 AND m.owner_user_id=$2 AND m.deleted_at IS NULL AND m.status <> 'DELETED'`;

interface Asset {
  id: string;
  kind: string;
  status: string;
  content_type: string;
  byte_size: string;
  object_key: string;
  thumbnail_object_key: string | null;
  bucket: string;
  checksum_sha256: string | null;
  created_at: Date;
  updated_at: Date;
  expires_at: Date;
  completed_at: Date | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
}
function project(row: Asset, user: AuthenticatedUser) {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    contentType: row.content_type,
    byteSize: Number(row.byte_size),
    originalKey: row.object_key,
    thumbnailKey: row.thumbnail_object_key,
    owner: user,
    width: row.width,
    height: row.height,
    durationMs: row.duration_ms,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
export async function mediaAsset(id: string, user: AuthenticatedUser) {
  const { rows } = await getDbPool().query<Asset>(lookup, [id, user.id]);
  return rows[0] ? project(rows[0], user) : null;
}

export async function requestMediaUpload(
  input: UploadInput,
  user: AuthenticatedUser
) {
  const { kind, fileName, contentType, byteSize } = input;
  const format = formats[kind];
  if (!format?.types.includes(contentType) || !fileName.trim())
    fail('Choose a supported file type.');
  const maxByteSize = format.mb * 1024 * 1024;
  if (!Number.isInteger(byteSize) || byteSize < 1)
    fail('Choose a non-empty file.');
  if (byteSize > maxByteSize)
    fail('Choose a file up to ' + format.mb + ' MB.', 'PAYLOAD_TOO_LARGE');
  const digest = checksum(input.checksumSha256);
  const config = getConfig().s3;
  const ttl = Math.min(900, config.presignedPutExpiresSeconds);
  const headers = [{ name: 'Content-Type', value: contentType }];
  const client = await getDbPool().connect();
  try {
    await client.query('BEGIN');
    const id = await mutationId(
      client,
      'upload',
      user.id,
      input.idempotencyKey
    );
    let row = (await client.query<Asset>(lookup + ' FOR UPDATE', [id, user.id]))
      .rows[0];
    if (!row) {
      await rateLimit(user.id);
      await client.query(
        `INSERT INTO media_asset(id,owner_user_id,kind,status,bucket,object_key,content_type,byte_size,checksum_sha256)
       VALUES ($1,$2,$3,'UPLOAD_REQUESTED',$4,$5,$6,$7,$8)`,
        [
          id,
          user.id,
          kind,
          config.mediaBucket,
          'media/' + user.id + '/' + id,
          contentType,
          byteSize,
          digest,
        ]
      );
      await client.query(
        `INSERT INTO upload_session(media_asset_id,owner_user_id,required_headers,expires_at)
       VALUES ($1,$2,$3,now()+$4 * interval '1 second')`,
        [id, user.id, JSON.stringify(headers), ttl]
      );
      row = (await client.query<Asset>(lookup, [id, user.id])).rows[0];
    } else if (
      row.kind !== kind ||
      row.content_type !== contentType ||
      Number(row.byte_size) !== byteSize ||
      (digest && row.checksum_sha256 !== digest)
    ) {
      fail('This upload key belongs to a different file.');
    }
    const remaining = Math.ceil((row.expires_at.getTime() - Date.now()) / 1000);
    if (remaining <= 0 && !row.completed_at)
      fail('Upload expired. Start again.', 'UPLOAD_EXPIRED');
    const uploadUrl = await getS3Storage().generatePresignedPutUrl(
      'incoming/' + id,
      contentType,
      Math.max(1, remaining),
      byteSize
    );
    if (!row.completed_at)
      await getRedisCache().set(
        'upload:' + id,
        { owner: user.id, byteSize, contentType },
        remaining
      );
    await client.query('COMMIT');
    return {
      mediaAsset: project(row, user),
      uploadUrl,
      uploadHeaders: headers,
      expiresAt: row.expires_at,
      maxByteSize,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function completeMediaUpload(
  input: CompleteInput,
  user: AuthenticatedUser
) {
  const id = input.mediaAssetId;
  const digest = checksum(input.checksumSha256);
  const client = await getDbPool().connect();
  try {
    await client.query('BEGIN');
    const {
      rows: [asset],
    } = await client.query<Asset>(lookup + ' FOR UPDATE', [id, user.id]);
    if (!asset) fail('Upload not found.', 'NOT_FOUND');
    if (digest && asset.checksum_sha256 && digest !== asset.checksum_sha256)
      fail('Checksum mismatch.');
    if (!asset.completed_at) {
      if (asset.expires_at.getTime() <= Date.now())
        fail('Upload expired. Start again.', 'UPLOAD_EXPIRED');
      if (asset.status !== 'UPLOAD_REQUESTED') fail('Upload is not active.');
      const verified = await verifyUpload(
        asset,
        digest ?? asset.checksum_sha256
      );
      await client.query(
        `UPDATE media_asset SET status='UPLOADED',checksum_sha256=$2,
         thumbnail_object_key=$3,updated_at=now() WHERE id=$1`,
        [id, verified.checksum, verified.thumbnail]
      );
      await client.query(
        'UPDATE upload_session SET completed_at=now() WHERE media_asset_id=$1',
        [id]
      );
    }
    const result = await client.query<Asset>(lookup, [id, user.id]);
    await client.query('COMMIT');
    await getRedisCache()
      .del('upload:' + id)
      .catch(() => undefined);
    if (!asset.completed_at)
      await getS3Storage()
        .deleteObject('incoming/' + id)
        .catch(() => undefined);
    return project(result.rows[0], user);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
