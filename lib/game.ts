import type { Passage } from "./content/passages";

export interface PlayerState {
  player: { name: string; avatar: string };
  xp: number;
  weekXp: number;
  weekStart: string;
  streak: number;
  lastReadDate: string | null;
  freezes: number;
  minutesToday: number;
  minutesXpToday: number;
  finishedToday: boolean;
  perfectToday: boolean;
  listenedHindiToday: boolean;
  newBookToday: boolean;
  completedPassages: string[];
  bestQuiz: Record<string, number>;
  booksEver: string[];
  questsDone: Record<string, string[]>;
  paidToday: { date: string; keys: string[] };
  badges: string[];
}

export const AVATARS: Record<string, string> = {
  fox: "🦊",
  owl: "🦉",
  robot: "🤖",
  tiger: "🐯",
};

export const LEVELS = [
  { level: 1, title: "Bookworm", emoji: "🌱", minXp: 0 },
  { level: 2, title: "Page Explorer", emoji: "📖", minXp: 100 },
  { level: 3, title: "Chapter Hunter", emoji: "⚔️", minXp: 300 },
  { level: 4, title: "Story Sage", emoji: "🦉", minXp: 600 },
  { level: 5, title: "Grand Librarian", emoji: "🏆", minXp: 1000 },
  { level: 6, title: "Legend", emoji: "👑", minXp: 1500 },
];

export function levelInfo(xp: number) {
  let current = LEVELS[0];
  let next: (typeof LEVELS)[number] | null = null;
  for (let i = 0; i < LEVELS.length; i++) {
    if (xp >= LEVELS[i].minXp) {
      current = LEVELS[i];
      next = LEVELS[i + 1] ?? null;
    }
  }
  const progress = next
    ? Math.min(1, (xp - current.minXp) / (next.minXp - current.minXp))
    : 1;
  return { current, next, progress };
}

export function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

export function mondayKey(d = new Date()): string {
  const date = new Date(d);
  const day = date.getDay(); // 0 Sun … 6 Sat
  const diff = (day + 6) % 7; // days since Monday
  date.setDate(date.getDate() - diff);
  return todayKey(date);
}

function daysBetween(a: string, b: string): number {
  const da = new Date(a + "T00:00:00").getTime();
  const db = new Date(b + "T00:00:00").getTime();
  return Math.round((db - da) / 86400000);
}

export function dayOfYear(d = new Date()): number {
  const start = new Date(d.getFullYear(), 0, 0).getTime();
  return Math.floor((d.getTime() - start) / 86400000);
}

export function defaultState(name: string, avatar: string): PlayerState {
  return {
    player: { name, avatar },
    xp: 0,
    weekXp: 0,
    weekStart: mondayKey(),
    streak: 0,
    lastReadDate: null,
    freezes: 1,
    minutesToday: 0,
    minutesXpToday: 0,
    finishedToday: false,
    perfectToday: false,
    listenedHindiToday: false,
    newBookToday: false,
    completedPassages: [],
    bestQuiz: {},
    booksEver: [],
    questsDone: {},
    paidToday: { date: todayKey(), keys: [] },
    badges: [],
  };
}

/** Roll daily/weekly counters when the calendar day changes. Pure-ish: mutates a draft copy. */
export function rollDay(s: PlayerState): PlayerState {
  const next = { ...s, questsDone: { ...s.questsDone } };
  const wk = mondayKey();
  if (next.weekStart !== wk) {
    next.weekStart = wk;
    next.weekXp = 0;
  }
  if (next.paidToday.date !== todayKey()) {
    next.paidToday = { date: todayKey(), keys: [] };
    next.minutesToday = 0;
    next.minutesXpToday = 0;
    next.finishedToday = false;
    next.perfectToday = false;
    next.listenedHindiToday = false;
    next.newBookToday = false;
  }
  return next;
}

function wasPaid(s: PlayerState, key: string): boolean {
  return s.paidToday.date === todayKey() && s.paidToday.keys.includes(key);
}

function markPaid(s: PlayerState, key: string) {
  if (s.paidToday.date !== todayKey()) {
    s.paidToday = { date: todayKey(), keys: [] };
  }
  if (!s.paidToday.keys.includes(key)) s.paidToday.keys.push(key);
}

/** Mark today as a reading day (≥2 min or finished). Handles streak + freeze. Returns a message or null. */
export function qualifyToday(s: PlayerState): string | null {
  const today = todayKey();
  if (s.lastReadDate === today) return null;
  let freezeMsg: string | null = null;
  if (s.lastReadDate) {
    const gap = daysBetween(s.lastReadDate, today);
    if (gap === 1) {
      s.streak += 1;
    } else if (gap === 2 && s.freezes > 0) {
      s.freezes -= 1;
      s.streak += 1;
      freezeMsg = "Freeze used — your flame survives! 🔥";
    } else {
      s.streak = 1;
    }
  } else {
    s.streak = 1;
  }
  s.lastReadDate = today;
  if (s.streak > 0 && s.streak % 7 === 0) {
    s.freezes += 1;
    if (!s.badges.includes("streak-7")) s.badges.push("streak-7");
  }
  return freezeMsg;
}

