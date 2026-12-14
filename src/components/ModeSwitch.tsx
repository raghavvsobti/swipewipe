import { IS_DESKTOP } from '../platform';
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useConfig } from '../config';
import { useMode, type Mode } from '../mode';
import { colors } from '../theme';
import { tap } from './ui';

export const MODES: { id: Mode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'photos', label: 'Photos', icon: 'images' },
  { id: 'files', label: 'Files', icon: 'document-text' },
  { id: 'audio', label: 'Audio', icon: 'musical-notes' },
  { id: 'apps', label: 'Apps', icon: 'apps' },
  { id: 'phone', label: IS_DESKTOP ? 'Computer' : 'Phone', icon: 'speedometer' },
];

/** Photos / Files / Apps / Phone, full width. Hidden modes follow Settings. */
export function ModeSwitch({ setMode }: { setMode: (m: Mode) => void }) {
  const mode = useMode();
  const { config } = useConfig();
  const shown = MODES.filter((m) =>
    m.id === 'files' ? config.filesMode : m.id === 'audio' ? config.audioMode : m.id === 'apps' ? config.appsMode : m.id === 'phone' ? config.phoneMode : true,
  );
  if (shown.length < 2) return null;
  // Many tabs: inactive ones show only their icon, the active one shows its name too.
  const compact = shown.length > 3;
  return (
    <View style={styles.row}>
      {shown.map((m) => {
        const on = mode === m.id;
        return (
          <Pressable
            key={m.id}
            onPress={() => {
              tap();
              setMode(m.id);
            }}
            style={[styles.btn, on && styles.on, compact && { flex: on ? 2.4 : 1 }]}
          >
            <Ionicons name={m.icon} size={compact && !on ? 18 : 14} color={on ? '#fff' : colors.muted} />
            {(!compact || on) && (
              <Text style={[styles.text, on && { color: '#fff' }]} numberOfLines={1}>
                {m.label}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    marginHorizontal: 20,
    marginTop: 12,
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  btn: { flex: 1, flexDirection: 'row', gap: 4, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  on: { backgroundColor: colors.accent },
  text: { color: colors.muted, fontWeight: '800', fontSize: 13, flexShrink: 1 },
});
