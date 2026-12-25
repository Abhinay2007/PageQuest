export const GAME_TIMEZONE = "Asia/Kolkata";

export const XP_RULES = {
  perMinute: 10,
  maxMinutesXpPerDay: 150,
  finishPassage: 20,
  perCorrectAnswer: 30,
  perfectQuizBonus: 50,
  dailyQuest: 50,
} as const;

export const QUIZ_QUESTION_COUNT = 3;
export const QUIZ_OPTION_COUNT = 4;

export const STREAK_RULES = {
  minSessionSeconds: 120,
  freezeEveryDays: 7,
  startingFreezes: 1,
} as const;

export const LEVELS = [
  { level: 1, title: "Bookworm", emoji: "🌱", minXp: 0 },
  { level: 2, title: "Page Explorer", emoji: "📖", minXp: 100 },
  { level: 3, title: "Chapter Hunter", emoji: "⚔️", minXp: 300 },
  { level: 4, title: "Story Sage", emoji: "🦉", minXp: 600 },
  { level: 5, title: "Grand Librarian", emoji: "🏆", minXp: 1000 },
  { level: 6, title: "Legend", emoji: "👑", minXp: 1500 },
] as const;

export const AVATARS = {
  fox: "🦊",
  owl: "🦉",
  robot: "🤖",
  tiger: "🐯",
} as const;

export type AvatarId = keyof typeof AVATARS;
export const AVATAR_IDS = Object.keys(AVATARS) as [AvatarId, ...AvatarId[]];

export const DISPLAY_NAME_MAX_LENGTH = 24;

export function levelInfo(xp: number) {
  let current: (typeof LEVELS)[number] = LEVELS[0];
  let next: (typeof LEVELS)[number] | null = null;
  for (const level of LEVELS) {
    if (xp >= level.minXp) {
      current = level;
      next = LEVELS[LEVELS.indexOf(level) + 1] ?? null;
    }
  }
  const progress = next
    ? Math.min(1, Math.max(0, (xp - current.minXp) / (next.minXp - current.minXp)))
    : 1;
  return { current, next, progress };
}

export function quizXpAward(score: number): number {
  const safeScore = Math.max(0, Math.min(QUIZ_QUESTION_COUNT, Math.trunc(score)));
  return safeScore * XP_RULES.perCorrectAnswer + (safeScore === QUIZ_QUESTION_COUNT ? XP_RULES.perfectQuizBonus : 0);
}

/** XP still available for reading minutes today, respecting the daily cap. */
export function minutesXpAward(minutesRead: number, minutesXpAlreadyEarnedToday: number): number {
  const minutes = Math.max(0, Math.trunc(minutesRead));
  const room = Math.max(0, XP_RULES.maxMinutesXpPerDay - Math.max(0, minutesXpAlreadyEarnedToday));
  return Math.min(minutes * XP_RULES.perMinute, room);
}
