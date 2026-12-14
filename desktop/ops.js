// Node side of the desktop app: everything the Android Kotlin module does, done with plain files.
// Albums and categories are real folders. Deletes go to the system Trash or Recycle Bin.
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { shell, nativeImage, dialog, BrowserWindow } = require('electron');

const HOME = os.homedir();
const P = (...a) => path.join(HOME, ...a);
const slash = (p) => p.replace(/\\/g, '/');

const EXT = {
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'bmp', 'tif', 'tiff', 'avif'],
  video: ['mp4', 'mov', 'm4v', 'avi', 'mkv', 'webm', '3gp', 'wmv'],
  audio: ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus', 'wma', 'amr'],
  pdf: ['pdf'],
  doc: ['doc', 'docx', 'odt', 'rtf', 'txt', 'md', 'json', 'xml', 'html', 'htm', 'log'],
  sheet: ['xls', 'xlsx', 'ods', 'csv', 'tsv'],
  slide: ['ppt', 'pptx', 'odp', 'key'],
  archive: ['zip', 'rar', '7z', 'tar', 'gz'],
  apk: ['apk', 'exe', 'msi', 'dmg', 'pkg'],
  ebook: ['epub', 'mobi'],
};
const DOC_KINDS = ['pdf', 'doc', 'sheet', 'slide', 'archive', 'apk', 'ebook'];
const MIME = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
  bmp: 'image/bmp', tif: 'image/tiff', tiff: 'image/tiff', avif: 'image/avif', mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4',
  avi: 'video/x-msvideo', mkv: 'video/x-matroska', webm: 'video/webm', '3gp': 'video/3gpp', wmv: 'video/x-ms-wmv', mp3: 'audio/mpeg',
  m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/opus', pdf: 'application/pdf',
  txt: 'text/plain', md: 'text/markdown', json: 'application/json', csv: 'text/csv', html: 'text/html', zip: 'application/zip',
};
const extOf = (n) => (n.includes('.') ? n.slice(n.lastIndexOf('.') + 1).toLowerCase() : '');
const kindOf = (e) => Object.keys(EXT).find((k) => EXT[k].includes(e)) || 'other';
const CAT_KINDS = { media: ['image', 'video'], audio: ['audio'], docs: DOC_KINDS };

