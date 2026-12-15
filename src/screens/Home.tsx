import { IS_DESKTOP } from '../platform';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '../haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DetailPanel } from '../components/DetailPanel';
import { MODES } from '../components/ModeSwitch';
import { PANEL_W, useLayout } from '../layout';
import { OrganizeSheet, type OrganizePick } from '../components/OrganizeSheet';
import { PhotoGrid } from '../components/PhotoGrid';
import { Sand, type SandHandle } from '../components/Sand';
import { SelectionBar } from '../components/SelectionBar';
import { SkiaLogo } from '../components/SkiaLogo';
import { useMotion } from '../motion';
import { SwipeCard, type CardHandle, type Dir } from '../components/SwipeCard';
import { Chip, GradientButton, RoundButton, tap } from '../components/ui';
import { Viewer } from '../components/Viewer';
import { describeError, getAlbumTitles, randomMoment, shareItem, type Filter, type Item } from '../media';
import { useMode, type Mode } from '../mode';
import { useConfig } from '../config';
import { StreakChip } from '../components/Streak';
import { ModeSwitch } from '../components/ModeSwitch';
import { countAll, filtersFor, folderOf, loadPage, moveTo, openExternal, removeItems } from '../source';
import { FAV_LIST, useStore, type Action, type Dest } from '../store';
import { colors, formatBytes, gradients, monthKey, monthLabel } from '../theme';

type Props = {
  filter: Filter;
  setFilter: (f: Filter) => void;
  openTrash: () => void;
  openMonths: () => void;
  openLibrary: () => void;
  openDupes: () => void;
  openProgress: () => void;
  openSettings: () => void;
  setMode: (m: Mode) => void;
};


function ToolPill({
  icon,
  label,
  color,
  onPress,
  badge,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color: string;
  onPress: () => void;
  badge?: number;
}) {
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [styles.pill, { borderColor: color, opacity: pressed ? 0.7 : 1 }]}
    >
      <Ionicons name={icon} size={17} color={color} />
      <Text style={styles.pillText} numberOfLines={1}>
        {label}
      </Text>
      {!!badge && (
        <View style={[styles.pillBadge, { backgroundColor: color }]}>
          <Text style={styles.pillBadgeText}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      )}
    </Pressable>
  );
}

const dirFor: Record<Action, Dir> = { trash: 'left', keep: 'right', tag: 'right', album: 'right', fav: 'up' };

