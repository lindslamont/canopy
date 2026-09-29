import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

interface ScreenShellProps {
  title: string;
  subtitle: string;
}

export function ScreenShell({ title, subtitle }: ScreenShellProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#F7F9FA',
  },
  title: {
    color: '#102027',
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    color: '#4B5B63',
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
  },
});
