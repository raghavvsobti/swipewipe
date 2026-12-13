import SwipeWipeMedia from '../modules/swipewipe-media';
import { IS_DESKTOP } from './platform';
import * as Notifications from 'expo-notifications';

const CHANNEL = 'daily-reminder';
const DAYS_AHEAD = 14;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function askPermission(): Promise<boolean> {
  if (IS_DESKTOP) return true;
  try {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Daily reminder',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 120, 200],
      lightColor: '#FF7A45',
    });
    const cur = await Notifications.getPermissionsAsync();
    if (cur.granted) return true;
    const res = await Notifications.requestPermissionsAsync();
    return res.granted;
  } catch {
    return false;
  }
}

const LINES = [
  'A few swipes keep the clutter away.',
  'Your gallery misses you. Two minutes?',
  'Free some space before bed.',
  'Small daily sweeps beat one giant cleanup.',
  'Your future self says thanks.',
];

/**
 * Plans the next two weeks of reminders at the chosen time.
 * Skips today when the daily goal is already met, so you never get nagged after finishing.
 * Runs again whenever the app opens, the goal is met or the time changes.
 */
export async function planReminders(opts: { on: boolean; hour: number; minute: number; streak: number; todayDone: boolean; goal: number }) {
  if (IS_DESKTOP) {
    const list: { at: number; title: string; body: string }[] = [];
    const now = new Date();
    for (let i = 0; opts.on && i < DAYS_AHEAD; i++) {
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, opts.hour, opts.minute, 0);
      if (at.getTime() <= now.getTime() || (i === 0 && opts.todayDone)) continue;
      const days = i === 0 ? opts.streak : 0;
      list.push({ at: at.getTime(), title: days > 0 ? `🔥 Keep your ${days}-day streak alive` : '🧹 Time for a quick SwipeWipe', body: `${LINES.at(i % LINES.length)} Goal: ${opts.goal} swipes.` });
    }
    await SwipeWipeMedia?.planReminders?.(list).catch(() => {});
    return;
  }
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!opts.on) return;
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return;
    const now = new Date();
    for (let i = 0; i < DAYS_AHEAD; i++) {
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, opts.hour, opts.minute, 0);
      if (at.getTime() <= now.getTime()) continue;
      if (i === 0 && opts.todayDone) continue;
      const days = i === 0 ? opts.streak : 0;
      const title = days > 0 ? `🔥 Keep your ${days}-day streak alive` : '🧹 Time for a quick SwipeWipe';
      const body = `${LINES.at(i % LINES.length)} Goal: ${opts.goal} swipes.`;
      await Notifications.scheduleNotificationAsync({
        content: { title, body, sound: true },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
      });
    }
  } catch {
    // Notifications are a nice-to-have; never crash the app over them.
  }
}

export async function sendTest() {
  if (IS_DESKTOP) {
    await SwipeWipeMedia?.planReminders?.([{ at: Date.now() + 3000, title: '🔥 SwipeWipe reminder', body: 'This is how your daily reminder looks.' }]).catch(() => {});
    return;
  }
  try {
    await Notifications.scheduleNotificationAsync({
      content: { title: '🔥 SwipeWipe reminder', body: 'This is how your daily reminder looks.' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3, channelId: CHANNEL },
    });
  } catch {}
}
