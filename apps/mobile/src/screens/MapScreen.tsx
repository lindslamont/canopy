import { PinPicker, type MapPins } from './PinPicker';
import { botanicalMapStyle } from './botanicalMapStyle';
import { TextPinComposer } from './TextPinComposer';
import type { CreatePinMutation } from '../graphql/generated/graphql';
import type { StackNavigationProp } from '@react-navigation/stack';
import type { MapStackParamList } from '../navigation/types';
import { colors, type } from '../theme';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
import { noFilters, PinFilterButton } from './PinFilterButton';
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

export function MapScreen({
  navigation,
  route,
}: {
  navigation: Pick<StackNavigationProp<MapStackParamList, 'Map'>, 'navigate'>;
  route?: { params?: MapStackParamList['Map'] };
}) {
  const { bootstrap } = useAuth();
  const author = route?.params?.author;
  const userId = bootstrap?.me?.id;
  const [proximity, setProximity] = useState<Coordinate | null>(null);
  const [highlight, setHighlight] = useState<Place | null>(null);
  const cameraRevision = useRef(0);
  const mapRef = useRef<MapViewRef>(null);
  const [viewport, setViewport] =
    useState<ReturnType<typeof mapViewport>>(null);
  const [filters, setFilters] = useState(noFilters);
  const [choices, setChoices] = useState<MapPins>([]);
  const [placing, setPlacing] = useState(false);
  const [draft, setDraft] = useState<Coordinate | null>(null);
  const [savingColor, setSavingColor] = useState<string | null>(null);
  const [saved, setSaved] = useState<CreatePinMutation['createPin'] | null>(
    null
  );
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 3000);
    return () => clearTimeout(timer);
  }, [notice]);
  const mapInput = useMemo(() => {
    if (!viewport || !userId) return null;
    return {
      ...viewport,
      categoryIds: filters.categoryIds.length ? filters.categoryIds : null,
      contentKinds: filters.contentKinds.length ? filters.contentKinds : null,
      creatorId: filters.mine ? userId : (filters.author?.id ?? null),
      publicCreatorOnly: !!filters.author,
    };
  }, [viewport, filters, userId]);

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

  useEffect(() => {
    if (!author) return;
    setFilters({ ...noFilters, author });
    setChoices([]);
    setHighlight(null);
    if (author.center) {
      cameraRevision.current++;
      applyLocation(author.center, USER_LOCATION_ZOOM);
    }
  }, [applyLocation, author]);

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
        onPress={({ geometry }) => {
          Keyboard.dismiss();
          if (!placing || geometry.type !== 'Point') return;
          const [longitude, latitude] = geometry.coordinates;
          setDraft({ latitude, longitude });
          setPlacing(false);
        }}
        onDidFinishLoadingMap={loadViewport}
        regionDidChangeDebounceTime={250}
        onRegionDidChange={({ properties }) =>
          updateViewport(properties.visibleBounds, properties.zoomLevel)
        }
        attributionEnabled
        compassEnabled
        logoEnabled={false}
        mapStyle={botanicalMapStyle}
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
        {mapInput && (
          <MapMarkers
            key={mapInput.creatorId ?? 'all'}
            input={mapInput}
            saved={saved}
            placing={placing}
            onGroup={setChoices}
            onCluster={moveCamera}
            onPin={(pinId) => navigation.navigate('PinDetail', { pinId })}
          />
        )}
        {draft && (
          <ShapeSource
            id="draft-pin"
            shape={{
              type: 'Feature',
              properties: {},
              geometry: {
                type: 'Point',
                coordinates: [draft.longitude, draft.latitude],
              },
            }}
          >
            <CircleLayer
              id="draft-dot"
              style={{
                circleRadius: 11,
                circleColor: savingColor || colors.green,
                circleStrokeWidth: 3,
                circleStrokeColor: colors.white,
              }}
            />
          </ShapeSource>
        )}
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
      {!!choices.length && (
        <PinPicker
          pins={choices}
          onClose={() => setChoices([])}
          onPin={(pinId) => navigation.navigate('PinDetail', { pinId })}
        />
      )}
      {!placing && userId && (
        <LocationSearch
          key={userId}
          userId={userId}
          proximity={proximity}
          onSelect={selectPlace}
        />
      )}

      {!placing && bootstrap?.me && (
        <PinFilterButton
          categories={bootstrap.categories}
          filters={filters}
          onApply={setFilters}
        />
      )}

      {!placing && filters.author && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={'Clear filter for @' + filters.author.username}
          style={styles.authorBadge}
          onPress={() =>
            setFilters((current) => ({ ...current, author: undefined }))
          }
        >
          <Text numberOfLines={1} style={styles.authorLabel}>
            Pins by @{filters.author.username}
          </Text>
          <Text style={type.label}>{'\u00d7'}</Text>
        </Pressable>
      )}

      {userId && !placing && !draft && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add pin"
          style={styles.add}
          onPress={() => {
            Keyboard.dismiss();
            setHighlight(null);
            setNotice('');
            setPlacing(true);
          }}
        >
          <Text style={styles.plus}>+</Text>
        </Pressable>
      )}
      {placing && (
        <View style={styles.prompt}>
          <Text style={type.body}>Tap the map to place your pin</Text>
          <Pressable
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => setPlacing(false)}
          >
            <Text style={type.body}>Cancel</Text>
          </Pressable>
        </View>
      )}
      {draft && bootstrap && (
        <TextPinComposer
          coordinate={draft}
          categories={bootstrap.categories}
          saving={!!savingColor}
          onCancel={() => setDraft(null)}
          onSaving={setSavingColor}
          onSaved={(pin) => {
            setSavingColor(null);
            setDraft(null);
            setSaved(pin);
            const hidden =
              !!filters.author ||
              (filters.categoryIds.length &&
                !filters.categoryIds.includes(pin.category.id)) ||
              (filters.contentKinds.length &&
                !filters.contentKinds.includes(pin.contents[0].kind));
            setNotice(
              hidden ? 'Pin saved. Your filters hide it.' : 'Pin saved'
            );
          }}
        />
      )}
      {(notice || savingColor) && (
        <View pointerEvents="none" style={styles.prompt}>
          {savingColor && <ActivityIndicator color={colors.green} />}
          <Text accessibilityLiveRegion="polite" style={type.body}>
            {savingColor ? 'Saving pin...' : notice}
          </Text>
        </View>
      )}

      {!placing && !filters.author && showLocationBanner ? (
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

const styles = StyleSheet.create({
  authorBadge: {
    position: 'absolute',
    top: 73,
    left: 16,
    right: 76,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    elevation: 3,
  },
  authorLabel: { ...type.body, flexShrink: 1 },
  add: {
    position: 'absolute',
    left: 20,
    bottom: 24,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  plus: { ...type.title, fontSize: 36, color: colors.white, lineHeight: 42 },
  prompt: {
    position: 'absolute',
    top: 14,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    backgroundColor: colors.white,
    padding: 14,
    borderRadius: 24,
    elevation: 5,
  },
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
