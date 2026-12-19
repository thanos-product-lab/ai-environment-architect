import { comparePaths } from "../paths.js";
import type { CallPurpose } from "../validation/aliases.js";
import type { RecordOf, SessionRecord } from "./records.js";

// What the checks refused (IMPL §2.16): derived from the records every session holds, each
// model call's counts and events and the failed records of §4.4.3. Nothing here is recorded.

type ModelCall = RecordOf<"model_call">;
type FailedRecord = SessionRecord & {
  readonly status: "failed_validation";
  readonly itemKey: string;
  readonly rejectedBy: readonly [string];
  readonly producedBy: string;
  readonly proposed: unknown;
};
export type FailedRecommendation = RecordOf<"recommendation_revision"> & FailedRecord;

export const ANALYSIS_CALLS: readonly CallPurpose[] = ["analyse", "analyse_expansion"];
export const RECOMMENDATION_CALLS: readonly CallPurpose[] = [
  "recommend",
  "regenerate_recommendations",
];

export interface CheckSummary {
  /**
   * What is counted: every item of the response for the analysis, or recommendations alone for
   * calls 4 and 5, whose responses also hold held-back topics and regeneration steps.
   */
  readonly unit: "items" | "recommendations";
  readonly proposed: number;
  /**
   * Completed calls whose proposed count is unknown: `proposed` is then a lower bound, never
   * counted as zero. The record allows it; a completed call is expected to have one.
   */
  readonly proposedUnknown: number;
  readonly accepted: number;
  readonly relabelled: number;
  readonly rejected: number;
  /** With `recommendations`: the other items those calls' checks rejected. */
  readonly otherRejected: number;
  /** Every rejected item's rule, other items included: by count, most first, then by rule ID, bytewise. */
  readonly byRule: readonly { readonly rule: string; readonly count: number }[];
  /** Calls that ended failed with `SCHEMA` events: nothing from them was checked item by item. */
  readonly unusableResponses: number;
}

/** Each model call as its latest revision, in the order the calls started. */
export function latestCalls(records: readonly SessionRecord[]): ModelCall[] {
  const calls = new Map<string, ModelCall>();
  for (const record of records)
    if (record.type === "model_call") calls.set(record.modelCallId, record);
  return [...calls.values()];
}

function isFailed(record: SessionRecord): record is FailedRecord {
  return "status" in record && record.status === "failed_validation" && "rejectedBy" in record;
}

/** The summary of the completed calls of `purposes`, or undefined when none completed. */
export function checkSummary(
  records: readonly SessionRecord[],
  purposes: readonly CallPurpose[],
): CheckSummary | undefined {
  const unit: CheckSummary["unit"] = purposes.some((p) => RECOMMENDATION_CALLS.includes(p))
    ? "recommendations"
    : "items";
  const calls = latestCalls(records).filter((c) => purposes.includes(c.purpose));
  const completed = calls.filter((c) => c.state === "completed");
  const unusableResponses = calls.filter(
    (c) =>
      c.state === "failed" &&
      "validationEvents" in c &&
      c.validationEvents.some((e) => e.rule === "SCHEMA"),
  ).length;
  if (completed.length === 0) return undefined;
  const ids = new Set(completed.map((c) => c.modelCallId));
  const byRule = new Map<string, number>();
  let rejected = 0;
  for (const record of records)
    if (isFailed(record) && ids.has(record.producedBy)) {
      rejected += 1;
      const rule = record.rejectedBy[0];
      byRule.set(rule, (byRule.get(rule) ?? 0) + 1);
    }
  const sorted = [...byRule.entries()]
    .sort(([a, m], [b, n]) => n - m || comparePaths(a, b))
    .map(([rule, count]) => ({ rule, count }));
  if (unit === "recommendations") {
    const revisions = records.filter(
      (r) => r.type === "recommendation_revision" && ids.has(r.producedBy),
    );
    const failed = revisions.filter(isFailed).length;
    return {
      unit,
      proposed: revisions.length,
      proposedUnknown: 0,
      accepted: revisions.length - failed,
      relabelled: 0,
      rejected: failed,
      otherRejected: rejected - failed,
      byRule: sorted,
      unusableResponses,
    };
  }
  let proposed = 0;
  let proposedUnknown = 0;
  let accepted = 0;
  let relabelled = 0;
  for (const call of completed) {
    if (!("counts" in call)) continue;
    if (call.counts.proposed.state === "known") proposed += call.counts.proposed.value;
    else proposedUnknown += 1;
    accepted += call.counts.accepted;
    relabelled += call.counts.relabelled;
  }
  return {
    unit,
    proposed,
    proposedUnknown,
    accepted,
    relabelled,
    rejected,
    otherRejected: 0,
    byRule: sorted,
    unusableResponses,
  };
}

export interface RejectedRecommendation {
  readonly record: FailedRecommendation;
  readonly rule: string;
  /** The rejecting event's recorded detail; undefined if the call holds no such event. */
  readonly detail: string | undefined;
  /** The call that produced it, for its alias table. */
  readonly call: ModelCall;
}

/** The recommendation revisions calls 4 and 5 rejected, in `seq` order (IMPL §2.16). */
export function rejectedRecommendations(
  records: readonly SessionRecord[],
): RejectedRecommendation[] {
  const calls = new Map(
    latestCalls(records)
      .filter((c) => RECOMMENDATION_CALLS.includes(c.purpose))
      .map((c) => [c.modelCallId, c]),
  );
  const out: RejectedRecommendation[] = [];
  for (const record of records) {
    if (record.type !== "recommendation_revision" || !isFailed(record)) continue;
    const call = calls.get(record.producedBy);
    if (call === undefined) continue;
    const rule = record.rejectedBy[0];
    const events = "validationEvents" in call ? call.validationEvents : [];
    const event = events.find(
      (e) => e.itemKey === record.itemKey && e.outcome === "rejected" && e.rule === rule,
    );
    out.push({ record: record as FailedRecommendation, rule, detail: event?.detail, call });
  }
  return out;
}
