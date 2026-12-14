import { IS_DESKTOP, IS_IOS } from '../platform';
import * as IosHealth from '../iosOps';
import { Linking } from 'react-native';
import { MONO } from '../platform';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Columns, useLayout } from '../layout';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import SwipeWipeMedia, { type AppCache, type AppUsage, type JunkGroup } from '../../modules/swipewipe-media';
import { useActivity } from '../activity';
import { Celebration } from '../components/Celebration';
import { ModeSwitch } from '../components/ModeSwitch';
import { StreakChip } from '../components/Streak';
import { GradientButton, RoundButton, tap } from '../components/ui';
import { useConfig } from '../config';
import * as Haptics from '../haptics';
import type { Mode } from '../mode';
import { appDetails, hasFileAccess, hasUsageAccess, openUsageAccess, requestFileAccess } from '../source';
import { colors, formatBytes, gradients } from '../theme';

type Storage = Awaited<ReturnType<NonNullable<typeof SwipeWipeMedia>['phoneStorage']>>;
type Memory = Awaited<ReturnType<NonNullable<typeof SwipeWipeMedia>['phoneMemory']>>;
type Battery = Awaited<ReturnType<NonNullable<typeof SwipeWipeMedia>['phoneBattery']>>;

const SEGMENTS = [
  { key: 'images', label: 'Photos', color: '#7B61FF' },
  { key: 'videos', label: 'Videos', color: '#C84BFF' },
  { key: 'docs', label: 'Files', color: '#4F8CFF' },
  { key: 'audio', label: 'Audio', color: '#00D9F5' },
  { key: 'apps', label: 'Apps', color: '#FF8A3D' },
  { key: 'other', label: 'System and other', color: '#5C5C78' },
] as const;

const fmtTime = (ms: number) => {
  const m = Math.round(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
};

function Card({ title, icon, children, delay = 0 }: { title: string; icon: keyof typeof Ionicons.glyphMap; children: React.ReactNode; delay?: number }) {
  return (
    <Animated.View entering={FadeInDown.delay(delay).springify()} style={styles.card}>
      <View style={styles.cardHead}>
        <Ionicons name={icon} size={18} color={colors.accent} />
        <Text style={styles.cardTitle}>{title}</Text>
      </View>
      {children}
    </Animated.View>
  );
}

function Bar({ value, color }: { value: number; color: string }) {
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withTiming(Math.max(0, Math.min(1, value)), { duration: 700 });
  }, [value, w]);
  const st = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <View style={styles.bar}>
      <Animated.View style={[styles.barFill, { backgroundColor: color }, st]} />
    </View>
  );
}

/** Phone health: storage, junk, RAM, battery and app caches, with honest limits. */
// Computers and iPhones hide what their system keeps private: other apps' usage and caches.
const LIMITED = IS_DESKTOP || IS_IOS;
const OS = IS_IOS ? 'iOS' : !IS_DESKTOP ? 'Android' : (globalThis as { swipewipe?: { platform: string } }).swipewipe?.platform === 'darwin' ? 'macOS' : 'Windows';

