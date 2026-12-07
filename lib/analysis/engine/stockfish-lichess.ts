// lib/analysis/engine/stockfish-lichess.ts
//
// StockfishLichessAdapter — implements EngineLayer by delegating to
// Lichess Cloud Evaluation API. Free, no auth, depth 30-50. Positions
// not in Lichess's cloud throw "not-in-lichess-cloud"; caller decides
// whether to fall back to WASM.

import { Chess } from "chess.js";
import type {
  AnalysisConfig,
  AnalysisPurpose,
  AnalysisRoot,
  Evaluation,
  PVRecord,
  PVMove,
  SearchBudget,
} from "../core/types.ts";
import type { EngineLayer } from "../core/contracts.ts";
import { computeConfigHash } from "../core/contracts.ts";
import { EngineSearchFailure } from "../core/engine-errors.ts";

interface LichessCloudEval {
  fen: string;
  knodes: number;
  depth: number;
  pvs: Array<{ moves: string; cp?: number; mate?: number }>;
}

export class StockfishLichessAdapter implements EngineLayer {
  private ready = false;
  private aborted = false;
  private cfg: AnalysisConfig["engine"] | null = null;
  private inflight: AbortController | null = null;
  private backoffUntil = 0;
  readonly stats = {
    hits: 0,
    misses: 0,
    networkErrors: 0,
    rateLimited: 0,
  };

  async initialize(cfg: AnalysisConfig["engine"]): Promise<void> {
    this.cfg = cfg;
    this.ready = true;
  }

