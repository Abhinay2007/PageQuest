import { NextResponse } from "next/server";
import { generateQuiz } from "@/lib/sarvam/quiz";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { text?: string; language?: "hi" | "en" };
    const text = (body.text ?? "").trim();
    if (text.length < 80) {
      return NextResponse.json({ error: "Passage bahut chhota hai", fallback: true }, { status: 400 });
    }
    const questions = await generateQuiz(text, body.language === "en" ? "en" : "hi");
    return NextResponse.json({ questions });
  } catch {
    // Client falls back to the bundled fallbackQuiz on any failure.
    return NextResponse.json({ error: "Quiz abhi nahi ban raha", fallback: true }, { status: 502 });
  }
}
