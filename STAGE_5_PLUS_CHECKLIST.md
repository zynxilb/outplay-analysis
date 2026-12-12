# Stage 5+ Explanation Facts — Evidence Contract

Internal contract for every explanation fact. Any new fact added
to `lib/analysis/explain/evidence-providers.ts` MUST be documented
here before its implementation is merged. A fact is only
certifiable when every row below is satisfied for that fact.

The purpose: prevent a fact from being added just because its
happy path works. Each fact claims something to the user in
Arabic. That claim must be substantiated end-to-end, from the
PGN text through to the exact string displayed on screen.

---

## Fact catalog

### MATE_DELIVERED

| Layer | Requirement |
|---|---|
| Trigger | quality === "Best", evalAfterPlayed is terminal checkmate, winner === mover, classified move is terminal checkmate |
| Source data | fact.checkmateSquare, fact.terminalFen, fact.winner |
| Position binding | terminalFen === actual post-move FEN at ply (via replayPgn) |
| PV binding | N/A (mechanical proof only) |
| SAN validation | `game.moves[ply].san` verified as replaying to the terminal checkmate |
| Graph verification | checkmateSquare contains the mated king (oppPiece check) |
| Planner priority | Highest (rank 1) |
| Arabic output | "كش مات! {san} أنهت المباراة." |
| Tests | `stage5-expansion.test.ts` (best), `classification.test.ts` (adjacent) |

### MISSED_MATE

| Layer | Requirement |
|---|---|
| Trigger | pre-move eval is mate for mover, played did NOT deliver mate, mateVerdict.kind === "lost", PV reaches checkmate |
| Source data | PV moves + SAN, rootEval, mateVerdict (full cross-validation), fact.preMoveFen, fact.playedMoveUci |
| Position binding | root.fen === actual pre-move FEN at ply (via replayPgn) |
| PV binding | pv.rootId === root.id; PV.head matches MateTransition.before; expectedAfterBest === expectedAfterBestMove(before, moverColor); recorded verdict === computeMateVerdict(...); verdict.kind === "lost" |
| SAN validation | every PV move's SAN replayed; last move delivers checkmate |
| Graph verification | mateDeliveringMoveSan appears in PV; classified move differs from mate move |
| Planner priority | Rank 3 (below ALLOWED_OPPONENT_MATE) |
| Arabic output | "كان المات متاحاً بـ {pvSan}، لكنك لعبت {playedSan}." |
| Tests | `planner.test.ts`, `graph-builder.test.ts` |

### ALLOWED_OPPONENT_MATE

| Layer | Requirement |
|---|---|
| Trigger | quality === "Blunder", mateVerdict.kind === "lost", evalAfterPlayed is mate for opponent, preMoveRootEval is NOT mate for opponent, post-move PV is stable with ≥ 1 move |
| Source data | post-move PV + SAN, reply UCI/SAN, postMoveFen, classified move's evaluation, mateVerdict (full), pre-move rootEval |
| Position binding | postMoveFen === actual post-move FEN at ply |
| PV binding | pv.rootId === root.id; pv.rootEval === classified move's evaluation (exact JSON match); PV stable; PV[0].uci === fact.replyUci |
| SAN validation | every PV move's SAN replayed matches registered SAN; replay reaches checkmate; mate-distance (ceil(plies/2)) === fact.mateIn; reply SAN replayed matches fact.replySan |
| Graph verification | move.mateVerdict exists; verdict.kind === "lost"; mateVerdict.before NOT already mate for opponent; classified eval is mate for opponent; classified eval.in === fact.mateIn |
| Planner priority | Rank 2 (below MATE_DELIVERED, above MISSED_MATE — immediate forced-mate danger beats missed winning opportunity) |
| Arabic output | "بعد نقلتك، أظهر التحليل أن الخصم يستطيع فرض المات بدءًا من {replySan}." |
| Tests | `stage5-expansion.test.ts`, `stage5-expansion-graph.test.ts` (graph + planner + pipeline) |

### LOST_BEST_MOVE

