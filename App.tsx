import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, BackHandler, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ML, type Filter } from './src/media';
import { Home } from './src/screens/Home';
import { Library } from './src/screens/Library';
import { Months } from './src/screens/Months';
import { Onboarding } from './src/screens/Onboarding';
import { Trash } from './src/screens/Trash';
import { StoreProvider } from './src/store';
import { gradients } from './src/theme';

type Perm = 'unknown' | 'granted' | 'limited' | 'denied' | 'ask';
type Screen = 'home' | 'trash' | 'months' | 'library';

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StoreProvider>
          <LinearGradient colors={gradients.bg} style={StyleSheet.absoluteFill} />
          <StatusBar style="light" />
          <Root />
        </StoreProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Root() {
  const [perm, setPerm] = useState<Perm>('unknown');
  const [screen, setScreen] = useState<Screen>('home');
  const [filter, setFilter] = useState<Filter>({ kind: 'recent' });

  const check = useCallback(async () => {
    try {
      const r = await ML.getPermissionsAsync(false, ['photo', 'video']);
      if (r.granted) setPerm(r.accessPrivileges === 'limited' ? 'limited' : 'granted');
      else setPerm(r.canAskAgain ? 'ask' : 'denied');
    } catch {
      setPerm('ask');
    }
  }, []);

  useEffect(() => {
    check();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, [check]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen !== 'home') {
        setScreen('home');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [screen]);

  const request = async () => {
    try {
      const r = await ML.requestPermissionsAsync(false, ['photo', 'video']);
      if (r.granted) setPerm(r.accessPrivileges === 'limited' ? 'limited' : 'granted');
      else setPerm(r.canAskAgain ? 'ask' : 'denied');
    } catch {
      setPerm('denied');
    }
  };

  if (perm === 'unknown') return <View style={{ flex: 1 }} />;
  if (perm === 'ask' || perm === 'denied') {
    return <Onboarding onGrant={request} denied={perm === 'denied'} limited={false} />;
  }

  return (
    <View style={{ flex: 1 }}>
      {screen === 'home' && (
        <Home
          filter={filter}
          setFilter={setFilter}
          openTrash={() => setScreen('trash')}
          openMonths={() => setScreen('months')}
          openLibrary={() => setScreen('library')}
        />
      )}
      {screen === 'trash' && <Trash onBack={() => setScreen('home')} />}
      {screen === 'library' && <Library onBack={() => setScreen('home')} />}
      {screen === 'months' && (
        <Months
          onBack={() => setScreen('home')}
          onPick={(key) => {
            setFilter({ kind: 'month', key });
            setScreen('home');
          }}
        />
      )}
    </View>
  );
}
