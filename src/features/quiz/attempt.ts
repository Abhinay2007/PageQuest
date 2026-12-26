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
}

export interface StoredAttemptResponses {
  answers?: (number | null)[];
  feedback?: QuizFeedbackItem[];
  openAnswers?: Record<string, StoredOpenAnswer>;
  voiceAnswers?: Record<string, StoredVoiceAnswer>;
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
