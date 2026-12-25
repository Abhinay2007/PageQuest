"use client";

import { useEffect, useState } from "react";
import { BookOpen, Home as HomeIcon, Trophy, X } from "lucide-react";
import {
  AVATARS,
  awardFinish,
  awardMinutes,
  awardQuiz,
  checkQuests,
  defaultState,
  qualifyToday,
  rollDay,
  todaysQuests,
  type PlayerState,
} from "@/lib/game";
import { loadState, saveState } from "@/lib/storage";
import { PASSAGES, type Passage } from "@/lib/content/passages";
import Home from "@/components/Home";
import Library from "@/components/Library";
import League from "@/components/League";
import Reader from "@/components/Reader";
import BossBattle from "@/components/BossBattle";

type Tab = "home" | "library" | "league";
const CUSTOM_KEY = "pagequest_custom_v1";
const QUEST_IDS = todaysQuests().map((q) => q.id);

export default function Page() {
  const [loaded, setLoaded] = useState(false);
  const [state, setState] = useState<PlayerState | null>(null);
  const [tab, setTab] = useState<Tab>("home");
  const [activePassage, setActivePassage] = useState<Passage | null>(null);
  const [bossOpen, setBossOpen] = useState(false);
  const [customPassages, setCustomPassages] = useState<Passage[]>([]);
  const [freezeMsg, setFreezeMsg] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState("");
  const [avatarInput, setAvatarInput] = useState("owl");

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      setLoaded(true);
      const saved = loadState();
      if (saved) setState(saved);
      try {
        const raw = localStorage.getItem(CUSTOM_KEY);
        if (raw) setCustomPassages(JSON.parse(raw) as Passage[]);
      } catch {
        // ignore corrupt storage
      }
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  function persist(s: PlayerState) {
    setState(s);
    saveState(s);
    return s;
  }

  function mutate(fn: (draft: PlayerState) => void): PlayerState | null {
    if (!state) return null;
    const draft = structuredClone(state);
    fn(draft);
    return persist(rollDay(draft));
  }

  function handleTickMinute() {
    mutate((s) => {
      awardMinutes(s, 1);
      if (s.minutesToday >= 2) {
        const msg = qualifyToday(s);
        if (msg) setFreezeMsg(msg);
      }
      checkQuests(s, QUEST_IDS);
    });
  }

  function handleOpenPassage(p: Passage) {
    if (state && !state.booksEver.includes(p.bookId)) {
      mutate((s) => {
        s.newBookToday = true;
        checkQuests(s, QUEST_IDS);
      });
    }
    setBossOpen(false);
    setActivePassage(p);
    window.scrollTo({ top: 0 });
  }

  function handleFinish(info: { listenedHindi: boolean }) {
    if (!activePassage) return;
    const passage = activePassage;
    mutate((s) => {
      const msg = qualifyToday(s);
      if (msg) setFreezeMsg(msg);
      if (info.listenedHindi) s.listenedHindiToday = true;
      awardFinish(s, passage);
      checkQuests(s, QUEST_IDS);
    });
    setBossOpen(true);
  }

  function handleBossComplete(score: number) {
    let quizAwarded = 0;
    let questAwarded = 0;
    if (activePassage) {
      const pid = activePassage.id;
      mutate((s) => {
        quizAwarded = awardQuiz(s, pid, score);
        questAwarded = checkQuests(s, QUEST_IDS);
      });
    }
    return { quizAwarded, questAwarded };
  }

  function handleCreateCustom(title: string, text: string) {
    const paragraphs = text
      .split(/\n\s*\n/)
      .map((t) => t.trim())
      .filter(Boolean);
    const passage: Passage = {
      id: `custom-${Date.now()}`,
      bookId: "custom",
      title,
      lang: /[\u0900-\u097F]/.test(text) ? "hi" : "en",
      estMinutes: Math.max(1, Math.round(text.split(/\s+/).length / 180)),
      paragraphs: paragraphs.length ? paragraphs : [text],
      fallbackQuiz: [],
      funFact: "Tumne apni passage khud banayi — yahi to asli reading habit hai! 🎉",
    };
    const next = [passage, ...customPassages];
    setCustomPassages(next);
    try {
      localStorage.setItem(CUSTOM_KEY, JSON.stringify(next));
    } catch {
      // session-only is fine
    }
    handleOpenPassage(passage);
  }

  function handleDeleteCustom(id: string) {
    const next = customPassages.filter((p) => p.id !== id);
    setCustomPassages(next);
    try {
      localStorage.setItem(CUSTOM_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }

  if (!loaded) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#12102e] text-white">
        <p className="animate-pulse font-bold">PageQuest khul raha hai… 📚</p>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#12102e] px-4">
        <div className="w-full max-w-md rounded-3xl bg-[#FBFAFF] p-6 shadow-2xl">
          <div className="text-center">
            <div className="text-5xl">📚</div>
            <h1 className="mt-2 text-3xl font-extrabold text-[#17143D]">PageQuest</h1>
            <p className="mt-1 text-sm font-semibold text-slate-500">
              Duolingo for books. Read. Listen. Battle. Climb.
            </p>
          </div>
          <label className="mt-6 block text-sm font-bold text-slate-700">Tumhara naam</label>
          <input
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value.slice(0, 24))}
            placeholder="Jaise: Aarav"
            className="mt-1.5 w-full rounded-2xl border-2 border-indigo-100 px-4 py-3 font-semibold outline-none focus:border-[#3133A3]"
          />
          <label className="mt-5 block text-sm font-bold text-slate-700">Apna dost chuno</label>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {Object.entries(AVATARS).map(([key, emoji]) => (
              <button
                key={key}
                onClick={() => setAvatarInput(key)}
                className={`rounded-2xl py-3 text-3xl transition ${
                  avatarInput === key
                    ? "bg-[#3133A3] ring-4 ring-[#FFB053]"
                    : "bg-indigo-50 hover:bg-indigo-100"
                }`}
                aria-label={key}
              >
                {emoji}
              </button>
            ))}
          </div>
          <button
            disabled={nameInput.trim().length < 1}
            onClick={() => persist(defaultState(nameInput.trim(), avatarInput))}
            className="mt-6 w-full rounded-full bg-[#E96C2F] py-3.5 font-extrabold text-white shadow-md transition enabled:hover:bg-[#d95d22] disabled:opacity-40"
          >
            Shuru karo — pehla passage padho! 🚀
          </button>
          <p className="mt-3 text-center text-xs text-slate-400">
            Roz 10 minute · Hindi me suno · Boss battle jeeto · League jeeto
          </p>
        </div>
      </div>
    );
  }

  const allPassages = [...PASSAGES, ...customPassages];

  return (
    <div className="min-h-dvh bg-[#12102e]">
      <div className="relative mx-auto min-h-dvh w-full max-w-md bg-[#FBFAFF] shadow-2xl">
        {!activePassage && (
          <header className="sticky top-0 z-30 flex items-center justify-between bg-[#17143D] px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <span className="text-2xl">📚</span>
              <div>
                <p className="leading-none font-extrabold tracking-tight">PageQuest</p>
                <p className="text-[10px] font-semibold tracking-widest text-indigo-300">
                  READ · LISTEN · BATTLE · CLIMB
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-sm font-bold">
              <span className="rounded-full bg-white/10 px-2.5 py-1">🔥 {state.streak}</span>
              <span className="rounded-full bg-white/10 px-2.5 py-1 text-[#FFB053]">{state.xp} XP</span>
            </div>
          </header>
        )}

        <main className={activePassage ? "" : "pb-24"}>
          {activePassage ? (
            <Reader
              passage={activePassage}
              paused={bossOpen}
              onTickMinute={handleTickMinute}
              onFinish={handleFinish}
              onExit={() => {
                setActivePassage(null);
                setBossOpen(false);
              }}
            />
          ) : tab === "home" ? (
            <Home
              state={state}
              onContinue={handleOpenPassage}
              onOpenLibrary={() => setTab("library")}
            />
          ) : tab === "library" ? (
            <Library
              state={state}
              customPassages={customPassages}
              onOpen={handleOpenPassage}
              onCreateCustom={handleCreateCustom}
              onDeleteCustom={handleDeleteCustom}
            />
          ) : (
            <League state={state} />
          )}
        </main>

        {!activePassage && (
          <nav className="fixed inset-x-0 bottom-0 z-30 flex justify-center">
            <div className="flex w-full max-w-md items-center justify-around border-t border-indigo-100 bg-white/95 px-2 py-2 backdrop-blur">
              {(
                [
                  { id: "home", label: "Home", icon: HomeIcon },
                  { id: "library", label: "Library", icon: BookOpen },
                  { id: "league", label: "League", icon: Trophy },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => {
                      setTab(t.id);
                      window.scrollTo({ top: 0 });
                    }}
                    className={`flex flex-col items-center gap-0.5 rounded-2xl px-5 py-1.5 text-[11px] font-bold ${
                      active ? "bg-indigo-50 text-[#3133A3]" : "text-slate-400"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </nav>
        )}

        {bossOpen && activePassage && (
          <BossBattle
            passage={allPassages.find((p) => p.id === activePassage.id) ?? activePassage}
            state={state}
            onComplete={handleBossComplete}
            onClose={() => setBossOpen(false)}
            onDone={() => {
              setBossOpen(false);
              setActivePassage(null);
              setTab("home");
              window.scrollTo({ top: 0 });
            }}
          />
        )}

        {freezeMsg && (
          <div className="fixed inset-x-0 top-3 z-50 flex justify-center px-4">
            <div className="flex items-center gap-2 rounded-full bg-[#17143D] px-4 py-2 text-sm font-bold text-white shadow-xl">
              ❄️ {freezeMsg}
              <button onClick={() => setFreezeMsg(null)} aria-label="Band karo">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