export function Home({ filter, setFilter, openTrash, openMonths, openLibrary, openDupes, openProgress, openSettings, setMode }: Props) {
  const mode = useMode();
  const { config } = useConfig();
  const insets = useSafeAreaInsets();
  const { wide, xl, content } = useLayout();
  // The deck stops growing at 1100 and sits in the middle of whatever is left.
  const gutter = Math.max(28, (content - (xl ? PANEL_W : 0) - 1100) / 2);
  const store = useStore();
  const [queue, setQueue] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [entering, setEntering] = useState<{ id: string; dir: Dir } | null>(null);
  const [viewIndex, setViewIndex] = useState<number | null>(null);
  const [organizing, setOrganizing] = useState(false);
  const [moving, setMoving] = useState(false);
  const [toast, setToast] = useState('');
  const [flushing, setFlushing] = useState(false);
  // Grid view: the same queue as the deck, with long-press multi-select.
  const [view, setView] = useState<'deck' | 'grid'>('deck');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOrg, setBulkOrg] = useState(false);
  const [orgItem, setOrgItem] = useState<Item | null>(null);
  const [offset, setOffset] = useState(0);
  const page = useRef<{ cursor?: string; hasMore: boolean; busy: boolean; gen: number }>({ hasMore: true, busy: false, gen: 0 });
  const topRef = useRef<CardHandle>(null);
  const sandRef = useRef<SandHandle>(null);
  const swiping = useRef(false);
  const pending = useRef<{ action: Action; cats?: string[] } | null>(null);
  // Swipe down: the last album or lists picked in Organize, if they still exist.
  const downDest = useMemo((): Dest | null => {
    const d = store.lastDest;
    if (!config.swipeDownSave || !d || mode === 'phone') return null;
    if (d.type === 'album') return mode === 'apps' ? null : d;
    const cats = d.cats.filter((c) => store.categories.includes(c));
    return cats.length ? { type: 'cats', cats } : null;
  }, [store.lastDest, store.categories, config.swipeDownSave, mode]);
  const downLabel = downDest ? (downDest.type === 'album' ? downDest.title : downDest.cats.join(', ')) : undefined;
  const downRef = useRef(downDest);
  downRef.current = downDest;
  const [titles, setTitles] = useState<Record<string, string>>({});

  useEffect(() => {
    getAlbumTitles().then(setTitles);
  }, []);

  // Reviewed meter: how much of this mode's library has a decision.
  const [total, setTotal] = useState(0);
  useEffect(() => {
    let live = true;
    countAll(mode).then((n) => live && setTotal(n)).catch(() => {});
    return () => {
      live = false;
    };
  }, [mode, store.stats.deletedCount]);
  const reviewedCount = Math.min(total, store.kept.size + store.trash.length);
  const pct = total ? Math.floor((reviewedCount / total) * 100) : 0;

  // Rethink: walk back through kept items. Only the trash and what you just re-decided are hidden.
  const rethink = filter.kind === 'rethink';
  const rethinkCat = filter.kind === 'rethink' ? filter.cat : undefined;
  const [reviewed, setReviewed] = useState<Set<string>>(new Set());
  useEffect(() => setReviewed(new Set()), [filter]);
  const listsRef = useRef({ favorites: store.favorites, tagged: store.tagged });
  listsRef.current = { favorites: store.favorites, tagged: store.tagged };
  const filterRef = useRef(filter);
  filterRef.current = filter;
  const keptRef = useRef(store.kept);
  keptRef.current = store.kept;

  const excluded = useMemo(() => {
    const s = new Set(rethink ? reviewed : store.kept);
    store.trash.forEach((t) => s.add(t.id));
    return s;
  }, [store.kept, store.trash, rethink, reviewed]);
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
      if (filter.kind === 'rethink' && filter.cat) {
        // A single list: its items are already known.
        const list = filter.cat === FAV_LIST ? listsRef.current.favorites : listsRef.current.tagged[filter.cat] ?? [];
        added = list.filter((it) => !excludedRef.current.has(it.id));
        p.hasMore = false;
      }
      for (let i = 0; i < 20 && added.length < 8 && p.hasMore; i++) {
        const res = await loadPage(mode, filter.kind === 'rethink' ? { kind: 'recent' } : filter, p.cursor);
        if (gen !== page.current.gen) return;
        p.cursor = res.cursor;
        p.hasMore = res.hasMore && !!res.cursor;
        added = added.concat(
          res.items.filter((it) => !excludedRef.current.has(it.id) && (filter.kind !== 'rethink' || keptRef.current.has(it.id))),
        );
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
  }, [filter, mode]);


  useEffect(() => {
    if (!store.ready) return;
    page.current = { hasMore: true, busy: false, gen: page.current.gen + 1, cursor: undefined };
    setQueue([]);
    setOffset(0);
    setLoading(true);
    fetchMore();
  }, [filter, fetchMore, store.ready]);

  useEffect(() => {
    if (store.ready && visible.length - offset < 6) fetchMore();
  }, [visible.length, offset, fetchMore, store.ready]);

  // Keep the cursor on a real card once the end of the list is reached.
  useEffect(() => {
    if (offset > 0 && offset >= visible.length && !page.current.hasMore && !page.current.busy) {
      setOffset(Math.max(0, visible.length - 1));
    }
  }, [offset, visible.length]);

  // Viewer ran out of cards: close it instead of popping back open later.
  useEffect(() => {
    if (viewIndex !== null && visible.length === 0) setViewIndex(null);
  }, [viewIndex, visible.length]);

  const selItems = () => visible.filter((i) => selected.has(i.id));
  const afterBulk = (ids: string[], text: string) => {
    const gone = new Set(ids);
    setQueue((q) => q.filter((x) => !gone.has(x.id)));
    if (filterRef.current.kind === 'rethink') setReviewed((r) => new Set([...r, ...ids]));
    setSelected(new Set());
    setToast(text);
  };

  /** Same as swiping each selected item, in one go. */
  const bulk = (action: 'keep' | 'trash' | 'fav') => {
    const items = selItems();
    if (!items.length) return;
    if (action === 'trash') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      store.trashMany(items);
    } else if (action === 'fav') {
      store.favMany(items);
    } else {
      items.forEach((it) => store.apply(it, 'keep'));
    }
    afterBulk(
      items.map((i) => i.id),
      `${items.length} ${action === 'trash' ? 'sent to trash' : action === 'fav' ? 'added to Favorites' : 'kept'}`,
    );
  };

  const bulkDelete = async () => {
    const items = selItems();
    if (!items.length) return;
    try {
      const gone = await removeItems(mode, items);
      if (gone.length) {
        store.onDeleted(gone);
        afterBulk(gone.map((g) => g.id), `${gone.length} ${mode === 'apps' ? 'uninstalled' : 'deleted'}`);
      } else setToast('Nothing deleted');
    } catch (e) {
      setToast(describeError(e));
    }
  };

  const onBulkOrganize = async (p: OrganizePick) => {
    const items = selItems();
    if (!items.length) return;
    if (p.type === 'fav') {
      store.favMany(items);
      setBulkOrg(false);
      afterBulk(items.map((i) => i.id), `${items.length} added to Favorites`);
      return;
    }
    if (p.type === 'tags') {
      store.tagMany(items, p.cats);
      store.setLastDest({ type: 'cats', cats: p.cats });
      setBulkOrg(false);
      afterBulk(items.map((i) => i.id), `${items.length} saved to ${p.cats.join(', ')}`);
      return;
    }
    if (p.type === 'album' || p.type === 'newAlbum') {
      const name = p.type === 'album' ? p.album.title : p.name;
      setMoving(true);
      try {
        const moved = await moveTo(mode, items, name, p.type === 'album' ? p.album.id : undefined);
        store.markSynced(null, name, items.map((i) => i.id), moved);
        store.setLastDest({ type: 'album', title: name, id: p.type === 'album' ? p.album.id : undefined });
        items.forEach((it) => store.apply(it, 'album'));
        setBulkOrg(false);
        afterBulk(items.map((i) => i.id), `${items.length} moved to ${name}`);
      } catch (e) {
        setBulkOrg(false);
        setToast(describeError(e));
      } finally {
        setMoving(false);
      }
    }
  };

  /** Decide from the full-screen viewer: same as a swipe, then the viewer shows the next one. */
  const decide = (item: Item, action: 'trash' | 'keep' | 'fav') => {
    if (action === 'trash') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    store.apply(item, action);
    if (filterRef.current.kind === 'rethink') setReviewed((r) => new Set(r).add(item.id));
    setQueue((q) => q.filter((x) => x.id !== item.id));
    setToast(action === 'trash' ? 'Sent to trash' : action === 'fav' ? 'Added to Favorites' : 'Kept');
  };

  const onSwiped = useCallback(
    (item: Item, dir: Dir) => {
      swiping.current = false;
      let p = pending.current;
      pending.current = null;
      const dest = dir === 'down' && !p ? downRef.current : null;
      if (dest?.type === 'cats') p = { action: 'tag', cats: dest.cats };
      if (dest?.type === 'album') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        store.apply(item, 'album');
        if (filterRef.current.kind === 'rethink') setReviewed((r) => new Set(r).add(item.id));
        setEntering(null);
        setQueue((q) => q.filter((x) => x.id !== item.id));
        setToast(`Moving to ${dest.title}`);
        moveTo(mode, [item], dest.title, dest.id)
          .then((moved) => {
            store.markSynced(null, dest.title, [item.id], moved);
            store.touchAlbum(dest.title);
            setToast(`Moved to ${dest.title}`);
            getAlbumTitles(true).then(setTitles);
          })
          .catch((e) => setToast(describeError(e)));
        return;
      }
      if (dest?.type === 'cats') setToast(`Saved to ${dest.cats.join(', ')}`);
      const action: Action = p?.action ?? (dir === 'left' ? 'trash' : dir === 'up' ? 'fav' : 'keep');
      if (action === 'trash') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      else if (action === 'fav') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (action === 'trash' && config.sandEffect) sandRef.current?.burst();
      store.apply(item, action, p?.cats);
      if (filterRef.current.kind === 'rethink') setReviewed((r) => new Set(r).add(item.id));
      // A list with "auto album" on also moves the photo into its gallery album.
      // A photo sits in one gallery album only, so the first such list wins.
      const lists = action === 'fav' ? [FAV_LIST] : action === 'tag' ? p?.cats ?? [] : [];
      const list = lists.find((l) => store.autoAlbum[l]);
      if (list && !store.movedTo[item.id]) {
        const albumName = list === FAV_LIST ? 'Favorites' : list;
        moveTo(mode, [item], albumName)
          .then((moved) => {
            store.markSynced(list, albumName, [item.id], moved);
            setToast(`Also in ${IS_DESKTOP ? 'folder' : 'gallery album'} "${albumName}"`);
            getAlbumTitles(true).then(setTitles);
          })
          .catch((e) => setToast(describeError(e)));
      }
      setEntering(null);
      setQueue((q) => q.filter((x) => x.id !== item.id));
    },
    [store, config.sandEffect],
  );

  const doSwipe = (dir: Dir, action?: { action: Action; cats?: string[] }) => {
    if (swiping.current || !visible.length) return;
    if (dir === 'down' && !action && !downRef.current) return;
    swiping.current = true;
    pending.current = action ?? null;
    topRef.current?.swipe(dir);
    setTimeout(() => (swiping.current = false), 600);
  };

  const doUndo = (): boolean => {
    const last = store.undo();
    if (!last) return false;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setEntering({ id: last.item.id, dir: dirFor[last.action] });
    setReviewed((r) => {
      const n = new Set(r);
      n.delete(last.item.id);
      return n;
    });
    setOffset(0);
    setQueue((q) => [last.item, ...q.filter((x) => x.id !== last.item.id)]);
    return true;
  };

  // Shake the phone: undo the last swipe. The same sensor tells the sand which way is down.
  const { gx, gy } = useMotion(config.shakeUndo || config.sandEffect, () => {
    if (!config.shakeUndo || view !== 'deck' || viewIndex !== null || organizing) return;
    setToast(doUndo() ? 'Shake: last swipe undone' : 'Nothing to undo');
  });

  const onOrganize = async (p: OrganizePick) => {
    // From the full view the sheet acts on the item on screen, without animating the deck.
    const fromViewer = orgItem;
    const item = fromViewer ?? visible[offset];
    setOrgItem(null);
    if (!item) return;
    if (p.type === 'gallery') {
      setOrganizing(false);
      openExternal(mode, item).catch(() => setToast('No app found to open this'));
      return;
    }
    if (p.type === 'share') {
      setOrganizing(false);
      shareItem(item).catch(() => setToast('Could not share this file'));
      return;
    }
    if (p.type === 'fav') {
      setOrganizing(false);
      if (fromViewer) decide(item, 'fav');
      else doSwipe('up');
      return;
    }
    if (p.type === 'tags') {
      setOrganizing(false);
      store.setLastDest({ type: 'cats', cats: p.cats });
      setToast(`Saved to ${p.cats.join(', ')}`);
      if (fromViewer) {
        store.apply(item, 'tag', p.cats);
        if (filterRef.current.kind === 'rethink') setReviewed((r) => new Set(r).add(item.id));
        setQueue((q) => q.filter((x) => x.id !== item.id));
      } else doSwipe('right', { action: 'tag', cats: p.cats });
      return;
    }
    setMoving(true);
    try {
      const name = p.type === 'album' ? p.album.title : p.name;
      const moved = await moveTo(mode, [item], name, p.type === 'album' ? p.album.id : undefined);
      store.markSynced(null, name, [item.id], moved);
      store.setLastDest({ type: 'album', title: name, id: p.type === 'album' ? p.album.id : undefined });
      getAlbumTitles(true).then(setTitles);
      setMoving(false);
      setOrganizing(false);
      setToast(`Moved to ${name}`);
      if (fromViewer) {
        store.apply(item, 'album');
        setQueue((q) => q.filter((x) => x.id !== item.id));
      } else doSwipe('right', { action: 'album' });
    } catch (e) {
      setMoving(false);
      setOrganizing(false);
      setToast(describeError(e));
    }
  };

  const filters = filtersFor(mode);
  const same = (a: Filter, b: Filter) => a.kind === b.kind && (a.kind !== 'type' || (b.kind === 'type' && a.type === b.type));

  const top3 = visible.slice(offset, offset + 3);
  const canPrev = offset > 0;
  const canNext = offset < visible.length - 1;
  const goPrev = () => {
    if (!canPrev || swiping.current) return;
    tap();
    setEntering(null);
    setOffset(offset - 1);
  };
  const goNext = () => {
    if (!canNext || swiping.current) return;
    tap();
    setEntering(null);
    setOffset(offset + 1);
  };
  const trashBytes = store.trash.reduce((a, t) => a + (t.size || 0), 0);

  // Desktop keys: ← wipe, → keep, ↑ favorite, Z undo, [ and ] flip, Space or Enter opens.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (view !== 'deck' || viewIndex !== null || organizing || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (k === 'ArrowLeft') doSwipe('left');
    else if (k === 'ArrowRight') doSwipe('right');
    else if (k === 'ArrowUp' && config.swipeUpFavorite) doSwipe('up');
    else if (k === 'ArrowDown' && downDest) doSwipe('down');
    else if ((k === 'z' || k === 'Z' || k === 'Backspace') && config.undo) setToast(doUndo() ? 'Last swipe undone' : 'Nothing to undo');
    else if (k === '[' && config.prevNext) goPrev();
    else if (k === ']' && config.prevNext) goNext();
    else if ((k === ' ' || k === 'Enter') && visible.length) setViewIndex(offset);
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    if (!IS_DESKTOP) return;
    const h = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  return (
    <View style={[styles.root, wide ? styles.rootWide : { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}>
      <View style={[styles.col, wide && { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 16 }]}>
      {wide ? (
        <View style={styles.bar}>
          <View style={{ flex: 1 }}>
            <Text style={styles.barTitle}>{MODES.find((m) => m.id === mode)?.label ?? 'Photos'}</Text>
            <Text style={styles.barSub} numberOfLines={1}>
              {visible.length
                ? view === 'deck'
                  ? `Card ${Math.min(offset + 1, visible.length)} of ${visible.length}${page.current.hasMore ? '+' : ''}`
                  : `${visible.length}${page.current.hasMore ? '+' : ''} loaded`
                : loading
                ? 'Loading'
                : 'Nothing left in this view'}
            </Text>
          </View>
          <View style={styles.viewSeg}>
            {(['deck', 'grid'] as const).map((v) => (
              <Pressable
                key={v}
                onPress={() => {
                  tap();
                  setSelected(new Set());
                  setView(v);
                }}
                style={[styles.viewBtn, view === v && styles.viewOn]}
              >
                <Ionicons name={v === 'deck' ? 'albums-outline' : 'grid-outline'} size={15} color={view === v ? colors.text : colors.muted} />
                <Text style={[styles.viewText, view === v && { color: colors.text }]}>{v === 'deck' ? 'Cards' : 'Grid'}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : (
      <>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Pressable
            onPress={() => {
              tap();
              // Logo = home: newest first, card view, nothing selected, back on the first card.
              setFilter({ kind: 'recent' });
              setView('deck');
              setSelected(new Set());
              setViewIndex(null);
              setEntering(null);
              setOffset(0);
            }}
            hitSlop={8}
            style={{ alignSelf: 'flex-start' }}
          >
            <SkiaLogo />
          </Pressable>
          {config.storageStats && (
            <Text style={styles.sub} numberOfLines={1}>
              {formatBytes(store.stats.freedBytes)} freed · {store.stats.deletedCount} wiped · {store.stats.keptCount} kept
            </Text>
          )}
          {config.storageStats && total > 0 && (
            <View style={styles.meterRow}>
              <View style={styles.meter}>
                <View style={[styles.meterFill, { width: `${Math.max(2, pct)}%` }]} />
              </View>
              <Text style={styles.meterText}>
                {pct}% reviewed · {(total - reviewedCount).toLocaleString()} to go
              </Text>
            </View>
          )}
        </View>
        {config.streaks && <StreakChip onPress={openProgress} />}
        <RoundButton icon="settings-outline" size={40} color={colors.muted} onPress={() => { tap(); openSettings(); }} />
      </View>

      <ModeSwitch setMode={setMode} />

      <View style={styles.toolRow}>
        {config.duplicates && mode !== 'apps' && (
          <ToolPill icon="copy-outline" label="Duplicates" color={colors.keep2} onPress={openDupes} />
        )}
        <ToolPill icon="albums-outline" label="Library" color={colors.gold} onPress={openLibrary} badge={store.favorites.length} />
        <ToolPill icon="trash-outline" label={trashBytes > 0 ? formatBytes(trashBytes) : 'Trash'} color={colors.del} onPress={openTrash} badge={store.trash.length} />
      </View>
      </>
      )}

      {store.folderQueue.length > 0 && (
        <Pressable
          disabled={flushing}
          onPress={async () => {
            tap();
            setFlushing(true);
            try {
              const n = await store.flushFolders();
              setToast(`${n} moved into their folders`);
              getAlbumTitles(true).then(setTitles);
            } catch (e) {
              setToast(describeError(e));
            } finally {
              setFlushing(false);
            }
          }}
          style={[styles.folderPill, wide && styles.inset]}
        >
          <Ionicons name="folder" size={16} color={colors.keep} />
          <Text style={styles.folderPillText}>
            {flushing ? 'Moving into folders…' : `Save ${store.folderQueue.length} labeled into folders`}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={colors.muted} />
        </Pressable>
      )}

      <ScrollView horizontal={!wide} scrollEnabled={!wide} showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, wide && styles.chipsWide]} style={{ flexGrow: 0 }}>
        {!wide && <Chip
          label={view === 'grid' ? 'Cards' : 'Grid'}
          icon={view === 'grid' ? 'albums-outline' : 'grid-outline'}
          active={view === 'grid'}
          onPress={() => {
            setSelected(new Set());
            setView(view === 'grid' ? 'deck' : 'grid');
          }}
        />}
        {filters.map(({ f, label, icon }) => (
          <Chip key={label} label={label} icon={icon} active={same(filter, f)} onPress={() => setFilter(f)} />
        ))}
        <Chip
          label={filter.kind === 'month' ? monthLabel(filter.key) : 'By month'}
          icon="calendar-outline"
          active={filter.kind === 'month'}
          onPress={openMonths}
        />
        {mode === 'photos' && (
          <Chip
            label={filter.kind === 'jump' ? `Time machine: ${monthLabel(monthKey(filter.ts))}` : 'Time machine'}
            icon="shuffle-outline"
            active={filter.kind === 'jump'}
            onPress={() => {
              randomMoment()
                .then((ts) => setFilter({ kind: 'jump', ts }))
                .catch(() => setToast('Could not jump'));
            }}
          />
        )}
        {mode === 'photos' && (
          <Chip label="This week, years ago" icon="sparkles-outline" active={filter.kind === 'onthisday'} onPress={() => setFilter({ kind: 'onthisday' })} />
        )}
        <Chip
          label={rethinkCat ? `Rethink: ${rethinkCat === FAV_LIST ? 'Favorites' : rethinkCat}` : 'Rethink kept'}
          icon="refresh-circle-outline"
          active={rethink}
          onPress={() => setFilter({ kind: 'rethink' })}
        />
      </ScrollView>

      {rethink && (
        <View style={[styles.rethinkBar, wide && styles.inset]}>
          <Ionicons name="refresh-circle" size={18} color={colors.gold} />
          <Text style={styles.rethinkText} numberOfLines={1}>
            Rethinking {rethinkCat ? (rethinkCat === FAV_LIST ? 'Favorites' : rethinkCat) : 'everything you kept'} · {reviewed.size} done
          </Text>
          <Pressable onPress={() => { tap(); setFilter({ kind: 'recent' }); }} hitSlop={10}>
            <Text style={styles.rethinkExit}>Exit</Text>
          </Pressable>
        </View>
      )}

      {view === 'grid' ? (
        <View style={{ flex: 1 }}>
          {selected.size > 0 ? (
            <View style={[styles.selHead, wide && { paddingHorizontal: 28 }]}>
              <Pressable onPress={() => { tap(); setSelected(new Set()); }} hitSlop={10}>
                <Ionicons name="close" size={20} color={colors.text} />
              </Pressable>
              <Text style={styles.selCount}>{selected.size} selected</Text>
              <Pressable
                onPress={() => {
                  tap();
                  setSelected(selected.size === visible.length ? new Set() : new Set(visible.map((i) => i.id)));
                }}
                hitSlop={10}
              >
                <Text style={styles.selAll}>{selected.size === visible.length ? 'Select none' : 'Select all'}</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={[styles.gridHint, wide && { paddingHorizontal: 28 }]}>{IS_DESKTOP ? 'Hold the mouse on one to select many. Click to view.' : 'Long-press to select many · tap to view'}</Text>
          )}
          {loading && !visible.length ? (
            <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
          ) : (
            <PhotoGrid
              items={visible}
              selected={selected}
              onSelect={setSelected}
              onOpen={(i) => setViewIndex(i)}
              trashIds={store.trashIds}
              bottomPad={selected.size ? 120 : 30}
              onEndReached={fetchMore}
            />
          )}
          {!!toast && (
            <View style={styles.toast} pointerEvents="none">
              <Text style={styles.toastText}>{toast}</Text>
            </View>
          )}
        </View>
      ) : (
      <View style={[styles.deck, wide && { marginHorizontal: gutter, marginBottom: 16 }]}>
        {loading && !top3.length ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.accent} size="large" />
            <Text style={styles.emptySub}>Loading your gallery</Text>
          </View>
        ) : !top3.length ? (
          <View style={styles.center}>
            <Text style={styles.emptyEmoji}>✨</Text>
            <Text style={styles.emptyTitle}>{rethink ? 'All rethought' : 'All clean here'}</Text>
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
                onOpen={(it) => setViewIndex(Math.max(0, visible.indexOf(it)))}
                onLongPress={(it) => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                  setSelected(new Set([it.id]));
                  setView('grid');
                }}
                albumName={!config.cardBadges ? undefined : item.isFile || IS_DESKTOP ? folderOf(item) : item.albumId ? titles[item.albumId] : undefined}
                cats={config.cardBadges ? store.catsOf(item.id) : undefined}
                fav={config.cardBadges && store.isFav(item.id)}
                allowUp={config.swipeUpFavorite}
                downLabel={depth === 0 ? downLabel : undefined}
                ref={depth === 0 ? topRef : undefined}
              />
            );
          })
        )}
        {config.sandEffect && <Sand ref={sandRef} gx={gx} gy={gy} />}
        {!!toast && (
          <View style={styles.toast} pointerEvents="none">
            <Text style={styles.toastText}>{toast}</Text>
          </View>
        )}
      </View>
      )}

      {view === 'deck' && !wide && config.prevNext && top3.length > 0 && (
        <View style={styles.navRow}>
          <Pressable onPress={goPrev} disabled={!canPrev} style={[styles.navBtn, !canPrev && styles.navOff]}>
            <Ionicons name="chevron-back" size={18} color={colors.text} />
            <Text style={styles.navText}>Prev</Text>
          </Pressable>
          <Text style={styles.navCount}>
            {offset + 1} of {visible.length}
            {page.current.hasMore ? '+' : ''}
          </Text>
          <Pressable onPress={goNext} disabled={!canNext} style={[styles.navBtn, !canNext && styles.navOff]}>
            <Text style={styles.navText}>Next</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.text} />
          </Pressable>
        </View>
      )}

      {view === 'deck' && (
      <View style={wide ? [styles.controlsWide, { marginHorizontal: gutter }] : undefined}>
      {wide && (
        <View style={styles.sideSlot}>
          {config.prevNext && top3.length > 0 && (
            <Pressable onPress={goPrev} disabled={!canPrev} style={[styles.navBtn, !canPrev && styles.navOff]}>
              <Ionicons name="chevron-back" size={18} color={colors.text} />
              <Text style={styles.navText}>Prev</Text>
            </Pressable>
          )}
        </View>
      )}
      <View style={styles.actions}>
        {config.undo && <RoundButton icon="arrow-undo" size={46} color={colors.keep2} disabled={!store.canUndo} onPress={doUndo} />}
        <RoundButton icon="close" size={wide ? 64 : 70} color={colors.del} disabled={!top3.length} onPress={() => doSwipe('left')} />
        {config.swipeUpFavorite && <RoundButton icon="star" size={wide ? 50 : 54} color={colors.gold} disabled={!top3.length} onPress={() => doSwipe('up')} />}
        <RoundButton icon="heart" size={wide ? 64 : 70} color={colors.keep} disabled={!top3.length} onPress={() => doSwipe('right')} />
        <RoundButton icon="folder-open" size={46} color={colors.accent} disabled={!top3.length} onPress={() => { tap(); setOrganizing(true); }} />
      </View>
      {wide && (
        <View style={[styles.sideSlot, { alignItems: 'flex-end' }]}>
          {config.prevNext && top3.length > 0 && (
            <Pressable onPress={goNext} disabled={!canNext} style={[styles.navBtn, !canNext && styles.navOff]}>
              <Text style={styles.navText}>Next</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.text} />
            </Pressable>
          )}
        </View>
      )}
      {!wide && (
      <Text style={styles.hint} numberOfLines={1} adjustsFontSizeToFit>
        {config.swipeUpFavorite ? '← wipe · ↑ favorite · keep →' : '← wipe · keep →'}{downLabel ? ` · ↓ ${downLabel.length > 14 ? downLabel.slice(0, 13) + '…' : downLabel}` : ''} · {IS_DESKTOP ? 'arrow keys work · Z undoes' : `hold to select${config.shakeUndo ? ' · shake to undo' : ''}`}
      </Text>
      )}
      </View>
      )}
      {wide && view === 'deck' && !xl && (
        <Text style={styles.hint} numberOfLines={1}>
          {IS_DESKTOP ? `Arrow keys decide${downLabel ? `, ↓ saves to ${downLabel}` : ''}, Z undoes, Space opens` : `Swipe left to wipe, right to keep${config.swipeUpFavorite ? ', up to favorite' : ''}${downLabel ? `, down to save in ${downLabel}` : ''}`}
        </Text>
      )}
      </View>

      {wide && xl && view === 'deck' && (
        <DetailPanel
          item={top3[0]}
          next={visible.slice(offset + 1, offset + 7)}
          onJump={(it) => {
            const i = visible.indexOf(it);
            if (i >= 0 && !swiping.current) {
              setEntering(null);
              setOffset(i);
            }
          }}
          folder={top3[0] ? (top3[0].isFile || IS_DESKTOP ? folderOf(top3[0]) : top3[0].albumId ? titles[top3[0].albumId] : undefined) : undefined}
          cats={top3[0] ? store.catsOf(top3[0].id) : undefined}
          fav={!!top3[0] && store.isFav(top3[0].id)}
          onOpen={top3[0] ? () => setViewIndex(offset) : undefined}
          onReveal={
            top3[0] && !top3[0].isApp
              ? () => {
                  const it = top3[0];
                  (IS_DESKTOP ? shareItem(it) : openExternal(mode, it)).catch(() => setToast('Could not open this'));
                }
              : undefined
          }
          trashCount={store.trash.length}
          trashBytes={trashBytes}
          onTrash={openTrash}
          keys={
            IS_DESKTOP
              ? [
                  { key: '←', does: 'Wipe' },
                  { key: '→', does: 'Keep' },
                  ...(config.swipeUpFavorite ? [{ key: '↑', does: 'Favorite' }] : []),
                  ...(downLabel ? [{ key: '↓', does: `Save to ${downLabel}` }] : []),
                  ...(config.undo ? [{ key: 'Z', does: 'Undo the last one' }] : []),
                  ...(config.prevNext ? [{ key: '[ ]', does: 'Previous and next card' }] : []),
                  { key: 'Space', does: 'Open full size' },
                ]
              : []
          }
        />
      )}

      {view === 'grid' && selected.size > 0 && (
        <SelectionBar
          actions={[
            { label: 'Keep', icon: 'heart', color: colors.keep, onPress: () => bulk('keep') },
            { label: 'Wipe', icon: 'close-circle', color: colors.del, onPress: () => bulk('trash') },
            ...(config.swipeUpFavorite ? [{ label: 'Favorite', icon: 'star' as const, color: colors.gold, onPress: () => bulk('fav') }] : []),
            { label: 'Organize', icon: 'folder-open', color: colors.accent, onPress: () => setBulkOrg(true) },
            { label: mode === 'apps' ? 'Uninstall' : 'Delete now', icon: 'flame', color: colors.del2, onPress: () => bulkDelete() },
          ]}
        />
      )}
      <OrganizeSheet
        visible={bulkOrg}
        count={selected.size}
        busy={moving}
        onClose={() => !moving && setBulkOrg(false)}
        onPick={onBulkOrganize}
      />

      <Viewer
        items={visible}
        index={viewIndex}
        onClose={(last) => {
          setViewIndex(null);
          const target = Math.min(last, Math.max(0, visible.length - 1));
          if (target !== offset) {
            setEntering(null);
            setOffset(target);
          }
        }}
        actions={[
          { label: 'Wipe', icon: 'close', color: colors.del, onPress: (it) => decide(it, 'trash') },
          ...(config.swipeUpFavorite
            ? [{ label: 'Favorite', icon: 'star' as const, color: colors.gold, onPress: (it: Item) => decide(it, 'fav') }]
            : []),
          { label: 'Keep', icon: 'heart', color: colors.keep, onPress: (it) => decide(it, 'keep') },
          {
            label: 'Add to…',
            icon: 'folder-open',
            color: colors.accent,
            onPress: (it) => {
              setOrgItem(it);
              setOrganizing(true);
            },
          },
        ]}
      />
      <OrganizeSheet item={orgItem ?? top3[0]} visible={organizing} busy={moving} onClose={() => { if (!moving) { setOrganizing(false); setOrgItem(null); } }} onPick={onOrganize} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  rootWide: { flexDirection: 'row' },
  col: { flex: 1, minWidth: 0 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 28 },
  barTitle: { color: colors.text, fontSize: 28, fontWeight: '900', letterSpacing: -0.6 },
  barSub: { color: colors.muted, fontSize: 13, fontWeight: '600', marginTop: 2 },
  viewSeg: { flexDirection: 'row', padding: 3, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  viewBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 14, borderRadius: 9 },
  viewOn: { backgroundColor: colors.surface2 },
  viewText: { color: colors.muted, fontSize: 13, fontWeight: '800' },
  chipsWide: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 28, paddingTop: 16, paddingBottom: 14 },
  inset: { marginHorizontal: 28 },
  controlsWide: { flexDirection: 'row', alignItems: 'center' },
  sideSlot: { flex: 1, alignItems: 'flex-start' },
  meterRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5 },
  meter: { width: 70, height: 5, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  meterFill: { height: 5, borderRadius: 3, backgroundColor: colors.keep },
  meterText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  toolRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 20, marginTop: 10 },
  pill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    borderRadius: 12,
    borderWidth: 1.5,
    backgroundColor: colors.surface,
  },
  pillText: { color: colors.text, fontWeight: '800', fontSize: 13 },
  pillBadge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  pillBadgeText: { color: '#07070D', fontSize: 11, fontWeight: '900' },
  selHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 6 },
  selCount: { flex: 1, color: colors.text, fontWeight: '900', fontSize: 16 },
  selAll: { color: colors.accent, fontWeight: '800' },
  gridHint: { color: colors.muted, fontSize: 12, paddingHorizontal: 20, paddingBottom: 6 },
  folderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 20,
    marginTop: 10,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(0,245,160,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(0,245,160,0.45)',
  },
  folderPillText: { flex: 1, color: colors.text, fontWeight: '800', fontSize: 13 },
  rethinkBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 20,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(255,209,102,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,209,102,0.4)',
  },
  rethinkText: { flex: 1, color: colors.text, fontWeight: '700', fontSize: 13 },
  rethinkExit: { color: colors.gold, fontWeight: '900' },
  modeRow: {
    marginHorizontal: 20,
    marginTop: 12,
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modeBtn: { flex: 1, flexDirection: 'row', gap: 6, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  modeOn: { backgroundColor: colors.accent },
  modeText: { color: colors.muted, fontWeight: '800', fontSize: 14, flexShrink: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: 12 },
  logo: { color: colors.text, fontSize: 30, fontWeight: '900', letterSpacing: -1 },
  sub: { color: colors.muted, fontSize: 12, fontWeight: '600', marginTop: 2 },
  chips: { gap: 8, paddingHorizontal: 20, paddingVertical: 10 },
  deck: { flex: 1, marginHorizontal: 16, marginBottom: 12 },
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 20, marginBottom: 12 },
  navBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  navOff: { opacity: 0.3 },
  navText: { color: colors.text, fontWeight: '700', fontSize: 13 },
  navCount: { color: colors.muted, fontWeight: '700', fontSize: 13 },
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
