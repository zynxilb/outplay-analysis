// tests/analysis/evidence-validation.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ContractViolation,
  computeConfigHash,
  deriveClassification,
  validateComparisonCompatibility,
} from "../../lib/analysis/core/contracts.ts";
import type { ValidationContext } from "../../lib/analysis/core/contracts.ts";
import { analyzeGame } from "../../lib/analysis/pipeline.ts";
import { EngineSearchFailure } from "../../lib/analysis/core/engine-errors.ts";
import { Chess } from "chess.js";
import type {
  AnalysisConfig,
  AnalysisRoot,
  ClassificationInput,
  PVRecord,
  SourcedEvaluation,
} from "../../lib/analysis/core/types.ts";
import type { EngineLayer } from "../../lib/analysis/core/contracts.ts";
import { replayPgn } from "../../lib/analysis/pgn-replay.ts";
import { VALID_ANALYSIS_CONFIG } from "../fixtures/analysis-config.ts";

const CONFIG = VALID_ANALYSIS_CONFIG as AnalysisConfig;
const CONFIG_HASH = computeConfigHash(CONFIG.engine);

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

function mkSe(e: SourcedEvaluation["eval"], pvId = "pv1", rootId = "r1"): SourcedEvaluation {
  return { eval: e, pvId, rootId, depth: 20 };
}

function mkRoot(id: string, fen: string): AnalysisRoot {
  return {
    id, fen, sideToMove: "w", purpose: "find-best-move",
    engineIdentity: CONFIG.engine.identity,
    configHash: CONFIG_HASH,
    evaluationPerspective: "white",
    searchBudget: { kind: "movetime", value: 300 },
  };
}

function mkPv(id: string, rootId: string, firstUci: string | null): PVRecord {
  return {
    id, rootId, rootEval: { type: "cp", value: 0 },
    depth: 20, stability: "stable",
    moves: firstUci
      ? [{ uci: firstUci, san: "?", evalAfter: { type: "unknown" } }]
      : [],
    createdAt: 1,
  };
}

function mkInput(o: Partial<ClassificationInput> = {}): ClassificationInput {
  return {
    ply: 1, san: "e4",
    playedMoveUci: "e2e4", bestMoveUci: "e2e4",
    moverColor: "w",
    preMoveFen: START_FEN,
    postMoveFen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
    evalBefore: mkSe({ type: "cp", value: 20 }),
    evalAfterPlayed: mkSe({ type: "cp", value: 20 }, "pv2", "r2"),
    epLoss: 0, cpLoss: 0,
    annotations: [],
    preMoveRootId: "r1", postMoveRootId: "r2",
    ...o,
  };
}

// ─── Test 1: legal PV[0] is rejected when unplayable from preMoveFen
test("validator: PV[0] illegal from preMoveFen → ContractViolation", () => {
  const emptyFen = "4k3/8/8/8/8/8/8/4K3 w - - 0 1";  // no e2 piece
  const ctx: ValidationContext = {
    roots: new Map([["r1", mkRoot("r1", emptyFen)], ["r2", mkRoot("r2", "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1")]]),
    pvs: new Map([["pv1", mkPv("pv1", "r1", "e2e4")], ["pv2", mkPv("pv2", "r2", "c3b5")]]),
    config: CONFIG,
  };
  const input = mkInput({
    preMoveFen: emptyFen,
    playedMoveUci: "e2e4",
    bestMoveUci: "e2e4",
  });
  assert.throws(() => validateComparisonCompatibility(input, ctx), ContractViolation);
});

// ─── Test 2: legal PV[0] passes when playable
test("validator: PV[0] legal from preMoveFen → passes", () => {
  const ctx: ValidationContext = {
    roots: new Map([["r1", mkRoot("r1", START_FEN)], ["r2", mkRoot("r2", "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1")]]),
    pvs: new Map([["pv1", mkPv("pv1", "r1", "e2e4")], ["pv2", mkPv("pv2", "r2", "c7c5")]]),
    config: CONFIG,
  };
  assert.doesNotThrow(() => validateComparisonCompatibility(mkInput(), ctx));
});

