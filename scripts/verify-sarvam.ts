/**
 * Live verification of the Sarvam models PageQuest uses.
 * Reads .env.local, makes real API calls (small text/audio), and prints pass/fail.
 * Never prints the API key.
 *
 * Run: npm run verify:sarvam
 */
import { PASSAGES } from "../src/content/passages";
import {
  LANGUAGES,
  langToSarvamCode,
  languageSpeaker,
  type Lang,
} from "../src/content/languages";
import { getSarvamEnv } from "../src/lib/env";
import { synthesizeSpeech } from "../src/lib/sarvam/bulbul";
import { translateText } from "../src/lib/sarvam/translate";
import { translateConversational } from "../src/lib/sarvam/mayura";
import { generateQuiz } from "../src/lib/sarvam/quiz";
import { transcribeAudio } from "../src/lib/sarvam/saaras";
import { prismDecide } from "../src/lib/sarvam/prism";
import { generateDailyQuests } from "../src/lib/sarvam/quests";
import { generateWordExplanation } from "../src/lib/sarvam/vocabulary";
import { generateOpenAnswerFeedback } from "../src/lib/sarvam/feedback";
import { dictateClip } from "../src/lib/sarvam/dictate";
import { cosineSimilarity, embedTexts } from "../src/lib/sarvam/embeddings";
import {
  getDocumentParseStatus,
  getDocumentParseText,
  isTerminalParseStatus,
  submitDocumentParse,
} from "../src/lib/sarvam/vision";

type LoadEnvFile = (path: string) => void;
try {
  (process as unknown as { loadEnvFile?: LoadEnvFile }).loadEnvFile?.(".env.local");
} catch {
  // .env.local is optional when variables are already exported in the environment.
}

interface CheckResult {
  name: string;
  ok: boolean;
  ms: number;
  detail: string;
}

const results: CheckResult[] = [];

async function check(name: string, fn: () => Promise<string>): Promise<void> {
  const started = Date.now();
  try {
    const detail = await fn();
    results.push({ name, ok: true, ms: Date.now() - started, detail });
    console.log(`PASS  ${name} (${Date.now() - started}ms) — ${detail}`);
  } catch (error) {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    results.push({ name, ok: false, ms: Date.now() - started, detail: message });
    console.log(`FAIL  ${name} (${Date.now() - started}ms) — ${message}`);
  }
}

