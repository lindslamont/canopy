import { colors, type } from '../theme';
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
    backgroundColor: colors.cream,
  },
  title: {
    ...type.title,
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    ...type.body,
    textAlign: 'center',
  },
});
