import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Item } from './media';

type Stats = { freedBytes: number; deletedCount: number; keptCount: number };

type Store = {
  ready: boolean;
  kept: Set<string>;
  trash: Item[];
  stats: Stats;
  keep: (item: Item) => void;
  toTrash: (item: Item) => void;
  undo: () => { item: Item; dir: 'left' | 'right' } | null;
  canUndo: boolean;
  restore: (id: string) => void;
  clearTrash: () => void;
  onDeleted: (items: Item[]) => void;
  resetProgress: () => void;
};

const Ctx = createContext<Store | null>(null);
const KEY = 'swipewipe:v1';

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [kept, setKept] = useState<Set<string>>(new Set());
  const [trash, setTrash] = useState<Item[]>([]);
  const [stats, setStats] = useState<Stats>({ freedBytes: 0, deletedCount: 0, keptCount: 0 });
  const history = useRef<{ item: Item; dir: 'left' | 'right' }[]>([]);
  const [histLen, setHistLen] = useState(0);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (!raw) return;
        const d = JSON.parse(raw);
        setKept(new Set(d.kept ?? []));
        setTrash(d.trash ?? []);
        setStats({ freedBytes: 0, deletedCount: 0, keptCount: 0, ...(d.stats ?? {}) });
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      AsyncStorage.setItem(KEY, JSON.stringify({ kept: [...kept], trash, stats })).catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [ready, kept, trash, stats]);

  const push = (e: { item: Item; dir: 'left' | 'right' }) => {
    history.current.push(e);
    if (history.current.length > 50) history.current.shift();
    setHistLen(history.current.length);
  };

  const keep = useCallback((item: Item) => {
    setKept((s) => new Set(s).add(item.id));
    setStats((s) => ({ ...s, keptCount: s.keptCount + 1 }));
    push({ item, dir: 'right' });
  }, []);

  const toTrash = useCallback((item: Item) => {
    setTrash((t) => (t.some((x) => x.id === item.id) ? t : [item, ...t]));
    push({ item, dir: 'left' });
  }, []);

  const undo = useCallback(() => {
    const last = history.current.pop();
    setHistLen(history.current.length);
    if (!last) return null;
    if (last.dir === 'right') {
      setKept((s) => {
        const n = new Set(s);
        n.delete(last.item.id);
        return n;
      });
      setStats((s) => ({ ...s, keptCount: Math.max(0, s.keptCount - 1) }));
    } else {
      setTrash((t) => t.filter((x) => x.id !== last.item.id));
    }
    return last;
  }, []);

  const restore = useCallback((id: string) => {
    setTrash((t) => t.filter((x) => x.id !== id));
  }, []);

  const clearTrash = useCallback(() => setTrash([]), []);

  const onDeleted = useCallback((items: Item[]) => {
    const ids = new Set(items.map((i) => i.id));
    const bytes = items.reduce((a, i) => a + (i.size || 0), 0);
    setTrash((t) => t.filter((x) => !ids.has(x.id)));
    setStats((s) => ({ ...s, freedBytes: s.freedBytes + bytes, deletedCount: s.deletedCount + items.length }));
    history.current = history.current.filter((h) => !ids.has(h.item.id));
    setHistLen(history.current.length);
  }, []);

  const resetProgress = useCallback(() => {
    setKept(new Set());
    history.current = [];
    setHistLen(0);
  }, []);

  const value = useMemo(
    () => ({
      ready, kept, trash, stats, keep, toTrash, undo, canUndo: histLen > 0,
      restore, clearTrash, onDeleted, resetProgress,
    }),
    [ready, kept, trash, stats, keep, toTrash, undo, histLen, restore, clearTrash, onDeleted, resetProgress],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('StoreProvider missing');
  return v;
}
