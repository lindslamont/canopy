import React, { useRef, useState } from 'react';
import { useMutation, useQuery } from '@apollo/client';
import { useIsFocused } from '@react-navigation/native';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  DeletePinDocument,
  MyPinsDocument,
  type MyPinsQuery,
} from '../graphql/generated/graphql';
import { colors, type } from '../theme';
import { EditPinSheet } from './EditPinSheet';

const pageSize = 20;
type PinCard = MyPinsQuery['myPins']['edges'][number]['node'];

export function MyPinsScreen() {
  const focused = useIsFocused();
  const { data, error, loading, refetch, fetchMore, updateQuery, client } =
    useQuery(MyPinsDocument, {
      variables: { input: { limit: pageSize } },
      skip: !focused,
      fetchPolicy: 'network-only',
      notifyOnNetworkStatusChange: true,
    });
  const [deletePin] = useMutation(DeletePinDocument);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const paging = useRef(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const page = data?.myPins;

  async function refresh() {
    setActionError('');
    await refetch().catch(() =>
      setActionError('Could not refresh your pins. Try again.')
    );
  }

  async function nextPage() {
    if (
      !page?.pageInfo.hasNextPage ||
      !page.pageInfo.endCursor ||
      paging.current ||
      loading ||
      deleting ||
      editing
    )
      return;
    paging.current = true;
    setLoadingMore(true);
    setActionError('');
    try {
      await fetchMore({
        variables: {
          input: { limit: pageSize, after: page.pageInfo.endCursor },
        },
        updateQuery: (previous, { fetchMoreResult }) => {
          const known = new Set(
            previous.myPins.edges.map((edge) => edge.node.id)
          );
          return {
            myPins: {
              ...fetchMoreResult.myPins,
              edges: [
                ...previous.myPins.edges,
                ...fetchMoreResult.myPins.edges.filter(
                  (edge) => !known.has(edge.node.id)
                ),
              ],
            },
          };
        },
      });
    } catch {
      setActionError('Could not load the next page. Try again.');
    } finally {
      paging.current = false;
      setLoadingMore(false);
    }
  }

  function confirmRemove(pin: PinCard) {
    Alert.alert(
      'Delete pin?',
      'Remove ' +
        (pin.title ? '"' + pin.title + '"' : 'this pin') +
        ' from My Pins and the map?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => void remove(pin.id),
        },
      ]
    );
  }

  async function remove(id: string) {
    setDeleting(id);
    setActionError('');
    try {
      const result = await deletePin({ variables: { id } });
      if (result.data?.deletePin.deletedPinId !== id)
        throw new Error('Delete did not complete.');
      updateQuery((previous) => ({
        myPins: {
          ...previous.myPins,
          edges: previous.myPins.edges.filter((edge) => edge.node.id !== id),
        },
      }));
      client.cache.evict({
        id: client.cache.identify({ __typename: 'Pin', id }),
      });
      await refresh();
    } catch {
      setActionError(
        'Could not delete this pin. Check your connection and try again.'
      );
    } finally {
      setDeleting(null);
    }
  }

  return (
    <View style={styles.screen}>
      {actionError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {actionError}
        </Text>
      ) : null}
      <FlatList
        data={page?.edges ?? []}
        keyExtractor={({ node }) => node.id}
        numColumns={2}
        contentContainerStyle={styles.list}
        columnWrapperStyle={styles.columns}
        refreshing={loading && !loadingMore && !!page}
        onRefresh={() => {
          if (!paging.current && !deleting) void refresh();
        }}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator
              accessibilityLabel="Loading pins"
              color={colors.green}
            />
          ) : (
            <View style={styles.message}>
              <Text style={type.body}>
                {error
                  ? 'Could not load your pins.'
                  : 'Pins you create will appear here.'}
              </Text>
              {error && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void refresh()}
                >
                  <Text style={type.label}>Try again</Text>
                </Pressable>
              )}
            </View>
          )
        }
        ListFooterComponent={
          page?.pageInfo.hasNextPage ? (
            <Pressable
              accessibilityRole="button"
              disabled={loadingMore}
              onPress={() => void nextPage()}
              style={styles.message}
            >
              {loadingMore ? (
                <ActivityIndicator
                  accessibilityLabel="Loading more pins"
                  color={colors.green}
                />
              ) : (
                <Text style={type.label}>Load more</Text>
              )}
            </Pressable>
          ) : null
        }
        renderItem={({ item: { node } }) => {
          const thumbnail = node.contents.find(
            (content) => content.media?.thumbnailUrl
          )?.media?.thumbnailUrl;
          const disabled = deleting !== null || loadingMore;
          return (
            <View style={styles.card}>
              {thumbnail ? (
                <Image source={{ uri: thumbnail }} style={styles.image} />
              ) : (
                <View style={[styles.image, styles.placeholder]}>
                  <View
                    style={[
                      styles.dot,
                      { backgroundColor: node.category.color },
                    ]}
                  />
                </View>
              )}
              <View style={styles.details}>
                <Text style={styles.title} numberOfLines={2}>
                  {node.title || 'Untitled pin'}
                </Text>
                <Text style={styles.category} numberOfLines={1}>
                  {node.category.name}
                </Text>
                <Text style={styles.badge}>
                  {node.visibility === 'PRIVATE' ? 'Private' : 'Public'}
                </Text>
                <View style={styles.actions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      'Edit ' + (node.title || 'untitled pin')
                    }
                    disabled={disabled}
                    onPress={() => {
                      setActionError('');
                      setEditing(node.id);
                    }}
                    hitSlop={6}
                  >
                    <Text style={type.body}>Edit</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      'Delete ' + (node.title || 'untitled pin')
                    }
                    disabled={disabled}
                    onPress={() => confirmRemove(node)}
                    hitSlop={6}
                  >
                    <Text style={styles.delete}>
                      {deleting === node.id ? 'Deleting...' : 'Delete'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          );
        }}
      />
      {editing && (
        <EditPinSheet
          key={editing}
          id={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void refresh();
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  list: { padding: 16, gap: 12 },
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
  image: { width: '100%', height: 110 },
  placeholder: {
    backgroundColor: '#E9EFDF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 18, height: 18, borderRadius: 9 },
  details: { padding: 11, gap: 4, flex: 1 },
  title: { ...type.label, fontSize: 17 },
  category: { color: colors.muted, fontSize: 13 },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.cream,
    color: colors.ink,
    fontSize: 12,
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  actions: {
    marginTop: 'auto',
    paddingTop: 9,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 4,
  },
  delete: { ...type.body, color: colors.error },
  error: {
    ...type.body,
    color: colors.error,
    marginHorizontal: 16,
    marginTop: 8,
  },
  message: { padding: 12, alignItems: 'center', gap: 8 },
});
