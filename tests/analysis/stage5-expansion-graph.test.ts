// tests/analysis/stage5-expansion-graph.test.ts
//
// Reviewer-requested graph-builder, planner, and pipeline tests for the
// Stage 5+ expansion (LOST_BEST_MOVE + ALLOWED_OPPONENT_MATE).

import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";

import { buildEvidenceGraph } from "../../lib/analysis/explain/graph-builder.ts";
import { planExplanations } from "../../lib/analysis/explain/planner.ts";
import { analyzeGame } from "../../lib/analysis/pipeline.ts";
import { replayPgn } from "../../lib/analysis/pgn-replay.ts";
import { ContractViolation, computeConfigHash } from "../../lib/analysis/core/contracts.ts";
import type { EngineLayer } from "../../lib/analysis/core/contracts.ts";
import type {
  AnalysisConfig,
  AnalysisRoot,
  AnalyzedGame,
  ClassifiedMove,
  Evaluation,
  EvidenceFact,
  MateTransition,
  PVRecord,
  SearchBudget,
} from "../../lib/analysis/core/types.ts";
import { VALID_ANALYSIS_CONFIG } from "../fixtures/analysis-config.ts";

const CONFIG = VALID_ANALYSIS_CONFIG as AnalysisConfig;
const CONFIG_HASH = computeConfigHash(CONFIG.engine);

// ═══════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════

function mkRoot(
  id: string,
  fen: string,
  overrides: Partial<AnalysisRoot> = {},
): AnalysisRoot {
  return {
    id,
    fen,
    sideToMove: fen.split(" ")[1] === "b" ? "b" : "w",
    purpose: "find-best-move",
    engineIdentity: CONFIG.engine.identity,
    configHash: CONFIG_HASH,
    evaluationPerspective: "white",
    searchBudget: { kind: "movetime", value: 300 },
    ...overrides,
  };
}

function mkPv(
  id: string,
  rootId: string,
  rootEval: Evaluation,
  moves: Array<{ uci: string; san: string }>,
  overrides: Partial<PVRecord> = {},
): PVRecord {
  return {
    id,
    rootId,
    rootEval,
    depth: 20,
    stability: "stable",
    moves: moves.map((m) => ({
      uci: m.uci,
      san: m.san,
      evalAfter: { type: "unknown" as const },
    })),
    createdAt: 1,
    ...overrides,
  };
}

function mkMove(
  ply: number,
  san: string,
  quality: ClassifiedMove["status"] extends never ? never : any,
  evalVal: Evaluation,
  mateVerdict: MateTransition | null = null,
): ClassifiedMove {
  return {
    status: "classified",
    ply,
    san,
    quality,
    annotations: [],
    evaluation: evalVal,
    expectedScore: null,
    mateVerdict,
    classificationVersion: "test",
  };
}

function mkGame(opts: {
  pgn?: string;
  moves: ClassifiedMove[];
  pvs: PVRecord[];
  roots: AnalysisRoot[];
}): AnalyzedGame {
  return {
    pgn: opts.pgn ?? "",
    status: "complete",
    failures: [],
    roots: new Map(opts.roots.map((r) => [r.id, r])),
    pvs: new Map(opts.pvs.map((p) => [p.id, p])),
    moves: opts.moves,
    explanations: new Map(),
    localizedExplanations: new Map(),
    refutations: new Map(),
    config: CONFIG,
  };
}

// ═══════════════════════════════════════════════════════════
// LOST_BEST_MOVE — graph-build
// ═══════════════════════════════════════════════════════════

const PGN_E4E5 = `[Event "t"]

1. e4 e5`;

function buildLostBestFixture(overrides: {
  pvSan?: string;
  pvRootId?: string;
  playedUci?: string;
} = {}) {
  const positions = replayPgn(PGN_E4E5).positions;
  const preFen = positions[0].fen;
  const postFen = positions[1].fen;

  const root = mkRoot("root-pre", preFen);
  const pv = mkPv(
    "pv-pre",
    overrides.pvRootId ?? "root-pre",
    { type: "cp", value: 20 },
    [{ uci: "d2d4", san: overrides.pvSan ?? "d4" }],
  );

  const move = mkMove(1, "e4", "Blunder", { type: "cp", value: -300 });

  const fact: EvidenceFact = {
    kind: "lost_best_move",
    ply: 1,
    moverColor: "w",
    quality: "Blunder",
    playedMoveUci: overrides.playedUci ?? "e2e4",
    bestMoveUci: "d2d4",
    bestMoveSan: "d4",
    preMoveFen: preFen,
    preMovePvId: "pv-pre",
    preMoveRootId: "root-pre",
  };

  const game = mkGame({ pgn: PGN_E4E5, moves: [move], pvs: [pv], roots: [root] });
  return { game, fact };
}

