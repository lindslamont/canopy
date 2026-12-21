import AsyncStorage from '@react-native-async-storage/async-storage';
import Geolocation from '@react-native-community/geolocation';
import { Platform } from 'react-native';
import {
  check,
  PERMISSIONS,
  request,
  RESULTS,
  type Permission,
  type PermissionStatus,
} from 'react-native-permissions';

export interface Coordinate {
  latitude: number;
  longitude: number;
}

export type LocationPermissionState = 'granted' | 'denied' | 'unavailable';

export type InitialMapLocationSource = 'gps' | 'cached' | 'fallback';

export interface InitialMapLocation {
  center: Coordinate;
  permission: LocationPermissionState;
  showLocationBanner: boolean;
  source: InitialMapLocationSource;
  zoomLevel: number;
}

interface StoredLocation extends Coordinate {
  capturedAt: string;
}

interface PermissionClient {
  check(permission: Permission): Promise<PermissionStatus>;
  request(permission: Permission): Promise<PermissionStatus>;
}

interface GeolocationClient {
  getCurrentPosition(
    success: (position: { coords: Coordinate }) => void,
    error: (error: { message?: string }) => void,
    options: {
      enableHighAccuracy: boolean;
      maximumAge: number;
      timeout: number;
    },
  ): void;
}

interface StorageClient {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

interface InitialMapLocationDeps {
  geolocation?: GeolocationClient;
  permissionClient?: PermissionClient;
  platformOS?: typeof Platform.OS;
  storage?: StorageClient;
}

const LAST_LOCATION_KEY = '@geo-content-platform/last-user-location';

export const DEFAULT_MAP_CENTER: Coordinate = {
  latitude: 0,
  longitude: 0,
};

export const DEFAULT_WORLD_ZOOM = 1.5;
export const USER_LOCATION_ZOOM = 14;

const defaultPermissionClient: PermissionClient = {
  check,
  request,
};

const defaultGeolocationClient: GeolocationClient = Geolocation;

function getPlatformLocationPermission(
  platformOS: typeof Platform.OS,
): Permission | null {
  if (platformOS === 'android') {
    return PERMISSIONS.ANDROID.ACCESS_FINE_LOCATION;
  }

  if (platformOS === 'ios') {
    return PERMISSIONS.IOS.LOCATION_WHEN_IN_USE;
  }

  return null;
}

function isUsableLocationStatus(status: PermissionStatus) {
  return status === RESULTS.GRANTED || status === RESULTS.LIMITED;
}

export async function resolveLocationPermission({
  permissionClient = defaultPermissionClient,
  platformOS = Platform.OS,
}: Pick<InitialMapLocationDeps, 'permissionClient' | 'platformOS'> = {}): Promise<LocationPermissionState> {
  const locationPermission = getPlatformLocationPermission(platformOS);

  if (!locationPermission) {
    return 'unavailable';
  }

  const currentStatus = await permissionClient.check(locationPermission);

  if (isUsableLocationStatus(currentStatus)) {
    return 'granted';
  }

  if (currentStatus === RESULTS.UNAVAILABLE) {
    return 'unavailable';
  }

  const requestedStatus = await permissionClient.request(locationPermission);

  if (isUsableLocationStatus(requestedStatus)) {
    return 'granted';
  }

  return requestedStatus === RESULTS.UNAVAILABLE ? 'unavailable' : 'denied';
}

export async function getCachedUserLocation(
  storage: StorageClient = AsyncStorage,
): Promise<Coordinate | null> {
  const rawLocation = await storage.getItem(LAST_LOCATION_KEY);

  if (!rawLocation) {
    return null;
  }

  try {
    const parsedLocation = JSON.parse(rawLocation) as StoredLocation;

    if (
      Number.isFinite(parsedLocation.latitude) &&
      Number.isFinite(parsedLocation.longitude)
    ) {
      return {
        latitude: parsedLocation.latitude,
        longitude: parsedLocation.longitude,
      };
    }
  } catch {
    return null;
  }

  return null;
}

async function cacheUserLocation(
  coordinate: Coordinate,
  storage: StorageClient,
): Promise<void> {
  await storage.setItem(
    LAST_LOCATION_KEY,
    JSON.stringify({
      ...coordinate,
      capturedAt: new Date().toISOString(),
    } satisfies StoredLocation),
  );
}

async function getCurrentGpsLocation(
  geolocation: GeolocationClient,
): Promise<Coordinate> {
  return new Promise((resolve, reject) => {
    geolocation.getCurrentPosition(
      (position) => resolve(position.coords),
      reject,
      {
        enableHighAccuracy: true,
        maximumAge: 30000,
        timeout: 10000,
      },
    );
  });
}

function fallbackLocation(
  permission: LocationPermissionState,
  cachedLocation: Coordinate | null,
): InitialMapLocation {
  if (cachedLocation) {
    return {
      center: cachedLocation,
      permission,
      showLocationBanner: permission !== 'granted',
      source: 'cached',
      zoomLevel: USER_LOCATION_ZOOM,
    };
  }

  return {
    center: DEFAULT_MAP_CENTER,
    permission,
    showLocationBanner: true,
    source: 'fallback',
    zoomLevel: DEFAULT_WORLD_ZOOM,
  };
}

export async function getInitialMapLocation({
  geolocation = defaultGeolocationClient,
  permissionClient = defaultPermissionClient,
  platformOS = Platform.OS,
  storage = AsyncStorage,
}: InitialMapLocationDeps = {}): Promise<InitialMapLocation> {
  const cachedLocation = await getCachedUserLocation(storage);
  const permission = await resolveLocationPermission({
    permissionClient,
    platformOS,
  });

  if (permission !== 'granted') {
    return fallbackLocation(permission, cachedLocation);
  }

  try {
    const currentLocation = await getCurrentGpsLocation(geolocation);
    await cacheUserLocation(currentLocation, storage);

    return {
      center: currentLocation,
      permission,
      showLocationBanner: false,
      source: 'gps',
      zoomLevel: USER_LOCATION_ZOOM,
    };
  } catch {
    return fallbackLocation(permission, cachedLocation);
  }
}