  async search(
    fen: string,
    purpose: AnalysisPurpose,
    budget: SearchBudget,
  ): Promise<{ root: AnalysisRoot; pv: PVRecord }> {
    if (!this.ready || !this.cfg) throw new Error("StockfishLichess: not initialized");
    if (this.aborted) {
      throw Object.assign(new Error("aborted"), { name: "AbortError" });
    }
    if (Date.now() < this.backoffUntil) {
      throw new EngineSearchFailure("engine_unavailable", "rate-limited (backoff active)");
    }

    const url =
      "https://lichess.org/api/cloud-eval" +
      `?fen=${encodeURIComponent(fen)}&multiPv=1&variant=standard`;

    let res: Response;
    const controller = new AbortController();
    this.inflight = controller;
    try {
      res = await fetch(url, { signal: controller.signal });
    } catch (e) {
      // Preserve native AbortError — pipeline.ts detects cancellation
      // by e.name === "AbortError". Wrapping it as engine_unavailable
      // would misclassify cancellation as an engine outage.
      if (e instanceof Error && e.name === "AbortError") throw e;
      this.stats.networkErrors++;
      throw new EngineSearchFailure("engine_unavailable", `Lichess network: ${String((e as Error).message ?? e)}`);
    } finally {
      if (this.inflight === controller) this.inflight = null;
    }

    if (res.status === 404) throw new EngineSearchFailure("insufficient_evidence", "position-not-in-lichess-cloud");
    if (res.status === 429) {
      // Real 60-second backoff — honor Lichess's rate limit.
      // Next search within this window fails fast with "rate-limited"
      // (recoverable), avoiding further hammering.
      this.backoffUntil = Date.now() + 60_000;
      throw new EngineSearchFailure("engine_unavailable", "rate-limited");
    }
    if (!res.ok) throw new EngineSearchFailure("engine_unavailable", `Lichess HTTP ${res.status}`);

    let data: LichessCloudEval;
    try {
      data = (await res.json()) as LichessCloudEval;
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") throw e;
      throw new EngineSearchFailure(
        "invalid_evidence",
        `invalid JSON from Lichess: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
    if (!data || !Array.isArray(data.pvs) || data.pvs.length === 0) {
      throw new EngineSearchFailure("invalid_evidence", "Lichess empty or malformed pvs");
    }
    if (!data.pvs[0] || typeof data.pvs[0].moves !== "string") {
      throw new EngineSearchFailure("invalid_evidence", "Lichess malformed pvs[0].moves");
    }

    const pv0 = data.pvs[0];
    const uciMoves = pv0.moves.split(" ").filter(Boolean);
    if (uciMoves.length === 0) throw new EngineSearchFailure("invalid_evidence", "Lichess empty pv moves");

    const rootEval = this.evalToEvaluation(pv0);

    // Legacy UCI castling normalization.
    // Lichess returns "e1h1" / "e1a1" / "e8h8" / "e8a8" (Stockfish
    // legacy form). chess.js 1.4 expects "e1g1" / "e1c1" / "e8g8" /
    // "e8c8" and THROWS on the legacy form, which previously
    // discarded the entire PV (including all legal moves before the
    // castling move). This caused 19/33 plies to be marked
    // "unanalyzed" in the Opera Game even though the Lichess HTTP
    // response was 200 for every one.
    const CASTLING_LEGACY: Record<string, string> = {
      e1h1: "e1g1",
      e1a1: "e1c1",
      e8h8: "e8g8",
      e8a8: "e8c8",
    };

    const moves: PVMove[] = [];
    try {
      const c = new Chess(fen);
      for (let i = 0; i < uciMoves.length; i++) {
        const rawUci = uciMoves[i];
        // Canonicalize BOTH the move we send to chess.js AND the UCI
        // we store in PVMove. Storing the raw form would create a
        // downstream mismatch: pipeline compares stored best-move
        // UCI against the played move UCI (which is always canonical).
        const canonicalUci = CASTLING_LEGACY[rawUci] ?? rawUci;
        const made = c.move({
          from: canonicalUci.slice(0, 2),
          to: canonicalUci.slice(2, 4),
          promotion: canonicalUci.slice(4, 5) || undefined,
        });
        if (!made) break;
        moves.push({
          uci: canonicalUci,
          san: made.san,
          evalAfter: i === uciMoves.length - 1 ? rootEval : { type: "unknown" },
        });
      }
    } catch {
      throw new EngineSearchFailure("invalid_evidence", "Lichess PV not replayable");
    }
    if (moves.length === 0) throw new EngineSearchFailure("invalid_evidence", "Lichess PV replay produced no moves");

    const root: AnalysisRoot = {
      id: `lichess-${this.hashFen(fen)}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      fen,
      sideToMove: fen.split(" ")[1] === "b" ? "b" : "w",
      purpose,
      engineIdentity: "lichess-cloud-eval",
      configHash: computeConfigHash(this.cfg),
      evaluationPerspective: "white",
      searchBudget: budget,
    };

    const pv: PVRecord = {
      id: `${root.id}-pv`,
      rootId: root.id,
      rootEval,
      depth: Number.isInteger(data.depth) && data.depth >= 0 ? data.depth : 0,
      stability: "stable",
      moves,
      createdAt: Date.now(),
    };

    return { root, pv };
  }

  async abort(): Promise<void> {
    this.aborted = true;
    if (this.inflight) {
      this.inflight.abort();
      this.inflight = null;
    }
  }

  async dispose(): Promise<void> {
    this.ready = false;
  }

  private evalToEvaluation(pv0: { cp?: number; mate?: number }): Evaluation {
    if (pv0.mate !== undefined && pv0.mate !== null) {
      return {
        type: "mate",
        in: Math.abs(pv0.mate),
        winner: pv0.mate > 0 ? "white" : "black",
      };
    }
    if (pv0.cp !== undefined && pv0.cp !== null) {
      return { type: "cp", value: pv0.cp };
    }
    return { type: "unknown" };
  }

  private hashFen(fen: string): string {
    let h = 0;
    for (let i = 0; i < fen.length; i++) h = ((h << 5) - h + fen.charCodeAt(i)) | 0;
    return Math.abs(h).toString(36);
  }
}
