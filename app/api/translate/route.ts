import { NextResponse } from "next/server";
import { translateText } from "@/lib/sarvam/translate";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { text?: string };
    const text = (body.text ?? "").trim();
    if (!text) return NextResponse.json({ error: "Text required hai" }, { status: 400 });
    const translatedText = await translateText(text.slice(0, 2000), "en-IN", "hi-IN");
    return NextResponse.json({ translatedText });
  } catch {
    return NextResponse.json(
      { error: "Translation abhi nahi mil rahi — English me padho, audio baad me try karo!" },
      { status: 502 }
    );
  }
}
