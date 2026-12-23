import {
  chooseFile,
  draftKey,
  uploadMedia,
  type Attachment,
} from './uploadMedia';
import type { ApolloError } from '@apollo/client';
import React, { useRef, useState } from 'react';
import {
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
import { useApolloClient } from '@apollo/client';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CreatePinDocument,
  type CreatePinContentInput,
  type CreatePinMutation,
  type ViewerBootstrapQuery,
} from '../graphql/generated/graphql';
import type { Coordinate } from '../location/mapLocation';
import { colors, type } from '../theme';

interface Props {
  coordinate: Coordinate;
  categories: ViewerBootstrapQuery['categories'];
  saving: boolean;
  onCancel: () => void;
  onSaving: (color: string | null) => void;
  onSaved: (pin: CreatePinMutation['createPin']) => void;
}

export function TextPinComposer({
  coordinate,
  categories,
  saving,
  onCancel,
  onSaving,
  onSaved,
}: Props) {
  const client = useApolloClient();
  const insets = useSafeAreaInsets();
  const sending = useRef(false);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [privatePin, setPrivatePin] = useState(false);
  const [error, setError] = useState('');
  const active = categories.filter((c) => c.isActive);
  const category = active.find((c) => c.id === categoryId);
  const length = Array.from(text).length;
  const [file, setFile] = useState<Attachment | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [choosing, setChoosing] = useState(false);
  const busy = progress !== null || choosing;
  const valid =
    !busy && !!category && (!!text.trim() || !!file) && length <= 1000;
  const pinRequest = useRef({ key: '', payload: '' });
  async function pick(source: Parameters<typeof chooseFile>[0]) {
    Keyboard.dismiss();
    setChoosing(true);
    setError('');
    try {
      const result = await chooseFile(source);
      if (result) setFile(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not open the selected file.'
      );
    } finally {
      setChoosing(false);
    }
  }

  async function save() {
    if (!valid || !category || sending.current) return;
    sending.current = true;
    Keyboard.dismiss();
    setError('');
    if (file) setProgress(0);
    else onSaving(category.color);
    try {
      const contents: CreatePinContentInput[] = [];
      if (file) {
        const id = await uploadMedia(client, file, setProgress);
        contents.push({
          kind: file.kind,
          text: null,
          caption: null,
          sortOrder: 0,
          mediaAssetId: id,
        });
      }
      if (text.trim())
        contents.push({
          kind: 'TEXT',
          text,
          caption: null,
          sortOrder: contents.length,
          mediaAssetId: null,
        });
      const input = {
        coordinate,
        categoryId,
        title: title.trim() || null,
        visibility: privatePin ? ('PRIVATE' as const) : ('PUBLIC' as const),
        contents,
      };
      const payload = JSON.stringify(input);
      if (pinRequest.current.payload !== payload)
        pinRequest.current = { payload, key: draftKey() };
      const { data } = await client.mutate({
        mutation: CreatePinDocument,
        variables: {
          input: { ...input, idempotencyKey: pinRequest.current.key },
        },
      });
      if (!data?.createPin) throw new Error();
      onSaved(data.createPin);
    } catch (err) {
      sending.current = false;
      setProgress(null);
      const code = (err as ApolloError).graphQLErrors?.[0]?.extensions?.code;
      if (file && code === 'UPLOAD_EXPIRED')
        setFile({ ...file, key: draftKey() });
      setError(
        code === 'UPLOAD_EXPIRED'
          ? 'Upload expired. Retry to start a new upload.'
          : code === 'RATE_LIMITED'
            ? 'Upload limit reached. Try again in one minute.'
            : code === 'BAD_USER_INPUT' || code === 'PAYLOAD_TOO_LARGE'
              ? (err as ApolloError).graphQLErrors[0].message
              : 'Could not save this pin. Check your connection and retry.'
      );
      onSaving(null);
    }
  }

  return (
    <Modal
      transparent
      visible={!saving}
      animationType="slide"
      onRequestClose={busy ? () => undefined : onCancel}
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
              New pin
            </Text>
            <Pressable
              disabled={busy}
              onPress={onCancel}
              accessibilityRole="button"
              hitSlop={10}
            >
              <Text style={type.body}>Cancel</Text>
            </Pressable>
          </View>
          <ScrollView
            pointerEvents={busy ? 'none' : 'auto'}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.fields}
          >
            <TextInput
              editable={!busy}
              accessibilityLabel="Pin title"
              placeholder="Title (optional)"
              value={title}
              onChangeText={setTitle}
              placeholderTextColor={colors.muted}
              style={styles.field}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Select category"
              accessibilityState={{ expanded }}
              style={[styles.field, styles.row]}
              onPress={() => {
                Keyboard.dismiss();
                setExpanded(!expanded);
              }}
            >
              <Text style={type.body}>
                {category?.name || 'Choose a category'}
              </Text>
              <Text style={type.body}>{expanded ? '\u2303' : '\u2304'}</Text>
            </Pressable>
            {expanded && (
              <View style={styles.list}>
                {active.map((c) => (
                  <Pressable
                    key={c.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: c.id === categoryId }}
                    style={styles.option}
                    onPress={() => {
                      setCategoryId(c.id);
                      setExpanded(false);
                    }}
                  >
                    <View style={[styles.dot, { backgroundColor: c.color }]} />
                    <Text style={type.body}>{c.name}</Text>
                  </Pressable>
                ))}
                {!active.length && (
                  <Text style={type.body}>No active categories available.</Text>
                )}
              </View>
            )}
            {file ? (
              <View style={styles.file}>
                {file.kind === 'IMAGE' && (
                  <Image source={{ uri: file.uri }} style={styles.preview} />
                )}
                <Text style={styles.fileName} numberOfLines={2}>
                  {file.name}
                </Text>
                {!busy && (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setFile(null);
                      setError('');
                    }}
                  >
                    <Text style={type.body}>Remove</Text>
                  </Pressable>
                )}
              </View>
            ) : (
              <View style={styles.row}>
                {(['Camera', 'Library', 'Files'] as const).map((source) => (
                  <Pressable
                    key={source}
                    accessibilityRole="button"
                    disabled={busy}
                    style={styles.picker}
                    onPress={() => pick(source)}
                  >
                    <Text style={type.body}>{source}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            {progress !== null && (
              <View
                accessibilityRole="progressbar"
                accessibilityValue={{ min: 0, max: 100, now: progress }}
              >
                <Text style={type.body}>
                  {progress === 100
                    ? 'Saving pin...'
                    : 'Uploading ' + progress + '%'}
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
            <TextInput
              editable={!busy}
              accessibilityLabel="Note"
              placeholder={
                file ? 'Add a note (optional)' : 'Write a note about this place'
              }
              multiline
              textAlignVertical="top"
              value={text}
              onChangeText={setText}
              onFocus={() => setExpanded(false)}
              placeholderTextColor={colors.muted}
              style={[styles.field, styles.note]}
            />
            <Text style={[styles.counter, length > 1000 && styles.error]}>
              {length} / 1,000
            </Text>
            <View style={styles.row}>
              <Text style={type.body}>
                {privatePin ? 'Private pin' : 'Visible to everyone'}
              </Text>
              <Switch
                accessibilityLabel="Private pin"
                value={privatePin}
                onValueChange={setPrivatePin}
                trackColor={{ true: colors.green, false: colors.border }}
              />
            </View>
            {!!error && (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            )}
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !valid }}
            disabled={!valid}
            style={[styles.save, !valid && styles.disabled]}
            onPress={save}
          >
            <Text style={styles.saveText}>
              {progress !== null
                ? 'Uploading...'
                : file && error
                  ? 'Retry'
                  : 'Save pin'}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  picker: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: colors.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
  },
  preview: { width: 52, height: 52, borderRadius: 10 },
  file: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  fileName: { ...type.body, flex: 1 },
  track: {
    height: 6,
    backgroundColor: colors.border,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 6,
  },
  bar: { height: 6, backgroundColor: colors.green },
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
    maxHeight: '92%',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fields: { gap: 12, paddingVertical: 16 },
  field: {
    ...type.body,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
  },
  note: { minHeight: 112, maxHeight: 180 },
  counter: { textAlign: 'right', marginTop: -8, color: colors.muted },
  list: { backgroundColor: colors.white, borderRadius: 14 },
  option: { flexDirection: 'row', gap: 12, padding: 12, alignItems: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6 },
  save: {
    borderRadius: 26,
    padding: 14,
    backgroundColor: colors.green,
    alignItems: 'center',
  },
  saveText: { ...type.label, color: colors.white, fontWeight: '500' },
  disabled: { opacity: 0.5 },
  error: { color: colors.error },
});
