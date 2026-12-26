import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { langToSarvamCode } from "@/content/languages";
import { ApiError } from "@/lib/api/errors";
import { QUIZ_QUESTION_COUNT } from "@/lib/game";
import { dictateClip } from "@/lib/sarvam/dictate";
import { prismDecide } from "@/lib/sarvam/prism";
import { transcribeAudio } from "@/lib/sarvam/saaras";
import { generateOpenAnswerFeedback } from "@/lib/sarvam/feedback";
import { throwDbError } from "@/lib/supabase/errors";
import { isUuid } from "@/lib/utils/uuid";
import type { QuizAttemptRow } from "@/types/database";
import { consumeAiQuota } from "@/features/ai/server/quota";
import {
  hasFinalFreeAnswer,
  resolveVoiceAnswer,
  OPEN_ANSWER_HIGH_CONFIDENCE,
  OPEN_ANSWER_LOW_CONFIDENCE,
  type StoredOpenAnswer,
  type StoredVoiceAnswer,
} from "@/features/quiz/attempt";
import { loadQuizRow } from "@/features/quiz/server/quiz-bank";

export {
  PRISM_MIN_VOICE_CONFIDENCE,
  OPEN_ANSWER_HIGH_CONFIDENCE,
  OPEN_ANSWER_LOW_CONFIDENCE,
} from "@/features/quiz/attempt";

async function loadAttemptContext(
  supabase: SupabaseClient,
  userId: string,
  attemptId: string,
  questionIndex: number
) {
  if (!Number.isInteger(questionIndex) || questionIndex < 0 || questionIndex >= QUIZ_QUESTION_COUNT) {
    throw new ApiError(400, "INVALID_QUESTION", "Question index sahi nahi hai.");
  }
  if (!isUuid(attemptId)) {
    throw new ApiError(404, "ATTEMPT_NOT_FOUND", "Yeh quiz attempt nahi mila.");
  }

  const { data: attemptData, error: attemptError } = await supabase
    .from("quiz_attempts")
    .select("*")
    .eq("id", attemptId)
    .eq("user_id", userId)
    .maybeSingle();
  throwDbError(attemptError, "load quiz attempt for judging");
  if (!attemptData) {
    throw new ApiError(404, "ATTEMPT_NOT_FOUND", "Yeh quiz attempt nahi mila.");
  }
  const attempt = attemptData as QuizAttemptRow;
  if (attempt.status === "completed") {
    throw new ApiError(409, "ATTEMPT_COMPLETED", "Yeh quiz attempt poora ho chuka hai.");
  }
  if (hasFinalFreeAnswer(attempt.responses, questionIndex)) {
    throw new ApiError(
      409,
      "ANSWER_ALREADY_JUDGED",
      "Is sawal ka jawab lock ho chuka hai — ab ise badla nahi ja sakta."
    );
  }

  const loaded = await loadQuizRow(supabase, attempt.quiz_id);
  if (!loaded) {
    throw new ApiError(500, "QUIZ_MISSING", "Quiz abhi available nahi hai.");
  }
  if (!loaded.questions) {
    throw new ApiError(500, "QUIZ_INVALID", "Quiz abhi available nahi hai.");
  }
  return { attempt, quiz: loaded.quiz, question: loaded.questions[questionIndex] };
}

async function saveFreeAnswer(
  supabase: SupabaseClient,
  userId: string,
  attemptId: string,
  questionIndex: number,
  mode: "open" | "voice",
  answer: StoredOpenAnswer | StoredVoiceAnswer
): Promise<void> {
  const { data, error } = await supabase.rpc("record_quiz_free_answer", {
    p_attempt_id: attemptId,
    p_user_id: userId,
    p_question_index: questionIndex,
    p_mode: mode,
    p_answer: answer,
  });
  throwDbError(error, "save judged answer");
  const row = (Array.isArray(data) ? data[0] : data) as { outcome?: string } | undefined;
  if (!row) {
    throw new ApiError(500, "DATABASE_ERROR", "Jawab save nahi ho paya — thodi der baad try karo.");
  }
  if (row.outcome === "not_found") {
    throw new ApiError(404, "ATTEMPT_NOT_FOUND", "Yeh quiz attempt nahi mila.");
  }
  if (row.outcome === "completed") {
    throw new ApiError(409, "ATTEMPT_COMPLETED", "Yeh quiz attempt poora ho chuka hai.");
  }
  if (row.outcome === "answered") {
    throw new ApiError(
      409,
      "ANSWER_ALREADY_JUDGED",
      "Is sawal ka jawab lock ho chuka hai — ab ise badla nahi ja sakta."
    );
  }
  if (row.outcome !== "saved") {
    throw new ApiError(500, "DATABASE_ERROR", "Jawab save nahi ho paya — thodi der baad try karo.");
  }
}

