export interface ReadAloudScore {
  transcript: string;
  targetWords: number;
  spokenWords: number;
  matchedWords: number;
  accuracy: number;
  accuracyPercent: number;
  missedWords: string[];
}

/**
 * Normalize text into comparable words.
 * Keeps Unicode letters, combining marks (critical for Devanagari matras/vowel signs)
 * and digits; strips punctuation and symbols.
 */
export function normalizeSpokenWords(text: string): string[] {
  return text
    .toLocaleLowerCase()
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Deterministic word-level LCS diff between the target paragraph and what Saaras heard. */
export function scoreReadAloud(targetText: string, transcript: string): ReadAloudScore {
  const target = normalizeSpokenWords(targetText);
  const spoken = normalizeSpokenWords(transcript);
  const n = target.length;
  const m = spoken.length;

  // LCS table; memory O(n*m), paragraphs are short.
  const dp: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] =
        target[i] === spoken[j]
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const matched = new Array<boolean>(n).fill(false);
  let i = 0;
  let j = 0;
  let matchedCount = 0;
  while (i < n && j < m) {
    if (target[i] === spoken[j]) {
      matched[i] = true;
      matchedCount += 1;
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }

  const missedWords: string[] = [];
  for (let k = 0; k < n; k++) {
    if (!matched[k] && !missedWords.includes(target[k])) {
      missedWords.push(target[k]);
    }
  }

  const accuracy = n > 0 ? matchedCount / n : 0;
  return {
    transcript,
    targetWords: n,
    spokenWords: m,
    matchedWords: matchedCount,
    accuracy: Number(accuracy.toFixed(4)),
    accuracyPercent: Math.round(accuracy * 100),
    missedWords: missedWords.slice(0, 30),
  };
}
