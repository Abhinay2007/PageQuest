import "server-only";
import { randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lang } from "@/content/passages";
import { ApiError } from "@/lib/api/errors";
import { dayKeyAt, QUIZ_QUESTION_COUNT, quizXpAward, weekKeyAt } from "@/lib/game";
import { isUniqueViolation, throwDbError } from "@/lib/supabase/errors";
import { isUuid } from "@/lib/utils/uuid";
import type { ChallengeRow, QuizAttemptRow, QuizBankRow } from "@/types/database";
import type { QuizQuestion } from "@/lib/sarvam/quiz-parse";
import { scoreChoiceAnswers, type QuizFeedbackItem } from "@/features/boss-battle/scoring";
import {
  parseStoredQuestions,
  type PublicQuizQuestion,
  type StoredAttemptResponses,
} from "@/features/boss-battle/server/service";
import { requireProfile } from "@/features/profile/server/store";
import {
  awardXp,
  getProgressSummary,
  type ProgressSummary,
} from "@/features/progress/server/service";
import {
  resolvePassageForChallenge,
  resolvePassageForUser,
} from "@/features/reading/server/passages";
import { duelOutcome, type DuelOutcome } from "@/features/duels/outcome";

export const CHALLENGE_CODE_LENGTH = 6;
export const CHALLENGE_TTL_DAYS = 7;
const CHALLENGE_CODE_REGEX = /^[A-Z0-9]{6,10}$/;
/** Avoids visually ambiguous characters (0/O, 1/I/L). */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateChallengeCode(): string {
  let code = "";
  for (let i = 0; i < CHALLENGE_CODE_LENGTH; i++) {
    code += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
  }
  return code;
}

function normalizeChallengeCode(rawCode: string): string {
  return rawCode.trim().toUpperCase();
}

interface PersonProfile {
  displayName: string;
  avatar: string;
}

async function loadPersonProfile(
  supabase: SupabaseClient,
  userId: string
): Promise<PersonProfile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("display_name, avatar")
    .eq("id", userId)
    .maybeSingle();
  throwDbError(error, "load challenge profile");
  if (!data) return null;
  return {
    displayName: data.display_name as string,
    avatar: data.avatar as string,
  };
}

async function loadChallengeByCode(
  supabase: SupabaseClient,
  rawCode: string
): Promise<{ code: string; challenge: ChallengeRow }> {
  const code = normalizeChallengeCode(rawCode);
  if (!CHALLENGE_CODE_REGEX.test(code)) {
    throw new ApiError(404, "CHALLENGE_NOT_FOUND", "Yeh challenge nahi mila.");
  }
  const { data, error } = await supabase
    .from("challenges")
    .select("*")
    .eq("code", code)
    .maybeSingle();
  throwDbError(error, "load challenge");
  if (!data) {
    throw new ApiError(404, "CHALLENGE_NOT_FOUND", "Yeh challenge nahi mila.");
  }
  return { code, challenge: data as ChallengeRow };
}

async function loadQuizQuestions(
  supabase: SupabaseClient,
  quizId: string
): Promise<QuizQuestion[]> {
  const { data, error } = await supabase
    .from("quiz_bank")
    .select("*")
    .eq("id", quizId)
    .maybeSingle();
  throwDbError(error, "load challenge quiz");
  if (!data) {
    throw new ApiError(500, "QUIZ_MISSING", "Is challenge ka quiz ab available nahi hai.");
  }
  const questions = parseStoredQuestions((data as QuizBankRow).questions);
  if (!questions) {
    throw new ApiError(500, "QUIZ_INVALID", "Is challenge ka quiz ab available nahi hai.");
  }
  return questions;
}

function toPublicQuestions(questions: QuizQuestion[]): PublicQuizQuestion[] {
  return questions.map((question, index) => ({
    index,
    question: question.question,
    options: question.options,
  }));
}

export interface CreateChallengeResult {
  code: string;
  path: string;
  expiresAt: string;
  createdAt: string;
  passageId: string;
  passageTitle: string;
  creatorScore: number;
  creator: PersonProfile;
}

