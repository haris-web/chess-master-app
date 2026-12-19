/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  roots: ['<rootDir>/tests'],
  // Reanimated/Worklets resolve their JS (non-native) implementations under Jest.
  resolver: 'react-native-reanimated/jest/resolver',
  setupFiles: ['react-native-gesture-handler/jestSetup', '<rootDir>/tests/setup-native.ts'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    // Nitro needs native code at import time; MMKV uses its own in-memory mock under Jest.
    '^react-native-nitro-modules$': '<rootDir>/tests/mocks/react-native-nitro-modules.ts',
  },
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|react-native-svg|react-native-mmkv|nitro-core|standard-navigation|chess\\.js|zustand)',
  ],
  testPathIgnorePatterns: ['/node_modules/', '/fixtures/', '/mocks/'],
};
