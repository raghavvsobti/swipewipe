/**
 * One place that answers "where do items come from and how do we change them"
 * for both modes. Photos use the gallery (MediaStore media); files use the
 * native module over documents.
 */
import type { Ionicons } from '@expo/vector-icons';
import * as IntentLauncher from 'expo-intent-launcher';
import SwipeWipeMedia, { type NativeApp, type NativeFile } from '../modules/swipewipe-media';
import {
  deleteItems as deletePhotos,
  getAlbumItems,
  loadPage as loadPhotoPage,
  mimeFor,
  ML,
  moveToAlbum as movePhotos,
  openInGallery,
  renameAlbum as renamePhotoAlbum,
  scanMonths as scanPhotoMonths,
  ungroupAlbum as ungroupPhotoAlbum,
  type Filter,
  type Item,
  type MonthStat,
  type Moved,
  type Page,
} from './media';
import type { Mode } from './mode';
import { monthKey } from './theme';

export type Album = { id: string; title: string; count: number };

const native = () => {
  if (!SwipeWipeMedia) throw new Error('This build lacks the file module');
  return SwipeWipeMedia;
};

export function fileToItem(f: NativeFile): Item {
  return {
    id: f.id,
    uri: `file://${f.path}`,
    isVideo: !!f.isVideo,
    width: 0,
    height: 0,
    creationTime: f.date,
    duration: 0,
    filename: f.name,
    size: f.size,
    isFile: true,
    kind: f.kind,
    mime: f.mime,
  };
}

/** Same shape for a duplicate found among photos (id is the gallery id). */
export function dupToItem(f: NativeFile, mode: Mode): Item {
  if (mode === 'files') return fileToItem(f);
  return {
    id: f.id,
    uri: `file://${f.path}`,
    isVideo: !!f.isVideo,
    width: f.width ?? 0,
    height: f.height ?? 0,
    creationTime: f.date,
    duration: f.duration ?? 0,
    filename: f.name,
    size: f.size,
    mime: f.mime,
  };
}

export function appToItem(a: NativeApp): Item {
  return {
    id: a.id,
    uri: '',
    isVideo: false,
    width: 0,
    height: 0,
    creationTime: a.installed,
    duration: 0,
    filename: a.label,
    size: a.size,
    isApp: true,
    kind: 'app',
    version: a.version,
    updated: a.updated,
    lastUsed: a.lastUsed,
  };
}

// Installed apps change rarely: list once, refresh after uninstalls or every 2 minutes.
let appCache: { at: number; items: Item[] } | null = null;
export async function allApps(force = false): Promise<Item[]> {
  if (!force && appCache && Date.now() - appCache.at < 120_000) return appCache.items;
  const list = await native().listApps();
  appCache = { at: Date.now(), items: list.map(appToItem) };
  return appCache.items;
}

