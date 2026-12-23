import React, { useRef, useState } from 'react';
import { useQuery } from '@apollo/client';
import { useIsFocused } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { StackScreenProps } from '@react-navigation/stack';
import { useAuth } from '../auth/AuthContext';
import {
  ViewerProfileDocument,
  ProfilePinsDocument,
} from '../graphql/generated/graphql';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors, type } from '../theme';
import type {
  CreatorFilter,
  MainTabParamList,
  MapStackParamList,
  ProfileStackParamList,
} from '../navigation/types';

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
        <Image
          style={[styles.avatar, !compact && styles.profileAvatar]}
          source={{ uri: creator.avatarUrl }}
        />
      ) : (
        <View style={[styles.avatar, !compact && styles.profileAvatar]}>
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
  navigation,
}: StackScreenProps<ProfileStackParamList, 'Profile'>) {
  return (
    <ProfilePage
      onPin={(pinId) =>
        navigation
          .getParent<BottomTabNavigationProp<MainTabParamList>>()
          ?.navigate('MapTab', {
            screen: 'PinDetail',
            params: { pinId },
            initial: false,
          })
      }
      onEdit={() => navigation.navigate('EditProfile')}
    />
  );
}

export function CreatorProfileScreen({
  navigation,
  route,
}: StackScreenProps<MapStackParamList, 'CreatorProfile'>) {
  return (
    <ProfilePage
      key={route.params.userId}
      initial={route.params.creator}
      onPin={(pinId) => navigation.push('PinDetail', { pinId })}
      onEdit={() =>
        navigation
          .getParent<BottomTabNavigationProp<MainTabParamList>>()
          ?.navigate('ProfileTab', { screen: 'EditProfile', initial: false })
      }
      onMap={(author) => navigation.navigate('Map', { author })}
    />
  );
}

interface ProfileProps {
  initial?: CreatorParams['creator'];
  onPin: (id: string) => void;
  onEdit: () => void;
  onMap?: (author: CreatorFilter) => void;
}

