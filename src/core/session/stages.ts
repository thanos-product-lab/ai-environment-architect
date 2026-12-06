import type { SessionLog } from "./log.js";
import type { RecordOf, SessionRecord } from "./records.js";

// The workflow's steps over the session's stage (IMPL §2.2): what `continue` runs next, the
// stage changes each command records, and where an interrupted analysis can resume (§2.4).

type SessionState = RecordOf<"session_state">;
export type Stage = SessionState["stage"];
export type Status = SessionState["status"];

/** The step `continue` runs; `none` once the session has an outcome. */
export type Step = "analysis" | "answer" | "recommend" | "review" | "apply" | "none";

const STEP_OF_STAGE: Readonly<Record<Stage, Step>> = {
  inspect: "analysis",
  clarify: "answer",
  recommend: "recommend",
  review: "review",
  apply: "apply",
  complete: "none",
};

export function latestState(records: readonly SessionRecord[]): SessionState {
  const state = records.filter((r): r is SessionState => r.type === "session_state").at(-1);
  if (state === undefined) throw new Error("the session has no session_state");
  return state;
}

export function nextStep(records: readonly SessionRecord[]): Step {
  const state = latestState(records);
  return state.outcome === undefined ? STEP_OF_STAGE[state.stage] : "none";
}

/** A `session_state` at `stage` and `status`, clearing the reason of the one before. */
export function moveTo(log: SessionLog, stage: Stage, status: Status): SessionState {
  return log.revise("session_state", "session_state", {
    stage,
    status,
    reason: undefined,
    unsentPurpose: undefined,
  }) as SessionState;
}

type ModelCall = RecordOf<"model_call">;

/** Calls whose every item failing validation stops analysis with the one fresh retry (§2.12). */
type RetriedPurpose = "analyse" | "generate_questions";

export type AnalysisResume =
  | { readonly kind: "from_start" }
  | { readonly kind: "questions" }
  | { readonly kind: "cannot_resume" }
  /** The last send completed with every item rejected: running again sends the fresh retry. */
  | { readonly kind: "fresh_retry"; readonly purpose: RetriedPurpose; readonly modelCallId: string }
  /** The fresh retry was sent and rejected everything too; the stage can't be skipped (§2.15). */
  | { readonly kind: "retried"; readonly purpose: RetriedPurpose };

/**
 * Where analysis runs from (IMPL §2.4, §2.12): the fresh retry when the last send of call 1 or 3
 * completed with every item rejected; otherwise from call 1 while none has completed; call 3
 * again once an earlier run reached it, after calls 1 and 2; and not at all in between, which
 * v0.1.0 can't resume.
 */
export function analysisResume(records: readonly SessionRecord[]): AnalysisResume {
  const latest = new Map<string, ModelCall>();
  for (const r of records) if (r.type === "model_call") latest.set(r.modelCallId, r);
  const calls = [...latest.values()];
  const last = calls.at(-1);
  if (
    last !== undefined &&
    (last.purpose === "analyse" || last.purpose === "generate_questions") &&
    allRejected(last)
  ) {
    // A send that retries a completed call is the step's fresh retry (§3.6).
    let retried = false;
    for (let call: ModelCall | undefined = last; call?.retryOf !== undefined; ) {
      const before = latest.get(call.retryOf);
      if (before?.state === "completed") retried = true;
      call = before;
    }
    return retried
      ? { kind: "retried", purpose: last.purpose }
      : { kind: "fresh_retry", purpose: last.purpose, modelCallId: last.modelCallId };
  }
  // A send that retries an all-rejected call and didn't complete used the step's fresh retry.
  if (last !== undefined && last.state !== "completed" && last.retryOf !== undefined) {
    for (let call: ModelCall | undefined = last; call?.retryOf !== undefined; ) {
      call = latest.get(call.retryOf);
      if (
        call !== undefined &&
        (call.purpose === "analyse" || call.purpose === "generate_questions") &&
        allRejected(call)
      )
        return { kind: "retried", purpose: call.purpose };
    }
  }
  if (!calls.some((c) => c.purpose === "analyse" && c.state === "completed"))
    return { kind: "from_start" };
  return calls.some((c) => c.purpose === "generate_questions")
    ? { kind: "questions" }
    : { kind: "cannot_resume" };
}

/** Completed with items proposed and none accepted (`isAllRejected`, §3.6). */
export function allRejected(call: ModelCall): boolean {
  return (
    call.state === "completed" &&
    call.counts.proposed.state === "known" &&
    call.counts.proposed.value > 0 &&
    call.counts.accepted === 0
  );
}

/** When the session last changed: its last record's time. */
export function lastActivity(records: readonly SessionRecord[]): string {
  const last = records.at(-1);
  if (last === undefined) throw new Error("the session has no records");
  return last.createdAt;
}
