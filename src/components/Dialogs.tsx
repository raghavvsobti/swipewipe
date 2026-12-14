import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { dialogBox, dialogWrap, useLayout } from '../layout';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme';
import { tap } from './ui';

export type MenuOption = {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  color?: string;
  note?: string;
  onPress: () => void;
};

/** Bottom menu with a title and a list of options. */
export function Menu({ title, options, onClose }: { title: string | null; options: MenuOption[]; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  return (
    <Modal visible={!!title} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent supportedOrientations={['portrait', 'landscape']}>
      <Pressable style={styles.scrim} onPress={onClose} />
      <View style={[styles.bottomWrap, wide && dialogWrap]} pointerEvents="box-none">
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }, wide && dialogBox, wide && { width: 420 }]}>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          {options.map((o) => (
            <Pressable
              key={o.label}
              onPress={() => {
                tap();
                onClose();
                o.onPress();
              }}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
            >
              <Ionicons name={o.icon} size={20} color={o.color ?? colors.text} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowText, o.color ? { color: o.color } : null]}>{o.label}</Text>
                {!!o.note && <Text style={styles.note}>{o.note}</Text>}
              </View>
            </Pressable>
          ))}
          <Pressable onPress={onClose} style={styles.cancel}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/** Text prompt for naming or renaming. */
export function NamePrompt({
  title,
  initial,
  onSave,
  onClose,
}: {
  title: string | null;
  initial: string;
  onSave: (name: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(initial);
  useEffect(() => setValue(initial), [initial, title]);
  return (
    <Modal visible={!!title} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent supportedOrientations={['portrait', 'landscape']}>
      <Pressable style={styles.scrim} onPress={onClose} />
      <KeyboardAvoidingView behavior="padding" style={styles.centerWrap} pointerEvents="box-none">
        <View style={[styles.card, styles.cardWide]}>
          <Text style={styles.title}>{title}</Text>
          <TextInput
            autoFocus
            value={value}
            onChangeText={setValue}
            style={styles.input}
            maxLength={40}
            placeholder="Name"
            placeholderTextColor={colors.muted}
            selectTextOnFocus
          />
          <View style={styles.btnRow}>
            <Pressable onPress={onClose} style={[styles.btn, { backgroundColor: colors.surface2 }]}>
              <Text style={styles.btnText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                const v = value.trim();
                if (!v) return;
                onSave(v);
              }}
              style={[styles.btn, { backgroundColor: colors.accent }]}
            >
              <Text style={styles.btnText}>Save</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' },
  bottomWrap: { flex: 1, justifyContent: 'flex-end' },
  centerWrap: { flex: 1, justifyContent: 'center', padding: 24 },
  cardWide: { width: 440, maxWidth: '100%', alignSelf: 'center' },
  sheet: {
    backgroundColor: colors.bg2,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  card: { backgroundColor: colors.bg2, borderRadius: 24, padding: 20, borderWidth: 1, borderColor: colors.border },
  title: { color: colors.text, fontSize: 20, fontWeight: '900', marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  rowText: { color: colors.text, fontSize: 16, fontWeight: '700' },
  note: { color: colors.muted, fontSize: 12, marginTop: 2 },
  cancel: { marginTop: 6, height: 48, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: colors.text, fontWeight: '800' },
  input: {
    height: 50,
    borderRadius: 14,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 16,
  },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  btn: { flex: 1, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
