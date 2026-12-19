// Native-module stand-ins for Jest (runs before the test framework loads).
// Worklets' own mock runs worklets synchronously on the JS thread.
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
// The engine WebView has no native module under Jest; render a plain view.
jest.mock('react-native-webview', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return { WebView: View, default: View };
});

// Wi-Fi play: native modules are not available in Jest. Session logic is tested
// with the in-memory transport; screens get inert stand-ins.
jest.mock('react-native-tcp-socket', () => {
  const server = () => ({
    listen: (_o: unknown, cb?: () => void) => {
      if (cb) setTimeout(cb, 0);
    },
    close: () => undefined,
    on: () => undefined,
    address: () => ({ port: 47653 }),
  });
  return {
    __esModule: true,
    default: {
      createServer: server,
      createConnection: () => {
        throw new Error('No network in tests');
      },
    },
  };
});

jest.mock('react-native-zeroconf', () => {
  class Zeroconf {
    on() {
      return this;
    }
    scan() {}
    stop() {}
    publishService() {
      return Promise.resolve({});
    }
    unpublishService() {
      return Promise.resolve(null);
    }
    updateService() {
      return Promise.resolve({});
    }
    removeDeviceListeners() {}
    removeAllListeners() {
      return this;
    }
  }
  return { __esModule: true, default: Zeroconf, ImplType: { NSD: 'NSD', DNSSD: 'DNSSD' } };
});

jest.mock('expo-network', () => ({
  NetworkStateType: { WIFI: 'WIFI', ETHERNET: 'ETHERNET', CELLULAR: 'CELLULAR', NONE: 'NONE' },
  getNetworkStateAsync: () => Promise.resolve({ type: 'WIFI', isConnected: true }),
  getIpAddressAsync: () => Promise.resolve('192.168.1.20'),
}));

// expo-audio / expo-haptics: native players are not available under Jest.
jest.mock('expo-audio', () => ({
  createAudioPlayer: jest.fn(() => ({
    play: jest.fn(),
    seekTo: jest.fn(() => Promise.resolve()),
    remove: jest.fn(),
  })),
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
