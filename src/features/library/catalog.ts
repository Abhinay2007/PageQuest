import { BOOKS, PASSAGES, type Book } from "@/content/passages";
import type { Lang } from "@/content/languages";
import type { CustomPassageSummary } from "./server/custom-passages";

export interface PassageProgress {
  completed: boolean;
  completions: number;
  lastCompletedAt: string | null;
  quizAttempts: number;
  bestQuizScore: number | null;
  lastQuizAt: string | null;
}

export interface LibraryPassage {
  id: string;
  bookId: string;
  title: string;
  lang: Lang;
  estMinutes: number;
  paragraphCount: number;
  preview: string;
  funFact: string;
  progress: PassageProgress;
}

export interface LibraryBook extends Book {
  passages: LibraryPassage[];
  completedCount: number;
  totalCount: number;
}

export interface LibraryCustomPassage extends CustomPassageSummary {
  progress: PassageProgress;
}

export interface LibraryTotals {
  books: number;
  curatedPassages: number;
  curatedCompleted: number;
  customPassages: number;
  customCompleted: number;
}

export interface LibraryCatalog {
  books: LibraryBook[];
  customPassages: LibraryCustomPassage[];
  totals: LibraryTotals;
}

export interface CompletionInput {
  passage_id: string;
  completions: number | string;
  last_completed_at: string;
}

export interface AttemptInput {
  passage_id: string;
  score: number | string | null;
  completed_at: string | null;
}

export function createEmptyProgress(): PassageProgress {
  return {
    completed: false,
    completions: 0,
    lastCompletedAt: null,
    quizAttempts: 0,
    bestQuizScore: null,
    lastQuizAt: null,
  };
}

function progressFor(index: Map<string, PassageProgress>, passageId: string): PassageProgress {
  const stored = index.get(passageId);
  return stored ? { ...stored } : createEmptyProgress();
}

export function buildProgressIndex(
  completions: readonly CompletionInput[],
  attempts: readonly AttemptInput[]
): Map<string, PassageProgress> {
  const index = new Map<string, PassageProgress>();
  const ensure = (passageId: string): PassageProgress => {
    let progress = index.get(passageId);
    if (!progress) {
      progress = createEmptyProgress();
      index.set(passageId, progress);
    }
    return progress;
  };

  for (const row of completions) {
    const progress = ensure(row.passage_id);
    const count = Number(row.completions);
    progress.completed = true;
    progress.completions = Number.isFinite(count) && count > 0 ? Math.trunc(count) : 1;
    progress.lastCompletedAt = row.last_completed_at;
  }

  for (const row of attempts) {
    const progress = ensure(row.passage_id);
    progress.quizAttempts += 1;
    const score = row.score === null ? null : Number(row.score);
    if (score !== null && Number.isFinite(score)) {
      progress.bestQuizScore =
        progress.bestQuizScore === null ? score : Math.max(progress.bestQuizScore, score);
    }
    if (
      typeof row.completed_at === "string" &&
      (progress.lastQuizAt === null || row.completed_at > progress.lastQuizAt)
    ) {
      progress.lastQuizAt = row.completed_at;
    }
  }

  return index;
}

export function buildLibraryCatalog(input: {
  completions: readonly CompletionInput[];
  attempts: readonly AttemptInput[];
  customPassages: readonly CustomPassageSummary[];
}): LibraryCatalog {
  const index = buildProgressIndex(input.completions, input.attempts);

  const books: LibraryBook[] = BOOKS.map((book) => {
    const passages: LibraryPassage[] = PASSAGES.filter((passage) => passage.bookId === book.id).map(
      (passage) => ({
        id: passage.id,
        bookId: passage.bookId,
        title: passage.title,
        lang: passage.lang,
        estMinutes: passage.estMinutes,
        paragraphCount: passage.paragraphs.length,
        preview: passage.paragraphs[0]?.slice(0, 140) ?? "",
        funFact: passage.funFact,
        progress: progressFor(index, passage.id),
      })
    );
    return {
      ...book,
      passages,
      completedCount: passages.filter((passage) => passage.progress.completed).length,
      totalCount: passages.length,
    };
  });

  const customPassages: LibraryCustomPassage[] = input.customPassages.map((custom) => ({
    ...custom,
    progress: progressFor(index, custom.id),
  }));

  const curatedPassages = books.reduce((sum, book) => sum + book.totalCount, 0);
  const curatedCompleted = books.reduce((sum, book) => sum + book.completedCount, 0);

  return {
    books,
    customPassages,
    totals: {
      books: books.length,
      curatedPassages,
      curatedCompleted,
      customPassages: customPassages.length,
      customCompleted: customPassages.filter((custom) => custom.progress.completed).length,
    },
  };
}
