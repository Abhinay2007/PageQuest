import type { QuizQuestion } from "@/lib/sarvam/quiz-parse";

export interface QuizFeedbackItem {
  index: number;
  selectedIndex: number | null;
  correctIndex: number;
  correct: boolean;
  explanation: string;
}

export type ScorableQuestion = Pick<QuizQuestion, "options" | "correctIndex" | "explanation">;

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
