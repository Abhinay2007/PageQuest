/**
 * Live verification of the Sarvam models PageQuest uses.
 * Reads .env.local, makes real API calls (small text/audio), and prints pass/fail.
 * Never prints the API key.
 *
 * Run: npm run verify:sarvam
 */
import { PASSAGES } from "../src/content/passages";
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
    speaker: env.SARVAM_TTS_SPEAKER,
  });

  let audioBase64 = "";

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

  await check("Saaras STT (transcribe Bulbul audio)", async () => {
    if (!audioBase64) throw new Error("No Bulbul audio available to transcribe");
    const audio = new Blob([Buffer.from(audioBase64, "base64")], { type: "audio/wav" });
    const result = await transcribeAudio(audio, { fileName: "verify.wav", languageCode: "hi-IN" });
    return `"${result.transcript}" (lang=${result.languageCode}, prob=${result.languageProbability ?? "?"}, words=${result.words.length})`;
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