function videosDir() {
  return process.platform === 'darwin' ? P('Movies') : P('Videos');
}
/** Where each category lives. The first root is where new albums go. */
function roots(cat) {
  if (cat === 'media') return [P('Pictures'), videosDir(), P('Desktop'), P('Downloads')];
  if (cat === 'audio') return [P('Music'), P('Downloads'), P('Desktop')];
  return [P('Documents'), P('Downloads'), P('Desktop')];
}
/** Android-style relative folders map onto the computer's own folders. */
function resolveTarget(folder) {
  const f = slash(folder).replace(/\/+$/, '');
  if (path.isAbsolute(folder) || /^[A-Za-z]:\//.test(f)) return path.normalize(folder);
  const [top, ...rest] = f.split('/');
  const base = { DCIM: P('Pictures'), Pictures: P('Pictures'), Music: P('Music'), Documents: P('Documents'), Movies: videosDir() }[top];
  if (base) return rest.length ? path.join(base, ...rest) : base;
  return path.join(P('Pictures'), ...f.split('/'));
}

const SKIP = new Set(['node_modules', 'Library', 'AppData', '$RECYCLE.BIN', 'System Volume Information', 'Applications']);
const skipDir = (name) => name.startsWith('.') || SKIP.has(name) || /\.(photoslibrary|app|bundle|framework|lrlibrary)$/i.test(name);

// Your ignore list. A plain name skips every folder with that name. A path skips that folder.
// ".git" means: skip any code project (a folder that holds a .git folder).
const DEFAULT_IGNORE = ['.git', 'GitHub', 'node_modules', 'venv', 'Pods', 'build', 'dist'];
let ignore = DEFAULT_IGNORE.slice();
let ignoreNames = new Set();
let ignorePaths = [];
function applyIgnore(list) {
  ignore = list;
  ignoreNames = new Set(list.filter((x) => !/[\\/]/.test(x) && !x.startsWith('~')).map((x) => x.toLowerCase()));
  ignorePaths = list
    .filter((x) => /[\\/]/.test(x) || x.startsWith('~'))
    .map((x) => slash(path.normalize(x.startsWith('~') ? path.join(HOME, x.slice(1)) : x)).replace(/\/+$/, '').toLowerCase());
}
applyIgnore(ignore);
function ignored(full, name) {
  if (ignoreNames.has(name.toLowerCase())) return true;
  const p = slash(full).toLowerCase();
  return ignorePaths.some((x) => p === x || p.startsWith(x + '/'));
}

// Scans are cached per category and dropped after any change.
const cache = {};
async function walk(dir, exts, out, depth, seen) {
  if (depth > 8 || out.length > 300000) return;
  let ents;
  try {
    ents = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  // A code project: skip it whole when ".git" is on the ignore list.
  if (depth > 0 && ignoreNames.has('.git') && ents.some((e) => e.name === '.git')) return;
  for (const e of ents) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!skipDir(e.name) && !ignored(full, e.name)) await walk(full, exts, out, depth + 1, seen);
    } else if (e.isFile() && !e.name.startsWith('.')) {
      const ext = extOf(e.name);
      if (!exts.has(ext) || seen.has(full)) continue;
      seen.add(full);
      try {
        const st = await fsp.stat(full);
        const kind = kindOf(ext);
        const born = st.birthtimeMs > 0 ? Math.min(st.birthtimeMs, st.mtimeMs) : st.mtimeMs;
        out.push({
          id: slash(full),
          path: slash(full),
          name: e.name,
          size: st.size,
          date: kind === 'image' || kind === 'video' ? born : st.mtimeMs,
          mime: MIME[ext] || null,
          kind,
          isVideo: kind === 'video',
          width: 0,
          height: 0,
          duration: 0,
        });
      } catch {}
    }
  }
}
async function catalog(cat) {
  const c = cache[cat];
  if (c && Date.now() - c.at < 120000) return c.rows;
  const exts = new Set(CAT_KINDS[cat].flatMap((k) => EXT[k]));
  const rows = [];
  const seen = new Set();
  for (const r of roots(cat)) await walk(r, exts, rows, 0, seen);
  cache[cat] = { at: Date.now(), rows };
  return rows;
}
const dirty = () => {
  for (const k of Object.keys(cache)) delete cache[k];
};

// Width and height from the file header, for the masonry grid and card shapes.
let sizeOf = null;
try {
  sizeOf = require('image-size').imageSize || require('image-size');
} catch {}
function withDims(rows) {
  for (const r of rows) {
    if (r.kind !== 'image' || r.width) continue;
    try {
      const d = sizeOf(fs.readFileSync(r.path).subarray(0, 512 * 1024));
      const turn = d.orientation && d.orientation >= 5;
      r.width = (turn ? d.height : d.width) || 0;
      r.height = (turn ? d.width : d.height) || 0;
    } catch {}
  }
  return rows;
}

function sortRows(rows, sort) {
  const by = {
    date_desc: (a, b) => b.date - a.date,
    date_asc: (a, b) => a.date - b.date,
    size_desc: (a, b) => b.size - a.size,
    name: (a, b) => a.name.localeCompare(b.name),
  };
  return rows.slice().sort(by[sort] || by.date_desc);
}
const inFolder = (r, folder) => slash(path.dirname(r.path)) === slash(folder).replace(/\/+$/, '');
function page(rows, offset, limit) {
  const items = withDims(rows.slice(offset, offset + limit));
  return { items, hasMore: offset + limit < rows.length, total: rows.length };
}

