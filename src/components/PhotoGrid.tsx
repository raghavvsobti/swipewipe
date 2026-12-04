import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import React from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { Item } from '../media';
import { FileThumb } from './FileView';
import { colors } from '../theme';

type Props = {
  items: Item[];
  selected: Set<string>;
  onSelect: (next: Set<string>) => void;
  onOpen: (index: number) => void;
  trashIds?: Set<string>;
  inAlbum?: (id: string) => boolean;
  bottomPad?: number;
  header?: React.ReactElement;
};

/** 3-column grid. Long-press starts selecting; then taps add or remove. */
export function PhotoGrid({ items, selected, onSelect, onOpen, trashIds, inAlbum, bottomPad = 24, header }: Props) {
  const { width } = useWindowDimensions();
  const gap = 6;
  const cell = (width - 32 - gap * 2) / 3;
  const selecting = selected.size > 0;

  const toggle = (id: string) => {
    const n = new Set(selected);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    onSelect(n);
  };

  return (
    <FlatList
      data={items}
      keyExtractor={(i) => i.id}
      numColumns={3}
      extraData={selected}
      ListHeaderComponent={header}
      columnWrapperStyle={{ gap }}
      contentContainerStyle={{ paddingHorizontal: 16, gap, paddingBottom: bottomPad }}
      renderItem={({ item, index }) => {
        const on = selected.has(item.id);
        return (
          <Pressable
            onPress={() => (selecting ? toggle(item.id) : onOpen(index))}
            onLongPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              toggle(item.id);
            }}
            delayLongPress={300}
            style={({ pressed }) => [styles.cell, { width: cell, height: cell, opacity: pressed ? 0.75 : 1 }]}
          >
            {item.isFile ? (
              <FileThumb item={item} />
            ) : (
              <Image source={{ uri: item.uri }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={item.id} />
            )}
            {item.isVideo && <Ionicons name="play-circle" size={22} color="#fff" style={styles.play} />}
            {trashIds?.has(item.id) && (
              <View style={styles.trashed}>
                <Ionicons name="trash" size={18} color="#fff" />
                <Text style={styles.trashedText}>In trash</Text>
              </View>
            )}
            {inAlbum?.(item.id) && (
              <View style={styles.inAlbum}>
                <Ionicons name="folder" size={11} color={colors.keep} />
              </View>
            )}
            {selecting && (
              <View style={[styles.selectRing, on && styles.selectOn]}>
                <View style={[styles.check, on && styles.checkOn]}>
                  {on && <Ionicons name="checkmark" size={14} color="#fff" />}
                </View>
              </View>
            )}
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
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
  selectRing: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 14 },
  selectOn: { borderWidth: 3, borderColor: colors.accent, backgroundColor: 'rgba(123,97,255,0.25)' },
  check: {
    position: 'absolute', top: 6, left: 6, width: 22, height: 22, borderRadius: 11,
    borderWidth: 2, borderColor: '#fff', backgroundColor: 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
});
