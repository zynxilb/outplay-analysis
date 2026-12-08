// tests/analysis/stage5-expansion.test.ts
//
// Stage 5+ expansion tests: LOST_BEST_MOVE + ALLOWED_OPPONENT_MATE.
// Covers extraction logic, renderer output, and silence on missing evidence.

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  extractFacts,
  type FactInput,
} from "../../lib/analysis/explain/evidence-providers.ts";
import { renderExplanation } from "../../lib/analysis/explain/renderer.ts";
import { ContractViolation } from "../../lib/analysis/core/contracts.ts";
import type {
  AnalyzedGame,
  AnalysisConfig,
  AnalysisRoot,
  ClassifiedMove,
  EvidenceGraph,
  EvidenceNode,
  ExplanationOutput,
  PlannedExplanation,
  ProofEngine,
  PVRecord,
  QualityLevel,
} from "../../lib/analysis/core/types.ts";
import { VALID_ANALYSIS_CONFIG } from "../fixtures/analysis-config.ts";

const CONFIG = VALID_ANALYSIS_CONFIG as AnalysisConfig;

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const POST_E4_FEN = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

// ─── Helpers ─────────────────────────────────────────────

function mkFactInput(overrides: Partial<FactInput> = {}): FactInput {
  return {
    ply: 1,
    moverColor: "w",
    playedMoveUci: "e2e4",
    quality: "Mistake",
    evalAfterPlayed: { type: "cp", value: -100 },
    preMoveFen: START_FEN,
    postMoveFen: POST_E4_FEN,
    preMoveRootEval: { type: "cp", value: 20 },
    preMovePvMoves: [{ uci: "d2d4", san: "d4" }],
    preMovePvStability: "stable",
    mateVerdictKind: null,
    preMovePvId: "pv-pre",
    preMoveRootId: "root-pre",
    preMoveDepth: 20,
    ...overrides,
  };
}

function mkProofEngine(pvId: string): ProofEngine {
  return {
    kind: "engine",
    pvId,
    depth: 20,
    evalBefore: { type: "cp", value: 0 },
    evalAfter: { type: "cp", value: 0 },
  };
}

function mkNode(
  id: string,
  kind: EvidenceNode["kind"],
  opts: { proofs?: readonly any[]; moveRef?: string | null; positionRef?: string } = {},
): EvidenceNode {
  const proof = {
    kind: "mechanical" as const,
    rule: "LEGAL_MOVE" as const,
    squares: ["e2", "e4"],
    pieces: ["P"],
  };
  return {
    id,
    kind,
    confidence: "verified",
    positionRef: opts.positionRef ?? START_FEN,
    moveRef: opts.moveRef ?? null,
    proofs: opts.proofs ?? [proof],
  };
}

function mkPV(id: string, moves: Array<{ uci: string; san: string }>): PVRecord {
  return {
    id,
    rootId: "root-pre",
    rootEval: { type: "cp", value: 0 },
    depth: 20,
    stability: "stable",
    moves: moves.map((m) => ({
      uci: m.uci,
      san: m.san,
      evalAfter: { type: "unknown" as const },
    })),
    createdAt: 1,
  };
}

function mkGame(opts: {
  pvs?: PVRecord[];
  moves?: ClassifiedMove[];
}): AnalyzedGame {
  return {
    pgn: "",
    status: "complete",
    failures: [],
    roots: new Map(),
    pvs: new Map((opts.pvs ?? []).map((p) => [p.id, p])),
    moves: opts.moves ?? [],
    explanations: new Map(),
    localizedExplanations: new Map(),
    refutations: new Map(),
    config: CONFIG,
  };
}

function mkClassifiedMove(
  ply: number,
  quality: QualityLevel,
  san: string = "e4",
): ClassifiedMove {
  return {
    status: "classified",
    ply,
    san,
    quality,
    annotations: [],
    evaluation: { type: "cp", value: 0 },
    expectedScore: null,
    mateVerdict: null,
    classificationVersion: "test",
  };
}

function explained(primary: PlannedExplanation): ExplanationOutput {
  return { status: "explained", primary, secondary: [] };
}

// ═══════════════════════════════════════════════════════════
// extractFacts — LOST_BEST_MOVE
// ═══════════════════════════════════════════════════════════