export interface VoiceAnswerResult {
  questionIndex: number;
  transcript: string;
  needsRetry: boolean;
  matchedIndex: number | null;
  correct: boolean | null;
  confidence: number | null;
  correctProbability: number | null;
  message: string | null;
}

/** Saaras transcribes a spoken answer; Prism maps it to the best matching option. */
export async function judgeVoiceAnswer(
  supabase: SupabaseClient,
  userId: string,
  attemptId: string,
  questionIndex: number,
  audio: { blob: Blob; fileName: string },
  now: Date = new Date()
): Promise<VoiceAnswerResult> {
  const { attempt, quiz, question } = await loadAttemptContext(
    supabase,
    userId,
    attemptId,
    questionIndex
  );

  await consumeAiQuota(supabase, userId, "speech", { now });
  const transcription = await transcribeAudio(audio.blob, {
    fileName: audio.fileName,
    mode: "transcribe",
    languageCode: langToSarvamCode(quiz.language),
  });

  await consumeAiQuota(supabase, userId, "prism", { now });
  const criteria: Record<string, string> = {};
  question.options.forEach((option, index) => {
    criteria[String(index)] = option;
  });

  const answers = await prismDecide(
    {
      question: question.question,
      options: question.options,
      studentAnswer: transcription.transcript,
      note: "Judge the student's spoken answer against the given options. The answer may be in any Indian language or English, including code-mixed speech (e.g. Hinglish). Match meaning, not exact words.",
    },
    {
      pick: {
        type: "choice",
        instructions: "Which option does the student's spoken answer match best?",
        criteria,
      },
      correct: {
        type: "noul",
        instructions: "Does the student's spoken answer correctly answer the question?",
        criteria: {
          true: "The answer states the same fact as the correct option.",
          false: "The answer is wrong, off-topic, or does not match a correct option.",
        },
      },
    }
  );

  const pick = answers.pick;
  const correctAnswer = answers.correct;
  if (pick.type !== "choice" || correctAnswer.type !== "noul") {
    throw new ApiError(502, "PRISM_BAD_RESPONSE", "AI abhi jawab check nahi kar paya.");
  }
  const matchedIndex = Number(pick.choice);
  if (!Number.isInteger(matchedIndex) || matchedIndex < 0 || matchedIndex >= question.options.length) {
    throw new ApiError(502, "PRISM_BAD_RESPONSE", "AI abhi jawab check nahi kar paya.");
  }

  const verdict = resolveVoiceAnswer({
    matchedIndex,
    correctIndex: question.correctIndex,
    pickConfidence: pick.confidence,
    correctProbability: correctAnswer.noul,
  });

  if (verdict.needsRetry || verdict.correct === null) {
    return {
      questionIndex,
      transcript: transcription.transcript,
      needsRetry: true,
      matchedIndex: null,
      correct: null,
      confidence: pick.confidence,
      correctProbability: correctAnswer.noul,
      message: "Thoda saaf bolkar phir se bolo.",
    };
  }

  const correct = verdict.correct;
  await saveFreeAnswer(supabase, userId, attempt.id, questionIndex, "voice", {
    transcript: transcription.transcript,
    matchedIndex,
    correct,
    confidence: pick.confidence,
    correctProbability: correctAnswer.noul,
  } satisfies StoredVoiceAnswer);

  return {
    questionIndex,
    transcript: transcription.transcript,
    needsRetry: false,
    matchedIndex,
    correct,
    confidence: pick.confidence,
    correctProbability: correctAnswer.noul,
    message: null,
  };
}

