import { colors, type } from '../theme';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Camera,
  CircleLayer,
  ShapeSource,
  MapView,
  UserLocation,
  type CameraRef,
  type MapViewRef,
  type RegionPayload,
} from '@maplibre/maplibre-react-native';
import { useAuth } from '../auth/AuthContext';
import { LocationSearch, type Place } from './LocationSearch';
import { MapMarkers } from './MapMarkers';
import { mapViewport } from './mapViewport';
import {
  DEFAULT_MAP_CENTER,
  DEFAULT_WORLD_ZOOM,
  getCachedUserLocation,
  getInitialMapLocation,
  USER_LOCATION_ZOOM,
  type Coordinate,
} from '../location/mapLocation';

export function MapScreen() {
  const { bootstrap } = useAuth();
  const userId = bootstrap?.me?.id;
  const [proximity, setProximity] = useState<Coordinate | null>(null);
  const [highlight, setHighlight] = useState<Place | null>(null);
  const cameraRevision = useRef(0);
  const mapRef = useRef<MapViewRef>(null);
  const [viewport, setViewport] =
    useState<ReturnType<typeof mapViewport>>(null);
  const cameraRef = useRef<CameraRef>(null);
  const [center, setCenter] = useState<Coordinate>(DEFAULT_MAP_CENTER);
  const [zoomLevel, setZoomLevel] = useState(DEFAULT_WORLD_ZOOM);
  const [isLocating, setIsLocating] = useState(true);
  const [showLocationBanner, setShowLocationBanner] = useState(false);
  const [canShowUserLocation, setCanShowUserLocation] = useState(false);

  const moveCamera = useCallback((coordinate: Coordinate, zoom: number) => {
    cameraRef.current?.setCamera({
      animationDuration: 600,
      animationMode: 'easeTo',
      centerCoordinate: [coordinate.longitude, coordinate.latitude],
      zoomLevel: zoom,
    });
  }, []);

  const applyLocation = useCallback(
    (coordinate: Coordinate, zoom: number) => {
      setCenter(coordinate);
      setZoomLevel(zoom);
      moveCamera(coordinate, zoom);
    },
    [moveCamera]
  );

  useEffect(() => {
    if (!highlight) return;
    const timer = setTimeout(() => setHighlight(null), 4500);
    return () => clearTimeout(timer);
  }, [highlight]);

  function selectPlace(place: Place | null) {
    setHighlight(place);
    if (!place) return;
    // A pending GPS lookup must not move the camera away from a chosen result.
    cameraRevision.current++;
    const b = place.bounds;
    if (b && b.east > b.west && b.north > b.south) {
      cameraRef.current?.fitBounds(
        [b.east, b.north],
        [b.west, b.south],
        [88, 40, 56, 40],
        700
      );
    } else {
      moveCamera(place.coordinate, USER_LOCATION_ZOOM);
    }
  }

  const loadUserLocation = useCallback(async () => {
    const revision = ++cameraRevision.current;
    setHighlight(null);
    setIsLocating(true);

    const initialLocation = await getInitialMapLocation();

    if (revision === cameraRevision.current) {
      applyLocation(initialLocation.center, initialLocation.zoomLevel);
    }
    setProximity(
      initialLocation.source === 'gps' ? initialLocation.center : null
    );
    setCanShowUserLocation(initialLocation.permission === 'granted');
    setShowLocationBanner(initialLocation.showLocationBanner);
    setIsLocating(false);
  }, [applyLocation]);

  useEffect(() => {
    let isMounted = true;

    async function loadCachedLocation() {
      const cachedLocation = await getCachedUserLocation();

      if (cachedLocation && isMounted && cameraRevision.current === revision) {
        setCenter(cachedLocation);
        setZoomLevel(USER_LOCATION_ZOOM);
      }
    }

    loadUserLocation();
    const revision = cameraRevision.current;
    loadCachedLocation();

    return () => {
      isMounted = false;
    };
  }, [loadUserLocation]);

  const updateViewport = useCallback(
    (bounds: RegionPayload['visibleBounds'], zoom: number) => {
      const next = mapViewport(bounds, zoom);
      if (!next) return;
      setZoomLevel(zoom);
      setViewport((previous) =>
        JSON.stringify(previous) === JSON.stringify(next) ? previous : next
      );
    },
    []
  );

  const loadViewport = useCallback(async () => {
    const map = mapRef.current;
    if (!map) return;
    const [bounds, zoom] = await Promise.all([
      map.getVisibleBounds(),
      map.getZoom(),
    ]);
    if (mapRef.current === map) updateViewport(bounds, zoom);
  }, [updateViewport]);

  const adjustZoom = useCallback(
    (delta: number) => {
      const nextZoomLevel = Math.max(1, Math.min(20, zoomLevel + delta));

      setZoomLevel(nextZoomLevel);
      cameraRef.current?.zoomTo(nextZoomLevel, 250);
    },
    [zoomLevel]
  );

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        onPress={() => Keyboard.dismiss()}
        onDidFinishLoadingMap={loadViewport}
        regionDidChangeDebounceTime={250}
        onRegionDidChange={({ properties }) =>
          updateViewport(properties.visibleBounds, properties.zoomLevel)
        }
        attributionEnabled
        compassEnabled
        logoEnabled={false}
        mapStyle={openStreetMapStyle}
        style={styles.map}
        testID="map-view"
      >
        <Camera
          ref={cameraRef}
          defaultSettings={{
            centerCoordinate: [center.longitude, center.latitude],
            zoomLevel,
          }}
        />
        <UserLocation visible={canShowUserLocation} />
        {viewport && <MapMarkers input={viewport} onCluster={moveCamera} />}
        {highlight && (
          <ShapeSource
            id="search-location"
            shape={{
              type: 'Feature',
              properties: {},
              geometry: {
                type: 'Point',
                coordinates: [
                  highlight.coordinate.longitude,
                  highlight.coordinate.latitude,
                ],
              },
            }}
          >
            <CircleLayer
              id="search-halo"
              style={{
                circleRadius: 20,
                circleColor: colors.green,
                circleOpacity: 0.2,
                circleStrokeColor: colors.green,
                circleStrokeWidth: 2,
              }}
            />
            <CircleLayer
              id="search-center"
              style={{
                circleRadius: 6,
                circleColor: colors.green,
                circleStrokeColor: colors.white,
                circleStrokeWidth: 2,
              }}
            />
          </ShapeSource>
        )}
      </MapView>
      {userId && (
        <LocationSearch
          key={userId}
          userId={userId}
          proximity={proximity}
          onSelect={selectPlace}
        />
      )}

      {showLocationBanner ? (
        <SafeAreaView style={styles.bannerContainer}>
          <View style={styles.banner}>
            <Text style={styles.bannerText}>
              Enable location to center the map near you.
            </Text>
          </View>
        </SafeAreaView>
      ) : null}

      <SafeAreaView pointerEvents="box-none" style={styles.controlsContainer}>
        <View style={styles.controls}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zoom in"
            onPress={() => adjustZoom(1)}
            style={styles.controlButton}
          >
            <Text style={styles.controlButtonText}>+</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zoom out"
            onPress={() => adjustZoom(-1)}
            style={styles.controlButton}
          >
            <Text style={styles.controlButtonText}>−</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Re-center on my location"
            onPress={loadUserLocation}
            style={styles.controlButton}
          >
            {isLocating ? (
              <ActivityIndicator color={colors.green} size="small" />
            ) : (
              <Text style={styles.locationButtonText}>◎</Text>
            )}
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

const openStreetMapStyle = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: 'OpenStreetMap contributors',
    },
  },
  layers: [
    {
      id: 'osm',
      type: 'raster',
      source: 'osm',
    },
  ],
};

