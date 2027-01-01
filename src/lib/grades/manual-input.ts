/** Manual form fields accept non-negative decimal numbers, not JavaScript literals.
 * Blank is intentionally different from a recorded zero. Imported LMS data bypasses this parser.
 */
export function parseManualNumber(text: string): number | null {
  const value = text.trim();
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export type ManualPointsPair =
  | { kind: "empty" | "pending" | "invalid" }
  | { kind: "graded"; score: number; possible: number };

/** An ungraded row is excluded, a recorded zero counts, and malformed pairs must not
 * silently disappear from the calculation. Scores above possible allow extra credit.
 */
export function inspectManualPointsPair(scoreText: string, possibleText: string): ManualPointsPair {
  const scoreBlank = scoreText.trim() === "";
  const possibleBlank = possibleText.trim() === "";
  if (scoreBlank && possibleBlank) return { kind: "empty" };
  const score = parseManualNumber(scoreText);
  const possible = parseManualNumber(possibleText);
  if ((!scoreBlank && score === null) || possible === null || possible <= 0) return { kind: "invalid" };
  if (score === null) return { kind: "pending" };
  return { kind: "graded", score, possible };
}
