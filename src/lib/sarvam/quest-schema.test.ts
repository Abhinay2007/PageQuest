import { describe, expect, it } from "vitest";
import { AiGenerationError } from "./generation";
import { parseQuestSetContent } from "./quest-schema";

const validQuests = {
  quests: [
    {
      id: "read-10",
      type: "read_minutes",
      title: "10 minute padho",
      description: "Aaj 10 minute reading ya listening karo.",
      target: 10,
    },
    {
      id: "finish-1",
      type: "finish_passage",
      title: "Ek kahani poori karo",
      description: "Aaj ek passage 'finish' mark karo.",
      target: 1,
    },
    {
      id: "quiz-3",
      type: "quiz_correct",
      title: "Quiz me 3 sahi karo",
      description: "Boss quiz me teen sahi jawab do.",
      target: 3,
    },
  ],
};

describe("parseQuestSetContent", () => {
  it("accepts 3 valid quests of different types", () => {
    const parsed = parseQuestSetContent(JSON.stringify(validQuests));
    expect(parsed.quests).toHaveLength(3);
    expect(parsed.quests.map((quest) => quest.type)).toEqual([
      "read_minutes",
      "finish_passage",
      "quiz_correct",
    ]);
  });

  it("tolerates markdown fences around the JSON", () => {
    const parsed = parseQuestSetContent(
      `\`\`\`json\n${JSON.stringify(validQuests)}\n\`\`\``
    );
    expect(parsed.quests).toHaveLength(3);
  });

  it("accepts boundary targets for each quest type", () => {
    const parsed = parseQuestSetContent(
      JSON.stringify({
        quests: [
          { ...validQuests.quests[0], id: "read-20", target: 20 },
          { ...validQuests.quests[1], id: "words-3", type: "save_word", target: 3 },
          { ...validQuests.quests[2], id: "perfect-1", type: "perfect_quiz", target: 1 },
        ],
      })
    );
    expect(parsed.quests.map((quest) => quest.target)).toEqual([20, 3, 1]);
  });

  it("rejects duplicate quest types", () => {
    const duplicateType = {
      quests: [
        validQuests.quests[0],
        { ...validQuests.quests[0], id: "read-15", target: 15 },
        validQuests.quests[2],
      ],
    };
    expect(() => parseQuestSetContent(JSON.stringify(duplicateType))).toThrow(AiGenerationError);
    expect(() => parseQuestSetContent(JSON.stringify(duplicateType))).toThrow(/duplicate quest type/);
  });

  it("rejects duplicate quest ids", () => {
    const duplicateId = {
      quests: [
        validQuests.quests[0],
        { ...validQuests.quests[1], id: "read-10" },
        validQuests.quests[2],
      ],
    };
    expect(() => parseQuestSetContent(JSON.stringify(duplicateId))).toThrow(/duplicate quest id/);
  });

  it("rejects targets outside the allowed range", () => {
    const tooLong = {
      quests: [{ ...validQuests.quests[0], target: 30 }, validQuests.quests[1], validQuests.quests[2]],
    };
    expect(() => parseQuestSetContent(JSON.stringify(tooLong))).toThrow(/between 5 and 20/);

    const tooShort = {
      quests: [validQuests.quests[0], validQuests.quests[1], { ...validQuests.quests[2], target: 1 }],
    };
    expect(() => parseQuestSetContent(JSON.stringify(tooShort))).toThrow(/between 2 and 6/);
  });

  it("rejects unknown quest types", () => {
    const unknown = {
      quests: [
        { ...validQuests.quests[0], type: "watch_video" },
        validQuests.quests[1],
        validQuests.quests[2],
      ],
    };
    expect(() => parseQuestSetContent(JSON.stringify(unknown))).toThrow(AiGenerationError);
  });

  it("rejects wrong quest count", () => {
    expect(() =>
      parseQuestSetContent(JSON.stringify({ quests: validQuests.quests.slice(0, 2) }))
    ).toThrow(AiGenerationError);
  });

  it("rejects non-JSON output", () => {
    expect(() => parseQuestSetContent("Here are your quests!")).toThrow(AiGenerationError);
  });
});