export function Phone({ setMode, openSettings, openProgress }: { setMode: (m: Mode) => void; openSettings: () => void; openProgress: () => void }) {
  const insets = useSafeAreaInsets();
  const { wide, content } = useLayout();
  const { config } = useConfig();
  const { record } = useActivity();
  const native =
    SwipeWipeMedia ??
    (IS_IOS
      ? ({
          phoneStorage: IosHealth.phoneStorage,
          phoneMemory: () => Promise.reject(new Error('iOS keeps memory private')),
          phoneBattery: IosHealth.phoneBattery,
          screenTime: async () => [],
          appCaches: async () => [],
          junkScan: IosHealth.junkScan,
          junkClean: IosHealth.junkClean,
          openSetting: () => Linking.openSettings(),
        } as unknown as NonNullable<typeof SwipeWipeMedia>)
      : null);

  const [storage, setStorage] = useState<Storage | null>(null);
  const [memory, setMemory] = useState<Memory | null>(null);
  const [battery, setBattery] = useState<Battery | null>(null);
  const [usageOk, setUsageOk] = useState(false);
  const [filesOk, setFilesOk] = useState(false);
  const [today, setToday] = useState<AppUsage[]>([]);
  const [recent, setRecent] = useState<AppUsage[]>([]);
  const [caches, setCaches] = useState<AppCache[] | null>(null);
  const [junk, setJunk] = useState<JunkGroup[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [freed, setFreed] = useState<{ bytes: number; count: number } | null>(null);

  const refresh = useCallback(async () => {
    if (!native) return;
    const [s, m, b, u, f] = await Promise.all([
      native.phoneStorage().catch(() => null),
      native.phoneMemory().catch(() => null),
      native.phoneBattery().catch(() => null),
      hasUsageAccess(),
      IS_IOS ? Promise.resolve(true) : hasFileAccess(),
    ]);
    setStorage(s);
    setMemory(m);
    setBattery(b);
    setUsageOk(u);
    setFilesOk(f);
    if (u) {
      native.screenTime(0).then(setToday).catch(() => {});
      native.screenTime(3).then(setRecent).catch(() => {});
      native.appCaches().then(setCaches).catch(() => setCaches([]));
    }
  }, [native]);

  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    // RAM and battery change by the second; refresh them while this tab is open.
    const t = setInterval(() => {
      native?.phoneMemory().then(setMemory).catch(() => {});
      native?.phoneBattery().then(setBattery).catch(() => {});
    }, 3000);
    return () => {
      sub.remove();
      clearInterval(t);
    };
  }, [refresh, native]);

  const scan = async () => {
    if (!native) return;
    setScanning(true);
    setConfirm(false);
    try {
      const g = await native.junkScan();
      setJunk(g);
      // Safe groups start ticked; WhatsApp and old downloads wait for your yes.
      setPicked(new Set(g.filter((x) => x.defaultOn).map((x) => x.id)));
    } catch {
      setJunk([]);
    } finally {
      setScanning(false);
    }
  };

  const selected = (junk ?? []).filter((g) => picked.has(g.id));
  const selBytes = selected.reduce((a, g) => a + g.bytes, 0);
  const selCount = selected.reduce((a, g) => a + g.count, 0);

  const clean = async () => {
    if (!native || !selected.length) return;
    if (!confirm) {
      setConfirm(true);
      return;
    }
    setCleaning(true);
    try {
      const r = await native.junkClean(
        selected.flatMap((g) => g.paths),
        selected.flatMap((g) => g.dirs),
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      record({ deleted: r.removed, freed: r.freed });
      setFreed({ bytes: r.freed, count: r.removed });
      setJunk(null);
      setConfirm(false);
      refresh();
    } finally {
      setCleaning(false);
    }
  };

  // One number for how healthy the phone looks, with the reasons behind it.
  const health = useMemo(() => {
    let score = 100;
    const tips: { text: string; icon: keyof typeof Ionicons.glyphMap }[] = [];
    if (storage) {
      const used = 1 - storage.free / storage.total;
      if (used > 0.7) {
        score -= Math.round((used - 0.7) * 133);
        tips.push({ text: `Storage ${Math.round(used * 100)}% full. Clean junk or swipe large videos.`, icon: 'server' });
      }
    }
    if (junk) {
      const jb = junk.reduce((a, g) => a + g.bytes, 0);
      if (jb > 200 * 1024 * 1024) {
        score -= Math.min(15, Math.round(jb / (1024 * 1024 * 1024)) * 5 + 5);
        tips.push({ text: `${formatBytes(jb)} of junk found below.`, icon: 'trash' });
      }
    }
    if (memory && memory.available / memory.total < 0.15) {
      score -= 15;
      tips.push({ text: 'Memory is tight. Close apps you used in the last few hours.', icon: 'hardware-chip' });
    }
    if (battery && battery.temperature >= 40) {
      score -= 20;
      tips.push({ text: `Battery is hot (${battery.temperature.toFixed(1)}°C). Let it cool, avoid charging while gaming.`, icon: 'thermometer' });
    } else if (battery && battery.temperature >= 37) {
      score -= 8;
      tips.push({ text: `Battery is warm (${battery.temperature.toFixed(1)}°C).`, icon: 'thermometer' });
    }
    score = Math.max(5, Math.min(100, score));
    const color = score >= 80 ? colors.keep : score >= 55 ? colors.gold : colors.del;
    const label = score >= 80 ? 'Great shape' : score >= 55 ? 'Could be better' : 'Needs care';
    return { score, tips, color, label };
  }, [storage, memory, battery, junk]);

  const used = storage ? storage.total - storage.free : 0;
  const ramUsed = memory ? memory.total - memory.available : 0;
  const maxToday = Math.max(1, ...today.map((t) => t.ms));

  return (
    <View style={[styles.root, { paddingTop: insets.top + (wide ? 18 : 8) }]}>
      <View style={[styles.header, wide && { paddingHorizontal: 28 }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.logo}>
            {IS_DESKTOP ? 'Computer' : 'Phone'}<Text style={{ color: colors.keep }}>Health</Text>
          </Text>
          <Text style={styles.sub}>Storage, junk, memory and battery</Text>
        </View>
        {!wide && config.streaks && <StreakChip onPress={openProgress} />}
        {!wide && <RoundButton icon="settings-outline" size={40} color={colors.muted} onPress={() => { tap(); openSettings(); }} />}
      </View>
      {!wide && <ModeSwitch setMode={setMode} />}

      {!native ? (
        <Text style={styles.note}>This build lacks the phone module.</Text>
      ) : (
        <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: insets.bottom + 30 }, wide && styles.page]}>
          <Columns n={wide && content >= 820 ? 2 : 1} gap={16} lead={1}>
          <Animated.View entering={FadeInDown.springify()}>
            <LinearGradient colors={['#10202A', '#140C2A']} style={[styles.hero, { borderColor: health.color }]}>
              <View style={[styles.scoreRing, { borderColor: health.color }]}>
                <Text style={[styles.score, { color: health.color }]}>{health.score}</Text>
                <Text style={styles.scoreOf}>/ 100</Text>
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={styles.heroTitle}>{health.label}</Text>
                {health.tips.length === 0 ? (
                  <Text style={styles.heroTip}>Nothing urgent. Run a junk scan to find more space.</Text>
                ) : (
                  health.tips.map((t) => (
                    <View key={t.text} style={styles.tipRow}>
                      <Ionicons name={t.icon} size={13} color={health.color} />
                      <Text style={styles.heroTip}>{t.text}</Text>
                    </View>
                  ))
                )}
              </View>
            </LinearGradient>
          </Animated.View>

          <Card title="Storage" icon="server" delay={60}>
            {storage ? (
              <>
                <Text style={styles.big}>
                  {formatBytes(used)} <Text style={styles.bigSub}>of {formatBytes(storage.total)} used</Text>
                </Text>
                <View style={styles.stack}>
                  {SEGMENTS.map((sg) => (
                    <View key={sg.key} style={{ flex: Math.max(0.001, storage[sg.key] / storage.total), backgroundColor: sg.color }} />
                  ))}
                  <View style={{ flex: Math.max(0.001, storage.free / storage.total), backgroundColor: colors.surface2 }} />
                </View>
                <View style={styles.legend}>
                  {SEGMENTS.filter((sg) => !LIMITED || storage[sg.key] > 0).map((sg) => (
                    <View key={sg.key} style={styles.legendItem}>
                      <View style={[styles.dot, { backgroundColor: sg.color }]} />
                      <Text style={styles.legendText}>
                        {sg.label} {formatBytes(storage[sg.key])}
                      </Text>
                    </View>
                  ))}
                  <View style={styles.legendItem}>
                    <View style={[styles.dot, { backgroundColor: colors.surface2 }]} />
                    <Text style={styles.legendText}>Free {formatBytes(storage.free)}</Text>
                  </View>
                </View>
                <View style={styles.rowBtns}>
                  <Pressable style={styles.smallBtn} onPress={() => { tap(); setMode('photos'); }}>
                    <Ionicons name="images" size={14} color={colors.text} />
                    <Text style={styles.smallBtnText}>Swipe photos</Text>
                  </Pressable>
                  <Pressable style={styles.smallBtn} onPress={() => { tap(); native.openSetting('storage'); }}>
                    <Ionicons name="open-outline" size={14} color={colors.text} />
                    <Text style={styles.smallBtnText}>{IS_IOS ? 'Settings' : `${OS} storage`}</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <ActivityIndicator color={colors.accent} />
            )}
          </Card>

          <Card title="Junk cleaner" icon="sparkles" delay={120}>
            {!filesOk ? (
              <>
                <Text style={styles.note}>Junk lives in folders Android hides. Allow "All files access" to scan them.</Text>
                <GradientButton label="Allow access" icon="key" colorsList={gradients.brand} onPress={() => requestFileAccess().catch(() => {})} />
              </>
            ) : junk === null ? (
              <>
                <Text style={styles.note}>
                  {IS_IOS
                    ? 'iPhone apps may clean only their own cache. This finds what SwipeWipe saved for previews and sharing.'
                    : IS_DESKTOP
                    ? 'Finds old temporary files and installers left in Downloads. You choose each group, and it all goes to the Trash first.'
                    : 'Finds leftover install files, thumbnail caches, empty folders, old downloads and WhatsApp extras. You choose each group before anything goes.'}
                </Text>
                <GradientButton label={scanning ? 'Scanning…' : 'Scan for junk'} icon="search" colorsList={gradients.brand} onPress={scan} disabled={scanning} />
              </>
            ) : junk.length === 0 ? (
              <Text style={styles.note}>No junk found. Nice and tidy.</Text>
            ) : (
              <>
                {junk.map((g) => {
                  const on = picked.has(g.id);
                  const expanded = open === g.id;
                  return (
                    <View key={g.id} style={styles.group}>
                      <Pressable
                        style={styles.groupRow}
                        onPress={() => {
                          tap();
                          setConfirm(false);
                          setPicked((p) => {
                            const n = new Set(p);
                            if (n.has(g.id)) n.delete(g.id);
                            else n.add(g.id);
                            return n;
                          });
                        }}
                      >
                        <View style={[styles.check, on && styles.checkOn]}>{on && <Ionicons name="checkmark" size={14} color="#fff" />}</View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.groupTitle}>{g.title}</Text>
                          <Text style={styles.groupNote}>{g.note}</Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={styles.groupSize}>{g.bytes > 0 ? formatBytes(g.bytes) : `${g.count}`}</Text>
                          <Text style={styles.groupNote}>{g.count} items</Text>
                        </View>
                      </Pressable>
                      <Pressable onPress={() => setOpen(expanded ? null : g.id)} hitSlop={6}>
                        <Text style={styles.peek}>{expanded ? 'Hide list' : 'See what is inside'}</Text>
                      </Pressable>
                      {expanded && (
                        <View style={styles.fileList}>
                          {[...g.paths, ...g.dirs].slice(0, 30).map((p) => (
                            <Text key={p} style={styles.fileLine} numberOfLines={1}>
                              {p.replace(/^\/storage\/emulated\/0\//, '')}
                            </Text>
                          ))}
                          {g.count > 30 && <Text style={styles.fileLine}>and {g.count - 30} more</Text>}
                        </View>
                      )}
                    </View>
                  );
                })}
                <GradientButton
                  label={
                    cleaning
                      ? 'Cleaning…'
                      : !selected.length
                        ? 'Pick what to clean'
                        : confirm
                          ? `Tap again to delete ${selCount} items`
                          : `Clean ${formatBytes(selBytes)}`
                  }
                  icon="flame"
                  colorsList={gradients.del}
                  onPress={clean}
                  disabled={cleaning || !selected.length}
                  style={{ marginTop: 6 }}
                />
                <Pressable onPress={scan} style={{ alignSelf: 'center', marginTop: 10 }}>
                  <Text style={styles.peek}>Scan again</Text>
                </Pressable>
              </>
            )}
          </Card>

          {!IS_IOS && (
          <Card title="Memory (RAM)" icon="hardware-chip" delay={180}>
            {memory ? (
              <>
                <Text style={styles.big}>
                  {formatBytes(ramUsed)} <Text style={styles.bigSub}>of {formatBytes(memory.total)} in use</Text>
                </Text>
                <Bar value={ramUsed / memory.total} color={ramUsed / memory.total > 0.85 ? colors.del : colors.accent} />
                <Text style={styles.note}>
                  {memory.low ? `${OS} reports low memory right now.` : `${formatBytes(memory.available)} free. ${OS} uses spare RAM on purpose to keep apps quick.`}
                </Text>
                {!LIMITED && <Text style={styles.subHead}>Active in the last 3 hours</Text>}
                {LIMITED ? null : !usageOk ? (
                  <UsageAsk />
                ) : recent.length === 0 ? (
                  <Text style={styles.note}>No other apps used recently.</Text>
                ) : (
                  recent.slice(0, 6).map((a) => (
                    <View key={a.id} style={styles.appRow}>
                      <Text style={styles.appName} numberOfLines={1}>{a.label}</Text>
                      <Text style={styles.appMeta}>{fmtTime(a.ms)}</Text>
                      <Pressable onPress={() => appDetails(a.id).catch(() => {})} style={styles.stopBtn}>
                        <Text style={styles.stopText}>Force stop</Text>
                      </Pressable>
                    </View>
                  ))
                )}
                {IS_DESKTOP ? (
                  <Text style={styles.fine}>SwipeWipe itself uses {formatBytes(memory.own)}. Activity Monitor on a Mac or Task Manager on Windows shows each app.</Text>
                ) : (
                  <Text style={styles.fine}>Android does not let apps see each other's exact RAM. Recently active apps are the likely users.</Text>
                )}
              </>
            ) : (
              <ActivityIndicator color={colors.accent} />
            )}
          </Card>
          )}

          {!(LIMITED && battery && battery.percent < 0) && <Card title="Battery" icon="battery-half" delay={240}>
            {battery ? (
              <>
                <View style={styles.battRow}>
                  <Text style={[styles.battPct, { color: battery.percent < 20 ? colors.del : colors.keep }]}>{Math.round(battery.percent)}%</Text>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.battLine}>
                      {battery.charging ? '⚡ Charging' : 'On battery'}{LIMITED ? '' : ` · ${Math.abs(Math.round(battery.currentMa))} mA`}
                    </Text>
                    {!LIMITED && (
                      <>
                        <Text style={[styles.battLine, { color: battery.temperature >= 40 ? colors.del : battery.temperature >= 37 ? colors.gold : colors.text }]}>
                          🌡 {battery.temperature.toFixed(1)}°C · Health {battery.health}
                        </Text>
                        <Text style={styles.battLine}>{battery.voltage.toFixed(2)} V</Text>
                      </>
                    )}
                  </View>
                </View>
                {!LIMITED && <Text style={styles.subHead}>Screen time today (biggest battery users)</Text>}
                {LIMITED ? null : !usageOk ? (
                  <UsageAsk />
                ) : today.length === 0 ? (
                  <Text style={styles.note}>No screen time yet today.</Text>
                ) : (
                  today.slice(0, 8).map((a) => (
                    <View key={a.id} style={{ gap: 4, marginBottom: 8 }}>
                      <View style={styles.appRow}>
                        <Text style={styles.appName} numberOfLines={1}>{a.label}</Text>
                        <Text style={styles.appMeta}>{fmtTime(a.ms)}</Text>
                      </View>
                      <Bar value={a.ms / maxToday} color={colors.del2} />
                    </View>
                  ))
                )}
                <Pressable style={[styles.smallBtn, { alignSelf: 'flex-start', marginTop: 6 }]} onPress={() => { tap(); native.openSetting('battery'); }}>
                  <Ionicons name="open-outline" size={14} color={colors.text} />
                  <Text style={styles.smallBtnText}>{IS_IOS ? 'Settings' : `${OS} battery usage`}</Text>
                </Pressable>
              </>
            ) : (
              <ActivityIndicator color={colors.accent} />
            )}
          </Card>}

          {!LIMITED && <Card title="App caches" icon="layers" delay={300}>
            {!usageOk ? (
              <UsageAsk />
            ) : caches === null ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <>
                <Text style={styles.note}>
                  {formatBytes(caches.reduce((a, c) => a + c.cache, 0))} of cache across apps. Android only lets each app's own page clear it: tap Clear, then "Clear cache".
                </Text>
                {caches.slice(0, 15).map((c) => (
                  <View key={c.id} style={styles.appRow}>
                    <Text style={styles.appName} numberOfLines={1}>{c.label}</Text>
                    <Text style={styles.appMeta}>{formatBytes(c.cache)}</Text>
                    <Pressable onPress={() => appDetails(c.id).catch(() => {})} style={styles.stopBtn}>
                      <Text style={styles.stopText}>Clear</Text>
                    </Pressable>
                  </View>
                ))}
              </>
            )}
          </Card>}
          </Columns>
        </ScrollView>
      )}

      {freed && <Celebration bytes={freed.bytes} count={freed.count} onDone={() => setFreed(null)} />}
    </View>
  );
}

