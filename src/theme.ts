export const colors = {
  bg: '#07070D',
  bg2: '#0E0E18',
  surface: '#151522',
  surface2: '#1D1D2E',
  border: '#2A2A40',
  text: '#F4F4FF',
  muted: '#8C8CA8',
  keep: '#00F5A0',
  keep2: '#00D9F5',
  del: '#FF2E63',
  del2: '#FF7A45',
  accent: '#7B61FF',
  accent2: '#C84BFF',
  gold: '#FFD166',
};

export const gradients = {
  brand: ['#7B61FF', '#C84BFF', '#FF2E63'] as const,
  keep: ['#00F5A0', '#00D9F5'] as const,
  del: ['#FF2E63', '#FF7A45'] as const,
  bg: ['#07070D', '#100B22', '#07070D'] as const,
};

export function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1) return '0 MB';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n >= 100 || i < 2 ? Math.round(n) : n.toFixed(1)} ${units[i]}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function formatDate(ms: number): string {
  if (!ms) return 'Unknown date';
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function monthKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS_LONG[m - 1]} ${y}`;
}

export function formatDuration(sec: number): string {
  const s = Math.round(sec || 0);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The most recently used few on top (newest first), everything else A to Z. */
export function recentThenAlpha<T>(list: T[], name: (x: T) => string, recent: string[], top = 3): T[] {
  const head = recent.slice(0, top);
  const rank = new Map(head.map((r, i) => [r, i]));
  return [...list].sort((a, b) => {
    const ra = rank.get(name(a));
    const rb = rank.get(name(b));
    if (ra !== undefined || rb !== undefined) return (ra ?? 1e6) - (rb ?? 1e6);
    return name(a).localeCompare(name(b), undefined, { sensitivity: 'base', numeric: true });
  });
}
