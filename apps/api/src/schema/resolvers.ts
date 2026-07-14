import { GraphQLScalarType, Kind } from 'graphql';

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

  Query: {
    me: () => { throw new Error('Not implemented'); },
    searchLocations: () => { throw new Error('Not implemented'); },
    categories: () => { throw new Error('Not implemented'); },
    pinsInBounds: () => { throw new Error('Not implemented'); },
    pin: () => { throw new Error('Not implemented'); },
    myPins: () => { throw new Error('Not implemented'); },
    mediaAsset: () => { throw new Error('Not implemented'); },
  },

  Mutation: {
    updateMyProfile: () => { throw new Error('Not implemented'); },
    requestMediaUpload: () => { throw new Error('Not implemented'); },
    completeMediaUpload: () => { throw new Error('Not implemented'); },
    createPin: () => { throw new Error('Not implemented'); },
    updatePin: () => { throw new Error('Not implemented'); },
    deletePin: () => { throw new Error('Not implemented'); },
    createCategory: () => { throw new Error('Not implemented'); },
    updateCategory: () => { throw new Error('Not implemented'); },
  },
};
