"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { AVATARS, levelInfo, type PlayerState } from "@/lib/game";

interface Props {
  state: PlayerState;
  score: number | null;
  passageTitle?: string;
}

export default function ShareCard({ state, score, passageTitle }: Props) {
  const [copied, setCopied] = useState(false);
  const lvl = levelInfo(state.xp);
  const avatar = AVATARS[state.player.avatar] ?? "🦊";

  const text = `🔥 PageQuest par meri reading streak: ${state.streak} din! XP: ${state.xp} (${lvl.current.emoji} ${lvl.current.title})${
    score !== null ? ` — Boss Battle me ${score}/3 score kiya${passageTitle ? ` "${passageTitle}"` : ""}! ⚔️` : ""
  } Tum bhi roz 10 minute padho — Duolingo for books! 📚 #SarvamYearEndHackathon`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-2xl bg-gradient-to-br from-[#3133A3] to-[#17143D] p-4 text-white shadow-lg">
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-2xl">
          {avatar}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{state.player.name}</p>
          <p className="text-sm text-indigo-200">
            {lvl.current.emoji} {lvl.current.title} · Level {lvl.current.level}
          </p>
        </div>
        <div className="text-right">
          <p className="text-lg font-extrabold text-[#FFB053]">{state.xp} XP</p>
          <p className="text-sm text-indigo-200">🔥 {state.streak} din</p>
        </div>
      </div>
      {score !== null && (
        <p className="mt-3 rounded-xl bg-white/10 px-3 py-2 text-sm">
          ⚔️ Boss Battle: <b>{score}/3</b>
          {passageTitle ? ` — "${passageTitle}"` : ""}
        </p>
      )}
      <div className="mt-3 flex items-center justify-between gap-2">
        <p className="text-xs font-semibold tracking-widest text-indigo-300">PAGEQUEST 📚</p>
        <button
          onClick={copy}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#E96C2F] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#d95d22]"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copy ho gaya!" : "Share text copy karo"}
        </button>
      </div>
    </div>
  );
}
