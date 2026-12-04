import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Celebration } from '../components/Celebration';
import { GradientButton, tap } from '../components/ui';
import { Viewer } from '../components/Viewer';
import { deleteItems, type Item } from '../media';
import { useStore } from '../store';
import { colors, formatBytes, gradients } from '../theme';

export function Trash({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const store = useStore();
  const [busy, setBusy] = useState(false);
  const [freed, setFreed] = useState<{ bytes: number; count: number } | null>(null);
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const gap = 6;
  const cell = (width - 32 - gap * 2) / 3;
  const total = store.trash.reduce((a, t) => a + (t.size || 0), 0);

  const empty = async () => {
    if (!store.trash.length) return;
    setBusy(true);
    setMsg('');
    const items: Item[] = [...store.trash];
    const ok = await deleteItems(items.map((i) => i.id));
    setBusy(false);
    if (ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      store.onDeleted(items);
      setFreed({ bytes: items.reduce((a, i) => a + (i.size || 0), 0), count: items.length });
    } else {
      setMsg('Delete cancelled. Your items stay in the trash.');
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <Pressable onPress={() => { tap(); onBack(); }} hitSlop={12} style={styles.back}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Trash</Text>
          <Text style={styles.sub}>
            {store.trash.length} items · {formatBytes(total)}
          </Text>
        </View>
        {store.trash.length > 0 && (
          <Pressable onPress={() => { tap(); store.clearTrash(); }} hitSlop={10}>
            <Text style={styles.restoreAll}>Restore all</Text>
          </Pressable>
        )}
      </View>

      {store.trash.length === 0 ? (
        <View style={styles.center}>
          <Text style={{ fontSize: 60 }}>🧺</Text>
          <Text style={styles.emptyTitle}>Trash is empty</Text>
          <Text style={styles.emptySub}>Swipe left on photos you want gone. They land here first.</Text>
        </View>
      ) : (
        <>
          <Text style={styles.tip}>Tap a photo to preview or restore it</Text>
          <FlatList
            data={store.trash}
            keyExtractor={(i) => i.id}
            numColumns={3}
            columnWrapperStyle={{ gap }}
            contentContainerStyle={{ paddingHorizontal: 16, gap, paddingBottom: 140 }}
            renderItem={({ item, index }) => (
              <Pressable
                onPress={() => setOpen(index)}
                style={({ pressed }) => [styles.cell, { width: cell, height: cell, opacity: pressed ? 0.6 : 1 }]}
              >
                <Image source={{ uri: item.uri }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={item.id} />
                <View style={styles.cellTag}>
                  <Text style={styles.cellText}>{formatBytes(item.size)}</Text>
                </View>
                {item.isVideo && <Ionicons name="play-circle" size={22} color="#fff" style={styles.play} />}
              </Pressable>
            )}
          />
          <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
            {!!msg && <Text style={styles.msg}>{msg}</Text>}
            <GradientButton
              label={busy ? 'Deleting…' : `Delete ${store.trash.length} · ${formatBytes(total)}`}
              icon="flame"
              colorsList={gradients.del}
              onPress={empty}
              disabled={busy}
            />
          </View>
        </>
      )}

      <Viewer
        items={store.trash}
        index={open}
        onClose={() => setOpen(null)}
        actions={[
          {
            label: 'Restore',
            icon: 'arrow-undo',
            color: colors.keep,
            onPress: (it) => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              if (store.trash.length <= 1) setOpen(null);
              store.restore(it.id);
            },
          },
        ]}
      />

      {freed && <Celebration bytes={freed.bytes} count={freed.count} onDone={() => { setFreed(null); onBack(); }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 28, fontWeight: '900' },
  sub: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  restoreAll: { color: colors.keep, fontWeight: '800', fontSize: 14 },
  tip: { color: colors.muted, fontSize: 12, paddingHorizontal: 16, paddingBottom: 10 },
  cell: { borderRadius: 14, overflow: 'hidden', backgroundColor: colors.surface },
  cellTag: { position: 'absolute', bottom: 6, left: 6, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2 },
  cellText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  play: { position: 'absolute', top: 6, right: 6 },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 16, backgroundColor: 'rgba(7,7,13,0.92)' },
  msg: { color: colors.gold, textAlign: 'center', marginBottom: 10, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 },
  emptyTitle: { color: colors.text, fontSize: 24, fontWeight: '900', marginTop: 12 },
  emptySub: { color: colors.muted, fontSize: 15, textAlign: 'center', marginTop: 8, lineHeight: 22 },
});
