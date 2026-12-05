import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useConfig } from './config';

/** One day of work. Keys are local dates like 2026-12-05. */
export type Day = { wiped: number; kept: number; deleted: number; freed: number };
const EMPTY: Day = { wiped: 0, kept: 0, deleted: 0, freed: 0 };

export const LEVELS = [
  { xp: 0, name: 'Messy Drawer', emoji: '🗃️' },
  { xp: 50, name: 'Tidy Starter', emoji: '🧹' },
  { xp: 150, name: 'Declutter Rookie', emoji: '🧺' },
  { xp: 400, name: 'Sorting Scout', emoji: '🧭' },
  { xp: 800, name: 'Clean Machine', emoji: '⚙️' },
  { xp: 1500, name: 'Storage Saver', emoji: '💾' },
  { xp: 3000, name: 'Gallery Guru', emoji: '🖼️' },
  { xp: 5000, name: 'Order Ninja', emoji: '🥷' },
  { xp: 8000, name: 'Zen Organizer', emoji: '🧘' },
  { xp: 12000, name: 'Minimal Master', emoji: '💎' },
  { xp: 20000, name: 'SwipeWipe Legend', emoji: '👑' },
] as const;

export const dayKey = (d: Date = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

/** Points: deleting and freeing space count most, then wiping, then keeping. */
export const xpOf = (d: Day) => d.wiped * 2 + d.kept + d.deleted * 3 + Math.floor(d.freed / (1024 * 1024));
export const actionsOf = (d: Day) => d.wiped + d.kept;

export function levelFor(xp: number) {
  let i = 0;
  for (let j = 0; j < LEVELS.length; j++) if (xp >= (LEVELS.at(j)?.xp ?? 0)) i = j;
  const cur = LEVELS.at(i) ?? LEVELS[0];
  const next = LEVELS.at(i + 1);
  const progress = next ? (xp - cur.xp) / (next.xp - cur.xp) : 1;
  return { index: i, cur, next, progress };
}

export type Celebration = { kind: 'streak'; days: number } | { kind: 'level'; index: number };

type Ctx = {
  days: Record<string, Day>;
  record: (delta: Partial<Day>) => void;
  today: Day;
  streak: number;
  best: number;
  todayDone: boolean;
  totalXp: number;
  totals: Day;
  activeDays: number;
  celebration: Celebration | null;
  dismiss: () => void;
};

const KEY = 'swipewipe:activity';
const ActivityCtx = createContext<Ctx | null>(null);

function computeStreak(days: Record<string, Day>, goal: number) {
  const met = (k: string) => actionsOf(days[k] ?? EMPTY) >= goal;
  const now = new Date();
  // Today not done yet keeps yesterday's streak alive (Duolingo style).
  let cursor = met(dayKey(now)) ? now : addDays(now, -1);
  let streak = 0;
  while (met(dayKey(cursor))) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  // Best run across all history.
  const keys = Object.keys(days).filter(met).sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const k of keys) {
    run = prev && dayKey(addDays(new Date(`${prev}T12:00:00`), 1)) === k ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  return { streak, best: Math.max(best, streak), todayDone: met(dayKey(now)) };
}

export function ActivityProvider({ children }: { children: React.ReactNode }) {
  const { config } = useConfig();
  const [days, setDays] = useState<Record<string, Day>>({});
  const [ready, setReady] = useState(false);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const prev = useRef<{ level: number; todayDone: boolean } | null>(null);
  const loadOk = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) setDays(JSON.parse(raw));
        loadOk.current = true;
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!ready || !loadOk.current) return;
    const t = setTimeout(() => AsyncStorage.setItem(KEY, JSON.stringify(days)).catch(() => {}), 500);
    return () => clearTimeout(t);
  }, [days, ready]);

  const record = useCallback((delta: Partial<Day>) => {
    const k = dayKey();
    setDays((d) => {
      const cur = d[k] ?? EMPTY;
      return {
        ...d,
        [k]: {
          wiped: Math.max(0, cur.wiped + (delta.wiped ?? 0)),
          kept: Math.max(0, cur.kept + (delta.kept ?? 0)),
          deleted: cur.deleted + (delta.deleted ?? 0),
          freed: cur.freed + (delta.freed ?? 0),
        },
      };
    });
  }, []);

  const goal = Math.max(1, config.dailyGoal);
  const { streak, best, todayDone } = useMemo(() => computeStreak(days, goal), [days, goal]);
  const totals = useMemo(
    () =>
      Object.values(days).reduce(
        (a, d) => ({ wiped: a.wiped + d.wiped, kept: a.kept + d.kept, deleted: a.deleted + d.deleted, freed: a.freed + d.freed }),
        { ...EMPTY },
      ),
    [days],
  );
  const totalXp = xpOf(totals);
  const level = levelFor(totalXp).index;

  // Fire a celebration when today's goal is first met, or a new level is reached.
  useEffect(() => {
    if (!ready) return;
    const p = prev.current;
    prev.current = { level, todayDone };
    if (!p) return;
    if (config.levels && level > p.level) setCelebration({ kind: 'level', index: level });
    else if (config.streaks && todayDone && !p.todayDone) setCelebration({ kind: 'streak', days: streak });
  }, [level, todayDone, streak, ready, config.levels, config.streaks]);

  const value = useMemo(
    () => ({
      days,
      record,
      today: days[dayKey()] ?? EMPTY,
      streak,
      best,
      todayDone,
      totalXp,
      totals,
      activeDays: Object.values(days).filter((d) => actionsOf(d) > 0).length,
      celebration,
      dismiss: () => setCelebration(null),
    }),
    [days, record, streak, best, todayDone, totalXp, totals, celebration],
  );
  return <ActivityCtx.Provider value={value}>{children}</ActivityCtx.Provider>;
}

export function useActivity() {
  const v = useContext(ActivityCtx);
  if (!v) throw new Error('ActivityProvider missing');
  return v;
}