function ProfilePage({ initial, onPin, onEdit, onMap }: ProfileProps) {
  const { bootstrap } = useAuth();
  const viewer = bootstrap?.me;
  const id = initial?.id ?? viewer?.id ?? '';
  const own = id === viewer?.id;
  const focused = useIsFocused();
  const profile = useQuery(ViewerProfileDocument, {
    variables: { id, other: !own },
    skip: !id || !focused,
    fetchPolicy: 'network-only',
  });
  const pins = useQuery(ProfilePinsDocument, {
    variables: { id, input: { limit: 20 } },
    skip: !id || !focused,
    fetchPolicy: 'network-only',
    notifyOnNetworkStatusChange: true,
  });
  const fallback = own ? viewer : initial;
  const person = profile.data
    ? own
      ? profile.data.me
      : profile.data.userProfile
    : fallback;
  const connection = pins.data?.profilePins;
  const [pageError, setPageError] = useState(false);
  const paging = useRef(false);

  async function loadMore() {
    const after = connection?.pageInfo.endCursor;
    if (
      !connection?.pageInfo.hasNextPage ||
      !after ||
      paging.current ||
      pins.loading
    )
      return;
    setPageError(false);
    paging.current = true;
    try {
      await pins.fetchMore({
        variables: { id, input: { limit: 20, after } },
        updateQuery: (previous, { fetchMoreResult }) => {
          const existing = new Set(
            previous.profilePins.edges.map((edge) => edge.node.id)
          );
          return {
            profilePins: {
              ...fetchMoreResult.profilePins,
              edges: [
                ...previous.profilePins.edges,
                ...fetchMoreResult.profilePins.edges.filter(
                  (edge) => !existing.has(edge.node.id)
                ),
              ],
            },
          };
        },
      });
    } catch {
      setPageError(true);
    } finally {
      paging.current = false;
    }
  }

  if (!person)
    return (
      <View style={styles.message}>
        {profile.loading ? (
          <ActivityIndicator
            color={colors.green}
            accessibilityLabel="Loading profile"
          />
        ) : (
          <Text style={type.body}>
            {profile.error
              ? 'Could not load this profile.'
              : 'This profile is unavailable.'}
          </Text>
        )}
        {profile.error && (
          <Button
            label="Try again"
            onPress={() => void profile.refetch().catch(() => undefined)}
          />
        )}
      </View>
    );

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.page}
      data={connection?.edges ?? []}
      keyExtractor={({ node }) => node.id}
      numColumns={2}
      columnWrapperStyle={styles.columns}
      ListHeaderComponent={
        <View style={styles.header}>
          <Creator creator={person} />
          <Text style={styles.username}>
            Member since{' '}
            {new Date(person.createdAt).toLocaleDateString(undefined, {
              month: 'long',
              day: 'numeric',
              year: 'numeric',
            })}
          </Text>
          {profile.error && (
            <Button
              label="Retry profile"
              onPress={() => void profile.refetch().catch(() => undefined)}
            />
          )}
          {own ? (
            <Button label="Edit profile" onPress={onEdit} />
          ) : (
            onMap && (
              <Button
                label="Show on map"
                onPress={() =>
                  onMap({
                    id: person.id,
                    username: person.username,
                    center: connection?.edges[0]?.node.coordinate,
                  })
                }
              />
            )
          )}
          <Text style={type.label} accessibilityRole="header">
            {own ? 'Your pins' : 'Public pins'}
          </Text>
        </View>
      }
      ListEmptyComponent={
        pins.loading ? (
          <ActivityIndicator
            accessibilityLabel="Loading pins"
            color={colors.green}
          />
        ) : pins.error ? (
          <View style={styles.message}>
            <Text style={type.body}>Could not load pins.</Text>
            <Button
              label="Try again"
              onPress={() => void pins.refetch().catch(() => undefined)}
            />
          </View>
        ) : (
          <Text style={type.body}>
            {own
              ? 'Pins you create will appear here.'
              : 'This creator has no public pins yet.'}
          </Text>
        )
      }
      ListFooterComponent={
        connection?.pageInfo.hasNextPage ? (
          <View style={styles.message}>
            {pageError && (
              <Text accessibilityRole="alert" style={type.body}>
                Could not load more pins.
              </Text>
            )}
            {pins.loading ? (
              <ActivityIndicator
                accessibilityLabel="Loading more pins"
                color={colors.green}
              />
            ) : (
              <Button
                label={pageError ? 'Try again' : 'Load more'}
                onPress={() => void loadMore()}
              />
            )}
          </View>
        ) : null
      }
      renderItem={({ item: { node } }) => {
        const thumbnail = node.contents.find(
          (content) => content.media?.thumbnailUrl
        )?.media?.thumbnailUrl;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'View ' + (node.title || 'untitled pin')}
            onPress={() => onPin(node.id)}
            style={styles.card}
          >
            {thumbnail ? (
              <Image style={styles.cover} source={{ uri: thumbnail }} />
            ) : (
              <View style={[styles.cover, styles.emptyCover]}>
                <View
                  style={[styles.dot, { backgroundColor: node.category.color }]}
                />
              </View>
            )}
            <View style={styles.cardBody}>
              <Text numberOfLines={2} style={type.label}>
                {node.title || 'Untitled pin'}
              </Text>
              <Text numberOfLines={1} style={styles.username}>
                {node.category.name}
              </Text>
              <Text style={styles.username}>
                {new Date(node.createdAt).toLocaleDateString(undefined, {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })}
              </Text>
              {own && node.visibility === 'PRIVATE' && (
                <Text style={styles.badge}>Private</Text>
              )}
            </View>
          </Pressable>
        );
      }}
    />
  );
}

function Button({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={styles.button}
    >
      <Text style={type.body}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12 },
  screen: { flex: 1, backgroundColor: colors.cream },
  header: { gap: 10, paddingHorizontal: 4, paddingBottom: 4 },
  message: { padding: 16, gap: 8, alignItems: 'center' },
  button: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    borderRadius: 24,
  },
  columns: { gap: 12 },
  card: {
    flex: 1,
    maxWidth: '49%',
    overflow: 'hidden',
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cover: { width: '100%', height: 110 },
  emptyCover: {
    backgroundColor: '#E9EFDF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 18, height: 18, borderRadius: 9 },
  cardBody: { gap: 4, padding: 11 },
  badge: {
    color: colors.ink,
    backgroundColor: colors.cream,
    fontSize: 12,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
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
  profileAvatar: { width: 72, height: 72, borderRadius: 36 },
  details: { flex: 1, gap: 4 },
  username: { color: colors.muted, fontSize: 15 },
});
