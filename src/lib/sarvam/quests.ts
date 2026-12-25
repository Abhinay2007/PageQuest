import "server-only";
import { AiGenerationError, sarvamChat } from "./chat";
import {
  parseQuestSetContent,
  QUEST_TYPES,
  QUEST_TYPE_CONFIG,
  type QuestSet,
} from "./quest-schema";

export {
  parseQuestSetContent,
  QUEST_TYPES,
  QUEST_TYPE_CONFIG,
  questSchema,
  questSetSchema,
  type QuestDefinition,
  type QuestSet,
  type QuestType,
} from "./quest-schema";

export interface QuestGenerationContext {
  streak: number;
  todayMinutes: number;
  weeklyMinutes: number;
  passagesFinishedTotal: number;
  recentQuizAverage: number | null;
  unreadPassageTitles: string[];
  recentWords: string[];
}

function buildQuestPrompt(context: QuestGenerationContext): string {
  const allowed = QUEST_TYPES.map((type) => {
    const config = QUEST_TYPE_CONFIG[type];
    return `- "${type}": target ${config.minTarget}–${config.maxTarget} (${config.description})`;
  }).join("\n");

  return `You are the daily quest designer for PageQuest, a Hindi-first reading app for Indian students.
Create exactly 3 achievable daily quests for this real student, based ONLY on their real state below.

Real student state:
- Current streak: ${context.streak} day(s)
- Active minutes today: ${context.todayMinutes}
- Active minutes this week: ${context.weeklyMinutes}
- Passages finished all-time: ${context.passagesFinishedTotal}
- Recent quiz average: ${context.recentQuizAverage === null ? "no quizzes yet" : `${context.recentQuizAverage.toFixed(1)} / 3`}
- Unread curated passages: ${context.unreadPassageTitles.length > 0 ? context.unreadPassageTitles.slice(0, 8).join(", ") : "none"}
- Recently saved words: ${context.recentWords.length > 0 ? context.recentWords.slice(0, 8).join(", ") : "none"}

Allowed quest types (choose 3 DIFFERENT types):
${allowed}

Rules:
- Every quest must be machine-verifiable from the type + target above; never invent other types or units.
- Pick targets that are realistic for today: smaller if streak is 0 or little time has been spent, slightly harder if they are already active.
- "title" is short and punchy (max 6 words), in Hinglish/Hindi written in Devanagari or Roman — natural for Indian students.
- "description" is one short sentence telling them exactly what to do.
- "id" is a short lowercase slug unique per quest (letters, digits, hyphen).
- "target" is a plain integer inside the allowed range for that type.
- No markdown, no extra commentary: return ONLY one JSON object.

Required shape:
{"quests":[{"id":"read-10","type":"read_minutes","title":"...","description":"...","target":10},{"id":"...","type":"finish_passage","title":"...","description":"...","target":1},{"id":"...","type":"quiz_correct","title":"...","description":"...","target":3}]}`;
}

/** Generate 3 real daily quests with 105B, retrying once on invalid output. */
export async function generateDailyQuests(context: QuestGenerationContext): Promise<QuestSet> {
  const system = {
    role: "system" as const,
    content:
      "You are a precise daily-quest planner. Output only valid JSON matching the requested schema, with no markdown fences or extra text.",
  };
  const user = { role: "user" as const, content: buildQuestPrompt(context) };

  const first = await sarvamChat({
    messages: [system, user],
    maxTokens: 800,
    temperature: 0.5,
    timeoutMs: 45_000,
    retries: 1,
  });
  if (!first.content) {
    throw new AiGenerationError("Model returned an empty quest response");
  }

  try {
    return parseQuestSetContent(first.content);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Invalid quest output";
    const retry = await sarvamChat({
      messages: [
        system,
        user,
        { role: "assistant", content: first.content },
        {
          role: "user",
          content: `Your previous response could not be used (${reason}). Return ONLY the corrected JSON object with exactly 3 quests of different allowed types and valid integer targets.`,
        },
      ],
      maxTokens: 1000,
      temperature: 0.5,
      timeoutMs: 45_000,
      retries: 1,
    });
    if (!retry.content) {
      throw new AiGenerationError("Model returned an empty quest response on retry");
    }
    return parseQuestSetContent(retry.content);
  }
}