/** Create a real 7-day challenge link from one of the creator's completed quiz attempts. */
export async function createChallenge(
  supabase: SupabaseClient,
  userId: string,
  input: { attemptId: string },
  now: Date = new Date()
): Promise<CreateChallengeResult> {
  const profile = await requireProfile(supabase, userId);

  if (!isUuid(input.attemptId)) {
    throw new ApiError(404, "ATTEMPT_NOT_FOUND", "Yeh quiz attempt nahi mila.");
  }
  const { data: attemptData, error: attemptError } = await supabase
    .from("quiz_attempts")
    .select("*")
    .eq("id", input.attemptId)
    .eq("user_id", userId)
    .maybeSingle();
  throwDbError(attemptError, "load attempt for challenge");
  if (!attemptData) {
    throw new ApiError(404, "ATTEMPT_NOT_FOUND", "Yeh quiz attempt nahi mila.");
  }
  const attempt = attemptData as QuizAttemptRow;
  if (attempt.status !== "completed" || attempt.score === null) {
    throw new ApiError(409, "ATTEMPT_NOT_COMPLETED", "Pehle quiz poora karo, phir challenge banao.");
  }

  // The quiz must still be valid; the passage must still exist for the invitee to read.
  await loadQuizQuestions(supabase, attempt.quiz_id);
  const passage = await resolvePassageForUser(supabase, userId, attempt.passage_id);

  const creatorScore = Number(attempt.score);
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + CHALLENGE_TTL_DAYS * 86_400_000).toISOString();

  for (let tryIndex = 0; tryIndex < 6; tryIndex++) {
    const code = generateChallengeCode();
    const { error: insertError } = await supabase.from("challenges").insert({
      code,
      creator_id: userId,
      quiz_id: attempt.quiz_id,
      passage_id: attempt.passage_id,
      creator_score: creatorScore,
      expires_at: expiresAt,
      created_at: createdAt,
    });
    if (!insertError) {
      return {
        code,
        path: `/challenge/${code}`,
        expiresAt,
        createdAt,
        passageId: passage.id,
        passageTitle: passage.title,
        creatorScore,
        creator: { displayName: profile.display_name, avatar: profile.avatar },
      };
    }
    if (!isUniqueViolation(insertError)) {
      throwDbError(insertError, "create challenge");
    }
  }

  throw new ApiError(500, "CODE_GENERATION_FAILED", "Challenge code abhi nahi ban paya — phir try karo.");
}

export type ChallengeStatus = "open" | "completed" | "expired";
export type ChallengeViewerRole = "creator" | "invitee" | "guest";

export interface ChallengePerson {
  displayName: string;
  avatar: string;
  score: number;
}

export interface ChallengePayload {
  code: string;
  status: ChallengeStatus;
  viewerRole: ChallengeViewerRole;
  canPlay: boolean;
  outcome: DuelOutcome | null;
  expiresAt: string;
  createdAt: string;
  creator: ChallengePerson;
  invitee: ChallengePerson | null;
  passage: {
    id: string;
    title: string;
    lang: Lang;
    paragraphs: string[];
    estMinutes: number;
  };
  questions: PublicQuizQuestion[] | null;
}

