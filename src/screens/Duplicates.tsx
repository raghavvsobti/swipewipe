import { IS_DESKTOP, IS_IOS } from '../platform';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '../haptics';
import { Image } from 'expo-image';
import React, { useMemo, useState } from 'react';
import { dialogBox, dialogWrap, useLayout } from '../layout';
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FileThumb } from '../components/FileView';
import { VideoThumb } from '../components/VideoThumb';
import { AudioThumb } from '../components/AudioView';
import { GradientButton, tap } from '../components/ui';
import { Viewer } from '../components/Viewer';
import type { Item } from '../media';
import { useMode } from '../mode';
import { findDuplicates, findSimilar } from '../source';
import { useStore } from '../store';
import { colors, formatBytes, formatDate, gradients } from '../theme';

type Group = { items: Item[] };

/** Finds exact copies (same bytes), keeps one per group, sends the rest to the trash. */
export function Duplicates({ onBack, openTrash }: { onBack: () => void; openTrash: () => void }) {
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  const mode = useMode();
  const store = useStore();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [error, setError] = useState('');
  const [view, setView] = useState<{ items: Item[]; index: number } | null>(null);
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [note, setNote] = useState('');
  // Photos get a second finder: look-alikes (bursts and retakes), not only byte-equal copies.
  // iPhone apps cannot read photo bytes, so there only look-alikes run.
  const [kind, setKind] = useState<'exact' | 'similar'>(IS_IOS ? 'similar' : 'exact');
  const similar = kind === 'similar' && mode === 'photos';

  const scan = async (max = 0) => {
    setScanning(true);
    setError('');
    setGroups(null);
    try {
      setProgress({ done: 0, total: 0 });
      const onProg = (done: number, total: number) => setProgress({ done, total });
      const found = similar ? await findSimilar(max, onProg) : await findDuplicates(mode, onProg);
      // Mark every copy but the oldest; the oldest is usually the original.
      setGroups(found.map((items) => ({ items })));
      setMarked(new Set(found.flatMap((g) => g.slice(1).map((i) => i.id))));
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
  const extras = live.flatMap((g) => g.items.filter((i) => marked.has(i.id)));
  const wasted = extras.reduce((a, i) => a + i.size, 0);
  const allExtras = live.flatMap((g) => g.items.slice(1).map((i) => i.id));

  const wipeExtras = () => {
    if (!extras.length) return;
    store.trashMany(extras);
    setConfirm(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    openTrash();
  };

  const toggle = (g: Group, id: string) => {
    tap();
    const n = new Set(marked);
    if (n.has(id)) n.delete(id);
    else {
      // Never let a whole group go: one copy always stays.
      const left = g.items.filter((i) => i.id !== id && !n.has(i.id));
      if (!left.length) {
        setNote('Keep at least one in each group.');
        return;
      }
      n.add(id);
    }
    setNote('');
    setMarked(n);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + (wide ? 18 : 8) }]}>
      <View style={[styles.header, wide && { paddingHorizontal: 28 }]}>
        {!wide && (
        <Pressable onPress={() => { tap(); onBack(); }} hitSlop={12} style={styles.back}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{similar ? 'Look-alikes' : 'Duplicates'}</Text>
          <Text style={styles.sub}>
            {similar ? 'Bursts and retakes of the same moment' : `Exact copies of the same ${mode === 'files' ? 'file' : 'photo or video'}`}
          </Text>
        </View>
      </View>

      {groups === null ? (
        <View style={[styles.center, wide && styles.centerWide]}>
          {scanning ? (
            <>
              <ActivityIndicator color={colors.accent} size="large" />
              <Text style={styles.big}>{similar ? 'Comparing how photos look' : 'Comparing files'}</Text>
              <Text style={styles.sub}>
                {progress.total ? `${progress.done} of ${progress.total} checked` : 'Listing everything first'}
              </Text>
            </>
          ) : (
            <>
              {mode === 'photos' && !IS_IOS && (
                <View style={styles.seg}>
                  {(['exact', 'similar'] as const).map((k) => (
                    <Pressable key={k} onPress={() => { tap(); setKind(k); setError(''); }} style={[styles.segBtn, kind === k && styles.segOn]}>
                      <Text style={[styles.segText, kind === k && { color: '#07070D' }]}>{k === 'exact' ? 'Exact copies' : 'Look-alikes'}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
              <Text style={{ fontSize: 60 }}>{similar ? '📸' : '👯'}</Text>
              <Text style={styles.big}>{similar ? 'Find look-alikes' : 'Find copies'}</Text>
              <Text style={styles.explain}>
                {similar
                  ? 'You took 6 shots to get one good one. SwipeWipe groups photos shot within minutes of each other when they look alike, and puts the sharpest-looking file first. You choose what goes.'
                  : 'SwipeWipe compares file sizes, then the bytes inside. Only true copies match, so nothing unique gets touched.'}
              </Text>
              {!!error && <Text style={styles.error}>{error}</Text>}
              {similar ? (
                <>
                  <GradientButton label="Scan newest 2,000 photos" icon="flash" colorsList={gradients.brand} onPress={() => scan(2000)} style={{ marginTop: 24, alignSelf: 'stretch' }} />
                  <Pressable onPress={() => { tap(); scan(0); }} hitSlop={8} style={{ marginTop: 16 }}>
                    <Text style={styles.selAll}>Scan every photo (slower)</Text>
                  </Pressable>
                </>
              ) : (
                <GradientButton label="Scan now" icon="search" colorsList={gradients.brand} onPress={() => scan()} style={{ marginTop: 24, alignSelf: 'stretch' }} />
              )}
            </>
          )}
        </View>
      ) : live.length === 0 ? (
        <View style={styles.center}>
          <Text style={{ fontSize: 60 }}>✨</Text>
          <Text style={styles.big}>{similar ? 'No look-alikes' : 'No duplicates'}</Text>
          <Text style={styles.explain}>Every {mode === 'files' ? 'file' : 'photo'} here is one of a kind.</Text>
          <GradientButton label="Back to scan options" icon="refresh" colorsList={gradients.brand} onPress={() => setGroups(null)} style={{ marginTop: 24, alignSelf: 'stretch' }} />
        </View>
      ) : (
        <>
          <Text style={[styles.summary, wide && { paddingHorizontal: 28 }]}>
            {live.length} groups · {extras.length} {similar ? 'extra shots' : 'extra copies'}{wasted > 0 ? ` · ${formatBytes(wasted)} to free` : ''}
          </Text>
          <View style={[styles.selRow, wide && { paddingRight: 28 }]}>
            <Text style={[styles.tip, wide && { paddingHorizontal: 28 }]}>{IS_DESKTOP ? 'Click to mark or unmark. Hold to preview.' : 'Tap to mark or unmark. Long-press to preview.'}</Text>
            <Pressable
              onPress={() => {
                tap();
                setMarked(marked.size ? new Set() : new Set(allExtras));
              }}
              hitSlop={8}
            >
              <Text style={styles.selAll}>{marked.size ? 'Unmark all' : 'Mark all extras'}</Text>
            </Pressable>
          </View>
          {!!note && <Text style={styles.note}>{note}</Text>}
          <FlatList
            data={live}
            keyExtractor={(g) => g.items.at(0)?.id ?? ''}
            contentContainerStyle={{ padding: wide ? 28 : 16, paddingTop: 16, gap: 12, paddingBottom: insets.bottom + 120 }}
            extraData={marked}
            renderItem={({ item: g }) => (
              <View style={styles.group}>
                <Text style={styles.groupHead}>
                  {similar
                    ? `${g.items.length} look-alikes · ${formatDate(g.items.at(0)?.creationTime ?? 0)} · biggest first`
                    : `${g.items.length} copies · ${formatBytes(g.items.at(0)?.size ?? 0)} each`}
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                  {g.items.map((it, i) => {
                    const keep = !marked.has(it.id);
                    return (
                      <Pressable
                        key={it.id}
                        onPress={() => toggle(g, it.id)}
                        onLongPress={() => setView({ items: g.items, index: i })}
                        style={[styles.copy, wide && { width: 168 }, keep ? styles.keep : styles.drop]}
                      >
                        <View style={[styles.copyImg, wide && { height: 150 }]}>
                          {mode === 'audio' ? (
                            <AudioThumb item={it} />
                          ) : mode === 'files' ? (
                            <FileThumb item={it} />
                          ) : it.isVideo ? (
                            <VideoThumb item={it} size={256} />
                          ) : (
                            <Image source={{ uri: it.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                          )}
                          <View style={[styles.badge, { backgroundColor: keep ? colors.keep : colors.del }]}>
                            <Text style={styles.badgeText}>{keep ? 'KEEP' : 'WIPE'}</Text>
                          </View>
                        </View>
                        <Text style={styles.copyName} numberOfLines={1}>{it.filename}</Text>
                        <Text style={styles.copyMeta} numberOfLines={1}>{similar ? [it.size ? formatBytes(it.size) : '', it.width ? `${it.width}×${it.height}` : ''].filter(Boolean).join(' · ') : formatDate(it.creationTime)}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            )}
          />
          <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }, wide && { backgroundColor: 'transparent', paddingBottom: 24 }]}>
            <GradientButton
              label={extras.length ? `Review ${extras.length} marked · ${formatBytes(wasted)}` : 'Nothing marked'}
              icon="checkmark-done"
              colorsList={gradients.del}
              disabled={!extras.length}
              onPress={() => setConfirm(true)}
            />
          </View>
        </>
      )}

      <Modal visible={confirm} transparent animationType="fade" onRequestClose={() => setConfirm(false)} statusBarTranslucent supportedOrientations={['portrait', 'landscape']}>
        <Pressable style={styles.scrim} onPress={() => setConfirm(false)} />
        <View style={[styles.sheetWrap, wide && dialogWrap]} pointerEvents="box-none">
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }, wide && dialogBox]}>
            <Text style={styles.sheetTitle}>Send {extras.length} {similar ? 'photos' : 'copies'} to trash?</Text>
            <Text style={styles.sheetSub}>
              Frees {formatBytes(wasted)}. Each group keeps at least one. You can still restore them from the trash.
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 12 }}>
              {extras.slice(0, 40).map((it) => (
                <View key={it.id} style={styles.mini}>
                  {mode === 'audio' ? (
                    <AudioThumb item={it} />
                  ) : mode === 'files' ? (
                    <FileThumb item={it} />
                  ) : it.isVideo ? (
                    <VideoThumb item={it} size={160} />
                  ) : (
                    <Image source={{ uri: it.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  )}
                </View>
              ))}
              {extras.length > 40 && (
                <View style={[styles.mini, { alignItems: 'center', justifyContent: 'center' }]}>
                  <Text style={styles.more}>+{extras.length - 40}</Text>
                </View>
              )}
            </ScrollView>
            <GradientButton label="Send to trash" icon="trash" colorsList={gradients.del} onPress={wipeExtras} />
            <Pressable onPress={() => setConfirm(false)} style={styles.cancel}>
              <Text style={styles.cancelText}>Go back and check</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Viewer items={view?.items ?? []} index={view ? view.index : null} onClose={() => setView(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  seg: { flexDirection: 'row', alignSelf: 'stretch', padding: 4, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginBottom: 28 },
  segBtn: { flex: 1, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.accent },
  segText: { color: colors.muted, fontWeight: '800', fontSize: 14 },
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 12, paddingBottom: 8 },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 28, fontWeight: '900' },
  sub: { color: colors.muted, fontSize: 13, fontWeight: '600', marginTop: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 },
  // Large screens: the scan card stays a readable column in the middle.
  centerWide: { width: '100%', maxWidth: 480, alignSelf: 'center' },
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
  selRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 16 },
  selAll: { color: colors.accent, fontWeight: '800', fontSize: 13 },
  note: { color: colors.gold, fontSize: 12, paddingHorizontal: 16, marginTop: 4 },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.bg2,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sheetTitle: { color: colors.text, fontSize: 20, fontWeight: '900' },
  sheetSub: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 6 },
  mini: { width: 64, height: 64, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.surface2 },
  more: { color: colors.text, fontWeight: '800' },
  cancel: { height: 48, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  cancelText: { color: colors.text, fontWeight: '800' },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 14, backgroundColor: 'rgba(7,7,13,0.94)' },
});
