/**
 * iPhone versions of the health and look-alike tools. iOS gives no file paths or
 * other apps' data, so these use what it does expose: disk totals, the battery,
 * the app's own cache, and small copies of photos made by the system.
 */
import { AlphaType, ColorType, Skia } from '@shopify/react-native-skia';
import * as Battery from 'expo-battery';
import * as FS from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ML from 'expo-media-library/legacy';
import { toItem, type Item } from './media';

export async function phoneStorage() {
  const [total, free] = await Promise.all([FS.getTotalDiskCapacityAsync(), FS.getFreeDiskStorageAsync()]);
  // iOS keeps the size of photos and other apps private: everything used counts as "other".
  return { total, free, images: 0, videos: 0, audio: 0, docs: 0, apps: 0, other: Math.max(0, total - free) };
}

export async function phoneBattery() {
  const [level, state] = await Promise.all([Battery.getBatteryLevelAsync(), Battery.getBatteryStateAsync()]);
  const charging = state === Battery.BatteryState.CHARGING || state === Battery.BatteryState.FULL;
  return { percent: level < 0 ? -1 : Math.round(level * 100), temperature: 0, voltage: 0, health: 'Unknown', charging, currentMa: 0 };
}

/** The only junk an iPhone app may touch: its own cache. */
export async function junkScan() {
  const dir = FS.cacheDirectory;
  if (!dir) return [];
  const names = await FS.readDirectoryAsync(dir).catch(() => [] as string[]);
  const paths: string[] = [];
  let bytes = 0;
  for (const n of names) {
    const info = await FS.getInfoAsync(dir + n).catch(() => null);
    if (!info?.exists) continue;
    paths.push(dir + n);
    bytes += (info as { size?: number }).size ?? 0;
  }
  if (!paths.length) return [];
  return [{ id: 'cache', title: 'SwipeWipe cache', note: 'Previews and shared copies this app made', count: paths.length, bytes, paths, dirs: [], defaultOn: true }];
}

export async function junkClean(paths: string[]) {
  let freed = 0;
  let removed = 0;
  for (const p of paths) {
    const info = await FS.getInfoAsync(p).catch(() => null);
    try {
      await FS.deleteAsync(p, { idempotent: true });
      freed += (info as { size?: number } | null)?.size ?? 0;
      removed++;
    } catch {}
  }
  return { freed, removed };
}

/** Same fingerprint as Android: 9x8 gray, each pixel against its right neighbour. Two 32-bit halves. */
async function lookHash(uri: string): Promise<[number, number] | null> {
  const ctx = ImageManipulator.manipulate(uri).resize({ width: 9, height: 8 });
  const ref = await ctx.renderAsync();
  const out = await ref.saveAsync({ format: SaveFormat.PNG });
  try {
    const data = await Skia.Data.fromURI(out.uri);
    const img = Skia.Image.MakeImageFromEncoded(data);
    const px = img?.readPixels(0, 0, { width: 9, height: 8, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul });
    if (!px) return null;
    let lo = 0;
    let hi = 0;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const i = (y * 9 + x) * 4;
        const j = i + 4;
        const ga = px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114;
        const gb = px[j] * 299 + px[j + 1] * 587 + px[j + 2] * 114;
        if (ga > gb) {
          const bit = y * 8 + x;
          if (bit < 32) lo |= 1 << bit;
          else hi |= 1 << (bit - 32);
        }
      }
    }
    return [lo >>> 0, hi >>> 0];
  } finally {
    FS.deleteAsync(out.uri, { idempotent: true }).catch(() => {});
  }
}

const pop = (n: number) => {
  let c = 0;
  for (let x = n >>> 0; x; x &= x - 1) c++;
  return c;
};

/** Bursts and retakes: shot within 3 minutes and nearly the same picture. */
export async function findSimilar(max: number, onProgress: (done: number, total: number) => void): Promise<Item[][]> {
  const assets: ML.Asset[] = [];
  let after: string | undefined;
  const cap = max > 0 ? max : 100000;
  while (assets.length < cap) {
    const r = await ML.getAssetsAsync({ first: Math.min(500, cap - assets.length), after, mediaType: ML.MediaType.photo, sortBy: [[ML.SortBy.creationTime, false]] });
    assets.push(...r.assets);
    if (!r.hasNextPage || !r.endCursor) break;
    after = r.endCursor;
  }
  const hashes: ([number, number] | null)[] = new Array(assets.length).fill(null);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < assets.length) {
      const i = next++;
      try {
        hashes[i] = await lookHash(assets[i].uri);
      } catch {}
      if (++done % 25 === 0) onProgress(done, assets.length);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  const ok = assets.map((a, i) => ({ a, h: hashes[i] })).filter((s): s is { a: ML.Asset; h: [number, number] } => !!s.h);
  const parent = ok.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < ok.length; i++) {
    for (let j = i + 1; j < ok.length && j <= i + 12 && ok[i].a.creationTime - ok[j].a.creationTime <= 180000; j++) {
      if (pop(ok[i].h[0] ^ ok[j].h[0]) + pop(ok[i].h[1] ^ ok[j].h[1]) <= 8) parent[find(j)] = find(i);
    }
  }
  const groups = new Map<number, Item[]>();
  ok.forEach((s, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), toItem(s.a)]));
  onProgress(assets.length, assets.length);
  // Largest picture first: the likely best shot of the burst.
  return [...groups.values()].filter((g) => g.length > 1).map((g) => g.sort((x, y) => y.width * y.height - x.width * x.height));
}
