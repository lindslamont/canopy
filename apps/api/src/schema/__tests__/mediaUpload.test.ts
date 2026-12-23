import { randomUUID } from 'crypto';
import { Client, type Pool } from 'pg';
import * as fc from 'fast-check';
import { getDbPool } from '../../db/pool';
import {
  requestMediaUpload,
  completeMediaUpload,
  type UploadInput,
} from '../mediaUpload';
import { createPin } from '../createPin';
import { verifyUpload } from '../../storage/verifyUpload';

jest.mock('../../db/pool');
jest.mock('../../storage/verifyUpload');
const limit = jest.fn().mockResolvedValue(1);
const remove = jest.fn().mockResolvedValue(undefined);
jest.mock('../../cache/redis', () => ({
  getRedisCache: () => ({
    ioredis: { eval: limit },
    set: async () => undefined,
    del: remove,
    invalidatePattern: async () => undefined,
  }),
}));
jest.mock('../../storage/s3', () => ({
  getS3Storage: () => ({
    generatePresignedPutUrl: async () => 'https://test.example/put',
    deleteObject: async () => undefined,
  }),
}));
const user = {
  id: randomUUID(),
  roles: [],
  username: 'tester',
  subject: 'tester',
  displayName: null,
  avatarUrl: null,
  bio: null,
  createdAt: new Date(),
  claims: {},
};
const input: UploadInput = {
  kind: 'IMAGE',
  fileName: 'file.jpg',
  contentType: 'image/jpeg',
  byteSize: 100,
};
it.each([
  { byteSize: 0 },
  { byteSize: 10485761 },
  { contentType: 'video/mp4' },
  { checksumSha256: 'invalid' },
])('rejects invalid uploads before reserving storage %#', async (overrides) => {
  await expect(
    requestMediaUpload({ ...input, ...overrides }, user)
  ).rejects.toThrow();
  expect(getDbPool).not.toHaveBeenCalled();
});
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
integration('media lifecycle with isolated PostGIS tables', () => {
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const categoryId = randomUUID();
  beforeAll(async () => {
    await db.connect();
    const client = { query: db.query.bind(db), release: jest.fn() };
    jest
      .mocked(getDbPool)
      .mockReturnValue({
        ...client,
        connect: async () => client,
      } as unknown as Pool);
    for (const t of [
      'user_profile',
      'content_category',
      'pin',
      'pin_content',
      'media_asset',
      'upload_session',
    ]) {
      await db.query(
        `CREATE TEMP TABLE ${t} (LIKE public.${t} INCLUDING DEFAULTS INCLUDING CONSTRAINTS)`
      );
    }
    await db.query(
      "INSERT INTO user_profile (id,username,auth_subject) VALUES($1,'tester','tester')",
      [user.id]
    );
    await db.query(
      "INSERT INTO content_category(id,name,slug,color,is_active) VALUES ($1,'Photos','photos','#123456',true)",
      [categoryId]
    );
    jest
      .mocked(verifyUpload)
      .mockResolvedValue({ thumbnail: null, checksum: 'a'.repeat(64) });
  }, 15000);
  afterAll(async () => {
    await db.end();
  });
  it('transitions each valid request to UPLOADED once, including retries', async () => {
    const choices = [
      ['IMAGE', 'image/jpeg', 10],
      ['IMAGE', 'image/png', 10],
      ['IMAGE', 'image/webp', 10],
      ['AUDIO', 'audio/mpeg', 25],
      ['AUDIO', 'audio/ogg', 25],
      ['AUDIO', 'audio/aac', 25],
      ['VIDEO', 'video/mp4', 100],
      ['VIDEO', 'video/webm', 100],
    ] as const;
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...choices),
        fc.integer({ min: 1, max: 1048576 }),
        async ([kind, contentType, mb], n) => {
          const request = {
            ...input,
            kind,
            contentType,
            byteSize: n * mb,
            idempotencyKey: randomUUID(),
          };
          const { mediaAsset } = await requestMediaUpload(request, user);
          expect(mediaAsset.status).toBe('UPLOAD_REQUESTED');
          expect((await requestMediaUpload(request, user)).mediaAsset.id).toBe(
            mediaAsset.id
          );
          const args = { mediaAssetId: mediaAsset.id };
          expect((await completeMediaUpload(args, user)).status).toBe(
            'UPLOADED'
          );
          expect((await completeMediaUpload(args, user)).status).toBe(
            'UPLOADED'
          );
          expect(remove).toHaveBeenCalledWith('upload:' + mediaAsset.id);
        }
      ),
      { numRuns: 24 }
    );
  }, 30000);
  it('enforces ownership, completion, checksum, expiry, limits and pin replay', async () => {
    limit.mockResolvedValueOnce(21);
    await expect(requestMediaUpload(input, user)).rejects.toMatchObject({
      extensions: { code: 'RATE_LIMITED' },
    });
    const {
      mediaAsset: { id },
    } = await requestMediaUpload(
      { ...input, checksumSha256: 'a'.repeat(64) },
      user
    );
    const pin = {
      coordinate: { latitude: -26, longitude: 28 },
      categoryId,
      contents: [{ kind: 'IMAGE', mediaAssetId: id }],
      idempotencyKey: randomUUID(),
    };
    await expect(createPin(pin, user)).rejects.toThrow('Upload');
    const other = { ...user, id: randomUUID() };
    await expect(
      completeMediaUpload({ mediaAssetId: id }, other)
    ).rejects.toThrow('not found');
    await expect(
      completeMediaUpload(
        { mediaAssetId: id, checksumSha256: 'b'.repeat(64) },
        user
      )
    ).rejects.toThrow('Checksum');
    await completeMediaUpload({ mediaAssetId: id }, user);
    await expect(createPin(pin, other)).rejects.toThrow('Upload');
    const result = await createPin(pin, user);
    expect(result.contents[0].media?.status).toBe('READY');
    expect((await createPin(pin, user)).id).toBe(result.id);
    const ticket = await requestMediaUpload(input, user);
    await db.query(
      "UPDATE upload_session SET expires_at=now()-interval '1 hour' WHERE media_asset_id=$1",
      [ticket.mediaAsset.id]
    );
    await expect(
      completeMediaUpload({ mediaAssetId: ticket.mediaAsset.id }, user)
    ).rejects.toMatchObject({ extensions: { code: 'UPLOAD_EXPIRED' } });
  });
});