/** Load a challenge for any signed-in viewer (creator, invitee or a friend opening the link). */
export async function getChallenge(
  supabase: SupabaseClient,
  viewerId: string,
  rawCode: string,
  now: Date = new Date()
): Promise<ChallengePayload> {
  const { code, challenge } = await loadChallengeByCode(supabase, rawCode);

  let status: ChallengeStatus;
  if (challenge.invitee_score !== null) {
    status = "completed";
  } else if (now.getTime() >= Date.parse(challenge.expires_at)) {
    status = "expired";
  } else {
    status = "open";
  }

  const creatorProfile = await loadPersonProfile(supabase, challenge.creator_id);
  if (!creatorProfile) {
    throw new ApiError(404, "CHALLENGE_NOT_FOUND", "Yeh challenge nahi mila.");
  }

  let invitee: ChallengePerson | null = null;
  if (challenge.invitee_id && challenge.invitee_score !== null) {
    const inviteeProfile = await loadPersonProfile(supabase, challenge.invitee_id);
    if (inviteeProfile) {
      invitee = {
        ...inviteeProfile,
        score: Number(challenge.invitee_score),
      };
    }
  }

  const passage = await resolvePassageForChallenge(supabase, challenge.passage_id);

  const viewerRole: ChallengeViewerRole =
    viewerId === challenge.creator_id
      ? "creator"
      : challenge.invitee_id === viewerId
        ? "invitee"
        : "guest";
  const canPlay = status === "open" && viewerRole !== "creator";

  let questions: PublicQuizQuestion[] | null = null;
  if (canPlay) {
    questions = toPublicQuestions(await loadQuizQuestions(supabase, challenge.quiz_id));
  }

  let outcome: DuelOutcome | null = null;
  if (status === "completed" && challenge.invitee_score !== null) {
    if (viewerRole === "creator") {
      outcome = duelOutcome(challenge.creator_score, Number(challenge.invitee_score));
    } else if (viewerRole === "invitee") {
      outcome = duelOutcome(Number(challenge.invitee_score), challenge.creator_score);
    }
  }

  return {
    code,
    status,
    viewerRole,
    canPlay,
    outcome,
    expiresAt: challenge.expires_at,
    createdAt: challenge.created_at,
    creator: {
      ...creatorProfile,
      score: Number(challenge.creator_score),
    },
    invitee,
    passage: {
      id: passage.id,
      title: passage.title,
      lang: passage.lang,
      paragraphs: passage.paragraphs,
      estMinutes: passage.estMinutes,
    },
    questions,
  };
}

export interface SubmitChallengeResult {
  code: string;
  passageId: string;
  creator: ChallengePerson;
  invitee: ChallengePerson;
  outcome: DuelOutcome;
  score: number;
  totalQuestions: number;
  perfect: boolean;
  answers: number[];
  feedback: QuizFeedbackItem[];
  xpAwarded: number;
  xpAlreadyAwardedToday: boolean;
  alreadySubmitted: boolean;
  progress: ProgressSummary;
}

