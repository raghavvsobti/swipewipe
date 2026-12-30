import { IgnoreFolders } from '../components/IgnoreFolders';
import { DESKTOP_OFF, IOS_OFF, IS_DESKTOP, IS_IOS, IS_PLAY, PLAY_OFF } from '../platform';
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Columns, useLayout } from '../layout';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tap } from '../components/ui';
import { useConfig, type Config } from '../config';
import { describeError, mergeDuplicateAlbums } from '../media';
import { askPermission, sendTest } from '../reminders';
import { openUsageAccess } from '../source';
import { useStore } from '../store';
import { colors } from '../theme';

type BoolKey = { [K in keyof Config]: Config[K] extends boolean ? K : never }[keyof Config];

const SECTIONS: { title: string; rows: { key: BoolKey; label: string; note: string; icon: keyof typeof Ionicons.glyphMap }[] }[] = [
  {
    title: 'Motivation',
    rows: [
      { key: 'streaks', label: 'Streaks', note: 'Flame on the home screen and daily goal celebrations', icon: 'flame' },
      { key: 'levels', label: 'Levels', note: 'XP ladder and level-up animations', icon: 'trophy' },
      { key: 'confetti', label: 'Confetti', note: 'Party effects after deleting and leveling up', icon: 'sparkles' },
      { key: 'storageStats', label: 'Storage stats', note: 'Freed, wiped and kept line under the logo', icon: 'stats-chart' },
    ],
  },
  {
    title: 'Swiping',
    rows: [
      { key: 'swipeUpFavorite', label: 'Swipe up to favorite', note: 'Also shows the star button', icon: 'star' },
      { key: 'swipeDownSave', label: 'Swipe down to save again', note: 'Into the last album or list you picked', icon: 'arrow-down-circle' },
      { key: 'prevNext', label: 'Prev and Next', note: 'Flip between cards before deciding', icon: 'swap-horizontal' },
      { key: 'undo', label: 'Undo button', note: 'Bring back your last swipe', icon: 'arrow-undo' },
      { key: 'shakeUndo', label: 'Shake to undo', note: 'Shake the phone to bring back your last swipe', icon: 'phone-portrait' },
      { key: 'sandEffect', label: 'Sand effect', note: 'Wiped cards crumble into sand. Tilt the phone to steer it', icon: 'sparkles' },
      { key: 'autoplayVideos', label: 'Autoplay videos', note: 'Videos start by themselves in full view', icon: 'play-circle' },
      { key: 'cardBadges', label: 'Card badges', note: 'Album, categories and star on each card', icon: 'pricetags' },
      { key: 'haptics', label: 'Vibration', note: 'Small taps on every swipe and button', icon: 'pulse' },
    ],
  },
  {
    title: 'Features',
    rows: [
      { key: 'filesMode', label: 'Files mode', note: 'Swipe PDFs and documents', icon: 'document-text' },
      { key: 'audioMode', label: 'Audio mode', note: 'Swipe music, voice notes and recordings', icon: 'musical-notes' },
      { key: 'labelsAsFolders', label: 'Categories are folders', note: 'Labeled photos, audio and files move into a folder of the same name', icon: 'folder' },
      { key: 'appsMode', label: 'Apps mode', note: 'Swipe installed apps to keep or uninstall', icon: 'apps' },
      { key: 'phoneMode', label: 'Phone health', note: 'Storage, junk, RAM and battery tab', icon: 'speedometer' },
      { key: 'duplicates', label: 'Duplicates finder', note: 'Copy button on the home screen', icon: 'copy' },
      { key: 'tutorialOnLaunch', label: 'Tutorial for new installs', note: 'Shows the walkthrough the first time', icon: 'school' },
    ],
  },
];

const GOALS = [5, 10, 20, 30, 50, 100];

