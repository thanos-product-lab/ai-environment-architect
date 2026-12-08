import type { activeEffort, spentCost } from "../core/session/calls.js";

// Cost and effort in words, the same in `status` and on apply's DONE screen (IMPL §2.2, §2.9).
// Unknown is never zero: a cost with calls that reported no usage is a lower bound, said as
// "at least", and a step answered from a file wasn't timed, which is said, not counted as 0.

export function costText(cost: ReturnType<typeof spentCost>): string {
  if (cost.state === "known") return dollars(cost.value);
  const n = cost.unknownCalls;
  return `at least ${dollars(cost.knownPartsSum)} (${n} call${n === 1 ? "" : "s"} reported no usage)`;
}

export function effortText(effort: ReturnType<typeof activeEffort>["measured"]): string {
  if (effort.state === "unknown") return "not measured (answered from files)";
  if (effort.state === "lower_bound")
    return effort.value < 60_000 ? "at least a few seconds" : `at least ${duration(effort.value)}`;
  return duration(effort.value);
}

/** "under a minute", or "about N minutes", rounded to the nearest minute. */
export function duration(ms: number): string {
  if (ms < 60_000) return "under a minute";
  const m = Math.round(ms / 60_000);
  return `about ${m} minute${m === 1 ? "" : "s"}`;
}

const dollars = (value: number) => `$${value.toFixed(2)}`;
