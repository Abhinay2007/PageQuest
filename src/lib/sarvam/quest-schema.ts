import { z } from "zod";
import { AiGenerationError, extractJsonFromContent, formatZodIssues } from "./generation";

export const QUEST_TYPES = [
  "read_minutes",
  "finish_passage",
  "quiz_correct",
  "perfect_quiz",
  "save_word",
] as const;

export type QuestType = (typeof QUEST_TYPES)[number];

export const QUEST_TYPE_CONFIG: Record<
  QuestType,
  { unit: string; minTarget: number; maxTarget: number; description: string }
> = {
  read_minutes: {
    unit: "minutes",
    minTarget: 5,
    maxTarget: 20,
    description: "Total active reading/listening minutes today.",
  },
  finish_passage: {
    unit: "passages",
    minTarget: 1,
    maxTarget: 2,
    description: "Number of passages marked finished today.",
  },
  quiz_correct: {
    unit: "correct answers",
    minTarget: 2,
    maxTarget: 6,
    description: "Total correct quiz answers today.",
  },
  perfect_quiz: {
    unit: "perfect quiz",
    minTarget: 1,
    maxTarget: 1,
    description: "Completed quizzes with all 3 answers correct today.",
  },
  save_word: {
    unit: "words",
    minTarget: 1,
    maxTarget: 3,
    description: "New words saved to the word jar today.",
  },
};

export const questSchema = z
  .object({
    id: z
      .string()
      .trim()
      .regex(/^[a-z0-9][a-z0-9-]{1,39}$/, "id must be a short lowercase slug"),
    type: z.enum(QUEST_TYPES),
    title: z.string().trim().min(4).max(60),
    description: z.string().trim().min(8).max(140),
    target: z.number().int().min(1).max(30),
  })
  .superRefine((quest, ctx) => {
    const config = QUEST_TYPE_CONFIG[quest.type];
    if (quest.target < config.minTarget || quest.target > config.maxTarget) {
      ctx.addIssue({
        code: "custom",
        path: ["target"],
        message: `target for ${quest.type} must be between ${config.minTarget} and ${config.maxTarget}`,
      });
    }
  });

export const questSetSchema = z
  .object({
    quests: z.array(questSchema).length(3),
  })
  .superRefine(({ quests }, ctx) => {
    const ids = new Set<string>();
    const types = new Set<string>();
    for (const quest of quests) {
      if (ids.has(quest.id)) {
        ctx.addIssue({ code: "custom", path: ["quests"], message: `duplicate quest id ${quest.id}` });
      }
      if (types.has(quest.type)) {
        ctx.addIssue({ code: "custom", path: ["quests"], message: `duplicate quest type ${quest.type}` });
      }
      ids.add(quest.id);
      types.add(quest.type);
    }
  });

export type QuestDefinition = z.infer<typeof questSchema>;
export type QuestSet = z.infer<typeof questSetSchema>;

/** Parse and validate raw 105B quest JSON (tolerates fences/prose around the object). */
export function parseQuestSetContent(content: string): QuestSet {
  const payload = extractJsonFromContent(content);
  const parsed = questSetSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AiGenerationError(`Quest output failed validation: ${formatZodIssues(parsed.error.issues)}`);
  }
  return parsed.data;
}
