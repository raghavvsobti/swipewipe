import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '../haptics';
import React, { useState } from 'react';
import { useLayout } from '../layout';
import { IS_DESKTOP } from '../platform';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Celebration } from '../components/Celebration';
import { GradientButton, tap } from '../components/ui';
import { Viewer } from '../components/Viewer';
import { PhotoGrid } from '../components/PhotoGrid';
import { SelectionBar, SelectionHeader } from '../components/SelectionBar';
import type { Item } from '../media';
import { useMode } from '../mode';
import { removeItems } from '../source';
import { useStore } from '../store';
import { colors, formatBytes, gradients } from '../theme';

export function Trash({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  const store = useStore();
  const mode = useMode();
  const [busy, setBusy] = useState(false);
  const [freed, setFreed] = useState<{ bytes: number; count: number } | null>(null);
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const total = store.trash.reduce((a, t) => a + (t.size || 0), 0);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const selecting = selected.size > 0;

  const empty = async (only?: Item[]) => {
    const items: Item[] = only ?? [...store.trash];
    if (!items.length) return;
    setBusy(true);
    setMsg('');
    setSelected(new Set());
    const gone = await removeItems(mode, items).catch(() => [] as Item[]);
    setBusy(false);
    if (gone.length) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      store.onDeleted(gone);
      setFreed({ bytes: gone.reduce((a, i) => a + (i.size || 0), 0), count: gone.length });
      if (gone.length < items.length) setMsg(`${items.length - gone.length} stayed in the trash.`);
    } else {
      setMsg(mode === 'apps' ? 'Nothing uninstalled. Your apps stay in the trash.' : 'Delete cancelled. Your items stay in the trash.');
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + (wide ? 18 : 8) }]}>
      {selecting ? (
        <SelectionHeader
          count={selected.size}
          total={store.trash.length}
          onAll={() => setSelected(selected.size === store.trash.length ? new Set() : new Set(store.trash.map((i) => i.id)))}
          onClear={() => setSelected(new Set())}
        />
      ) : (
      <View style={[styles.header, wide && styles.headerWide]}>
        {!wide && (
        <Pressable onPress={() => { tap(); onBack(); }} hitSlop={12} style={styles.back}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        )}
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
      )}

      {store.trash.length === 0 ? (
        <View style={styles.center}>
          <Text style={{ fontSize: 60 }}>🧺</Text>
          <Text style={styles.emptyTitle}>Trash is empty</Text>
          <Text style={styles.emptySub}>Swipe left on photos you want gone. They land here first.</Text>
        </View>
      ) : (
        <>
          {!selecting && <Text style={[styles.tip, wide && { paddingHorizontal: 28 }]}>{IS_DESKTOP ? 'Click to preview. Hold the mouse on one to select.' : 'Tap to preview · long-press to select'}</Text>}
          <PhotoGrid
            items={store.trash}
            selected={selected}
            onSelect={setSelected}
            onOpen={setOpen}
            bottomPad={140}
          />
          {selecting ? (
            <SelectionBar
              actions={[
                {
                  label: 'Restore',
                  icon: 'arrow-undo',
                  color: colors.keep,
                  onPress: () => {
                    store.restoreMany([...selected]);
                    setSelected(new Set());
                  },
                },
                {
                  label: `Delete ${selected.size}`,
                  icon: 'flame',
                  color: colors.del,
                  onPress: () => empty(store.trash.filter((i) => selected.has(i.id))),
                },
              ]}
            />
          ) : (
          <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }, wide && styles.footerWide]}>
            {!!msg && <Text style={styles.msg}>{msg}</Text>}
            <GradientButton
              label={busy ? (mode === 'apps' ? 'Uninstalling…' : 'Deleting…') : `${mode === 'apps' ? 'Uninstall' : 'Delete'} ${store.trash.length} · ${formatBytes(total)}`}
              icon="flame"
              colorsList={gradients.del}
              onPress={() => empty()}
              disabled={busy}
            />
          </View>
          )}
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
  headerWide: { paddingHorizontal: 28, paddingBottom: 14 },
  footerWide: { backgroundColor: 'transparent', paddingBottom: 24 },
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
