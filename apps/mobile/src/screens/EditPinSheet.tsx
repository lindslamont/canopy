import React, { useRef, useState } from 'react';
import { useApolloClient, useQuery, type ApolloError } from '@apollo/client';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import {
  PinDetailDocument,
  UpdatePinDocument,
  type PinFieldsFragment,
  type UpdatePinContentInput,
  type UpdatePinInput,
} from '../graphql/generated/graphql';
import { colors, type } from '../theme';
import {
  chooseFile,
  draftKey,
  uploadMedia,
  type Attachment,
} from './uploadMedia';

interface Props {
  id: string;
  onClose: () => void;
  onSaved: () => void;
}

interface DraftItem {
  key: string;
  original?: PinFieldsFragment['contents'][number];
  text?: string;
  file?: Attachment;
}

export function EditPinSheet({ id, onClose, onSaved }: Props) {
  const { data, loading, error, refetch } = useQuery(PinDetailDocument, {
    variables: { id },
    fetchPolicy: 'no-cache',
  });
  if (data?.pin)
    return <EditForm pin={data.pin} onClose={onClose} onSaved={onSaved} />;
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          {loading ? (
            <ActivityIndicator
              color={colors.green}
              accessibilityLabel="Loading pin"
            />
          ) : (
            <>
              <Text accessibilityRole="alert" style={type.body}>
                {error
                  ? 'Could not load this pin.'
                  : 'This pin is no longer available.'}
              </Text>
              {error && (
                <Action
                  label="Try again"
                  onPress={() => void refetch().catch(() => undefined)}
                />
              )}
            </>
          )}
          <Action label="Close" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

function Action({
  label,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={6}
      style={styles.action}
    >
      <Text style={type.body}>{label}</Text>
    </Pressable>
  );
}

function EditForm({
  pin,
  onClose,
  onSaved,
}: Omit<Props, 'id'> & { pin: PinFieldsFragment }) {
  const client = useApolloClient();
  const { bootstrap } = useAuth();
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState(pin.title ?? '');
  const [category, setCategory] = useState(pin.category.id);
  const [privatePin, setPrivatePin] = useState(pin.visibility === 'PRIVATE');
  const [showCategories, setShowCategories] = useState(false);
  const [picker, setPicker] = useState<string | null>(null);
  const [items, setItems] = useState<DraftItem[]>(() =>
    pin.contents.map((item) => ({
      key: item.id,
      original: item,
      text: item.text ?? undefined,
    }))
  );
  const [choosing, setChoosing] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const busy = choosing || progress !== null;
  const saving = useRef(false);
  const categories =
    bootstrap?.categories.filter((item) => item.isActive) ?? [];
  const visibility = privatePin ? 'PRIVATE' : 'PUBLIC';
  const contentsChanged =
    items.length !== pin.contents.length ||
    items.some(
      (item, index) =>
        item.original !== pin.contents[index] ||
        !!item.file ||
        item.text !== (item.original?.text ?? undefined)
    );
  const metadata: UpdatePinInput = { id: pin.id };
  if (title !== (pin.title ?? '')) metadata.title = title.trim() || null;
  if (category !== pin.category.id) metadata.categoryId = category;
  if (visibility !== pin.visibility) metadata.visibility = visibility;
  const valid =
    !busy &&
    items.length > 0 &&
    items.every(
      (item) =>
        item.text === undefined ||
        (!!item.text.trim() && Array.from(item.text).length <= 1000)
    );
  const changed = contentsChanged || Object.keys(metadata).length > 1;

  async function pick(
    source: Parameters<typeof chooseFile>[0],
    target: string
  ) {
    Keyboard.dismiss();
    setChoosing(true);
    setError('');
    try {
      const file = await chooseFile(source);
      if (!file) return;
      setItems((previous) =>
        target === 'add'
          ? [...previous, { key: draftKey(), file }]
          : previous.map((item) =>
              item.key === target ? { ...item, file } : item
            )
      );
      setPicker(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not open the selected file.'
      );
    } finally {
      setChoosing(false);
    }
  }

  async function save() {
    if (!valid || !changed || saving.current) return;
    saving.current = true;
    Keyboard.dismiss();
    setError('');
    setProgress(0);
    let uploading: Attachment | undefined;
    try {
      if (contentsChanged) {
        const contents: UpdatePinContentInput[] = [];
        for (const [sortOrder, item] of items.entries()) {
          const id = item.original?.id;
          if (item.file) {
            uploading = item.file;
            const mediaAssetId = await uploadMedia(
              client,
              item.file,
              setProgress
            );
            contents.push({
              id,
              kind: item.file.kind,
              mediaAssetId,
              caption: null,
              sortOrder,
            });
            uploading = undefined;
          } else if (item.text !== undefined) {
            contents.push({ id, kind: 'TEXT', text: item.text, sortOrder });
          } else if (item.original) {
            contents.push({ id, kind: item.original.kind, sortOrder });
          }
        }
        metadata.contents = contents;
      }
      setProgress(100);
      await client.mutate({
        mutation: UpdatePinDocument,
        variables: { input: metadata },
      });
      onSaved();
    } catch (err) {
      const issue = (err as ApolloError).graphQLErrors?.[0];
      if (issue?.extensions?.code === 'UPLOAD_EXPIRED' && uploading) {
        const expiredKey = uploading.key;
        setItems((previous) =>
          previous.map((item) =>
            item.file?.key === expiredKey
              ? { ...item, file: { ...item.file, key: draftKey() } }
              : item
          )
        );
      }
      setError(
        issue?.message ??
          'Could not save changes. Check your connection and retry.'
      );
    } finally {
      saving.current = false;
      setProgress(null);
    }
  }

  function sources(target: string) {
    if (picker !== target) return null;
    return (
      <View style={styles.row}>
        {(['Camera', 'Library', 'Files'] as const).map((source) => (
          <Action
            key={source}
            label={source}
            onPress={() => void pick(source, target)}
          />
        ))}
      </View>
    );
  }

  return (
    <Modal
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!busy) onClose();
      }}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={[styles.sheet, { paddingBottom: Math.max(18, insets.bottom) }]}
        >
          <View style={styles.row}>
            <Text style={type.title} accessibilityRole="header">
              Edit pin
            </Text>
            {!busy && <Action label="Cancel" onPress={onClose} />}
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            pointerEvents={busy ? 'none' : 'auto'}
            contentContainerStyle={styles.fields}
          >
            <TextInput
              accessibilityLabel="Pin title"
              style={styles.field}
              value={title}
              editable={!busy}
              onChangeText={setTitle}
              placeholder="Title (optional)"
              placeholderTextColor={colors.muted}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Select category"
              accessibilityState={{ expanded: showCategories }}
              style={styles.field}
              onPress={() => {
                Keyboard.dismiss();
                setShowCategories((value) => !value);
              }}
            >
              <Text style={type.body}>
                {categories.find((item) => item.id === category)?.name ??
                  pin.category.name}
              </Text>
            </Pressable>
            {showCategories &&
              categories.map((item) => (
                <Action
                  key={item.id}
                  label={item.name}
                  onPress={() => {
                    setCategory(item.id);
                    setShowCategories(false);
                  }}
                />
              ))}
            <View style={styles.row}>
              <Text style={type.body}>
                {privatePin ? 'Private pin' : 'Visible to everyone'}
              </Text>
              <Switch
                accessibilityLabel="Private pin"
                disabled={busy}
                value={privatePin}
                onValueChange={setPrivatePin}
                trackColor={{ true: colors.green, false: colors.border }}
              />
            </View>
            {items.map((item, index) => {
              const image = item.file
                ? item.file.kind === 'IMAGE'
                  ? item.file.uri
                  : null
                : item.original?.media?.thumbnailUrl;
              return (
                <View key={item.key} style={styles.field}>
                  {item.text !== undefined ? (
                    <>
                      <TextInput
                        multiline
                        accessibilityLabel={'Note ' + (index + 1)}
                        style={[type.body, styles.note]}
                        value={item.text}
                        editable={!busy}
                        onChangeText={(text) =>
                          setItems((previous) =>
                            previous.map((old) =>
                              old.key === item.key ? { ...old, text } : old
                            )
                          )
                        }
                        placeholder="Write a note"
                        placeholderTextColor={colors.muted}
                      />
                      <Text style={styles.counter}>
                        {Array.from(item.text).length} / 1,000
                      </Text>
                    </>
                  ) : (
                    <View style={styles.row}>
                      {image && (
                        <Image
                          accessible
                          accessibilityLabel="Attachment preview"
                          source={{ uri: image }}
                          style={styles.thumbnail}
                        />
                      )}
                      <Text
                        style={[type.body, styles.mediaName]}
                        numberOfLines={2}
                      >
                        {item.file?.name ?? item.original?.kind.toLowerCase()}
                      </Text>
                      <Action
                        label="Replace"
                        accessibilityLabel={'Replace attachment ' + (index + 1)}
                        onPress={() =>
                          setPicker((value) =>
                            value === item.key ? null : item.key
                          )
                        }
                      />
                    </View>
                  )}
                  {sources(item.key)}
                  <Action
                    label="Remove"
                    accessibilityLabel={'Remove content item ' + (index + 1)}
                    onPress={() =>
                      setItems((previous) =>
                        previous.filter((old) => old.key !== item.key)
                      )
                    }
                  />
                </View>
              );
            })}
            <View style={styles.row}>
              <Action
                label="Add note"
                onPress={() =>
                  setItems((previous) => [
                    ...previous,
                    { key: draftKey(), text: '' },
                  ])
                }
              />
              <Action
                label="Add attachment"
                onPress={() =>
                  setPicker((value) => (value === 'add' ? null : 'add'))
                }
              />
            </View>
            {sources('add')}
          </ScrollView>
          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}
          {progress !== null && (
            <View
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: 100, now: progress }}
            >
              <Text style={type.body}>
                {progress === 100
                  ? 'Saving changes...'
                  : 'Preparing changes... ' + progress + '%'}
              </Text>
              <View style={styles.track}>
                <View
                  style={[
                    styles.bar,
                    { width: (progress + '%') as `${number}%` },
                  ]}
                />
              </View>
            </View>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !valid || !changed }}
            disabled={!valid || !changed}
            style={[styles.save, (!valid || !changed) && styles.disabled]}
            onPress={() => void save()}
          >
            <Text style={styles.saveText}>Save changes</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(21,42,12,0.23)',
  },
  sheet: {
    backgroundColor: colors.cream,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    maxHeight: '94%',
  },
  fields: { gap: 12, paddingVertical: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  action: { paddingVertical: 7 },
  field: {
    ...type.body,
    padding: 12,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
  },
  note: { minHeight: 82, textAlignVertical: 'top' },
  counter: { textAlign: 'right', color: colors.muted },
  mediaName: { flex: 1 },
  thumbnail: {
    width: 56,
    height: 56,
    borderRadius: 8,
    backgroundColor: colors.cream,
  },
  error: { ...type.body, color: colors.error, marginBottom: 8 },
  save: {
    borderRadius: 26,
    padding: 14,
    backgroundColor: colors.green,
    alignItems: 'center',
    marginTop: 8,
  },
  saveText: { ...type.label, color: colors.white, fontWeight: '500' },
  disabled: { opacity: 0.5 },
  track: {
    height: 6,
    backgroundColor: colors.border,
    borderRadius: 3,
    overflow: 'hidden',
  },
  bar: { height: 6, backgroundColor: colors.green },
});
