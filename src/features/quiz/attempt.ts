import type { QuizQuestion } from "@/lib/sarvam/quiz-parse";

export interface QuizFeedbackItem {
  index: number;
  selectedIndex: number | null;
  correctIndex: number;
  correct: boolean;
  explanation: string;
}

export type ScorableQuestion = Pick<QuizQuestion, "options" | "correctIndex" | "explanation">;

export interface StoredOpenAnswer {
  answer: string;
  correct: boolean;
  confidence: number;
}

export interface StoredVoiceAnswer {
  transcript: string;
  matchedIndex: number;
  correct: boolean;
  confidence: number;
  correctProbability?: number;
}

export interface StoredAttemptResponses {
  answers?: (number | null)[];
  feedback?: QuizFeedbackItem[];
  openAnswers?: Record<string, StoredOpenAnswer>;
  voiceAnswers?: Record<string, StoredVoiceAnswer>;
  /** Server-recorded result of the quiz XP grant for this attempt. */
  xpAlreadyAwardedToday?: boolean;
}

/** Voice answers below this Prism choice-confidence ask the student to try again. */
export const PRISM_MIN_VOICE_CONFIDENCE = 0.55;
/** Open answers need a confident yes/no; the uncertain middle asks for more detail. */
export const OPEN_ANSWER_HIGH_CONFIDENCE = 0.7;
export const OPEN_ANSWER_LOW_CONFIDENCE = 0.3;

/** True when a question already has a locked open/voice verdict. */
export function hasFinalFreeAnswer(responses: unknown, questionIndex: number): boolean {
  const current = (responses ?? {}) as StoredAttemptResponses;
  const key = String(questionIndex);
  return Boolean(current.openAnswers?.[key] || current.voiceAnswers?.[key]);
}

export interface VoiceVerdictInput {
  matchedIndex: number;
  correctIndex: number;
  pickConfidence: number;
  correctProbability: number;
}

export interface VoiceVerdict {
  needsRetry: boolean;
  matchedIndex: number | null;
  correct: boolean | null;
}

/**
 * Decide a spoken answer using both Prism outputs:
 * low choice confidence asks for a retry; otherwise Prism's `noul` probability
 * is authoritative, falling back to the matched option only in the uncertain band.
 */
export function resolveVoiceAnswer(input: VoiceVerdictInput): VoiceVerdict {
  if (input.pickConfidence < PRISM_MIN_VOICE_CONFIDENCE) {
    return { needsRetry: true, matchedIndex: null, correct: null };
  }
  let correct: boolean;
  if (input.correctProbability >= OPEN_ANSWER_HIGH_CONFIDENCE) {
    correct = true;
  } else if (input.correctProbability <= OPEN_ANSWER_LOW_CONFIDENCE) {
    correct = false;
  } else {
    correct = input.matchedIndex === input.correctIndex;
  }
  return { needsRetry: false, matchedIndex: input.matchedIndex, correct };
}

/**
 * Score multiple-choice answers against stored questions.
 * Throws RangeError if the answer list is incomplete or an option index is out of bounds.
 */
export function scoreChoiceAnswers(
  questions: ScorableQuestion[],
  answers: number[]
): { feedback: QuizFeedbackItem[]; score: number } {
  if (answers.length !== questions.length) {
    throw new RangeError(`Expected ${questions.length} answers, got ${answers.length}`);
  }
  const feedback = questions.map((question, index) => {
    const selectedIndex = answers[index];
    if (
      !Number.isInteger(selectedIndex) ||
      selectedIndex < 0 ||
      selectedIndex >= question.options.length
    ) {
      throw new RangeError(`Invalid option index for question ${index}`);
    }
    return {
      index,
      selectedIndex,
      correctIndex: question.correctIndex,
      correct: selectedIndex === question.correctIndex,
      explanation: question.explanation,
    };
  });
  return { feedback, score: feedback.filter((item) => item.correct).length };
}

export class AttemptResponseError extends Error {
  readonly reason: "invalid" | "missing";
  readonly questionIndex: number;

  constructor(reason: "invalid" | "missing", questionIndex: number, message: string) {
    super(message);
    this.name = "AttemptResponseError";
    this.reason = reason;
    this.questionIndex = questionIndex;
  }
}

/**
 * Score a mixed-mode quiz attempt. A non-null answer is an MCQ option index;
 * a null answer must have a persisted voice or open answer for that question.
 */
export function scoreAttemptResponses(
  questions: ScorableQuestion[],
  answers: (number | null)[],
  responses: Pick<StoredAttemptResponses, "openAnswers" | "voiceAnswers"> = {}
): { feedback: QuizFeedbackItem[]; score: number } {
  if (answers.length !== questions.length) {
    throw new RangeError(`Expected ${questions.length} answers, got ${answers.length}`);
  }
  const openAnswers = responses.openAnswers ?? {};
  const voiceAnswers = responses.voiceAnswers ?? {};

  const feedback = questions.map((question, index): QuizFeedbackItem => {
    const selected = answers[index];
    if (selected !== null) {
      if (
        !Number.isInteger(selected) ||
        selected < 0 ||
        selected >= question.options.length
      ) {
        throw new AttemptResponseError(
          "invalid",
          index,
          `Invalid option index for question ${index}`
        );
      }
      return {
        index,
        selectedIndex: selected,
        correctIndex: question.correctIndex,
        correct: selected === question.correctIndex,
        explanation: question.explanation,
      };
    }

    const key = String(index);
    const freeAnswer = openAnswers[key] ?? voiceAnswers[key];
    if (!freeAnswer) {
      throw new AttemptResponseError("missing", index, `Missing answer for question ${index}`);
    }
    return {
      index,
      selectedIndex: null,
      correctIndex: question.correctIndex,
      correct: Boolean(freeAnswer.correct),
      explanation: question.explanation,
    };
  });

  return { feedback, score: feedback.filter((item) => item.correct).length };
}