async function main() {
  const env = getSarvamEnv();
  console.log("Sarvam live verification");
  console.log("Models:", {
    tts: "bulbul:v4-flash",
    translate: "sarvam-translate:v1",
    mayura: "mayura:v1",
    llm: env.SARVAM_LLM_MODEL,
    stt: env.SARVAM_STT_MODEL,
    prism: env.SARVAM_PRISM_MODEL,
    dictate: env.SARVAM_DICTATE_MODEL,
    embedding: env.SARVAM_EMBEDDING_MODEL,
    documentAi: "sarvam-vision-v1 (omitted in request)",
    speaker: env.SARVAM_TTS_SPEAKER,
  });

  let audioBase64 = "";
  let bengaliAudio: { languageCode: string; audioBase64: string } | null = null;

  await check("Bulbul TTS (Hindi)", async () => {
    const speech = await synthesizeSpeech("नमस्ते! पेजक्वेस्ट में आपका स्वागत है। आज कुछ नया पढ़ते हैं।", {
      languageCode: "hi-IN",
      outputAudioCodec: "wav",
    });
    audioBase64 = speech.audioBase64;
    const bytes = Buffer.from(audioBase64, "base64").length;
    if (bytes < 1000) throw new Error(`Audio suspiciously small: ${bytes} bytes`);
    return `${bytes} bytes, ${speech.mime}`;
  });

  const sampleSentence = "एक बड़े पेड़ पर कबूतरों का झुंड रहता था। उनका राजा बहुत समझदार था।";
  for (const language of LANGUAGES) {
    if (language.code === "hi") continue;
    await check(`Mayura + Bulbul (${language.englishName}, ${language.bcp47})`, async () => {
      const languageCode = langToSarvamCode(language.code);
      const translated = await translateConversational(sampleSentence, {
        sourceLanguageCode: "hi-IN",
        targetLanguageCode: languageCode,
        mode: "formal",
      });
      const speaker = languageSpeaker(language.code);
      const speech = await synthesizeSpeech(translated, {
        languageCode,
        speaker,
        outputAudioCodec: "wav",
      });
      const bytes = Buffer.from(speech.audioBase64, "base64").length;
      if (bytes < 1000) throw new Error(`Audio suspiciously small: ${bytes} bytes`);
      if (language.code === "bn") {
        bengaliAudio = { languageCode, audioBase64: speech.audioBase64 };
      }
      return `${speaker} → ${bytes} bytes — "${translated.slice(0, 40)}…"`;
    });
  }

  await check("Sarvam Translate (English → Hindi)", async () => {
    const out = await translateText("The crow was thirsty. It found a pot with a little water at the bottom.", {
      sourceLanguageCode: "en-IN",
      targetLanguageCode: "hi-IN",
    });
    return out;
  });

  await check("Mayura (conversational translation)", async () => {
    const out = await translateConversational("Are you ready to read today's story?", {
      sourceLanguageCode: "en-IN",
      targetLanguageCode: "hi-IN",
      mode: "modern-colloquial",
    });
    return out;
  });

  const passage = PASSAGES[0];
  let quiz: Awaited<ReturnType<typeof generateQuiz>> | null = null;

  await check("Sarvam 105B quiz generation", async () => {
    quiz = await generateQuiz(passage.paragraphs.join("\n\n"), passage.lang);
    if (quiz.questions.length !== 3) throw new Error("Expected 3 questions");
    return quiz.questions
      .map((q, i) => `Q${i + 1}: ${q.question.slice(0, 60)}${q.question.length > 60 ? "…" : ""} (answer ${q.correctIndex})`)
      .join(" | ");
  });

  await check("Sarvam 105B quiz generation (Bengali)", async () => {
    const bnPassage = PASSAGES.find((p) => p.id === "panch-01-bn");
    if (!bnPassage) throw new Error("panch-01-bn passage is missing");
    const bnQuiz = await generateQuiz(bnPassage.paragraphs.join("\n\n"), bnPassage.lang as Lang);
    if (bnQuiz.questions.length !== 3) throw new Error("Expected 3 questions");
    const first = bnQuiz.questions[0];
    if (!/[\u0980-\u09FF]/.test(first.question)) {
      throw new Error(`Quiz question is not in Bengali script: ${first.question.slice(0, 80)}`);
    }
    return `Q1: ${first.question.slice(0, 60)}${first.question.length > 60 ? "…" : ""}`;
  });

  await check("Saaras STT (transcribe Bulbul audio)", async () => {
    if (!audioBase64) throw new Error("No Bulbul audio available to transcribe");
    const audio = new Blob([Buffer.from(audioBase64, "base64")], { type: "audio/wav" });
    const result = await transcribeAudio(audio, { fileName: "verify.wav", languageCode: "hi-IN" });
    return `"${result.transcript}" (lang=${result.languageCode}, prob=${result.languageProbability ?? "?"}, words=${result.words.length})`;
  });

  await check("Saaras STT (Bengali)", async () => {
    if (!bengaliAudio) throw new Error("No Bengali Bulbul audio available to transcribe");
    const audio = new Blob([Buffer.from(bengaliAudio.audioBase64, "base64")], { type: "audio/wav" });
    const result = await transcribeAudio(audio, {
      fileName: "verify-bn.wav",
      languageCode: bengaliAudio.languageCode,
    });
    return `"${result.transcript}" (lang=${result.languageCode})`;
  });

  await check("Sarvam Prism (choice + noul judging)", async () => {
    const firstQuestion = quiz?.questions[0];
    if (!firstQuestion) throw new Error("No generated quiz question available for Prism");
    const studentAnswer = firstQuestion.options[firstQuestion.correctIndex];
    const state = {
      question: firstQuestion.question,
      options: firstQuestion.options,
      studentAnswer,
      note: "Judge the student's answer only against the given options.",
    };
    const criteria: Record<string, string> = {};
    firstQuestion.options.forEach((option: string, index: number) => {
      criteria[String(index)] = option;
    });
    const answers = await prismDecide(state, {
      pick: {
        type: "choice",
        instructions: "Which option does the student's answer match best?",
        criteria,
      },
      correct: {
        type: "noul",
        instructions: "Does the student's answer correctly answer the question based on the passage?",
        criteria: {
          true: "The answer states the same fact as a correct option.",
          false: "The answer is wrong, off-topic, or does not match any correct option.",
        },
      },
    });
    const pick = answers.pick;
    const correct = answers.correct;
    if (pick.type !== "choice" || correct.type !== "noul") throw new Error("Unexpected Prism answer types");
    return `expected=${firstQuestion.correctIndex} pick=${pick.choice} confidence=${pick.confidence.toFixed(
      3
    )} correctProb=${correct.noul.toFixed(3)}`;
  });

  await check("Sarvam 105B daily quests", async () => {
    const quests = await generateDailyQuests({
      streak: 2,
      todayMinutes: 4,
      weeklyMinutes: 26,
      passagesFinishedTotal: 3,
      recentQuizAverage: 2.3,
      unreadPassageTitles: ["कौवा और घड़ा", "The Pool of Tears"],
      recentWords: ["समझदार", "curious"],
    });
    const summary = quests.quests
      .map((quest) => `${quest.type}:${quest.target} (${quest.id})`)
      .join(", ");
    return `${quests.quests.length} quests — ${summary}`;
  });

  await check("Sarvam 105B word explanation", async () => {
    const explanation = await generateWordExplanation({
      word: "समझदार",
      passageTitle: passage.title,
      sentence: passage.paragraphs[0],
      language: passage.lang,
    });
    return `meaning="${explanation.meaning}" | example="${explanation.example}"`;
  });

  await check("Sarvam 105B open-answer feedback", async () => {
    const firstQuestion = quiz?.questions[0];
    if (!firstQuestion) throw new Error("No generated quiz question available for feedback");
    const feedback = await generateOpenAnswerFeedback({
      question: firstQuestion.question,
      rubric: firstQuestion.rubric,
      studentAnswer: firstQuestion.options[firstQuestion.correctIndex],
      correct: true,
      explanation: firstQuestion.explanation,
      language: passage.lang,
    });
    return `"${feedback.slice(0, 120)}${feedback.length > 120 ? "…" : ""}"`;
  });

  await check("Sarvam Dictate (Hindi clip)", async () => {
    if (!audioBase64) throw new Error("No Bulbul audio available for Dictate");
    const audio = new Blob([Buffer.from(audioBase64, "base64")], { type: "audio/wav" });
    const result = await dictateClip(audio, {
      fileName: "verify.wav",
      languageCode: "hi-IN",
      mode: "codemix",
      stylePreset: "clean",
    });
    if (!result.text) throw new Error("Dictate returned empty text");
    return `"${result.text.slice(0, 100)}" (lang=${result.languageCode}, degraded=${result.degraded ?? "null"})`;
  });

  await check("Token Factory embeddings (embeddinggemma-2)", async () => {
    const result = await embedTexts([
      "title: The Crow and the Pitcher | text: A thirsty crow dropped pebbles into a pot so the water rose.",
      "task: search result | query: a bird finding water in a pot",
    ]);
    if (result.vectors.length !== 2 || result.vectors[0].length !== 768) {
      throw new Error(`Unexpected embedding shape: ${result.vectors.length}x${result.vectors[0]?.length}`);
    }
    const similarity = cosineSimilarity(result.vectors[0], result.vectors[1]);
    if (similarity < 0.3) throw new Error(`Unexpectedly low similarity: ${similarity}`);
    return `768-d, cosine=${similarity.toFixed(3)}, model=${result.model}, tokens=${result.promptTokens ?? "?"}`;
  });

  await check("Document AI Parse (PDF → text)", async () => {
    const content = [
      "BT",
      "/F1 20 Tf",
      "72 760 Td",
      "(PageQuest sample page) Tj",
      "0 -32 Td",
      "(The crow was thirsty. It found a pot with water.) Tj",
      "0 -32 Td",
      "(The crow dropped pebbles until the water rose.) Tj",
      "ET",
    ].join("\n");
    const objects = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
      `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`,
    ];
    let pdf = "%PDF-1.4\n";
    const offsets: number[] = [0];
    objects.forEach((object, index) => {
      offsets.push(Buffer.byteLength(pdf, "latin1"));
      pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    });
    const xrefOffset = Buffer.byteLength(pdf, "latin1");
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let index = 1; index <= objects.length; index++) {
      pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

    const submission = await submitDocumentParse(
      new Blob([Buffer.from(pdf, "latin1")], { type: "application/pdf" }),
      { fileName: "pagequest-sample.pdf", languageCode: "en-IN", outputFormat: "md" }
    );
    let status = submission.status;
    let errorMessage: string | null = null;
    let pagesTotal: number | null = null;
    for (let attempt = 0; attempt < 60 && !isTerminalParseStatus(status); attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const live = await getDocumentParseStatus(submission.jobId);
      status = live.status;
      errorMessage = live.errorMessage;
      pagesTotal = live.pagesTotal;
    }
    if (status !== "completed" && status !== "partially_completed") {
      throw new Error(`Job ${submission.jobId} ended as ${status}${errorMessage ? `: ${errorMessage}` : ""}`);
    }
    const parsed = await getDocumentParseText(submission.jobId);
    if (!/crow/i.test(parsed.text)) {
      throw new Error(`Parsed text did not include expected sentence: ${parsed.text.slice(0, 120)}`);
    }
    return `job=${submission.jobId}, status=${status}, pages=${pagesTotal ?? "?"}, text="${parsed.text.replace(/\s+/g, " ").slice(0, 100)}…"`;
  });

  const failed = results.filter((r) => !r.ok);
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length > 0) {
    console.log("Failed:", failed.map((f) => f.name).join(", "));
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("Verification script failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
