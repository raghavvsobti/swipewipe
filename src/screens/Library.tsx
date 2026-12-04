import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chip, tap } from '../components/ui';
import { Viewer } from '../components/Viewer';
import type { Item } from '../media';
import { useStore } from '../store';
import { colors } from '../theme';

const FAV = '__fav__';

export function Library({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const store = useStore();
  const [tab, setTab] = useState<string>(FAV);
  const [open, setOpen] = useState<Item | null>(null);
  const gap = 6;
  const cell = (width - 32 - gap * 2) / 3;

  const data = tab === FAV ? store.favorites : store.tagged[tab] ?? [];
  const isCustom = tab !== FAV;

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <Pressable onPress={() => { tap(); onBack(); }} hitSlop={12} style={styles.back}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Library</Text>
          <Text style={styles.sub}>Favorites and categories you picked</Text>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.tabs}>
        <Chip label={`Favorites ${store.favorites.length}`} icon="star" active={tab === FAV} onPress={() => setTab(FAV)} />
        {store.categories.map((c) => (
          <Chip key={c} label={`${c} ${store.tagged[c]?.length ?? 0}`} active={tab === c} onPress={() => setTab(c)} />
        ))}
      </ScrollView>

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
          renderItem={({ item }) => (
            <Pressable
              onPress={() => setOpen(item)}
              style={({ pressed }) => [styles.cell, { width: cell, height: cell, opacity: pressed ? 0.7 : 1 }]}
            >
              <Image source={{ uri: item.uri }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={item.id} />
              {item.isVideo && <Ionicons name="play-circle" size={22} color="#fff" style={styles.play} />}
            </Pressable>
          )}
        />
      )}

      <Viewer
        item={open}
        onClose={() => setOpen(null)}
        actionLabel={tab === FAV ? 'Remove from Favorites' : `Remove from ${tab}`}
        onAction={() => {
          if (!open) return;
          if (tab === FAV) store.unfavorite(open.id);
          else store.untag(tab, open.id);
          setOpen(null);
        }}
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
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 },
  emptyTitle: { color: colors.text, fontSize: 22, fontWeight: '900', marginTop: 12, textAlign: 'center' },
  emptySub: { color: colors.muted, fontSize: 15, textAlign: 'center', marginTop: 8, lineHeight: 22 },
  removeCat: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 24, padding: 10 },
  removeCatText: { color: colors.del, fontWeight: '700' },
});