test("lost_best_move: Inaccuracy fires with stable PV and different best", () => {
  const facts = extractFacts(mkFactInput({ quality: "Inaccuracy" }));
  const lost = facts.find((f) => f.kind === "lost_best_move");
  assert.ok(lost, "expected lost_best_move fact");
  if (lost.kind === "lost_best_move") {
    assert.equal(lost.quality, "Inaccuracy");
    assert.equal(lost.bestMoveUci, "d2d4");
    assert.equal(lost.bestMoveSan, "d4");
    assert.equal(lost.playedMoveUci, "e2e4");
  }
});

test("lost_best_move: Mistake fires", () => {
  const facts = extractFacts(mkFactInput({ quality: "Mistake" }));
  assert.ok(facts.some((f) => f.kind === "lost_best_move"));
});

test("lost_best_move: Blunder fires", () => {
  const facts = extractFacts(mkFactInput({ quality: "Blunder" }));
  assert.ok(facts.some((f) => f.kind === "lost_best_move"));
});

test("lost_best_move: does not fire for Best", () => {
  const facts = extractFacts(mkFactInput({ quality: "Best" }));
  assert.equal(facts.filter((f) => f.kind === "lost_best_move").length, 0);
});

test("lost_best_move: does not fire for Good", () => {
  const facts = extractFacts(mkFactInput({ quality: "Good" }));
  assert.equal(facts.filter((f) => f.kind === "lost_best_move").length, 0);
});

test("lost_best_move: does not fire when played === best", () => {
  const facts = extractFacts(
    mkFactInput({
      quality: "Mistake",
      preMovePvMoves: [{ uci: "e2e4", san: "e4" }],
    }),
  );
  assert.equal(facts.filter((f) => f.kind === "lost_best_move").length, 0);
});

test("lost_best_move: does not fire when PV unstable", () => {
  const facts = extractFacts(
    mkFactInput({
      quality: "Mistake",
      preMovePvStability: "unstable",
    }),
  );
  assert.equal(facts.filter((f) => f.kind === "lost_best_move").length, 0);
});

test("lost_best_move: does not fire when PV empty", () => {
  const facts = extractFacts(
    mkFactInput({
      quality: "Mistake",
      preMovePvMoves: [],
    }),
  );
  assert.equal(facts.filter((f) => f.kind === "lost_best_move").length, 0);
});

// ═══════════════════════════════════════════════════════════
// extractFacts — ALLOWED_OPPONENT_MATE
// ═══════════════════════════════════════════════════════════

test("allowed_mate: fires for blunder that allows new mate", () => {
  const facts = extractFacts(
    mkFactInput({
      quality: "Blunder",
      mateVerdictKind: "lost",
      evalAfterPlayed: { type: "mate", in: 2, winner: "black" },
      preMoveRootEval: { type: "cp", value: 100 },  // not mate for opponent
      postMovePvMoves: [{ uci: "d8h4", san: "Qh4#" }],
      postMovePvStability: "stable",
      postMovePvId: "pv-post",
      postMoveRootId: "root-post",
      postMoveDepth: 20,
    }),
  );
  const allowed = facts.find((f) => f.kind === "allowed_opponent_mate");
  assert.ok(allowed, "expected allowed_opponent_mate fact");
  if (allowed.kind === "allowed_opponent_mate") {
    assert.equal(allowed.opponent, "black");
    assert.equal(allowed.replySan, "Qh4#");
    assert.equal(allowed.mateIn, 2);
  }
});

test("allowed_mate: does not fire when pre-move was already mate for opponent", () => {
  const facts = extractFacts(
    mkFactInput({
      quality: "Blunder",
      mateVerdictKind: "lost",
      evalAfterPlayed: { type: "mate", in: 2, winner: "black" },
      preMoveRootEval: { type: "mate", in: 3, winner: "black" },  // ALREADY mate
      postMovePvMoves: [{ uci: "d8h4", san: "Qh4#" }],
      postMovePvStability: "stable",
      postMovePvId: "pv-post",
      postMoveRootId: "root-post",
      postMoveDepth: 20,
    }),
  );
  assert.equal(facts.filter((f) => f.kind === "allowed_opponent_mate").length, 0);
});

