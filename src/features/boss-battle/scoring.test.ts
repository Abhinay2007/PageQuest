import { describe, expect, it } from "vitest";
import { scoreChoiceAnswers } from "./scoring";

const questions = [
  { options: ["A1", "A2", "A3", "A4"], correctIndex: 0, explanation: "Because A1." },
  { options: ["B1", "B2", "B3", "B4"], correctIndex: 2, explanation: "Because B3." },
  { options: ["C1", "C2", "C3", "C4"], correctIndex: 1, explanation: "Because C2." },
];

describe("scoreChoiceAnswers", () => {
  it("scores each answer against the stored key", () => {
    const { feedback, score } = scoreChoiceAnswers(questions, [0, 0, 1]);
    expect(score).toBe(2);
    expect(feedback).toEqual([
      { index: 0, selectedIndex: 0, correctIndex: 0, correct: true, explanation: "Because A1." },
      { index: 1, selectedIndex: 0, correctIndex: 2, correct: false, explanation: "Because B3." },
      { index: 2, selectedIndex: 1, correctIndex: 1, correct: true, explanation: "Because C2." },
    ]);
  });

  it("accepts the fourth option (index 3)", () => {
    const { score, feedback } = scoreChoiceAnswers(
      [{ options: ["A", "B", "C", "D"], correctIndex: 3, explanation: "D." }],
      [3]
    );
    expect(score).toBe(1);
    expect(feedback[0].selectedIndex).toBe(3);
  });

  it("throws when an answer index is out of range", () => {
    expect(() => scoreChoiceAnswers(questions, [0, 4, 1])).toThrow(RangeError);
    expect(() => scoreChoiceAnswers(questions, [-1, 0, 1])).toThrow(RangeError);
  });

  it("throws when the answer count does not match", () => {
    expect(() => scoreChoiceAnswers(questions, [0, 1])).toThrow(RangeError);
  });
});
