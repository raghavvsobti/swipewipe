import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { useLayout } from '../layout';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme';
import { tap } from './ui';

export type BarAction = { label: string; icon: keyof typeof Ionicons.glyphMap; color?: string; onPress: () => void };

/** Header strip and bottom action bar shown while items are selected. */
export function SelectionHeader({
  count,
  total,
  onAll,
  onClear,
}: {
  count: number;
  total: number;
  onAll: () => void;
  onClear: () => void;
}) {
  const { wide } = useLayout();
  return (
    <View style={[styles.header, wide && { paddingHorizontal: 28 }]}>
      <Pressable onPress={() => { tap(); onClear(); }} hitSlop={10} style={styles.iconBtn}>
        <Ionicons name="close" size={22} color={colors.text} />
      </Pressable>
      <Text style={styles.count}>{count} selected</Text>
      <Pressable onPress={() => { tap(); onAll(); }} hitSlop={10}>
        <Text style={styles.all}>{count === total ? 'Select none' : 'Select all'}</Text>
      </Pressable>
    </View>
  );
}

export function SelectionBar({ actions }: { actions: BarAction[] }) {
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  return (
    <View style={wide ? [styles.float, { bottom: insets.bottom + 20 }] : undefined} pointerEvents="box-none">
    <View style={wide ? styles.pill : [styles.bar, { paddingBottom: insets.bottom + 10 }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={wide ? styles.pillInner : styles.barInner}>
        {actions.map((a) => (
          <Pressable
            key={a.label}
            onPress={() => {
              tap();
              a.onPress();
            }}
            style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}
          >
            <Ionicons name={a.icon} size={22} color={a.color ?? colors.text} />
            <Text style={[styles.actionText, a.color ? { color: a.color } : null]}>{a.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  count: { flex: 1, color: colors.text, fontSize: 18, fontWeight: '900' },
  all: { color: colors.accent, fontWeight: '800', fontSize: 14 },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(14,14,24,0.97)',
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingTop: 10,
  },
  float: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pill: { maxWidth: '92%', borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: 'rgba(21,21,34,0.98)', paddingVertical: 8 },
  pillInner: { paddingHorizontal: 10, gap: 4 },
  barInner: { paddingHorizontal: 12, gap: 4, minWidth: '100%', justifyContent: 'space-around' },
  action: { alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 4, minWidth: 64 },
  actionText: { color: colors.text, fontSize: 11, fontWeight: '700' },
});
