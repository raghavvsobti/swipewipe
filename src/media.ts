import * as ML from 'expo-media-library/legacy';
import { Album as NAlbum, Asset as NAsset } from 'expo-media-library';
import { File } from 'expo-file-system';
import * as FSLegacy from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as IntentLauncher from 'expo-intent-launcher';
import { monthKey } from './theme';

export type Item = {
  id: string;
  uri: string;
  isVideo: boolean;
  width: number;
  height: number;
  creationTime: number;
  duration: number;
  filename: string;
  size: number;
};

export type Filter =
  | { kind: 'recent' }
  | { kind: 'oldest' }
  | { kind: 'screenshots' }
  | { kind: 'videos' }
  | { kind: 'month'; key: string };

export function fileSize(uri: string, width: number, height: number, isVideo: boolean): number {
  try {
    const f = new File(uri) as unknown as { size?: number | null };
    const s = f.size;
    if (typeof s === 'number' && s > 0) return s;
  } catch {
    // fall through to estimate
  }
  // Estimate when the file system blocks direct reads.
  return isVideo ? 15 * 1024 * 1024 : Math.round(width * height * 0.35) || 2 * 1024 * 1024;
}

export function toItem(a: ML.Asset): Item {
  const isVideo = a.mediaType === 'video';
  return {
    id: a.id,
    uri: a.uri,
    isVideo,
    width: a.width,
    height: a.height,
    creationTime: a.creationTime,
    duration: a.duration,
    filename: a.filename,
    size: 0,
  };
}

let screenshotAlbum: ML.Album | null | undefined;

async function getScreenshotAlbum(): Promise<ML.Album | null> {
  if (screenshotAlbum !== undefined) return screenshotAlbum;
  try {
    const albums = await ML.getAlbumsAsync();
    screenshotAlbum = albums.find((a) => /screenshot/i.test(a.title)) ?? null;
  } catch {
    screenshotAlbum = null;
  }
  return screenshotAlbum;
}

export type Page = { items: Item[]; cursor?: string; hasMore: boolean };

export async function loadPage(filter: Filter, cursor?: string): Promise<Page> {
  const opts: ML.AssetsOptions = {
    first: 60,
    after: cursor,
    mediaType: [ML.MediaType.photo, ML.MediaType.video],
    sortBy: [[ML.SortBy.creationTime, false]],
  };
  switch (filter.kind) {
    case 'oldest':
      opts.sortBy = [[ML.SortBy.creationTime, true]];
      break;
    case 'videos':
      opts.mediaType = ML.MediaType.video;
      break;
    case 'screenshots': {
      const album = await getScreenshotAlbum();
      if (!album) return { items: [], hasMore: false };
      opts.album = album;
      opts.mediaType = ML.MediaType.photo;
      break;
    }
    case 'month': {
      const [y, m] = filter.key.split('-').map(Number);
      opts.createdAfter = new Date(y, m - 1, 1).getTime() - 1;
      opts.createdBefore = new Date(y, m, 1).getTime();
      opts.sortBy = [[ML.SortBy.creationTime, true]];
      break;
    }
  }
  const res = await ML.getAssetsAsync(opts);
  return { items: res.assets.map(toItem), cursor: res.endCursor, hasMore: res.hasNextPage };
}

export type MonthStat = { key: string; total: number; ids: string[] };

export async function scanMonths(onProgress?: (n: number) => void): Promise<MonthStat[]> {
  const map = new Map<string, MonthStat>();
  let after: string | undefined;
  let seen = 0;
  for (;;) {
    const res = await ML.getAssetsAsync({
      first: 1000,
      after,
      mediaType: [ML.MediaType.photo, ML.MediaType.video],
      sortBy: [[ML.SortBy.creationTime, false]],
    });
    for (const a of res.assets) {
      const k = monthKey(a.creationTime || a.modificationTime || 0);
      let s = map.get(k);
      if (!s) {
        s = { key: k, total: 0, ids: [] };
        map.set(k, s);
      }
      s.total++;
      s.ids.push(a.id);
    }
    seen += res.assets.length;
    onProgress?.(seen);
    if (!res.hasNextPage || !res.endCursor) break;
    after = res.endCursor;
  }
  return [...map.values()].sort((a, b) => (a.key < b.key ? 1 : -1));
}

export async function deleteItems(ids: string[]): Promise<boolean> {
  try {
    return await ML.deleteAssetsAsync(ids);
  } catch {
    return false;
  }
}

async function toNextAssets(items: Item[]): Promise<NAsset[]> {
  const uris = await Promise.all(items.map((i) => ML.getAssetContentUriAsync(i.id)));
  return uris.map((u) => new NAsset(u));
}

/**
 * Moves items into a real gallery album (one Android confirm for the batch).
 * Returns the new file uri for each id, since moved files get a new path.
 */
export async function moveToAlbum(items: Item[], albumName: string, albumId?: string): Promise<Record<string, string>> {
  if (!items.length) return {};
  const assets = await toNextAssets(items);
  const album = albumId ? new NAlbum(albumId) : await NAlbum.get(albumName);
  if (album) await album.add(assets);
  else await NAlbum.create(albumName, assets, true);
  const out: Record<string, string> = {};
  await Promise.all(
    items.map(async (i) => {
      try {
        const info = await ML.getAssetInfoAsync(i.id);
        if (info?.uri) out[i.id] = info.uri;
      } catch {
        // asset gone or unreadable, keep old uri
      }
    }),
  );
  return out;
}

function mimeFor(item: Item): string {
  const ext = item.filename.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', gif: 'image/gif',
    mp4: 'video/mp4', mov: 'video/quicktime', '3gp': 'video/3gpp', mkv: 'video/x-matroska', webm: 'video/webm',
  };
  return map[ext] ?? (item.isVideo ? 'video/*' : 'image/*');
}

export async function shareItem(item: Item): Promise<void> {
  const uri = item.uri.startsWith('file://') ? item.uri : `file://${item.uri}`;
  const opts = { mimeType: mimeFor(item), dialogTitle: 'Share with' };
  try {
    await Sharing.shareAsync(uri, opts);
  } catch {
    // Fall back to a cache copy when the original path is not shareable.
    const dest = `${FSLegacy.cacheDirectory}share-${Date.now()}-${item.filename}`;
    await FSLegacy.copyAsync({ from: uri, to: dest });
    await Sharing.shareAsync(dest, opts);
  }
}

/** Opens the item in the phone's gallery or video player. */
export async function openInGallery(item: Item): Promise<void> {
  const contentUri = await ML.getAssetContentUriAsync(item.id);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: contentUri,
    type: mimeFor(item),
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
  });
}

export { ML };
