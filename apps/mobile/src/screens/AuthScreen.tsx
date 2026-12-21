import { canopyLogo, colors, type } from '../theme';
import React from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAuth } from '../auth/AuthContext';
import type { SocialProvider } from '../auth/types';

export function AuthScreen() {
  const { error, isLoading, signIn } = useAuth();

  const socialButtons: Array<{ label: string; provider: SocialProvider }> = [
    { label: 'Google', provider: 'google' },
    { label: 'Facebook', provider: 'facebook' },
    { label: 'Apple', provider: 'apple' },
  ];

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.panel}>
        <Image
          accessibilityLabel="Canopy"
          source={canopyLogo}
          style={styles.logo}
          resizeMode="contain"
        />
        <Text style={styles.subtitle}>Sign in to explore the map</Text>

        <Pressable
          accessibilityRole="button"
          disabled={isLoading}
          onPress={() => signIn()}
          style={({ pressed }) => [
            styles.primaryButton,
            pressed && styles.buttonPressed,
            isLoading && styles.buttonDisabled,
          ]}
        >
          <Text style={styles.primaryButtonText}>Continue with Email</Text>
        </Pressable>

        <View style={styles.socialRow}>
          {socialButtons.map((button) => (
            <Pressable
              accessibilityRole="button"
              disabled
              accessibilityState={{ disabled: true }}
              key={button.provider}
              style={[styles.socialButton, styles.buttonDisabled]}
            >
              <Text style={styles.socialButtonText}>{button.label}</Text>
            </Pressable>
          ))}
        </View>

        {isLoading ? <ActivityIndicator color={colors.green} /> : null}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: colors.cream,
  },
  panel: { width: '100%', maxWidth: 380, gap: 16 },
  logo: { width: 218, height: 218, alignSelf: 'center' },
  subtitle: {
    ...type.label,
    textAlign: 'center',
    marginBottom: 16,
    fontSize: 21,
  },
  primaryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: colors.green,
    borderWidth: 1,
    backgroundColor: colors.white,
    borderRadius: 28,
    minHeight: 54,
    padding: 10,
  },
  primaryButtonText: { ...type.label, color: colors.ink },
  socialRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  socialButton: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 24,
    flexGrow: 1,
    minHeight: 48,
    padding: 10,
  },
  socialButtonText: { ...type.body, fontSize: 15 },
  buttonPressed: { backgroundColor: colors.border },
  buttonDisabled: { opacity: 0.56 },
  errorText: { ...type.body, color: colors.error, textAlign: 'center' },
});
