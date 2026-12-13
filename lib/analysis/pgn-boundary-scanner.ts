type Phase = "headers" | "movetext";
const TERMINATORS = new Set(["1-0", "0-1", "1/2-1/2", "*"]);

export function findSecondGameStart(pgn: string): number {
  let i = 0;
  let phase: Phase = "headers";
  let inBrace = false;
  let inSemi = false;
  let escapeLine = false;
  let inTag = false;
  let inTagValue = false;
  let tagEscape = false;
  let variationDepth = 0;
  let atLineStart = true;
  let canStartTagPair = true;
  let sawGameTermination = false;
  let tokenStart = -1;

  function flushToken(end: number, allowTagPairAfterWhitespace = false): void {
    if (tokenStart !== -1) {
      const token = pgn.slice(tokenStart, end);
      if (TERMINATORS.has(token)) {
        sawGameTermination = true;
        if (allowTagPairAfterWhitespace) canStartTagPair = true;
      }
      tokenStart = -1;
    }
  }

  while (i < pgn.length) {
    const c = pgn[i];

    if (c === "\r" || c === "\n") {
      flushToken(i, true);
      i += c === "\r" && pgn[i + 1] === "\n" ? 2 : 1;
      atLineStart = true;
      inSemi = false;
      escapeLine = false;
      continue;
    }

    if (escapeLine) { i++; continue; }
    if (inSemi) { i++; continue; }

    if (inBrace) {
      if (c === "}") inBrace = false;
      i++; continue;
    }

    if (inTag) {
      if (inTagValue) {
        if (tagEscape) { tagEscape = false; i++; continue; }
        if (c === "\\") { tagEscape = true; i++; continue; }
        if (c === "\"") { inTagValue = false; i++; continue; }
        i++; continue;
      } else {
        if (c === "\"") { inTagValue = true; i++; continue; }
        if (c === "]") { inTag = false; canStartTagPair = true; i++; continue; }
        i++; continue;
      }
    }

    if (atLineStart && c === "%") { escapeLine = true; atLineStart = false; i++; continue; }

    if (c === " " || c === "\t") {
      flushToken(i, true);
      atLineStart = false;
      i++;
      continue;
    }

    if (c === "{") { flushToken(i); inBrace = true; atLineStart = false; i++; continue; }
    if (c === ";") { flushToken(i); inSemi = true; atLineStart = false; i++; continue; }
    if (c === "(") { flushToken(i); variationDepth++; atLineStart = false; i++; continue; }
    if (c === ")") { flushToken(i); if (variationDepth > 0) variationDepth--; atLineStart = false; i++; continue; }
    if (variationDepth > 0) { atLineStart = false; i++; continue; }

    if (c === "[") {
      flushToken(i);
      if (canStartTagPair && phase === "headers") {
        inTag = true; inTagValue = false; tagEscape = false;
        canStartTagPair = false; atLineStart = false; i++; continue;
      }
      if (canStartTagPair && phase === "movetext" && sawGameTermination) {
        if (isValidTagPairAt(pgn, i)) return i;
      }
      canStartTagPair = false;
      if (phase === "headers") phase = "movetext";
      if (tokenStart === -1) tokenStart = i;
      atLineStart = false;
      i++; continue;
    }

    if (phase === "headers") phase = "movetext";
    canStartTagPair = false;
    if (tokenStart === -1) tokenStart = i;
    atLineStart = false;
    i++;
  }

  flushToken(pgn.length);
  return -1;
}

function isValidTagPairAt(s: string, start: number): boolean {
  let i = start;
  if (s[i] !== "[") return false;
  i++;
  if (!/[A-Za-z]/.test(s[i] ?? "")) return false;
  i++;
  while (i < s.length && /[A-Za-z0-9_]/.test(s[i])) i++;
  if (!/\s/.test(s[i] ?? "")) return false;
  while (i < s.length && /\s/.test(s[i])) i++;
  if (s[i] !== "\"") return false;
  i++;
  while (i < s.length) {
    if (s[i] === "\\") { i += 2; continue; }
    if (s[i] === "\"") break;
    i++;
  }
  if (s[i] !== "\"") return false;
  i++;
  if (s[i] !== "]") return false;
  return true;
}
