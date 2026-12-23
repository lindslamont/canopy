import { colors } from '../theme';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text } from 'react-native';
import {
  CircleLayer,
  MarkerView,
  ShapeSource,
} from '@maplibre/maplibre-react-native';
import { useIsFocused } from '@react-navigation/native';
import { useApolloClient } from '@apollo/client';
import {
  MapPinsDocument,
  type MapPinsQuery,
  type CreatePinMutation,
  type PinsInBoundsInput,
} from '../graphql/generated/graphql';
import type { Coordinate } from '../location/mapLocation';

type Markers = Pick<MapPinsQuery['pinsInBounds'], 'pins' | 'clusters'>;

export function MapMarkers({
  input,
  saved,
  placing,
  onPin,
  onGroup,
  onCluster,
}: {
  input: PinsInBoundsInput;
  saved: CreatePinMutation['createPin'] | null;
  placing: boolean;
  onGroup: (pins: Markers['pins']) => void;
  onPin: (id: string) => void;
  onCluster: (center: Coordinate, zoom: number) => void;
}) {
  const client = useApolloClient();
  const focused = useIsFocused();
  const displayedSave = useRef<string | null>(null);
  const [markers, setMarkers] = useState<Markers>({ pins: [], clusters: [] });

  useEffect(() => {
    if (!focused) return;
    let active = true;
    if (
      saved &&
      saved.id !== displayedSave.current &&
      (!input.creatorId || input.creatorId === saved.creator?.id) &&
      (!input.publicCreatorOnly || saved.visibility === 'PUBLIC') &&
      (!input.categoryIds?.length ||
        input.categoryIds.includes(saved.category.id)) &&
      (!input.contentKinds?.length ||
        input.contentKinds.includes(saved.contents[0].kind))
    ) {
      displayedSave.current = saved.id;
      setMarkers((previous) =>
        previous.pins.some((pin) => pin.id === saved.id)
          ? previous
          : {
              ...previous,
              pins: [
                ...previous.pins,
                {
                  id: saved.id,
                  title: saved.title,
                  coordinate: saved.coordinate,
                  category: saved.category,
                  creator: saved.creator,
                  createdAt: saved.createdAt,
                  primaryContentKind: saved.contents[0].kind,
                  thumbnailUrl: saved.contents[0].media?.thumbnailUrl ?? null,
                },
              ],
            }
      );
    }
    async function load() {
      const pins = new Map<string, Markers['pins'][number]>();
      const clusters = new Map<string, Markers['clusters'][number]>();
      let after: string | null = null;
      while (active) {
        const result = await client.query<MapPinsQuery>({
          query: MapPinsDocument,
          variables: { input: { ...input, after } },
          fetchPolicy: 'network-only',
        });
        if (!active) return;
        const page: MapPinsQuery['pinsInBounds'] = result.data.pinsInBounds;
        page.pins.forEach((pin) => pins.set(pin.id, pin));
        page.clusters.forEach((cluster) => clusters.set(cluster.id, cluster));
        setMarkers({
          pins: [...pins.values()],
          clusters: [...clusters.values()],
        });
        if (
          !page.pageInfo.hasNextPage ||
          !page.pageInfo.endCursor ||
          page.pageInfo.endCursor === after
        )
          break;
        after = page.pageInfo.endCursor;
      }
    }
    load().catch(() => {
      if (active) setMarkers({ pins: [], clusters: [] });
    });
    return () => {
      active = false;
    };
  }, [client, focused, input, saved]);

  // Zoom cannot separate stories that share an exact coordinate.
  const groups = useMemo(() => {
    const byPoint = new Map<string, Markers['pins']>();
    for (const pin of markers.pins) {
      const key = pin.coordinate.longitude + ',' + pin.coordinate.latitude;
      const existing = byPoint.get(key);
      if (existing) existing.push(pin);
      else byPoint.set(key, [pin]);
    }
    return [...byPoint.values()];
  }, [markers.pins]);
  return (
    <>
      <ShapeSource
        id="map-pins"
        hitbox={{ width: 44, height: 44 }}
        onPress={
          placing
            ? undefined
            : ({ features }) => {
                const id = features[0]?.properties?.pinId;
                if (typeof id === 'string') onPin(id);
              }
        }
        shape={{
          type: 'FeatureCollection',
          features: groups
            .filter((group) => group.length === 1)
            .map(([{ id, coordinate, category }]) => ({
              type: 'Feature' as const,
              id,
              geometry: {
                type: 'Point' as const,
                coordinates: [coordinate.longitude, coordinate.latitude],
              },
              properties: { pinId: id, color: category.color },
            })),
        }}
      >
        <CircleLayer
          id="pin-markers"
          style={{
            circleRadius: 8,
            circleColor: ['get', 'color'],
            circleStrokeColor: colors.white,
            circleStrokeWidth: 2,
          }}
        />
      </ShapeSource>
      {groups
        .filter((group) => group.length === 1 && group[0].thumbnailUrl)
        .map(([pin]) => (
          <MarkerView
            key={'preview-' + pin.id}
            style={styles.preview}
            coordinate={[pin.coordinate.longitude, pin.coordinate.latitude]}
          >
            <Pressable
              accessibilityRole="button"
              style={styles.preview}
              accessibilityLabel={pin.title || 'Image pin'}
              disabled={placing}
              onPress={() => onPin(pin.id)}
            >
              <Image
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 21,
                  borderWidth: 3,
                  borderColor: pin.category.color,
                  backgroundColor: colors.white,
                }}
                source={{ uri: pin.thumbnailUrl }}
              />
            </Pressable>
          </MarkerView>
        ))}
      {groups
        .filter((group) => group.length > 1)
        .map((group) => {
          const { coordinate, id } = group[0];
          return (
            <MarkerView
              key={'group-' + id}
              coordinate={[coordinate.longitude, coordinate.latitude]}
            >
              <Pressable
                disabled={placing}
                style={styles.cluster}
                accessibilityRole="button"
                accessibilityLabel={
                  'View ' + group.length + ' pins at this spot'
                }
                onPress={() => onGroup(group)}
              >
                <Text style={styles.count}>{group.length}</Text>
              </Pressable>
            </MarkerView>
          );
        })}
      {markers.clusters.map(({ id, coordinate, count }) => (
        <MarkerView
          key={id}
          coordinate={[coordinate.longitude, coordinate.latitude]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Zoom in on ${count} pins`}
            disabled={placing}
            onPress={() => onCluster(coordinate, input.zoom + 2)}
            style={styles.cluster}
          >
            <Text style={styles.count}>{count}</Text>
          </Pressable>
        </MarkerView>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  preview: { width: 42, height: 42 },
  cluster: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 44,
    height: 44,
    borderRadius: 22,
    borderColor: colors.white,
    borderWidth: 2,
    backgroundColor: colors.green,
  },
  count: { color: colors.white, fontWeight: '400', fontSize: 16 },
});
