import { describe, expect, it } from "vitest";
import { parseQuizContent } from "./quiz-parse";

function makeQuestion(text: string, correctIndex = 0) {
  return {
    question: `${text} — passage ke hisaab se sahi jawab kya hai?`,
    options: ["Option A", "Option B", "Option C", "Option D"],
    correctIndex,
    explanation: "Passage me yahi baat likhi hai.",
    rubric: "Student ko yahi mukhya baat batani hogi.",
  };
}

const q1 = makeQuestion("Pehla sawal");
const q2 = makeQuestion("Doosra sawal", 1);
const q3 = makeQuestion("Teesra sawal", 2);

describe("parseQuizContent", () => {
  it("accepts a standard questions array", () => {
    const result = parseQuizContent(JSON.stringify({ questions: [q1, q2, q3] }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.quiz.questions).toHaveLength(3);
    expect(result.quiz.questions.map((q) => q.correctIndex)).toEqual([0, 1, 2]);
  });

  it("flattens 105B's nested question_2/question_3 shape in order", () => {
    const nested = {
      questions: [
        {
          ...q1,
          question_2: q2,
          question_3: q3,
        },
      ],
    };
    const result = parseQuizContent(JSON.stringify(nested));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.quiz.questions).toHaveLength(3);
    expect(result.quiz.questions.map((q) => q.question.slice(0, 12))).toEqual([
      q1.question.slice(0, 12),
      q2.question.slice(0, 12),
      q3.question.slice(0, 12),
    ]);
    expect(result.quiz.questions.map((q) => q.correctIndex)).toEqual([0, 1, 2]);
  });

  it("accepts questions given as a numbered object", () => {
    const keyed = {
      questions: {
        question_3: q3,
        question_1: q1,
        question_2: q2,
      },
    };
    const result = parseQuizContent(JSON.stringify(keyed));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.quiz.questions.map((q) => q.correctIndex)).toEqual([0, 1, 2]);
  });

  it("tolerates markdown fences and surrounding prose", () => {
    const result = parseQuizContent(
      `Here is your quiz:\n\`\`\`json\n${JSON.stringify({ questions: [q1, q2, q3] })}\n\`\`\`\nGood luck!`
    );
    expect(result.ok).toBe(true);
  });

  it("rejects duplicate options (case-insensitive)", () => {
    const duplicate = {
      ...q1,
      options: ["Option A", "option a", "Option C", "Option D"],
    };
    const result = parseQuizContent(JSON.stringify({ questions: [duplicate, q2, q3] }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain("distinct");
  });

  it("rejects wrong question count", () => {
    const result = parseQuizContent(JSON.stringify({ questions: [q1, q2] }));
    expect(result.ok).toBe(false);
  });

  it("rejects an out-of-range correctIndex", () => {
    const result = parseQuizContent(
      JSON.stringify({ questions: [{ ...q1, correctIndex: 4 }, q2, q3] })
    );
    expect(result.ok).toBe(false);
  });

  it("reports invalid JSON instead of throwing", () => {
    const result = parseQuizContent("{not valid json}");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.length).toBeGreaterThan(0);
  });

  it("reports output without a JSON object", () => {
    const result = parseQuizContent("Sorry, I cannot make a quiz.");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain("JSON object");
  });
});