export interface QuestDef {
  id: string;
  icon: string;
  title: string;
  desc: string;
}

export const QUEST_POOL: QuestDef[] = [
  { id: "read10", icon: "⏱️", title: "10-Minute Reader", desc: "Read ya listen for 10 minutes aaj" },
  { id: "finish1", icon: "📄", title: "Page Finisher", desc: "Aaj ek passage finish karo" },
  { id: "perfect", icon: "⚔️", title: "Boss Slayer", desc: "Boss battle me 3/3 perfect score" },
  { id: "listenHi", icon: "🎧", title: "Hindi Suno", desc: "Aaj Hindi me suno (Listen mode)" },
  { id: "variety", icon: "🌟", title: "Nayi Kitab", desc: "Ek nayi book ka passage shuru karo" },
];

export function todaysQuests(): QuestDef[] {
  const d = dayOfYear();
  return [0, 1, 2].map((i) => QUEST_POOL[(d + i) % QUEST_POOL.length]);
}

export function questProgress(s: PlayerState, questId: string): { done: boolean; label: string } {
  switch (questId) {
    case "read10":
      return { done: s.minutesToday >= 10, label: `${Math.min(10, s.minutesToday)}/10 min` };
    case "finish1":
      return { done: s.finishedToday, label: s.finishedToday ? "Ho gaya! ✅" : "0/1 passage" };
    case "perfect":
      return { done: s.perfectToday, label: s.perfectToday ? "3/3! ✅" : "Boss battle baki hai" };
    case "listenHi":
      return { done: s.listenedHindiToday, label: s.listenedHindiToday ? "Suna! ✅" : "Listen dabao 🎧" };
    case "variety":
      return { done: s.newBookToday, label: s.newBookToday ? "Shuru ho gaya! ✅" : "Nayi book kholo" };
    default:
      return { done: false, label: "" };
  }
}

/** Award any newly completed quests (+50 each, once/day each). Mutates draft. Returns XP awarded. */
export function checkQuests(s: PlayerState, activeQuestIds: string[]): number {
  const today = todayKey();
  const done = s.questsDone[today] ?? [];
  let awarded = 0;
  for (const qid of activeQuestIds) {
    if (done.includes(qid)) continue;
    if (questProgress(s, qid).done) {
      done.push(qid);
      s.xp += 50;
      s.weekXp += 50;
      awarded += 50;
    }
  }
  s.questsDone[today] = done;
  return awarded;
}

/** +10 XP per minute, capped at 150 XP/day from minutes. Returns XP actually awarded. */
export function awardMinutes(s: PlayerState, minutes: number): number {
  s.minutesToday += minutes;
  const room = Math.max(0, 150 - s.minutesXpToday);
  const award = Math.min(minutes * 10, room);
  s.minutesXpToday += award;
  s.xp += award;
  s.weekXp += award;
  return award;
}

/** Finish bonus +20 once per passage per day. Returns XP awarded (0 if already paid today). */
export function awardFinish(s: PlayerState, passage: Passage): number {
  if (!s.completedPassages.includes(passage.id)) s.completedPassages.push(passage.id);
  if (!s.booksEver.includes(passage.bookId)) s.booksEver.push(passage.bookId);
  s.finishedToday = true;
  const key = `finish:${passage.id}`;
  if (wasPaid(s, key)) return 0;
  markPaid(s, key);
  s.xp += 20;
  s.weekXp += 20;
  return 20;
}

/** Quiz XP: 30 per correct + 50 perfect bonus, once per passage per day. Returns XP awarded. */
export function awardQuiz(s: PlayerState, passageId: string, score: number): number {
  s.bestQuiz[passageId] = Math.max(s.bestQuiz[passageId] ?? 0, score);
  if (score === 3) s.perfectToday = true;
  const key = `quiz:${passageId}`;
  if (wasPaid(s, key)) return 0;
  markPaid(s, key);
  const award = score * 30 + (score === 3 ? 50 : 0);
  s.xp += award;
  s.weekXp += award;
  if (!s.badges.includes("first-boss")) s.badges.push("first-boss");
  return award;
}

export const DEMO_READERS = [
  { name: "Priya S.", xp: 1240, streak: 12 },
  { name: "Arjun M.", xp: 980, streak: 9 },
  { name: "Sneha K.", xp: 760, streak: 7 },
  { name: "Rahul Verma", xp: 540, streak: 5 },
  { name: "Isha Gupta", xp: 410, streak: 4 },
  { name: "Kabir S.", xp: 260, streak: 3 },
  { name: "Ananya R.", xp: 150, streak: 2 },
];
