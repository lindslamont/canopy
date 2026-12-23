import { randomUUID } from 'crypto';
import * as fc from 'fast-check';
import { Client, type Pool } from 'pg';
import { getRedisCache } from '../../cache/redis';
import { getDbPool } from '../../db/pool';
import { resolvers } from '../resolvers';
import type { PinsInput } from '../pinsInBounds';

jest.mock('../../db/pool');

// Run with TEST_DATABASE_URL pointing to migrated Canopy PostGIS and local Redis.
// Session-local tables shadow the application tables. No application data is changed.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
integration('pinsInBounds', () => {
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const users = [randomUUID(), randomUUID()];
  const categories = [randomUUID(), randomUUID(), randomUUID()];
  const kinds = ['TEXT', 'IMAGE', 'VIDEO', 'AUDIO'];
  const fixtures = Array.from({ length: 60 }, (_, i) => ({
    id: randomUUID(),
    creator: users[i % 2],
    category: categories[i % 3],
    kind: kinds[Math.floor(i / 2) % 4],
    private: i % 5 === 0,
    deleted: i % 7 === 0,
    lon: [-179, -90, -1, 0, 1, 2, 90, 179][i % 8],
    lat: [-75, -40, 0, 1, 2, 40, 75][i % 7],
  }));
  function query(input: PinsInput, admin = false) {
    return resolvers.Query.pinsInBounds(
      null,
      { input },
      {
        user: {
          id: users[0],
          roles: admin ? ['admin'] : [],
          username: 'viewer',
          subject: 'viewer',
          displayName: null,
          avatarUrl: null,
          bio: null,
          createdAt: new Date(),
          claims: {},
        },
      }
    );
  }

  beforeAll(async () => {
    await db.connect();
    jest.mocked(getDbPool).mockReturnValue(db as unknown as Pool);
    await db.query('BEGIN');
    for (const table of [
      'user_profile',
      'content_category',
      'pin',
      'pin_content',
      'media_asset',
    ]) {
      await db.query(
        `CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS) ON COMMIT DROP`
      );
    }
    await db.query(
      `
      INSERT INTO user_profile(id, username, auth_subject)
      SELECT id, id::text, id::text FROM unnest($1::uuid[]) id`,
      [users]
    );
    await db.query(
      `
      INSERT INTO content_category(id, slug, name, color)
      SELECT id, id::text, id::text, '#112233' FROM unnest($1::uuid[]) id`,
      [categories]
    );
    await db.query(
      `
      INSERT INTO pin(id, creator_user_id, category_id, location, visibility, deleted_at)
      SELECT id, creator, category, ST_SetSRID(ST_Point(lon,lat),4326),
        CASE WHEN private THEN 'PRIVATE' ELSE 'PUBLIC' END,
        CASE WHEN deleted THEN now() END
      FROM jsonb_to_recordset($1) AS f(id uuid, creator uuid, category uuid,
        lon float8, lat float8, private boolean, deleted boolean)`,
      [JSON.stringify(fixtures)]
    );
    await db.query(
      `
      INSERT INTO pin_content(pin_id, kind, sort_order, text_body, media_asset_id)
      SELECT id, kind, 0, CASE WHEN kind='TEXT' THEN 'primary' END,
        CASE WHEN kind!='TEXT' THEN gen_random_uuid() END
      FROM jsonb_to_recordset($1) AS f(id uuid, kind text)
      UNION ALL SELECT id, 'TEXT', 1, 'secondary', NULL FROM pin`,
      [JSON.stringify(fixtures)]
    );
    await getRedisCache({
      host: '127.0.0.1',
      port: 6379,
      password: undefined,
      db: 0,
      defaultTtlSeconds: 30,
    }).connect();
  }, 15000);

  afterAll(async () => {
    await db.end(); // Disconnect rolls back the transaction.
    await getRedisCache().disconnect();
  });

  const world = { west: -180, east: 180, south: -90, north: 90 };
  const bounds = fc
    .record({
      west: fc.integer({ min: -180, max: 179 }),
      east: fc.integer({ min: -179, max: 180 }),
      south: fc.integer({ min: -90, max: 89 }),
      north: fc.integer({ min: -89, max: 90 }),
    })
    .filter((b) => b.west !== b.east && b.south < b.north);

  it('returns exactly the visible pins matching the bounds and all primary-content filters across pages', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          bounds: fc.oneof(bounds, bounds, fc.constant(world)),
          categoryIds: fc.subarray(categories),
          contentKinds: fc.subarray(kinds),
          creatorId: fc.option(fc.constant(users[0])),
          limit: fc.integer({ min: 1, max: 12 }),
          sort: fc.constantFrom(
            'NEWEST' as const,
            'OLDEST' as const,
            'NEAREST' as const
          ),
          zoom: fc.integer({ min: 0, max: 22 }),
        }),
        fc.boolean(),
        async (input, admin) => {
          const { west, east, north, south } = input.bounds;
          const expected = fixtures.filter(
            (p) =>
              !p.deleted &&
              (admin || !p.private || p.creator === users[0]) &&
              (west < east
                ? p.lon >= west && p.lon <= east
                : p.lon >= west || p.lon <= east) &&
              p.lat >= south &&
              p.lat <= north &&
              (!input.categoryIds.length ||
                input.categoryIds.includes(p.category)) &&
              (!input.contentKinds.length ||
                input.contentKinds.includes(p.kind)) &&
              (!input.creatorId || input.creatorId === p.creator)
          );
          const ids: string[] = [];
          let after: string | null = null;
          do {
            const page: Awaited<ReturnType<typeof query>> = await query(
              { ...input, includeClusters: false, after },
              admin
            );
            expect(page.pins.length).toBeLessThanOrEqual(input.limit);
            expect(page.clusters).toHaveLength(0);
            for (const pin of page.pins) {
              const fixture = expected.find((f) => f.id === pin.id)!;
              expect(pin.coordinate).toEqual({
                longitude: fixture.lon,
                latitude: fixture.lat,
              });
              expect(pin.category.id).toBe(fixture.category);
              expect(pin.creator.id).toBe(fixture.creator);
              expect(pin.primaryContentKind).toBe(fixture.kind);
              ids.push(pin.id);
            }
            expect(ids.length).toBeLessThanOrEqual(expected.length);
            after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
          } while (after);
          expect(ids.sort()).toEqual(expected.map((f) => f.id).sort());
        }
      ),
      { numRuns: 100 }
    );
  }, 30000);

  it('keeps combined category, primary kind and creator filters isolated in cached pin and cluster results', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.subarray(categories, { minLength: 1 }),
        fc.subarray(kinds, { minLength: 1 }),
        async (categoryIds, contentKinds) => {
          // Use identical viewports and roles, varying only the creator.
          for (const creatorId of [null, ...users]) {
            const input = {
              bounds: world,
              categoryIds,
              contentKinds,
              creatorId,
            };
            const expected = fixtures.filter(
              (p) =>
                !p.deleted &&
                categoryIds.includes(p.category) &&
                contentKinds.includes(p.kind) &&
                (!creatorId || creatorId === p.creator)
            );
            const detail = await query({ ...input, zoom: 14 }, true);
            expect(detail.pins.map((p) => p.id).sort()).toEqual(
              expected.map((p) => p.id).sort()
            );
            const overview = await query({ ...input, zoom: 0 }, true);
            const count = overview.clusters.reduce(
              (sum, cluster) => sum + cluster.count,
              overview.pins.length
            );
            expect(count).toBe(expected.length);
          }
        }
      ),
      { numRuns: 30 }
    );
  }, 30000);

  it('allows a public creator filter without revealing their private pins', async () => {
    const input = {
      bounds: world,
      zoom: 14,
      creatorId: users[1],
      includeClusters: false,
    };
    const expected = fixtures
      .filter((p) => p.creator === users[1] && !p.deleted && !p.private)
      .map((p) => p.id)
      .sort();
    for (const admin of [false, true]) {
      const page = await query({ ...input, publicCreatorOnly: true }, admin);
      expect(page.pins.map((p) => p.id).sort()).toEqual(expected);
    }
    const adminPage = await query(input, true);
    expect(
      adminPage.pins.some((p) =>
        fixtures.some((f) => f.id === p.id && f.private)
      )
    ).toBe(true);
  });

  it('clusters only visible pins at low zoom and isolates cached pages by role and exact bounds', async () => {
    const input = { bounds: world, zoom: 1 };
    for (const admin of [true, false]) {
      const page = await query(input, admin);
      expect(page.clusters.length).toBeGreaterThan(0);
      expect(
        page.clusters.reduce((n, c) => n + c.count, page.pins.length)
      ).toBe(
        fixtures.filter(
          (p) => !p.deleted && (admin || !p.private || p.creator === users[0])
        ).length
      );
    }
    const edge = { ...input, zoom: 14, bounds: { ...world, west: 1 } };
    const first = await query(edge);
    expect(first.pins.some((p) => p.coordinate.longitude === 1)).toBe(true);
    const narrower = await query({
      ...edge,
      bounds: { ...world, west: 1.00001 },
    });
    expect(narrower.pins.every((p) => p.coordinate.longitude > 1)).toBe(true);
    await expect(query({ ...edge, creatorId: users[1] })).rejects.toMatchObject(
      { extensions: { code: 'FORBIDDEN' } }
    );
  });
});
