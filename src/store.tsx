import { toUri } from './platform';
import SwipeWipeMedia from '../modules/swipewipe-media';
import { load, save } from './persist';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useActivity } from './activity';
import type { Item, Moved } from './media';
import { useConfig } from './config';
import type { Mode } from './mode';
import { moveToLabelFolders } from './source';

/**
 * Everything lives in AsyncStorage on the phone, as one JSON record.
 * Lists hold references (id, path, size), never copies of photos.
 */

type Stats = { freedBytes: number; deletedCount: number; keptCount: number };

export type Action = 'trash' | 'keep' | 'fav' | 'tag' | 'album';
export type HistoryEntry = { item: Item; action: Action; cats?: string[] };

export const DEFAULT_CATEGORIES = ['Travel', 'Family', 'Friends', 'Food', 'Pets', 'Documents', 'Memes'];
export const APP_CATEGORIES = ['Social', 'Games', 'Work', 'Finance', 'Shopping', 'Travel', 'Tools', 'Entertainment'];
export const AUDIO_CATEGORIES = ['Favorites mix', 'Workout', 'Chill', 'Voice notes', 'Recordings', 'Podcasts', 'Ringtones'];
export const FILE_CATEGORIES = ['Work', 'Bills', 'Receipts', 'Study', 'IDs', 'Travel', 'Personal'];
export const FAV_LIST = '__fav__';

type Store = {
  ready: boolean;
  kept: Set<string>;
  trash: Item[];
  trashIds: Set<string>;
  favorites: Item[];
  categories: string[];
  tagged: Record<string, Item[]>;
  stats: Stats;
  apply: (item: Item, action: Action, cats?: string[]) => void;
  undo: () => HistoryEntry | null;
  canUndo: boolean;
  restore: (id: string) => void;
  clearTrash: () => void;
  onDeleted: (items: Item[]) => void;
  addCategory: (name: string) => void;
  removeCategory: (name: string) => void;
  unfavorite: (id: string) => void;
  untag: (cat: string, id: string) => void;
  catsOf: (id: string) => string[];
  isFav: (id: string) => boolean;
  synced: Record<string, string[]>;
  movedTo: Record<string, string>;
  markSynced: (list: string | null, albumName: string, ids: string[], moved: Moved) => void;
  markListDone: (list: string, ids: string[]) => void;
  remap: (moved: Moved) => void;
  resetKept: () => void;
  folderQueue: { item: Item; label: string }[];
  queueAllLabels: () => number;
  flushFolders: () => Promise<number>;
  trashMany: (items: Item[]) => void;
  restoreMany: (ids: string[]) => void;
  tagMany: (items: Item[], cats: string[]) => void;
  favMany: (items: Item[]) => void;
  untagMany: (list: string, ids: string[]) => void;
  renameCategory: (from: string, to: string) => boolean;
  renameAlbumRefs: (from: string, to: string) => void;
  autoAlbum: Record<string, boolean>;
  setAutoAlbum: (list: string, on: boolean) => void;
  recentCats: string[];
  recentAlbums: string[];
  touchCat: (name: string) => void;
  touchAlbum: (title: string) => void;
  /** The last album or lists picked in Organize. Swipe down saves there again. */
  lastDest: Dest | null;
  setLastDest: (d: Dest | null) => void;
};

export type Dest = { type: 'cats'; cats: string[] } | { type: 'album'; title: string; id?: string };

const Ctx = createContext<Store | null>(null);

const bump = (list: string[], name: string) => [name, ...list.filter((x) => x !== name)].slice(0, 30);