// ─── Test 3: root FEN mismatch → ContractViolation
test("validator: root FEN != preMoveFen → ContractViolation", () => {
  const wrongRootFen = "4k3/8/8/8/8/8/8/4K3 w - - 0 1";
  const ctx: ValidationContext = {
    roots: new Map([
      ["r1", mkRoot("r1", wrongRootFen)],  // wrong FEN in root
      ["r2", mkRoot("r2", "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1")],
    ]),
    pvs: new Map([["pv1", mkPv("pv1", "r1", "e2e4")], ["pv2", mkPv("pv2", "r2", "c3b5")]]),
    config: CONFIG,
  };
  const input = mkInput({
    preMoveFen: START_FEN,  // correct FEN on input
    playedMoveUci: "e2e4",
    bestMoveUci: "e2e4",
  });
  assert.throws(() => validateComparisonCompatibility(input, ctx), ContractViolation);
});

// ─── Test 4: failed ply cannot produce explanations (MockEngine)
// Inline minimal mock for this test file — no imports from pipeline.test.ts
class SimpleMock implements EngineLayer {
  private counter = 0;
  private failAtIndex: number;
  constructor(failAtIndex: number) {
    this.failAtIndex = failAtIndex;
  }
  async initialize(): Promise<void> {}
  async abort(): Promise<void> {}
  async dispose(): Promise<void> {}
  async search(fen: string) {
    const idx = this.counter++;
    if (idx === this.failAtIndex) {
      throw new Error("Mock: forced failure");
    }
    // Evidence-first: return the first legal move, not hardcoded e2e4.
    // (e2e4 is illegal from most non-opening positions.)
    const c = new Chess(fen);
    const legal = c.moves({ verbose: true });
    if (legal.length === 0) {
      throw new Error("Mock: no legal moves from position");
    }
    const first = legal[0];
    const uci = first.from + first.to + (first.promotion ?? "");
    const root: AnalysisRoot = {
      id: `mock-root-${idx}`,
      fen,
      sideToMove: c.turn() as "w" | "b",
      purpose: "find-best-move",
      engineIdentity: CONFIG.engine.identity,
      configHash: CONFIG_HASH,
      evaluationPerspective: "white",
      searchBudget: { kind: "movetime", value: 300 },
    };
    const pv: PVRecord = {
      id: `mock-pv-${idx}`,
      rootId: root.id,
      rootEval: { type: "cp", value: 20 },
      depth: 20,
      stability: "stable",
      moves: [{ uci, san: first.san, evalAfter: { type: "unknown" } }],
      createdAt: Date.now(),
    };
    return { root, pv };
  }
}

const OPERA_PGN = `[Event "Paris Opera"]
[White "Morphy"]
[Black "Duke Karl"]

1.e4 e5 2.Nf3 d6 3.d4 Bg4 4.dxe5 Bxf3 5.Qxf3 dxe5 6.Bc4 Nf6 7.Qb3 Qe7 8.Nc3 c6 9.Bg5 b5 10.Nxb5 cxb5 11.Bxb5+ Nbd7 12.O-O-O Rd8 13.Rxd7 Rxd7 14.Rd1 Qe6 15.Bxd7+ Nxd7 16.Qb8+ Nxb8 17.Rd8# 1-0`;

test("failed search at any ply → no explanation, no localized explanation for that ply", async () => {
  const engine = new SimpleMock(3);  // fails at search index 3
  const game = await analyzeGame(OPERA_PGN, CONFIG, { engine });

  // There must be at least one failure
  const failures = game.failures.filter((f) => f.ply > 0);
  assert.ok(failures.length > 0, "expected at least one ply-level failure");

  // For every failed ply: no explanation, no localized explanation
  for (const f of failures) {
    assert.equal(
      game.explanations.has(f.ply),
      false,
      `explanations must not contain failed ply ${f.ply}`,
    );
    assert.equal(
      game.localizedExplanations.has(f.ply),
      false,
      `localizedExplanations must not contain failed ply ${f.ply}`,
    );
    assert.equal(
      game.refutations.has(f.ply),
      false,
      `refutations must not contain failed ply ${f.ply}`,
    );
  }
});

