import React, { useState } from 'react';
import {
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type {
  ContentKind,
  ViewerBootstrapQuery,
} from '../graphql/generated/graphql';
import type { CreatorFilter } from '../navigation/types';
import { colors, type } from '../theme';

export interface PinFilters {
  categoryIds: string[];
  contentKinds: ContentKind[];
  mine: boolean;
  author?: CreatorFilter;
}

export const noFilters: PinFilters = {
  categoryIds: [],
  contentKinds: [],
  mine: false,
};

const kinds: Record<ContentKind, string> = {
  IMAGE: 'Image',
  AUDIO: 'Audio',
  VIDEO: 'Video',
  TEXT: 'Text',
};

function toggle<T extends string>(values: T[], item: T) {
  return values.includes(item)
    ? values.filter((value) => value !== item)
    : [...values, item].sort();
}

function count(filters: PinFilters) {
  return (
    filters.categoryIds.length +
    filters.contentKinds.length +
    Number(filters.mine || !!filters.author)
  );
}

function Chip({
  label,
  selected,
  onPress,
  color,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  color?: string;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={color ? label + ' category' : label + ' content'}
      onPress={onPress}
      style={[styles.chip, selected && styles.chosen, !color && styles.kind]}
    >
      {selected ? (
        <Text style={styles.chosenText}>{'\u2713'}</Text>
      ) : (
        color && <View style={[styles.dot, { backgroundColor: color }]} />
      )}
      <Text style={[styles.chipText, selected && styles.chosenText]}>
        {label}
      </Text>
    </Pressable>
  );
}

interface Props {
  categories: ViewerBootstrapQuery['categories'];
  filters: PinFilters;
  onApply: (filters: PinFilters) => void;
}

export function PinFilterButton({ categories, filters, onApply }: Props) {
  const [draft, setDraft] = useState<PinFilters | null>(null);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const active = count(filters);
  const canReset = active > 0 || (draft !== null && count(draft) > 0);

  function close(next: PinFilters) {
    setDraft(null);
    // A chip toggled twice should not cause another request.
    if (JSON.stringify(next) !== JSON.stringify(filters)) onApply(next);
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          active ? `Filter pins, ${active} active` : 'Filter pins'
        }
        onPress={() => {
          Keyboard.dismiss();
          setDraft(filters);
        }}
        style={[styles.trigger, active > 0 && styles.triggerActive]}
      >
        {[4, 13, 7].map((left) => (
          <View key={left} style={styles.track}>
            <View style={[styles.knob, { left }]} />
          </View>
        ))}
        {active > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{active}</Text>
          </View>
        )}
      </Pressable>
      {draft && (
        <Modal
          transparent
          animationType="slide"
          visible
          onRequestClose={() => close(draft)}
        >
          <View style={styles.overlay}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close and apply filters"
              style={StyleSheet.absoluteFill}
              onPress={() => close(draft)}
            />
            <View
              accessibilityViewIsModal
              style={[
                styles.sheet,
                {
                  maxHeight: height - insets.top - 16,
                  paddingBottom: Math.max(insets.bottom, 16),
                },
              ]}
            >
              <View style={styles.heading}>
                <Text accessibilityRole="header" style={type.title}>
                  Filter pins
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close filters"
                  style={styles.close}
                  onPress={() => close(draft)}
                >
                  <Text style={type.title}>{'\u00d7'}</Text>
                </Pressable>
              </View>
              <ScrollView
                style={styles.body}
                contentContainerStyle={styles.sections}
              >
                <View>
                  <Text style={styles.label}>Categories</Text>
                  <View style={styles.chips}>
                    {categories.map(({ id, name, color }) => (
                      <Chip
                        key={id}
                        label={name}
                        color={color}
                        selected={draft.categoryIds.includes(id)}
                        onPress={() =>
                          setDraft({
                            ...draft,
                            categoryIds: toggle(draft.categoryIds, id),
                          })
                        }
                      />
                    ))}
                  </View>
                </View>
                <View>
                  <Text style={styles.label}>Content type</Text>
                  <View style={styles.chips}>
                    {(Object.keys(kinds) as ContentKind[]).map((kind) => (
                      <Chip
                        key={kind}
                        label={kinds[kind]}
                        selected={draft.contentKinds.includes(kind)}
                        onPress={() =>
                          setDraft({
                            ...draft,
                            contentKinds: toggle(draft.contentKinds, kind),
                          })
                        }
                      />
                    ))}
                  </View>
                </View>
                <View style={styles.row}>
                  <Text style={type.label}>My Pins only</Text>
                  <Switch
                    accessibilityLabel="My Pins only"
                    value={draft.mine}
                    onValueChange={(mine) =>
                      setDraft({
                        ...draft,
                        mine,
                        author: mine ? undefined : draft.author,
                      })
                    }
                    trackColor={{ false: colors.border, true: colors.green }}
                    thumbColor={colors.white}
                  />
                </View>
              </ScrollView>
              <View style={styles.actions}>
                <Pressable
                  accessibilityRole="button"
                  disabled={!canReset}
                  onPress={() => close(noFilters)}
                  style={styles.action}
                >
                  <Text style={[type.body, !canReset && styles.disabled]}>
                    Reset filters
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  style={[styles.action, styles.chosen]}
                  onPress={() => close(draft)}
                >
                  <Text style={[type.body, styles.chosenText]}>
                    Apply filters
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    position: 'absolute',
    top: 12,
    right: 16,
    zIndex: 5,
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    elevation: 4,
    shadowColor: colors.ink,
    shadowOpacity: 0.14,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  triggerActive: { borderColor: colors.green },
  track: {
    width: 22,
    height: 1.5,
    backgroundColor: colors.green,
    justifyContent: 'center',
  },
  knob: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: colors.green,
    backgroundColor: colors.white,
  },
  badge: {
    position: 'absolute',
    right: -4,
    top: -4,
    minWidth: 21,
    height: 21,
    borderRadius: 11,
    paddingHorizontal: 4,
    backgroundColor: colors.green,
    borderWidth: 1.5,
    borderColor: colors.white,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeText: { color: colors.white, fontSize: 12, fontWeight: '600' },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(18,40,12,0.32)',
  },
  sheet: {
    backgroundColor: colors.cream,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 14,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  close: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flexGrow: 0 },
  sections: { gap: 20, paddingVertical: 8 },
  label: { ...type.label, marginBottom: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderRadius: 22,
    paddingHorizontal: 13,
    paddingVertical: 8,
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  kind: { flexBasis: '46%', flexGrow: 1, justifyContent: 'center' },
  chipText: { ...type.body, fontSize: 15, flexShrink: 1 },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: colors.white,
  },
  chosen: { backgroundColor: colors.green, borderColor: colors.green },
  chosenText: { color: colors.white },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingTop: 8,
  },
  actions: { flexDirection: 'row', gap: 10, paddingTop: 12 },
  action: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
    borderRadius: 26,
    paddingVertical: 8,
  },
  disabled: { opacity: 0.5 },
});
