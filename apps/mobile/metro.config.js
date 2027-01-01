const { join } = require('node:path')
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config')
module.exports = mergeConfig(getDefaultConfig(__dirname), {
  maxWorkers: 3,
  resolver: {
    nodeModulesPaths: [join(__dirname, 'node_modules')],
    blockList: /\/android\/app\/\.cxx\//,
  },
  watchFolders: ['core', 'theme', 'i18n'].map((name) =>
    join(__dirname, '../../packages', name)
  ),
  transformer: {
    getTransformOptions: async () => ({
      transform: { experimentalImportSupport: true, inlineRequires: true },
    }),
  },
})
