import { QUIZ_QUESTION_COUNT } from "@/lib/game/rules";
import { quizQuestionSchema, type QuizQuestion } from "@/lib/sarvam/quiz-parse";

export interface PublicQuizQuestion {
  index: number;
  question: string;
  options: string[];
}

/** Validate the stored question array from `quiz_bank.questions`. */
export function parseStoredQuestions(value: unknown): QuizQuestion[] | null {
  if (!Array.isArray(value)) return null;
  const results: QuizQuestion[] = [];
  for (const item of value) {
    const parsed = quizQuestionSchema.safeParse(item);
    if (!parsed.success) return null;
    results.push(parsed.data);
  }
  if (results.length !== QUIZ_QUESTION_COUNT) return null;
  return results;
}

/** Strip answer key/explanation/rubric before sending questions to the client. */
export function toPublicQuestions(questions: QuizQuestion[]): PublicQuizQuestion[] {
  return questions.map((question, index) => ({
    index,
    question: question.question,
    options: question.options,
  }));
}
