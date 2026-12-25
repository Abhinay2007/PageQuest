"use client";

import { Trophy } from "lucide-react";
import { AVATARS, DEMO_READERS, type PlayerState } from "@/lib/game";

interface Row {
  name: string;
  xp: number;
  streak: number;
  you?: boolean;
  avatar?: string;
}

export default function League({ state }: { state: PlayerState }) {
  const rows: Row[] = [
    ...DEMO_READERS.map((r) => ({ name: r.name, xp: r.xp, streak: r.streak })),
    {
      name: state.player.name,
      xp: state.weekXp,
      streak: state.streak,
      you: true,
      avatar: AVATARS[state.player.avatar],
    },
  ].sort((a, b) => b.xp - a.xp);

  const myRank = rows.findIndex((r) => r.you) + 1;
  const medals = ["🥇", "🥈", "🥉"];

  return (
    <div className="px-4 pt-4 pb-6">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#17143D]">
          <Trophy className="h-5 w-5 text-[#E96C2F]" /> Weekly League
        </h2>
        <span className="rounded-full bg-[#FFB053]/25 px-2.5 py-1 text-xs font-bold text-[#9a6206]">
          Demo League
        </span>
      </div>
      <p className="mt-1 text-sm text-slate-500">
        Is hafte ke XP ki race. Tumhari rank: <b className="text-[#3133A3]">#{myRank}</b> ·{" "}
        {state.weekXp} XP is hafte
      </p>

      <div className="mt-4 overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-sm">
        {rows.map((r, i) => (
          <div
            key={r.name + i}
            className={`flex items-center gap-3 px-4 py-3 ${
              i !== rows.length - 1 ? "border-b border-slate-100" : ""
            } ${r.you ? "bg-[#3133A3]/10" : ""}`}
          >
            <span className="w-8 text-center text-base font-bold">
              {medals[i] ?? <span className="text-slate-400">#{i + 1}</span>}
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-lg">
              {r.avatar ?? "📖"}
            </span>
            <span className="min-w-0 flex-1">
              <span className={`block truncate text-sm font-bold ${r.you ? "text-[#3133A3]" : "text-slate-700"}`}>
                {r.name} {r.you && <span className="text-xs font-semibold text-[#E96C2F]">(Tum)</span>}
              </span>
              <span className="block text-xs text-orange-500">🔥 {r.streak} din streak</span>
            </span>
            <span className="font-extrabold text-[#17143D]">{r.xp} XP</span>
          </div>
        ))}
      </div>

      <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
        Yeh abhi <b>Demo League</b> hai — demo readers ke saath race karo. Asli leaderboard (Supabase)
        Day 2 par connect hoga, phir doston ke saath asli race hogi! 🏁
      </p>
    </div>
  );
}
