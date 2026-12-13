// lib/analysis/pipeline.ts
// Analysis pipeline orchestrator.
//
// Stage 4 final: search loop + classification + fail-soft + cancellation
// + fatal detection + provenance validation.
//
// Key invariants enforced here:
//   - Fatal engine errors (crash/disposed/timeout) STOP further searches
//     in both pre-move and post-move paths.
//   - AbortSignal + AbortError from engine.abort() stop the analysis
//     and are NOT treated as ordinary recoverable failures.
//   - Every returned AnalysisRoot.fen must match the FEN that was
//     actually searched (else the root is discarded).
//   - validateComparisonCompatibility() is called before classification.
//   - Search reuse: position N's post-search = position N+1's pre-search.

import { Chess } from "chess.js";
import type { ImportWarning } from "./core/types.ts";
import type {
  AnalysisConfig,
  AnalyzedGame,
  AnalysisFailure,
  AnalysisRoot,
  ClassifiedMove,
  EvidenceGraph,
  ExplanationOutput,
  LocalizedExplanation,
  PVRecord,
  RefutationLine,
  RulesSourcedEvaluation,
  SourcedEvaluation,
  TerminalEvaluation,
  SearchBudget,
  ClassificationInput,
} from "./core/types.ts";
import {
  ContractViolation,
  validateAnalysisConfig,
  validateComparisonCompatibility,
  validateRulesSourcedEvaluation,
  type EngineLayer,
  type ValidationContext,
} from "./core/contracts.ts";
import { renderExplanation } from "./explain/renderer.ts";
import { buildRefutations } from "./explain/refutation-builder.ts";
import { extractFacts, type EvidenceFact } from "./explain/evidence-providers.ts";
import { buildEvidenceGraph } from "./explain/graph-builder.ts";
import { planExplanations } from "./explain/planner.ts";
import { StockfishAdapter } from "./engine/stockfish.ts";
import { createClassificationLayer } from "./classify/adapter.ts";
import { EngineSearchFailure } from "./core/engine-errors.ts";

// ═══════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════

import { replayPgn, type ReplayPosition, type ReplayResult } from "./pgn-replay.ts";
export { replayPgn };
export type { ReplayPosition, ReplayResult };

export interface AnalyzeOptions {
  readonly engine?: EngineLayer;
  readonly budgetOverride?: SearchBudget;
  readonly signal?: AbortSignal;
}

// ═══════════════════════════════════════════════════════════
// Terminal detection
// ═══════════════════════════════════════════════════════════

interface TerminalInfo {
  readonly eval: TerminalEvaluation;
  readonly fen: string;
}

function detectTerminal(fen: string): TerminalInfo | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) {
    const stm = fen.trim().split(/\s+/)[1];
    const winner = stm === "w" ? "black" : "white";
    return { eval: { type: "terminal", kind: "checkmate", winner }, fen };
  }
  if (chess.isStalemate()) {
    return { eval: { type: "terminal", kind: "stalemate" }, fen };
  }
  if (chess.isInsufficientMaterial()) {
    return { eval: { type: "terminal", kind: "draw" }, fen };
  }
  return null;
}

// ═══════════════════════════════════════════════════════════
// Error classification
// ═══════════════════════════════════════════════════════════

function isAbortError(e: unknown): boolean {
  if (e instanceof Error && e.name === "AbortError") return true;
  // DOMException is also an Error in modern browsers
  if (typeof DOMException !== "undefined" && e instanceof DOMException) {
    return e.name === "AbortError";
  }
  return false;
}

function isFatalError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return /crash|disposed|timeout|Stockfish:/i.test(msg);
}

// ═══════════════════════════════════════════════════════════
// Search helper — returns a discriminated outcome
// ═══════════════════════════════════════════════════════════