export const pathOf = (item: Item) => decodeURIComponent(item.uri.replace(/^file:\/\//, ''));
export const folderOf = (item: Item) => pathOf(item).split('/').slice(-2, -1)[0] ?? '';

type FilterDef = { f: Filter; label: string; icon: keyof typeof Ionicons.glyphMap };

export function filtersFor(mode: Mode): FilterDef[] {
  if (mode === 'apps') {
    return [
      { f: { kind: 'recent' }, label: 'Newest', icon: 'time-outline' },
      { f: { kind: 'unused' }, label: 'Least used', icon: 'moon-outline' },
      { f: { kind: 'largest' }, label: 'Largest', icon: 'resize-outline' },
      { f: { kind: 'oldest' }, label: 'Oldest', icon: 'hourglass-outline' },
    ];
  }
  if (mode === 'files') {
    return [
      { f: { kind: 'recent' }, label: 'Recent', icon: 'time-outline' },
      { f: { kind: 'largest' }, label: 'Largest', icon: 'resize-outline' },
      { f: { kind: 'oldest' }, label: 'Oldest', icon: 'hourglass-outline' },
      { f: { kind: 'type', type: 'pdf' }, label: 'PDFs', icon: 'document-text-outline' },
      { f: { kind: 'type', type: 'doc' }, label: 'Docs', icon: 'reader-outline' },
      { f: { kind: 'type', type: 'sheet' }, label: 'Sheets', icon: 'grid-outline' },
      { f: { kind: 'type', type: 'slide' }, label: 'Slides', icon: 'easel-outline' },
      { f: { kind: 'type', type: 'archive' }, label: 'Archives', icon: 'archive-outline' },
      { f: { kind: 'type', type: 'apk' }, label: 'APKs', icon: 'logo-android' },
    ];
  }
  return [
    { f: { kind: 'recent' }, label: 'Recent', icon: 'time-outline' },
    { f: { kind: 'largest' }, label: 'Largest', icon: 'resize-outline' },
    { f: { kind: 'oldest' }, label: 'Oldest', icon: 'hourglass-outline' },
    { f: { kind: 'screenshots' }, label: 'Screenshots', icon: 'phone-portrait-outline' },
    { f: { kind: 'videos' }, label: 'Videos', icon: 'videocam-outline' },
  ];
}

export async function loadPage(mode: Mode, filter: Filter, cursor?: string): Promise<Page> {
  if (mode === 'apps') {
    const offset = cursor ? Number(cursor) : 0;
    let list = [...(await allApps(offset === 0))];
    if (filter.kind === 'month') {
      const [y, m] = filter.key.split('-').map(Number);
      const from = new Date(y, m - 1, 1).getTime();
      const to = new Date(y, m, 1).getTime();
      list = list.filter((a) => a.creationTime >= from && a.creationTime < to);
    }
    const by = {
      recent: (a: Item, b: Item) => b.creationTime - a.creationTime,
      oldest: (a: Item, b: Item) => a.creationTime - b.creationTime,
      largest: (a: Item, b: Item) => b.size - a.size,
      // Never-used apps first, then the ones used longest ago.
      unused: (a: Item, b: Item) => (a.lastUsed ?? 0) - (b.lastUsed ?? 0),
    };
    const sorter = filter.kind === 'oldest' || filter.kind === 'largest' || filter.kind === 'unused' ? by[filter.kind] : by.recent;
    list.sort(sorter);
    return { items: list.slice(offset, offset + 40), cursor: String(offset + 40), hasMore: offset + 40 < list.length };
  }
  if (mode === 'photos' && filter.kind === 'largest') {
    const offset = cursor ? Number(cursor) : 0;
    const res = await native().mediaBySize(false, offset, 40);
    return { items: res.items.map((f) => dupToItem(f, 'photos')), cursor: String(offset + 40), hasMore: res.hasMore };
  }
  if (mode === 'photos') return loadPhotoPage(filter, cursor);
  const offset = cursor ? Number(cursor) : 0;
  const limit = 40;
  let kinds: string[] = [];
  let sort = 'date_desc';
  let from: number | null = null;
  let to: number | null = null;
  if (filter.kind === 'oldest') sort = 'date_asc';
  if (filter.kind === 'largest') sort = 'size_desc';
  if (filter.kind === 'type') kinds = [filter.type];
  if (filter.kind === 'month') {
    const [y, m] = filter.key.split('-').map(Number);
    from = new Date(y, m - 1, 1).getTime();
    to = new Date(y, m, 1).getTime();
    sort = 'date_asc';
  }
  const res = await native().queryFiles(kinds, sort, offset, limit, from, to, null);
  return { items: res.items.map(fileToItem), cursor: String(offset + limit), hasMore: res.hasMore };
}

export async function scanMonths(mode: Mode, onProgress?: (n: number) => void): Promise<MonthStat[]> {
  if (mode === 'photos') return scanPhotoMonths(onProgress);
  if (mode === 'apps') {
    const apps = await allApps();
    const m = new Map<string, MonthStat>();
    for (const a of apps) {
      const k = monthKey(a.creationTime);
      const st = m.get(k) ?? { key: k, total: 0, ids: [] };
      st.total++;
      st.ids.push(a.id);
      m.set(k, st);
    }
    onProgress?.(apps.length);
    return [...m.values()].sort((a, b) => (a.key < b.key ? 1 : -1));
  }
  const rows = await native().fileDates();
  const map = new Map<string, MonthStat>();
  for (const r of rows) {
    const k = monthKey(r.date);
    const s = map.get(k) ?? { key: k, total: 0, ids: [] };
    s.total++;
    s.ids.push(r.id);
    map.set(k, s);
  }
  onProgress?.(rows.length);
  return [...map.values()].sort((a, b) => (a.key < b.key ? 1 : -1));
}

export async function listAlbums(mode: Mode): Promise<Album[]> {
  if (mode === 'apps') return [];
  if (mode === 'files') {
    const f = await native().fileFolders();
    return f.map((x) => ({ id: x.path, title: x.title, count: x.count }));
  }
  const a = await ML.getAlbumsAsync();
  return a.filter((x) => x.assetCount > 0).map((x) => ({ id: x.id, title: x.title, count: x.assetCount }));
}

export async function albumItems(mode: Mode, album: Album): Promise<Item[]> {
  if (mode === 'photos') return getAlbumItems(album.id);
  const out: Item[] = [];
  let offset = 0;
  for (let i = 0; i < 20; i++) {
    const res = await native().queryFiles([], 'date_desc', offset, 500, null, null, album.id);
    out.push(...res.items.map(fileToItem));
    if (!res.hasMore) break;
    offset += 500;
  }
  return out;
}

/** Files: Documents/<name>. Photos: DCIM/<name>. A move, never a copy. */
export async function moveTo(mode: Mode, items: Item[], name: string, albumId?: string): Promise<Moved> {
  if (mode === 'photos') return movePhotos(items, name, albumId);
  const target = albumId ?? `Documents/${name.replace(/[\\/:*?"<>|]/g, ' ').trim()}`;
  const map = await native().moveFiles(items.map(pathOf), target);
  const out: Moved = {};
  for (const it of items) {
    const np = map[pathOf(it)];
    if (np) out[it.id] = { id: np, uri: `file://${np}` };
  }
  return out;
}

export async function renameAlbum(mode: Mode, album: Album, name: string): Promise<Moved> {
  if (mode === 'photos') return renamePhotoAlbum(album.id, name);
  const items = await albumItems(mode, album);
  const newDir = await native().renameFolder(album.id, name);
  const out: Moved = {};
  for (const it of items) {
    const np = `${newDir}/${it.filename}`;
    out[it.id] = { id: np, uri: `file://${np}` };
  }
  return out;
}

export async function ungroupAlbum(mode: Mode, album: Album): Promise<Moved> {
  if (mode === 'photos') return ungroupPhotoAlbum(album.id);
  const items = await albumItems(mode, album);
  return moveTo(mode, items, 'Documents', 'Documents');
}

/** Apps: one Android uninstall dialog after another. Returns the ones actually removed. */
export async function uninstallApps(items: Item[]): Promise<Item[]> {
  const gone: Item[] = [];
  for (const it of items) {
    try {
      if (await native().uninstallApp(it.id)) gone.push(it);
    } catch {
      // skipped or cancelled: keep going with the rest
    }
  }
  appCache = null;
  return gone;
}

/** Deletes (or uninstalls) and returns what is really gone. */
export async function removeItems(mode: Mode, items: Item[]): Promise<Item[]> {
  if (mode === 'apps') return uninstallApps(items);
  return (await deleteMany(mode, items)) ? items : [];
}

export async function deleteMany(mode: Mode, items: Item[]): Promise<boolean> {
  if (mode === 'apps') return (await uninstallApps(items)).length > 0;
  if (mode === 'photos') return deletePhotos(items.map((i) => i.id));
  const n = await native().deleteFiles(items.map(pathOf));
  return n > 0;
}

export async function openExternal(mode: Mode, item: Item): Promise<void> {
  if (item.isApp) {
    if (!(await native().launchApp(item.id))) throw new Error('App cannot open');
    return;
  }
  if (mode === 'photos' && !item.isFile) return openInGallery(item);
  const uri = await native().contentUriForPath(pathOf(item));
  if (!uri) throw new Error('No app found');
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: uri,
    type: mimeFor(item),
    flags: 1,
  });
}

export async function findDuplicates(mode: Mode, onProgress: (done: number, total: number) => void): Promise<Item[][]> {
  const sub = native().addListener('onScanProgress', (e) => onProgress(e.done, e.total));
  try {
    const groups = await native().findDuplicates(mode === 'photos');
    return groups.map((g) => g.map((f) => dupToItem(f, mode)));
  } finally {
    sub.remove();
  }
}

export async function hasFileAccess(): Promise<boolean> {
  try {
    return !!SwipeWipeMedia && (await SwipeWipeMedia.hasAllFilesAccess());
  } catch {
    return false;
  }
}

export async function requestFileAccess(): Promise<void> {
  await native().requestAllFilesAccess();
}

export const appDetails = (pkg: string) => native().appDetails(pkg);
export const hasUsageAccess = async () => {
  try {
    return !!SwipeWipeMedia && (await SwipeWipeMedia.hasUsageAccess());
  } catch {
    return false;
  }
};
export const openUsageAccess = () => native().openUsageAccess();

export const albumWord = (mode: Mode) => (mode === 'files' ? 'folder' : 'album');
