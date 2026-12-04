import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Switch, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chip, GradientButton, tap } from '../components/ui';
import { Viewer } from '../components/Viewer';
import { describeError, moveToAlbum } from '../media';
import { FAV_LIST, useStore } from '../store';
import { colors } from '../theme';

const FAV = FAV_LIST;

export function Library({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const store = useStore();
  const [tab, setTab] = useState<string>(FAV);
  const [open, setOpen] = useState<number | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [msg, setMsg] = useState('');
  const gap = 6;
  const cell = (width - 32 - gap * 2) / 3;

  const data = tab === FAV ? store.favorites : store.tagged[tab] ?? [];
  const isCustom = tab !== FAV;
  const albumName = tab === FAV ? 'Favorites' : tab;
  const syncedIds = new Set(store.synced[tab] ?? []);
  const pendingSync = data.filter((i) => !syncedIds.has(i.id));

  const sync = async () => {
    if (!pendingSync.length) return;
    // A photo already moved into another album stays there, so nothing gets duplicated.
    const elsewhere = pendingSync.filter((i) => store.movedTo[i.id] && store.movedTo[i.id] !== albumName);
    const toMove = pendingSync.filter((i) => !elsewhere.includes(i));
    setSyncing(true);
    setMsg('');
    try {
      const moved = toMove.length ? await moveToAlbum(toMove, albumName) : {};
      if (toMove.length) store.markSynced(tab, albumName, toMove.map((i) => i.id), moved);
      if (elsewhere.length) store.markListDone(tab, elsewhere.map((i) => i.id));
      const skipped = elsewhere.length ? ` ${elsewhere.length} skipped, they already sit in another album.` : '';
      setMsg(`${toMove.length} moved to "${albumName}" in your gallery.${skipped}`);
    } catch (e) {
      setMsg(describeError(e));
    } finally {
      setSyncing(false);
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <Pressable onPress={() => { tap(); onBack(); }} hitSlop={12} style={styles.back}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Library</Text>
          <Text style={styles.sub}>Tap a photo to view or share it</Text>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.tabs}>
        <Chip label={`Favorites ${store.favorites.length}`} icon="star" active={tab === FAV} onPress={() => setTab(FAV)} />
        {[...store.categories]
          .sort((a, b) => {
            const r = store.recentCats;
            return (r.indexOf(a) + 1 || 1e6) - (r.indexOf(b) + 1 || 1e6);
          })
          .map((c) => (
          <Chip key={c} label={`${c} ${store.tagged[c]?.length ?? 0}`} active={tab === c} onPress={() => setTab(c)} />
        ))}
      </ScrollView>

      <View style={styles.autoRow}>
        <Ionicons name="images-outline" size={18} color={colors.accent} />
        <View style={{ flex: 1 }}>
          <Text style={styles.autoTitle}>Gallery album "{albumName}"</Text>
          <Text style={styles.autoSub}>Auto-add new photos here to the album. Android asks each time.</Text>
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

      {data.length > 0 && (
        <View style={styles.syncBox}>
          {pendingSync.length > 0 ? (
            <GradientButton
              label={syncing ? 'Moving…' : `Turn into gallery album (${pendingSync.length})`}
              icon="cloud-upload"
              colorsList={['#7B61FF', '#C84BFF']}
              onPress={sync}
              disabled={syncing}
            />
          ) : (
            <View style={styles.syncedRow}>
              <Ionicons name="checkmark-circle" size={18} color={colors.keep} />
              <Text style={styles.syncedText}>All in your gallery album "{albumName}"</Text>
            </View>
          )}
          {!!msg && <Text style={styles.msg}>{msg}</Text>}
        </View>
      )}

      {data.length === 0 ? (
        <View style={styles.center}>
          <Text style={{ fontSize: 56 }}>{tab === FAV ? '⭐' : '🗂️'}</Text>
          <Text style={styles.emptyTitle}>{tab === FAV ? 'No favorites yet' : `Nothing in ${tab} yet`}</Text>
          <Text style={styles.emptySub}>
            {tab === FAV ? 'Swipe a card up or tap the star to save it here.' : 'Tap the folder button on a card and pick this category.'}
          </Text>
          {isCustom && (
            <Pressable
              onPress={() => {
                tap();
                store.removeCategory(tab);
                setTab(FAV);
              }}
              style={styles.removeCat}
            >
              <Ionicons name="trash-outline" size={16} color={colors.del} />
              <Text style={styles.removeCatText}>Remove category</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <FlatList
          data={data}
          keyExtractor={(i) => i.id}
          numColumns={3}
          columnWrapperStyle={{ gap }}
          contentContainerStyle={{ paddingHorizontal: 16, gap, paddingBottom: insets.bottom + 24 }}
          renderItem={({ item, index }) => (
            <Pressable
              onPress={() => setOpen(index)}
              style={({ pressed }) => [styles.cell, { width: cell, height: cell, opacity: pressed ? 0.7 : 1 }]}
            >
              <Image source={{ uri: item.uri }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={item.id} />
              {item.isVideo && <Ionicons name="play-circle" size={22} color="#fff" style={styles.play} />}
              {store.trashIds.has(item.id) && (
                <View style={styles.trashed}>
                  <Ionicons name="trash" size={18} color="#fff" />
                  <Text style={styles.trashedText}>In trash</Text>
                </View>
              )}
              {!!store.movedTo[item.id] && (
                <View style={styles.inAlbum}>
                  <Ionicons name="folder" size={11} color={colors.keep} />
                </View>
              )}
            </Pressable>
          )}
        />
      )}

      <Viewer
        items={data}
        index={open}
        onClose={() => setOpen(null)}
        actions={[
          {
            label: (it) => (store.trashIds.has(it.id) ? 'Restore' : 'Wipe'),
            icon: 'trash-outline',
            color: colors.del,
            onPress: (it) => {
              if (store.trashIds.has(it.id)) store.restore(it.id);
              else store.apply(it, 'trash');
            },
          },
          {
            label: tab === FAV ? 'Unfavorite' : `Remove from ${tab}`,
            icon: 'remove-circle-outline',
            color: colors.muted,
            onPress: (it) => {
              if (data.length <= 1) setOpen(null);
              if (tab === FAV) store.unfavorite(it.id);
              else store.untag(tab, it.id);
            },
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 12 },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 28, fontWeight: '900' },
  sub: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  tabs: { gap: 8, paddingHorizontal: 16, paddingVertical: 14 },
  cell: { borderRadius: 14, overflow: 'hidden', backgroundColor: colors.surface },
  play: { position: 'absolute', top: 6, right: 6 },
  trashed: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(255,46,99,0.45)', alignItems: 'center', justifyContent: 'center', gap: 2,
  },
  trashedText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  inAlbum: {
    position: 'absolute', bottom: 6, left: 6, width: 20, height: 20, borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center',
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 },
  emptyTitle: { color: colors.text, fontSize: 22, fontWeight: '900', marginTop: 12, textAlign: 'center' },
  emptySub: { color: colors.muted, fontSize: 15, textAlign: 'center', marginTop: 8, lineHeight: 22 },
  autoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  autoTitle: { color: colors.text, fontWeight: '800', fontSize: 14 },
  autoSub: { color: colors.muted, fontSize: 11, marginTop: 2 },
  syncBox: { paddingHorizontal: 16, paddingBottom: 12 },
  syncedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  syncedText: { color: colors.keep, fontWeight: '700', fontSize: 13 },
  msg: { color: colors.gold, fontSize: 12, marginTop: 8, textAlign: 'center' },
  removeCat: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 24, padding: 10 },
  removeCatText: { color: colors.del, fontWeight: '700' },
});
