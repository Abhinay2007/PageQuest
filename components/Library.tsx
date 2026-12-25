"use client";

import { useState } from "react";
import { CheckCircle2, ChevronRight, Clock, Sparkles, Trash2 } from "lucide-react";
import type { PlayerState } from "@/lib/game";
import { BOOKS, PASSAGES, type Passage } from "@/lib/content/passages";

interface Props {
  state: PlayerState;
  customPassages: Passage[];
  onOpen: (p: Passage) => void;
  onCreateCustom: (title: string, text: string) => void;
  onDeleteCustom: (id: string) => void;
}

function stars(n: number | undefined) {
  const v = n ?? 0;
  return "★".repeat(v) + "☆".repeat(3 - v);
}

export default function Library({ state, customPassages, onOpen, onCreateCustom, onDeleteCustom }: Props) {
  const [showPaste, setShowPaste] = useState(false);
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteText, setPasteText] = useState("");

  function submitPaste() {
    if (pasteText.trim().length < 120) return;
    onCreateCustom(pasteTitle.trim() || "Meri Passage", pasteText.trim());
    setPasteText("");
    setPasteTitle("");
    setShowPaste(false);
  }

  return (
    <div className="px-4 pt-4 pb-6">
      <h2 className="text-xl font-extrabold text-[#17143D]">📚 Library</h2>
      <p className="text-sm text-slate-500">Ek passage chuno — padho ya Hindi me suno, phir Boss Battle!</p>

      {BOOKS.map((book) => {
        const passages = PASSAGES.filter((p) => p.bookId === book.id);
        const done = passages.filter((p) => state.completedPassages.includes(p.id)).length;
        return (
          <section key={book.id} className="mt-5">
            <div className="flex items-center gap-3">
              <span
                className="flex h-11 w-11 items-center justify-center rounded-2xl text-2xl"
                style={{ backgroundColor: book.color + "22" }}
              >
                {book.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="truncate font-extrabold text-[#17143D]">{book.title}</h3>
                <p className="truncate text-xs text-slate-500">
                  {book.author} · {done}/{passages.length} ho gaya
                </p>
              </div>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-[#E96C2F] transition-all"
                style={{ width: `${(done / passages.length) * 100}%` }}
              />
            </div>
            <div className="mt-2 space-y-2">
              {passages.map((p) => {
                const completed = state.completedPassages.includes(p.id);
                return (
                  <button
                    key={p.id}
                    onClick={() => onOpen(p)}
                    className="flex w-full items-center gap-3 rounded-2xl border border-indigo-100 bg-white p-3 text-left shadow-sm transition hover:border-indigo-300 active:scale-[0.99]"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-slate-800">{p.title}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-0.5">
                          <Clock className="h-3 w-3" /> ~{p.estMinutes} min
                        </span>
                        <span className="rounded-full bg-indigo-50 px-1.5 py-0.5 font-semibold text-[#3133A3]">
                          {p.lang === "hi" ? "Hindi" : "English → Hindi suno"}
                        </span>
                        {completed && (
                          <span className="text-[#E8A33D]">{stars(state.bestQuiz[p.id])}</span>
                        )}
                      </span>
                    </span>
                    {completed ? (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-emerald-600">
                        <CheckCircle2 className="h-4 w-4" /> Ho gaya
                      </span>
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}

      {customPassages.length > 0 && (
        <section className="mt-6">
          <h3 className="font-extrabold text-[#17143D]">✍️ Tumhari Passages</h3>
          <div className="mt-2 space-y-2">
            {customPassages.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3"
              >
                <button onClick={() => onOpen(p)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-sm font-bold text-slate-800">{p.title}</span>
                  <span className="text-xs text-slate-500">
                    {p.paragraphs.length} paragraphs · {state.completedPassages.includes(p.id) ? "Ho gaya ✅" : "Padho →"}
                  </span>
                </button>
                <button
                  onClick={() => onDeleteCustom(p.id)}
                  className="rounded-full p-1.5 text-slate-400 hover:bg-white hover:text-red-500"
                  aria-label="Delete passage"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mt-6 rounded-3xl border border-indigo-100 bg-white p-4 shadow-sm">
        {!showPaste ? (
          <button
            onClick={() => setShowPaste(true)}
            className="flex w-full items-center gap-3 text-left"
          >
            <Sparkles className="h-6 w-6 shrink-0 text-[#E96C2F]" />
            <span>
              <span className="block font-extrabold text-[#17143D]">Apna text paste karo</span>
              <span className="block text-sm text-slate-500">
                Kisi bhi book ka page yahan chipkao — quest ban jayegi!
              </span>
            </span>
          </button>
        ) : (
          <div>
            <input
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              placeholder="Title (optional) — jaise: Mera Manpasand Page"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#3133A3]"
            />
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={6}
              placeholder="Yahan apna text paste karo (kam se kam 120 characters)…"
              className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#3133A3]"
            />
            <p className="text-xs text-slate-400">
              {pasteText.trim().length}/120 characters {pasteText.trim().length >= 120 ? "✅" : "— thoda aur likho"}
            </p>
            <div className="mt-3 flex gap-2">
              <button
                onClick={submitPaste}
                disabled={pasteText.trim().length < 120}
                className="flex-1 rounded-full bg-[#E96C2F] py-2.5 text-sm font-bold text-white disabled:opacity-40"
              >
                Quest shuru karo →
              </button>
              <button
                onClick={() => setShowPaste(false)}
                className="rounded-full border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
