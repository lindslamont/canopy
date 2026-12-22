import { randomUUID } from 'crypto';
import * as fc from 'fast-check';
import { Client, type Pool } from 'pg';
import { getDbPool } from '../../db/pool';
import { resolvers } from '../resolvers';
import { invalidatePinViewports } from '../pinsInBounds';
import type { CreatePinInput } from '../createPin';

jest.mock('../../db/pool');
const mockInvalidate = jest.fn().mockResolvedValue(undefined);
jest.mock('../../cache/redis', () => ({
  getRedisCache: () => ({
    invalidatePattern: mockInvalidate,
    get: async () => null,
    set: async () => undefined,
  }),
}));

const creator = randomUUID();
const categoryId = randomUUID();
const context = {
  user: {
    id: creator,
    roles: [],
    username: 'test',
    subject: 'test',
    displayName: null,
    avatarUrl: null,
    bio: null,
    createdAt: new Date(),
    claims: {},
  },
};
const input: CreatePinInput = {
  coordinate: { latitude: -26.2, longitude: 28.04 },
  categoryId,
  contents: [{ kind: 'TEXT', text: 'note' }],
};
const save = (value: CreatePinInput) =>
  resolvers.Mutation.createPin(null, { input: value }, context);

it('requires authentication', () => {
  expect(() =>
    resolvers.Mutation.createPin(null, { input }, { user: null })
  ).toThrow('Authentication required');
});

it.each([
  { contents: [] },
  { contents: [{ kind: 'TEXT', text: '  ' }] },
  { contents: [{ kind: 'TEXT', text: 'x'.repeat(1001) }] },
  { contents: [{ kind: 'TEXT', text: 'note', mediaAssetId: 'id' }] },
  { contents: [{ kind: 'VIDEO' }] },
  {
    contents: [
      { kind: 'TEXT', text: 'a', sortOrder: 1 },
      { kind: 'TEXT', text: 'b', sortOrder: 1 },
    ],
  },
  { coordinate: { latitude: 91, longitude: 0 } },
  { categoryId: 'bad' },
])('rejects invalid input before writing %#', async (fields) => {
  await expect(save({ ...input, ...fields })).rejects.toMatchObject({
    extensions: { code: 'BAD_USER_INPUT' },
  });
  expect(getDbPool).not.toHaveBeenCalled();
});

it('invalidates overlapping viewports across the date line and preserves distant ones', async () => {
  await invalidatePinViewports({ longitude: 179.99999, latitude: 5 });
  const match = mockInvalidate.mock.calls[0][1];
  const key = (bounds: number[]) =>
    'pins:' +
    JSON.stringify([creator, false, bounds.map((x) => x.toFixed(4)), 14]);
  expect(match(key([170, 0, -170, 10]))).toBe(true);
  expect(match(key([170, 5, 180, 10]))).toBe(true);
  expect(match(key([-5, 0, 5, 10]))).toBe(false);
  expect(match(key([170, 6, -170, 10]))).toBe(false);
});

// A dedicated session keeps temporary tables alive across real transaction commits.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
integration('text pin round trips', () => {
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const inactive = randomUUID();
  beforeAll(async () => {
    await db.connect();
    const client = { query: db.query.bind(db), release: jest.fn() };
    jest
      .mocked(getDbPool)
      .mockReturnValue({
        ...client,
        connect: async () => client,
      } as unknown as Pool);
    for (const table of [
      'user_profile',
      'content_category',
      'pin',
      'pin_content',
      'media_asset',
    ]) {
      await db.query(
        `CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS)`
      );
    }
    await db.query(
      "INSERT INTO user_profile(id,username,auth_subject) VALUES($1,'test','test')",
      [creator]
    );
    await db.query(
      "INSERT INTO content_category(id,name,slug,color,is_active) VALUES($1,'Text','text','#112233',true), ($2,'Old','old','#112233',false)",
      [categoryId, inactive]
    );
  }, 15000);
  afterAll(async () => {
    await db.end();
  });
  it('rolls back inactive and missing categories and failed content inserts', async () => {
    mockInvalidate.mockClear();
    for (const id of [inactive, randomUUID()]) {
      await expect(save({ ...input, categoryId: id })).rejects.toThrow(
        'active category'
      );
    }
    await db.query(
      "ALTER TABLE pin_content ADD CONSTRAINT simulate_failure CHECK (text_body <> 'failed insert')"
    );
    await expect(
      save({ ...input, contents: [{ kind: 'TEXT', text: 'failed insert' }] })
    ).rejects.toThrow('simulate_failure');
    await db.query('ALTER TABLE pin_content DROP CONSTRAINT simulate_failure');
    expect((await db.query('SELECT * FROM pin')).rows).toHaveLength(0);
    expect(mockInvalidate).not.toHaveBeenCalled();
  });
  it('retrieves each created pin with the same owner, category, location and ordered contents', async () => {
    const note = fc.oneof(
      fc.constant('🌱'.repeat(1000)),
      fc.string({ minLength: 1, maxLength: 1000 }).filter((s) => !!s.trim())
    );
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          longitude: fc.integer({ min: -1799999, max: 1799999 }),
          latitude: fc.integer({ min: -899999, max: 899999 }),
        }),
        fc.option(fc.string()),
        fc.boolean(),
        fc.array(note, { minLength: 1, maxLength: 4 }),
        async (point, title, privatePin, texts) => {
          const coordinate = {
            latitude: point.latitude / 10000,
            longitude: point.longitude / 10000,
          };
          const visibility = privatePin ? 'PRIVATE' : 'PUBLIC';
          const contents = texts.map((text, sortOrder) => ({
            kind: 'TEXT',
            text,
            sortOrder,
            caption: null,
          }));
          const created = await save({
            ...input,
            title,
            visibility,
            coordinate,
            contents: [...contents].reverse(),
          });
          const result = await resolvers.Query.pin(
            null,
            { id: created.id },
            context
          );
          expect(result).toMatchObject({
            id: created.id,
            creator: { id: creator },
            category: { id: categoryId },
            title,
            visibility,
            coordinate,
            contents,
          });
          expect(result).toEqual(created);
        }
      ),
      { numRuns: 30 }
    );
  }, 30000);
});
