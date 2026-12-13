import { MONO } from '../platform';
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

type State = { error: Error | null };

/** Catches a screen crash and offers a reset, so one bad item never closes the app. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode; onReset?: () => void }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  reset = () => {
    this.setState({ error: null });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <View style={styles.root}>
        <Ionicons name="bandage" size={56} color={colors.gold} />
        <Text style={styles.title}>Something tripped</Text>
        <Text style={styles.body}>Your data is safe. Tap below to go back to the start.</Text>
        <Text style={styles.detail} numberOfLines={3}>
          {this.state.error.message}
        </Text>
        <Pressable onPress={this.reset} style={styles.btn}>
          <Text style={styles.btnText}>Back to SwipeWipe</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30, gap: 10 },
  title: { color: colors.text, fontSize: 24, fontWeight: '900' },
  body: { color: colors.muted, fontSize: 15, textAlign: 'center' },
  detail: { color: colors.muted, fontSize: 11, textAlign: 'center', fontFamily: MONO, marginTop: 6 },
  btn: { marginTop: 16, backgroundColor: colors.accent, paddingHorizontal: 22, paddingVertical: 14, borderRadius: 16 },
  btnText: { color: '#fff', fontWeight: '800' },
});
