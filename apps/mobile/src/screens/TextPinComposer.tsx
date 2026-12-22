import React, { useRef, useState } from 'react';
import {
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
  const valid = !!category && !!text.trim() && length <= 1000;

  async function save() {
    if (!valid || !category || sending.current) return;
    sending.current = true;
    Keyboard.dismiss();
    setError('');
    onSaving(category.color);
    try {
      const { data } = await client.mutate({
        mutation: CreatePinDocument,
        variables: {
          input: {
            coordinate,
            categoryId,
            title: title.trim() || null,
            visibility: privatePin ? 'PRIVATE' : 'PUBLIC',
            contents: [
              {
                kind: 'TEXT',
                text,
                sortOrder: 0,
                caption: null,
                mediaAssetId: null,
              },
            ],
          },
        },
      });
      if (!data?.createPin) throw new Error();
      onSaved(data.createPin);
    } catch {
      sending.current = false;
      setError(
        'Could not save this pin. Check your connection and category, then try again.'
      );
      onSaving(null);
    }
  }

  return (
    <Modal
      transparent
      visible={!saving}
      animationType="slide"
      onRequestClose={onCancel}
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
              onPress={onCancel}
              accessibilityRole="button"
              hitSlop={10}
            >
              <Text style={type.body}>Cancel</Text>
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.fields}
          >
            <TextInput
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
            <TextInput
              accessibilityLabel="Note"
              placeholder="Write a note about this place"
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
            <Text style={styles.saveText}>Save pin</Text>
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
