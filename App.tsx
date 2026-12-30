import { IS_DESKTOP, IS_PLAY } from './src/platform';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GradientButton } from './src/components/ui';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { ActivityProvider, useActivity } from './src/activity';
import { CelebrationHost } from './src/components/Streak';
import { Tutorial } from './src/components/Tutorial';
import { ConfigProvider, useConfig } from './src/config';
import { Sidebar } from './src/components/Sidebar';
import { useLayout } from './src/layout';
import { planReminders } from './src/reminders';
import { Phone } from './src/screens/Phone';
import { Progress } from './src/screens/Progress';
import { Settings } from './src/screens/Settings';
import { ML, type Filter } from './src/media';
import { ModeProvider, type Mode } from './src/mode';
import { Duplicates } from './src/screens/Duplicates';
import { Home } from './src/screens/Home';
import { Library } from './src/screens/Library';
import { Months } from './src/screens/Months';
import { Onboarding } from './src/screens/Onboarding';
import { Trash } from './src/screens/Trash';
import { hasFileAccess, requestFileAccess } from './src/source';
import { APP_CATEGORIES, AUDIO_CATEGORIES, FILE_CATEGORIES, StoreProvider } from './src/store';
import { colors, gradients } from './src/theme';

type Perm = 'unknown' | 'granted' | 'limited' | 'denied' | 'ask';
type Screen = 'home' | 'trash' | 'months' | 'library' | 'dupes' | 'progress' | 'settings';
const MODE_KEY = 'swipewipe:mode';