| Layer | Requirement |
|---|---|
| Trigger | quality ∈ {Inaccuracy, Mistake, Blunder}, preMovePvStability === "stable", preMovePvMoves[0].uci !== playedMoveUci |
| Source data | pre-move PV[0] (UCI + SAN), preMoveFen, classified move's SAN, quality |
| Position binding | preMoveFen === actual pre-move FEN at ply |
| PV binding | pv.rootId === root.id; pv.stability === "stable"; PV[0].uci === fact.bestMoveUci |
| SAN validation | PV[0].san === fact.bestMoveSan (registered SAN, not just replay); sanToUci(preMoveFen, move.san) === fact.playedMoveUci (the fact's claim about what the player did is verified against the PGN) |
| Graph verification | best move is legal from preMoveFen; replayed SAN === fact.bestMoveSan; playedMoveUci ≠ bestMoveUci |
| Planner priority | Rank 4 (lowest) |
| Arabic output | Inaccuracy: "كان {bestSan} أدق من نقلتك." / Mistake: "كان الأفضل أن تلعب {bestSan}." / Blunder: "كان {bestSan} أفضل بكثير؛ نقلتك كانت خطأً فادحًا." |
| Tests | `stage5-expansion.test.ts`, `stage5-expansion-graph.test.ts` (graph + pipeline) |

### ENGINE_PREFERRED (positive fact, no output)

| Layer | Requirement |
|---|---|
| Trigger | quality === "Best", stability === "stable", playedMoveUci === pvHeadUci |
| Output | NO ExplanationOutput per architect ruling (positive fact, not a causal explanation) |
| Purpose | Feeds the `engine_preferred` evidence node for future cross-referencing |
| Tests | `planner.test.ts` (asserts no plan produced) |

---

## Rules for adding new facts

Any new fact MUST satisfy:

1. **Every Arabic string in the renderer maps to a verifiable claim.** The claim must be expressible as a check on `game`, `graph`, or the fact's own source fields.

2. **Every external record used is replayed.** If the fact claims a move was played, replay it from the pre-move FEN and compare UCI. If the fact claims a PV reaches mate, replay every move and confirm checkmate. If the fact claims a mate distance, compute it from the replayed line.

3. **PV/root binding is explicit.** Never trust that a PV belongs to a root — verify `pv.rootId === root.id`. Never trust that a registered SAN is consistent — replay UCI and compare SAN.

4. **The planner priority is documented.** Facts about immediate danger (opponent mate) rank above facts about missed opportunity (own mate, better move). If two facts can fire on the same ply, the priority ordering is the tie-breaker.

5. **Correct handling of missing vs inconsistent evidence.** Distinguish two cases:
   - **Missing prerequisite** (no PV supplied, PV absent from `game.pvs`, no classified move, terminal position without a post-move search): extraction produces no fact. The ply stays silent — no explanation is shown, no error is raised.
   - **Inconsistent evidence supplied as a fact** (mismatched FEN, mismatched PV SAN, mismatched PV/root IDs, mismatched mate distance, mismatched mate verdict, non-replayable PV): graph-builder throws `ContractViolation` before node creation. This is a bug in the extraction or in upstream data, not a normal game state.

   Rule of thumb: absence of evidence is silence; contradictory evidence is a violation.

6. **Tests must cover four layers:**
   - **Extraction** — fires on valid input, does NOT fire on each missing/malformed precondition
   - **Graph-build** — builds nodes on valid input, rejects on each verification failure (mismatched SAN, mismatched rootId, mismatched mate distance, etc.)
   - **Planner priority** — picks this fact over lower-priority alternatives at the same ply
   - **Pipeline integration** — end-to-end via `analyzeGame` with a mock engine, asserting exact Arabic output

7. **The Arabic wording is approved by the architect before implementation.** Not chosen by the developer during coding.

---

## Known limitations and future work

- **MATERIAL_LOST** is deferred. The proposed pre/post-FEN board diff cannot establish material loss for the mover (their piece remains on the board after their own move). A future redesign must inspect the opponent's verified post-move PV and replay its first legal response to determine if it captures the player's piece.

- **BOOK annotation** is deferred. Lichess Opening Explorer now requires authentication; the proposal to call it anonymously from the frontend bundle is invalid. A future implementation should either (a) use a bundled local opening dataset, or (b) go through an authenticated backend that does not expose tokens to the client.

- **Stage 6 (motifs)**, **Stage 7 (advanced refutations)**, and **Retry mode** remain deferred per architect rulings. Stage 8 is certified at `2a9e35f`; Stage 5+ is certified at `b5c2bfa`.

---

## References

- Architect design ruling for Stage 5+ expansion.
- Evidence-first review of commits 76db029 and ba0cfe4.
- Stage 8 certification at 2a9e35f.
- Deployed smoke test result (Vercel + pxxlspace, 33/33 plies, Nxb5=best, Bxd7+=best, ~7s).


## Presentation Policy Amendment (2026-12-09)

**A move can have a quality rating without having a causal explanation.**
That is not a failure.

Two presentation layers (strictly separate):
1. Causal explanation — evidence-graph fact. Templates unchanged.
2. Quality commentary — presentation only, in
   `components/analyze/pro/quality-commentary.ts`. Does NOT enter
   the evidence graph, does NOT create a `TemplateId`.

Display priority (`resolveCoachText`):
1. Causal (`explanationAr` non-empty)
2. Quality commentary
3. `NEUTRAL_UNAVAILABLE` (quality === null)
4. Empty (brilliant, book — badge only)

Approved strings: best/excellent/good/inaccuracy/mistake/blunder as per
table in resolveCoachText. Brilliant & book → empty. Null →
`لا يتوفر تصنيف موثوق لهذه النقلة.`

Badge when null: `غير مصنّفة` (replaces misleading `لم تُحلل`).

Removed from coach text:
- `لا يوجد شرح متاح لهذه النقلة من بين القوالب المعتمدة.`
- `لم تُحلل هذه النقلة — لا يمكن عرض تصنيف أو شرح.`

Resolved: 6 occurrences of `"لم تُحلل هذه النقلة"` in title/aria-label
of move-list buttons are replaced with `NEUTRAL_BADGE_LABEL`.