// Ids are paths. After a move, old ids still resolve to the new place.
const movedTo = new Map();
function current(id) {
  let p = id;
  for (let i = 0; i < 20 && movedTo.has(p); i++) p = movedTo.get(p);
  return p;
}
async function uniqueDest(dir, name) {
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length);
  let dest = path.join(dir, name);
  for (let n = 1; fs.existsSync(dest); n++) dest = path.join(dir, `${base} (${n})${ext}`);
  return dest;
}
async function moveOne(from, dir) {
  const src = current(from);
  if (slash(path.dirname(src)) === slash(dir)) return slash(src);
  await fsp.mkdir(dir, { recursive: true });
  const dest = await uniqueDest(dir, path.basename(src));
  try {
    await fsp.rename(src, dest);
  } catch (e) {
    if (e.code !== 'EXDEV') throw e;
    await fsp.copyFile(src, dest);
    await fsp.unlink(src);
  }
  const out = slash(dest);
  movedTo.set(slash(from), out);
  movedTo.set(slash(src), out);
  return out;
}
async function trash(paths) {
  let n = 0;
  for (const p of paths) {
    try {
      await shell.trashItem(path.normalize(current(p)));
      n++;
    } catch {}
  }
  dirty();
  return n;
}

function foldersOf(rows) {
  const m = new Map();
  for (const r of rows) {
    const d = slash(path.dirname(r.path));
    m.set(d, (m.get(d) || 0) + 1);
  }
  return [...m.entries()].map(([p, count]) => ({ id: p, path: p, title: path.basename(p), count })).sort((a, b) => a.title.localeCompare(b.title));
}
function within(rows, from, to) {
  return rows.filter((r) => (from == null || r.date >= from) && (to == null || r.date < to));
}

async function md5(file) {
  return new Promise((res, rej) => {
    const h = crypto.createHash('md5');
    fs.createReadStream(file).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej);
  });
}

function thumbImage(p, size) {
  if (process.platform === 'linux') return Promise.resolve(null);
  return nativeImage.createThumbnailFromPath(path.normalize(p), { width: size, height: size }).catch(() => null);
}
function lookHash(img) {
  const small = img.resize({ width: 9, height: 8, quality: 'good' });
  const px = small.toBitmap(); // BGRA
  let hash = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const i = (y * 9 + x) * 4;
      const j = i + 4;
      const ga = px[i + 2] * 299 + px[i + 1] * 587 + px[i] * 114;
      const gb = px[j + 2] * 299 + px[j + 1] * 587 + px[j] * 114;
      if (ga > gb) hash |= 1n << BigInt(y * 8 + x);
    }
  }
  return hash;
}
function bits(x) {
  let n = 0;
  while (x) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
}

function audioType(r) {
  const p = r.path.toLowerCase();
  if (p.includes('whatsapp')) return 'whatsapp';
  if (/voice|record|memo|ptt/.test(p) || ['amr', 'opus'].includes(extOf(r.name))) return 'voice';
  return 'music';
}
// Song tags: title, artist, album, length and cover, read once per file.
let mmLib = null;
const tags = new Map();
async function readTags(p) {
  if (tags.has(p)) return tags.get(p);
  let t = null;
  try {
    mmLib = mmLib || (await import('music-metadata'));
    const m = await mmLib.parseFile(p, { duration: true, skipCovers: false });
    t = { title: m.common.title, artist: m.common.artist, album: m.common.album, duration: m.format.duration || 0, cover: m.common.picture && m.common.picture[0] };
  } catch {}
  tags.set(p, t);
  return t;
}
async function toAudio(r) {
  const t = await readTags(r.path);
  return {
    id: r.id,
    path: r.path,
    name: r.name,
    title: (t && t.title) || r.name.replace(/\.[^.]+$/, ''),
    artist: (t && t.artist) || '',
    album: (t && t.album) || path.basename(path.dirname(r.path)),
    duration: t ? t.duration : 0,
    size: r.size,
    date: r.date,
    mime: r.mime,
  };
}

