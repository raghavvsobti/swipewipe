import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { openInGallery, shareItem, type Item } from '../media';
import { colors, formatBytes, formatDate } from '../theme';
import { Backdrop, FullPhoto, ViewerVideo } from './Media';

type Props = {
  item: Item | null;
  onClose: () => void;
  actionLabel?: string;
  onAction?: () => void;
};

export function Viewer({ item, onClose, actionLabel, onAction }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={!!item} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      {item && (
        <View style={styles.root}>
          <Backdrop item={item} />
          {item.isVideo ? <ViewerVideo item={item} /> : <FullPhoto item={item} />}
          <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
            <Pressable onPress={onClose} hitSlop={12} style={styles.close}>
              <Ionicons name="close" size={24} color="#fff" />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={styles.date}>{formatDate(item.creationTime)}</Text>
              <Text style={styles.meta} numberOfLines={1}>
                {item.width}×{item.height} · {formatBytes(item.size)} · {item.filename}
              </Text>
            </View>
            <Pressable onPress={() => openInGallery(item).catch(() => {})} hitSlop={12} style={styles.close}>
              <Ionicons name="open-outline" size={22} color="#fff" />
            </Pressable>
            <Pressable onPress={() => shareItem(item).catch(() => {})} hitSlop={12} style={styles.close}>
              <Ionicons name="share-social" size={22} color="#fff" />
            </Pressable>
          </View>
          {actionLabel && onAction && (
            <View style={[styles.bottom, { paddingBottom: insets.bottom + 20 }]}>
              <Pressable onPress={onAction} style={styles.action}>
                <Ionicons name="remove-circle-outline" size={18} color={colors.del} />
                <Text style={styles.actionText}>{actionLabel}</Text>
              </Pressable>
            </View>
          )}
        </View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  close: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  date: { color: '#fff', fontSize: 17, fontWeight: '800' },
  meta: { color: 'rgba(255,255,255,0.7)', fontSize: 12, marginTop: 2 },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, alignItems: 'center' },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(21,21,34,0.92)',
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
  },
  actionText: { color: colors.text, fontWeight: '800', fontSize: 14 },
});