export function Settings({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const { wide, content } = useLayout();
  const { config, set, reset, replayTutorial } = useConfig();
  const store = useStore();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [confirmFresh, setConfirmFresh] = useState(false);

  const toggleReminders = async (on: boolean) => {
    tap();
    if (on) {
      const ok = await askPermission();
      if (!ok) {
        setMsg('Notifications are blocked. Allow them for SwipeWipe in Android Settings.');
        return;
      }
    }
    set('reminders', on);
    setMsg(on ? 'Daily reminder is on.' : 'Daily reminder is off.');
  };

  const shiftTime = (mins: number) => {
    tap();
    const total = (config.reminderHour * 60 + config.reminderMinute + mins + 24 * 60) % (24 * 60);
    set('reminderHour', Math.floor(total / 60));
    set('reminderMinute', total % 60);
  };
  const h12 = config.reminderHour % 12 === 0 ? 12 : config.reminderHour % 12;
  const ampm = config.reminderHour < 12 ? 'AM' : 'PM';
  const time = `${h12}:${String(config.reminderMinute).padStart(2, '0')} ${ampm}`;

  const merge = async () => {
    setBusy(true);
    setMsg('');
    try {
      const r = await mergeDuplicateAlbums();
      store.remap(r.moved);
      setMsg(r.groups ? `Merged ${r.groups} sets of same-name albums.` : 'No same-name albums found.');
    } catch (e) {
      setMsg(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + (wide ? 18 : 8) }]}>
      <View style={[styles.header, wide && { paddingHorizontal: 28 }]}>
        {!wide && (
        <Pressable onPress={() => { tap(); onBack(); }} hitSlop={12} style={styles.back}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        )}
        <Text style={styles.title}>Settings</Text>
      </View>

      <ScrollView contentContainerStyle={[{ padding: 16, gap: 18, paddingBottom: insets.bottom + 40 }, wide && styles.page]}>
        {!!msg && <Text style={styles.msg}>{msg}</Text>}
        <Columns n={wide && content >= 880 ? 2 : 1} gap={20}>

        <View>
          <Text style={[styles.section, wide && styles.sectionWide]}>{wide ? 'Daily reminder' : 'DAILY REMINDER'}</Text>
          <View style={styles.card}>
            <Row icon="notifications" label="Remind me every day" note="A nudge to keep your streak. Skips days you already met the goal.">
              <Switch value={config.reminders} onValueChange={toggleReminders} trackColor={{ true: colors.accent, false: colors.surface2 }} thumbColor="#fff" />
            </Row>
            <View style={[styles.timeRow, !config.reminders && { opacity: 0.4 }]} pointerEvents={config.reminders ? 'auto' : 'none'}>
              <Pressable onPress={() => shiftTime(-60)} style={styles.timeBtn}><Text style={styles.timeBtnText}>−1h</Text></Pressable>
              <Pressable onPress={() => shiftTime(-15)} style={styles.timeBtn}><Text style={styles.timeBtnText}>−15m</Text></Pressable>
              <Text style={styles.time}>{time}</Text>
              <Pressable onPress={() => shiftTime(15)} style={styles.timeBtn}><Text style={styles.timeBtnText}>+15m</Text></Pressable>
              <Pressable onPress={() => shiftTime(60)} style={styles.timeBtn}><Text style={styles.timeBtnText}>+1h</Text></Pressable>
            </View>
            {config.reminders && (
              <Pressable onPress={() => { tap(); sendTest(); setMsg('Test reminder arrives in 3 seconds.'); }} style={styles.linkRow}>
                <Ionicons name="paper-plane" size={16} color={colors.accent} />
                <Text style={styles.link}>Send a test reminder</Text>
              </Pressable>
            )}
          </View>
        </View>

        <View>
          <Text style={[styles.section, wide && styles.sectionWide]}>{wide ? 'Daily goal' : 'DAILY GOAL'}</Text>
          <View style={styles.card}>
            <Text style={styles.note}>Swipes a day to keep your streak</Text>
            <View style={styles.goalRow}>
              {GOALS.map((g) => (
                <Pressable
                  key={g}
                  onPress={() => { tap(); set('dailyGoal', g); }}
                  style={[styles.goal, config.dailyGoal === g && styles.goalOn]}
                >
                  <Text style={[styles.goalText, config.dailyGoal === g && { color: '#fff' }]}>{g}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>

        {SECTIONS.map((sec) => (IS_PLAY || IS_IOS || IS_DESKTOP ? { ...sec, rows: sec.rows.filter((r) => !(r.key in (IS_PLAY ? PLAY_OFF : IS_IOS ? IOS_OFF : DESKTOP_OFF))) } : sec)).filter((sec) => sec.rows.length > 0).map((sec) => (
          <View key={sec.title}>
            <Text style={[styles.section, wide && styles.sectionWide]}>{wide ? sec.title : sec.title.toUpperCase()}</Text>
            <View style={styles.card}>
              {sec.rows.map((r, i) => (
                <View key={r.key}>
                  {i > 0 && <View style={styles.sep} />}
                  <Row icon={r.icon} label={r.label} note={r.note}>
                    <Switch
                      value={config[r.key]}
                      onValueChange={(v) => { tap(); set(r.key, v); }}
                      trackColor={{ true: colors.accent, false: colors.surface2 }}
                      thumbColor="#fff"
                    />
                  </Row>
                </View>
              ))}
            </View>
          </View>
        ))}

        {IS_DESKTOP && (
          <View>
            <Text style={[styles.section, wide && styles.sectionWide]}>{wide ? 'Ignored folders' : 'IGNORED FOLDERS'}</Text>
            <View style={styles.card}>
              <IgnoreFolders />
            </View>
          </View>
        )}

        <View>
          <Text style={[styles.section, wide && styles.sectionWide]}>{wide ? 'Tools' : 'TOOLS'}</Text>
          <View style={styles.card}>
            <Pressable onPress={() => { tap(); replayTutorial(); }}>
              <Row icon="play" label="Replay tutorial" note="Watch the walkthrough again" />
            </Pressable>
            <View style={styles.sep} />
{!IS_PLAY && !IS_IOS && !IS_DESKTOP && (
              <>
            <Pressable onPress={() => { tap(); openUsageAccess().catch(() => {}); }}>
              <Row icon="analytics" label="Usage access for apps" note="Lets Apps mode sort by least used. Turn on SwipeWipe in the list." />
            </Pressable>
            <View style={styles.sep} />
              </>
            )}
            <Pressable
              disabled={busy || !config.labelsAsFolders}
              onPress={async () => {
                tap();
                setBusy(true);
                setMsg('');
                try {
                  store.queueAllLabels();
                  setMsg('Queued. Open the home screen and tap "Save … into folders" to move them with one confirmation.');
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Row
                icon="folder-open"
                label="Put all labeled items into folders"
                note="Queues everything already in a category for this mode. A photo with two labels goes to its first one."
              />
            </Pressable>
            <View style={styles.sep} />
            {!IS_IOS && !IS_DESKTOP && (
              <>
            <Pressable onPress={merge} disabled={busy}>
              <Row icon="git-merge" label="Merge duplicate albums" note="Albums with the same name become one. Your phone asks once per album.">
                {busy && <ActivityIndicator color={colors.accent} />}
              </Row>
            </Pressable>
            <View style={styles.sep} />
              </>
            )}
            <Pressable
              onPress={() => {
                tap();
                if (!confirmFresh) {
                  setConfirmFresh(true);
                  setMsg('Tap "Start fresh" again to confirm.');
                  return;
                }
                store.resetKept();
                setConfirmFresh(false);
                setMsg('Done. Everything you kept shows up in the deck again. Categories and favorites stay.');
              }}
            >
              <Row
                icon="refresh-circle"
                label={confirmFresh ? 'Tap again to start fresh' : 'Start fresh'}
                note="Show every kept item in the deck again, for this mode. Lists and favorites stay."
              />
            </Pressable>
            <View style={styles.sep} />
            <Pressable onPress={() => { tap(); reset(); setMsg('All settings are back to default.'); }}>
              <Row icon="refresh" label="Reset settings" note="Turns every feature back on" />
            </Pressable>
          </View>
        </View>

        </Columns>
        <Text style={styles.version}>SwipeWipe {VERSION} · everything stays on your {IS_DESKTOP ? 'computer' : IS_IOS ? 'device' : 'phone'}</Text>
      </ScrollView>
    </View>
  );
}

function Row({ icon, label, note, children }: { icon: keyof typeof Ionicons.glyphMap; label: string; note: string; children?: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <View style={styles.iconBox}>
        <Ionicons name={icon} size={18} color={colors.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.note}>{note}</Text>
      </View>
      {children}
    </View>
  );
}

const VERSION: string = require('../../app.json').expo.version;

const styles = StyleSheet.create({
  page: { padding: 28, paddingTop: 20, width: '100%', maxWidth: 1180 },
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 28, fontWeight: '900' },
  msg: { color: colors.gold, textAlign: 'center', fontWeight: '700' },
  section: { color: colors.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginBottom: 8, marginLeft: 4 },
  sectionWide: { fontSize: 13, letterSpacing: 0, fontWeight: '700' },
  card: { backgroundColor: colors.surface, borderRadius: 20, padding: 14, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  iconBox: { width: 34, height: 34, borderRadius: 10, backgroundColor: 'rgba(123,97,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.text, fontWeight: '800', fontSize: 15 },
  note: { color: colors.muted, fontSize: 12, marginTop: 2, lineHeight: 16 },
  sep: { height: 1, backgroundColor: colors.border, marginVertical: 8 },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  timeBtn: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: colors.surface2 },
  timeBtnText: { color: colors.text, fontWeight: '800', fontSize: 12 },
  time: { color: colors.text, fontSize: 22, fontWeight: '900' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 },
  link: { color: colors.accent, fontWeight: '800' },
  goalRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  goal: { paddingHorizontal: 16, height: 40, borderRadius: 12, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  goalOn: { backgroundColor: colors.accent },
  goalText: { color: colors.text, fontWeight: '900' },
  version: { color: colors.muted, fontSize: 11, textAlign: 'center' },
});