test("allowed_mate: does not fire when mate winner is mover (not opponent)", () => {
  const facts = extractFacts(
    mkFactInput({
      quality: "Blunder",
      mateVerdictKind: "lost",
      evalAfterPlayed: { type: "mate", in: 2, winner: "white" },  // mover
      preMoveRootEval: { type: "cp", value: 100 },
      postMovePvMoves: [{ uci: "d8h4", san: "Qh4#" }],
      postMovePvStability: "stable",
      postMovePvId: "pv-post",
      postMoveRootId: "root-post",
      postMoveDepth: 20,
    }),
  );
  assert.equal(facts.filter((f) => f.kind === "allowed_opponent_mate").length, 0);
});

test("allowed_mate: does not fire when post-move PV missing", () => {
  const facts = extractFacts(
    mkFactInput({
      quality: "Blunder",
      mateVerdictKind: "lost",
      evalAfterPlayed: { type: "mate", in: 2, winner: "black" },
      preMoveRootEval: { type: "cp", value: 100 },
      // postMove* omitted
    }),
  );
  assert.equal(facts.filter((f) => f.kind === "allowed_opponent_mate").length, 0);
});

test("allowed_mate: does not fire when post-move PV unstable", () => {
  const facts = extractFacts(
    mkFactInput({
      quality: "Blunder",
      mateVerdictKind: "lost",
      evalAfterPlayed: { type: "mate", in: 2, winner: "black" },
      preMoveRootEval: { type: "cp", value: 100 },
      postMovePvMoves: [{ uci: "d8h4", san: "Qh4#" }],
      postMovePvStability: "unstable",
      postMovePvId: "pv-post",
      postMoveRootId: "root-post",
      postMoveDepth: 20,
    }),
  );
  assert.equal(facts.filter((f) => f.kind === "allowed_opponent_mate").length, 0);
});

test("allowed_mate: does not fire for quality not Blunder", () => {
  const facts = extractFacts(
    mkFactInput({
      quality: "Mistake",  // not Blunder
      mateVerdictKind: "lost",
      evalAfterPlayed: { type: "mate", in: 2, winner: "black" },
      preMoveRootEval: { type: "cp", value: 100 },
      postMovePvMoves: [{ uci: "d8h4", san: "Qh4#" }],
      postMovePvStability: "stable",
      postMovePvId: "pv-post",
      postMoveRootId: "root-post",
      postMoveDepth: 20,
    }),
  );
  assert.equal(facts.filter((f) => f.kind === "allowed_opponent_mate").length, 0);
});

test("allowed_mate: does not fire when mateVerdict not lost", () => {
  const facts = extractFacts(
    mkFactInput({
      quality: "Blunder",
      mateVerdictKind: "delayed",
      evalAfterPlayed: { type: "mate", in: 2, winner: "black" },
      preMoveRootEval: { type: "cp", value: 100 },
      postMovePvMoves: [{ uci: "d8h4", san: "Qh4#" }],
      postMovePvStability: "stable",
      postMovePvId: "pv-post",
      postMoveRootId: "root-post",
      postMoveDepth: 20,
    }),
  );
  assert.equal(facts.filter((f) => f.kind === "allowed_opponent_mate").length, 0);
});

// ═══════════════════════════════════════════════════════════
// Renderer — LOST_BEST_MOVE
// ═══════════════════════════════════════════════════════════

function buildLostBestPlanAndGame(quality: QualityLevel, bestSan: string) {
  const proof = mkProofEngine("pv-pre");
  const event = mkNode(`lost_best_1`, "state_fact", {
    proofs: [proof],
    moveRef: "e2e4",
  });
  const better = mkNode(`lost_best_better_1`, "consequence", {
    proofs: [proof],
    moveRef: "d2d4",
  });
  const plan: PlannedExplanation = {
    rootCause: event,
    causalChain: [{ mechanism: event, consequence: better }],
    supportingEvidence: [],
    confidence: "verified",
  };
  const graph: EvidenceGraph = {
    nodes: new Map([[event.id, event], [better.id, better]]),
    causalEdges: [],
    metadata: { duplicates: [], sharedRoots: [] },
    rootPositionFen: START_FEN,
    analysisComplete: true,
  };
  const game = mkGame({
    pvs: [mkPV("pv-pre", [{ uci: "d2d4", san: bestSan }])],
    moves: [mkClassifiedMove(1, quality)],
  });
  return { plan, graph, game };
}

test("renderer lost_best: Inaccuracy exact string", () => {
  const { plan, graph, game } = buildLostBestPlanAndGame("Inaccuracy", "d4");
  const out = renderExplanation(explained(plan), graph, game, 1);
  assert.ok(out);
  assert.equal(out!.templateId, "LOST_BEST_MOVE");
  assert.equal(out!.text, "كان d4 أدق من نقلتك.");
});

