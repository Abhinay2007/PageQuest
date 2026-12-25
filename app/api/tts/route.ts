import { NextResponse } from "next/server";
import { synthesizeSpeech } from "@/lib/sarvam/bulbul";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { text?: string; language?: string };
    const text = (body.text ?? "").trim();
    if (!text) return NextResponse.json({ error: "Text required hai" }, { status: 400 });
    if (text.length > 2500) {
      return NextResponse.json({ error: "Text bahut lamba hai" }, { status: 400 });
    }
    const audioBase64 = await synthesizeSpeech(text, body.language || "hi-IN");
    return NextResponse.json({ audioBase64, mime: "audio/wav" });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "TTS_FAILED";
    const status = msg === "NO_API_KEY" ? 503 : 502;
    return NextResponse.json({ error: "Audio abhi nahi mil raha — reading count hogi!" }, { status });
  }
}
