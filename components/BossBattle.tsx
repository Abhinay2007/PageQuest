"use client";

import { useEffect, useRef, useState } from "react";
import confetti from "canvas-confetti";
import { ChevronRight, Gift, Swords, X } from "lucide-react";
import type { PlayerState } from "@/lib/game";
import type { Passage, QuizQuestion } from "@/lib/content/passages";
import ShareCard from "./ShareCard";

interface Props {
  passage: Passage;
  state: PlayerState;
  onComplete: (score: number) => { quizAwarded: number; questAwarded: number };
  onClose: () => void;
  onDone: () => void;
}

export default function BossBattle({ passage, state, onComplete, onClose, onDone }: Props) {
  const [questions, setQuestions] = useState<QuizQuestion[]>(passage.fallbackQuiz);
  const [loading, setLoading] = useState(passage.fallbackQuiz.length === 0);
  const [idx, setIdx] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);
  const [doneScore, setDoneScore] = useState<number | null>(null);
  const [awarded, setAwarded] = useState({ quizAwarded: 0, questAwarded: 0 });

  const answeredRef = useRef(false);
  const completedRef = useRef(false);
  const scoreRef = useRef(0);

  // Try LLM-generated questions in the background; fallback stays if it fails
  // or if the user has already answered the first question.
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    (async () => {
      try {
        const res = await fetch("/api/quiz", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: passage.paragraphs.join("\n\n"),
            language: passage.lang,
          }),
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { questions?: QuizQuestion[] };
        if (
          Array.isArray(data.questions) &&
          data.questions.length === 3 &&
          !answeredRef.current
        ) {
          setQuestions(data.questions);
        }
      } catch {
        // fallback questions (or resting screen) handle this
      } finally {
        clearTimeout(timer);
        setLoading(false);
      }
    })();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function finish(finalScore: number | null) {
    if (completedRef.current) return;
    completedRef.current = true;
    const result = onComplete(finalScore ?? 0);
    setAwarded(result);
    setDoneScore(finalScore);
    setDone(true);
    confetti({ particleCount: 120, spread: 75, origin: { y: 0.7 } });
    setTimeout(
      () => confetti({ particleCount: 60, angle: 60, spread: 60, origin: { x: 0, y: 0.8 } }),
      250
    );
    setTimeout(
      () => confetti({ particleCount: 60, angle: 120, spread: 60, origin: { x: 1, y: 0.8 } }),
      400
    );
  }

  function choose(i: number) {
    if (selected !== null) return;
    answeredRef.current = true;
    setSelected(i);
    if (questions[idx] && i === questions[idx].correctIndex) {
      scoreRef.current += 1;
      setScore(scoreRef.current);
    }
  }

  function next() {
    if (idx + 1 < questions.length) {
      setIdx(idx + 1);
      setSelected(null);
    } else {
      finish(scoreRef.current);
    }
  }

  const resting = !loading && questions.length === 0 && !done;
  const current = questions[idx];

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 sm:items-center">
      <div className="max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-[#FBFAFF] px-4 pt-4 pb-6 shadow-2xl sm:rounded-3xl">
        {!done && (
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-extrabold text-[#17143D]">
              <Swords className="h-5 w-5 text-[#E96C2F]" /> Boss Battle
              <span className="text-xs font-semibold text-slate-400">&ldquo;{passage.title}&rdquo;</span>
            </h3>
            <button
              onClick={onClose}
              className="rounded-full bg-white p-1.5 ring-1 ring-slate-200"
              aria-label="Boss band karo"
            >
              <X className="h-4 w-4 text-slate-500" />
            </button>
          </div>
        )}

        {done ? (
          <div>
            <div className="text-center">
              <div className="animate-bounce text-6xl">{doneScore === null ? "😴" : "🎁"}</div>
              <h3 className="mt-2 text-2xl font-extrabold text-[#17143D]">
                {doneScore === null ? "Boss so raha tha!" : "Boss ko hara diya! 🏆"}
              </h3>
              {doneScore !== null && (
                <p className="mt-1 font-bold text-[#3133A3]">
                  Score: {doneScore}/3 {doneScore === 3 ? "· Perfect! 🔥" : ""}
                </p>
              )}
              <div className="mx-auto mt-3 max-w-xs space-y-1 text-sm font-semibold text-slate-600">
                <p>
                  ⚔️ Quiz XP: <span className="text-[#E96C2F]">+{awarded.quizAwarded} XP</span>
                </p>
                {awarded.questAwarded > 0 && (
                  <p>
                    🎯 Quest XP: <span className="text-emerald-600">+{awarded.questAwarded} XP</span>
                  </p>
                )}
                {awarded.quizAwarded === 0 && doneScore !== null && (
                  <p className="text-xs text-slate-400">
                    (Aaj is passage ka quiz XP mil chuka hai — kal phir try karo!)
                  </p>
                )}
              </div>
              {passage.funFact && (
                <p className="mx-auto mt-3 max-w-sm rounded-2xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  💡 {passage.funFact}
                </p>
              )}
            </div>
            <div className="mt-4">
              <ShareCard state={state} score={doneScore} passageTitle={passage.title} />
            </div>
            <button
              onClick={onDone}
              className="mt-4 w-full rounded-full bg-[#E96C2F] py-3 font-extrabold text-white shadow-md"
            >
              Home par jao →
            </button>
          </div>
        ) : resting ? (
          <div className="py-6 text-center">
            <div className="text-5xl">😴</div>
            <p className="mt-2 font-bold text-slate-700">Boss abhi so raha hai…</p>
            <p className="mt-1 text-sm text-slate-500">
              Koi baat nahi — tumne passage padha, XP to banta hai!
            </p>
            <button
              onClick={() => finish(null)}
              className="mx-auto mt-4 flex items-center gap-2 rounded-full bg-[#E96C2F] px-6 py-3 font-extrabold text-white shadow-md"
            >
              <Gift className="h-5 w-5" /> XP lo aur aage badho
            </button>
          </div>
        ) : loading && questions.length === 0 ? (
          <div className="py-10 text-center">
            <p className="animate-pulse font-bold text-slate-500">Boss jag raha hai… ⚔️</p>
          </div>
        ) : current ? (
          <div>
            <div className="flex items-center justify-between text-xs font-bold text-slate-500">
              <span>
                Sawal {idx + 1}/{questions.length}
              </span>
              <span>Score: {score} ⭐</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full bg-[#E96C2F] transition-all"
                style={{ width: `${((idx + (selected !== null ? 1 : 0)) / questions.length) * 100}%` }}
              />
            </div>
            <p className="mt-4 text-lg font-extrabold text-[#17143D]">{current.question}</p>
            <div className="mt-3 space-y-2">
              {current.options.map((opt, i) => {
                const isCorrect = i === current.correctIndex;
                const isPicked = i === selected;
                let cls =
                  "border-indigo-100 bg-white text-slate-800 hover:border-[#3133A3]";
                if (selected !== null && isCorrect)
                  cls = "border-emerald-300 bg-emerald-50 text-emerald-900";
                else if (selected !== null && isPicked)
                  cls = "border-red-300 bg-red-50 text-red-900";
                else if (selected !== null) cls = "border-indigo-100 bg-white text-slate-400";
                return (
                  <button
                    key={i}
                    onClick={() => choose(i)}
                    disabled={selected !== null}
                    className={`flex w-full items-center gap-3 rounded-2xl border-2 px-3 py-2.5 text-left text-sm font-semibold transition ${cls}`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-extrabold text-[#3133A3]">
                      {"ABCD"[i]}
                    </span>
                    <span className="flex-1">{opt}</span>
                    {selected !== null && isCorrect && <span>✅</span>}
                    {selected !== null && isPicked && !isCorrect && <span>❌</span>}
                  </button>
                );
              })}
            </div>
            {selected !== null && (
              <div
                className={`mt-3 rounded-2xl px-3 py-2 text-sm font-semibold ${
                  selected === current.correctIndex
                    ? "bg-emerald-50 text-emerald-900"
                    : "bg-red-50 text-red-900"
                }`}
              >
                {selected === current.correctIndex ? "Bilkul sahi! 🎉 " : "Galat jawab — koi baat nahi! 💪 "}
                {current.explanation}
              </div>
            )}
            {selected !== null && (
              <button
                onClick={next}
                className="mt-4 flex w-full items-center justify-center gap-1 rounded-full bg-[#3133A3] py-3 font-extrabold text-white shadow-md"
              >
                {idx + 1 < questions.length ? (
                  <>
                    Aage badhao <ChevronRight className="h-5 w-5" />
                  </>
                ) : (
                  <>
                    <Gift className="h-5 w-5" /> Chest kholo 🎁
                  </>
                )}
              </button>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