type SearchOutcome =
  | { readonly kind: "ok"; readonly root: AnalysisRoot; readonly pv: PVRecord }
  | { readonly kind: "aborted" }
  | { readonly kind: "fatal"; readonly reason: string }
  | { readonly kind: "recoverable"; readonly reason: string; readonly failureKind?: "insufficient_evidence" | "engine_unavailable" | "invalid_evidence" | null };

async function runSearch(
  engine: EngineLayer,
  fen: string,
  budget: SearchBudget,
  label: "pre" | "post",
  ply: number,
): Promise<SearchOutcome> {
  try {
    const { root, pv } = await engine.search(fen, "find-best-move", budget);
    // Root FEN must match the searched FEN — reject otherwise.
    if (root.fen !== fen) {
      return {
        kind: "recoverable",
        reason: `${label}-move search at ply ${ply}: root.fen "${root.fen}" != searched fen "${fen}"`,
        failureKind: "invalid_evidence",
      };
    }
    return { kind: "ok", root, pv };
  } catch (e) {
    if (isAbortError(e)) return { kind: "aborted" };
    const msg = e instanceof Error ? e.message : String(e);
    if (isFatalError(e)) return { kind: "fatal", reason: msg };
    if (e instanceof EngineSearchFailure) {
      return {
        kind: "recoverable",
        reason: msg,
        failureKind: e.failureKind,
      };
    }
    return { kind: "recoverable", reason: msg };
  }
}

// ═══════════════════════════════════════════════════════════
// Cancellable search wrapper
// ═══════════════════════════════════════════════════════════

/**
 * Run a search with external cancellation support.
 *
 * When signal is provided:
 *   - Registers an abort listener BEFORE the search starts.
 *   - The listener calls engine.abort() so the active Stockfish search
 *     stops (not just observed as aborted after it completes).
 *   - After the search resolves, rechecks signal.aborted — if abort
 *     fired between search return and the await resume, we still
 *     report aborted.
 *   - Removes the listener on exit (success, throw, or abort).
 *
 * When signal is absent, behaves exactly like runSearch().
 */
async function runSearchWithCancellation(
  engine: EngineLayer,
  signal: AbortSignal | undefined,
  fen: string,
  budget: SearchBudget,
  label: "pre" | "post",
  ply: number,
): Promise<SearchOutcome> {
  if (!signal) {
    return runSearch(engine, fen, budget, label, ply);
  }

  // Fast path: already aborted
  if (signal.aborted) return { kind: "aborted" };

  const abortHandler = () => {
    // Best-effort: engine may already be idle; swallow rejections.
    void Promise.resolve(engine.abort()).catch(() => {});
  };
  signal.addEventListener("abort", abortHandler, { once: true });

  try {
    const outcome = await runSearch(engine, fen, budget, label, ply);
    // Post-await recheck: if the signal fired after the engine search
    // returned a result (e.g., between resolve and this line), treat
    // as aborted — the caller asked to stop; we should not use the
    // result.
    if (signal.aborted) return { kind: "aborted" };
    return outcome;
  } finally {
    signal.removeEventListener("abort", abortHandler);
  }
}

// ═══════════════════════════════════════════════════════════
// Localization loop
// ═══════════════════════════════════════════════════════════

/**
 * Function shape accepted by `localizeAll`. Matches `renderExplanation`.
 * Exported so tests can substitute a stub without expanding the public
 * `AnalyzeOptions` API.
 */
export type RendererFn = (
  output: ExplanationOutput,
  graph: EvidenceGraph,
  game: AnalyzedGame,
  ply: number,
) => LocalizedExplanation | null;

/**
 * Localize every explained ply. Records template-level `ContractViolation`
 * (a planner bug) as an `"explanation"` failure at the offending ply and
 * skips that ply; other plies continue. Any other error is rethrown so
 * the caller can decide how to record it.
 *
 * Exported for testing only — production code uses `renderExplanation`
 * via `analyzeGame`.
 */