test("renderer lost_best: Mistake exact string", () => {
  const { plan, graph, game } = buildLostBestPlanAndGame("Mistake", "Nf3");
  const out = renderExplanation(explained(plan), graph, game, 1);
  assert.ok(out);
  assert.equal(out!.text, "كان الأفضل أن تلعب Nf3.");
});

test("renderer lost_best: Blunder exact string", () => {
  const { plan, graph, game } = buildLostBestPlanAndGame("Blunder", "d4");
  const out = renderExplanation(explained(plan), graph, game, 1);
  assert.ok(out);
  assert.equal(out!.text, "كان d4 أفضل بكثير؛ نقلتك كانت خطأً فادحًا.");
});

// ═══════════════════════════════════════════════════════════
// Renderer — ALLOWED_OPPONENT_MATE
// ═══════════════════════════════════════════════════════════

test("renderer allowed_mate: exact string", () => {
  const proof = mkProofEngine("pv-post");
  const event = mkNode(`allowed_mate_1`, "state_fact", {
    proofs: [proof],
    positionRef: POST_E4_FEN,
  });
  const pvNode = mkNode(`allowed_mate_pv_1`, "mechanism", {
    proofs: [proof],
    positionRef: POST_E4_FEN,
  });
  const consequence = mkNode(`allowed_mate_consequence_1`, "consequence", {
    proofs: [proof],
    positionRef: POST_E4_FEN,
  });
  const plan: PlannedExplanation = {
    rootCause: event,
    causalChain: [{ mechanism: pvNode, consequence }],
    supportingEvidence: [],
    confidence: "verified",
  };
  const graph: EvidenceGraph = {
    nodes: new Map([
      [event.id, event],
      [pvNode.id, pvNode],
      [consequence.id, consequence],
    ]),
    causalEdges: [],
    metadata: { duplicates: [], sharedRoots: [] },
    rootPositionFen: START_FEN,
    analysisComplete: true,
  };
  const game = mkGame({
    pvs: [mkPV("pv-post", [{ uci: "d8h4", san: "Qh4#" }])],
  });
  const out = renderExplanation(explained(plan), graph, game, 1);
  assert.ok(out);
  assert.equal(out!.templateId, "ALLOWED_OPPONENT_MATE");
  assert.equal(
    out!.text,
    "بعد نقلتك، أظهر التحليل أن الخصم يستطيع فرض المات بدءًا من Qh4#.",
  );
});

// ═══════════════════════════════════════════════════════════
// Renderer — silence on unsupported / errors
// ═══════════════════════════════════════════════════════════

test("renderer: unknown rootCause.id → null (silent)", () => {
  const mystery = mkNode("unknown_kind_1", "state_fact");
  const plan: PlannedExplanation = {
    rootCause: mystery,
    causalChain: [],
    supportingEvidence: [],
    confidence: "verified",
  };
  const graph: EvidenceGraph = {
    nodes: new Map([[mystery.id, mystery]]),
    causalEdges: [],
    metadata: { duplicates: [], sharedRoots: [] },
    rootPositionFen: START_FEN,
    analysisComplete: true,
  };
  const game = mkGame({});
  const out = renderExplanation(explained(plan), graph, game, 1);
  assert.equal(out, null);
});

test("renderer: lost_best PV missing → ContractViolation", () => {
  const proof = mkProofEngine("pv-missing");
  const event = mkNode(`lost_best_1`, "state_fact", { proofs: [proof] });
  const better = mkNode(`lost_best_better_1`, "consequence", {
    proofs: [proof],
  });
  const plan: PlannedExplanation = {
    rootCause: event,
    causalChain: [{ mechanism: event, consequence: better }],
    supportingEvidence: [],
    confidence: "verified",
  };
  const graph: EvidenceGraph = {
    nodes: new Map([[event.id, event], [better.id, better]]),
    causalEdges: [],
    metadata: { duplicates: [], sharedRoots: [] },
    rootPositionFen: START_FEN,
    analysisComplete: true,
  };
  const game = mkGame({ pvs: [], moves: [mkClassifiedMove(1, "Blunder")] });
  assert.throws(
    () => renderExplanation(explained(plan), graph, game, 1),
    ContractViolation,
  );
});
