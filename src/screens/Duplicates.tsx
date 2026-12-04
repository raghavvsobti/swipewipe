import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FileThumb } from '../components/FileView';
import { GradientButton, tap } from '../components/ui';
import { Viewer } from '../components/Viewer';
import type { Item } from '../media';
import { useMode } from '../mode';
import { findDuplicates } from '../source';
import { useStore } from '../store';
import { colors, formatBytes, formatDate, gradients } from '../theme';

type Group = { items: Item[]; keep: string };

/** Finds exact copies (same bytes), keeps one per group, sends the rest to the trash. */
export function Duplicates({ onBack, openTrash }: { onBack: () => void; openTrash: () => void }) {
  const insets = useSafeAreaInsets();
  const mode = useMode();
  const store = useStore();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [error, setError] = useState('');
  const [view, setView] = useState<{ items: Item[]; index: number } | null>(null);

  const scan = async () => {
    setScanning(true);
    setError('');
    setGroups(null);
    try {
      const found = await findDuplicates(mode, (done, total) => setProgress({ done, total }));
      // Keep the oldest copy by default; it is usually the original.
      setGroups(found.map((items) => ({ items, keep: items[0].id })));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Scan failed');
    } finally {
      setScanning(false);
    }
  };

  const live = useMemo(
    () => (groups ?? []).map((g) => ({ ...g, items: g.items.filter((i) => !store.trashIds.has(i.id)) })).filter((g) => g.items.length > 1),
    [groups, store.trashIds],
  );
  const extras = live.flatMap((g) => g.items.filter((i) => i.id !== g.keep));
  const wasted = extras.reduce((a, i) => a + i.size, 0);

  const wipeExtras = () => {
    if (!extras.length) return;
    store.trashMany(extras);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    openTrash();
  };

  const setKeep = (gi: number, id: string) => {
    tap();
    setGroups((gs) => {
      if (!gs) return gs;
      const target = live.at(gi);
      return gs.map((g) => (target && g.items.at(0)?.id === target.items.at(0)?.id ? { ...g, keep: id } : g));
    });
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <Pressable onPress={() => { tap(); onBack(); }} hitSlop={12} style={styles.back}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Duplicates</Text>
          <Text style={styles.sub}>Exact copies of the same {mode === 'files' ? 'file' : 'photo or video'}</Text>
        </View>
      </View>

      {groups === null ? (
        <View style={styles.center}>
          {scanning ? (
            <>
              <ActivityIndicator color={colors.accent} size="large" />
              <Text style={styles.big}>Comparing files</Text>
              <Text style={styles.sub}>
                {progress.total ? `${progress.done} of ${progress.total} checked` : 'Listing everything first'}
              </Text>
            </>
          ) : (
            <>
              <Text style={{ fontSize: 60 }}>👯</Text>
              <Text style={styles.big}>Find copies</Text>
              <Text style={styles.explain}>
                SwipeWipe compares file sizes, then the bytes inside. Only true copies match, so nothing unique gets touched.
              </Text>
              {!!error && <Text style={styles.error}>{error}</Text>}
              <GradientButton label="Scan now" icon="search" colorsList={gradients.brand} onPress={scan} style={{ marginTop: 24, alignSelf: 'stretch' }} />
            </>
          )}
        </View>
      ) : live.length === 0 ? (
        <View style={styles.center}>
          <Text style={{ fontSize: 60 }}>✨</Text>
          <Text style={styles.big}>No duplicates</Text>
          <Text style={styles.explain}>Every {mode === 'files' ? 'file' : 'photo'} here is one of a kind.</Text>
          <GradientButton label="Scan again" icon="refresh" colorsList={gradients.brand} onPress={scan} style={{ marginTop: 24, alignSelf: 'stretch' }} />
        </View>
      ) : (
        <>
          <Text style={styles.summary}>
            {live.length} groups · {extras.length} extra copies · {formatBytes(wasted)} to free
          </Text>
          <Text style={styles.tip}>Tap a copy to keep it instead. Long-press to preview.</Text>
          <FlatList
            data={live}
            keyExtractor={(g) => g.items.at(0)?.id ?? ''}
            contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 120 }}
            renderItem={({ item: g, index: gi }) => (
              <View style={styles.group}>
                <Text style={styles.groupHead}>
                  {g.items.length} copies · {formatBytes(g.items.at(0)?.size ?? 0)} each
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                  {g.items.map((it, i) => {
                    const keep = it.id === g.keep;
                    return (
                      <Pressable
                        key={it.id}
                        onPress={() => setKeep(gi, it.id)}
                        onLongPress={() => setView({ items: g.items, index: i })}
                        style={[styles.copy, keep ? styles.keep : styles.drop]}
                      >
                        <View style={styles.copyImg}>
                          {mode === 'files' ? (
                            <FileThumb item={it} />
                          ) : (
                            <Image source={{ uri: it.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                          )}
                          <View style={[styles.badge, { backgroundColor: keep ? colors.keep : colors.del }]}>
                            <Text style={styles.badgeText}>{keep ? 'KEEP' : 'WIPE'}</Text>
                          </View>
                        </View>
                        <Text style={styles.copyName} numberOfLines={1}>{it.filename}</Text>
                        <Text style={styles.copyMeta} numberOfLines={1}>{formatDate(it.creationTime)}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            )}
          />
          <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
            <GradientButton
              label={`Send ${extras.length} copies to trash · ${formatBytes(wasted)}`}
              icon="trash"
              colorsList={gradients.del}
              onPress={wipeExtras}
            />
          </View>
        </>
      )}

      <Viewer items={view?.items ?? []} index={view ? view.index : null} onClose={() => setView(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 12, paddingBottom: 8 },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 28, fontWeight: '900' },
  sub: { color: colors.muted, fontSize: 13, fontWeight: '600', marginTop: 4, textAlign: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 },
  big: { color: colors.text, fontSize: 24, fontWeight: '900', marginTop: 14 },
  explain: { color: colors.muted, fontSize: 15, textAlign: 'center', lineHeight: 22, marginTop: 8 },
  error: { color: colors.gold, marginTop: 12, textAlign: 'center' },
  summary: { color: colors.text, fontWeight: '800', fontSize: 15, paddingHorizontal: 16 },
  tip: { color: colors.muted, fontSize: 12, paddingHorizontal: 16, marginTop: 4 },
  group: { backgroundColor: colors.surface, borderRadius: 18, padding: 12, borderWidth: 1, borderColor: colors.border },
  groupHead: { color: colors.muted, fontSize: 12, fontWeight: '700', marginBottom: 10 },
  copy: { width: 120, borderRadius: 14, padding: 4, borderWidth: 2 },
  keep: { borderColor: colors.keep },
  drop: { borderColor: 'rgba(255,46,99,0.5)' },
  copyImg: { width: '100%', height: 110, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.surface2 },
  badge: { position: 'absolute', top: 6, right: 6, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { color: '#07070D', fontSize: 10, fontWeight: '900' },
  copyName: { color: colors.text, fontSize: 11, fontWeight: '700', marginTop: 6, paddingHorizontal: 2 },
  copyMeta: { color: colors.muted, fontSize: 10, paddingHorizontal: 2, marginBottom: 2 },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 14, backgroundColor: 'rgba(7,7,13,0.94)' },
});
