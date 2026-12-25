export type DuelOutcome = "win" | "lose" | "draw";

/** Compare the viewer's score against the opponent's score. */
export function duelOutcome(myScore: number, opponentScore: number): DuelOutcome {
  if (myScore > opponentScore) return "win";
  if (myScore < opponentScore) return "lose";
  return "draw";
}
