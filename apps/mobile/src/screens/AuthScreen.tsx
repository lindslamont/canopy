import React from 'react';
import {
  ActivityIndicator,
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
    <View style={styles.container}>
      <View style={styles.panel}>
        <Text style={styles.title}>Geo Content</Text>
        <Text style={styles.subtitle}>Sign in to start exploring the map.</Text>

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
              disabled={isLoading}
              key={button.provider}
              onPress={() => signIn(button.provider)}
              style={({ pressed }) => [
                styles.socialButton,
                pressed && styles.buttonPressed,
                isLoading && styles.buttonDisabled,
              ]}
            >
              <Text style={styles.socialButtonText}>{button.label}</Text>
            </Pressable>
          ))}
        </View>

        {isLoading ? <ActivityIndicator color="#0B6B5A" /> : null}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#F7F9FA',
  },
  panel: {
    gap: 16,
  },
  title: {
    color: '#102027',
    fontSize: 32,
    fontWeight: '800',
    textAlign: 'center',
  },
  subtitle: {
    color: '#4B5B63',
    fontSize: 16,
    lineHeight: 22,
    marginBottom: 8,
    textAlign: 'center',
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#0B6B5A',
    borderRadius: 8,
    minHeight: 52,
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  socialRow: {
    flexDirection: 'row',
    gap: 8,
  },
  socialButton: {
    alignItems: 'center',
    borderColor: '#B8C4C0',
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  socialButtonText: {
    color: '#102027',
    fontSize: 14,
    fontWeight: '600',
  },
  buttonPressed: {
    opacity: 0.82,
  },
  buttonDisabled: {
    opacity: 0.56,
  },
  errorText: {
    color: '#B42318',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
});
