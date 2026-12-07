// Integration regression: the production import config and Lichess adapter
// must agree on engine provenance so Opera Game moves can be classified.
// Uses a deterministic mocked Cloud Eval response; no network request is made.

import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";

import { ANALYSIS_CONFIG, OPERA_PGN } from "../../app/import/config.ts";
import { StockfishLichessAdapter } from "../../lib/analysis/engine/stockfish-lichess.ts";
import { analyzeGame } from "../../lib/analysis/pipeline.ts";

test("Opera Game classifies moves with the production Lichess engine config", async () => {
  const originalFetch = globalThis.fetch;
  let requestCount = 0;

  globalThis.fetch = (async (input: string | URL | Request) => {
    const raw =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const url = new URL(raw);

    assert.equal(url.origin, "https://lichess.org");
    assert.equal(url.pathname, "/api/cloud-eval");

    const fen = url.searchParams.get("fen");
    assert.ok(fen, "adapter must provide a FEN to Cloud Eval");

    const chess = new Chess(fen);
    const legalMoves = chess.moves({ verbose: true });
    assert.ok(legalMoves.length > 0, `expected a legal move from FEN: ${fen}`);

    // Realistic Lichess response: detect mate-in-1 (real Lichess would
    // return "mate: 1" for such positions; a cp: 0 fallback at mate-in-1
    // positions would trigger a false "gained / created_mate_best_missed"
    // throw in deriveClassification, which is a mock artifact, not a
    // pipeline bug).
    let uci = "";
    let evalField: { cp?: number; mate?: number } = { cp: 0 };
    let foundMate = false;

    for (const m of legalMoves) {
      chess.move(m.san);
      const isMate = chess.isCheckmate();
      chess.undo();
      if (isMate) {
        uci = m.from + m.to + (m.promotion ?? "");
        const mover = chess.turn(); // side to move at original FEN = mover
        evalField = { mate: mover === "w" ? 1 : -1 };
        foundMate = true;
        break;
      }
    }

    if (!foundMate) {
      const first = legalMoves[0];
      uci = first.from + first.to + (first.promotion ?? "");
      evalField = { cp: 0 };
    }
    requestCount++;

    return new Response(
      JSON.stringify({
        fen,
        knodes: 100,
        depth: 30,
        pvs: [{ moves: uci, ...evalField }],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  const engine = new StockfishLichessAdapter();
  try {
    const game = await analyzeGame(OPERA_PGN, ANALYSIS_CONFIG, { engine });

    assert.ok(requestCount > 0, "the Lichess adapter should be exercised");
    assert.equal(
      game.moves.length,
      33,
      `expected all 33 Opera plies to classify; failures:\n${game.failures
        .map((failure) => `${failure.stage} ply ${failure.ply}: ${failure.reason}`)
        .join("\n")}`,
    );
    assert.equal(
      game.failures.filter((failure) => failure.stage === "classification").length,
      0,
      "engine provenance must not reject classification",
    );
  } finally {
    globalThis.fetch = originalFetch;
    await engine.dispose();
  }
});
