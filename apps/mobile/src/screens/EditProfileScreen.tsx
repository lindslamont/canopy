import React, { useRef, useState } from 'react';
import { useApolloClient, useQuery, type ApolloError } from '@apollo/client';
import type { StackScreenProps } from '@react-navigation/stack';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAuth } from '../auth/AuthContext';
import {
  UpdateMyProfileDocument,
  ViewerProfileDocument,
  type ProfileFieldsFragment,
  type UpdateMyProfileInput,
} from '../graphql/generated/graphql';
import type { ProfileStackParamList } from '../navigation/types';
import { colors, type } from '../theme';
import {
  chooseFile,
  draftKey,
  uploadMedia,
  type Attachment,
} from './uploadMedia';

export function EditProfileScreen({
  navigation,
}: StackScreenProps<ProfileStackParamList, 'EditProfile'>) {
  const id = useAuth().bootstrap?.me?.id ?? '';
  const { data, loading, refetch } = useQuery(ViewerProfileDocument, {
    variables: { id, other: false },
    skip: !id,
    fetchPolicy: 'network-only',
  });
  if (data?.me)
    return (
      <ProfileForm
        initial={data.me}
        onSaved={() => {
          if (navigation.isFocused()) navigation.goBack();
        }}
      />
    );
  return (
    <View style={styles.message}>
      {loading ? (
        <ActivityIndicator
          color={colors.green}
          accessibilityLabel="Loading profile"
        />
      ) : (
        <>
          <Text style={type.body}>Could not load your profile.</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void refetch().catch(() => undefined)}
          >
            <Text style={type.label}>Try again</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

function ProfileForm({
  initial,
  onSaved,
}: {
  initial: ProfileFieldsFragment;
  onSaved: () => void;
}) {
  const client = useApolloClient();
  const saving = useRef(false);
  const [username, setUsername] = useState(initial.username);
  const [displayName, setDisplayName] = useState(initial.displayName ?? '');
  const [bio, setBio] = useState(initial.bio ?? '');
  // undefined retains the old avatar, null removes it.
  const [photo, setPhoto] = useState<Attachment | null>();
  const [choosing, setChoosing] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const busy = choosing || progress !== null;
  const handle = username.trim().toLowerCase();
  const length = Array.from(bio.trim()).length;
  const validHandle = /^[a-z0-9._-]{1,64}$/.test(handle);
  const avatarUri = photo === undefined ? initial.avatarUrl : photo?.uri;
  const changes: UpdateMyProfileInput = {};
  if (handle !== initial.username.toLowerCase()) changes.username = handle;
  if (displayName.trim() !== (initial.displayName ?? ''))
    changes.displayName = displayName.trim() || null;
  if (bio.trim() !== (initial.bio ?? '')) changes.bio = bio.trim() || null;
  const canSave =
    !busy &&
    validHandle &&
    length <= 500 &&
    (Object.keys(changes).length > 0 || photo !== undefined);

  async function pick() {
    Keyboard.dismiss();
    setChoosing(true);
    setError('');
    try {
      const file = await chooseFile('Library', true);
      if (file?.kind === 'IMAGE') setPhoto(file);
      else if (file) setError('Choose an image for your profile photo.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not open your photo library.'
      );
    } finally {
      setChoosing(false);
    }
  }

  async function save() {
    if (!canSave || saving.current) return;
    saving.current = true;
    Keyboard.dismiss();
    setError('');
    setProgress(0);
    try {
      if (photo !== undefined) {
        changes.avatarMediaId = photo
          ? await uploadMedia(client, photo, setProgress)
          : null;
      }
      setProgress(100);
      const { data } = await client.mutate({
        mutation: UpdateMyProfileDocument,
        variables: { input: changes },
      });
      if (!data?.updateMyProfile)
        throw new Error('Could not save your profile.');
      onSaved();
    } catch (err) {
      const issue = (err as ApolloError).graphQLErrors?.[0];
      if (photo && issue?.extensions?.code === 'UPLOAD_EXPIRED')
        setPhoto({ ...photo, key: draftKey() });
      setError(
        issue?.message ??
          'Could not save your profile. Check your connection and try again.'
      );
    } finally {
      saving.current = false;
      setProgress(null);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.page}
      >
        <View style={styles.photoRow}>
          {avatarUri ? (
            <Image
              accessible
              accessibilityLabel="Profile photo"
              source={{ uri: avatarUri }}
              style={styles.avatar}
            />
          ) : (
            <View style={styles.avatar}>
              <Text style={type.title}>{handle[0]?.toUpperCase()}</Text>
            </View>
          )}
          <View style={styles.photoActions}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void pick()}
              style={styles.photoButton}
            >
              <Text style={type.body}>
                {avatarUri ? 'Change photo' : 'Choose photo'}
              </Text>
            </Pressable>
            {avatarUri && (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => setPhoto(initial.avatarUrl ? null : undefined)}
              >
                <Text style={styles.error}>Remove photo</Text>
              </Pressable>
            )}
          </View>
        </View>
        <View style={styles.field}>
          <Text style={type.label}>Username</Text>
          <TextInput
            accessibilityLabel="Username"
            value={username}
            onChangeText={setUsername}
            editable={!busy}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.input}
          />
          {!validHandle && (
            <Text accessibilityRole="alert" style={styles.error}>
              Use 1 to 64 letters, numbers, periods, underscores, or hyphens.
            </Text>
          )}
        </View>
        <View style={styles.field}>
          <Text style={type.label}>Display name</Text>
          <TextInput
            accessibilityLabel="Display name"
            value={displayName}
            onChangeText={setDisplayName}
            editable={!busy}
            style={styles.input}
          />
        </View>
        <View style={styles.field}>
          <Text style={type.label}>Bio</Text>
          <TextInput
            accessibilityLabel="Bio"
            value={bio}
            onChangeText={setBio}
            editable={!busy}
            multiline
            style={[styles.input, styles.bio]}
            placeholder="Tell people a little about yourself"
            placeholderTextColor={colors.muted}
            textAlignVertical="top"
          />
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.counter, length > 500 && styles.error]}
          >
            {length} / 500
          </Text>
          {length > 500 && (
            <Text accessibilityRole="alert" style={styles.error}>
              Your bio must be 500 characters or fewer.
            </Text>
          )}
        </View>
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
              {photo && progress < 100
                ? 'Uploading photo ' + progress + '%'
                : 'Saving profile...'}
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
          accessibilityState={{ disabled: !canSave }}
          disabled={!canSave}
          onPress={() => void save()}
          style={[styles.save, !canSave && styles.disabled]}
        >
          <Text style={styles.saveText}>Save profile</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  page: { padding: 20, gap: 18 },
  message: { padding: 24, gap: 10, alignItems: 'center' },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  photoActions: { gap: 8 },
  photoButton: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  field: { gap: 6 },
  input: {
    ...type.body,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bio: { minHeight: 120, maxHeight: 230 },
  counter: { color: colors.muted, textAlign: 'right' },
  error: { color: colors.error, fontSize: 14 },
  save: {
    backgroundColor: colors.green,
    borderRadius: 24,
    alignItems: 'center',
    padding: 12,
  },
  saveText: { ...type.label, color: colors.white },
  disabled: { opacity: 0.5 },
  track: {
    height: 6,
    backgroundColor: colors.border,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 4,
  },
  bar: { height: 6, backgroundColor: colors.green },
});
