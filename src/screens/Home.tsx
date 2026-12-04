import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OrganizeSheet, type OrganizePick } from '../components/OrganizeSheet';
import { SwipeCard, type CardHandle, type Dir } from '../components/SwipeCard';
import { Chip, GradientButton, RoundButton, tap } from '../components/ui';
import { Viewer } from '../components/Viewer';
import { loadPage, ML, type Filter, type Item } from '../media';
import { useStore, type Action } from '../store';
import { colors, formatBytes, gradients, monthLabel } from '../theme';

type Props = {
  filter: Filter;
  setFilter: (f: Filter) => void;
  openTrash: () => void;
  openMonths: () => void;
  openLibrary: () => void;
};

const dirFor: Record<Action, Dir> = { trash: 'left', keep: 'right', tag: 'right', album: 'right', fav: 'up' };

export function Home({ filter, setFilter, openTrash, openMonths, openLibrary }: Props) {
  const insets = useSafeAreaInsets();
  const store = useStore();
  const [queue, setQueue] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [entering, setEntering] = useState<{ id: string; dir: Dir } | null>(null);
  const [viewing, setViewing] = useState<Item | null>(null);
  const [organizing, setOrganizing] = useState(false);
  const [moving, setMoving] = useState(false);
  const [toast, setToast] = useState('');
  const page = useRef<{ cursor?: string; hasMore: boolean; busy: boolean; gen: number }>({ hasMore: true, busy: false, gen: 0 });
  const topRef = useRef<CardHandle>(null);
  const swiping = useRef(false);
  const pending = useRef<{ action: Action; cat?: string } | null>(null);

  const excluded = useMemo(() => {
    const s = new Set(store.kept);
    store.trash.forEach((t) => s.add(t.id));
    return s;
  }, [store.kept, store.trash]);
  const excludedRef = useRef(excluded);
  excludedRef.current = excluded;

  const visible = useMemo(() => queue.filter((q) => !excluded.has(q.id) || q.id === entering?.id), [queue, excluded, entering]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const fetchMore = useCallback(async () => {
    const p = page.current;
    if (p.busy || !p.hasMore) return;
    p.busy = true;
    const gen = p.gen;
    try {
      let added: Item[] = [];
      for (let i = 0; i < 20 && added.length < 8 && p.hasMore; i++) {
        const res = await loadPage(filter, p.cursor);
        if (gen !== page.current.gen) return;
        p.cursor = res.cursor;
        p.hasMore = res.hasMore && !!res.cursor;
        added = added.concat(res.items.filter((it) => !excludedRef.current.has(it.id)));
      }
      setQueue((q) => {
        const ids = new Set(q.map((x) => x.id));
        return q.concat(added.filter((a) => !ids.has(a.id)));
      });
    } catch {
      p.hasMore = false;
    } finally {
      if (gen === page.current.gen) {
        p.busy = false;
        setLoading(false);
      }
    }
  }, [filter]);

  useEffect(() => {
    if (!store.ready) return;
    page.current = { hasMore: true, busy: false, gen: page.current.gen + 1, cursor: undefined };
    setQueue([]);
    setLoading(true);
    fetchMore();
  }, [filter, fetchMore, store.ready]);

  useEffect(() => {
    if (store.ready && visible.length < 6) fetchMore();
  }, [visible.length, fetchMore, store.ready]);

  const onSwiped = useCallback(
    (item: Item, dir: Dir) => {
      swiping.current = false;
      const p = pending.current;
      pending.current = null;
      const action: Action = p?.action ?? (dir === 'left' ? 'trash' : dir === 'up' ? 'fav' : 'keep');
      if (action === 'trash') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      else if (action === 'fav') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      store.apply(item, action, p?.cat);
      setEntering(null);
      setQueue((q) => q.filter((x) => x.id !== item.id));
    },
    [store],
  );

  const doSwipe = (dir: Dir, action?: { action: Action; cat?: string }) => {
    if (swiping.current || !visible.length) return;
    swiping.current = true;
    pending.current = action ?? null;
    topRef.current?.swipe(dir);
    setTimeout(() => (swiping.current = false), 600);
  };

  const doUndo = () => {
    const last = store.undo();
    if (!last) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setEntering({ id: last.item.id, dir: dirFor[last.action] });
    setQueue((q) => [last.item, ...q.filter((x) => x.id !== last.item.id)]);
  };

  const onOrganize = async (p: OrganizePick) => {
    const item = visible[0];
    if (!item) return;
    if (p.type === 'fav') {
      setOrganizing(false);
      doSwipe('up');
      return;
    }
    if (p.type === 'tag') {
      setOrganizing(false);
      setToast(`Added to ${p.cat}`);
      doSwipe('right', { action: 'tag', cat: p.cat });
      return;
    }
    setMoving(true);
    try {
      let ok = false;
      let name = '';
      if (p.type === 'album') {
        ok = await ML.addAssetsToAlbumAsync([item.id], p.album, false);
        name = p.album.title;
      } else {
        const existing = await ML.getAlbumAsync(p.name).catch(() => null);
        if (existing) ok = await ML.addAssetsToAlbumAsync([item.id], existing, false);
        else ok = !!(await ML.createAlbumAsync(p.name, item.id, false));
        name = p.name;
      }
      setMoving(false);
      setOrganizing(false);
      if (ok) {
        setToast(`Moved to ${name}`);
        doSwipe('right', { action: 'album' });
      } else {
        setToast('Move cancelled');
      }
    } catch {
      setMoving(false);
      setOrganizing(false);
      setToast('Could not move this file');
    }
  };

  const filters: { f: Filter; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { f: { kind: 'recent' }, label: 'Recent', icon: 'time-outline' },
    { f: { kind: 'oldest' }, label: 'Oldest', icon: 'hourglass-outline' },
    { f: { kind: 'screenshots' }, label: 'Screenshots', icon: 'phone-portrait-outline' },
    { f: { kind: 'videos' }, label: 'Videos', icon: 'videocam-outline' },
  ];

  const top3 = visible.slice(0, 3);
  const trashBytes = store.trash.reduce((a, t) => a + (t.size || 0), 0);

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.logo}>
            Swipe<Text style={{ color: colors.del }}>Wipe</Text>
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            {formatBytes(store.stats.freedBytes)} freed · {store.stats.deletedCount} wiped · {store.stats.keptCount} kept
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <RoundButton icon="albums-outline" size={46} color={colors.gold} onPress={() => { tap(); openLibrary(); }} badge={store.favorites.length} badgeColor={colors.gold} />
          <RoundButton icon="trash-outline" size={46} color={colors.del} onPress={() => { tap(); openTrash(); }} badge={store.trash.length} />
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={{ flexGrow: 0 }}>
        {filters.map(({ f, label, icon }) => (
          <Chip key={label} label={label} icon={icon} active={filter.kind === f.kind} onPress={() => setFilter(f)} />
        ))}
        <Chip
          label={filter.kind === 'month' ? monthLabel(filter.key) : 'By month'}
          icon="calendar-outline"
          active={filter.kind === 'month'}
          onPress={openMonths}
        />
      </ScrollView>

      <View style={styles.deck}>
        {loading && !top3.length ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.accent} size="large" />
            <Text style={styles.emptySub}>Loading your gallery</Text>
          </View>
        ) : !top3.length ? (
          <View style={styles.center}>
            <Text style={styles.emptyEmoji}>✨</Text>
            <Text style={styles.emptyTitle}>All clean here</Text>
            <Text style={styles.emptySub}>
              {store.trash.length
                ? `${store.trash.length} items wait in the trash. Empty it to free ${formatBytes(trashBytes)}.`
                : 'Pick another filter or month to keep going.'}
            </Text>
            {store.trash.length > 0 && (
              <GradientButton label="Review trash" icon="trash" colorsList={gradients.del} onPress={openTrash} style={{ marginTop: 20 }} />
            )}
          </View>
        ) : (
          [...top3].reverse().map((item) => {
            const depth = top3.indexOf(item);
            return (
              <SwipeCard
                key={item.id}
                item={item}
                depth={depth}
                enterFrom={entering?.id === item.id ? entering.dir : null}
                onSwiped={onSwiped}
                onOpen={setViewing}
                ref={depth === 0 ? topRef : undefined}
              />
            );
          })
        )}
        {!!toast && (
          <View style={styles.toast} pointerEvents="none">
            <Text style={styles.toastText}>{toast}</Text>
          </View>
        )}
      </View>

      <View style={styles.actions}>
        <RoundButton icon="arrow-undo" size={46} color={colors.keep2} disabled={!store.canUndo} onPress={doUndo} />
        <RoundButton icon="close" size={70} color={colors.del} disabled={!top3.length} onPress={() => doSwipe('left')} />
        <RoundButton icon="star" size={54} color={colors.gold} disabled={!top3.length} onPress={() => doSwipe('up')} />
        <RoundButton icon="heart" size={70} color={colors.keep} disabled={!top3.length} onPress={() => doSwipe('right')} />
        <RoundButton icon="folder-open" size={46} color={colors.accent} disabled={!top3.length} onPress={() => { tap(); setOrganizing(true); }} />
      </View>
      <Text style={styles.hint}>← wipe · ↑ favorite · keep →</Text>

      <Viewer item={viewing} onClose={() => setViewing(null)} />
      <OrganizeSheet visible={organizing} busy={moving} onClose={() => !moving && setOrganizing(false)} onPick={onOrganize} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: 12 },
  logo: { color: colors.text, fontSize: 30, fontWeight: '900', letterSpacing: -1 },
  sub: { color: colors.muted, fontSize: 12, fontWeight: '600', marginTop: 2 },
  chips: { gap: 8, paddingHorizontal: 20, paddingVertical: 14 },
  deck: { flex: 1, marginHorizontal: 16, marginBottom: 18 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 30 },
  emptyEmoji: { fontSize: 64 },
  emptyTitle: { color: colors.text, fontSize: 26, fontWeight: '900', marginTop: 12 },
  emptySub: { color: colors.muted, fontSize: 15, textAlign: 'center', marginTop: 8, lineHeight: 22 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  hint: { color: colors.muted, fontSize: 11, textAlign: 'center', marginTop: 12, fontWeight: '600' },
  toast: {
    position: 'absolute',
    top: 16,
    alignSelf: 'center',
    zIndex: 50,
    backgroundColor: 'rgba(21,21,34,0.95)',
    borderColor: colors.border,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  toastText: { color: colors.text, fontWeight: '700', fontSize: 13 },
});
