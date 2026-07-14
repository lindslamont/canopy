import { makeExecutableSchema } from '@graphql-tools/schema';
import { readFileSync } from 'fs';
import { join } from 'path';
import { resolvers } from './resolvers';

/**
 * Load the GraphQL schema from the shared graphql-schema package.
 */
function loadSchemaString(): string {
  // Resolve schema from the graphql-schema package.
  // __dirname is .../apps/api/src/schema — four levels up reaches the workspace root.
  const schemaPath = join(
    __dirname,
    '../../../../packages/graphql-schema/schema.graphql',
  );
  return readFileSync(schemaPath, 'utf-8');
}

/**
 * Build the executable GraphQL schema with type definitions and resolvers.
 */
export function buildSchema() {
  const typeDefs = loadSchemaString();

  return makeExecutableSchema({
    typeDefs,
    resolvers,
  });
}
