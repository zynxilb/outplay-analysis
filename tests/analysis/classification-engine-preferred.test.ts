// tests/analysis/classification-engine-preferred.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  computeConfigHash,
  ContractViolation,
  deriveClassification,
  validateComparisonCompatibility,
} from "../../lib/analysis/core/contracts.ts";
import type { ValidationContext } from "../../lib/analysis/core/contracts.ts";
import { createClassificationLayer } from "../../lib/analysis/classify/adapter.ts";
import type {
  AnalysisConfig,
  AnalysisRoot,
  ClassificationInput,
  PVRecord,
  SourcedEvaluation,
} from "../../lib/analysis/core/types.ts";
import { VALID_ANALYSIS_CONFIG } from "../fixtures/analysis-config.ts";

const CONFIG = VALID_ANALYSIS_CONFIG as AnalysisConfig;

function mkSe(e: SourcedEvaluation["eval"], pvId = "pv1", rootId = "r1"): SourcedEvaluation {
  return { eval: e, pvId, rootId, depth: 20 };
}

function mkInput(o: Partial<ClassificationInput> = {}): ClassificationInput {
  return {
    ply: 1, san: "Nxb5",
    playedMoveUci: "c3b5", bestMoveUci: "c3b5",
    moverColor: "w",
    preMoveFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    postMoveFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1",
    evalBefore: mkSe({ type: "cp", value: 100 }),
    evalAfterPlayed: mkSe({ type: "cp", value: -500 }, "pv2", "r2"),
    epLoss: 0.4, cpLoss: 600,
    annotations: [],
    preMoveRootId: "r1", postMoveRootId: "r2",
    ...o,
  };
}

test("played=best + large CP loss → Best", () => {
  assert.equal(deriveClassification(mkInput(), CONFIG).quality, "Best");
});

test("played=best + mate delayed → Best", () => {
  assert.equal(deriveClassification(mkInput({
    evalBefore: mkSe({ type: "mate", in: 2, winner: "white" }),
    evalAfterPlayed: mkSe({ type: "mate", in: 5, winner: "white" }, "pv2", "r2"),
  }), CONFIG).quality, "Best");
});

test("played=best + mate lost → Best", () => {
  assert.equal(deriveClassification(mkInput({
    evalBefore: mkSe({ type: "mate", in: 2, winner: "white" }),
    evalAfterPlayed: mkSe({ type: "cp", value: 50 }, "pv2", "r2"),
  }), CONFIG).quality, "Best");
});

test("played≠best + CP loss → Blunder (unchanged)", () => {
  assert.equal(deriveClassification(mkInput({
    playedMoveUci: "c3b5", bestMoveUci: "h2h4",
  }), CONFIG).quality, "Blunder");
});

test("played≠best + mate missed → Blunder (unchanged)", () => {
  assert.equal(deriveClassification(mkInput({
    playedMoveUci: "c3b5", bestMoveUci: "d1h5",
    evalBefore: mkSe({ type: "mate", in: 2, winner: "white" }),
    evalAfterPlayed: mkSe({ type: "cp", value: 50 }, "pv2", "r2"),
  }), CONFIG).quality, "Blunder");
});

test("adapter: played=best → mateVerdict null", () => {
  const m = createClassificationLayer().classify(mkInput({
    evalBefore: mkSe({ type: "mate", in: 2, winner: "white" }),
    evalAfterPlayed: mkSe({ type: "mate", in: 5, winner: "white" }, "pv2", "r2"),
  }), CONFIG);
  assert.equal(m.quality, "Best");
  assert.equal(m.mateVerdict, null);
});

function mkRoot(id: string, fen: string): AnalysisRoot {
  return {
    id, fen, sideToMove: "w", purpose: "find-best-move",
    engineIdentity: CONFIG.engine.identity, configHash: computeConfigHash(CONFIG.engine),
    evaluationPerspective: "white",
    searchBudget: { kind: "movetime", value: 300 },
  };
}

function mkPv(id: string, rootId: string, firstUci: string | null): PVRecord {
  return {
    id, rootId, rootEval: { type: "cp", value: 0 },
    depth: 20, stability: "stable",
    moves: firstUci ? [{ uci: firstUci, san: "?", evalAfter: { type: "unknown" } }] : [],
    createdAt: 1,
  };
}

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const POST_E4_FEN = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

function ctxWith(pv1First: string | null, bestUci: string): ValidationContext {
  return {
    roots: new Map([
      ["r1", mkRoot("r1", START_FEN)],
      ["r2", mkRoot("r2", POST_E4_FEN)],
    ]),
    pvs: new Map([
      ["pv1", mkPv("pv1", "r1", pv1First)],
      ["pv2", mkPv("pv2", "r2", "e7e5")],
    ]),
    config: CONFIG,
  };
}

test("validator: empty PV → ContractViolation", () => {
  assert.throws(
    () => validateComparisonCompatibility(mkInput(), ctxWith(null, "c3b5")),
    ContractViolation,
  );
});

test("validator: bestMoveUci != PV[0] → ContractViolation", () => {
  assert.throws(
    () => validateComparisonCompatibility(mkInput(), ctxWith("d2d4", "c3b5")),
    ContractViolation,
  );
});

test("validator: bestMoveUci == PV[0] → passes", () => {
  assert.doesNotThrow(
    () => validateComparisonCompatibility(
      mkInput({ playedMoveUci: "e2e4", bestMoveUci: "e2e4" }),
      ctxWith("e2e4", "e2e4"),
    ),
  );
});
