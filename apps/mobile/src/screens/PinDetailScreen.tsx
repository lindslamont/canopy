import React from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useQuery } from '@apollo/client';
import type { StackScreenProps } from '@react-navigation/stack';
import { PinDetailDocument } from '../graphql/generated/graphql';
import type { MapStackParamList } from '../navigation/types';
import { colors, type } from '../theme';
import { PinMedia } from './PinMedia';
import { Creator } from './ProfileScreen';

function linkedText(value: string | null) {
  if (!value?.includes('](https://')) return value;
  return value.split(/(\[[^\]\n]+\]\(https:\/\/[^)\s]+\))/g).map((part, i) => {
    const link = /^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/.exec(part);
    if (!link) return part;
    return (
      <Text
        key={i}
        accessibilityRole="link"
        style={styles.source}
        onPress={() =>
          Linking.openURL(link[2]).catch(() =>
            Alert.alert('Unable to open link', link[2])
          )
        }
      >
        {link[1]}
      </Text>
    );
  });
}

export function PinDetailScreen({
  route,
  navigation,
}: StackScreenProps<MapStackParamList, 'PinDetail'>) {
  const { data, loading, error, refetch } = useQuery(PinDetailDocument, {
    variables: { id: route.params.pinId },
    fetchPolicy: 'no-cache',
    notifyOnNetworkStatusChange: true,
  });
  const pin = data?.pin;
  const retry = () => {
    void refetch().catch(() => undefined);
  };
  if (loading)
    return (
      <ActivityIndicator
        accessibilityLabel="Loading pin"
        color={colors.green}
        style={styles.center}
      />
    );
  if (error || !pin)
    return (
      <View style={styles.center}>
        <Text style={type.body}>
          {error
            ? error.networkError
              ? 'Could not connect to Canopy. Check your connection and try again.'
              : 'Could not load this pin.'
            : 'This pin is no longer available.'}
        </Text>
        <Pressable accessibilityRole="button" onPress={retry}>
          <Text style={styles.link}>Try again</Text>
        </Pressable>
      </View>
    );

  const items = [...pin.contents].sort((a, b) => a.sortOrder - b.sortOrder);
  const date = new Date(pin.createdAt).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.meta}>
        <View style={[styles.dot, { backgroundColor: pin.category.color }]} />
        <Text style={styles.category}>{pin.category.name}</Text>
        <Text style={styles.date}>{date}</Text>
      </View>
      {!!pin.title && (
        <Text accessibilityRole="header" style={type.title}>
          {pin.title}
        </Text>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'View profile of ' + pin.creator.username}
        onPress={() =>
          navigation.navigate('CreatorProfile', {
            userId: pin.creator.id,
            creator: pin.creator,
          })
        }
      >
        <Creator creator={pin.creator} compact />
      </Pressable>
      {items.map((item) => (
        <View key={item.id} style={styles.item}>
          {item.kind === 'TEXT' ? (
            <Text selectable style={styles.text}>
              {linkedText(item.text)}
            </Text>
          ) : (
            <PinMedia item={item} retry={retry} />
          )}
          {!!item.caption && (
            <Text style={styles.caption}>{linkedText(item.caption)}</Text>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  source: { color: colors.green, textDecorationLine: 'underline' },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  page: { padding: 22, gap: 18 },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  category: { ...type.body, fontWeight: '500' },
  date: { color: colors.muted, marginLeft: 'auto' },
  link: { ...type.label, padding: 14 },
  item: { padding: 18, borderRadius: 18, backgroundColor: colors.white },
  text: { ...type.body, fontSize: 18, lineHeight: 28 },
  caption: { ...type.body, marginTop: 10, color: colors.muted },
});
