import type { CodegenConfig } from '@graphql-codegen/cli'

const config: CodegenConfig = {
  schema: 'node_modules/@octokit/graphql-schema/schema.graphql',
  documents: ['src/services/github/graphql/**/*.graphql'],
  ignoreNoDocuments: false,
  generates: {
    'src/services/github/graphql/generated/sdk.ts': {
      plugins: ['typescript-operations', 'typed-document-node'],
      config: {
        strictScalars: true,
        scalars: {
          Base64String: 'string',
          BigInt: 'string',
          CustomPropertyValue: 'unknown',
          Date: 'string',
          DateTime: 'string',
          GitObjectID: 'string',
          GitRefname: 'string',
          GitSSHRemote: 'string',
          GitTimestamp: 'string',
          HTML: 'string',
          PreciseDateTime: 'string',
          URI: 'string',
          X509Certificate: 'string',
          _Any: 'unknown',
        },
        onlyOperationTypes: true,
        skipTypename: true,
        useTypeImports: true,
        enumsAsTypes: true,
        avoidOptionals: false,
        dedupeFragments: true,
        documentMode: 'documentNode',
      },
    },
  },
}

export default config
