import { test } from "node:test";
import assert from "node:assert/strict";
import { replayPgn } from "../../lib/analysis/pgn-replay.ts";

// L3 — End-to-end. Parser-compatible input only.
// positions.length === mainlinePlies + 1.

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

test("R1 single Opera: 34 positions, no warning", () => {
  const r = replayPgn(OPERA);
  assert.equal(r.positions.length, 34);
  assert.equal(r.warnings.length, 0);
});

test("R2 Opera+Fool's: 34 positions, warning", () => {
  const r = replayPgn(OPERA + "\n\n" + FOOLS);
  assert.equal(r.positions.length, 34);
  assert.deepEqual([...r.warnings], ["MULTI_GAME_TRUNCATED"]);
});

test("R3 two Opera LF: 34 positions, warning", () => {
  const r = replayPgn(OPERA + "\n\n" + OPERA);
  assert.equal(r.positions.length, 34);
  assert.deepEqual([...r.warnings], ["MULTI_GAME_TRUNCATED"]);
});

test("R4 two Opera CRLF: 34 positions, warning", () => {
  const pgn = (OPERA + "\n\n" + OPERA).replace(/\n/g, "\r\n");
  const r = replayPgn(pgn);
  assert.equal(r.positions.length, 34);
  assert.deepEqual([...r.warnings], ["MULTI_GAME_TRUNCATED"]);
});

test("R5 headerless: 4 positions, no warning", () => {
  const r = replayPgn("1. e4 e5 2. Nf3");
  assert.equal(r.positions.length, 4);
  assert.equal(r.warnings.length, 0);
});

test("R6 200-game fixture: 34 positions, warning", () => {
  const big = Array.from({ length: 200 }, (_, i) =>
    OPERA.replace('[Event "Paris Opera"]', `[Event "Game ${i}"]`)
  ).join("\n\n");
  const r = replayPgn(big);
  assert.equal(r.positions.length, 34);
  assert.deepEqual([...r.warnings], ["MULTI_GAME_TRUNCATED"]);
});

test("R7 valid multi-game with variation: 3 positions, warning", () => {
  const pgn = `[Event "First"]

1. e4 e5 (1... c5) *

[Event "Second"]
1. Nf3 d5 *`;
  const r = replayPgn(pgn);
  assert.equal(r.positions.length, 3);
  assert.deepEqual([...r.warnings], ["MULTI_GAME_TRUNCATED"]);
});

test("R8 same-line second header after termination: 3 positions, warning", () => {
  const pgn = `1. e4 e5 * [Event "Second Game"]
1. Nf3 d5 *`;
  const r = replayPgn(pgn);
  assert.equal(r.positions.length, 3);
  assert.deepEqual([...r.warnings], ["MULTI_GAME_TRUNCATED"]);
});

test("R9 [not-a-valid-tag] trailing: throws", () => {
  assert.throws(() => replayPgn(OPERA + "\n\n[not-a-valid-tag]"));
});

test("R10 malformed first + termination: throws", () => {
  assert.throws(() => replayPgn(`1. Zz9 *
[Event "Second"]
1. e4 e5 *`));
});

test("R10b malformed first no termination: throws", () => {
  assert.throws(() => replayPgn(`1. Zz9
[Event "Second"]
1. e4 e5 *`));
});

test("R11 fake header in brace comment: 5 positions", () => {
  const r = replayPgn(`1. e4 e5 {[Event "fake"]} 2. Nf3 Nc6 *`);
  assert.equal(r.positions.length, 5);
  assert.equal(r.warnings.length, 0);
});

test("R12 fake header in semicolon comment: 5 positions", () => {
  const r = replayPgn(`1. e4 e5 ; [Event "fake"]
2. Nf3 Nc6 *`);
  assert.equal(r.positions.length, 5);
  assert.equal(r.warnings.length, 0);
});

test("R13 headerless first + tagged second: 5 positions, warning", () => {
  const pgn = `1. e4 e5 2. Nf3 Nc6 *

[Event "Second"]
1. d4 d5 *`;
  const r = replayPgn(pgn);
  assert.equal(r.positions.length, 5);
  assert.deepEqual([...r.warnings], ["MULTI_GAME_TRUNCATED"]);
});
