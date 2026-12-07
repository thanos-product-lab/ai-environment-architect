import type { SessionLog } from "./log.js";
import type { RecordOf, SessionRecord } from "./records.js";
import { regenerationDue } from "./regeneration.js";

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

/**
 * After an apply attempt `succeeded`, from apply or from recovery, the outcome `applied` with
 * stage `complete` and status `completed` (IMPL §2.9), unless the session already has an outcome.
 * Returns whether it appended one. Run on every resume too, so a stop between the attempt's save
 * and this one still ends the session.
 */
export function completeIfApplied(log: SessionLog): boolean {
  if (!appliedWithoutOutcome(log.records)) return false;
  log.revise("session_state", "session_state", {
    stage: "complete",
    status: "completed",
    outcome: "applied",
    reason: undefined,
    unsentPurpose: undefined,
  });
  return true;
}

/** An attempt `succeeded` and the session has no outcome yet: `completeIfApplied` is due. */
export function appliedWithoutOutcome(records: readonly SessionRecord[]): boolean {
  if (latestState(records).outcome !== undefined) return false;
  const latest = new Map<string, RecordOf<"apply_attempt">>();
  for (const r of records) if (r.type === "apply_attempt") latest.set(r.applyAttemptId, r);
  return [...latest.values()].some((a) => a.state === "succeeded");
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
  const calls = latestCalls(records);
  const retry = retryState(calls, ["analyse", "generate_questions"]);
  if (retry !== undefined) return retry as AnalysisResume;
  if (!calls.some((c) => c.purpose === "analyse" && c.state === "completed"))
    return { kind: "from_start" };
  return calls.some((c) => c.purpose === "generate_questions")
    ? { kind: "questions" }
    : { kind: "cannot_resume" };
}

/** What `recommend` sends (IMPL §2.7, §2.12). */
export type RecommendStep =
  /** Call 4, while none has completed. */
  | { readonly kind: "recommend" }
  /** Call 4 completed with every item rejected: running again sends its one fresh retry. */
  | { readonly kind: "fresh_retry"; readonly modelCallId: string }
  /** That retry rejected everything too, or didn't complete; the stage can't be skipped. */
  | { readonly kind: "retried" }
  /** The regeneration of the correction that is due (`regenerationDue`). */
  | { readonly kind: "regenerate"; readonly decisionId: string }
  | { readonly kind: "nothing_due" };

export function recommendStep(records: readonly SessionRecord[]): RecommendStep {
  const calls = latestCalls(records);
  const retry = retryState(calls, ["recommend"]);
  if (retry?.kind === "fresh_retry") return { kind: "fresh_retry", modelCallId: retry.modelCallId };
  if (retry?.kind === "retried") return { kind: "retried" };
  if (!calls.some((c) => c.purpose === "recommend" && c.state === "completed"))
    return { kind: "recommend" };
  const due = regenerationDue(records);
  return due === undefined ? { kind: "nothing_due" } : { kind: "regenerate", decisionId: due };
}

/** Each model call's latest revision, in the order the calls started. */
function latestCalls(records: readonly SessionRecord[]): ModelCall[] {
  const latest = new Map<string, ModelCall>();
  for (const r of records) if (r.type === "model_call") latest.set(r.modelCallId, r);
  return [...latest.values()];
}

/**
 * The fresh retry's state (§2.12, §3.6), when the session's last send was of one of `purposes`:
 * offered when that send completed with every item rejected and wasn't itself the retry of a
 * completed call; used up once it was, or once a retry of an all-rejected call didn't complete.
 */
function retryState<P extends ModelCall["purpose"]>(
  calls: readonly ModelCall[],
  purposes: readonly P[],
):
  | { readonly kind: "fresh_retry"; readonly purpose: P; readonly modelCallId: string }
  | { readonly kind: "retried"; readonly purpose: P }
  | undefined {
  const byId = new Map(calls.map((c) => [c.modelCallId, c]));
  const ours = (call: ModelCall | undefined): call is ModelCall & { purpose: P } =>
    call !== undefined && (purposes as readonly string[]).includes(call.purpose);
  const last = calls.at(-1);
  if (ours(last) && allRejected(last)) {
    // A send that retries a completed call is the step's fresh retry (§3.6).
    let retried = false;
    for (let call: ModelCall | undefined = last; call?.retryOf !== undefined; ) {
      const before = byId.get(call.retryOf);
      if (before?.state === "completed") retried = true;
      call = before;
    }
    return retried
      ? { kind: "retried", purpose: last.purpose }
      : { kind: "fresh_retry", purpose: last.purpose, modelCallId: last.modelCallId };
  }
  // A send that retries an all-rejected call and didn't complete used the step's fresh retry.
  if (last !== undefined && last.state !== "completed" && last.retryOf !== undefined)
    for (let call: ModelCall | undefined = last; call?.retryOf !== undefined; ) {
      call = byId.get(call.retryOf);
      if (ours(call) && allRejected(call)) return { kind: "retried", purpose: call.purpose };
    }
  return undefined;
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
