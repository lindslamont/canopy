import { userProfile, updateMyProfile, type UpdateMyProfileInput } from './profile';
import { myPins, profilePins, type MyPinsInput } from './myPins';
import { updatePin, deletePin, type UpdatePinInput } from './editPin';
import { mediaAsset, requestMediaUpload, completeMediaUpload, type UploadInput, type CompleteInput } from './mediaUpload';
import { createPin, type CreatePinInput } from './createPin';
import { pin, mediaFields, avatarUrl } from './pin';
import { GraphQLError, GraphQLScalarType, Kind } from 'graphql';
import type { AuthenticatedUser } from '../auth/jwt';
import { getDbPool } from '../db/pool';
import { searchLocations, type LocationSearchInput } from './searchLocations';
import { pinsInBounds, type PinsInput } from './pinsInBounds';

interface GraphQLContext {
  user: AuthenticatedUser | null;
}

interface CategoriesArgs {
  includeInactive?: boolean | null;
}

function requireUser(context: GraphQLContext): AuthenticatedUser {
  if (!context.user) {
    throw new GraphQLError('Authentication required.', {
      extensions: { code: 'UNAUTHENTICATED' },
    });
  }

  return context.user;
}

function requireAdmin(context: GraphQLContext): AuthenticatedUser {
  const user = requireUser(context);
  if (!user.roles.includes('admin')) {
    throw new GraphQLError('Administrator role required.', {
      extensions: { code: 'FORBIDDEN' },
    });
  }

  return user;
}

function notImplemented(): never {
  throw new Error('Not implemented');
}

function mapCategoryRow(row: {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  color: string;
  icon: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: Date;
  updated_at: Date;
}) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    color: row.color,
    icon: row.icon,
    isActive: row.is_active,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Custom scalar resolvers for DateTime and URL.
 * Full resolver implementations are added in later tasks.
 */
const DateTimeScalar = new GraphQLScalarType({
  name: 'DateTime',
  description: 'ISO-8601 UTC timestamp string',
  serialize: (value) => (value instanceof Date ? value.toISOString() : String(value)),
  parseValue: (value) => (typeof value === 'string' ? new Date(value) : null),
  parseLiteral: (ast) =>
    ast.kind === Kind.STRING ? new Date(ast.value) : null,
});

const URLScalar = new GraphQLScalarType({
  name: 'URL',
  description: 'Absolute URL string',
  serialize: (value) => String(value),
  parseValue: (value) => String(value),
  parseLiteral: (ast) => (ast.kind === Kind.STRING ? ast.value : null),
});

/**
 * Stub resolvers — full implementations are wired in subsequent tasks.
 * Each resolver returns a placeholder error so the schema boots without
 * runtime crashes while remaining clearly unimplemented.
 */
export const resolvers = {
  DateTime: DateTimeScalar,
  URL: URLScalar,

  UserProfile: { avatarUrl },
  MediaAsset: mediaFields,
  Query: {
    me: (_parent: unknown, _args: unknown, context: GraphQLContext) => {
      const user = requireUser(context);
      return {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        bio: user.bio,
        avatarUrl: user.avatarUrl,
        avatarKey: user.avatarKey,
        createdAt: user.createdAt,
      };
    },
    userProfile: (_parent: unknown, { id }: { id: string }, context: GraphQLContext) => {
      requireUser(context);
      return userProfile(id);
    },
    profilePins: (_parent: unknown, { userId, input }: { userId: string; input?: MyPinsInput | null }, context: GraphQLContext) =>
      profilePins(userId, input, requireUser(context)),
    searchLocations: (
      _parent: unknown,
      { input }: { input: LocationSearchInput },
      context: GraphQLContext,
    ) => {
      requireUser(context);
      return searchLocations(input);
    },
    categories: async (
      _parent: unknown,
      args: CategoriesArgs,
      context: GraphQLContext,
    ) => {
      const user = requireUser(context);
      const canIncludeInactive =
        args.includeInactive === true && user.roles.includes('admin');
      const pool = getDbPool();
      const result = await pool.query(
        `
        SELECT id, slug, name, description, color, icon, is_active, sort_order, created_at, updated_at
        FROM content_category
        WHERE ($1::boolean = true OR is_active = true)
        ORDER BY sort_order ASC, name ASC
        `,
        [canIncludeInactive],
      );

      return result.rows.map(mapCategoryRow);
    },
    pinsInBounds: (_parent: unknown, { input }: { input: PinsInput }, context: GraphQLContext) =>
      pinsInBounds(input, requireUser(context)),
    pin: (_parent: unknown, { id }: { id: string }, context: GraphQLContext) =>
      pin(id, requireUser(context)),
    myPins: (_parent: unknown, { input }: { input?: MyPinsInput | null }, context: GraphQLContext) =>
      myPins(input, requireUser(context)),
    mediaAsset: (_parent: unknown, { id }: {id:string}, context:GraphQLContext) => mediaAsset(id,requireUser(context)),
  },

  Mutation: {
    updateMyProfile: (_parent: unknown, { input }: { input: UpdateMyProfileInput }, context: GraphQLContext) =>
      updateMyProfile(input, requireUser(context)),
    requestMediaUpload: (_parent: unknown, {input}: {input:UploadInput}, context:GraphQLContext) =>
      requestMediaUpload(input, requireUser(context)),
    completeMediaUpload: (_parent: unknown, {input}: {input:CompleteInput}, context:GraphQLContext) =>
      completeMediaUpload(input, requireUser(context)),
    createPin: (_parent: unknown, { input }: { input: CreatePinInput }, context: GraphQLContext) =>
      createPin(input, requireUser(context)),
    updatePin: (_parent: unknown, { input }: { input: UpdatePinInput }, context: GraphQLContext) =>
      updatePin(input, requireUser(context)),
    deletePin: (_parent: unknown, { id }: { id: string }, context: GraphQLContext) =>
      deletePin(id, requireUser(context)),
    createCategory: (_parent: unknown, _args: unknown, context: GraphQLContext) => {
      requireAdmin(context);
      notImplemented();
    },
    updateCategory: (_parent: unknown, _args: unknown, context: GraphQLContext) => {
      requireAdmin(context);
      notImplemented();
    },
  },
};