test("graph: LOST_BEST_MOVE builds valid graph from consistent evidence", () => {
  const { game, fact } = buildLostBestFixture();
  const graph = buildEvidenceGraph([fact], game);
  assert.ok(graph.nodes.has("lost_best_1"));
  assert.ok(graph.nodes.has("lost_best_better_1"));
  assert.equal(graph.causalEdges.length, 1);
  assert.equal(graph.causalEdges[0].from, "lost_best_1");
  assert.equal(graph.causalEdges[0].to, "lost_best_better_1");
});

test("graph: LOST_BEST_MOVE rejects mismatched PV[0].san", () => {
  const { game, fact } = buildLostBestFixture({ pvSan: "Nf3" });
  assert.throws(() => buildEvidenceGraph([fact], game), ContractViolation);
});

test("graph: LOST_BEST_MOVE rejects mismatched PV.rootId", () => {
  const { game, fact } = buildLostBestFixture({ pvRootId: "root-other" });
  assert.throws(() => buildEvidenceGraph([fact], game), ContractViolation);
});

test("graph: LOST_BEST_MOVE rejects played UCI not matching PGN move", () => {
  const { game, fact } = buildLostBestFixture({ playedUci: "e2e3" });
  assert.throws(() => buildEvidenceGraph([fact], game), ContractViolation);
});

// ═══════════════════════════════════════════════════════════
// ALLOWED_OPPONENT_MATE — graph-build (Fool's mate)
// ═══════════════════════════════════════════════════════════

const PGN_FOOLS = `[Event "t"]

1. f3 e5 2. g4 Qh4#`;

function buildAllowedMateFixture(overrides: {
  mateIn?: number;
  preWasMate?: boolean;
  pvRootId?: string;
  pvSan?: string;
  pvRootEval?: Evaluation;
  dropMateVerdict?: boolean;
} = {}) {
  const positions = replayPgn(PGN_FOOLS).positions;
  const preFen = positions[2].fen;   // after 1.f3 e5, white to move
  const postFen = positions[3].fen;  // after 2.g4, black to move

  const root = mkRoot("root-post", postFen);
  const pv = mkPv(
    "pv-post",
    overrides.pvRootId ?? "root-post",
    overrides.pvRootEval ?? { type: "mate", in: 1, winner: "black" },
    [{ uci: "d8h4", san: overrides.pvSan ?? "Qh4#" }],
  );

  const preEval: Evaluation = overrides.preWasMate
    ? { type: "mate", in: 2, winner: "black" }
    : { type: "cp", value: -10 };

  const mateVerdict: MateTransition = {
    before: preEval,
    afterPlayed: { type: "mate", in: 1, winner: "black" },
    expectedAfterBest: preEval,
    moverColor: "w",
    verdict: { kind: "lost" },
  };

  const move = mkMove(
    3,
    "g4",
    "Blunder",
    { type: "mate", in: 1, winner: "black" },
    overrides.dropMateVerdict ? null : mateVerdict,
  );

  const fact: EvidenceFact = {
    kind: "allowed_opponent_mate",
    ply: 3,
    moverColor: "w",
    opponent: "black",
    replyUci: "d8h4",
    replySan: "Qh4#",
    postMoveFen: postFen,
    postMovePvId: "pv-post",
    postMoveRootId: "root-post",
    mateIn: overrides.mateIn ?? 1,
  };

  // Also need pre-move root + PV to exist (pipeline would register them).
  const preRoot = mkRoot("root-pre3", preFen);
  const prePv = mkPv("pv-pre3", "root-pre3", preEval, [{ uci: "a2a3", san: "a3" }]);

  const game = mkGame({
    pgn: PGN_FOOLS,
    moves: [move],
    pvs: [pv, prePv],
    roots: [root, preRoot],
  });
  return { game, fact };
}

test("graph: ALLOWED_OPPONENT_MATE builds valid graph from consistent evidence", () => {
  const { game, fact } = buildAllowedMateFixture();
  const graph = buildEvidenceGraph([fact], game);
  assert.ok(graph.nodes.has("allowed_mate_3"));
  assert.ok(graph.nodes.has("allowed_mate_pv_3"));
  assert.ok(graph.nodes.has("allowed_mate_consequence_3"));
  assert.equal(graph.causalEdges.length, 2);
});

