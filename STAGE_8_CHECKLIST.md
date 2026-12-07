# Stage 8 — Analysis Correctness Hardening

Status: **all acceptance criteria CLOSED** as of commit cae7d60
+ follow-up. Awaiting final reviewer certification.

Base commits: d7e5efb → 76db029 → ba0cfe4 → cae7d60 → (this commit).

## Acceptance criteria (from Weekly Review #4, extended)

| # | Criterion | Status |
|---|-----------|--------|
| 1 | Remove `?? playedMoveUci` fallback | CLOSED (76db029) |
| 2 | Validate PV[0]: present + legal + root FEN | CLOSED (cae7d60) |
| 3 | Explicit Inconclusive outcome | CLOSED (cae7d60 + this commit: stricter validation, real regression test) |
| 4 | Failure-type distinction | CLOSED (cae7d60 + this commit: correct 429/JSON/AbortError typing, mapping tests) |
| 5 | Suppress explanations/refutations on failed plies | CLOSED (76db029 + test asserts refutations too) |
| 6 | Regression tests for all cases | CLOSED (evidence-validation.test.ts covers empty PV, illegal PV, pre/post-root FEN mismatch, failed-ply suppression, inconclusive behavior, failureKind mapping, Nxb5 restoration) |
| 7 | Existing correct classifications unchanged | CLOSED (all pre-existing tests pass) |
| 8 | Full suite executed | CLOSED (developer-reported; no CI configured) |

## Closed blockers (by commit)

### 76db029
- Engine provenance: `engineIdentity = "lichess-cloud-eval"`
- Fallback removal: missing PV[0] → recoverable failure
- Real 60s backoff on 429
- Real AbortController cancellation
- played===PV[0] → Best (deriveClassification + adapter + validator)

### ba0cfe4
- Post-move root FEN = preMoveFen (symmetric with postMoveFen)
- Legal PV[0] via chess.js probe
- 4 regression tests
- Honest README + checklist (no fabricated counts)

### cae7d60
- ClassifiedMove discriminated union (`status: "classified" | "inconclusive"`)
- AnalysisFailure.failureKind (typed via EngineSearchFailure)
- Inconclusive trigger: non-CP evals, no mate verdict
- Failed-ply tests assert no explanation, no localized, no refutation

### This commit (follow-up to cae7d60 review)
- README stale test count removed (this commit)
- Stricter validateClassificationOutput for inconclusive: quality=null, mateVerdict=null, non-empty reason
- 429 throws EngineSearchFailure("engine_unavailable", ...)
- Res.json() wrapped, shape-validated → EngineSearchFailure("invalid_evidence", ...)
- AbortError preserved in fetch catch (this commit) (not wrapped as engine failure)
- Root-FEN mismatch → failureKind: "invalid_evidence"
- Provenance ContractViolation → failureKind: "invalid_evidence"
- Real inconclusive test (mock returns non-CP eval on post-move, played != best)
- FailureKind propagation test (mock throws EngineSearchFailure)
- Nxb5 regression restored (actual Opera Game FENs, played===best + mate-delayed → Best)

## Test count trajectory

| Commit | Tests | Notes |
|---|---|---|
| 76db029 | 326 | +9 new |
| ba0cfe4 | 330 | +4 new (legal PV, post-move root) |
| cae7d60 | 333 | +3 new (post-match, post-mismatch, inconclusive shape) |
| This commit | 336 | +3 new (real inconclusive, failureKind, Nxb5) |

## Explicitly out of scope (unchanged)

- Stage 6 (motifs): deferred.
- Stage 7 (advanced refutations): deferred.
- Public launch: not authorized until classification accuracy is
  validated against additional classical games.

### This commit (follow-up to ac216a2 review)
- README.md line 39 stale "Expected: # tests 160" removed.
- README.md Stage 8 status section rewritten (no longer claims
  in-progress with old blockers).
- stockfish-lichess.ts fetch catch: AbortError preserved.
- stockfish-lichess.ts JSON catch: AbortError preserved.
- New file tests/analysis/lichess-adapter.test.ts (4 tests):
  - 429 → EngineSearchFailure(engine_unavailable)
  - malformed JSON → EngineSearchFailure(invalid_evidence)
  - empty pvs → EngineSearchFailure(invalid_evidence)
  - abort() → native AbortError preserved (not wrapped)

## Test count

335 → 336 (3 new: real inconclusive, failureKind propagation,
Nxb5 restoration) → 340 (4 new: Lichess adapter direct tests)
