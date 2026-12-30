import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { setHapticsEnabled } from './haptics';
import { DESKTOP_OFF, IOS_OFF, IS_DESKTOP, IS_IOS, IS_PLAY, PLAY_OFF } from './platform';

/** Every feature a person can switch off. Defaults: everything on. */
export type Config = {
  haptics: boolean;
  streaks: boolean;
  levels: boolean;
  confetti: boolean;
  autoplayVideos: boolean;
  swipeUpFavorite: boolean;
  swipeDownSave: boolean;
  prevNext: boolean;
  undo: boolean;
  cardBadges: boolean;
  shakeUndo: boolean;
  sandEffect: boolean;
  filesMode: boolean;
  appsMode: boolean;
  audioMode: boolean;
  labelsAsFolders: boolean;
  phoneMode: boolean;
  duplicates: boolean;
  storageStats: boolean;
  tutorialOnLaunch: boolean;
  dailyGoal: number;
  reminders: boolean;
  reminderHour: number;
  reminderMinute: number;
};

export const DEFAULT_CONFIG: Config = {
  haptics: true,
  streaks: true,
  levels: true,
  confetti: true,
  autoplayVideos: true,
  swipeUpFavorite: true,
  swipeDownSave: true,
  prevNext: true,
  undo: true,
  cardBadges: true,
  shakeUndo: true,
  sandEffect: true,
  filesMode: true,
  appsMode: true,
  audioMode: true,
  labelsAsFolders: true,
  phoneMode: true,
  duplicates: true,
  storageStats: true,
  tutorialOnLaunch: true,
  dailyGoal: 10,
  reminders: false,
  reminderHour: 20,
  reminderMinute: 0,
};

type Ctx = {
  config: Config;
  ready: boolean;
  set: <K extends keyof Config>(key: K, value: Config[K]) => void;
  reset: () => void;
  tutorialSeen: boolean;
  markTutorialSeen: () => void;
  replayTutorial: () => void;
  showTutorial: boolean;
};

const KEY = 'swipewipe:config';
const TUTORIAL_KEY = 'swipewipe:tutorialSeen';
const ConfigCtx = createContext<Ctx | null>(null);

export function ConfigProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<Config>(DEFAULT_CONFIG);
  const [ready, setReady] = useState(false);
  const [tutorialSeen, setTutorialSeen] = useState(true);
  const [forced, setForced] = useState(false);

  useEffect(() => {
    Promise.all([AsyncStorage.getItem(KEY), AsyncStorage.getItem(TUTORIAL_KEY)])
      .then(([raw, seen]) => {
        if (raw) setConfig({ ...DEFAULT_CONFIG, ...JSON.parse(raw) });
        setTutorialSeen(seen === '1');
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    setHapticsEnabled(config.haptics);
    if (ready) AsyncStorage.setItem(KEY, JSON.stringify(config)).catch(() => {});
  }, [config, ready]);

  const set = useCallback(<K extends keyof Config>(key: K, value: Config[K]) => {
    setConfig((c) => ({ ...c, [key]: value }));
  }, []);
  const reset = useCallback(() => setConfig(DEFAULT_CONFIG), []);
  const markTutorialSeen = useCallback(() => {
    setTutorialSeen(true);
    setForced(false);
    AsyncStorage.setItem(TUTORIAL_KEY, '1').catch(() => {});
  }, []);
  const replayTutorial = useCallback(() => {
    setForced(true);
    setTutorialSeen(false);
  }, []);
  const showTutorial = ready && !tutorialSeen && (forced || config.tutorialOnLaunch);

  // Features iOS cannot support stay off, whatever was saved.
  const effective = useMemo(() => (IS_PLAY ? { ...config, ...PLAY_OFF } : IS_IOS ? { ...config, ...IOS_OFF } : IS_DESKTOP ? { ...config, ...DESKTOP_OFF } : config), [config]);

  const value = useMemo(
    () => ({ config: effective, ready, set, reset, tutorialSeen, markTutorialSeen, replayTutorial, showTutorial }),
    [effective, ready, set, reset, tutorialSeen, markTutorialSeen, replayTutorial, showTutorial],
  );
  return <ConfigCtx.Provider value={value}>{children}</ConfigCtx.Provider>;
}

export function useConfig() {
  const v = useContext(ConfigCtx);
  if (!v) throw new Error('ConfigProvider missing');
  return v;
}