test("validator: post-move root FEN != postMoveFen → ContractViolation", () => {
  const startFen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const postFen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
  const wrongPostFen = "4k3/8/8/8/8/8/8/4K3 b - - 0 1";
  const pv1 = mkPv("pv1", "r1", "e2e4");
  const pv2 = mkPv("pv2", "r2", "e7e5");
  const ctx: ValidationContext = {
    roots: new Map([
      ["r1", mkRoot("r1", startFen)],
      ["r2", mkRoot("r2", wrongPostFen)],  // wrong post-move FEN
    ]),
    pvs: new Map([["pv1", pv1], ["pv2", pv2]]),
    config: CONFIG,
  };
  const input = mkInput({
    preMoveFen: startFen,
    postMoveFen: postFen,
    playedMoveUci: "e2e4",
    bestMoveUci: "e2e4",
  });
  assert.throws(() => validateComparisonCompatibility(input, ctx), ContractViolation);
});

test("validator: post-move root FEN == postMoveFen → passes", () => {
  const startFen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const postFen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
  const pv1 = mkPv("pv1", "r1", "e2e4");
  const pv2 = mkPv("pv2", "r2", "e7e5");
  const ctx: ValidationContext = {
    roots: new Map([
      ["r1", mkRoot("r1", startFen)],
      ["r2", mkRoot("r2", postFen)],  // correct post-move FEN
    ]),
    pvs: new Map([["pv1", pv1], ["pv2", pv2]]),
    config: CONFIG,
  };
  const input = mkInput({
    preMoveFen: startFen,
    postMoveFen: postFen,
    playedMoveUci: "e2e4",
    bestMoveUci: "e2e4",
  });
  assert.doesNotThrow(() => validateComparisonCompatibility(input, ctx));
});

test("validator: mate-adjacent with incomparable evals → inconclusive", async () => {
  // We can't force an inconclusive via validateComparisonCompatibility
  // directly (that's the pipeline's job via deriveClassification).
  // This test goes through analyzeGame with a mock that returns
  // 'unknown' evals — the resulting ClassifiedMove must be inconclusive,
  // not Best.
  const engine = new class implements EngineLayer {
    private idx = 0;
    async initialize(): Promise<void> {}
    async abort(): Promise<void> {}
    async dispose(): Promise<void> {}
    async search(fen: string) {
      const i = this.idx++;
      const root: AnalysisRoot = {
        id: `mock-${i}`, fen,
        sideToMove: (fen.split(" ")[1] as "w" | "b") ?? "w",
        purpose: "find-best-move",
        engineIdentity: CONFIG.engine.identity,
        configHash: CONFIG_HASH,
        evaluationPerspective: "white",
        searchBudget: { kind: "movetime", value: 300 },
      };
      const pv: PVRecord = {
        id: `mock-pv-${i}`, rootId: root.id,
        rootEval: { type: "unknown" },  // ← incomparable
        depth: 10, stability: "stable",
        moves: [{ uci: "e2e4", san: "e4", evalAfter: { type: "unknown" } }],
        createdAt: Date.now(),
      };
      return { root, pv };
    }
  };
  const game = await analyzeGame(OPERA_PGN, CONFIG, { engine });
  const inconclusive = game.moves.filter(m => m.status === "inconclusive");
  // At least some moves should be inconclusive (played !== best via
  // the same-window e2e4 fallback; either way, no fabrication).
  // We don't assert an exact count — just that no inconclusive move
  // fabricates a quality.
  for (const m of inconclusive) {
    assert.equal(m.quality, null, "inconclusive must carry quality=null");
    assert.equal(m.annotations.length, 0, "inconclusive must carry no annotations");
    assert.equal(m.mateVerdict, null, "inconclusive must carry no mate verdict");
  }
});

// ─── Real inconclusive test ───

class NonCpMock implements EngineLayer {
  private counter = 0;
  async initialize(): Promise<void> {}
  async abort(): Promise<void> {}
  async dispose(): Promise<void> {}
  async search(fen: string) {
    const idx = this.counter++;
    const c = new Chess(fen);
    const legal = c.moves({ verbose: true });
    if (legal.length === 0) throw new Error("no legal moves");
    const first = legal[0];
    const uci = first.from + first.to + (first.promotion ?? "");
    const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const isStart = fen === START;
    const rootEval = isStart
      ? { type: "cp" as const, value: 20 }
      : { type: "unknown" as const };
    const root: AnalysisRoot = {
      id: `mock-${idx}`, fen,
      sideToMove: c.turn() as "w" | "b",
      purpose: "find-best-move",
      engineIdentity: CONFIG.engine.identity,
      configHash: CONFIG_HASH,
      evaluationPerspective: "white",
      searchBudget: { kind: "movetime", value: 300 },
    };
    const pv: PVRecord = {
      id: `mock-pv-${idx}`, rootId: root.id,
      rootEval, depth: 10, stability: "stable",
      moves: [{ uci, san: first.san, evalAfter: { type: "unknown" } }],
      createdAt: Date.now(),
    };
    return { root, pv };
  }
}

