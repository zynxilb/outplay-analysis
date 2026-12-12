import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";

// L2 — chess.js 1.4.0 compatibility tests. Bypasses the Outplay scanner.

test("chess.js 1.4.0 rejects % escape line in movetext (documented limit)", () => {
  const pgn = `[Event "T"]
[Site "?"]

1. e4 e5
%ignore this
2. Nf3 Nc6 *`;
  assert.throws(() => { const c = new Chess(); c.loadPgn(pgn); });
});

test("chess.js 1.4.0 rejects % escape line inside variation (documented limit)", () => {
  const pgn = `[Event "T"]
[Site "?"]

1. e4 e5 (1... c5
%foo bar
2. Nf3) *`;
  assert.throws(() => { const c = new Chess(); c.loadPgn(pgn); });
});

test("chess.js 1.4.0 rejects tag pair inside variation (documented limit)", () => {
  const pgn = `[Event "T"]
[Site "?"]

1. e4 e5 (1... c5 [Event "fake"]) *`;
  assert.throws(() => { const c = new Chess(); c.loadPgn(pgn); });
});

test("chess.js 1.4.0 accepts brace, semicolon, and nested variation", () => {
  const pgn = `[Event "T"]

1. e4 {mainline comment} e5 (1... c5 ; variation comment
2. Nf3 d6 (2... Nc6)) 2. Nf3 Nc6 *`;
  const c = new Chess();
  c.loadPgn(pgn);
  assert.deepEqual(c.history(), ["e4", "e5", "Nf3", "Nc6"]);
});