async function dirSize(dir, depth = 0) {
  let total = 0;
  const files = [];
  if (depth > 6) return { total, files };
  let ents = [];
  try {
    ents = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return { total, files };
  }
  for (const e of ents) {
    const full = path.join(dir, e.name);
    try {
      if (e.isDirectory()) {
        const s = await dirSize(full, depth + 1);
        total += s.total;
        files.push(...s.files);
      } else {
        const st = await fsp.stat(full);
        total += st.size;
        files.push({ p: full, size: st.size, at: st.mtimeMs });
      }
    } catch {}
  }
  return { total, files };
}

function makeOps(send, store) {
  try {
    const saved = store && store.read('ignore');
    if (saved) applyIgnore(JSON.parse(saved));
  } catch {}
  const progress = (done, total) => send('onScanProgress', { done, total });
  return {
    async queryFiles(kinds, sort, offset, limit, from, to, folder) {
      const media = kinds.some((k) => k === 'media' || k === 'image' || k === 'video' || k === 'screenshot');
      let rows = await catalog(media ? 'media' : 'docs');
      if (media) {
        if (kinds.includes('video')) rows = rows.filter((r) => r.kind === 'video');
        if (kinds.includes('image')) rows = rows.filter((r) => r.kind === 'image');
        if (kinds.includes('screenshot')) rows = rows.filter((r) => /screen ?shot|screen recording|snip/i.test(r.name));
      } else if (kinds.length) rows = rows.filter((r) => kinds.includes(r.kind));
      if (folder) rows = rows.filter((r) => inFolder(r, folder));
      return page(sortRows(within(rows, from, to), sort), offset, limit);
    },
    async mediaBySize(onlyVideo, offset, limit) {
      let rows = await catalog('media');
      if (onlyVideo) rows = rows.filter((r) => r.isVideo);
      return page(sortRows(rows, 'size_desc'), offset, limit);
    },
    async fileDates(cat) {
      return (await catalog(cat === 'media' ? 'media' : 'docs')).map((r) => ({ id: r.id, date: r.date }));
    },
    async fileFolders(cat) {
      return foldersOf(await catalog(cat === 'media' ? 'media' : 'docs'));
    },
    async queryAudio(filter, sort, offset, limit, from, to) {
      let rows = await catalog('audio');
      if (filter && filter !== 'all') rows = rows.filter((r) => audioType(r) === filter);
      const p = page(sortRows(within(rows, from, to), sort), offset, limit);
      return { ...p, items: await Promise.all(p.items.map(toAudio)) };
    },
    async audioDates() {
      return (await catalog('audio')).map((r) => ({ id: r.id, date: r.date }));
    },
    async audioFolders() {
      return foldersOf(await catalog('audio'));
    },
    async audioArt(id) {
      const t = await readTags(current(id));
      if (!t || !t.cover) return null;
      return `data:${t.cover.format || 'image/jpeg'};base64,${Buffer.from(t.cover.data).toString('base64')}`;
    },
    async moveFiles(paths, folder) {
      const dir = resolveTarget(folder);
      const out = {};
      for (const p of paths) {
        try {
          out[p] = await moveOne(p, dir);
        } catch {}
      }
      dirty();
      return out;
    },
    async moveToFolder(ids, folder) {
      const dir = resolveTarget(folder);
      let n = 0;
      for (const id of ids) {
        try {
          await moveOne(id, dir);
          n++;
        } catch {}
      }
      dirty();
      return n;
    },
    async moveGroups(ids, folders) {
      let n = 0;
      for (let i = 0; i < ids.length; i++) {
        try {
          await moveOne(ids[i], resolveTarget(folders[i]));
          n++;
        } catch {}
      }
      dirty();
      return n;
    },
    async renameFolder(p, newName) {
      const dest = path.join(path.dirname(p), newName.replace(/[\\/:*?"<>|]/g, ' ').trim());
      await fsp.rename(p, dest);
      dirty();
      return slash(dest);
    },
    deleteFiles: (paths) => trash(paths),
    deleteMedia: (ids) => trash(ids),
    async mediaPaths(ids) {
      const out = {};
      for (const id of ids) {
        const p = current(id);
        try {
          out[id] = { path: slash(p), size: (await fsp.stat(p)).size };
        } catch {}
      }
      return out;
    },
    async findByName(names) {
      return names.map(() => null);
    },
    async contentUriForPath(p) {
      return current(p);
    },
    async readText(p, max) {
      const fd = await fsp.open(current(p), 'r');
      try {
        const buf = Buffer.alloc(Math.min(max, 2_000_000));
        const { bytesRead } = await fd.read(buf, 0, buf.length, 0);
        return buf.subarray(0, bytesRead).toString('utf8');
      } finally {
        await fd.close();
      }
    },
    async officeText() {
      return { kind: 'none' };
    },
    async thumb(id, p, isVideo, size) {
      const img = await thumbImage(current(p || id), size);
      return img && !img.isEmpty() ? img.toDataURL() : null;
    },
    async pdfPage(p, pageNo, width) {
      // Grid and card previews: the system's own document thumbnail (Quick Look or Explorer).
      const img = await thumbImage(current(p), Math.max(200, Math.min(1200, width)));
      if (!img || img.isEmpty()) throw new Error('No preview');
      const s = img.getSize();
      return { uri: img.toDataURL(), width: s.width, height: s.height, count: 1 };
    },
    async findDuplicates(kind) {
      const rows = await catalog(kind === 'media' ? 'media' : kind === 'audio' ? 'audio' : 'docs');
      const bySize = new Map();
      for (const r of rows) if (r.size > 0) bySize.set(r.size, [...(bySize.get(r.size) || []), r]);
      const cands = [...bySize.values()].filter((g) => g.length > 1);
      const total = cands.reduce((a, g) => a + g.length, 0);
      let done = 0;
      const groups = [];
      for (const g of cands) {
        const byHash = new Map();
        for (const r of g) {
          try {
            const h = await md5(r.path);
            byHash.set(h, [...(byHash.get(h) || []), r]);
          } catch {}
          if (++done % 10 === 0) progress(done, total);
        }
        for (const same of byHash.values()) if (same.length > 1) groups.push(withDims(same.sort((a, b) => a.date - b.date)));
      }
      progress(total, total);
      return groups.sort((a, b) => b[0].size * (b.length - 1) - a[0].size * (a.length - 1));
    },
    async findSimilar(max) {
      let rows = sortRows((await catalog('media')).filter((r) => r.kind === 'image'), 'date_desc');
      if (max > 0) rows = rows.slice(0, max);
      const shots = [];
      for (let i = 0; i < rows.length; i++) {
        const img = await thumbImage(rows[i].path, 96);
        if (img && !img.isEmpty()) shots.push({ r: rows[i], h: lookHash(img) });
        if (i % 25 === 0) progress(i, rows.length);
      }
      const parent = shots.map((_, i) => i);
      const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
      for (let i = 0; i < shots.length; i++) {
        for (let j = i + 1; j < shots.length && j <= i + 12 && shots[i].r.date - shots[j].r.date <= 180000; j++) {
          if (bits(shots[i].h ^ shots[j].h) <= 8) parent[find(j)] = find(i);
        }
      }
      const by = new Map();
      shots.forEach((s, i) => by.set(find(i), [...(by.get(find(i)) || []), s.r]));
      progress(rows.length, rows.length);
      return [...by.values()].filter((g) => g.length > 1).map((g) => withDims(g.sort((a, b) => b.size - a.size)));
    },
    async phoneStorage() {
      let total = 0;
      let free = 0;
      try {
        const s = await fsp.statfs(HOME);
        total = s.blocks * s.bsize;
        free = s.bavail * s.bsize;
      } catch {}
      const sum = async (cat, pred) => (await catalog(cat)).filter(pred || (() => true)).reduce((a, r) => a + r.size, 0);
      const images = await sum('media', (r) => r.kind === 'image');
      const videos = await sum('media', (r) => r.kind === 'video');
      const audio = await sum('audio');
      const docs = await sum('docs');
      const used = Math.max(0, total - free);
      return { total, free, images, videos, audio, docs, apps: 0, other: Math.max(0, used - images - videos - audio - docs) };
    },
    async phoneMemory() {
      const total = os.totalmem();
      const available = os.freemem();
      return { total, available, threshold: 0, low: available / total < 0.08, own: process.memoryUsage().rss };
    },
    async screenTime() {
      return [];
    },
    async appCaches() {
      return [];
    },
    async junkScan() {
      const groups = [];
      const week = Date.now() - 7 * 864e5;
      const tmp = await dirSize(os.tmpdir());
      const oldTmp = tmp.files.filter((f) => f.at < week);
      if (oldTmp.length) {
        groups.push({ id: 'temp', title: 'Old temporary files', note: 'Left behind by apps, untouched for a week', count: oldTmp.length, bytes: oldTmp.reduce((a, f) => a + f.size, 0), paths: oldTmp.map((f) => f.p), dirs: [], defaultOn: true });
      }
      const dl = (await catalog('docs')).filter((r) => r.kind === 'apk' && slash(r.path).startsWith(slash(P('Downloads'))));
      if (dl.length) {
        groups.push({ id: 'installers', title: 'Installers in Downloads', note: 'Setup files for apps you already installed', count: dl.length, bytes: dl.reduce((a, r) => a + r.size, 0), paths: dl.map((r) => r.path), dirs: [], defaultOn: false });
      }
      return groups;
    },
    async junkClean(paths) {
      let freed = 0;
      let removed = 0;
      for (const p of paths) {
        try {
          const st = await fsp.stat(p);
          await shell.trashItem(path.normalize(p));
          freed += st.size;
          removed++;
        } catch {}
      }
      dirty();
      return { freed, removed };
    },
    async openSetting(which) {
      const mac = { storage: 'x-apple.systempreferences:com.apple.settings.Storage', battery: 'x-apple.systempreferences:com.apple.preference.battery', settings: 'x-apple.systempreferences:' };
      const win = { storage: 'ms-settings:storagesense', battery: 'ms-settings:batterysaver', settings: 'ms-settings:' };
      const url = (process.platform === 'darwin' ? mac : win)[which] || '';
      if (url) await shell.openExternal(url);
    },
    home: async () => slash(HOME),
    getIgnore: async () => ignore,
    async setIgnore(list) {
      applyIgnore(list.map((x) => String(x).trim()).filter(Boolean));
      if (store) store.write('ignore', JSON.stringify(ignore));
      dirty();
      return ignore;
    },
    async pickFolder() {
      const r = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow(), { properties: ['openDirectory'], defaultPath: HOME });
      return r.canceled || !r.filePaths[0] ? null : slash(r.filePaths[0]);
    },
    hasAllFilesAccess: async () => true,
    requestAllFilesAccess: async () => true,
    hasUsageAccess: async () => false,
    openUsageAccess: async () => {},
    listApps: async () => [],
    appIcon: async () => null,
    launchApp: async () => false,
    appDetails: async () => {},
    isInstalled: async () => false,
    uninstallApp: async () => false,
    rkRead: async () => null,
    async openPath(p) {
      const err = await shell.openPath(path.normalize(current(p)));
      if (err) throw new Error(err);
    },
    async showInFolder(p) {
      shell.showItemInFolder(path.normalize(current(p)));
    },
  };
}

module.exports = { makeOps, slash };
