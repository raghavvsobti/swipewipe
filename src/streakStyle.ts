import { actionsOf, type Day } from './activity';

export type Mood = { color: string; emoji: string; label: string; grade: number };

/** Color grade and face for one day, measured against the daily goal. */
export function moodFor(day: Day | undefined, goal: number): Mood {
  const n = day ? actionsOf(day) : 0;
  if (n === 0) return { color: '#1D1D2E', emoji: '😴', label: 'Rest day', grade: 0 };
  if (n < goal) return { color: '#6B3F1D', emoji: '🙂', label: 'Warming up', grade: 1 };
  if (n < goal * 3) return { color: '#FF8A3D', emoji: '😄', label: 'Goal met', grade: 2 };
  if (n < goal * 8) return { color: '#FF4D2E', emoji: '🔥', label: 'On fire', grade: 3 };
  return { color: '#FF2E9A', emoji: '🤩', label: 'Legendary', grade: 4 };
}

/** The flame changes color as the streak grows. */
export function flameColor(streak: number): string {
  if (streak <= 0) return '#5C5C78';
  if (streak < 7) return '#FF8A3D';
  if (streak < 30) return '#FF4D2E';
  if (streak < 100) return '#C84BFF';
  return '#00D9F5';
}

export function flameTitle(streak: number): string {
  if (streak <= 0) return 'No streak yet';
  if (streak < 7) return 'Spark';
  if (streak < 30) return 'Blaze';
  if (streak < 100) return 'Inferno';
  return 'Blue flame';
}

/** Face for today, shown on the home chip. */
export function todayFace(streak: number, today: number, goal: number): { emoji: string; label: string } {
  if (today >= goal * 8) return { emoji: '🤩', label: 'Legendary day' };
  if (today >= goal * 3) return { emoji: '🔥', label: 'On fire' };
  if (today >= goal) return { emoji: '😄', label: 'Goal met' };
  if (today > 0) return { emoji: '😬', label: `${goal - today} to go` };
  if (streak > 0) return { emoji: '🥶', label: 'Streak at risk' };
  return { emoji: '😴', label: 'Start today' };
}

export const GRADES = [
  { color: '#1D1D2E', label: 'None' },
  { color: '#6B3F1D', label: 'Some' },
  { color: '#FF8A3D', label: 'Goal' },
  { color: '#FF4D2E', label: '3x' },
  { color: '#FF2E9A', label: '8x' },
];
