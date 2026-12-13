# Outplay Analysis — Project Rules

Arabic-first chess analysis engine. Evidence-based, no AI fabrication.
This file is operational guidance only. Authoritative sources:
- `README.md` — project state and current status
- `lib/analysis/core/META.md` — original frozen decision record (D1–D10).
  Some decisions describe the original architecture and have been superseded
  by later certified stages. Do not treat it as a standalone description
  of current runtime behavior. Read alongside `README.md` and the handoff.
- Handoff document (external) — stage history and hard-won lessons

## Stack
- Next.js 16.3.5 (App Router) + React 19.2.8 + Tailwind CSS 4
- TypeScript 5, `strict: true`, `allowImportingTsExtensions: true`
- chess.js ^1.4.0 — chess rules, replay, and PGN parsing; parser limitations
  are covered by L2 tests (`tests/analysis/pgn-parser-compat.test.ts`)
- Path alias: `@/*` → `./*`

## Engine paths (read carefully — there are two)
- **Production import flow** (`app/import/page.tsx`): creates
  `StockfishLichessAdapter` (`lib/analysis/engine/stockfish-lichess.ts`,
  `engineIdentity: "lichess-cloud-eval"`) and passes it to `analyzeGame`.
  Lichess Cloud Eval, client-side, free, no auth.
- **Legacy pipeline default**: `pipeline.ts` still constructs
  `StockfishAdapter` (`lib/analysis/engine/stockfish.ts`) when no engine is
  passed in options. That path uses a Worker URL, not a direct npm import.
- The `stockfish` npm package remains in `package.json`. Its current runtime
  necessity and relationship to the legacy Worker asset have not been
  established. Do not remove it during documentation work; track it
  separately for dependency audit.

## Build & Test
- `npm test` — runs `node --test --experimental-strip-types tests/analysis/*.test.ts`
- `npx tsc --noEmit` — typecheck (Next build does not typecheck tests/)
- `npm run build` — production build
- All three must pass **before any code-changing commit**. Documentation-only
  commits (Markdown) do not require running these.
- Do NOT hardcode a test count in docs; it changes every commit

## Scope discipline
- No LLM in the reasoning path — ever
- No fabricated tactical explanations; when evidence is insufficient, output abstains
- No scope creep mid-commit; one concern per commit
- No UI redesign during pipeline work

## Core contracts change-control
`lib/analysis/core/types.ts` and `contracts.ts` may be modified **only** with:
- A separate commit (not bundled with feature code)
- A documented correctness or additive need
- Existing tests unchanged or extended (never weakened)
- Architect ruling for anything that changes an existing contract shape

## Arabic labels and style
`components/analyze/pro/quality.ts` (`QUALITY_META.labelAr`) is authoritative
for user-visible quality labels. Do not invent parallel labels elsewhere.
- No emoji in UI
- Numbers and chess notation always LTR inline within RTL context
- In Arabic explanations and any text referring to the opposing side, use
  «الخصم» — not «اللاعب الآخر». This is scoped to explanatory /
  opponent-facing wording, not enforced across every string in the project.

## Evidence and explanation policy
Distinguish two layers:

1. **Causal explanations** — the only claims about *what happened and why*.
   Each must originate from a validated `EvidenceGraph` and an approved
   `PlannedExplanation`.

   Evidence is represented by `EvidenceNode` objects connected through
   validated causal edges. Their proofs must pass the relevant validators
   (`ProofEngine`, `ProofMechanical`, or `ProofConsequence`).

   `validatePlannedExplanation` must accept the causal chain and supporting
   evidence before rendering. The renderer copies confidence unchanged;
   it must never strengthen the plan's confidence.

2. **Quality commentary** — a neutral restatement of the certified
   classification. Not a causal claim. Comes from
   `components/analyze/pro/quality-commentary.ts` and must not invent
   reasoning. When a causal explanation is unavailable and the ply is
   classified, falling back to quality commentary is correct.

Silent abstention is preferred over fabrication. Never invent causal prose.
The `renderer.ts` → causal / `quality-commentary.ts` → neutral split is the
authoritative source mapping; do not mix them.

## Do NOT touch (without explicit ruling)
- Frozen decisions in `lib/analysis/core/META.md`
- Engine identity or adapter selection without re-certification
- `game.failures` semantics (import warnings travel separately via
  `importWarnings` on `AnalyzedGame`)
- `TemplateId` values — additive only, never renumbered

## Legacy engine path (not used by production import flow)
- `stockfish.ts` remains the pipeline default when no engine is supplied.
- `uci-parser.ts` supports that legacy adapter.
- `eval-cache.ts` is present but is not integrated into the current pipeline.
- `scripts/multithread-*.mjs`, `test-lichess-hybrid.mjs`, `warm-only.mjs`
  are legacy diagnostics.
- Do not extend or select the legacy engine path without explicit ruling.

## scripts/ directory
The `scripts/` directory contains a mix of active tooling, historical
experiments, and QA diagnostics. Presence in `scripts/` does **not** imply
that a script is part of the production or test path. Inspect a script's
contents and purpose before running it. The authoritative commands are the
ones declared in `package.json`. Use them as the canonical local
verification commands. Do not assume deployment status checks substitute
for tests, TypeScript validation, or production build verification.
A full inventory of `scripts/` is deferred to a separate cleanup review.

## QA scripts
Keep throwaway QA scripts **outside** the repository (`/content/`, not the
tree). If one must live in-repo, stage it explicitly — `git add -A` has
swept stray files before (`qa-prod.cjs`, fixed in `37dbd18`).
