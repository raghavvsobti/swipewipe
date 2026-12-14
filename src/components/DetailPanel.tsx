import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PANEL_W } from '../layout';
import type { Item } from '../media';
import { IS_DESKTOP, MONO, shortPath } from '../platform';
import { pathOf } from '../source';
import { colors, formatBytes, formatDate, formatDuration } from '../theme';
import { AppThumb } from './AppView';
import { AudioThumb } from './AudioView';
import { FileThumb, kindInfo } from './FileView';
import { tap } from './ui';
import { VideoThumb } from './VideoThumb';

type Props = {
  item?: Item;
  /** The cards after this one, in order. */
  next: Item[];
  onJump: (item: Item) => void;
  folder?: string;
  cats?: string[];
  fav?: boolean;
  onReveal?: () => void;
  onOpen?: () => void;
  trashCount: number;
  trashBytes: number;
  onTrash: () => void;
  keys: { key: string; does: string }[];
};

function Thumb({ item }: { item: Item }) {
  if (item.isAudio) return <AudioThumb item={item} />;
  if (item.isApp) return <AppThumb item={item} />;
  if (item.isFile) return <FileThumb item={item} />;
  if (item.isVideo) return <VideoThumb item={item} size={256} />;
  return <Image source={{ uri: item.uri }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={`up-${item.id}`} />;
}

function Fact({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={[styles.factValue, mono && styles.mono]} selectable>
        {value}
      </Text>
    </View>
  );
}

const typeOf = (item: Item) =>
  item.isApp ? 'App' : item.isAudio ? 'Audio' : item.isFile ? kindInfo(item).label : item.isVideo ? 'Video' : 'Photo';

/** Large screens: the facts about the card on top, what comes next, and the trash so far. */
export function DetailPanel({ item, next, onJump, folder, cats, fav, onReveal, onOpen, trashCount, trashBytes, onTrash, keys }: Props) {
  return (
    <View style={styles.root}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        {item ? (
          <View>
            <Text style={styles.type}>{typeOf(item)}</Text>
            <Text style={styles.name} numberOfLines={3} selectable>
              {item.filename || 'Untitled'}
            </Text>
            {(fav || !!cats?.length) && (
              <View style={styles.tags}>
                {fav && (
                  <View style={[styles.tag, { borderColor: colors.gold }]}>
                    <Ionicons name="star" size={11} color={colors.gold} />
                    <Text style={styles.tagText}>Favorite</Text>
                  </View>
                )}
                {cats?.map((c) => (
                  <View key={c} style={styles.tag}>
                    <Text style={styles.tagText}>{c}</Text>
                  </View>
                ))}
              </View>
            )}

            <View style={styles.facts}>
              {!item.isApp && <Fact label={item.isAudio ? 'Added' : 'Date'} value={formatDate(item.creationTime)} />}
              {!!item.size && <Fact label="Size" value={formatBytes(item.size)} />}
              {!item.isFile && !item.isApp && !item.isAudio && item.width > 0 && <Fact label="Dimensions" value={`${item.width} × ${item.height}`} />}
              {(item.isVideo || item.isAudio) && item.duration > 0 && <Fact label="Length" value={formatDuration(item.duration)} />}
              {!!item.artist && <Fact label="Artist" value={item.artist} />}
              {!!item.album && <Fact label="Album" value={item.album} />}
              {!!item.version && <Fact label="Version" value={item.version} />}
              {!!item.lastUsed && <Fact label="Last used" value={formatDate(item.lastUsed)} />}
              {IS_DESKTOP ? <Fact label="Path" value={shortPath(pathOf(item))} mono /> : !!folder && <Fact label={item.isFile ? 'Folder' : 'Album'} value={folder} />}
            </View>

            <View style={styles.btnRow}>
              {onOpen && (
                <Pressable onPress={() => { tap(); onOpen(); }} style={({ pressed }) => [styles.btn, pressed && { opacity: 0.7 }]}>
                  <Ionicons name="expand-outline" size={15} color={colors.text} />
                  <Text style={styles.btnText}>Open</Text>
                </Pressable>
              )}
              {onReveal && (
                <Pressable onPress={() => { tap(); onReveal(); }} style={({ pressed }) => [styles.btn, pressed && { opacity: 0.7 }]}>
                  <Ionicons name="folder-open-outline" size={15} color={colors.text} />
                  <Text style={styles.btnText}>{IS_DESKTOP ? 'Show in folder' : 'Open in gallery'}</Text>
                </Pressable>
              )}
            </View>
          </View>
        ) : (
          <View>
            <Text style={styles.name}>No card on top</Text>
            <Text style={styles.empty}>Pick another filter above the cards to keep going.</Text>
          </View>
        )}

        {next.length > 0 && (
          <View>
            <Text style={styles.head}>Up next</Text>
            <View style={styles.grid}>
              {next.map((n) => (
                <Pressable key={n.id} onPress={() => { tap(); onJump(n); }} style={({ pressed }) => [styles.cell, pressed && { opacity: 0.7 }]} accessibilityLabel={`Jump to ${n.filename}`}>
                  <Thumb item={n} />
                </Pressable>
              ))}
            </View>
          </View>
        )}

        <View>
          <Text style={styles.head}>Trash</Text>
          <Pressable onPress={() => { tap(); onTrash(); }} style={({ pressed }) => [styles.trash, pressed && { opacity: 0.7 }]}>
            <Ionicons name="trash-outline" size={18} color={trashCount ? colors.del : colors.muted} />
            <View style={{ flex: 1 }}>
              <Text style={styles.trashTitle}>{trashCount ? `${trashCount.toLocaleString()} waiting` : 'Empty'}</Text>
              <Text style={styles.trashSub}>{trashCount ? `${formatBytes(trashBytes)} to free` : 'Wiped cards land here first'}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.muted} />
          </Pressable>
        </View>

        {keys.length > 0 && (
          <View>
            <Text style={styles.head}>Keys</Text>
            <View style={styles.keys}>
              {keys.map((k) => (
                <View key={k.key} style={styles.keyRow}>
                  <View style={styles.cap}>
                    <Text style={styles.capText}>{k.key}</Text>
                  </View>
                  <Text style={styles.keyDoes}>{k.does}</Text>
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: PANEL_W, borderLeftWidth: 1, borderLeftColor: colors.border, backgroundColor: 'rgba(14,14,24,0.6)' },
  body: { padding: 20, gap: 26 },
  type: { color: colors.accent2, fontSize: 12, fontWeight: '800' },
  name: { color: colors.text, fontSize: 19, fontWeight: '800', lineHeight: 25, marginTop: 4 },
  empty: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 6 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: colors.accent, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  tagText: { color: colors.text, fontSize: 11, fontWeight: '700' },
  facts: { marginTop: 16, borderTopWidth: 1, borderTopColor: colors.border },
  fact: { flexDirection: 'row', gap: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.border },
  factLabel: { width: 84, color: colors.muted, fontSize: 13, fontWeight: '600' },
  factValue: { flex: 1, color: colors.text, fontSize: 13, fontWeight: '700' },
  mono: { fontFamily: MONO, fontSize: 12, fontWeight: '400', lineHeight: 17 },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border },
  btnText: { color: colors.text, fontSize: 13, fontWeight: '700' },
  head: { color: colors.muted, fontSize: 12, fontWeight: '700', marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cell: { width: (PANEL_W - 40 - 12 - 2) / 3, aspectRatio: 1, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.surface },
  trash: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  trashTitle: { color: colors.text, fontSize: 14, fontWeight: '800' },
  trashSub: { color: colors.muted, fontSize: 12, marginTop: 1 },
  keys: { gap: 8 },
  keyRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cap: { minWidth: 30, height: 24, paddingHorizontal: 7, borderRadius: 6, backgroundColor: colors.surface2, borderWidth: 1, borderBottomWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  capText: { color: colors.text, fontSize: 12, fontWeight: '800' },
  keyDoes: { color: colors.muted, fontSize: 13, fontWeight: '600' },
});
