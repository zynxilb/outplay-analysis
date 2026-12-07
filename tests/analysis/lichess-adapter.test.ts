// tests/analysis/lichess-adapter.test.ts
//
// Direct tests for StockfishLichessAdapter's failure-type mapping.
// Uses a globalThis.fetch mock — no real network.
//
// Covers:
//   - 429 → EngineSearchFailure("engine_unavailable")
//   - malformed JSON → EngineSearchFailure("invalid_evidence")
//   - malformed shape (empty pvs) → EngineSearchFailure("invalid_evidence")
//   - AbortController.abort() → native AbortError preserved (not wrapped)

import { test } from "node:test";
import assert from "node:assert/strict";

import { StockfishLichessAdapter } from "../../lib/analysis/engine/stockfish-lichess.ts";
import { EngineSearchFailure } from "../../lib/analysis/core/engine-errors.ts";
import { VALID_ANALYSIS_CONFIG } from "../fixtures/analysis-config.ts";

const CONFIG = VALID_ANALYSIS_CONFIG;
const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const BUDGET = { kind: "movetime" as const, value: 300 };

function withFetch(
  impl: (input: string | URL | Request, init?: RequestInit) => Promise<Response>,
  fn: () => Promise<void>,
): Promise<void> {
  const original = globalThis.fetch;
  globalThis.fetch = impl as typeof globalThis.fetch;
  return fn().finally(() => {
    globalThis.fetch = original;
  });
}

test("lichess adapter: 429 → EngineSearchFailure(engine_unavailable)", async () => {
  await withFetch(
    async () => new Response("rate limited", { status: 429 }),
    async () => {
      const adapter = new StockfishLichessAdapter();
      await adapter.initialize(CONFIG.engine);
      await assert.rejects(
        () => adapter.search(START_FEN, "find-best-move", BUDGET),
        (err: unknown) => {
          assert.ok(err instanceof EngineSearchFailure, `expected EngineSearchFailure, got ${err}`);
          assert.equal(err.failureKind, "engine_unavailable");
          return true;
        },
      );
      await adapter.dispose();
    },
  );
});

test("lichess adapter: malformed JSON → EngineSearchFailure(invalid_evidence)", async () => {
  await withFetch(
    async () =>
      new Response("{not valid json", {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    async () => {
      const adapter = new StockfishLichessAdapter();
      await adapter.initialize(CONFIG.engine);
      await assert.rejects(
        () => adapter.search(START_FEN, "find-best-move", BUDGET),
        (err: unknown) => {
          assert.ok(err instanceof EngineSearchFailure);
          assert.equal(err.failureKind, "invalid_evidence");
          return true;
        },
      );
      await adapter.dispose();
    },
  );
});

test("lichess adapter: empty pvs → EngineSearchFailure(invalid_evidence)", async () => {
  await withFetch(
    async () =>
      new Response(JSON.stringify({ fen: START_FEN, knodes: 0, depth: 0, pvs: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    async () => {
      const adapter = new StockfishLichessAdapter();
      await adapter.initialize(CONFIG.engine);
      await assert.rejects(
        () => adapter.search(START_FEN, "find-best-move", BUDGET),
        (err: unknown) => {
          assert.ok(err instanceof EngineSearchFailure);
          assert.equal(err.failureKind, "invalid_evidence");
          return true;
        },
      );
      await adapter.dispose();
    },
  );
});

test("lichess adapter: abort() → native AbortError preserved (not wrapped)", async () => {
  await withFetch(
    (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        // Listen for AbortSignal abort → reject with DOMException AbortError
        const sig = (init as RequestInit | undefined)?.signal;
        if (sig) {
          if (sig.aborted) {
            reject(new DOMException("aborted", "AbortError"));
            return;
          }
          sig.addEventListener("abort", () => {
            reject(new DOMException("aborted", "AbortError"));
          });
        }
        // Otherwise hang until aborted (test will call adapter.abort())
      }),
    async () => {
      const adapter = new StockfishLichessAdapter();
      await adapter.initialize(CONFIG.engine);
      const searchPromise = adapter.search(START_FEN, "find-best-move", BUDGET);
      // Give search a tick to register its signal
      await new Promise((r) => setTimeout(r, 20));
      await adapter.abort();
      await assert.rejects(searchPromise, (err: unknown) => {
        // Must be native AbortError — not EngineSearchFailure
        assert.ok(err instanceof Error);
        assert.equal(err.name, "AbortError", `expected AbortError, got ${err.name}: ${(err as Error).message}`);
        assert.ok(
          !(err instanceof EngineSearchFailure),
          "AbortError must not be wrapped as EngineSearchFailure",
        );
        return true;
      });
      await adapter.dispose();
    },
  );
});