async function buildRepeatSubmitResult(
  supabase: SupabaseClient,
  userId: string,
  profile: PersonProfile,
  challenge: ChallengeRow,
  questions: QuizQuestion[],
  fallbackAnswers: number[],
  now: Date
): Promise<SubmitChallengeResult> {
  const { data: attemptData, error: attemptError } = await supabase
    .from("quiz_attempts")
    .select("*")
    .eq("user_id", userId)
    .eq("quiz_id", challenge.quiz_id)
    .eq("status", "completed")
    .order("completed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  throwDbError(attemptError, "load challenge attempt");
  const attempt = attemptData as QuizAttemptRow | null;

  const stored = (attempt?.responses ?? {}) as StoredAttemptResponses;
  const storedAnswers = Array.isArray(stored.answers)
    ? stored.answers.filter((value): value is number => typeof value === "number")
    : [];
  const answers =
    storedAnswers.length === questions.length ? storedAnswers : fallbackAnswers;
  const feedback =
    Array.isArray(stored.feedback) && stored.feedback.length === questions.length
      ? stored.feedback
      : scoreChoiceAnswers(questions, answers).feedback;

  const score = Number(challenge.invitee_score ?? 0);
  const creatorProfile = await loadPersonProfile(supabase, challenge.creator_id);
  if (!creatorProfile) {
    throw new ApiError(404, "CHALLENGE_NOT_FOUND", "Yeh challenge nahi mila.");
  }

  return {
    code: challenge.code,
    passageId: challenge.passage_id,
    creator: { ...creatorProfile, score: Number(challenge.creator_score) },
    invitee: { ...profile, score },
    outcome: duelOutcome(score, Number(challenge.creator_score)),
    score,
    totalQuestions: QUIZ_QUESTION_COUNT,
    perfect: score === QUIZ_QUESTION_COUNT,
    answers,
    feedback,
    xpAwarded: Number(attempt?.xp_awarded ?? 0),
    xpAlreadyAwardedToday: false,
    alreadySubmitted: true,
    progress: await getProgressSummary(supabase, userId, now),
  };
}

/** Invitee answers the creator's quiz; first valid submission claims the challenge. */
export async function submitChallenge(
  supabase: SupabaseClient,
  userId: string,
  rawCode: string,
  answers: number[],
  now: Date = new Date()
): Promise<SubmitChallengeResult> {
  const profile = await requireProfile(supabase, userId);

  if (answers.length !== QUIZ_QUESTION_COUNT) {
    throw new ApiError(400, "INVALID_ANSWERS", "Teeno sawalon ke jawab bhejo.");
  }

  const { code, challenge } = await loadChallengeByCode(supabase, rawCode);
  if (challenge.creator_id === userId) {
    throw new ApiError(403, "SELF_CHALLENGE", "Apni hi challenge me nahi khel sakte — dost ko link bhejo.");
  }

  const questions = await loadQuizQuestions(supabase, challenge.quiz_id);
  answers.forEach((answer, index) => {
    if (
      !Number.isInteger(answer) ||
      answer < 0 ||
      answer >= (questions[index]?.options.length ?? 0)
    ) {
      throw new ApiError(400, "INVALID_ANSWERS", "Kisi jawab ka option sahi nahi hai.");
    }
  });

  const viewerProfile: PersonProfile = {
    displayName: profile.display_name,
    avatar: profile.avatar,
  };

  if (challenge.invitee_score !== null) {
    if (challenge.invitee_id === userId) {
      return buildRepeatSubmitResult(
        supabase,
        userId,
        viewerProfile,
        challenge,
        questions,
        answers,
        now
      );
    }
    throw new ApiError(409, "CHALLENGE_TAKEN", "Yeh challenge kisi aur dost ne pehle hi poora kar liya.");
  }

  if (now.getTime() >= Date.parse(challenge.expires_at)) {
    throw new ApiError(410, "CHALLENGE_EXPIRED", "Yeh challenge expire ho chuka hai — naya challenge banao.");
  }

  const { feedback, score } = scoreChoiceAnswers(questions, answers);

  // Claim the challenge atomically: only the first submitter wins the slot.
  const { data: claimedData, error: claimError } = await supabase
    .from("challenges")
    .update({ invitee_id: userId, invitee_score: score })
    .eq("code", code)
    .is("invitee_id", null)
    .is("invitee_score", null)
    .select("*")
    .maybeSingle();
  throwDbError(claimError, "claim challenge");

  if (!claimedData) {
    const { challenge: latest } = await loadChallengeByCode(supabase, code);
    if (latest.invitee_id === userId && latest.invitee_score !== null) {
      return buildRepeatSubmitResult(
        supabase,
        userId,
        viewerProfile,
        latest,
        questions,
        answers,
        now
      );
    }
    throw new ApiError(409, "CHALLENGE_TAKEN", "Yeh challenge kisi aur dost ne pehle hi poora kar liya.");
  }

  const dayKey = dayKeyAt(now);
  const weekKey = weekKeyAt(now);
  const requestedPoints = quizXpAward(score);
  const award =
    requestedPoints > 0
      ? await awardXp(supabase, {
          userId,
          kind: "quiz",
          points: requestedPoints,
          passageId: challenge.passage_id,
          dayKey,
          weekKey,
          refKey: `quiz:${challenge.passage_id}:${dayKey}`,
          metadata: { source: "challenge", code, score },
        })
      : { awarded: 0, duplicate: false };

  const responses: StoredAttemptResponses = { answers, feedback };
  const { error: insertError } = await supabase.from("quiz_attempts").insert({
    user_id: userId,
    quiz_id: challenge.quiz_id,
    passage_id: challenge.passage_id,
    status: "completed",
    responses,
    score,
    xp_awarded: award.awarded,
    started_at: now.toISOString(),
    completed_at: now.toISOString(),
  });
  throwDbError(insertError, "save challenge quiz attempt");

  const creatorProfile = await loadPersonProfile(supabase, challenge.creator_id);
  if (!creatorProfile) {
    throw new ApiError(404, "CHALLENGE_NOT_FOUND", "Yeh challenge nahi mila.");
  }

  return {
    code,
    passageId: challenge.passage_id,
    creator: { ...creatorProfile, score: Number(challenge.creator_score) },
    invitee: { ...viewerProfile, score },
    outcome: duelOutcome(score, Number(challenge.creator_score)),
    score,
    totalQuestions: QUIZ_QUESTION_COUNT,
    perfect: score === QUIZ_QUESTION_COUNT,
    answers,
    feedback,
    xpAwarded: award.awarded,
    xpAlreadyAwardedToday: award.duplicate,
    alreadySubmitted: false,
    progress: await getProgressSummary(supabase, userId, now),
  };
}
