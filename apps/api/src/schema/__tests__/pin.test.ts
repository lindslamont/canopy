import { graphql } from 'graphql';
import { buildSchema } from '../index';

const mockQuery = jest.fn();
const mockRead = jest.fn();
const mockWrite = jest.fn();
const mockSign = jest.fn();

jest.mock('../../db/pool', () => ({ getDbPool: () => ({ query: mockQuery }) }));
jest.mock('../../cache/redis', () => ({
  getRedisCache: () => ({ get: mockRead, set: mockWrite }),
}));
jest.mock('../../storage/s3', () => ({
  getS3Storage: () => ({ generatePresignedGetUrl: mockSign }),
}));

const schema = buildSchema();
const id = 'dbeb2100-7097-431e-8624-000000000001';
const access = {
  visibility: 'PRIVATE',
  creator_user_id: 'author',
  version: 'v1',
};
const detail = {
  id,
  creator: { avatarKey: 'avatar' },
  contents: [
    { media: { status: 'READY', originalKey: 'photo', thumbnailKey: 'thumb' } },
    { media: { status: 'PROCESSING', originalKey: 'pending' } },
  ],
};
function read(viewer: string | null, roles: string[] = []) {
  return graphql({
    schema,
    source: `{ pin(id: "${id}") { id creator { avatarUrl }
    contents { media { originalUrl(expiresInSeconds: 60) thumbnailUrl } } } }`,
    contextValue: { user: viewer ? { id: viewer, roles } : null },
  });
}

beforeEach(() => {
  jest.resetAllMocks();
  mockRead.mockResolvedValue(null);
  mockWrite.mockResolvedValue(undefined);
  mockSign.mockImplementation(async (key) => 'https://signed/' + key);
});

it.each([
  ['PUBLIC', 'visitor', []],
  ['PRIVATE', 'author', []],
  ['PRIVATE', 'moderator', ['admin']],
] as const)('allows %s access to %s', async (visibility, viewer, roles) => {
  mockQuery
    .mockResolvedValueOnce({ rows: [{ ...access, visibility }] })
    .mockResolvedValueOnce({ rows: [detail] });
  const result = await read(viewer, [...roles]);
  expect(result.errors).toBeUndefined();
  expect(result.data?.pin).toEqual({
    id,
    creator: { avatarUrl: 'https://signed/avatar' },
    contents: [
      {
        media: {
          originalUrl: 'https://signed/photo',
          thumbnailUrl: 'https://signed/thumb',
        },
      },
      { media: { originalUrl: null, thumbnailUrl: null } },
    ],
  });
  expect(mockSign).toHaveBeenCalledWith('photo', 60);
  expect(mockSign).toHaveBeenCalledTimes(3);
  expect(mockWrite).toHaveBeenCalledWith(
    'pin:' + id,
    { version: 'v1', detail },
    30
  );
  expect(JSON.stringify(mockWrite.mock.calls)).not.toContain('https://');
});

it('checks visibility on each read and signs again only for authorized viewers', async () => {
  mockRead.mockResolvedValue({ version: 'v1', detail });
  mockQuery.mockResolvedValue({ rows: [access] });
  expect((await read('author')).data?.pin).toBeTruthy();
  expect((await read('other')).data?.pin).toBeNull();
  expect(mockRead).toHaveBeenCalledTimes(1);
  expect(mockSign).toHaveBeenCalledTimes(3);
  expect((await read('author')).data?.pin).toBeTruthy();
  expect(mockSign).toHaveBeenCalledTimes(6);
  expect(mockQuery).toHaveBeenCalledTimes(3);
});

it('returns null for missing or deleted pins even with a cached projection', async () => {
  mockQuery.mockResolvedValue({ rows: [] });
  expect((await read('author')).data?.pin).toBeNull();
  expect(mockRead).not.toHaveBeenCalled();
});

it('requires a signed-in viewer', async () => {
  expect((await read(null)).errors?.[0].extensions.code).toBe(
    'UNAUTHENTICATED'
  );
  expect(mockQuery).not.toHaveBeenCalled();
});
