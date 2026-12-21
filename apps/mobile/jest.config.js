module.exports = {
  preset: 'react-native',
  moduleNameMapper: { '^react$': require.resolve('react') },
  testMatch: ['**/__tests__/**/*.test.ts'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native|@react-navigation)/)',
  ],
};
