jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(),
    setItem: jest.fn(),
  },
}));

jest.mock('@react-native-community/geolocation', () => ({
  __esModule: true,
  default: {
    getCurrentPosition: jest.fn(),
  },
}));

jest.mock('react-native-permissions', () => ({
  PERMISSIONS: {
    ANDROID: {
      ACCESS_FINE_LOCATION: 'android.permission.ACCESS_FINE_LOCATION',
    },
    IOS: {
      LOCATION_WHEN_IN_USE: 'ios.permission.LOCATION_WHEN_IN_USE',
    },
  },
  RESULTS: {
    BLOCKED: 'blocked',
    DENIED: 'denied',
    GRANTED: 'granted',
    LIMITED: 'limited',
    UNAVAILABLE: 'unavailable',
  },
  check: jest.fn(),
  request: jest.fn(),
}));

import {
  DEFAULT_MAP_CENTER,
  DEFAULT_WORLD_ZOOM,
  getInitialMapLocation,
  USER_LOCATION_ZOOM,
  type Coordinate,
} from '../mapLocation';

function createStorage(initialLocation?: Coordinate) {
  const store = new Map<string, string>();

  if (initialLocation) {
    store.set(
      '@geo-content-platform/last-user-location',
      JSON.stringify({
        ...initialLocation,
        capturedAt: '2026-10-01T00:00:00.000Z',
      }),
    );
  }

  return {
    getItem: jest.fn(async (key: string) => store.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
  };
}

function createGeolocation(coordinate: Coordinate) {
  return {
    getCurrentPosition: jest.fn((success) => {
      success({
        coords: coordinate,
      });
    }),
  };
}

describe('map location bootstrap', () => {
  it('centers on GPS coordinates when permission is granted', async () => {
    const gpsLocation = {
      latitude: 51.5072,
      longitude: -0.1276,
    };
    const permissionClient = {
      check: jest.fn(async () => 'granted' as const),
      request: jest.fn(),
    };
    const storage = createStorage();

    await expect(
      getInitialMapLocation({
        geolocation: createGeolocation(gpsLocation),
        permissionClient,
        platformOS: 'ios',
        storage,
      }),
    ).resolves.toEqual({
      center: gpsLocation,
      permission: 'granted',
      showLocationBanner: false,
      source: 'gps',
      zoomLevel: USER_LOCATION_ZOOM,
    });

    expect(permissionClient.request).not.toHaveBeenCalled();
    expect(storage.setItem).toHaveBeenCalled();
  });

  it('requests permission and uses cached coordinates when permission is denied', async () => {
    const cachedLocation = {
      latitude: -33.9249,
      longitude: 18.4241,
    };
    const permissionClient = {
      check: jest.fn(async () => 'denied' as const),
      request: jest.fn(async () => 'blocked' as const),
    };

    await expect(
      getInitialMapLocation({
        geolocation: createGeolocation({
          latitude: 0,
          longitude: 0,
        }),
        permissionClient,
        platformOS: 'android',
        storage: createStorage(cachedLocation),
      }),
    ).resolves.toEqual({
      center: cachedLocation,
      permission: 'denied',
      showLocationBanner: true,
      source: 'cached',
      zoomLevel: USER_LOCATION_ZOOM,
    });
  });

  it('falls back to world view when location permission is unavailable', async () => {
    const permissionClient = {
      check: jest.fn(async () => 'unavailable' as const),
      request: jest.fn(),
    };

    await expect(
      getInitialMapLocation({
        geolocation: createGeolocation({
          latitude: 0,
          longitude: 0,
        }),
        permissionClient,
        platformOS: 'ios',
        storage: createStorage(),
      }),
    ).resolves.toEqual({
      center: DEFAULT_MAP_CENTER,
      permission: 'unavailable',
      showLocationBanner: true,
      source: 'fallback',
      zoomLevel: DEFAULT_WORLD_ZOOM,
    });

    expect(permissionClient.request).not.toHaveBeenCalled();
  });
});
