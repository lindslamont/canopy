import { DefaultTheme } from '@react-navigation/native';
import { StyleSheet } from 'react-native';

export const colors = {
  green: '#398009',
  cream: '#FCF8F0',
  white: '#FFFFFF',
  ink: '#306610',
  muted: '#59704C',
  border: '#CADBBE',
  error: '#9B3725',
};

export const type = StyleSheet.create({
  title: {
    color: colors.green,
    fontWeight: '300',
    fontSize: 28,
    letterSpacing: 0.6,
  },
  label: {
    color: colors.green,
    fontWeight: '300',
    fontSize: 18,
    letterSpacing: 0.4,
  },
  body: { color: colors.ink, fontWeight: '400', fontSize: 16, lineHeight: 23 },
});

export const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: colors.cream,
    card: colors.white,
    text: colors.green,
    primary: colors.green,
    border: colors.border,
  },
};

export { default as canopyLogo } from '../../../ui/canopy-logo.png';
