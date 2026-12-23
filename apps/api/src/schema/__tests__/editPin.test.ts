import { randomUUID } from 'crypto';
import * as fc from 'fast-check';
import { Client, type Pool } from 'pg';
import { getDbPool } from '../../db/pool';
import { createPin } from '../createPin';
import { deletePin, updatePin } from '../editPin';
import { myPins } from '../myPins';
import { pin } from '../pin';
import { pinsInBounds } from '../pinsInBounds';

jest.mock('../../db/pool');
const mockCache = new Map<string, unknown>();
jest.mock('../../cache/redis', () => ({
  getRedisCache: () => ({
    get: async (key: string) => mockCache.get(key) ?? null,
    set: async (key: string, value: unknown) => {
      mockCache.set(key, value);
    },
    del: async (key: string) => {
      mockCache.delete(key);
    },
    invalidatePattern: async (
      _pattern: string,
      matches: (key: string) => boolean
    ) => {
      for (const key of mockCache.keys())
        if (key.startsWith('pins:') && matches(key)) mockCache.delete(key);
    },
  }),
}));

const viewer = (username: string, roles: string[] = []) => ({
  id: randomUUID(),
  username,
  roles,
  subject: username,
  displayName: null,
  bio: null,
  avatarUrl: null,
  createdAt: new Date(),
  claims: {},
});
const owner = viewer('pin_owner');
const other = viewer('pin_other');
const admin = viewer('pin_admin', ['admin']);
const categoryId = randomUUID();
const secondCategory = randomUUID();
const coordinate = { longitude: 28, latitude: -26 };
const viewport = {
  bounds: { west: 25, east: 30, south: -32, north: -20 },
  zoom: 14,
};
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
integration('pin edits and soft deletion', () => {
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  beforeAll(async () => {
    await db.connect();
    const client = { query: db.query.bind(db), release: jest.fn() };
    jest.mocked(getDbPool).mockReturnValue({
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
        'CREATE TEMP TABLE ' +
          table +
          ' (LIKE public.' +
          table +
          ' INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)'
      );
    }
    for (const user of [owner, other, admin])
      await db.query(
        'INSERT INTO user_profile(id,username,auth_subject) VALUES ($1,$2,$3)',
        [user.id, user.username, user.subject]
      );
    for (const id of [categoryId, secondCategory])
      await db.query(
        "INSERT INTO content_category(id,slug,name,color) VALUES($1,$1::uuid::text,'Example','#112233')",
        [id]
      );
  }, 15000);
  afterAll(async () => {
    await db.end();
  });

  it('removes every deleted pin from warm viewport results and My Pins', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.boolean(),
        fc.integer({ min: -29, max: -23 }),
        fc.integer({ min: 26, max: 29 }),
        async (privatePin, latitude, longitude) => {
          const created = await createPin(
            {
              categoryId,
              coordinate: { latitude, longitude },
              visibility: privatePin ? 'PRIVATE' : 'PUBLIC',
              contents: [{ kind: 'TEXT', text: 'Delete me' }],
            },
            owner
          );
          expect(
            (await pinsInBounds(viewport, owner)).pins.map((p) => p.id)
          ).toContain(created.id);
          expect(
            (await pinsInBounds(viewport, other)).pins.some(
              (p) => p.id === created.id
            )
          ).toBe(!privatePin);
          expect(
            (await myPins(null, owner)).edges.map((edge) => edge.node.id)
          ).toContain(created.id);
          await expect(deletePin(created.id, other)).rejects.toMatchObject({
            extensions: { code: 'FORBIDDEN' },
          });
          expect(await deletePin(created.id, owner)).toEqual({
            deletedPinId: created.id,
          });
          expect(await deletePin(created.id, owner)).toEqual({
            deletedPinId: created.id,
          });
          for (const user of [owner, other]) {
            expect(
              (await pinsInBounds(viewport, user)).pins.map((p) => p.id)
            ).not.toContain(created.id);
            expect(
              (await myPins(null, user)).edges.map((edge) => edge.node.id)
            ).not.toContain(created.id);
            await expect(pin(created.id, user)).resolves.toBeNull();
          }
          const {
            rows: [row],
          } = await db.query('SELECT deleted_at FROM pin WHERE id=$1', [
            created.id,
          ]);
          expect(row.deleted_at).toBeTruthy();
        }
      ),
      { numRuns: 20 }
    );
  }, 30000);

  it('paginates tied timestamps and filters the current owner and visibility', async () => {
    const create = (
      title: string,
      visibility: 'PUBLIC' | 'PRIVATE',
      user = owner
    ) =>
      createPin(
        {
          title,
          visibility,
          coordinate,
          categoryId,
          contents: [{ kind: 'TEXT', text: title }],
        },
        user
      );
    const first = await create('First', 'PRIVATE');
    const second = await create('Second', 'PRIVATE');
    const third = await create('Third', 'PUBLIC');
    await create('Another owner', 'PRIVATE', other);
    await db.query(
      "UPDATE pin SET created_at='2026-12-23 10:15:00.123456+00' WHERE id=ANY($1::uuid[])",
      [[first.id, second.id, third.id]]
    );
    const a = await myPins(
      { limit: 1, visibility: 'PRIVATE', categoryIds: [categoryId] },
      owner
    );
    const b = await myPins(
      {
        limit: 1,
        visibility: 'PRIVATE',
        categoryIds: [categoryId],
        after: a.pageInfo.endCursor,
      },
      owner
    );
    expect(a.pageInfo.hasNextPage).toBe(true);
    expect(b.pageInfo.hasNextPage).toBe(false);
    expect([a.edges[0].node.id, b.edges[0].node.id]).toEqual(
      [first.id, second.id].sort().reverse()
    );
  });

  it('preserves shared and avatar media, queues the final detached asset, and rolls back invalid edits', async () => {
    const newMedia = async () => {
      const id = randomUUID();
      await db.query(
        `INSERT INTO media_asset(id,owner_user_id,kind,status,bucket,object_key,content_type,byte_size)
        VALUES($1,$2,'IMAGE','UPLOADED','test',$1::uuid::text,'image/jpeg',100)`,
        [id, owner.id]
      );
      return id;
    };
    const asset = await newMedia();
    const replacement = await newMedia();
    const withMedia = () =>
      createPin(
        {
          categoryId,
          coordinate,
          contents: [
            { kind: 'IMAGE', mediaAssetId: asset },
            { kind: 'TEXT', text: 'Original note' },
          ],
        },
        owner
      );
    const first = await withMedia();
    const shared = await withMedia();
    const note = (
      await db.query(
        "SELECT id FROM pin_content WHERE pin_id=$1 AND kind='TEXT'",
        [first.id]
      )
    ).rows[0].id;
    await expect(
      updatePin({ id: first.id, title: 'Blocked' }, other)
    ).rejects.toMatchObject({ extensions: { code: 'FORBIDDEN' } });
    await expect(
      updatePin(
        {
          id: first.id,
          title: 'Rolled back',
          contents: [{ kind: 'IMAGE', mediaAssetId: randomUUID() }],
        },
        owner
      )
    ).rejects.toMatchObject({ extensions: { code: 'BAD_USER_INPUT' } });
    expect(await pin(first.id, owner)).toMatchObject({
      title: null,
      contents: [{ media: { id: asset } }, { id: note, text: 'Original note' }],
    });
    await pin(first.id, other);
    await updatePin(
      {
        id: first.id,
        title: 'Edited',
        visibility: 'PRIVATE',
        categoryId: secondCategory,
        contents: [
          { id: note, kind: 'TEXT', text: 'Edited note', sortOrder: 1 },
          { kind: 'IMAGE', mediaAssetId: replacement, sortOrder: 0 },
        ],
      },
      admin
    );
    await expect(pin(first.id, other)).resolves.toBeNull();
    expect(await pin(first.id, owner)).toMatchObject({
      title: 'Edited',
      category: { id: secondCategory },
      contents: [
        { media: { id: replacement } },
        { id: note, text: 'Edited note' },
      ],
    });
    const pending = async (id: string) =>
      (
        await db.query(
          'SELECT cleanup_pending_at FROM media_asset WHERE id=$1',
          [id]
        )
      ).rows[0].cleanup_pending_at;
    expect(await pending(asset)).toBeNull();
    await deletePin(shared.id, admin);
    expect(await pending(asset)).toBeTruthy();
    await db.query(
      'UPDATE user_profile SET avatar_media_asset_id=$1 WHERE id=$2',
      [replacement, owner.id]
    );
    await deletePin(first.id, owner);
    expect(await pending(replacement)).toBeNull();
  });
});
