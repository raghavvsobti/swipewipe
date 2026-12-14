import { IS_DESKTOP } from '../platform';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLayout } from '../layout';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { SlideInLeft, SlideInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from '../haptics';
import { Menu, NamePrompt, type MenuOption } from '../components/Dialogs';
import { OrganizeSheet, type OrganizePick } from '../components/OrganizeSheet';
import { PhotoGrid } from '../components/PhotoGrid';
import { SelectionBar, SelectionHeader, type BarAction } from '../components/SelectionBar';
import { Chip, GradientButton, tap } from '../components/ui';
import { Viewer } from '../components/Viewer';
import { VideoThumb } from '../components/VideoThumb';
import { describeError, ML, type Item } from '../media';
import { useMode } from '../mode';
import {
  albumItems as fetchAlbumItems,
  removeItems,
  listAlbums,
  moveTo,
  renameAlbum,
  ungroupAlbum,
  type Album,
} from '../source';
import { FAV_LIST, useStore } from '../store';
import { colors, recentThenAlpha } from '../theme';

const FAV = FAV_LIST;
type Section = 'lists' | 'albums';

export function Library({ onBack, onRethink }: { onBack: () => void; onRethink?: (list: string) => void }) {
  const insets = useSafeAreaInsets();
  const { wide, content } = useLayout();
  const albumCols = wide ? Math.max(2, Math.min(4, Math.floor((content - 56) / 340))) : 1;
  const store = useStore();
  const [section, setSection] = useState<Section>('lists');
  const [tab, setTab] = useState<string>(FAV);
  const [open, setOpen] = useState<number | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [syncing, setSyncing] = useState(false);
  const [msg, setMsg] = useState('');
  const [organizing, setOrganizing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<{ title: string; options: MenuOption[] } | null>(null);
  const [prompt, setPrompt] = useState<{ title: string; initial: string; onSave: (v: string) => void } | null>(null);

  // Phone albums
  const [albums, setAlbums] = useState<Album[] | null>(null);
  const [album, setAlbum] = useState<Album | null>(null);
  const mode = useMode();
  const files = mode === 'files' || mode === 'audio';
  const word = files ? 'folder' : 'album';
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const [albumItems, setAlbumItems] = useState<Item[] | null>(null);

  const loadAlbums = useCallback(() => {
    listAlbums(mode)
      .then((a) => {
        setAlbums(recentThenAlpha(a.filter((x) => x.count > 0), (x) => x.title, store.recentAlbums));
      })
      .catch(() => setAlbums([]));
  }, [store.recentAlbums, mode]);

  const loadAlbumItems = useCallback(
    (a: Album) => {
      setAlbumItems(null);
      fetchAlbumItems(mode, a).then(setAlbumItems).catch(() => setAlbumItems([]));
    },
    [mode],
  );

  useEffect(() => {
    if (section === 'albums' && !albums) loadAlbums();
  }, [section, albums, loadAlbums]);

  useEffect(() => {
    setSelected(new Set());
    setMsg('');
  }, [section, tab, album]);

  const sortedCats = useMemo(() => {
    const r = store.recentCats;
    return recentThenAlpha(store.categories, (c) => c, r).filter((c) => !needle || c.toLowerCase().includes(needle));
  }, [store.categories, store.recentCats, needle]);
  const shownAlbums = albums?.filter((a) => !needle || a.title.toLowerCase().includes(needle)) ?? null;

  // Swipe sideways on the grid to flip to the next or previous category (or album).
  const [slide, setSlide] = useState(0);
  const chipsRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const chipX = useRef(new Map<string, number>());
  useEffect(() => {
    const x = chipX.current.get(tab);
    if (x !== undefined) chipsRef.current?.scrollTo({ x: Math.max(0, x - 40), animated: true });
  }, [tab]);

  const flipTo = (dir: number) => {
    if (section === 'lists') {
      const order = [FAV, ...sortedCats];
      const next = order.at(order.indexOf(tab) + dir);
      if (next === undefined || order.indexOf(tab) + dir < 0) return;
      Haptics.selectionAsync().catch(() => {});
      setSlide(dir);
      setTab(next);
    } else if (album && shownAlbums) {
      const i = shownAlbums.findIndex((a) => a.id === album.id);
      if (i + dir < 0) return;
      const next = shownAlbums.at(i + dir);
      if (!next) return;
      Haptics.selectionAsync().catch(() => {});
      setSlide(dir);
      setAlbum(next);
      loadAlbumItems(next);
    }
  };

  const data: Item[] =
    section === 'albums' ? albumItems ?? [] : tab === FAV ? store.favorites : store.tagged[tab] ?? [];
  const selItems = data.filter((i) => selected.has(i.id));
  const selecting = selected.size > 0;

  const flip = usePanGesture({
    enabled: !selecting && (section === 'lists' || !!album),
    activeOffsetX: [-25, 25],
    failOffsetY: [-14, 14],
    onDeactivate: (e) => {
      'worklet';
      if (e.translationX < -70 || e.velocityX < -700) scheduleOnRN(flipTo, 1);
      else if (e.translationX > 70 || e.velocityX > 700) scheduleOnRN(flipTo, -1);
    },
  });


  // ----- category sync -----
  const albumName = tab === FAV ? 'Favorites' : tab;
  const syncedIds = new Set(store.synced[tab] ?? []);
  const pendingSync = section === 'lists' ? data.filter((i) => !syncedIds.has(i.id)) : [];

  const sync = async () => {
    if (!pendingSync.length) return;
    // A photo already moved into another album stays there, so nothing gets duplicated.
    const elsewhere = pendingSync.filter((i) => store.movedTo[i.id] && store.movedTo[i.id] !== albumName);
    const toMove = pendingSync.filter((i) => !elsewhere.includes(i));
    setSyncing(true);
    setMsg('');
    try {
      const moved = toMove.length ? await moveTo(mode, toMove, albumName) : {};
      if (toMove.length) store.markSynced(tab, albumName, toMove.map((i) => i.id), moved);
      if (elsewhere.length) store.markListDone(tab, elsewhere.map((i) => i.id));
      const skipped = elsewhere.length ? ` ${elsewhere.length} skipped, they already sit in another album.` : '';
      setMsg(`${toMove.length} moved to "${albumName}" ${IS_DESKTOP ? ' in Pictures' : ' in your gallery'}.${skipped}`);
      setAlbums(null);
    } catch (e) {
      setMsg(describeError(e));
    } finally {
      setSyncing(false);
    }
  };

  // ----- category menu -----
  const categoryMenu = (c: string) =>
    setMenu({
      title: c,
      options: [
        {
          label: 'Rename category',
          icon: 'create-outline',
          onPress: () =>
            setPrompt({
              title: 'Rename category',
              initial: c,
              onSave: (v) => {
                if (store.renameCategory(c, v)) {
                  setTab(v);
                  setPrompt(null);
                } else setMsg('That name is taken or empty.');
              },
            }),
        },
        {
          label: 'Delete category',
          icon: 'trash-outline',
          color: colors.del,
          note: 'Photos stay on your phone. Only the label goes.',
          onPress: () => {
            store.removeCategory(c);
            setTab(FAV);
          },
        },
      ],
    });

  // ----- phone album menu -----
  const albumMenu = (a: Album) =>
    setMenu({
      title: a.title,
      options: [
        {
          label: `Rename ${word}`,
          icon: 'create-outline',
          note: files ? 'Renames the folder on your phone.' : 'Moves the files into a folder with the new name. Your phone asks once.',
          onPress: () =>
            setPrompt({
              title: `Rename ${word}`,
              initial: a.title,
              onSave: async (v) => {
                setPrompt(null);
                setBusy(true);
                try {
                  const moved = await renameAlbum(mode, a, v);
                  const ids = Object.keys(moved);
                  store.markSynced(null, v, ids, moved);
                  store.renameAlbumRefs(a.title, v);
                  setMsg(`Renamed to "${v}"`);
                  setAlbum(null);
                  setAlbumItems(null);
                  loadAlbums();
                } catch (e) {
                  setMsg(describeError(e));
                } finally {
                  setBusy(false);
                }
              },
            }),
        },
        {
          label: files ? 'Remove folder, keep files' : 'Remove album, keep photos',
          icon: 'folder-open-outline',
          note: files ? 'Files move to Documents.' : 'Photos go back to your Camera folder.',
          onPress: async () => {
            setBusy(true);
            try {
              const moved = await ungroupAlbum(mode, a);
              const home = files ? 'Documents' : 'Camera';
              store.markSynced(null, home, Object.keys(moved), moved);
              setMsg(`"${a.title}" removed. Items moved to ${home}.`);
              setAlbum(null);
              setAlbumItems(null);
              loadAlbums();
            } catch (e) {
              setMsg(describeError(e));
            } finally {
              setBusy(false);
            }
          },
        },
        {
          label: files ? 'Delete folder and its files' : 'Delete album and its photos',
          icon: 'trash-outline',
          color: colors.del,
          note: 'Deletes every photo and video inside. Your phone asks to confirm.',
          onPress: async () => {
            setBusy(true);
            try {
              const items = await fetchAlbumItems(mode, a);
              const ok = (await removeItems(mode, items)).length > 0;
              if (ok) {
                store.onDeleted(items);
                setMsg(`Deleted "${a.title}" and ${items.length} items.`);
                setAlbum(null);
                setAlbumItems(null);
                loadAlbums();
              } else setMsg('Delete cancelled.');
            } catch (e) {
              setMsg(describeError(e));
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    });

  // ----- bulk actions -----
  const afterBulk = (text: string) => {
    setSelected(new Set());
    setMsg(text);
  };

  const onBulkOrganize = async (p: OrganizePick) => {
    const items = selItems;
    if (!items.length) return;
    if (p.type === 'fav') {
      store.favMany(items);
      setOrganizing(false);
      afterBulk(`${items.length} added to Favorites`);
      return;
    }
    if (p.type === 'tags') {
      store.tagMany(items, p.cats);
      setOrganizing(false);
      afterBulk(`${items.length} added to ${p.cats.join(', ')}`);
      return;
    }
    if (p.type === 'album' || p.type === 'newAlbum') {
      const name = p.type === 'album' ? p.album.title : p.name;
      setBusy(true);
      try {
        const moved = await moveTo(mode, items, name, p.type === 'album' ? p.album.id : undefined);
        store.markSynced(null, name, items.map((i) => i.id), moved);
        setOrganizing(false);
        afterBulk(`${items.length} moved to "${name}"`);
        setAlbums(null);
        if (album) loadAlbumItems(album);
      } catch (e) {
        setOrganizing(false);
        setMsg(describeError(e));
      } finally {
        setBusy(false);
      }
    }
  };

  const deleteNow = async () => {
    const items = selItems;
    setBusy(true);
    try {
      const gone = await removeItems(mode, items);
      if (gone.length) {
        store.onDeleted(gone);
        afterBulk(`${gone.length} ${mode === 'apps' ? 'uninstalled' : 'deleted'}`);
        if (album) loadAlbumItems(album);
      } else setMsg('Delete cancelled.');
    } finally {
      setBusy(false);
    }
  };

  const barActions: BarAction[] = [
    { label: 'Organize', icon: 'folder-open', color: colors.accent, onPress: () => setOrganizing(true) },
    ...(tab !== FAV || section === 'albums'
      ? [{ label: 'Favorite', icon: 'star' as const, color: colors.gold, onPress: () => {
          store.favMany(selItems);
          afterBulk(`${selItems.length} added to Favorites`);
        } }]
      : []),
    { label: 'Wipe', icon: 'trash-outline', color: colors.del, onPress: () => {
      store.trashMany(selItems);
      afterBulk(`${selItems.length} sent to trash`);
    } },
    { label: mode === 'apps' ? 'Uninstall' : 'Delete now', icon: 'flame', color: colors.del, onPress: deleteNow },
    ...(section === 'lists'
      ? [{ label: tab === FAV ? 'Unfavorite' : 'Remove', icon: 'remove-circle-outline' as const, onPress: () => {
          store.untagMany(tab, selItems.map((i) => i.id));
          afterBulk(`${selItems.length} removed from ${tab === FAV ? 'Favorites' : tab}`);
        } }]
      : []),
  ];

  // ----- viewer actions -----
  const viewerActions = [
    {
      label: 'Add to…',
      icon: 'folder-open' as const,
      color: colors.accent,
      onPress: (it: Item) => {
        setSelected(new Set([it.id]));
        setOrganizing(true);
      },
    },
    {
      label: (it: Item) => (store.trashIds.has(it.id) ? 'Restore' : 'Wipe'),
      icon: 'trash-outline' as const,
      color: colors.del,
      onPress: (it: Item) => {
        if (store.trashIds.has(it.id)) store.restore(it.id);
        else store.apply(it, 'trash');
      },
    },
    ...(section === 'lists'
      ? [{
          label: tab === FAV ? 'Unfavorite' : `Remove from ${tab}`,
          icon: 'remove-circle-outline' as const,
          color: colors.muted,
          onPress: (it: Item) => {
            if (data.length <= 1) setOpen(null);
            store.untagMany(tab, [it.id]);
          },
        }]
      : []),
  ];

  const backPress = () => {
    tap();
    if (selecting) setSelected(new Set());
    else if (section === 'albums' && album) setAlbum(null);
    else onBack();
  };

  const status = (busy || !!msg) && (
    <View style={styles.statusRow}>
      {busy && <ActivityIndicator color={colors.accent} size="small" />}
      {!!msg && <Text style={styles.msg}>{msg}</Text>}
    </View>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top + (wide ? 18 : 8) }]}>
      {selecting ? (
        <SelectionHeader
          count={selected.size}
          total={data.length}
          onAll={() => setSelected(selected.size === data.length ? new Set() : new Set(data.map((i) => i.id)))}
          onClear={() => setSelected(new Set())}
        />
      ) : (
        <View style={[styles.header, wide && { paddingHorizontal: 28 }]}>
          {(!wide || (section === 'albums' && !!album)) && (
          <Pressable onPress={backPress} hitSlop={12} style={styles.back}>
            <Ionicons name="chevron-back" size={26} color={colors.text} />
          </Pressable>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>{section === 'albums' && album ? album.title : 'Library'}</Text>
            <Text style={styles.sub}>{IS_DESKTOP ? 'Hold the mouse on a photo to select' : 'Long-press a photo to select'}</Text>
          </View>
          {section === 'lists' && tab !== FAV && (
            <Pressable onPress={() => categoryMenu(tab)} hitSlop={10} style={styles.back}>
              <Ionicons name="ellipsis-horizontal" size={22} color={colors.text} />
            </Pressable>
          )}
          {section === 'albums' && album && (
            <Pressable onPress={() => albumMenu(album)} hitSlop={10} style={styles.back}>
              <Ionicons name="ellipsis-horizontal" size={22} color={colors.text} />
            </Pressable>
          )}
        </View>
      )}

      <View style={wide ? styles.toolsWide : undefined}>
      {!selecting && !(section === 'albums' && album) && (
        <View style={[styles.segment, wide && styles.segmentWide]}>
          {(mode === 'apps' ? (['lists'] as Section[]) : (['lists', 'albums'] as Section[])).map((s) => (
            <Pressable
              key={s}
              onPress={() => { tap(); setSection(s); setAlbum(null); }}
              style={[styles.segBtn, section === s && styles.segOn]}
            >
              <Ionicons name={s === 'lists' ? 'pricetags' : 'folder'} size={15} color={section === s ? '#fff' : colors.muted} />
              <Text style={[styles.segText, section === s && { color: '#fff' }]}>
                {s === 'lists' ? 'Categories' : files || IS_DESKTOP ? 'Folders' : 'Phone albums'}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      {!selecting && !(section === 'albums' && album) && (
        <View style={[styles.search, wide && styles.searchWide]}>
          <Ionicons name="search" size={16} color={colors.muted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder={section === 'lists' ? 'Search categories' : files ? 'Search folders' : 'Search albums'}
            placeholderTextColor={colors.muted}
            style={styles.searchInput}
          />
          {!!q && (
            <Pressable onPress={() => setQ('')} hitSlop={10}>
              <Ionicons name="close-circle" size={16} color={colors.muted} />
            </Pressable>
          )}
        </View>
      )}

      </View>

      {section === 'lists' && !selecting && (
        <ScrollView ref={chipsRef} horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={[styles.tabs, wide && { paddingHorizontal: 28 }]}>
          <View onLayout={(e) => chipX.current.set(FAV, e.nativeEvent.layout.x)}>
            <Chip label={`Favorites ${store.favorites.length}`} icon="star" active={tab === FAV} onPress={() => { setSlide(0); setTab(FAV); }} />
          </View>
          {sortedCats.map((c) => (
            <View key={c} onLayout={(e) => chipX.current.set(c, e.nativeEvent.layout.x)}>
              <Chip
                label={`${c} ${store.tagged[c]?.length ?? 0}`}
                active={tab === c}
                onPress={() => { setSlide(0); setTab(c); }}
                onLongPress={() => categoryMenu(c)}
              />
            </View>
          ))}
          <Chip
            label="New"
            icon="add"
            active={false}
            onPress={() =>
              setPrompt({
                title: 'New category',
                initial: '',
                onSave: (v) => {
                  store.addCategory(v);
                  setTab(v);
                  setPrompt(null);
                },
              })
            }
          />
        </ScrollView>
      )}

      <GestureDetector gesture={flip}>
        <Animated.View
          key={section === 'lists' ? `l:${tab}` : `a:${album?.id ?? ''}`}
          entering={slide > 0 ? SlideInRight.duration(220) : slide < 0 ? SlideInLeft.duration(220) : undefined}
          style={{ flex: 1 }}
        >
      {section === 'lists' && (
        <PhotoGrid
          items={data}
          selected={selected}
          onSelect={setSelected}
          onOpen={setOpen}
          trashIds={store.trashIds}
          inAlbum={(id) => !!store.movedTo[id]}
          bottomPad={insets.bottom + (selecting ? 110 : 24)}
          header={
            selecting ? (
              <View />
            ) : (
              <View>
                {mode !== 'apps' && (
                <View style={[styles.autoRow, wide && { maxWidth: 420 }]}>
                  <Ionicons name="images-outline" size={18} color={colors.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.autoTitle} numberOfLines={1}>{IS_DESKTOP ? 'Folder' : 'Gallery album'} "{albumName}"</Text>
                    <Text style={styles.autoSub}>{IS_DESKTOP ? 'New items in this list also move into the folder.' : 'Auto-add new photos here to the album. Your phone asks each time.'}</Text>
                  </View>
                  <Switch
                    value={!!store.autoAlbum[tab]}
                    onValueChange={(v) => {
                      tap();
                      store.setAutoAlbum(tab, v);
                    }}
                    trackColor={{ true: colors.accent, false: colors.surface2 }}
                    thumbColor="#fff"
                  />
                </View>
                )}
                {mode !== 'apps' && data.length > 0 && (
                  <View style={[styles.syncBox, wide && { width: 420 }]}>
                    {pendingSync.length > 0 ? (
                      <GradientButton
                        label={syncing ? 'Moving…' : `${IS_DESKTOP ? 'Turn into folder' : 'Turn into gallery album'} (${pendingSync.length})`}
                        icon="cloud-upload"
                        colorsList={['#7B61FF', '#C84BFF']}
                        onPress={sync}
                        disabled={syncing}
                      />
                    ) : (
                      <View style={styles.syncedRow}>
                        <Ionicons name="checkmark-circle" size={18} color={colors.keep} />
                        <Text style={styles.syncedText}>All in your {IS_DESKTOP ? 'folder' : 'gallery album'} "{albumName}"</Text>
                      </View>
                    )}
                  </View>
                )}
                {status}
                {onRethink && data.length > 0 && (
                  <Pressable onPress={() => { tap(); onRethink(tab); }} style={[styles.rethinkBtn, wide && { maxWidth: 420 }]}>
                    <Ionicons name="refresh-circle" size={18} color={colors.gold} />
                    <Text style={styles.rethinkBtnText}>
                      Rethink {tab === FAV ? 'Favorites' : tab} ({data.length})
                    </Text>
                    <Ionicons name="chevron-forward" size={16} color={colors.muted} />
                  </Pressable>
                )}
                {data.length === 0 && (
                  <View style={styles.center}>
                    <Text style={{ fontSize: 56 }}>{tab === FAV ? '⭐' : '🗂️'}</Text>
                    <Text style={styles.emptyTitle}>{tab === FAV ? 'No favorites yet' : `Nothing in ${tab} yet`}</Text>
                    <Text style={styles.emptySub}>
                      {tab === FAV
                        ? 'Swipe a card up or tap the star to save it here.'
                        : 'Tap the folder button on a card and pick this category.'}
                    </Text>
                  </View>
                )}
              </View>
            )
          }
        />
      )}

      {section === 'albums' && !album && (
        albums === null ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
        ) : (
          <FlatList
            data={shownAlbums ?? []}
            key={albumCols}
            numColumns={albumCols}
            columnWrapperStyle={albumCols > 1 ? { gap: 12 } : undefined}
            keyExtractor={(a) => a.id}
            ListHeaderComponent={status || undefined}
            contentContainerStyle={{ padding: wide ? 28 : 16, paddingTop: 16, gap: wide ? 12 : 10, paddingBottom: insets.bottom + 24 }}
            renderItem={({ item: a }) => (
              <AlbumRow
                cols={albumCols}
                album={a}
                onPress={() => {
                  tap();
                  setAlbum(a);
                  loadAlbumItems(a);
                }}
                onMenu={() => albumMenu(a)}
              />
            )}
          />
        )
      )}

      {section === 'albums' && album && (
        albumItems === null ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
        ) : (
          <PhotoGrid
            items={albumItems}
            selected={selected}
            onSelect={setSelected}
            onOpen={setOpen}
            trashIds={store.trashIds}
            bottomPad={insets.bottom + (selecting ? 110 : 24)}
            header={status || undefined}
          />
        )
      )}

        </Animated.View>
      </GestureDetector>

      {selecting && <SelectionBar actions={barActions} />}

      <Viewer
        items={data}
        index={open}
        onClose={() => setOpen(null)}
        actions={viewerActions}
        onUninstall={async (it) => {
          const gone = await removeItems('apps', [it]);
          if (gone.length) {
            store.onDeleted(gone);
            setOpen(null);
            setMsg(`${it.filename} uninstalled`);
          }
        }}
      />
      <OrganizeSheet
        visible={organizing}
        count={selItems.length}
        busy={busy}
        onClose={() => !busy && setOrganizing(false)}
        onPick={onBulkOrganize}
      />
      <Menu title={menu?.title ?? null} options={menu?.options ?? []} onClose={() => setMenu(null)} />
      <NamePrompt
        title={prompt?.title ?? null}
        initial={prompt?.initial ?? ''}
        onSave={(v) => prompt?.onSave(v)}
        onClose={() => setPrompt(null)}
      />
    </View>
  );
}

function AlbumRow({ album, onPress, onMenu, cols = 1 }: { album: Album; onPress: () => void; onMenu: () => void; cols?: number }) {
  const mode = useMode();
  const [cover, setCover] = useState<Item | null>(null);
  useEffect(() => {
    if (mode === 'files' || mode === 'audio') return;
    if (IS_DESKTOP) {
      // Desktop albums are folders: the newest picture inside is the cover.
      fetchAlbumItems(mode, album)
        .then((items) => setCover(items[0] ?? null))
        .catch(() => {});
      return;
    }
    ML.getAssetsAsync({ album: album.id, first: 1, mediaType: [ML.MediaType.photo, ML.MediaType.video] })
      .then((r) => {
        const a = r.assets[0];
        setCover(a ? ({ id: a.id, uri: a.uri, isVideo: a.mediaType === 'video' } as Item) : null);
      })
      .catch(() => {});
  }, [album.id, mode]);
  return (
    <Pressable onPress={onPress} onLongPress={onMenu} style={({ pressed }) => [styles.albumRow, cols > 1 && { flex: 1, maxWidth: `${100 / cols}%` }, pressed && { opacity: 0.7 }]}>
      <View style={styles.cover}>
        {mode === 'files' || mode === 'audio' ? (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
            <Ionicons name="folder" size={30} color={colors.accent} />
          </View>
        ) : (
          cover &&
          (cover.isVideo ? (
            <VideoThumb item={cover} size={160} />
          ) : (
            <Image source={{ uri: cover.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ))
        )}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.albumTitle} numberOfLines={1}>{album.title}</Text>
        <Text style={styles.albumCount}>{album.count} items</Text>
      </View>
      <Pressable onPress={onMenu} hitSlop={12} style={styles.back}>
        <Ionicons name="ellipsis-horizontal" size={20} color={colors.text} />
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 12, paddingBottom: 6 },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 28, fontWeight: '900' },
  sub: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 10,
    height: 42,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  toolsWide: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 28, marginTop: 10 },
  segmentWide: { marginHorizontal: 0, marginTop: 0, width: 300 },
  searchWide: { marginHorizontal: 0, marginTop: 0, width: 320 },
  searchInput: { flex: 1, color: colors.text, fontSize: 14, paddingVertical: 0 },
  segment: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 8,
    padding: 4,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segBtn: { flex: 1, flexDirection: 'row', gap: 6, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.accent },
  segText: { color: colors.muted, fontWeight: '800', fontSize: 14 },
  tabs: { gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  rethinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    marginBottom: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,209,102,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,209,102,0.4)',
  },
  rethinkBtnText: { flex: 1, color: colors.text, fontWeight: '800' },
  autoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  autoTitle: { color: colors.text, fontWeight: '800', fontSize: 14 },
  autoSub: { color: colors.muted, fontSize: 11, marginTop: 2 },
  syncBox: { paddingBottom: 12 },
  syncedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  syncedText: { color: colors.keep, fontWeight: '700', fontSize: 13 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingBottom: 12 },
  msg: { color: colors.gold, fontSize: 12, textAlign: 'center', flexShrink: 1 },
  center: { alignItems: 'center', justifyContent: 'center', padding: 30 },
  emptyTitle: { color: colors.text, fontSize: 22, fontWeight: '900', marginTop: 12, textAlign: 'center' },
  emptySub: { color: colors.muted, fontSize: 15, textAlign: 'center', marginTop: 8, lineHeight: 22 },
  albumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 10,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cover: { width: 64, height: 64, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.surface2 },
  albumTitle: { color: colors.text, fontWeight: '800', fontSize: 16 },
  albumCount: { color: colors.muted, fontSize: 12, marginTop: 2 },
});