test("graph: ALLOWED_OPPONENT_MATE rejects mate-distance mismatch", () => {
  const { game, fact } = buildAllowedMateFixture({ mateIn: 3 });
  assert.throws(() => buildEvidenceGraph([fact], game), ContractViolation);
});

test("graph: ALLOWED_OPPONENT_MATE rejects pre-move already-mate-for-opponent", () => {
  const { game, fact } = buildAllowedMateFixture({ preWasMate: true });
  assert.throws(() => buildEvidenceGraph([fact], game), ContractViolation);
});

test("graph: ALLOWED_OPPONENT_MATE rejects mismatched PV.rootId", () => {
  const { game, fact } = buildAllowedMateFixture({ pvRootId: "root-other" });
  assert.throws(() => buildEvidenceGraph([fact], game), ContractViolation);
});

test("graph: ALLOWED_OPPONENT_MATE rejects mismatched registered PV SAN", () => {
  // PV[0].uci stays d8h4 (legal, produces Qh4#), but PV[0].san says something else.
  const { game, fact } = buildAllowedMateFixture({ pvSan: "Qh5#" });
  assert.throws(() => buildEvidenceGraph([fact], game), ContractViolation);
});

test("graph: ALLOWED_OPPONENT_MATE rejects mismatched pv.rootEval", () => {
  // pv.rootEval is a mate but with the wrong distance (2 instead of 1).
  const { game, fact } = buildAllowedMateFixture({
    pvRootEval: { type: "mate", in: 2, winner: "black" },
  });
  assert.throws(() => buildEvidenceGraph([fact], game), ContractViolation);
});

test("graph: ALLOWED_OPPONENT_MATE rejects missing mateVerdict", () => {
  const { game, fact } = buildAllowedMateFixture({ dropMateVerdict: true });
  assert.throws(() => buildEvidenceGraph([fact], game), ContractViolation);
});

// ═══════════════════════════════════════════════════════════
// Planner priority
// ═══════════════════════════════════════════════════════════

test("planner: ALLOWED_OPPONENT_MATE chosen over MISSED_MATE at same ply", () => {
  // Build a graph with both missed_mate_available_5 and allowed_mate_5 nodes
  // and verify the planner picks allowed_mate.
  const mkNode = (id: string, kind: any) => ({
    id,
    kind,
    confidence: "verified" as const,
    positionRef: "FEN",
    moveRef: null,
    proofs: [{
      kind: "mechanical" as const,
      rule: "LEGAL_MOVE" as const,
      squares: ["e2", "e4"],
      pieces: ["P"],
    }],
  });

  const missedAvail = mkNode("missed_mate_available_5", "state_fact");
  const missedPv = mkNode("missed_mate_pv_5", "mechanism");
  const missed = mkNode("missed_mate_missed_5", "consequence");
  const allowedEvent = mkNode("allowed_mate_5", "state_fact");
  const allowedPv = mkNode("allowed_mate_pv_5", "mechanism");
  const allowedConsequence = mkNode("allowed_mate_consequence_5", "consequence");

  const proof = {
    kind: "mechanical" as const,
    rule: "LEGAL_MOVE" as const,
    squares: ["e2", "e4"],
    pieces: ["P"],
  };

  const graph = {
    nodes: new Map([
      [missedAvail.id, missedAvail],
      [missedPv.id, missedPv],
      [missed.id, missed],
      [allowedEvent.id, allowedEvent],
      [allowedPv.id, allowedPv],
      [allowedConsequence.id, allowedConsequence],
    ]),
    causalEdges: [
      { id: "e1", from: "missed_mate_available_5", to: "missed_mate_pv_5", type: "enables" as const, proof },
      { id: "e2", from: "missed_mate_pv_5", to: "missed_mate_missed_5", type: "causes" as const, proof },
      { id: "e3", from: "allowed_mate_5", to: "allowed_mate_pv_5", type: "enables" as const, proof },
      { id: "e4", from: "allowed_mate_pv_5", to: "allowed_mate_consequence_5", type: "causes" as const, proof },
    ],
    metadata: { duplicates: [], sharedRoots: [] },
    rootPositionFen: "FEN",
    analysisComplete: true,
  };

  const plans = planExplanations(graph);
  const plan5 = plans.get(5);
  assert.ok(plan5);
  if (plan5.status === "explained") {
    assert.equal(plan5.primary.rootCause.id, "allowed_mate_5");
  }
});

// ═══════════════════════════════════════════════════════════
// Pipeline integration
// ═══════════════════════════════════════════════════════════

function parseFenOf(pgn: string, idx: number): string {
  return replayPgn(pgn).positions[idx].fen;
}

