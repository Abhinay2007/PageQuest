"use client";

import { BookOpen, ChevronRight, Flame, Snowflake, Timer } from "lucide-react";
import { AVATARS, DEMO_READERS, levelInfo, questProgress, todaysQuests, type PlayerState } from "@/lib/game";
import { PASSAGES, type Passage } from "@/lib/content/passages";

interface Props {
  state: PlayerState;
  onContinue: (p: Passage) => void;
  onOpenLibrary: () => void;
}

export default function Home({ state, onContinue, onOpenLibrary }: Props) {
  const lvl = levelInfo(state.xp);
  const quests = todaysQuests();
  const nextPassage =
    PASSAGES.find((p) => !state.completedPassages.includes(p.id)) ?? PASSAGES[0];

  const circumference = 2 * Math.PI * 34;
  const miniLeague = [
    ...DEMO_READERS.slice(0, 3).map((r) => ({ name: r.name, xp: r.xp })),
    { name: state.player.name, xp: state.weekXp },
  ]
    .sort((a, b) => b.xp - a.xp)
    .slice(0, 4);

  return (
    <div className="px-4 pt-4 pb-6">
      {/* Header card */}
      <div className="rounded-3xl bg-gradient-to-br from-[#3133A3] to-[#17143D] p-4 text-white shadow-lg">
        <div className="flex items-center gap-4">
          <div className="relative h-20 w-20 shrink-0">
            <svg className="h-20 w-20 -rotate-90" viewBox="0 0 80 80">
              <circle cx="40" cy="40" r="34" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="7" />
              <circle
                cx="40"
                cy="40"
                r="34"
                fill="none"
                stroke="#FFB053"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={circumference * (1 - lvl.progress)}
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center text-3xl">
              {AVATARS[state.player.avatar] ?? "🦊"}
            </div>
          </div>
          <div className="min-w-0">
            <p className="truncate text-lg font-extrabold">
              Namaste, {state.player.name}! 👋
            </p>
            <p className="text-sm text-indigo-200">
              {lvl.current.emoji} {lvl.current.title} · Level {lvl.current.level}
            </p>
            <p className="mt-0.5 text-sm font-bold text-[#FFB053]">{state.xp} XP</p>
            {lvl.next && (
              <p className="text-xs text-indigo-300">
                Agla level: {lvl.next.minXp - state.xp} XP aur
              </p>
            )}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-white/10 py-2.5">
            <p className="flex items-center justify-center gap-1 text-base font-extrabold">
              <Flame className="h-4 w-4 text-[#FFB053]" /> {state.streak}
            </p>
            <p className="text-[11px] font-semibold text-indigo-200">din streak</p>
          </div>
          <div className="rounded-2xl bg-white/10 py-2.5">
            <p className="flex items-center justify-center gap-1 text-base font-extrabold">
              <Timer className="h-4 w-4 text-[#FFB053]" /> {state.minutesToday}m
            </p>
            <p className="text-[11px] font-semibold text-indigo-200">aaj padha</p>
          </div>
          <div className="rounded-2xl bg-white/10 py-2.5">
            <p className="flex items-center justify-center gap-1 text-base font-extrabold">
              <Snowflake className="h-4 w-4 text-sky-300" /> {state.freezes}
            </p>
            <p className="text-[11px] font-semibold text-indigo-200">streak freeze</p>
          </div>
        </div>
      </div>

      {/* Daily quests */}
      <h3 className="mt-6 mb-2 text-base font-extrabold text-[#17143D]">🎯 Aaj ke Quests</h3>
      <div className="space-y-2">
        {quests.map((q) => {
          const prog = questProgress(state, q.id);
          return (
            <div
              key={q.id}
              className={`flex items-center gap-3 rounded-2xl border p-3 ${
                prog.done ? "border-emerald-200 bg-emerald-50" : "border-indigo-100 bg-white"
              } shadow-sm`}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-xl">
                {q.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-slate-800">{q.title}</span>
                <span className="block truncate text-xs text-slate-500">{q.desc}</span>
              </span>
              <span
                className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-bold ${
                  prog.done ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {prog.label} · +50 XP
              </span>
            </div>
          );
        })}
      </div>

      {/* Continue reading */}
      <h3 className="mt-6 mb-2 text-base font-extrabold text-[#17143D]">📖 Padho ya Suno</h3>
      <button
        onClick={() => onContinue(nextPassage)}
        className="flex w-full items-center gap-3 rounded-2xl bg-[#E96C2F] p-4 text-left text-white shadow-md transition hover:bg-[#d95d22] active:scale-[0.99]"
      >
        <BookOpen className="h-8 w-8 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-extrabold">{nextPassage.title}</span>
          <span className="block text-sm text-orange-100">
            {nextPassage.lang === "hi" ? "Hindi me padho ya suno" : "English padho, Hindi me suno"} · ~
            {nextPassage.estMinutes} min
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0" />
      </button>
      <button
        onClick={onOpenLibrary}
        className="mt-2 w-full rounded-2xl border border-indigo-100 bg-white py-2.5 text-sm font-bold text-[#3133A3] shadow-sm"
      >
        Saari kitabein dekho →
      </button>

      {/* Mini league */}
      <h3 className="mt-6 mb-2 text-base font-extrabold text-[#17143D]">🏆 League — is hafte</h3>
      <div className="overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-sm">
        {miniLeague.map((r, i) => {
          const you = r.name === state.player.name;
          return (
            <div
              key={r.name + i}
              className={`flex items-center gap-3 px-4 py-2.5 ${
                i !== miniLeague.length - 1 ? "border-b border-slate-100" : ""
              } ${you ? "bg-[#3133A3]/10" : ""}`}
            >
              <span className="w-6 text-center text-sm font-bold text-slate-400">#{i + 1}</span>
              <span className={`flex-1 truncate text-sm font-bold ${you ? "text-[#3133A3]" : "text-slate-700"}`}>
                {r.name} {you && <span className="text-xs text-[#E96C2F]">(Tum)</span>}
              </span>
              <span className="text-sm font-extrabold text-[#17143D]">{r.xp} XP</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
