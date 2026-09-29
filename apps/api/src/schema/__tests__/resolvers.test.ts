import { graphql } from 'graphql';
import type { AuthenticatedUser } from '../../auth/jwt';
import { getDbPool } from '../../db/pool';
import { buildSchema } from '../index';

jest.mock('../../db/pool', () => ({
  getDbPool: jest.fn(),
}));

const mockedGetDbPool = getDbPool as jest.MockedFunction<typeof getDbPool>;

function testUser(overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser {
  return {
    id: 'profile-1',
    subject: 'auth-subject-1',
    username: 'testuser',
    displayName: 'Test User',
    bio: null,
    avatarUrl: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    roles: ['user'],
    claims: { sub: 'auth-subject-1' },
    ...overrides,
  };
}

const categoryRows = [
  {
    id: 'category-a',
    slug: 'images',
    name: 'Images',
    description: 'Photographs and visual artwork pinned to a location.',
    color: '#4F86C6',
    icon: 'image',
    is_active: true,
    sort_order: 1,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
  },
  {
    id: 'category-b',
    slug: 'archive',
    name: 'Archive',
    description: null,
    color: '#777777',
    icon: null,
    is_active: false,
    sort_order: 99,
    created_at: new Date('2026-01-02T00:00:00.000Z'),
    updated_at: new Date('2026-01-02T00:00:00.000Z'),
  },
];

describe('bootstrap resolvers', () => {
  const schema = buildSchema();
  const query = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockedGetDbPool.mockReturnValue({
      query,
    } as unknown as ReturnType<typeof getDbPool>);
  });

  it('returns me and active categories in one authenticated bootstrap operation', async () => {
    query.mockResolvedValueOnce({ rows: categoryRows.filter((row) => row.is_active) });

    const result = await graphql({
      schema,
      source: `
        query ViewerBootstrap {
          me {
            id
            username
            displayName
            bio
            avatarUrl
            createdAt
          }
          categories {
            id
            slug
            name
            isActive
            sortOrder
          }
        }
      `,
      contextValue: { user: testUser() },
    });

    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({
      me: {
        id: 'profile-1',
        username: 'testuser',
        displayName: 'Test User',
        bio: null,
        avatarUrl: null,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      categories: [
        {
          id: 'category-a',
          slug: 'images',
          name: 'Images',
          isActive: true,
          sortOrder: 1,
        },
      ],
    });
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('FROM content_category'), [
      false,
    ]);
  });

  it('filters inactive categories for non-admin users even when requested', async () => {
    query.mockResolvedValueOnce({ rows: categoryRows.filter((row) => row.is_active) });

    const result = await graphql({
      schema,
      source: `
        query Categories {
          categories(includeInactive: true) {
            slug
            isActive
          }
        }
      `,
      contextValue: { user: testUser() },
    });

    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({
      categories: [{ slug: 'images', isActive: true }],
    });
    expect(query).toHaveBeenCalledWith(expect.any(String), [false]);
  });

  it('allows admin users to include inactive categories', async () => {
    query.mockResolvedValueOnce({ rows: categoryRows });

    const result = await graphql({
      schema,
      source: `
        query AdminCategories {
          categories(includeInactive: true) {
            slug
            isActive
          }
        }
      `,
      contextValue: { user: testUser({ roles: ['user', 'admin'] }) },
    });

    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({
      categories: [
        { slug: 'images', isActive: true },
        { slug: 'archive', isActive: false },
      ],
    });
    expect(query).toHaveBeenCalledWith(expect.any(String), [true]);
  });

  it('rejects bootstrap fields when the request is unauthenticated', async () => {
    const result = await graphql({
      schema,
      source: `
        query ViewerBootstrap {
          me { id }
          categories { id }
        }
      `,
      contextValue: { user: null },
    });

    expect(result.errors).toHaveLength(2);
    expect(result.errors?.map((error) => error.extensions.code)).toEqual([
      'UNAUTHENTICATED',
      'UNAUTHENTICATED',
    ]);
    expect(query).not.toHaveBeenCalled();
  });
});
