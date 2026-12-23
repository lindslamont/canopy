import type { CodegenConfig } from '@graphql-codegen/cli';

const config: CodegenConfig = {
  schema: '../../packages/graphql-schema/schema.graphql',
  documents: ['src/graphql/operations/**/*.graphql'],
  generates: {
    'src/graphql/generated/graphql.ts': {
      plugins: ['typescript', 'typescript-operations', 'typed-document-node'],
      config: {
        // Nullable inputs can be omitted. Pin edits distinguish omission from null.
        avoidOptionals: {
          field: true,
          object: true,
          inputValue: false,
          defaultValue: false,
        },
        enumsAsTypes: true,
      },
    },
  },
};

export default config;
