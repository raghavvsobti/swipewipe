import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import SwipeWipeMedia from '../../modules/swipewipe-media';
import * as Haptics from '../haptics';

const tap = () => Haptics.selectionAsync().catch(() => {});
import { shortPath } from '../platform';
import { colors } from '../theme';

/** Desktop: folders SwipeWipe never looks inside. Names match anywhere, paths match one place. */
export function IgnoreFolders() {
  const [list, setList] = useState<string[]>([]);
  const [text, setText] = useState('');

  useEffect(() => {
    SwipeWipeMedia?.getIgnore?.().then(setList).catch(() => {});
  }, []);

  const save = (next: string[]) => {
    const clean = [...new Set(next.map((x) => x.trim()).filter(Boolean))];
    setList(clean);
    SwipeWipeMedia?.setIgnore?.(clean).then(setList).catch(() => {});
  };
  const add = () => {
    if (!text.trim()) return;
    save([...list, text]);
    setText('');
  };
  const pick = async () => {
    tap();
    const p = await SwipeWipeMedia?.pickFolder?.().catch(() => null);
    if (p) save([...list, shortPath(p)]);
  };

  return (
    <View>
      <Text style={styles.note}>
        SwipeWipe skips these. A name like node_modules skips every folder with that name. A path like ~/Work skips one folder. .git skips every code project.
      </Text>
      <View style={styles.chips}>
        {list.map((x) => (
          <View key={x} style={styles.chip}>
            <Ionicons name={/[\\/]/.test(x) || x.startsWith('~') ? 'folder' : 'pricetag'} size={12} color={colors.muted} />
            <Text style={styles.chipText} numberOfLines={1}>{x}</Text>
            <Pressable onPress={() => { tap(); save(list.filter((y) => y !== x)); }} hitSlop={8}>
              <Ionicons name="close" size={14} color={colors.muted} />
            </Pressable>
          </View>
        ))}
      </View>
      <View style={styles.row}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={add}
          placeholder="Folder name or path"
          placeholderTextColor={colors.muted}
          style={styles.input}
        />
        <Pressable onPress={add} style={styles.btn}>
          <Text style={styles.btnText}>Add</Text>
        </Pressable>
        <Pressable onPress={pick} style={styles.btn}>
          <Ionicons name="folder-open" size={16} color={colors.text} />
          <Text style={styles.btnText}>Choose</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { color: colors.muted, fontSize: 12, lineHeight: 17, marginBottom: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', paddingVertical: 6, paddingLeft: 10, paddingRight: 8, borderRadius: 12, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border },
  chipText: { color: colors.text, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, height: 40, borderRadius: 12, paddingHorizontal: 12, color: colors.text, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border },
  btn: { height: 40, paddingHorizontal: 14, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border },
  btnText: { color: colors.text, fontWeight: '700', fontSize: 13 },
});
