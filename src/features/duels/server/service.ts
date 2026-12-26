import "server-only";
import { randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lang } from "@/content/passages";
import { ApiError } from "@/lib/api/errors";
import { dayKeyAt, quizXpAward, QUIZ_QUESTION_COUNT, weekKeyAt } from "@/lib/game";
import { isUniqueViolation, throwDbError } from "@/lib/supabase/errors";
import { isUuid } from "@/lib/utils/uuid";
import type { ChallengeRow, ProfileRow, QuizAttemptRow } from "@/types/database";
import type { QuizQuestion } from "@/lib/sarvam/quiz-parse";
import {
  scoreChoiceAnswers,
  type QuizFeedbackItem,
  type StoredAttemptResponses,
} from "@/features/quiz/attempt";
import {
  toPublicQuestions,
  type PublicQuizQuestion,
} from "@/features/quiz/questions";
import { loadQuizRow } from "@/features/quiz/server/quiz-bank";
import { getProgressSummary, type ProgressSummary } from "@/features/progress/server/service";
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
  const loaded = await loadQuizRow(supabase, quizId);
  if (!loaded) {
    throw new ApiError(500, "QUIZ_MISSING", "Is challenge ka quiz ab available nahi hai.");
  }
  if (!loaded.questions) {
    throw new ApiError(500, "QUIZ_INVALID", "Is challenge ka quiz ab available nahi hai.");
  }
  return loaded.questions;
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
  profile: ProfileRow,
  input: { attemptId: string },
  now: Date = new Date()
): Promise<CreateChallengeResult> {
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
  const [, passage] = await Promise.all([
    loadQuizQuestions(supabase, attempt.quiz_id),
    resolvePassageForUser(supabase, userId, attempt.passage_id),
  ]);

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
  viewerId: string | null,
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

  const viewerRole: ChallengeViewerRole =
    viewerId === null
      ? "guest"
      : viewerId === challenge.creator_id
        ? "creator"
        : challenge.invitee_id === viewerId
          ? "invitee"
          : "guest";
  // Anonymous link previews can see the challenge card/passage, but only a
  // signed-in player can start the quiz and submit.
  const canPlay = viewerId !== null && status === "open" && viewerRole !== "creator";
  const inviteeId = challenge.invitee_id;
  const inviteeScore = challenge.invitee_score;

  const [creatorProfile, inviteeProfile, passage, loadedQuestions] = await Promise.all([
    loadPersonProfile(supabase, challenge.creator_id),
    inviteeId && inviteeScore !== null
      ? loadPersonProfile(supabase, inviteeId)
      : Promise.resolve(null),
    resolvePassageForChallenge(supabase, challenge.passage_id),
    canPlay ? loadQuizQuestions(supabase, challenge.quiz_id) : Promise.resolve(null),
  ]);

  if (!creatorProfile) {
    throw new ApiError(404, "CHALLENGE_NOT_FOUND", "Yeh challenge nahi mila.");
  }

  const invitee: ChallengePerson | null =
    inviteeId && inviteeScore !== null && inviteeProfile
      ? { ...inviteeProfile, score: Number(inviteeScore) }
      : null;

  const questions: PublicQuizQuestion[] | null = loadedQuestions
    ? toPublicQuestions(loadedQuestions)
    : null;

  let outcome: DuelOutcome | null = null;
  if (status === "completed" && inviteeScore !== null) {
    if (viewerRole === "creator") {
      outcome = duelOutcome(challenge.creator_score, Number(inviteeScore));
    } else if (viewerRole === "invitee") {
      outcome = duelOutcome(Number(inviteeScore), challenge.creator_score);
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

interface RepeatSubmitOverride {
  responses?: unknown;
  xpAwarded?: number;
  xpAlreadyAwardedToday?: boolean;
}

async function loadChallengeAttempt(
  supabase: SupabaseClient,
  userId: string,
  challenge: ChallengeRow
): Promise<QuizAttemptRow | null> {
  if (challenge.invitee_attempt_id) {
    const { data, error } = await supabase
      .from("quiz_attempts")
      .select("*")
      .eq("id", challenge.invitee_attempt_id)
      .eq("user_id", userId)
      .maybeSingle();
    throwDbError(error, "load challenge attempt");
    return (data as QuizAttemptRow | null) ?? null;
  }

  // Legacy challenge rows created before invitee_attempt_id was recorded.
  const { data, error } = await supabase
    .from("quiz_attempts")
    .select("*")
    .eq("user_id", userId)
    .eq("quiz_id", challenge.quiz_id)
    .eq("passage_id", challenge.passage_id)
    .eq("status", "completed")
    .order("completed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  throwDbError(error, "load legacy challenge attempt");
  return (data as QuizAttemptRow | null) ?? null;
}

async function buildRepeatSubmitResult(
  supabase: SupabaseClient,
  userId: string,
  profile: PersonProfile,
  challenge: ChallengeRow,
  questions: QuizQuestion[],
  fallbackAnswers: number[],
  now: Date,
  override: RepeatSubmitOverride = {}
): Promise<SubmitChallengeResult> {
  const attempt =
    override.responses === undefined
      ? await loadChallengeAttempt(supabase, userId, challenge)
      : null;

  const stored = (override.responses ?? attempt?.responses ?? {}) as StoredAttemptResponses;
  const storedAnswers = Array.isArray(stored.answers)
    ? stored.answers.filter((value): value is number => typeof value === "number")
    : [];
  const answers =
    storedAnswers.length === questions.length ? storedAnswers : fallbackAnswers;
  const feedback =
    Array.isArray(stored.feedback) && stored.feedback.length === questions.length
      ? stored.feedback
      : scoreChoiceAnswers(questions, answers).feedback;

  const score = Number(challenge.invitee_score ?? attempt?.score ?? 0);
  const creatorProfile = await loadPersonProfile(supabase, challenge.creator_id);
  if (!creatorProfile) {
    throw new ApiError(404, "CHALLENGE_NOT_FOUND", "Yeh challenge nahi mila.");
  }

  const xpAwarded = override.xpAwarded ?? Number(attempt?.xp_awarded ?? 0);
  const xpAlreadyAwardedToday =
    override.xpAlreadyAwardedToday ??
    (typeof stored.xpAlreadyAwardedToday === "boolean"
      ? stored.xpAlreadyAwardedToday
      : score > 0 && xpAwarded === 0);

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
    xpAwarded,
    xpAlreadyAwardedToday,
    alreadySubmitted: true,
    progress: await getProgressSummary(supabase, userId, now),
  };
}

/** Invitee answers the creator's quiz; first valid submission claims the challenge. */
export async function submitChallenge(
  supabase: SupabaseClient,
  userId: string,
  profile: ProfileRow,
  rawCode: string,
  answers: number[],
  now: Date = new Date()
): Promise<SubmitChallengeResult> {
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
  const dayKey = dayKeyAt(now);
  const weekKey = weekKeyAt(now);

  // Claim the challenge, save the invitee's attempt and award once-per-day
  // quiz XP atomically. Concurrent submits cannot both claim the slot or
  // double-award XP.
  const { data: submittedData, error: submitError } = await supabase.rpc(
    "submit_challenge_attempt",
    {
      p_code: code,
      p_user_id: userId,
      p_answers: answers,
      p_feedback: feedback,
      p_score: score,
      p_xp_points: quizXpAward(score),
      p_day_key: dayKey,
      p_week_key: weekKey,
      p_now: now.toISOString(),
    }
  );
  throwDbError(submitError, "submit challenge attempt");

  const submitted = (Array.isArray(submittedData) ? submittedData[0] : submittedData) as
    | {
        outcome?: string;
        attempt_id?: string | null;
        xp_awarded?: number | string | null;
        xp_already_awarded_today?: boolean | null;
        responses?: unknown;
      }
    | undefined;
  if (!submitted?.outcome) {
    throw new ApiError(500, "DATABASE_ERROR", "Challenge save nahi ho paya.");
  }

  if (submitted.outcome === "not_found") {
    throw new ApiError(404, "CHALLENGE_NOT_FOUND", "Yeh challenge nahi mila.");
  }
  if (submitted.outcome === "self") {
    throw new ApiError(403, "SELF_CHALLENGE", "Apni hi challenge me nahi khel sakte — dost ko link bhejo.");
  }
  if (submitted.outcome === "taken") {
    throw new ApiError(409, "CHALLENGE_TAKEN", "Yeh challenge kisi aur dost ne pehle hi poora kar liya.");
  }
  if (submitted.outcome === "expired") {
    throw new ApiError(410, "CHALLENGE_EXPIRED", "Yeh challenge expire ho chuka hai — naya challenge banao.");
  }

  if (submitted.outcome === "already") {
    const { challenge: latest } = await loadChallengeByCode(supabase, code);
    return buildRepeatSubmitResult(
      supabase,
      userId,
      viewerProfile,
      latest,
      questions,
      answers,
      now,
      {
        responses: submitted.responses,
        xpAwarded: Number(submitted.xp_awarded ?? 0),
        xpAlreadyAwardedToday: Boolean(submitted.xp_already_awarded_today),
      }
    );
  }

  if (submitted.outcome !== "created") {
    throw new ApiError(500, "DATABASE_ERROR", "Challenge save nahi ho paya.");
  }

  const creatorProfile = await loadPersonProfile(supabase, challenge.creator_id);
  if (!creatorProfile) {
    throw new ApiError(404, "CHALLENGE_NOT_FOUND", "Yeh challenge nahi mila.");
  }

  const savedResponses = (submitted.responses ?? { answers, feedback }) as StoredAttemptResponses;
  const savedAnswers = Array.isArray(savedResponses.answers)
    ? savedResponses.answers.filter((value): value is number => typeof value === "number")
    : answers;

  return {
    code,
    passageId: challenge.passage_id,
    creator: { ...creatorProfile, score: Number(challenge.creator_score) },
    invitee: { ...viewerProfile, score },
    outcome: duelOutcome(score, Number(challenge.creator_score)),
    score,
    totalQuestions: QUIZ_QUESTION_COUNT,
    perfect: score === QUIZ_QUESTION_COUNT,
    answers: savedAnswers,
    feedback,
    xpAwarded: Number(submitted.xp_awarded ?? 0),
    xpAlreadyAwardedToday: Boolean(submitted.xp_already_awarded_today),
    alreadySubmitted: false,
    progress: await getProgressSummary(supabase, userId, now),
  };
}