export function StoreProvider({
  children,
  storageKey = 'swipewipe:v1',
  defaults = DEFAULT_CATEGORIES,
  mode = 'photos',
}: {
  children: React.ReactNode;
  storageKey?: string;
  defaults?: string[];
  mode?: Mode;
}) {
  const { config } = useConfig();
  const foldersOn = config.labelsAsFolders && (mode === 'photos' || mode === 'files' || mode === 'audio');
  const foldersOnRef = useRef(foldersOn);
  foldersOnRef.current = foldersOn;
  const KEY = storageKey;
  const { record } = useActivity();
  const [ready, setReady] = useState(false);
  const [kept, setKept] = useState<Set<string>>(new Set());
  const [trash, setTrash] = useState<Item[]>([]);
  const [favorites, setFavorites] = useState<Item[]>([]);
  const [categories, setCategories] = useState<string[]>(defaults);
  const [tagged, setTagged] = useState<Record<string, Item[]>>({});
  const [stats, setStats] = useState<Stats>({ freedBytes: 0, deletedCount: 0, keptCount: 0 });
  const [synced, setSynced] = useState<Record<string, string[]>>({});
  const [movedTo, setMovedTo] = useState<Record<string, string>>({});
  const [autoAlbum, setAutoAlbumState] = useState<Record<string, boolean>>({});
  const [recentCats, setRecentCats] = useState<string[]>([]);
  const [recentAlbums, setRecentAlbums] = useState<string[]>([]);
  const [lastDest, setLastDest] = useState<Dest | null>(null);
  // Labels as folders: tagged items wait here, then move together with one Android confirmation.
  const [folderQueue, setFolderQueue] = useState<{ item: Item; label: string }[]>([]);
  const movedRef = useRef<Record<string, string>>({});
  const history = useRef<HistoryEntry[]>([]);
  const [histLen, setHistLen] = useState(0);

  const loadOk = useRef(false);

  useEffect(() => {
    load<any>(KEY)
      .then((res) => {
        if (!res.ok) return; // unreadable: keep defaults on screen but never save over the real data
        loadOk.current = true;
        if (!res.data) return;
        const d = res.data;
        setKept(new Set(d.kept ?? []));
        setTrash(d.trash ?? []);
        setFavorites(d.favorites ?? []);
        if (Array.isArray(d.categories) && d.categories.length) setCategories(d.categories);
        setTagged(d.tagged ?? {});
        setStats({ freedBytes: 0, deletedCount: 0, keptCount: 0, ...(d.stats ?? {}) });
        setSynced(d.synced ?? {});
        setMovedTo(d.movedTo ?? {});
        setAutoAlbumState(d.autoAlbum ?? {});
        setRecentCats(d.recentCats ?? []);
        setRecentAlbums(d.recentAlbums ?? []);
        setLastDest(d.lastDest ?? null);
        setFolderQueue(d.folderQueue ?? []);
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, [KEY]);

  useEffect(() => {
    if (!ready || !loadOk.current) return;
    const t = setTimeout(() => {
      save(KEY, {
        kept: [...kept], trash, favorites, categories, tagged, stats, synced, movedTo, autoAlbum, recentCats, recentAlbums, folderQueue, lastDest,
      }).catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [ready, kept, trash, favorites, categories, tagged, stats, synced, movedTo, autoAlbum, recentCats, recentAlbums, folderQueue, lastDest]);

  const trashIds = useMemo(() => new Set(trash.map((t) => t.id)), [trash]);
  movedRef.current = movedTo;

  /** First label wins the folder: a file sits in one folder, so nothing is copied. */
  const enqueue = (items: Item[], label: string) => {
    if (!foldersOnRef.current) return;
    setFolderQueue((q) => {
      const have = new Set(q.map((j) => j.item.id));
      const add = items.filter((it) => !have.has(it.id) && !movedRef.current[it.id]).map((item) => ({ item, label }));
      return add.length ? [...q, ...add] : q;
    });
  };


  const addKept = (id: string, delta: 1 | -1) => {
    setKept((s) => {
      if (delta > 0 && s.has(id)) return s;
      const n = new Set(s);
      if (delta > 0) n.add(id);
      else n.delete(id);
      return n;
    });
    setStats((s) => ({ ...s, keptCount: Math.max(0, s.keptCount + delta) }));
  };

  const addTo = (list: Item[], item: Item) => (list.some((x) => x.id === item.id) ? list : [item, ...list]);

  const apply = useCallback((item: Item, action: Action, cats?: string[]) => {
    record(action === 'trash' ? { wiped: 1 } : { kept: 1 });
    if (action === 'trash') {
      setTrash((t) => addTo(t, item));
    } else {
      addKept(item.id, 1);
      if (action === 'fav') setFavorites((f) => addTo(f, item));
      if (action === 'tag' && cats?.length) {
        setTagged((t) => {
          const n = { ...t };
          for (const c of cats) n[c] = addTo(n[c] ?? [], item);
          return n;
        });
        setRecentCats((r) => cats.reduce((acc, c) => bump(acc, c), r));
        enqueue([item], cats[0]);
      }
    }
    // Album moves change files on the phone, so undo skips them.
    if (action !== 'album') {
      history.current.push({ item, action, cats });
      if (history.current.length > 50) history.current.shift();
      setHistLen(history.current.length);
    }
  }, []);

  const undo = useCallback(() => {
    const last = history.current.pop();
    setHistLen(history.current.length);
    if (!last) return null;
    const { item, action, cats } = last;
    record(action === 'trash' ? { wiped: -1 } : { kept: -1 });
    if (action === 'trash') {
      setTrash((t) => t.filter((x) => x.id !== item.id));
    } else {
      addKept(item.id, -1);
      if (action === 'fav') setFavorites((f) => f.filter((x) => x.id !== item.id));
      if (action === 'tag' && cats?.length) {
        setTagged((t) => {
          const n = { ...t };
          for (const c of cats) n[c] = (n[c] ?? []).filter((x) => x.id !== item.id);
          return n;
        });
        setFolderQueue((q) => q.filter((j) => j.item.id !== item.id));
      }
    }
    return last;
  }, []);

  const restore = useCallback((id: string) => setTrash((t) => t.filter((x) => x.id !== id)), []);
  const clearTrash = useCallback(() => setTrash([]), []);

  const onDeleted = useCallback((items: Item[]) => {
    const ids = new Set(items.map((i) => i.id));
    const bytes = items.reduce((a, i) => a + (i.size || 0), 0);
    record({ deleted: items.length, freed: bytes });
    const drop = (arr: Item[]) => arr.filter((x) => !ids.has(x.id));
    setTrash(drop);
    setFavorites(drop);
    setTagged((t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, drop(v)])));
    // Gone from the phone: no longer "kept", and nothing left to move into a folder.
    setKept((k) => (items.some((i) => k.has(i.id)) ? new Set([...k].filter((id) => !ids.has(id))) : k));
    setFolderQueue((q) => (q.some((j) => ids.has(j.item.id)) ? q.filter((j) => !ids.has(j.item.id)) : q));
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

  const catsOf = useCallback(
    (id: string) => Object.entries(tagged).filter(([, v]) => v.some((x) => x.id === id)).map(([k]) => k),
    [tagged],
  );
  const isFav = useCallback((id: string) => favorites.some((x) => x.id === id), [favorites]);

  /** After a gallery move: record the album, and fix ids/paths everywhere. */
  const markSynced = useCallback((list: string | null, albumName: string, ids: string[], moved: Moved) => {
    const newId = (id: string) => moved[id]?.id ?? id;
    if (list) setSynced((s) => ({ ...s, [list]: [...new Set([...(s[list] ?? []), ...ids.map(newId)])] }));
    setMovedTo((m) => {
      const n = { ...m };
      for (const id of ids) {
        delete n[id];
        n[newId(id)] = albumName;
      }
      return n;
    });
    setRecentAlbums((r) => bump(r, albumName));
    const fix = (arr: Item[]) =>
      arr.some((x) => moved[x.id])
        ? arr.map((x) => (moved[x.id] ? { ...x, id: moved[x.id].id, uri: moved[x.id].uri, albumId: moved[x.id].albumId } : x))
        : arr;
    setFavorites(fix);
    setTrash(fix);
    setTagged((t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, fix(v)])));
    setKept((s) => {
      if (!ids.some((id) => moved[id] && moved[id].id !== id)) return s;
      const n = new Set(s);
      for (const id of ids) if (moved[id] && n.has(id)) {
        n.delete(id);
        n.add(moved[id].id);
      }
      return n;
    });
  }, []);

  const markListDone = useCallback((list: string, ids: string[]) => {
    setSynced((s) => ({ ...s, [list]: [...new Set([...(s[list] ?? []), ...ids])] }));
  }, []);

  const trashMany = useCallback((items: Item[]) => {
    record({ wiped: items.length });
    setTrash((t) => items.reduce((acc, it) => addTo(acc, it), t));
  }, []);

  const restoreMany = useCallback((ids: string[]) => {
    const set = new Set(ids);
    setTrash((t) => t.filter((x) => !set.has(x.id)));
  }, []);

  const tagMany = useCallback((items: Item[], cats: string[]) => {
    record({ kept: items.length });
    for (const it of items) addKept(it.id, 1);
    setTagged((t) => {
      const n = { ...t };
      for (const c of cats) n[c] = items.reduce((acc, it) => addTo(acc, it), n[c] ?? []);
      return n;
    });
    setRecentCats((r) => cats.reduce((acc, c) => bump(acc, c), r));
    if (cats[0]) enqueue(items, cats[0]);
  }, []);

  const favMany = useCallback((items: Item[]) => {
    record({ kept: items.length });
    for (const it of items) addKept(it.id, 1);
    setFavorites((f) => items.reduce((acc, it) => addTo(acc, it), f));
  }, []);

  const untagMany = useCallback((list: string, ids: string[]) => {
    const set = new Set(ids);
    if (list === FAV_LIST) setFavorites((f) => f.filter((x) => !set.has(x.id)));
    else setTagged((t) => ({ ...t, [list]: (t[list] ?? []).filter((x) => !set.has(x.id)) }));
  }, []);

  const renameKey = <T,>(rec: Record<string, T>, from: string, to: string): Record<string, T> => {
    if (!(from in rec)) return rec;
    const n = { ...rec };
    n[to] = n[from];
    delete n[from];
    return n;
  };

  const renameCategory = useCallback(
    (from: string, to: string) => {
      const name = to.trim();
      if (!name || name === from) return false;
      if (categories.some((c) => c !== from && c.toLowerCase() === name.toLowerCase())) return false;
      setCategories((c) => c.map((x) => (x === from ? name : x)));
      setTagged((t) => renameKey(t, from, name));
      setSynced((t) => renameKey(t, from, name));
      setAutoAlbumState((t) => renameKey(t, from, name));
      setRecentCats((r) => r.map((x) => (x === from ? name : x)));
      setLastDest((d) => (d?.type === 'cats' ? { type: 'cats', cats: d.cats.map((x) => (x === from ? name : x)) } : d));
      return true;
    },
    [categories],
  );

  const renameAlbumRefs = useCallback((from: string, to: string) => {
    setMovedTo((m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v === from ? to : v])));
    setRecentAlbums((r) => r.map((x) => (x === from ? to : x)));
    setLastDest((d) => (d?.type === 'album' && d.title === from ? { ...d, title: to } : d));
  }, []);

  /** Swap old ids/paths for new ones everywhere, without touching album bookkeeping. */
  const remap = useCallback((moved: Moved) => {
    const keys = Object.keys(moved);
    if (!keys.length) return;
    const fix = (arr: Item[]) =>
      arr.some((x) => moved[x.id])
        ? arr.map((x) => (moved[x.id] ? { ...x, id: moved[x.id].id, uri: moved[x.id].uri } : x))
        : arr;
    const swap = (id: string) => moved[id]?.id ?? id;
    setFavorites(fix);
    setTrash(fix);
    setTagged((t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, fix(v)])));
    setKept((s0) => new Set([...s0].map(swap)));
    setSynced((sy) => Object.fromEntries(Object.entries(sy).map(([k, v]) => [k, v.map(swap)])));
    setMovedTo((m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [swap(k), v])));
  }, []);

  const queueAllLabels = useCallback(() => {
    if (!foldersOnRef.current) return 0;
    let n = 0;
    const have = new Set(folderQueue.map((j) => j.item.id));
    const add: { item: Item; label: string }[] = [];
    for (const c of categories) {
      for (const it of tagged[c] ?? []) {
        if (have.has(it.id) || movedTo[it.id]) continue;
        have.add(it.id);
        add.push({ item: it, label: c });
        n++;
      }
    }
    if (add.length) setFolderQueue((q) => [...q, ...add]);
    return n;
  }, [folderQueue, categories, tagged, movedTo]);

  const flushFolders = useCallback(async () => {
    const jobs = folderQueue.filter((j) => !trashIds.has(j.item.id));
    if (!jobs.length) {
      setFolderQueue([]);
      return 0;
    }
    const moved = await moveToLabelFolders(mode, jobs);
    // Record each label's moves so lists, paths and "already in a folder" stay right.
    const byLabel = new Map<string, string[]>();
    for (const j of jobs) byLabel.set(j.label, [...(byLabel.get(j.label) ?? []), j.item.id]);
    for (const [label, ids] of byLabel) markSynced(label, label, ids, moved);
    const done = new Set(jobs.map((j) => j.item.id));
    setFolderQueue((q) => q.filter((j) => !done.has(j.item.id)));
    return jobs.length;
  }, [folderQueue, trashIds, mode, markSynced]);

  /** Start fresh: every kept item shows up in the normal deck again. Lists stay. */
  const resetKept = useCallback(() => {
    setKept(new Set());
    history.current = [];
    setHistLen(0);
  }, []);

  const setAutoAlbum = useCallback((list: string, on: boolean) => setAutoAlbumState((a) => ({ ...a, [list]: on })), []);
  const touchCat = useCallback((name: string) => setRecentCats((r) => bump(r, name)), []);
  const touchAlbum = useCallback((title: string) => setRecentAlbums((r) => bump(r, title)), []);

  // Once per launch: photos moved by other apps or by album merges get their new path back.
  const repaired = useRef(false);
  useEffect(() => {
    if (!ready || !loadOk.current || repaired.current || !SwipeWipeMedia) return;
    repaired.current = true;
    const all = [...favorites, ...trash, ...Object.values(tagged).flat()].filter((i) => !i.isFile);
    const byId = new Map(all.map((i) => [i.id, i]));
    if (!byId.size) return;
    (async () => {
      const found = await SwipeWipeMedia!.mediaPaths([...byId.keys()]);
      const moved: Moved = {};
      const missing: Item[] = [];
      for (const [id, it] of byId) {
        const f = found[id];
        if (!f) missing.push(it);
        else if (toUri(f.path) !== it.uri) moved[id] = { id, uri: toUri(f.path) };
      }
      if (missing.length) {
        const hits = await SwipeWipeMedia!.findByName(missing.map((m) => m.filename), missing.map((m) => m.size || 0));
        missing.forEach((m, i) => {
          const h = hits.at(i);
          if (h) moved[m.id] = { id: h.id, uri: toUri(h.path) };
        });
      }
      remap(moved);
    })().catch(() => {});
  }, [ready, favorites, trash, tagged, remap]);

  const value = useMemo(
    () => ({
      ready, kept, trash, trashIds, favorites, categories, tagged, stats, apply, undo, canUndo: histLen > 0,
      restore, clearTrash, onDeleted, addCategory, removeCategory, unfavorite, untag, catsOf, isFav,
      synced, movedTo, markSynced, remap, resetKept, folderQueue, queueAllLabels, flushFolders, markListDone, trashMany, restoreMany, tagMany, favMany, untagMany, renameCategory, renameAlbumRefs, autoAlbum, setAutoAlbum, recentCats, recentAlbums, touchCat, touchAlbum, lastDest, setLastDest,
    }),
    [ready, kept, trash, trashIds, favorites, categories, tagged, stats, apply, undo, histLen,
      restore, clearTrash, onDeleted, addCategory, removeCategory, unfavorite, untag, catsOf, isFav,
      synced, movedTo, markSynced, remap, resetKept, folderQueue, queueAllLabels, flushFolders, markListDone, trashMany, restoreMany, tagMany, favMany, untagMany, renameCategory, renameAlbumRefs, autoAlbum, setAutoAlbum, recentCats, recentAlbums, touchCat, touchAlbum, lastDest],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('StoreProvider missing');
  return v;
}
