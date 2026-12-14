import { IS_DESKTOP } from '../platform';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { dialogBox, dialogWrap, useLayout } from '../layout';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Item } from '../media';
import { useMode } from '../mode';
import { listAlbums, pathOf, type Album } from '../source';
import { useStore } from '../store';
import { colors, recentThenAlpha } from '../theme';
import { tap } from './ui';

export type OrganizePick =
  | { type: 'fav' }
  | { type: 'share' }
  | { type: 'gallery' }
  | { type: 'tags'; cats: string[] }
  | { type: 'album'; album: Album }
  | { type: 'newAlbum'; name: string };

type Props = {
  visible: boolean;
  item?: Item;
  count?: number;
  onClose: () => void;
  onPick: (p: OrganizePick) => void;
  busy?: boolean;
};

/** Sort names so recently used ones come first, the rest keep their order. */
const recentFirst = recentThenAlpha;

let lastTab: 'cats' | 'albums' = 'cats';

export function OrganizeSheet({ visible, item, count, onClose, onPick, busy }: Props) {
  const bulk = (count ?? 0) > 0;
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  const { height } = useWindowDimensions();
  const store = useStore();
  const [albums, setAlbums] = useState<Album[] | null>(null);
  const mode = useMode();
  const files = mode === 'files' || mode === 'audio';
  const apps = mode === 'apps';
  const [q, setQ] = useState('');
  const [tab, setTabState] = useState<'cats' | 'albums'>(lastTab);
  const setTab = (t: 'cats' | 'albums') => {
    lastTab = t;
    setTabState(t);
  };
  const showAlbums = !apps && tab === 'albums';
  const [picked, setPicked] = useState<string[]>([]);
  const [newCat, setNewCat] = useState('');
  const [newAlbum, setNewAlbum] = useState('');
  const [catInput, setCatInput] = useState(false);
  const [albumInput, setAlbumInput] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setCatInput(false);
    setAlbumInput(false);
    setPicked(item ? store.catsOf(item.id) : []);
    setQ('');
    listAlbums(mode)
      .then((a) => setAlbums([...a].sort((x, y) => y.count - x.count)))
      .catch(() => setAlbums([]));
    // Only reset when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const needle = q.trim().toLowerCase();
  const cats = useMemo(
    () => recentFirst(store.categories, (c) => c, store.recentCats).filter((c) => !needle || c.toLowerCase().includes(needle)),
    [store.categories, store.recentCats, needle],
  );
  const sortedAlbums = useMemo(
    () =>
      albums
        ? recentFirst(albums, (a) => a.title, store.recentAlbums).filter((a) => !needle || a.title.toLowerCase().includes(needle))
        : null,
    [albums, store.recentAlbums, needle],
  );
  const itemAlbumId = item ? (files ? pathOf(item).split('/').slice(0, -1).join('/') : item.albumId) : undefined;
  const currentAlbum = itemAlbumId ? albums?.find((a) => a.id === itemAlbumId)?.title : undefined;

  const pick = (p: OrganizePick) => {
    tap();
    onPick(p);
  };

  // Quick save: tapping a category arms it for 3 seconds; tap it again (or double tap) to save right away.
  const [armed, setArmed] = useState<string | null>(null);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(null), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  useEffect(() => {
    if (!visible) setArmed(null);
  }, [visible]);

  const toggle = (c: string) => {
    if (armed === c) {
      setArmed(null);
      pick({ type: 'tags', cats: picked.includes(c) ? picked : [...picked, c] });
      return;
    }
    tap();
    const on = picked.includes(c);
    setPicked((p) => (on ? p.filter((x) => x !== c) : [...p, c]));
    setArmed(on ? null : c);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent supportedOrientations={['portrait', 'landscape']}>
      <Pressable style={styles.scrim} onPress={onClose} />
      <KeyboardAvoidingView behavior="padding" style={[styles.wrap, wide && dialogWrap]} pointerEvents="box-none">
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }, wide && dialogBox]}>
          {!wide && <View style={styles.grabber} />}
          <ScrollView style={{ maxHeight: height * 0.8 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text style={styles.title}>{bulk ? `Organize ${count} items` : 'Organize'}</Text>
            <Text style={styles.sub}>
              {currentAlbum && !bulk ? `Now in ${files || IS_DESKTOP ? 'folder' : 'gallery album'} "${currentAlbum}". ` : ''}It counts as kept.
            </Text>

            <View style={styles.search}>
              <Ionicons name="search" size={16} color={colors.muted} />
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder={showAlbums ? (files ? 'Search folders' : 'Search albums') : 'Search categories'}
                placeholderTextColor={colors.muted}
                style={styles.searchInput}
              />
              {!!q && (
                <Pressable onPress={() => setQ('')} hitSlop={10}>
                  <Ionicons name="close-circle" size={16} color={colors.muted} />
                </Pressable>
              )}
            </View>

            {bulk ? (
              <View style={styles.quickRow}>
                <Pressable onPress={() => pick({ type: 'fav' })} style={[styles.quick, { borderColor: 'rgba(255,209,102,0.5)' }]}>
                  <Ionicons name="star" size={20} color={colors.gold} />
                  <Text style={styles.quickText}>Add all to Favorites</Text>
                </Pressable>
              </View>
            ) : (
            <View style={styles.quickRow}>
              <Pressable onPress={() => pick({ type: 'fav' })} style={[styles.quick, { borderColor: 'rgba(255,209,102,0.5)' }]}>
                <Ionicons name="star" size={20} color={colors.gold} />
                <Text style={styles.quickText}>Favorite</Text>
              </Pressable>
              <Pressable onPress={() => pick({ type: 'share' })} style={[styles.quick, { borderColor: 'rgba(0,217,245,0.5)' }]}>
                <Ionicons name="share-social" size={20} color={colors.keep2} />
                <Text style={styles.quickText}>Share</Text>
              </Pressable>
              <Pressable onPress={() => pick({ type: 'gallery' })} style={[styles.quick, { borderColor: 'rgba(0,245,160,0.5)' }]}>
                <Ionicons name="open-outline" size={20} color={colors.keep} />
                <Text style={styles.quickText}>{apps ? 'Open app' : files ? 'Open with' : 'Gallery'}</Text>
              </Pressable>
            </View>
            )}

            {!apps && (
              <View style={styles.tabs}>
                {(['cats', 'albums'] as const).map((t) => (
                  <Pressable key={t} onPress={() => { tap(); setTab(t); }} style={[styles.tab, tab === t && styles.tabOn]}>
                    <Ionicons
                      name={t === 'cats' ? 'pricetags' : files ? 'folder' : 'images'}
                      size={15}
                      color={tab === t ? '#fff' : colors.muted}
                    />
                    <Text style={[styles.tabText, tab === t && { color: '#fff' }]}>
                      {t === 'cats' ? `Categories${picked.length ? ` · ${picked.length}` : ''}` : files || IS_DESKTOP ? 'Folders' : 'Phone albums'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}

            {!showAlbums && (
            <>
            <Text style={styles.section}>CATEGORIES · TAP TWICE TO SAVE FAST</Text>
            <View style={styles.wrapRow}>
              {cats.map((c) => {
                const on = picked.includes(c);
                const ready = armed === c;
                return (
                  <Pressable key={c} onPress={() => toggle(c)} style={[styles.chip, on && styles.chipOn, ready && styles.chipArmed]}>
                    {on ? (
                      <Ionicons name="checkmark-circle" size={15} color="#fff" />
                    ) : (
                      store.autoAlbum[c] && <Ionicons name="images" size={13} color={colors.accent} />
                    )}
                    <Text style={[styles.chipText, on && { color: '#fff' }]}>{c}</Text>
                    {ready ? (
                      <View style={styles.saveTag}>
                        <Text style={styles.saveTagText}>Tap to save</Text>
                      </View>
                    ) : (
                      !!store.tagged[c]?.length && <Text style={[styles.chipCount, on && { color: '#fff' }]}>{store.tagged[c].length}</Text>
                    )}
                  </Pressable>
                );
              })}
              {!catInput && (
                <Pressable onPress={() => setCatInput(true)} style={[styles.chip, styles.chipNew]}>
                  <Ionicons name="add" size={16} color={colors.accent} />
                  <Text style={[styles.chipText, { color: colors.accent }]}>New</Text>
                </Pressable>
              )}
            </View>
            {catInput && (
              <View style={styles.inputRow}>
                <TextInput
                  autoFocus
                  value={newCat}
                  onChangeText={setNewCat}
                  placeholder="Category name"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                  maxLength={24}
                />
                <Pressable
                  style={styles.inputBtn}
                  onPress={() => {
                    const n = newCat.trim();
                    if (!n) return;
                    store.addCategory(n);
                    setNewCat('');
                    setCatInput(false);
                    setPicked((p) => (p.includes(n) ? p : [...p, n]));
                  }}
                >
                  <Ionicons name="checkmark" size={20} color="#fff" />
                </Pressable>
              </View>
            )}
            </>
            )}

            {showAlbums && (
            <>
            <Text style={styles.section}>{files ? 'MOVE TO FOLDER' : 'MOVE TO PHONE ALBUM'}</Text>
            {sortedAlbums === null || busy ? (
              <ActivityIndicator color={colors.accent} style={{ marginVertical: 12 }} />
            ) : (
              <View style={styles.wrapRow}>
                {!albumInput && (
                  <Pressable onPress={() => setAlbumInput(true)} style={[styles.chip, styles.chipNew]}>
                    <Ionicons name="add" size={16} color={colors.accent} />
                    <Text style={[styles.chipText, { color: colors.accent }]}>{files ? 'New folder' : 'New album'}</Text>
                  </Pressable>
                )}
                {sortedAlbums.map((a) => {
                  const here = !bulk && a.id === itemAlbumId;
                  return (
                    <Pressable
                      key={a.id}
                      disabled={here}
                      onPress={() => pick({ type: 'album', album: a })}
                      style={[styles.chip, here && styles.chipHere]}
                    >
                      <Ionicons name={here ? 'location' : 'folder-outline'} size={14} color={here ? colors.keep : colors.muted} />
                      <Text style={styles.chipText}>{a.title}</Text>
                      <Text style={styles.chipCount}>{a.count}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            {albumInput && (
              <View style={styles.inputRow}>
                <TextInput
                  autoFocus
                  value={newAlbum}
                  onChangeText={setNewAlbum}
                  placeholder={files ? 'Folder name' : 'Album name'}
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                  maxLength={40}
                />
                <Pressable
                  style={styles.inputBtn}
                  onPress={() => {
                    const n = newAlbum.trim();
                    if (!n) return;
                    setNewAlbum('');
                    pick({ type: 'newAlbum', name: n });
                  }}
                >
                  <Ionicons name="checkmark" size={20} color="#fff" />
                </Pressable>
              </View>
            )}
            </>
            )}
            <Text style={styles.note}>
              {apps
                ? 'Categories live in SwipeWipe, one app fits many. Swipe left later and empty the trash to uninstall.'
                : files
                ? 'Categories live in SwipeWipe, one file fits many. A folder move goes to Documents/<name> and never copies the file.'
                : 'Categories live in SwipeWipe, one photo fits many. A phone album moves the file itself, so a photo sits in one album and never gets copied.'}
            </Text>
          </ScrollView>
          {!showAlbums && picked.length > 0 && (
            <Pressable onPress={() => pick({ type: 'tags', cats: picked })} style={styles.done}>
              <Ionicons name="checkmark-done" size={18} color="#fff" />
              <Text style={styles.doneText}>
                Save to {picked.length === 1 ? picked[0] : `${picked.length} categories`}
              </Text>
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' },
  wrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.bg2,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  grabber: { width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border, alignSelf: 'center', marginBottom: 14 },
  title: { color: colors.text, fontSize: 24, fontWeight: '900' },
  sub: { color: colors.muted, fontSize: 13, marginTop: 4 },
  tabs: {
    flexDirection: 'row',
    marginTop: 16,
    padding: 4,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tab: { flex: 1, flexDirection: 'row', gap: 6, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.accent },
  tabText: { color: colors.muted, fontWeight: '800', fontSize: 14 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    height: 42,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 14, paddingVertical: 0 },
  quickRow: { flexDirection: 'row', gap: 8, marginTop: 16 },
  quick: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
  },
  quickText: { color: colors.text, fontWeight: '800', fontSize: 13 },
  section: { color: colors.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginTop: 20, marginBottom: 10 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipHere: { borderColor: colors.keep },
  chipNew: { borderStyle: 'dashed', borderColor: colors.accent },
  chipText: { color: colors.text, fontWeight: '700', fontSize: 14 },
  chipCount: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  done: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    height: 50,
    borderRadius: 16,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipArmed: { borderColor: colors.gold, borderWidth: 2 },
  saveTag: { backgroundColor: colors.gold, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  saveTagText: { color: '#07070D', fontSize: 11, fontWeight: '900' },
  doneText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  inputRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  input: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 15,
  },
  inputBtn: { width: 46, height: 46, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  note: { color: colors.muted, fontSize: 11, marginTop: 14, lineHeight: 16, marginBottom: 6 },
});
