import { test } from "node:test";
import assert from "node:assert/strict";
import { findSecondGameStart } from "../../lib/analysis/pgn-boundary-scanner.ts";

// L1 — Scanner unit tests. No chess.js involvement at module level.
// Fixtures may be parser-incompatible by design.

const OPERA = `[Event "Paris Opera"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[Round "?"]
[White "Morphy, Paul"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1.e4 e5 2.Nf3 d6 3.d4 Bg4 4.dxe5 Bxf3 5.Qxf3 dxe5 6.Bc4 Nf6 7.Qb3 Qe7 8.Nc3 c6 9.Bg5 b5 10.Nxb5 cxb5 11.Bxb5+ Nbd7 12.O-O-O Rd8 13.Rxd7 Rxd7 14.Rd1 Qe6 15.Bxd7+ Nxd7 16.Qb8+ Nxb8 17.Rd8# 1-0
`;
const FOOLS = `[Event "Fool's Mate"]
[Site "?"]
[Date "????.??.??"]
[Round "?"]
[White "?"]
[Black "?"]
[Result "0-1"]

1.f3 e5 2.g4 Qh4# 0-1
`;

test("S1 single Opera returns -1", () => {
  assert.equal(findSecondGameStart(OPERA), -1);
});

test("S2 Opera+Fool's LF returns offset of second header", () => {
  const pgn = OPERA + "\n\n" + FOOLS;
  const offset = findSecondGameStart(pgn);
  assert.notEqual(offset, -1);
  assert.ok(pgn.slice(offset).startsWith('[Event "Fool'));
});

test("S3 two Opera CRLF returns offset of second header", () => {
  const pgn = (OPERA + "\n\n" + OPERA).replace(/\n/g, "\r\n");
  const offset = findSecondGameStart(pgn);
  assert.notEqual(offset, -1);
  assert.ok(pgn.slice(offset).startsWith('[Event "Paris'));
});

test("S4 multiple tag pairs on one line returns -1", () => {
  const pgn = `[Event "X"] [Site "Y"]
[Date "2024.01.01"]
[White "?"]
[Black "?"]
[Result "*"]

1. e4 e5 *`;
  assert.equal(findSecondGameStart(pgn), -1);
});

test("S5 multi-line tag pair returns -1", () => {
  const pgn = `[Event
"Multi Line"]
[Site "?"]
[White "?"]
[Black "?"]
[Result "*"]

1. e4 e5 *`;
  assert.equal(findSecondGameStart(pgn), -1);
});

test("S6 escape-line ) does not close variation", () => {
  const pgn = `1. e4 e5 *
(1. d4
%foo )bar
[Event "fake"]
1... d5)
[Event "Second"]
1. Nf3 d5 *`;
  const offset = findSecondGameStart(pgn);
  assert.notEqual(offset, -1);
  assert.ok(pgn.slice(offset).startsWith('[Event "Second"]'));
});

test("S7 fake header inside variation after termination ignored", () => {
  const pgn = `1. e4 e5 *
(1. d4 [Event "fake"] 1... d5)
[Event "Second"]
1. Nf3 d5 *`;
  const offset = findSecondGameStart(pgn);
  assert.notEqual(offset, -1);
  assert.ok(pgn.slice(offset).startsWith('[Event "Second"]'));
});

test("S8 (1-0) inside variation does not set termination", () => {
  const pgn = `1. e4 e5
(1. d4 1-0)
[Event "fake"]
2. Nf3 Nc6 *
[Event "Second"]
1. d4 d5 *`;
  const offset = findSecondGameStart(pgn);
  assert.notEqual(offset, -1);
  assert.ok(pgn.slice(offset).startsWith('[Event "Second"]'));
});

test("S9 [not-a-valid-tag] after termination returns -1", () => {
  const pgn = `1. e4 e5 *
[not-a-valid-tag]`;
  assert.equal(findSecondGameStart(pgn), -1);
});

test("S10 unterminated tag after termination returns -1", () => {
  const pgn = `1. e4 e5 *
[Event "Second game`;
  assert.equal(findSecondGameStart(pgn), -1);
});

