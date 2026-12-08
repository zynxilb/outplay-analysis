# Outplay Analysis

Arabic-first chess analysis engine. Evidence-based, no AI fabrication.

## What this is

The analysis core of Outplay: a deterministic, evidence-driven chess analyzer
that explains moves in Arabic using verified chess facts and Stockfish
evaluations.

**No LLM in the reasoning path.** Every Arabic explanation is backed by:
- A verified `Evidence` object
- A `CausalEdge` connecting cause to consequence
- An engine PV or mechanical proof

When evidence is insufficient, the system says **"التحليل غير كافٍ"** — it does
not fabricate.

## Historical milestones (Stages 1-2.1)

The table below records what was delivered at each early stage.
It is preserved for traceability — for the **current** project
state, see ["Current status"](#current-status) at the bottom of
this file.

| Stage | Description | Delivered |
|-------|-------------|-----------|
| 1 | Dependency audit + contract tests | ✅ Complete |
| 2 | Stockfish adapter + evaluation | ✅ Complete |
| 2.1 | Engine + evaluation hardening | ✅ Complete |

## Run tests

```bash
npm test
```

(Run `npm test` — the count changes with each commit.)

## Benchmark

```bash
npm run dev
# in another terminal:
node scripts/bench-stockfish.mjs
```

Runs the Opera Game (34 board states, 33 searched + 1 terminal skipped)
through a real browser Worker via `StockfishAdapter`. Measured results
live in `docs/benchmarks/stockfish-lite.md`.

## Architecture

```
lib/analysis/core/
├── types.ts         Type definitions (frozen after 11 review rounds)
├── contracts.ts     Layer interfaces + 30+ runtime validators
└── META.md          Commit discipline rules + frozen decisions D1-D10

tests/analysis/
├── contracts.test.ts
├── contracts-graph.test.ts
├── contracts-provenance.test.ts
└── contracts-final.test.ts
```

## Architectural principles

1. **EP (Expected Score) primary, CP secondary.** Lichess-aligned coefficient `0.00368208`.
2. **Mate is never an extreme CP.** Separate evaluation type.
3. **No LLM reasoning.** Deterministic classification.
4. **Evidence or silence.** No fabricated tactical explanations.
5. **Two-root PV store.** Pre-move and post-move are separate contexts.

## Scope (MVP)

One Fork, one Blunder, one Arabic explanation, one refutation line.

## Not in this repo

- Auth, databases (belongs to a separate app)
- Community features, coach system, tournaments

## License

To be determined before public release. Stockfish.js is GPL-3.0; license
obligations must be documented before distributing the engine.

## Current status

v0.9 (in preparation, targeting first public release).

### Certified stages

- **Stages 1-5:** Certified. Types, contracts, engine layer,
  evaluation, pipeline, evidence extraction, Arabic rendering,
  refutations.
- **Stage 5+ expansion:** Certified at b5c2bfa. Adds
  LOST_BEST_MOVE (better alternative when a serious mistake is
  played) and ALLOWED_OPPONENT_MATE (opponent forced mate was
  allowed by the played move). MATE_DELIVERED and MISSED_MATE
  remain.
- **Stage 8:** Certified at 2a9e35f. Deployment-verified on two
  production URLs with real Lichess Cloud Eval.

### User-facing features (v0.9)

- PGN import: paste, drag-and-drop, or file picker (drag and
  drop added in Path B item C).
- Move-by-move review with board, quality badges, evaluation
  label, and Arabic explanation per ply.
- QualityBreakdown summary (counts per classification level).
- Refutation preview: "شاهد البديل على الرقعة" shows the
  engine's better line.
- Keyboard navigation (← →), flip board, sound toggle.

### Not in v0.9 (deferred)

- Stage 6: motif detection (fork, pin, skewer, discovered
  attack, removing the defender).
- Stage 7: advanced refutation modes (punishment,
  best_response).
- Retry mode (interactive "play the better move" trainer):
  deferred to v1.0. Mockup-only in earlier designs, never
  implemented in the production UI.
- BOOK annotation for opening moves: deferred pending an
  authenticated or offline opening-book data source.
- MATERIAL_LOST explanation fact: deferred pending a
  redesign that inspects the opponent's verified PV rather
  than the pre/post FEN of the player's own move.

### Known limitations

- Analysis uses Lichess Cloud Eval. Positions not in the
  cloud appear as "لم تُحلل هذه النقلة" rather than a
  fabricated classification.
- Analysis takes ~7s for a typical game on a good connection;
  slower on mobile networks.
- Classification accuracy has been validated on a limited set
  of reference games. Some evaluations may differ from
  human-expert annotations on tactical sacrifices and long
  combinations.

### Tests

Run `npm test`. The count changes with each commit; no fixed
number is stored here.