export function localizeAll(
  explanations: ReadonlyMap<number, ExplanationOutput>,
  graph: EvidenceGraph,
  game: AnalyzedGame,
  render: RendererFn,
  failures: AnalysisFailure[],
): Map<number, LocalizedExplanation> {
  const result = new Map<number, LocalizedExplanation>();
  for (const [ply, output] of explanations) {
    try {
      const localized = render(output, graph, game, ply);
      if (localized !== null) result.set(ply, localized);
    } catch (e) {
      if (e instanceof ContractViolation) {
        failures.push({ ply, stage: "explanation", failureKind: null, reason: e.detail });
      } else {
        throw e;
      }
    }
  }
  return result;
}

// ═══════════════════════════════════════════════════════════
// analyzeGame
// ═══════════════════════════════════════════════════════════

export async function analyzeGame(
  pgn: string,
  config: AnalysisConfig,
  options: AnalyzeOptions = {},
): Promise<AnalyzedGame> {
  validateAnalysisConfig(config);

  const failures: AnalysisFailure[] = [];
  const signal = options.signal;

  // Early abort check
  if (signal?.aborted) {
    failures.push({
      ply: 0,
      stage: "search",
      failureKind: null,
      reason: "Analysis cancelled before start",
    });
    return emptyResult(pgn, config, failures);
  }

  // Parse PGN
  let replay: ReplayResult;
  try {
    replay = replayPgn(pgn);
  } catch (e) {
    failures.push({
      ply: 0,
      stage: "pgn_parse",
      failureKind: null,
      reason: e instanceof Error ? e.message : String(e),
    });
    return emptyResult(pgn, config, failures);
  }

  const positions = replay.positions;
  const budget: SearchBudget = options.budgetOverride ?? {
    kind: "movetime",
    value: config.budgets.initialTargetMs,
  };

  const ownsEngine = !options.engine;
  const engine: EngineLayer = options.engine ?? new StockfishAdapter();

  try {
    await engine.initialize(config.engine);
  } catch (e) {
    failures.push({
      ply: 0,
      stage: "search", failureKind: null,
      reason: `Engine initialize failed: ${e instanceof Error ? e.message : String(e)}`,
    });
    return emptyResult(pgn, config, failures, replay.warnings);
  }

  try {
    const roots = new Map<string, AnalysisRoot>();
    const pvs = new Map<string, PVRecord>();
    const moves: ClassifiedMove[] = [];
    const classificationLayer = createClassificationLayer();
    const allFacts: EvidenceFact[] = [];
    const plyToPrePvId = new Map<number, string>();

    let prevSearch: { root: AnalysisRoot; pv: PVRecord } | null = null;
    let stopped = false; // set by fatal/abort to break outer loop cleanly

    for (let i = 0; i < positions.length - 1; i++) {
      if (stopped) break;

      // Abort check between iterations
      if (signal?.aborted) {
        failures.push({
          ply: positions[i].ply,
          stage: "search", failureKind: null,
          reason: `Analysis cancelled before ply ${positions[i + 1].ply}`,
        });
        stopped = true;
        break;
      }

      const fromPos = positions[i];
      const toPos = positions[i + 1];
      const plyNum = toPos.ply;
      const playedMoveUci = toPos.playedMoveUci;
      if (!playedMoveUci) continue;

      // ── PRE-MOVE search ────────────────────────────────
      let preSearch = prevSearch;
      if (!preSearch) {
        const outcome = await runSearchWithCancellation(engine, signal, fromPos.fen, budget, "pre", plyNum);
        if (outcome.kind === "aborted") {
          failures.push({ ply: plyNum, stage: "search", failureKind: null, reason: `Analysis cancelled during pre-move search` });
          stopped = true;
          break;
        }
        if (outcome.kind === "fatal") {
          failures.push({ ply: plyNum, stage: "search", failureKind: "engine_unavailable", reason: `Fatal engine failure during pre-move search: ${outcome.reason}` });
          failures.push({ ply: plyNum, stage: "search", failureKind: "engine_unavailable", reason: `Fatal engine failure; stopping analysis` });
          stopped = true;
          break;
        }
        if (outcome.kind === "recoverable") {
          failures.push({ ply: plyNum, stage: "search", failureKind: outcome.failureKind ?? null, reason: `Pre-move search failed: ${outcome.reason}` });
          prevSearch = null;
          continue;
        }
        preSearch = { root: outcome.root, pv: outcome.pv };
        roots.set(outcome.root.id, outcome.root);
        pvs.set(outcome.pv.id, outcome.pv);
      }

      // Record pre-move PV id for refutation building.
      plyToPrePvId.set(plyNum, preSearch!.pv.id);

      // ── POST-MOVE: terminal or engine search ───────────
      const terminal = detectTerminal(toPos.fen);
      let postSearch: { root: AnalysisRoot; pv: PVRecord } | null = null;
      let rulesSourced: RulesSourcedEvaluation | null = null;

      if (terminal) {
        try {
          validateRulesSourcedEvaluation({
            eval: terminal.eval,
            fen: terminal.fen,
            rulesSource: "chess.js",
          });
        } catch (e) {
          failures.push({ ply: plyNum, stage: "terminal_validation", failureKind: null, reason: e instanceof Error ? e.message : String(e) });
          prevSearch = null;
          continue;
        }
        rulesSourced = { eval: terminal.eval, fen: terminal.fen, rulesSource: "chess.js" };
      } else {
        const outcome = await runSearchWithCancellation(engine, signal, toPos.fen, budget, "post", plyNum);
        if (outcome.kind === "aborted") {
          failures.push({ ply: plyNum, stage: "search", failureKind: null, reason: `Analysis cancelled during post-move search` });
          stopped = true;
          break;
        }
        if (outcome.kind === "fatal") {
          failures.push({ ply: plyNum, stage: "search", failureKind: "engine_unavailable", reason: `Fatal engine failure during post-move search: ${outcome.reason}` });
          failures.push({ ply: plyNum, stage: "search", failureKind: null, reason: `Fatal engine failure; stopping analysis` });
          stopped = true;
          break;
        }
        if (outcome.kind === "recoverable") {
          failures.push({ ply: plyNum, stage: "search", failureKind: outcome.failureKind ?? null, reason: `Post-move search failed: ${outcome.reason}` });
          prevSearch = null;
          continue;
        }
        postSearch = { root: outcome.root, pv: outcome.pv };
        roots.set(outcome.root.id, outcome.root);
        pvs.set(outcome.pv.id, outcome.pv);
      }

      // ── Loss computation ───────────────────────────────
      const evalBeforeCP = preSearch.pv.rootEval;
      const evalAfterAny = rulesSourced ? rulesSourced.eval : postSearch!.pv.rootEval;
      let epLoss = 0, cpLoss = 0;

      if (evalBeforeCP.type === "cp" && evalAfterAny.type === "cp") {
        const moverColor = fromPos.sideToMove;
        const moverBefore = moverColor === "w" ? evalBeforeCP.value : -evalBeforeCP.value;
        const moverAfter = moverColor === "w" ? evalAfterAny.value : -evalAfterAny.value;
        cpLoss = Math.max(0, moverBefore - moverAfter);
        const epB = 1 / (1 + Math.exp(-config.evaluation.epCoefficient * moverBefore));
        const epA = 1 / (1 + Math.exp(-config.evaluation.epCoefficient * moverAfter));
        epLoss = Math.max(0, epB - epA);
      }

      // ── Build ClassificationInput ──────────────────────
      const moverColor = fromPos.sideToMove;
      const preSourced: SourcedEvaluation = {
        eval: preSearch.pv.rootEval,
        pvId: preSearch.pv.id,
        rootId: preSearch.root.id,
        depth: preSearch.pv.depth,
      };
      const postSourced: SourcedEvaluation | RulesSourcedEvaluation = rulesSourced ?? {
        eval: postSearch!.pv.rootEval,
        pvId: postSearch!.pv.id,
        rootId: postSearch!.root.id,
        depth: postSearch!.pv.depth,
      };

      // Evidence-first: the engine must never invent a best move.
      // Previously, `bestMoveUci: preSearch.pv.moves[0]?.uci ?? playedMoveUci`
      // manufactured a "played === best" equality when the PV was empty,
      // producing confident classifications without verified evidence.
      // Now: missing PV[0] → recoverable failure at this ply. The UI
      // shows "لم تُحلل هذه النقلة" — honest abstention.
      const preBestUci = preSearch.pv.moves[0]?.uci;
      if (!preBestUci) {
        failures.push({
          ply: plyNum,
          stage: "search",
          failureKind: null,
          reason: `Missing PV[0] — cannot classify without a verified engine best move`,
        });
        prevSearch = null;
        continue;
      }

      const classificationInput: ClassificationInput = {
        ply: plyNum,
        san: toPos.san,
        playedMoveUci,
        bestMoveUci: preBestUci,
        moverColor,
        preMoveFen: fromPos.fen,
        postMoveFen: toPos.fen,
        evalBefore: preSourced,
        evalAfterPlayed: postSourced,
        epLoss,
        cpLoss,
        annotations: [],
        preMoveRootId: preSearch.root.id,
        postMoveRootId: rulesSourced ? "rules-terminal" : postSearch!.root.id,
      };

      // ── Provenance validation (Blocker 3) ──────────────
      const vctx: ValidationContext = { roots, pvs, config };
      try {
        validateComparisonCompatibility(classificationInput, vctx);
      } catch (e) {
        failures.push({
          ply: plyNum,
          stage: "classification", failureKind: "invalid_evidence",
          reason: `Provenance validation failed: ${e instanceof Error ? e.message : String(e)}`,
        });
        prevSearch = null;
        continue;
      }

      // ── Classify ───────────────────────────────────────
      try {
        const classified = classificationLayer.classify(classificationInput, config);
        moves.push(classified);
      } catch (e) {
        if (isAbortError(e)) {
          failures.push({ ply: plyNum, stage: "classification", failureKind: null, reason: `Analysis cancelled during classification` });
          stopped = true;
          break;
        }
        failures.push({ ply: plyNum, stage: "classification", failureKind: null, reason: e instanceof Error ? e.message : String(e) });
        prevSearch = null;
        continue;
      }

      // Extract evidence facts for this ply (Stage 5 Day 2 wiring).
      // Fail-soft: extraction failure is recorded, not fatal.
      try {
        const classified = moves[moves.length - 1];
        // Inconclusive moves carry no comparable evidence. Skip fact
        // extraction — the pipeline already recorded why (via the
        // absence of a ClassifiedMove with status=classified).
        if (classified.status !== "classified") {
          prevSearch = postSearch;
          continue;
        }
        if (!preSearch) {
          throw new Error("preSearch is null after successful classification (pipeline invariant)");
        }
        const mateVerdictKind = classified.mateVerdict?.verdict.kind ?? null;
        const facts = extractFacts({
          ply: plyNum,
          moverColor,
          playedMoveUci,
          quality: classified.quality,
          evalAfterPlayed: classified.evaluation,
          preMoveFen: fromPos.fen,
          postMoveFen: toPos.fen,
          preMoveRootEval: preSearch.pv.rootEval,
          preMovePvMoves: preSearch.pv.moves.map((m) => ({ uci: m.uci, san: m.san })),
          preMovePvStability: preSearch.pv.stability,
          mateVerdictKind,
          preMovePvId: preSearch.pv.id,
          preMoveRootId: preSearch.root.id,
          preMoveDepth: preSearch.pv.depth,
          // Post-move PV fields (Stage 5+ expansion). Only present when
          // a post-move engine search actually ran — absent for terminal
          // positions or post-search failures.
          postMovePvMoves: postSearch?.pv.moves.map((m) => ({ uci: m.uci, san: m.san })),
          postMovePvStability: postSearch?.pv.stability ?? null,
          postMovePvId: postSearch?.pv.id ?? null,
          postMoveRootId: postSearch?.root.id ?? null,
          postMoveDepth: postSearch?.pv.depth ?? null,
        });
        allFacts.push(...facts);
      } catch (e) {
        failures.push({
          ply: plyNum,
          stage: "explanation", failureKind: null,
          reason: `Fact extraction failed: ${e instanceof Error ? e.message : String(e)}`,
        });
      }

      prevSearch = postSearch;
    }

    // Build evidence graph + plan explanations (Stage 5 Day 2).
    // Any failure here becomes a ply-0 "explanation" failure, not fatal.
    const explanations = new Map<number, ExplanationOutput>();
    let graph: EvidenceGraph | null = null;
    let graphGame: AnalyzedGame | null = null;
    if (allFacts.length > 0) {
      try {
        const preGraphStatus: "complete" | "partial" =
          failures.length === 0 ? "complete" : "partial";
        graphGame = {
          pgn, status: preGraphStatus,
          failures, roots, pvs, moves,
          explanations: new Map(),
          localizedExplanations: new Map(),
          refutations: new Map(), config,
        };
        graph = buildEvidenceGraph(allFacts, graphGame);
        const planned = planExplanations(graph);
        for (const [ply, exp] of planned) explanations.set(ply, exp);
      } catch (e) {
        failures.push({
          ply: 0,
          stage: "explanation", failureKind: null,
          reason: `Graph build/plan failed: ${e instanceof Error ? e.message : String(e)}`,
        });
      }
    }

    // Day 4 — Arabic localization of validated explanations.
    // Per-ply ContractViolation is recorded at that ply by localizeAll.
    // Unexpected errors from the renderer are recorded as a ply-0
    // "explanation" failure (never thrown to the caller).
    let localizedExplanations = new Map<number, LocalizedExplanation>();
    if (graph !== null && graphGame !== null) {
      try {
        localizedExplanations = localizeAll(
          explanations,
          graph,
          graphGame,
          renderExplanation,
          failures,
        );
      } catch (e) {
        failures.push({
          ply: 0,
          stage: "explanation", failureKind: null,
          reason: `Localization failed: ${e instanceof Error ? e.message : String(e)}`,
        });
      }
    }

    // Stage 5 Day 5 — refutations for Mistake/Blunder plies.
    let refutations = new Map<number, RefutationLine>();
    try {
      const gameForRef: AnalyzedGame = {
        pgn, status: "partial", failures, roots, pvs, moves,
        explanations, localizedExplanations, refutations: new Map(),
        config,
      };
      refutations = buildRefutations(gameForRef, plyToPrePvId);
    } catch (e) {
      failures.push({
        ply: 0, stage: "explanation", failureKind: null,
        reason: `Refutation build failed: ${e instanceof Error ? e.message : String(e)}`,
      });
    }

    const status = failures.length === 0 ? "complete" : "partial";
    return {
      pgn, status, failures, roots, pvs, moves,
      explanations, localizedExplanations, refutations, config,
      importWarnings: replay.warnings,
    };
  } finally {
    if (ownsEngine) {
      try { await engine.dispose(); } catch {}
    }
  }
}

function emptyResult(
  pgn: string,
  config: AnalysisConfig,
  failures: AnalysisFailure[],
  importWarnings: readonly ImportWarning[] = [],
): AnalyzedGame {
  return {
    pgn,
    status: "partial",
    failures,
    roots: new Map(),
    pvs: new Map(),
    moves: [],
    explanations: new Map(),
    localizedExplanations: new Map(),
    refutations: new Map(),
    config,
    importWarnings,
  };
}
