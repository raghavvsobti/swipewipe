/**
 * Safe storage for the app's lists.
 *
 * - Data lives in JSON files (no size limit), not one AsyncStorage row (2 MB limit on Android).
 * - Writes go to a temp file first, then replace the real one, so a crash mid-write never corrupts it.
 * - A backup copy is kept for each of the last 3 days. A bad main file falls back to the newest good backup.
 * - Old AsyncStorage data migrates on first load, read in chunks if the row grew too big.
 * - If nothing loads, the caller must not save, so a failed load never wipes real data.
 */
import { IS_DESKTOP } from './platform';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FS from 'expo-file-system/legacy';
import SwipeWipeMedia from '../modules/swipewipe-media';

const DIR = `${FS.documentDirectory ?? ''}swipewipe/`;
const file = (key: string, suffix = '') => `${DIR}${key.replace(/[^a-z0-9]+/gi, '_')}${suffix}.json`;
const BACKUPS = 3;

async function ensureDir() {
  const info = await FS.getInfoAsync(DIR);
  if (!info.exists) await FS.makeDirectoryAsync(DIR, { intermediates: true });
}

async function readJson(uri: string): Promise<unknown | undefined> {
  try {
    const info = await FS.getInfoAsync(uri);
    if (!info.exists) return undefined;
    return JSON.parse(await FS.readAsStringAsync(uri));
  } catch {
    return undefined;
  }
}

export type Loaded<T> = { ok: true; data: T | null; source: string } | { ok: false };

/** ok:false means something exists but could not be read: do not save over it. */
export async function load<T>(key: string): Promise<Loaded<T>> {
  if (IS_DESKTOP) {
    try {
      const raw = await SwipeWipeMedia!.storeRead!(key);
      if (raw) return { ok: true, data: JSON.parse(raw) as T, source: 'file' };
      const old = await AsyncStorage.getItem(key).catch(() => null);
      return { ok: true, data: old ? (JSON.parse(old) as T) : null, source: old ? 'asyncstorage' : 'file' };
    } catch {
      return { ok: false };
    }
  }
  try {
    await ensureDir();
  } catch {
    return { ok: false };
  }
  const main = await readJson(file(key));
  if (main !== undefined) return { ok: true, data: main as T, source: 'file' };

  const mainExists = (await FS.getInfoAsync(file(key)).catch(() => ({ exists: false }))).exists;
  for (let i = 1; i <= BACKUPS; i++) {
    const b = await readJson(file(key, `.bak${i}`));
    if (b !== undefined) return { ok: true, data: b as T, source: `backup ${i}` };
  }
  if (mainExists) return { ok: false };

  // First run on this version: migrate from AsyncStorage.
  try {
    const raw = await AsyncStorage.getItem(key);
    return { ok: true, data: raw ? (JSON.parse(raw) as T) : null, source: 'asyncstorage' };
  } catch {
    // Row too big for a normal read: read it in chunks straight from the database.
    try {
      const raw = SwipeWipeMedia ? await SwipeWipeMedia.rkRead(key) : null;
      if (raw) return { ok: true, data: JSON.parse(raw) as T, source: 'recovered' };
    } catch {
      // fall through
    }
    return { ok: false };
  }
}

const lastBackupDay: Record<string, string> = {};

export async function save(key: string, data: unknown): Promise<void> {
  const json = JSON.stringify(data);
  if (IS_DESKTOP) {
    await SwipeWipeMedia!.storeWrite!(key, json);
    return;
  }
  const target = file(key);
  const tmp = file(key, '.tmp');
  await ensureDir();
  // Once a day, rotate backups before overwriting.
  const today = new Date().toDateString();
  if (lastBackupDay[key] !== today) {
    lastBackupDay[key] = today;
    try {
      if ((await FS.getInfoAsync(target)).exists) {
        for (let i = BACKUPS; i > 1; i--) {
          const from = file(key, `.bak${i - 1}`);
          if ((await FS.getInfoAsync(from)).exists) await FS.copyAsync({ from, to: file(key, `.bak${i}`) });
        }
        await FS.copyAsync({ from: target, to: file(key, '.bak1') });
      }
    } catch {
      // a missed backup should never block a save
    }
  }
  await FS.writeAsStringAsync(tmp, json);
  await FS.moveAsync({ from: tmp, to: target });
}