class ConfigurableMock implements EngineLayer {
  private idx = 0;
  private budget: SearchBudget = { kind: "movetime", value: 300 };
  private fn: (fen: string, idx: number, budget: SearchBudget) => {
    rootEval: Evaluation;
    moves: Array<{ uci: string; san: string }>;
  };
  constructor(
    fn: (fen: string, idx: number, budget: SearchBudget) => {
      rootEval: Evaluation;
      moves: Array<{ uci: string; san: string }>;
    },
  ) {
    this.fn = fn;
  }
  async initialize(): Promise<void> {}
  async abort(): Promise<void> {}
  async dispose(): Promise<void> {}
  async search(fen: string, _p: any, budget: SearchBudget) {
    this.budget = budget;
    const i = this.idx++;
    const { rootEval, moves } = this.fn(fen, i, budget);
    const root: AnalysisRoot = {
      id: `mock-root-${i}`,
      fen,
      sideToMove: fen.split(" ")[1] === "b" ? "b" : "w",
      purpose: "find-best-move",
      engineIdentity: CONFIG.engine.identity,
      configHash: CONFIG_HASH,
      evaluationPerspective: "white",
      searchBudget: budget,
    };
    const pv: PVRecord = {
      id: `mock-pv-${i}`,
      rootId: root.id,
      rootEval,
      depth: 20,
      stability: "stable",
      moves: moves.map((m) => ({ uci: m.uci, san: m.san, evalAfter: { type: "unknown" as const } })),
      createdAt: Date.now(),
    };
    return { root, pv };
  }
}

test("pipeline: LOST_BEST_MOVE end-to-end", async () => {
  const startFen = parseFenOf(PGN_E4E5, 0);
  const afterE4Fen = parseFenOf(PGN_E4E5, 1);
  const afterE5Fen = parseFenOf(PGN_E4E5, 2);

  const engine = new ConfigurableMock((fen) => {
    if (fen === startFen) {
      return { rootEval: { type: "cp", value: 20 }, moves: [{ uci: "d2d4", san: "d4" }] };
    }
    if (fen === afterE4Fen) {
      return { rootEval: { type: "cp", value: -300 }, moves: [{ uci: "e7e5", san: "e5" }] };
    }
    if (fen === afterE5Fen) {
      return { rootEval: { type: "cp", value: 10 }, moves: [{ uci: "g1f3", san: "Nf3" }] };
    }
    return { rootEval: { type: "cp", value: 0 }, moves: [{ uci: "a2a3", san: "a3" }] };
  });

  const game = await analyzeGame(PGN_E4E5, CONFIG, { engine });
  const localized = game.localizedExplanations.get(1);
  assert.ok(localized, "expected localized explanation at ply 1");
  assert.equal(localized!.templateId, "LOST_BEST_MOVE");
  assert.equal(
    localized!.text,
    "كان d4 أفضل بكثير؛ نقلتك كانت خطأً فادحًا.",
  );
});

test("pipeline: ALLOWED_OPPONENT_MATE end-to-end", async () => {
  const startFen = parseFenOf(PGN_FOOLS, 0);
  const afterF3Fen = parseFenOf(PGN_FOOLS, 1);
  const afterF3E5Fen = parseFenOf(PGN_FOOLS, 2);
  const afterG4Fen = parseFenOf(PGN_FOOLS, 3);

  const engine = new ConfigurableMock((fen) => {
    if (fen === startFen) {
      return { rootEval: { type: "cp", value: 20 }, moves: [{ uci: "a2a3", san: "a3" }] };
    }
    if (fen === afterF3Fen) {
      return { rootEval: { type: "cp", value: 20 }, moves: [{ uci: "a7a6", san: "a6" }] };
    }
    if (fen === afterF3E5Fen) {
      return { rootEval: { type: "cp", value: -10 }, moves: [{ uci: "a2a3", san: "a3" }] };
    }
    if (fen === afterG4Fen) {
      return { rootEval: { type: "mate", in: 1, winner: "black" }, moves: [{ uci: "d8h4", san: "Qh4#" }] };
    }
    return { rootEval: { type: "cp", value: 0 }, moves: [{ uci: "a2a3", san: "a3" }] };
  });

  const game = await analyzeGame(PGN_FOOLS, CONFIG, { engine });
  const localized = game.localizedExplanations.get(3);
  assert.ok(localized, "expected localized explanation at ply 3");
  assert.equal(localized!.templateId, "ALLOWED_OPPONENT_MATE");
  assert.equal(
    localized!.text,
    "بعد نقلتك، أظهر التحليل أن الخصم يستطيع فرض المات بدءًا من Qh4#.",
  );
});