function UsageAsk() {
  return (
    <Pressable onPress={() => { tap(); openUsageAccess().catch(() => {}); }} style={styles.ask}>
      <Ionicons name="key" size={16} color={colors.gold} />
      <Text style={styles.askText}>Allow Usage access to see this. Switch SwipeWipe on in the list.</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: 12 },
  page: { padding: 28, paddingTop: 20, width: '100%', maxWidth: 1180 },
  logo: { color: colors.text, fontSize: 30, fontWeight: '900', letterSpacing: -1 },
  sub: { color: colors.muted, fontSize: 12, fontWeight: '600', marginTop: 2 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 18, borderRadius: 26, borderWidth: 1.5 },
  scoreRing: { width: 104, height: 104, borderRadius: 52, borderWidth: 8, alignItems: 'center', justifyContent: 'center' },
  score: { fontSize: 36, fontWeight: '900' },
  scoreOf: { color: colors.muted, fontSize: 11, fontWeight: '700', marginTop: -4 },
  heroTitle: { color: colors.text, fontSize: 20, fontWeight: '900' },
  heroTip: { color: colors.muted, fontSize: 12, lineHeight: 17, flex: 1 },
  tipRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  card: { backgroundColor: colors.surface, borderRadius: 22, padding: 16, borderWidth: 1, borderColor: colors.border, gap: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '900' },
  big: { color: colors.text, fontSize: 22, fontWeight: '900' },
  bigSub: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  stack: { flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  rowBtns: { flexDirection: 'row', gap: 8 },
  smallBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: colors.surface2 },
  smallBtnText: { color: colors.text, fontWeight: '700', fontSize: 12 },
  note: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  fine: { color: colors.muted, fontSize: 11, lineHeight: 15, marginTop: 4 },
  subHead: { color: colors.text, fontWeight: '800', fontSize: 13, marginTop: 6 },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.surface2, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  group: { borderRadius: 14, backgroundColor: colors.bg2, padding: 12, borderWidth: 1, borderColor: colors.border, gap: 6 },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  check: { width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  groupTitle: { color: colors.text, fontWeight: '800', fontSize: 14 },
  groupNote: { color: colors.muted, fontSize: 11, marginTop: 2 },
  groupSize: { color: colors.text, fontWeight: '900', fontSize: 14 },
  peek: { color: colors.accent, fontWeight: '800', fontSize: 12 },
  fileList: { gap: 3, paddingTop: 4 },
  fileLine: { color: colors.muted, fontSize: 11, fontFamily: MONO },
  appRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  appName: { flex: 1, color: colors.text, fontWeight: '700', fontSize: 13 },
  appMeta: { color: colors.muted, fontWeight: '700', fontSize: 12 },
  stopBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: colors.surface2 },
  stopText: { color: colors.text, fontWeight: '800', fontSize: 11 },
  battRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  battPct: { fontSize: 44, fontWeight: '900' },
  battLine: { color: colors.text, fontWeight: '700', fontSize: 13 },
  ask: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 12, backgroundColor: 'rgba(255,209,102,0.08)', borderWidth: 1, borderColor: 'rgba(255,209,102,0.4)' },
  askText: { flex: 1, color: colors.text, fontSize: 12, fontWeight: '700' },
});