test("S11 ] inside quoted value does not close tag pair", () => {
  const pgn = `[Event "contains ] * still value"]
[Site "First"]

1. e4 e5 *
[Event "Second"]
1. Nf3 d5 *`;
  const offset = findSecondGameStart(pgn);
  assert.notEqual(offset, -1);
  assert.ok(pgn.slice(offset).startsWith('[Event "Second"]'));
});

test("S12 escaped quote inside value does not close tag pair", () => {
  const pgn = `[Event "contains \\" * still value"]
[Site "First"]

1. e4 e5 *
[Event "Second"]
1. Nf3 d5 *`;
  const offset = findSecondGameStart(pgn);
  assert.notEqual(offset, -1);
  assert.ok(pgn.slice(offset).startsWith('[Event "Second"]'));
});

test("S13 % escape line between tags no false termination", () => {
  const pgn = `[Event "First"]
% * fake termination
[Site "First"]

1. e4 e5 *
[Event "Second"]
1. Nf3 d5 *`;
  const offset = findSecondGameStart(pgn);
  assert.notEqual(offset, -1);
  assert.ok(pgn.slice(offset).startsWith('[Event "Second"]'));
});

test("S14 ) inside brace comment does not close variation", () => {
  const pgn = `1. e4 e5 *
(1. d4 {see )} [Event "fake"] 1... d5)
[Event "Second"]
1. Nf3 d5 *`;
  const offset = findSecondGameStart(pgn);
  assert.notEqual(offset, -1);
  assert.ok(pgn.slice(offset).startsWith('[Event "Second"]'));
});


test("S15 termination requires whitespace before a second tag pair", () => {
  for (const marker of ["*", "1-0", "0-1", "1/2-1/2"]) {
    const adjacent = `1. e4 e5 ${marker}[Event "Second"]\r\n1. Nf3 d5 *`;
    assert.equal(findSecondGameStart(adjacent), -1, `marker ${marker} must not accept an adjacent tag pair`);
  }

  const sameLineWhitespace = `1. e4 e5 * [Event "Second"]\r\n1. Nf3 d5 *`;
  const sameLineOffset = findSecondGameStart(sameLineWhitespace);
  assert.notEqual(sameLineOffset, -1);
  assert.ok(sameLineWhitespace.slice(sameLineOffset).startsWith('[Event "Second"]'));

  const crlfBoundary = `1. e4 e5 *\r\n[Event "Second"]\r\n1. Nf3 d5 *`;
  const crlfOffset = findSecondGameStart(crlfBoundary);
  assert.notEqual(crlfOffset, -1);
  assert.ok(crlfBoundary.slice(crlfOffset).startsWith('[Event "Second"]'));
});

test("S16 indented percent line is not an escape line", () => {
  const pgn = `1. e4 e5 *
(1. d4
  % an indented line ) must close the variation
[Event "decoy"]
1... d5 *
[Event "Second"]
1. Nf3 d5 *`;
  const offset = findSecondGameStart(pgn);
  assert.notEqual(offset, -1);
  assert.ok(pgn.slice(offset).startsWith('[Event "Second"]'));
});


test("S15b positive matrix: every terminator × {space, LF, CRLF}", () => {
  const terminators = ["*", "1-0", "0-1", "1/2-1/2"];
  const separators: Array<[string, string]> = [
    ["space", " "],
    ["LF", "\n"],
    ["CRLF", "\r\n"],
  ];

  for (const marker of terminators) {
    for (const [name, sep] of separators) {
      const pgn = `1. e4 e5 ${marker}${sep}[Event "Second"]${sep}1. Nf3 d5 *`;
      const offset = findSecondGameStart(pgn);
      assert.notEqual(offset, -1, `marker=${marker} sep=${name} must produce a boundary`);
      assert.ok(
        pgn.slice(offset).startsWith('[Event "Second"]'),
        `marker=${marker} sep=${name} offset must land on second header`,
      );
    }
  }
});
