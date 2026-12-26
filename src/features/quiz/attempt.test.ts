import { describe, expect, it } from "vitest";
import {
  AttemptResponseError,
  OPEN_ANSWER_HIGH_CONFIDENCE,
  OPEN_ANSWER_LOW_CONFIDENCE,
  PRISM_MIN_VOICE_CONFIDENCE,
  hasFinalFreeAnswer,
  resolveVoiceAnswer,
  scoreAttemptResponses,
  type ScorableQuestion,
} from "./attempt";

const questions: ScorableQuestion[] = [
  { options: ["A1", "A2", "A3", "A4"], correctIndex: 0, explanation: "Because A1." },
  { options: ["B1", "B2", "B3", "B4"], correctIndex: 2, explanation: "Because B3." },
  { options: ["C1", "C2", "C3", "C4"], correctIndex: 1, explanation: "Because C2." },
];

describe("scoreAttemptResponses", () => {
  it("scores an all-MCQ attempt", () => {
    const { score, feedback } = scoreAttemptResponses(questions, [0, 0, 1]);
    expect(score).toBe(2);
    expect(feedback.every((item) => item.selectedIndex !== null)).toBe(true);
  });

  it("scores persisted open answers for null slots", () => {
    const { score, feedback } = scoreAttemptResponses(questions, [0, null, null], {
      openAnswers: {
        "1": { answer: "B3", correct: true, confidence: 0.9 },
        "2": { answer: "wrong", correct: false, confidence: 0.8 },
      },
    });
    expect(score).toBe(2);
    expect(feedback[1]).toMatchObject({ selectedIndex: null, correct: true, correctIndex: 2 });
    expect(feedback[2]).toMatchObject({ selectedIndex: null, correct: false });
  });

  it("scores persisted voice answers for null slots", () => {
    const { score, feedback } = scoreAttemptResponses(questions, [null, null, 1], {
      voiceAnswers: {
        "0": { transcript: "A1", matchedIndex: 0, correct: true, confidence: 0.8 },
        "1": { transcript: "B2", matchedIndex: 1, correct: false, confidence: 0.7 },
      },
    });
    expect(score).toBe(2);
    expect(feedback[0]).toMatchObject({ selectedIndex: null, correct: true });
    expect(feedback[1]).toMatchObject({ selectedIndex: null, correct: false });
  });

  it("prefers an open answer when both records exist", () => {
    const { feedback } = scoreAttemptResponses(questions, [null, 0, 1], {
      openAnswers: { "0": { answer: "A1", correct: true, confidence: 0.9 } },
      voiceAnswers: { "0": { transcript: "wrong", matchedIndex: 1, correct: false, confidence: 0.6 } },
    });
    expect(feedback[0].correct).toBe(true);
  });

  it("throws for a missing free answer", () => {
    try {
      scoreAttemptResponses(questions, [0, null, 1]);
      expect.unreachable("expected AttemptResponseError");
    } catch (error) {
      expect(error).toBeInstanceOf(AttemptResponseError);
      expect((error as AttemptResponseError).reason).toBe("missing");
      expect((error as AttemptResponseError).questionIndex).toBe(1);
    }
  });

  it("throws for an invalid option index", () => {
    expect(() => scoreAttemptResponses(questions, [0, 4, 1])).toThrow(AttemptResponseError);
    try {
      scoreAttemptResponses(questions, [-1, 0, 1]);
      expect.unreachable("expected AttemptResponseError");
    } catch (error) {
      expect((error as AttemptResponseError).reason).toBe("invalid");
    }
  });

  it("throws when the answer count does not match", () => {
    expect(() => scoreAttemptResponses(questions, [0, 1])).toThrow(RangeError);
  });
});

describe("voice answer verdict", () => {
  it("asks for a retry when Prism pick confidence is below the threshold", () => {
    expect(resolveVoiceAnswer({
      matchedIndex: 0,
      correctIndex: 0,
      pickConfidence: PRISM_MIN_VOICE_CONFIDENCE - 0.01,
      correctProbability: 0.95,
    })).toEqual({ needsRetry: true, matchedIndex: null, correct: null });
  });

  it("uses high Prism probability even when the picked option differs", () => {
    expect(resolveVoiceAnswer({
      matchedIndex: 2,
      correctIndex: 0,
      pickConfidence: PRISM_MIN_VOICE_CONFIDENCE,
      correctProbability: OPEN_ANSWER_HIGH_CONFIDENCE,
    })).toEqual({ needsRetry: false, matchedIndex: 2, correct: true });
  });

  it("uses low Prism probability even when the picked option matches", () => {
    expect(resolveVoiceAnswer({
      matchedIndex: 1,
      correctIndex: 1,
      pickConfidence: 0.9,
      correctProbability: OPEN_ANSWER_LOW_CONFIDENCE,
    })).toEqual({ needsRetry: false, matchedIndex: 1, correct: false });
  });

  it("falls back to the matched option in the uncertain band", () => {
    expect(resolveVoiceAnswer({
      matchedIndex: 1,
      correctIndex: 1,
      pickConfidence: 0.9,
      correctProbability: 0.5,
    })).toEqual({ needsRetry: false, matchedIndex: 1, correct: true });
    expect(resolveVoiceAnswer({
      matchedIndex: 0,
      correctIndex: 2,
      pickConfidence: 0.9,
      correctProbability: 0.5,
    })).toEqual({ needsRetry: false, matchedIndex: 0, correct: false });
  });

  it("detects already-persisted open or voice verdicts", () => {
    expect(hasFinalFreeAnswer({}, 0)).toBe(false);
    expect(hasFinalFreeAnswer({ openAnswers: { "1": { answer: "x", correct: true, confidence: 0.8 } } }, 1)).toBe(true);
    expect(hasFinalFreeAnswer({ voiceAnswers: { "2": { transcript: "x", matchedIndex: 0, correct: false, confidence: 0.6 } } }, 2)).toBe(true);
    expect(hasFinalFreeAnswer({ openAnswers: { "1": { answer: "x", correct: true, confidence: 0.8 } } }, 0)).toBe(false);
  });
});
