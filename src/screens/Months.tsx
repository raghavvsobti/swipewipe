import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import { useLayout } from '../layout';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tap } from '../components/ui';
import type { MonthStat } from '../media';
import { useMode } from '../mode';
import { scanMonths } from '../source';
import { useStore } from '../store';
import { colors, monthLabel } from '../theme';

const cache: Record<string, MonthStat[] | null> = {};

export function Months({ onBack, onPick }: { onBack: () => void; onPick: (key: string) => void }) {
  const insets = useSafeAreaInsets();
  const { wide, content } = useLayout();
  const cols = wide ? Math.max(2, Math.min(4, Math.floor((content - 56) / 300))) : 1;
  const store = useStore();
  const mode = useMode();
  const [months, setMonths] = useState<MonthStat[] | null>(cache[mode] ?? null);
  const [scanned, setScanned] = useState(0);

  useEffect(() => {
    let alive = true;
    scanMonths(mode, (n) => alive && setScanned(n))
      .then((m) => {
        cache[mode] = m;
        if (alive) setMonths(m);
      })
      .catch(() => alive && setMonths([]));
    return () => {
      alive = false;
    };
  }, [mode]);

  const trashIds = new Set(store.trash.map((t) => t.id));
  const doneCount = (m: MonthStat) => m.ids.reduce((a, id) => a + (store.kept.has(id) || trashIds.has(id) ? 1 : 0), 0);

  return (
    <View style={[styles.root, { paddingTop: insets.top + (wide ? 18 : 8) }]}>
      <View style={[styles.header, wide && { paddingHorizontal: 28 }]}>
        {!wide && (
        <Pressable onPress={() => { tap(); onBack(); }} hitSlop={12} style={styles.back}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        )}
        <View>
          <Text style={styles.title}>By month</Text>
          <Text style={styles.sub}>Clean one month at a time</Text>
        </View>
      </View>

      {!months ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} size="large" />
          <Text style={styles.sub}>Scanning {scanned.toLocaleString()} items</Text>
        </View>
      ) : (
        <FlatList
          data={months}
          key={cols}
          numColumns={cols}
          columnWrapperStyle={cols > 1 ? { gap: 12 } : undefined}
          keyExtractor={(m) => m.key}
          contentContainerStyle={{ padding: wide ? 28 : 16, paddingTop: wide ? 20 : 16, gap: wide ? 12 : 10, paddingBottom: insets.bottom + 24 }}
          renderItem={({ item }) => {
            const done = doneCount(item);
            const pct = item.total ? done / item.total : 0;
            const complete = done >= item.total;
            return (
              <Pressable
                onPress={() => {
                  tap();
                  onPick(item.key);
                }}
                style={({ pressed }) => [styles.row, cols > 1 && { flex: 1, maxWidth: `${100 / cols}%` }, { opacity: pressed ? 0.7 : 1 }]}
              >
                <View style={{ flex: 1 }}>
                  <View style={styles.rowTop}>
                    <Text style={styles.month}>{monthLabel(item.key)}</Text>
                    {complete ? (
                      <Ionicons name="checkmark-circle" size={22} color={colors.keep} />
                    ) : (
                      <Text style={styles.count}>
                        {done}/{item.total}
                      </Text>
                    )}
                  </View>
                  <View style={styles.track}>
                    <LinearGradient
                      colors={complete ? ['#00F5A0', '#00D9F5'] : ['#7B61FF', '#C84BFF']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={[styles.fill, { width: `${Math.max(pct * 100, 2)}%` }]}
                    />
                  </View>
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 12 },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 28, fontWeight: '900' },
  sub: { color: colors.muted, fontSize: 13, fontWeight: '600', marginTop: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  row: { backgroundColor: colors.surface, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: colors.border },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  month: { color: colors.text, fontSize: 17, fontWeight: '800' },
  count: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.surface2, marginTop: 12, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
});
