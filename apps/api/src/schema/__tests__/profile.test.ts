import { randomUUID } from 'crypto';
import * as fc from 'fast-check';
import { Client, type Pool } from 'pg';
import { getDbPool } from '../../db/pool';
import { createPin } from '../createPin';
import { profilePins } from '../myPins';
import { pin } from '../pin';
import { updateMyProfile, userProfile } from '../profile';

jest.mock('../../db/pool');
const mockCache = new Map<string, unknown>();
const mockInvalidate = jest.fn().mockResolvedValue(undefined);
jest.mock('../../cache/redis', () => ({
  getRedisCache: () => ({
    get: async (key: string) => mockCache.get(key) ?? null,
    set: async (key: string, value: unknown) => {
      mockCache.set(key, value);
    },
    invalidatePattern: mockInvalidate,
  }),
}));

function user(username: string) {
  return {
    id: randomUUID(),
    username,
    subject: username,
    roles: [],
    displayName: null,
    bio: null,
    avatarUrl: null,
    createdAt: new Date(),
    claims: {},
  };
}
const owner = user('profile_owner');
const other = user('profile_visitor');

it('rejects any bio with more than 500 characters after trimming', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.constantFrom('a', ' ', '\u00e9', '\u4e16', '\u{1f331}'), {
        minLength: 499,
        maxLength: 650,
      }),
      async (middle) => {
        await expect(
          updateMyProfile({ bio: ' a' + middle.join('') + 'z ' }, owner)
        ).rejects.toMatchObject({
          message: 'Your bio must be 500 characters or fewer.',
          extensions: { code: 'BAD_USER_INPUT' },
        });
      }
    )
  );
  expect(getDbPool).not.toHaveBeenCalled();
});

const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
integration('profiles stored with PostGIS pins', () => {
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const categoryId = randomUUID();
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
    for (const profile of [owner, other]) {
      await db.query(
        'INSERT INTO user_profile(id,username,auth_subject) VALUES ($1,$2,$3)',
        [profile.id, profile.username, profile.subject]
      );
    }
    await db.query(
      "INSERT INTO content_category(id,slug,name,color) VALUES($1,'profiles','Profiles','#112233')",
      [categoryId]
    );
  }, 15000);
  afterAll(async () => {
    await db.end();
  });

  async function create(visibility: 'PUBLIC' | 'PRIVATE') {
    return createPin(
      {
        categoryId,
        visibility,
        coordinate: { latitude: -26, longitude: 28 },
        contents: [{ kind: 'TEXT', text: 'Profile story' }],
      },
      owner
    );
  }

  it('updates only specified fields, normalizes handles, and refreshes cached creator details', async () => {
    const story = await create('PUBLIC');
    expect(await pin(story.id, other)).toMatchObject({
      creator: { username: owner.username },
    });
    const bio = '\u{1f331}'.repeat(500);
    expect(
      await updateMyProfile(
        {
          username: '  Canopy.Walker ',
          bio: ' ' + bio + ' ',
          displayName: '  A Walker  ',
        },
        owner
      )
    ).toMatchObject({
      username: 'canopy.walker',
      bio,
      displayName: 'A Walker',
    });
    expect(await pin(story.id, other)).toMatchObject({
      creator: { username: 'canopy.walker', bio },
    });
    expect(mockInvalidate).toHaveBeenCalledWith('pins:*');
    await expect(
      updateMyProfile({ username: ' CANOPY.WALKER ' }, other)
    ).rejects.toMatchObject({
      extensions: { code: 'USERNAME_TAKEN' },
    });
    expect(await updateMyProfile({ bio: null }, owner)).toMatchObject({
      username: 'canopy.walker',
      bio: null,
      displayName: 'A Walker',
    });
    expect(await userProfile(owner.id)).toMatchObject({
      username: 'canopy.walker',
    });
  });

  it('accepts only the user\u2019s uploaded images and queues a removed avatar', async () => {
    async function asset(ownerId: string, kind: 'IMAGE' | 'AUDIO') {
      const id = randomUUID();
      await db.query(
        "INSERT INTO media_asset(id,owner_user_id,kind,status,bucket,object_key,content_type,byte_size) VALUES($1,$2,$3,'UPLOADED','test',$4,$5,100)",
        [
          id,
          ownerId,
          kind,
          'avatar/' + id,
          kind === 'IMAGE' ? 'image/jpeg' : 'audio/mpeg',
        ]
      );
      return id;
    }
    const ownImage = await asset(owner.id, 'IMAGE');
    const foreignImage = await asset(other.id, 'IMAGE');
    const ownAudio = await asset(owner.id, 'AUDIO');
    for (const id of [foreignImage, ownAudio]) {
      await expect(
        updateMyProfile(
          { avatarMediaId: id, displayName: 'Invalid edit' },
          owner
        )
      ).rejects.toMatchObject({ extensions: { code: 'BAD_USER_INPUT' } });
    }
    expect(
      await updateMyProfile({ avatarMediaId: ownImage }, owner)
    ).toMatchObject({
      avatarKey: 'avatar/' + ownImage,
    });
    expect(await userProfile(owner.id)).toMatchObject({
      avatarKey: 'avatar/' + ownImage,
    });
    expect(await updateMyProfile({ avatarMediaId: null }, owner)).toMatchObject(
      { avatarKey: null }
    );
    const {
      rows: [removed],
    } = await db.query(
      'SELECT cleanup_pending_at FROM media_asset WHERE id=$1',
      [ownImage]
    );
    expect(removed.cleanup_pending_at).toBeTruthy();
  });

  it('keeps private pins out of another profile even when requested explicitly', async () => {
    const publicPin = await create('PUBLIC');
    const privatePin = await create('PRIVATE');
    const ids = (page: Awaited<ReturnType<typeof profilePins>>) =>
      page.edges.map((edge) => edge.node.id);
    expect(ids(await profilePins(owner.id, null, owner))).toEqual(
      expect.arrayContaining([publicPin.id, privatePin.id])
    );
    expect(ids(await profilePins(owner.id, null, other))).toContain(
      publicPin.id
    );
    expect(ids(await profilePins(owner.id, null, other))).not.toContain(
      privatePin.id
    );
    expect(
      ids(await profilePins(owner.id, { visibility: 'PRIVATE' }, other))
    ).toEqual([]);
  });
});