export interface DictatedOpenAnswerResult {
  questionIndex: number;
  text: string;
  transcript: string;
  languageCode: string | null;
  degraded: string | null;
}

/**
 * Sarvam Dictate cleans a spoken open answer into text the student can edit and
 * then submit to `POST .../open-answer`. No judgment or XP is applied here.
 */
export async function dictateOpenAnswer(
  supabase: SupabaseClient,
  userId: string,
  attemptId: string,
  questionIndex: number,
  audio: { blob: Blob; fileName: string },
  now: Date = new Date()
): Promise<DictatedOpenAnswerResult> {
  const { quiz } = await loadAttemptContext(supabase, userId, attemptId, questionIndex);

  await consumeAiQuota(supabase, userId, "dictate", { now });
  const dictated = await dictateClip(audio.blob, {
    fileName: audio.fileName,
    languageCode: langToSarvamCode(quiz.language),
    mode: "codemix",
    stylePreset: "clean",
  });

  return {
    questionIndex,
    text: dictated.text,
    transcript: dictated.transcript,
    languageCode: dictated.languageCode ?? langToSarvamCode(quiz.language),
    degraded: dictated.degraded,
  };
}

export interface OpenAnswerResult {
  questionIndex: number;
  needsRetry: boolean;
  correct: boolean | null;
  confidence: number | null;
  feedback: string | null;
  explanation: string | null;
  message: string | null;
}

/** Prism judges a written answer against the question rubric; 105B writes feedback. */
export async function judgeOpenAnswer(
  supabase: SupabaseClient,
  userId: string,
  attemptId: string,
  questionIndex: number,
  answer: string,
  now: Date = new Date()
): Promise<OpenAnswerResult> {
  const trimmed = answer.trim();
  if (!trimmed) {
    throw new ApiError(422, "EMPTY_ANSWER", "Apna jawab likho.");
  }
  const { attempt, quiz, question } = await loadAttemptContext(
    supabase,
    userId,
    attemptId,
    questionIndex
  );

  await consumeAiQuota(supabase, userId, "prism", { now });
  const answers = await prismDecide(
    {
      question: question.question,
      rubric: question.rubric,
      studentAnswer: trimmed,
      note: "Judge whether the student's written answer conveys the key idea in the rubric. Accept any Indian language or English, including code-mixed answers and different wording.",
    },
    {
      correct: {
        type: "noul",
        instructions: "Does the student's answer convey the key idea required by the rubric?",
        criteria: {
          true: "The answer includes the key idea from the rubric, even if wording or language differs.",
          false: "The answer misses the key idea, is wrong, off-topic, or empty.",
        },
      },
    }
  );
  const correctAnswer = answers.correct;
  if (correctAnswer.type !== "noul") {
    throw new ApiError(502, "PRISM_BAD_RESPONSE", "AI abhi jawab check nahi kar paya.");
  }

  const probability = correctAnswer.noul;
  if (probability > OPEN_ANSWER_LOW_CONFIDENCE && probability < OPEN_ANSWER_HIGH_CONFIDENCE) {
    return {
      questionIndex,
      needsRetry: true,
      correct: null,
      confidence: null,
      feedback: null,
      explanation: null,
      message: "Thoda aur detail me likho — main phir se check karta hoon.",
    };
  }

  const correct = probability >= OPEN_ANSWER_HIGH_CONFIDENCE;
  const confidence = correct ? probability : 1 - probability;

  await saveFreeAnswer(supabase, userId, attempt.id, questionIndex, "open", {
    answer: trimmed,
    correct,
    confidence,
  } satisfies StoredOpenAnswer);

  let feedback: string | null = null;
  try {
    await consumeAiQuota(supabase, userId, "feedback", { now });
    feedback = await generateOpenAnswerFeedback({
      question: question.question,
      rubric: question.rubric,
      studentAnswer: trimmed,
      correct,
      explanation: question.explanation,
      language: quiz.language,
    });
  } catch (error) {
    // The judgment is still real; omit feedback if the coaching sentence fails.
    console.error(
      "[open-answer] feedback generation failed:",
      error instanceof Error ? error.message : error
    );
  }

  return {
    questionIndex,
    needsRetry: false,
    correct,
    confidence,
    feedback,
    explanation: question.explanation,
    message: null,
  };
}
