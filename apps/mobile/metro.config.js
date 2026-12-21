const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const workspaceRoot = path.resolve(__dirname, '../..');
const projectRoot = __dirname;
const defaults = getDefaultConfig(projectRoot);

const config = {
  projectRoot,
  watchFolders: [
    path.resolve(workspaceRoot, 'ui'),
    path.resolve(workspaceRoot, 'packages/graphql-schema'),
    path.resolve(workspaceRoot, 'node_modules'),
  ],
  transformer: {
    babelTransformerPath: require.resolve('./svgTransformer'),
  },
  resolver: {
    assetExts: defaults.resolver.assetExts.filter((ext) => ext !== 'svg'),
    sourceExts: [...defaults.resolver.sourceExts, 'svg'],
    // Hoisted navigation packages must share React with the native renderer.
    resolveRequest(context, moduleName, platform) {
      if (moduleName === 'react' || moduleName.startsWith('react/')) {
        return context.resolveRequest(
          { ...context, originModulePath: path.join(projectRoot, 'index.js') },
          moduleName,
          platform
        );
      }
      return context.resolveRequest(context, moduleName, platform);
    },
    nodeModulesPaths: [
      path.resolve(projectRoot, 'node_modules'),
      path.resolve(workspaceRoot, 'node_modules'),
    ],
  },
  server: {
    // Android normalizes /assets/../../ui/ to /ui/ before contacting Metro.
    rewriteRequestUrl: (url) => url.replace(/^\/ui\//, '/assets/../../ui/'),
  },
};

module.exports = mergeConfig(defaults, config);