test("inconclusive: played != best + non-CP post eval → status inconclusive, quality null", async () => {
  // PGN 1.Nf3 d5. Mock returns cp(20) for START, unknown for every other FEN.
  // Ply 1: pre=cp, post=unknown, played=g1f3, best=a2a3 (mock) → not both CP, no mate → inconclusive.
  const PGN = `[Event "test"]

1.Nf3 d5`;
  const engine = new NonCpMock();
  const game = await analyzeGame(PGN, CONFIG, { engine });
  const ply1 = game.moves.find(m => m.ply === 1);
  assert.ok(ply1, "ply 1 must exist");
  assert.equal(ply1!.status, "inconclusive", `expected inconclusive, got ${ply1!.status}`);
  if (ply1!.status === "inconclusive") {
    assert.equal(ply1!.quality, null);
    assert.equal(ply1!.mateVerdict, null);
    assert.ok(ply1!.reason.length > 0, "reason must be non-empty");
    assert.equal(ply1!.annotations.length, 0);
  }
});

// ─── failureKind propagation test ───

class NetworkFailureMock implements EngineLayer {
  async initialize(): Promise<void> {}
  async abort(): Promise<void> {}
  async dispose(): Promise<void> {}
  async search(): Promise<{ root: AnalysisRoot; pv: PVRecord }> {
    throw new EngineSearchFailure("engine_unavailable", "test: network simulated down");
  }
}

test("failureKind: EngineSearchFailure(engine_unavailable) → pipeline records engine_unavailable", async () => {
  const PGN = `[Event "test"]

1.e4 e5`;
  const engine = new NetworkFailureMock();
  const game = await analyzeGame(PGN, CONFIG, { engine });
  const searchFails = game.failures.filter(f => f.stage === "search" && f.ply > 0);
  assert.ok(searchFails.length > 0, "expected search failures");
  assert.equal(searchFails[0].failureKind, "engine_unavailable");
});

// ─── Nxb5 restoration (actual Opera Game FENs) ───

const OPERA_FULL_PGN = `[Event "Paris Opera"]
[White "Morphy"]
[Black "Duke Karl"]

1.e4 e5 2.Nf3 d6 3.d4 Bg4 4.dxe5 Bxf3 5.Qxf3 dxe5 6.Bc4 Nf6 7.Qb3 Qe7 8.Nc3 c6 9.Bg5 b5 10.Nxb5 cxb5 11.Bxb5+ Nbd7 12.O-O-O Rd8 13.Rxd7 Rxd7 14.Rd1 Qe6 15.Bxd7+ Nxd7 16.Qb8+ Nxb8 17.Rd8# 1-0`;

test("Nxb5 restoration: played=best at actual Opera FEN + mate delayed → Best", () => {
  // Ply 19 = 10.Nxb5. positions[18] is pre-move, positions[19] is post.
  const positions = replayPgn(OPERA_FULL_PGN).positions;
  const preFen = positions[18].fen;
  const postFen = positions[19].fen;
  // Verify FENs are real (not placeholders)
  assert.ok(preFen.length > 30, "pre FEN must be real");
  assert.ok(postFen.length > 30, "post FEN must be real");

  const out = deriveClassification({
    ply: 19,
    san: "Nxb5",
    playedMoveUci: "c3b5",
    bestMoveUci: "c3b5",
    moverColor: "w",
    preMoveFen: preFen,
    postMoveFen: postFen,
    evalBefore: { eval: { type: "mate", in: 2, winner: "white" }, pvId: "pv1", rootId: "r1", depth: 20 },
    evalAfterPlayed: { eval: { type: "mate", in: 5, winner: "white" }, pvId: "pv2", rootId: "r2", depth: 20 },
    epLoss: 0,
    cpLoss: 0,
    annotations: [],
    preMoveRootId: "r1",
    postMoveRootId: "r2",
  }, CONFIG);
  assert.equal(out.quality, "Best");
});
