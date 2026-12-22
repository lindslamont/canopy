import React from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, type } from '../theme';
import type { MapStackParamList } from '../navigation/types';
import { ScreenShell } from './ScreenShell';

type CreatorParams = MapStackParamList['CreatorProfile'];

export function Creator({
  creator,
  compact,
}: {
  creator: CreatorParams['creator'];
  compact?: boolean;
}) {
  return (
    <View style={styles.row}>
      {creator.avatarUrl ? (
        <Image style={styles.avatar} source={{ uri: creator.avatarUrl }} />
      ) : (
        <View style={styles.avatar}>
          <Text style={type.label}>{creator.username[0]?.toUpperCase()}</Text>
        </View>
      )}
      <View style={styles.details}>
        {!!creator.displayName && (
          <Text style={type.label}>{creator.displayName}</Text>
        )}
        <Text style={styles.username}>@{creator.username}</Text>
        {!!creator.bio && (
          <Text numberOfLines={compact ? 2 : undefined} style={type.body}>
            {creator.bio}
          </Text>
        )}
      </View>
      {compact && <Text style={type.label}>{'\u203a'}</Text>}
    </View>
  );
}

export function ProfileScreen({
  route,
}: {
  route: { params?: CreatorParams | { userId?: string } };
}) {
  const params = route.params;
  if (params && 'creator' in params) {
    return (
      <ScrollView contentContainerStyle={styles.page}>
        <Creator creator={params.creator} />
        <Text style={type.body}>
          Member since {new Date(params.creator.createdAt).toLocaleDateString()}
        </Text>
      </ScrollView>
    );
  }
  return (
    <ScreenShell
      title="Profile"
      subtitle="Profile metadata and a user pin grid will render here."
    />
  );
}

const styles = StyleSheet.create({
  page: { padding: 24, gap: 24 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  details: { flex: 1, gap: 4 },
  username: { color: colors.muted, fontSize: 15 },
});