const styles = StyleSheet.create({
  banner: {
    alignSelf: 'center',
    backgroundColor: colors.white,
    borderRadius: 24,
    borderColor: colors.border,
    borderWidth: 1,
    elevation: 2,
    maxWidth: 360,
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: colors.ink,
    shadowOffset: {
      height: 2,
      width: 0,
    },
    shadowOpacity: 0.16,
    shadowRadius: 8,
  },
  bannerContainer: {
    left: 0,
    paddingHorizontal: 16,
    position: 'absolute',
    right: 0,
    top: 76,
  },
  bannerText: {
    ...type.body,
    fontSize: 14,
    lineHeight: 18,
    textAlign: 'center',
  },
  container: {
    backgroundColor: colors.cream,
    flex: 1,
  },
  controlButton: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 24,
    borderColor: colors.border,
    borderWidth: 1,
    elevation: 2,
    height: 48,
    justifyContent: 'center',
    shadowColor: colors.ink,
    shadowOffset: {
      height: 2,
      width: 0,
    },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    width: 48,
  },
  controlButtonText: { ...type.label, fontSize: 26, lineHeight: 30 },
  controls: {
    gap: 10,
  },
  controlsContainer: {
    bottom: 24,
    position: 'absolute',
    right: 16,
  },
  locationButtonText: { ...type.label, fontSize: 24 },
  map: {
    flex: 1,
  },
});
