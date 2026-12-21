import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useApolloClient } from '@apollo/client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  SearchLocationsDocument,
  type SearchLocationsQuery,
} from '../graphql/generated/graphql';
import type { Coordinate } from '../location/mapLocation';
import { colors, type } from '../theme';

export type Place = SearchLocationsQuery['searchLocations'][number];

interface Props {
  userId: string;
  proximity: Coordinate | null;
  onSelect: (place: Place | null) => void;
}

type Response = { query: string; places: Place[]; message?: string };

function isPlace(value: Place | null): value is Place {
  return (
    !!value &&
    typeof value.id === 'string' &&
    typeof value.label === 'string' &&
    Number.isFinite(value.coordinate?.latitude) &&
    Number.isFinite(value.coordinate?.longitude)
  );
}

export function LocationSearch({ userId, proximity, onSelect }: Props) {
  const client = useApolloClient();
  const { height } = useWindowDimensions();
  const input = useRef<TextInput>(null);
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [recent, setRecent] = useState<Place[]>([]);
  const [response, setResponse] = useState<Response | null>(null);
  const [attempt, setAttempt] = useState(0);
  const historyKey = 'canopy:location-search:' + userId;
  const query = text.trim().replace(/\s+/g, ' ');
  const searching = focused && query.length >= 2;

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(historyKey)
      .then((raw) => {
        if (!active || !raw) return;
        const saved = JSON.parse(raw);
        if (Array.isArray(saved)) setRecent(saved.filter(isPlace).slice(0, 5));
      })
      .catch(() => {
        // Search still works if local storage is unavailable.
      });
    return () => {
      active = false;
    };
  }, [historyKey]);

  useEffect(() => {
    if (!searching) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const { data } = await client.query({
          query: SearchLocationsDocument,
          variables: {
            input: {
              query,
              // Native GPS objects also carry altitude, accuracy and other non-GraphQL fields.
              proximity: proximity && {
                latitude: proximity.latitude,
                longitude: proximity.longitude,
              },
              limit: 5,
            },
          },
        });
        if (active) setResponse({ query, places: data.searchLocations });
      } catch {
        if (active)
          setResponse({
            query,
            places: [],
            message: 'Search unavailable. Tap to retry.',
          });
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [attempt, client, query, proximity, searching]);

  function select(place: Place) {
    input.current?.blur();
    setFocused(false);
    setText(place.label);
    setResponse(null);
    onSelect(place);
    const next = [place, ...recent.filter((p) => p.id !== place.id)].slice(
      0,
      5
    );
    setRecent(next);
    void AsyncStorage.setItem(historyKey, JSON.stringify(next)).catch(() => {
      // Keep the in-memory history for this session.
    });
  }

  const results = response?.query === query ? response : null;
  const places = query ? (results?.places ?? []) : recent;
  const pending = searching && !results;
  return (
    <View style={styles.panel}>
      <View style={styles.row}>
        <View style={styles.lens}>
          <View style={styles.handle} />
        </View>
        <TextInput
          ref={input}
          accessibilityLabel="Search locations"
          placeholder="Search locations"
          placeholderTextColor={colors.muted}
          selectionColor={colors.green}
          value={text}
          onChangeText={(value) => {
            setText(value);
            if (value.trim().replace(/\s+/g, ' ') !== query) setResponse(null);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoCorrect={false}
          selectTextOnFocus
          returnKeyType="search"
          blurOnSubmit={false}
          onSubmitEditing={() => {
            if (searching && places.length) select(places[0]);
          }}
          style={styles.input}
        />
        {pending && <ActivityIndicator color={colors.green} />}
        {!!text && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear location search"
            style={styles.clear}
            onPress={() => {
              setText('');
              setResponse(null);
              onSelect(null);
              input.current?.focus();
            }}
          >
            <Text style={styles.cross}>{'\u00d7'}</Text>
          </Pressable>
        )}
      </View>
      {focused && (places.length > 0 || (searching && results)) && (
        <ScrollView
          style={[styles.dropdown, { maxHeight: Math.min(280, height * 0.35) }]}
          keyboardShouldPersistTaps="always"
        >
          {!query && <Text style={styles.caption}>Recent searches</Text>}
          {places.map((place) => (
            <Pressable
              key={place.id}
              accessibilityRole="button"
              onPress={() => select(place)}
              style={({ pressed }) => [
                styles.result,
                pressed && styles.pressed,
              ]}
            >
              <Text style={type.body} numberOfLines={2}>
                {place.label}
              </Text>
            </Pressable>
          ))}
          {!places.length &&
            (results?.message ? (
              <Pressable
                accessibilityRole="button"
                style={styles.result}
                onPress={() => {
                  setResponse(null);
                  setAttempt((n) => n + 1);
                }}
              >
                <Text style={type.body}>{results.message}</Text>
              </Pressable>
            ) : (
              <Text accessibilityLiveRegion="polite" style={styles.caption}>
                No places found
              </Text>
            ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    top: 12,
    left: 16,
    right: 16,
    zIndex: 5,
    backgroundColor: colors.white,
    borderRadius: 24,
    borderColor: colors.border,
    borderWidth: 1,
    elevation: 5,
    shadowColor: colors.ink,
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  lens: {
    width: 15,
    height: 15,
    borderRadius: 8,
    borderColor: colors.green,
    borderWidth: 1.5,
    marginLeft: 18,
    marginRight: 12,
  },
  handle: {
    width: 7,
    height: 1.5,
    backgroundColor: colors.green,
    position: 'absolute',
    right: -5,
    bottom: -2,
    transform: [{ rotate: '45deg' }],
  },
  input: { ...type.body, flex: 1, minHeight: 48, paddingVertical: 8 },
  clear: {
    width: 46,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cross: { ...type.label, fontSize: 26 },
  dropdown: {
    flexGrow: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    marginHorizontal: 12,
    marginBottom: 8,
  },
  result: {
    minHeight: 48,
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  pressed: { backgroundColor: colors.cream },
  caption: { ...type.body, fontSize: 14, color: colors.muted, padding: 10 },
});
