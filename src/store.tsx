import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Item } from './media';

type Stats = { freedBytes: number; deletedCount: number; keptCount: number };

export type Action = 'trash' | 'keep' | 'fav' | 'tag' | 'album';
export type HistoryEntry = { item: Item; action: Action; cat?: string };

export const DEFAULT_CATEGORIES = ['Travel', 'Family', 'Friends', 'Food', 'Pets', 'Documents', 'Memes'];

type Store = {
  ready: boolean;
  kept: Set<string>;
  trash: Item[];
  favorites: Item[];
  categories: string[];
  tagged: Record<string, Item[]>;
  stats: Stats;
  apply: (item: Item, action: Action, cat?: string) => void;
  undo: () => HistoryEntry | null;
  canUndo: boolean;
  restore: (id: string) => void;
  clearTrash: () => void;
  onDeleted: (items: Item[]) => void;
  addCategory: (name: string) => void;
  removeCategory: (name: string) => void;
  unfavorite: (id: string) => void;
  untag: (cat: string, id: string) => void;
  synced: Record<string, string[]>;
  autoAlbum: Record<string, boolean>;
  setAutoAlbum: (list: string, on: boolean) => void;
  markSynced: (list: string, ids: string[], uris: Record<string, string>) => void;
};

export const FAV_LIST = '__fav__';

const Ctx = createContext<Store | null>(null);
const KEY = 'swipewipe:v1';

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [kept, setKept] = useState<Set<string>>(new Set());
  const [trash, setTrash] = useState<Item[]>([]);
  const [favorites, setFavorites] = useState<Item[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [tagged, setTagged] = useState<Record<string, Item[]>>({});
  const [stats, setStats] = useState<Stats>({ freedBytes: 0, deletedCount: 0, keptCount: 0 });
  const [synced, setSynced] = useState<Record<string, string[]>>({});
  const [autoAlbum, setAutoAlbumState] = useState<Record<string, boolean>>({});
  const history = useRef<HistoryEntry[]>([]);
  const [histLen, setHistLen] = useState(0);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (!raw) return;
        const d = JSON.parse(raw);
        setKept(new Set(d.kept ?? []));
        setTrash(d.trash ?? []);
        setFavorites(d.favorites ?? []);
        if (Array.isArray(d.categories) && d.categories.length) setCategories(d.categories);
        setTagged(d.tagged ?? {});
        setSynced(d.synced ?? {});
        setAutoAlbumState(d.autoAlbum ?? {});
        setStats({ freedBytes: 0, deletedCount: 0, keptCount: 0, ...(d.stats ?? {}) });
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      AsyncStorage.setItem(
        KEY,
        JSON.stringify({ kept: [...kept], trash, favorites, categories, tagged, stats, synced, autoAlbum }),
      ).catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [ready, kept, trash, favorites, categories, tagged, stats, synced, autoAlbum]);

  const addKept = (id: string, delta: 1 | -1) => {
    setKept((s) => {
      const n = new Set(s);
      if (delta > 0) n.add(id);
      else n.delete(id);
      return n;
    });
    setStats((s) => ({ ...s, keptCount: Math.max(0, s.keptCount + delta) }));
  };

  const apply = useCallback((item: Item, action: Action, cat?: string) => {
    if (action === 'trash') {
      setTrash((t) => (t.some((x) => x.id === item.id) ? t : [item, ...t]));
    } else {
      addKept(item.id, 1);
      if (action === 'fav') {
        setFavorites((f) => (f.some((x) => x.id === item.id) ? f : [item, ...f]));
      } else if (action === 'tag' && cat) {
        setTagged((t) => {
          const list = t[cat] ?? [];
          return list.some((x) => x.id === item.id) ? t : { ...t, [cat]: [item, ...list] };
        });
      }
    }
    // Album moves change files on the phone, so undo skips them.
    if (action !== 'album') {
      history.current.push({ item, action, cat });
      if (history.current.length > 50) history.current.shift();
      setHistLen(history.current.length);
    }
  }, []);

  const undo = useCallback(() => {
    const last = history.current.pop();
    setHistLen(history.current.length);
    if (!last) return null;
    const { item, action, cat } = last;
    if (action === 'trash') {
      setTrash((t) => t.filter((x) => x.id !== item.id));
    } else {
      addKept(item.id, -1);
      if (action === 'fav') setFavorites((f) => f.filter((x) => x.id !== item.id));
      if (action === 'tag' && cat) {
        setTagged((t) => ({ ...t, [cat]: (t[cat] ?? []).filter((x) => x.id !== item.id) }));
      }
    }
    return last;
  }, []);

  const restore = useCallback((id: string) => setTrash((t) => t.filter((x) => x.id !== id)), []);
  const clearTrash = useCallback(() => setTrash([]), []);

  const onDeleted = useCallback((items: Item[]) => {
    const ids = new Set(items.map((i) => i.id));
    const bytes = items.reduce((a, i) => a + (i.size || 0), 0);
    setTrash((t) => t.filter((x) => !ids.has(x.id)));
    setStats((s) => ({ ...s, freedBytes: s.freedBytes + bytes, deletedCount: s.deletedCount + items.length }));
    history.current = history.current.filter((h) => !ids.has(h.item.id));
    setHistLen(history.current.length);
  }, []);

  const addCategory = useCallback((name: string) => {
    const n = name.trim();
    if (!n) return;
    setCategories((c) => (c.some((x) => x.toLowerCase() === n.toLowerCase()) ? c : [...c, n]));
  }, []);

  const removeCategory = useCallback((name: string) => {
    setCategories((c) => c.filter((x) => x !== name));
    setTagged((t) => {
      const n = { ...t };
      delete n[name];
      return n;
    });
  }, []);

  const unfavorite = useCallback((id: string) => setFavorites((f) => f.filter((x) => x.id !== id)), []);
  const untag = useCallback(
    (cat: string, id: string) => setTagged((t) => ({ ...t, [cat]: (t[cat] ?? []).filter((x) => x.id !== id) })),
    [],
  );

  const markSynced = useCallback((list: string, ids: string[], uris: Record<string, string>) => {
    setSynced((s) => ({ ...s, [list]: [...new Set([...(s[list] ?? []), ...ids])] }));
    const fix = (arr: Item[]) =>
      arr.some((x) => uris[x.id] && uris[x.id] !== x.uri) ? arr.map((x) => (uris[x.id] ? { ...x, uri: uris[x.id] } : x)) : arr;
    setFavorites(fix);
    setTrash(fix);
    setTagged((t) => {
      const n: Record<string, Item[]> = {};
      for (const k of Object.keys(t)) n[k] = fix(t[k]);
      return n;
    });
  }, []);

  const setAutoAlbum = useCallback((list: string, on: boolean) => {
    setAutoAlbumState((a) => ({ ...a, [list]: on }));
  }, []);

  const value = useMemo(
    () => ({
      ready, kept, trash, favorites, categories, tagged, stats, apply, undo, canUndo: histLen > 0,
      restore, clearTrash, onDeleted, addCategory, removeCategory, unfavorite, untag, synced, markSynced, autoAlbum, setAutoAlbum,
    }),
    [ready, kept, trash, favorites, categories, tagged, stats, apply, undo, histLen,
      restore, clearTrash, onDeleted, addCategory, removeCategory, unfavorite, untag, synced, markSynced, autoAlbum, setAutoAlbum],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('StoreProvider missing');
  return v;
}
