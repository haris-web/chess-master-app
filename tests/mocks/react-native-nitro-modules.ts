/**
 * Jest stub for react-native-nitro-modules. The real package needs the native
 * TurboModule at import time. react-native-mmkv returns its own in-memory mock
 * under Jest before touching Nitro, so these entry points must never run.
 */
const unavailable = (): never => {
  throw new Error('NitroModules are not available in Jest');
};

export const NitroModules = {
  createHybridObject: unavailable,
  getHybridObjectConstructor: unavailable,
  hasHybridObject: () => false,
  box: unavailable,
};
