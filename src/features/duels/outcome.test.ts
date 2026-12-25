import { describe, expect, it } from "vitest";
import { duelOutcome } from "./outcome";

describe("duelOutcome", () => {
  it("compares the viewer's score against the opponent", () => {
    expect(duelOutcome(3, 2)).toBe("win");
    expect(duelOutcome(1, 2)).toBe("lose");
    expect(duelOutcome(2, 2)).toBe("draw");
    expect(duelOutcome(0, 0)).toBe("draw");
  });
});
