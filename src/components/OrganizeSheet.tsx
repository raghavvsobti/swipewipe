import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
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
import { ML } from '../media';
import { useStore } from '../store';
import { colors } from '../theme';
import { tap } from './ui';

export type OrganizePick =
  | { type: 'fav' }
  | { type: 'share' }
  | { type: 'gallery' }
  | { type: 'tag'; cat: string }
  | { type: 'album'; album: ML.Album }
  | { type: 'newAlbum'; name: string };

type Props = { visible: boolean; onClose: () => void; onPick: (p: OrganizePick) => void; busy?: boolean };

export function OrganizeSheet({ visible, onClose, onPick, busy }: Props) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const store = useStore();
  const [albums, setAlbums] = useState<ML.Album[] | null>(null);
  const [newCat, setNewCat] = useState('');
  const [newAlbum, setNewAlbum] = useState('');
  const [catInput, setCatInput] = useState(false);
  const [albumInput, setAlbumInput] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setCatInput(false);
    setAlbumInput(false);
    ML.getAlbumsAsync()
      .then((a) => setAlbums([...a].sort((x, y) => y.assetCount - x.assetCount)))
      .catch(() => setAlbums([]));
  }, [visible]);

  const pick = (p: OrganizePick) => {
    tap();
    onPick(p);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.scrim} onPress={onClose} />
      <KeyboardAvoidingView behavior="padding" style={styles.wrap} pointerEvents="box-none">
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.grabber} />
          <ScrollView style={{ maxHeight: height * 0.78 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>Organize</Text>
          <Text style={styles.sub}>Pick where this one goes. It counts as kept.</Text>

          <Pressable onPress={() => pick({ type: 'fav' })} style={styles.favRow}>
            <Ionicons name="star" size={20} color={colors.gold} />
            <Text style={styles.favText}>Add to Favorites</Text>
            <Text style={styles.favHint}>or swipe up</Text>
          </Pressable>

          <Pressable onPress={() => pick({ type: 'share' })} style={[styles.favRow, styles.shareRow]}>
            <Ionicons name="share-social" size={20} color={colors.keep2} />
            <Text style={styles.favText}>Share</Text>
            <Text style={styles.favHint}>WhatsApp, Instagram, anywhere</Text>
          </Pressable>

          <Pressable onPress={() => pick({ type: 'gallery' })} style={[styles.favRow, styles.galleryRow]}>
            <Ionicons name="open-outline" size={20} color={colors.keep} />
            <Text style={styles.favText}>Open in gallery</Text>
            <Text style={styles.favHint}>edit, set as wallpaper</Text>
          </Pressable>

          <Text style={styles.section}>CATEGORY</Text>
          <View style={styles.wrapRow}>
            {store.categories.map((c) => (
              <Pressable key={c} onPress={() => pick({ type: 'tag', cat: c })} style={styles.chip}>
                {store.autoAlbum[c] && <Ionicons name="images" size={13} color={colors.accent} />}
                <Text style={styles.chipText}>{c}</Text>
                {!!store.tagged[c]?.length && <Text style={styles.chipCount}>{store.tagged[c].length}</Text>}
              </Pressable>
            ))}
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
                  pick({ type: 'tag', cat: n });
                }}
              >
                <Ionicons name="checkmark" size={20} color="#fff" />
              </Pressable>
            </View>
          )}

          <Text style={styles.section}>MOVE TO PHONE ALBUM</Text>
          {albums === null || busy ? (
            <ActivityIndicator color={colors.accent} style={{ marginVertical: 12 }} />
          ) : (
            <View style={styles.wrapRow}>
              {!albumInput && (
                <Pressable onPress={() => setAlbumInput(true)} style={[styles.chip, styles.chipNew]}>
                  <Ionicons name="add" size={16} color={colors.accent} />
                  <Text style={[styles.chipText, { color: colors.accent }]}>New album</Text>
                </Pressable>
              )}
              {albums.map((a) => (
                <Pressable key={a.id} onPress={() => pick({ type: 'album', album: a })} style={styles.chip}>
                  <Ionicons name="folder-outline" size={14} color={colors.muted} />
                  <Text style={styles.chipText}>{a.title}</Text>
                  <Text style={styles.chipCount}>{a.assetCount}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {albumInput && (
            <View style={styles.inputRow}>
              <TextInput
                autoFocus
                value={newAlbum}
                onChangeText={setNewAlbum}
                placeholder="Album name"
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
          <Text style={styles.note}>Moving to an album changes the file on your phone. Android asks you to confirm.</Text>
          </ScrollView>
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
  favRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255,209,102,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,209,102,0.4)',
  },
  galleryRow: { marginTop: 10, backgroundColor: 'rgba(0,245,160,0.08)', borderColor: 'rgba(0,245,160,0.4)' },
  shareRow: { marginTop: 10, backgroundColor: 'rgba(0,217,245,0.08)', borderColor: 'rgba(0,217,245,0.4)' },
  favText: { color: colors.text, fontWeight: '800', fontSize: 15, flex: 1 },
  favHint: { color: colors.muted, fontSize: 12 },
  section: { color: colors.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginTop: 20, marginBottom: 10 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipNew: { borderStyle: 'dashed', borderColor: colors.accent },
  chipText: { color: colors.text, fontWeight: '700', fontSize: 14 },
  chipCount: { color: colors.muted, fontSize: 12, fontWeight: '700' },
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
  note: { color: colors.muted, fontSize: 11, marginTop: 14, lineHeight: 16 },
});
