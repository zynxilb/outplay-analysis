# Stage 8 — Analysis Correctness Hardening

Status: **in progress**, not yet certified.
Base commits: d7e5efb, 76db029.
Reviewer: Weekly Build Review #4 (Dec 6, 2026) + follow-up (Dec 7).

## Acceptance criteria (from Weekly Review #4)

| # | Criterion | Status |
|---|-----------|--------|
| 1 | Remove `?? playedMoveUci` fallback | ✅ at 76db029 |
| 2 | Validate PV[0]: present, legal, consistent with root FEN | ✅ at next commit (adds legal + root-FEN checks) |
| 3 | Add explicit `Inconclusive` outcome | ⏳ **OPEN** — requires Stage 3 QualityLevel amendment |
| 4 | Distinguish insufficient / unavailable / invalid evidence | ⏳ **OPEN** — requires Stage 1 AnalysisFailure amendment |
| 5 | Suppress explanations/refutations when evidence missing | ✅ test added at next commit |
| 6 | Regression tests: empty PV, missing PV[0], illegal PV, mismatched root | ✅ at next commit (4 tests in evidence-validation.test.ts) |
| 7 | Existing correct classifications unchanged | ✅ 317 pre-existing tests pass; two fixtures corrected to match new invariant |
| 8 | Full suite execution evidence | ✅ `npm test` after each commit |

## Closed at 76db029 (5 code-level blockers)

1. **Provenance** — Lichess adapter identifies as `"lichess-cloud-eval"`.
2. **Fallback removal** — missing PV[0] is a ply-level failure.
3. **429 backoff** — real `backoffUntil` field, 60s window.
4. **Cancellation** — real `AbortController`; abort() aborts fetch.
5. **Played===PV[0] classification** — deriveClassification early-returns Best;
   adapter suppresses mateVerdict; validator enforces PV[0].

## Closed at next commit (follow-up to review)

- **Legal PV[0]** — chess.js probe in validateComparisonCompatibility.
- **Root FEN equality** — beforeRoot.fen === input.preMoveFen enforced.
- **Failed-plies-no-explanations** — regression test proves no
  explanation or localized explanation for failed plies.
- **README/checklist accuracy** — no fabricated test counts;
  open items explicit.

## Still open (Stage 8 blockers)

- **Inconclusive quality** — requires Stage 3 QualityLevel amendment.
  Proposed shape (pending architect approval): add
  `"Inconclusive"` to `QualityLevel` and have deriveClassification
  return it when `playedMoveUci === bestMoveUci` cannot be verified
  due to missing/incomparable evaluations.
- **Failure-type distinction** — requires Stage 1 AnalysisFailure
  amendment. Proposed shape: new field
  `failureKind: "insufficient_evidence" | "engine_unavailable" |
  "invalid_evidence"` on AnalysisFailure.

These two cannot be silently deferred. They are part of Stage 8's
exit criteria and are listed here as open blockers pending
architect contract-shape approval.

## Explicitly out of scope (unchanged)

- Stage 6 (motifs): deferred.
- Stage 7 (advanced refutations): deferred.
- Public launch: not authorized.
