import { colors } from '../theme';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import {
  CircleLayer,
  MarkerView,
  ShapeSource,
} from '@maplibre/maplibre-react-native';
import { useApolloClient } from '@apollo/client';
import {
  MapPinsDocument,
  type MapPinsQuery,
  type PinsInBoundsInput,
} from '../graphql/generated/graphql';
import type { Coordinate } from '../location/mapLocation';

type Markers = Pick<MapPinsQuery['pinsInBounds'], 'pins' | 'clusters'>;

export function MapMarkers({
  input,
  onCluster,
}: {
  input: PinsInBoundsInput;
  onCluster: (center: Coordinate, zoom: number) => void;
}) {
  const client = useApolloClient();
  const [markers, setMarkers] = useState<Markers>({ pins: [], clusters: [] });

  useEffect(() => {
    let active = true;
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
  }, [client, input]);

  return (
    <>
      <ShapeSource
        id="map-pins"
        shape={{
          type: 'FeatureCollection',
          features: markers.pins.map(({ id, coordinate, category }) => ({
            type: 'Feature' as const,
            id,
            geometry: {
              type: 'Point' as const,
              coordinates: [coordinate.longitude, coordinate.latitude],
            },
            properties: { color: category.color },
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
      {markers.clusters.map(({ id, coordinate, count }) => (
        <MarkerView
          key={id}
          coordinate={[coordinate.longitude, coordinate.latitude]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Zoom in on ${count} pins`}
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
