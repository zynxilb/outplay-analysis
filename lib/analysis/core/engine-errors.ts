// lib/analysis/core/engine-errors.ts
//
// Typed failures from the engine layer. Enables the pipeline to
// record a `failureKind` on AnalysisFailure without string-matching
// error messages.

export type FailureKind =
  | "insufficient_evidence"
  | "engine_unavailable"
  | "invalid_evidence"
  | null;

export type EngineFailureKind = Exclude<FailureKind, null>;

export class EngineSearchFailure extends Error {
  readonly failureKind: EngineFailureKind;
  constructor(failureKind: EngineFailureKind, message: string) {
    super(message);
    this.name = "EngineSearchFailure";
    this.failureKind = failureKind;
  }
}
