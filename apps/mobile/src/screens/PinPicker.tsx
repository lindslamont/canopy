import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, type } from '../theme';
import type { MapPinsQuery } from '../graphql/generated/graphql';

export type MapPins = MapPinsQuery['pinsInBounds']['pins'];

export function PinPicker({
  pins,
  onClose,
  onPin,
}: {
  pins: MapPins;
  onClose: () => void;
  onPin: (id: string) => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Dismiss pins"
        />
        <View
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 20) }]}
        >
          <View style={styles.row}>
            <Text accessibilityRole="header" style={type.title}>
              At this spot
            </Text>
            <Pressable
              accessibilityRole="button"
              hitSlop={10}
              onPress={onClose}
            >
              <Text style={type.body}>Close</Text>
            </Pressable>
          </View>
          <ScrollView>
            {pins.map((pin) => (
              <Pressable
                key={pin.id}
                style={styles.entry}
                accessibilityRole="button"
                onPress={() => {
                  onClose();
                  onPin(pin.id);
                }}
              >
                <View
                  style={[styles.dot, { backgroundColor: pin.category.color }]}
                />
                <View style={styles.label}>
                  <Text style={type.label}>
                    {pin.title || pin.category.name}
                  </Text>
                  <Text style={styles.caption}>
                    {pin.category.name} · @{pin.creator.username}
                  </Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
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
    maxHeight: '80%',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  entry: {
    backgroundColor: colors.white,
    marginBottom: 8,
    padding: 16,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  label: { flex: 1, gap: 4 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  caption: { fontSize: 14, color: colors.muted },
});
