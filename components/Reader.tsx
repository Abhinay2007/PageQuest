"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Headphones, Loader2, Square, Volume2 } from "lucide-react";
import type { Passage } from "@/lib/content/passages";

interface Props {
  passage: Passage;
  paused: boolean;
  onTickMinute: () => void;
  onFinish: (info: { listenedHindi: boolean }) => void;
  onExit: () => void;
}

function fmt(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function Reader({ passage, paused, onTickMinute, onFinish, onExit }: Props) {
  const [elapsed, setElapsed] = useState(0);
  const [playingIdx, setPlayingIdx] = useState<number | null>(null);
  const [loadingIdx, setLoadingIdx] = useState<number | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [hasListened, setHasListened] = useState(false);

  const pausedRef = useRef(paused);
  const tickRef = useRef(onTickMinute);
  const secCountRef = useRef(0);
  const audioCacheRef = useRef(new Map<number, string>());
  const translateCacheRef = useRef(new Map<number, string>());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tokenRef = useRef(0);
  const listenedRef = useRef(false);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  useEffect(() => {
    tickRef.current = onTickMinute;
  }, [onTickMinute]);

  // Session timer: ticks only while visible and not paused (boss open).
  useEffect(() => {
    const id = setInterval(() => {
      if (pausedRef.current || document.hidden) return;
      secCountRef.current += 1;
      setElapsed(secCountRef.current);
      if (secCountRef.current % 60 === 0) tickRef.current();
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const stopAudio = useCallback(() => {
    tokenRef.current += 1;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingIdx(null);
    setLoadingIdx(null);
  }, []);

  useEffect(() => stopAudio, [stopAudio]);

  async function fetchJson(url: string, body: unknown) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, string>;
    if (!res.ok) throw new Error(data.error || "Request failed");
    return data;
  }

  async function getParagraphAudio(i: number): Promise<string> {
    const cached = audioCacheRef.current.get(i);
    if (cached) return cached;
    let text = passage.paragraphs[i];
    if (passage.lang === "en") {
      let hi = translateCacheRef.current.get(i);
      if (!hi) {
        const t = await fetchJson("/api/translate", { text });
        hi = t.translatedText;
        translateCacheRef.current.set(i, hi);
      }
      text = hi;
    }
    const tts = await fetchJson("/api/tts", { text, language: "hi-IN" });
    audioCacheRef.current.set(i, tts.audioBase64);
    return tts.audioBase64;
  }

  async function playFrom(i: number, token: number) {
    setLoadingIdx(i);
    setPlayingIdx(i);
    setAudioError(null);
    try {
      const base64 = await getParagraphAudio(i);
      if (tokenRef.current !== token) return;
      setLoadingIdx(null);
      const audio = new Audio(`data:audio/wav;base64,${base64}`);
      audioRef.current = audio;
      audio.onended = () => {
        if (tokenRef.current !== token) return;
        if (i + 1 < passage.paragraphs.length) {
          void playFrom(i + 1, token);
        } else {
          setPlayingIdx(null);
        }
      };
      audio.onerror = () => {
        if (tokenRef.current === token) setPlayingIdx(null);
      };
      await audio.play();
      listenedRef.current = true;
      setHasListened(true);
    } catch {
      if (tokenRef.current !== token) return;
      setLoadingIdx(null);
      setPlayingIdx(null);
      setAudioError("Audio abhi nahi mil raha — koi baat nahi, padh ke aage badho! 📖");
    }
  }

  function startListening(from = 0) {
    stopAudio();
    const token = ++tokenRef.current;
    void playFrom(from, token);
  }

  const isPlaying = playingIdx !== null;

  return (
    <div className="px-4 pt-3 pb-6">
      <div className="flex items-center gap-2">
        <button
          onClick={() => {
            stopAudio();
            onExit();
          }}
          className="rounded-full bg-white p-2 shadow-sm ring-1 ring-indigo-100"
          aria-label="Wapas"
        >
          <ArrowLeft className="h-5 w-5 text-[#3133A3]" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-extrabold text-[#17143D]">{passage.title}</h2>
          <p className="text-xs text-slate-500">
            {passage.lang === "hi" ? "Hindi passage" : "English passage · Hindi me sun sakte ho"}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-[#17143D] px-2.5 py-1 font-mono text-xs font-bold text-[#FFB053]">
          ⏱ {fmt(elapsed)}
        </span>
      </div>

      <button
        onClick={() => (isPlaying ? stopAudio() : startListening(0))}
        className={`mt-4 flex w-full items-center justify-center gap-2 rounded-full py-3 font-extrabold text-white shadow-md transition active:scale-[0.99] ${
          isPlaying ? "bg-slate-700" : "bg-[#3133A3] hover:bg-[#282a87]"
        }`}
      >
        {isPlaying ? (
          <>
            <Square className="h-5 w-5" /> Sunna band karo
            {hasListened && <span className="text-xs font-semibold text-indigo-200">· quest: Hindi Suno ✅</span>}
          </>
        ) : (
          <>
            <Headphones className="h-5 w-5" />
            {passage.lang === "en" ? "Hindi me Suno 🎧" : "Suno — Hindi narration 🎧"}
          </>
        )}
      </button>
      {audioError && (
        <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-center text-sm font-semibold text-amber-800">
          {audioError}
        </p>
      )}

      <div className="mt-4 space-y-3">
        {passage.paragraphs.map((para, i) => (
          <div
            key={i}
            className={`relative rounded-2xl p-3 transition ${
              playingIdx === i ? "bg-amber-50 ring-2 ring-[#FFB053]" : "bg-white ring-1 ring-slate-100"
            }`}
          >
            <p className="pr-9 text-[17px] leading-8 text-slate-800" lang={passage.lang === "hi" ? "hi" : "en"}>
              {para}
            </p>
            <button
              onClick={() => startListening(i)}
              disabled={loadingIdx === i}
              className="absolute right-2 top-2 rounded-full bg-indigo-50 p-2 text-[#3133A3] disabled:opacity-60"
              aria-label={`Paragraph ${i + 1} suno`}
            >
              {loadingIdx === i ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
          </div>
        ))}
      </div>

      <button
        onClick={() => {
          stopAudio();
          onFinish({ listenedHindi: listenedRef.current });
        }}
        className="sticky bottom-4 mt-6 w-full rounded-full bg-[#E96C2F] py-3.5 font-extrabold text-white shadow-lg transition hover:bg-[#d95d22] active:scale-[0.99]"
      >
        Finish karo → Boss Battle ⚔️
      </button>
      <p className="mt-2 text-center text-xs text-slate-400">
        Har minute = 10 XP · Finish = +20 XP · Boss jeeto to aur XP!
      </p>
    </div>
  );
}