export default function App() {
  const [mode, setModeState] = useState<Mode | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(MODE_KEY)
      .then((m) => setModeState(m === 'audio' || (!IS_PLAY && (m === 'files' || m === 'apps' || m === 'phone')) ? m : 'photos'))
      .catch(() => setModeState('photos'));
  }, []);

  const setMode = (m: Mode) => {
    if (IS_PLAY && (m === 'files' || m === 'apps' || m === 'phone')) return;
    setModeState(m);
    AsyncStorage.setItem(MODE_KEY, m).catch(() => {});
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <LinearGradient colors={gradients.bg} style={StyleSheet.absoluteFill} />
        <StatusBar style="light" />
        <ConfigProvider>
        <ActivityProvider>
        <ReminderPlanner />
        {mode && (
          <ModeProvider mode={mode}>
            {/* Each mode keeps its own lists, categories and trash. */}
            <StoreProvider
              key={mode}
              storageKey={mode === 'audio' ? 'swipewipe:audio:v1' : mode === 'files' ? 'swipewipe:files:v1' : mode === 'apps' ? 'swipewipe:apps:v1' : mode === 'phone' ? 'swipewipe:phone:v1' : 'swipewipe:v1'}
              mode={mode}
              defaults={mode === 'audio' ? AUDIO_CATEGORIES : mode === 'files' ? FILE_CATEGORIES : mode === 'apps' ? APP_CATEGORIES : undefined}
            >
              <ErrorBoundary onReset={() => setMode('photos')}>
                <Root mode={mode} setMode={setMode} />
              </ErrorBoundary>
            </StoreProvider>
          </ModeProvider>
        )}
        <CelebrationHost />
        <TutorialGate />
        </ActivityProvider>
        </ConfigProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Root({ mode, setMode }: { mode: Mode; setMode: (m: Mode) => void }) {
  const { config } = useConfig();
  const { wide, rail } = useLayout();
  // Files mode switched off in Settings: fall back to photos.
  useEffect(() => {
    if ((!config.filesMode && mode === 'files') || (!config.appsMode && mode === 'apps') || (!config.audioMode && mode === 'audio') || (!config.phoneMode && mode === 'phone')) setMode('photos');
  }, [config.filesMode, config.appsMode, config.audioMode, config.phoneMode, mode, setMode]);
  const [perm, setPerm] = useState<Perm>('unknown');
  const [screen, setScreen] = useState<Screen>('home');
  const [filter, setFilter] = useState<Filter>({ kind: 'recent' });

  const check = useCallback(async () => {
    // Desktop reads your own folders: no permission screen.
    if (IS_DESKTOP) {
      setPerm('granted');
      return;
    }
    if (mode === 'files') {
      setPerm((await hasFileAccess()) ? 'granted' : 'ask');
      return;
    }
    if (mode === 'audio') {
      try {
        const r = await ML.getPermissionsAsync(false, ['audio']);
        setPerm(r.granted ? 'granted' : r.canAskAgain ? 'ask' : 'denied');
      } catch {
        setPerm('ask');
      }
      return;
    }
    if (mode === 'apps' || mode === 'phone') {
      setPerm('granted');
      return;
    }
    try {
      const r = await ML.getPermissionsAsync(false, ['photo', 'video']);
      if (r.granted) setPerm(r.accessPrivileges === 'limited' ? 'limited' : 'granted');
      else setPerm(r.canAskAgain ? 'ask' : 'denied');
    } catch {
      setPerm('ask');
    }
  }, [mode]);

  useEffect(() => {
    setFilter({ kind: 'recent' });
    setScreen('home');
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
      const r = await ML.requestPermissionsAsync(false, mode === 'audio' ? ['audio'] : ['photo', 'video']);
      if (r.granted) setPerm(r.accessPrivileges === 'limited' ? 'limited' : 'granted');
      else setPerm(r.canAskAgain ? 'ask' : 'denied');
    } catch {
      setPerm('denied');
    }
  };

  if (perm === 'unknown') return <View style={{ flex: 1 }} />;
  if (mode === 'files' && perm !== 'granted') {
    return <FilesAccess onBack={() => setMode('photos')} />;
  }
  if (perm === 'ask' || perm === 'denied') {
    return <Onboarding onGrant={request} denied={perm === 'denied'} limited={false} />;
  }

  return (
    <View style={wide ? styles.shell : styles.desk}>
      {wide && <Sidebar rail={rail} screen={screen} go={setScreen} setMode={setMode} />}
      <View style={styles.main}>
      {screen === 'home' && mode === 'phone' && (
        <Phone setMode={setMode} openSettings={() => setScreen('settings')} openProgress={() => setScreen('progress')} />
      )}
      {screen === 'home' && mode !== 'phone' && (
        <Home
          filter={filter}
          setFilter={setFilter}
          openTrash={() => setScreen('trash')}
          openMonths={() => setScreen('months')}
          openLibrary={() => setScreen('library')}
          openDupes={() => setScreen('dupes')}
          openProgress={() => setScreen('progress')}
          openSettings={() => setScreen('settings')}
          setMode={setMode}
        />
      )}
      {screen === 'trash' && <Trash onBack={() => setScreen('home')} />}
      {screen === 'library' && (
        <Library
          onBack={() => setScreen('home')}
          onRethink={(list) => {
            setFilter({ kind: 'rethink', cat: list });
            setScreen('home');
          }}
        />
      )}
      {screen === 'progress' && <Progress onBack={() => setScreen('home')} />}
      {screen === 'settings' && <Settings onBack={() => setScreen('home')} />}
      {screen === 'dupes' && <Duplicates onBack={() => setScreen('home')} openTrash={() => setScreen('trash')} />}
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
    </View>
  );
}

/** Keeps the next two weeks of reminders in line with settings and today's progress. */
function ReminderPlanner() {
  const { config, ready } = useConfig();
  const { streak, todayDone } = useActivity();
  useEffect(() => {
    if (!ready) return;
    planReminders({
      on: config.reminders,
      hour: config.reminderHour,
      minute: config.reminderMinute,
      streak,
      todayDone,
      goal: config.dailyGoal,
    });
  }, [ready, config.reminders, config.reminderHour, config.reminderMinute, config.dailyGoal, streak, todayDone]);
  return null;
}

function TutorialGate() {
  const { showTutorial, markTutorialSeen } = useConfig();
  return <Tutorial visible={showTutorial} onDone={markTutorialSeen} />;
}

/** Files mode needs Android's "All files access" before it sees documents. */
function FilesAccess({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.access, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      <Pressable onPress={onBack} style={styles.backRow} hitSlop={10}>
        <Ionicons name="chevron-back" size={20} color={colors.text} />
        <Text style={styles.backText}>Back to Photos</Text>
      </Pressable>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <View style={styles.icon}>
          <Ionicons name="document-text" size={56} color={colors.accent} />
        </View>
        <Text style={styles.title}>Clean your files</Text>
        <Text style={styles.body}>
          PDFs, Word, Excel, slides, ZIPs and APKs hide in Downloads and WhatsApp folders. To see them, Android needs you to switch on
          "All files access" for SwipeWipe.
        </Text>
        <Text style={styles.small}>Files never leave your phone. Turn it off any time in Settings.</Text>
      </View>
      <GradientButton label="Open settings" icon="settings" colorsList={gradients.brand} onPress={() => requestFileAccess().catch(() => {})} />
    </View>
  );
}

const styles = StyleSheet.create({
  desk: { flex: 1, width: '100%' },
  // Large screens: sidebar on the left, the screen beside it.
  shell: { flex: 1, width: '100%', flexDirection: 'row' },
  main: { flex: 1, minWidth: 0 },
  access: { flex: 1, paddingHorizontal: 24 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  backText: { color: colors.text, fontWeight: '700' },
  icon: {
    width: 110,
    height: 110,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { color: colors.text, fontSize: 30, fontWeight: '900', marginTop: 24 },
  body: { color: colors.muted, fontSize: 16, textAlign: 'center', lineHeight: 24, marginTop: 12 },
  small: { color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 16 },
});
