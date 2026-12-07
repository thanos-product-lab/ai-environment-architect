import type { activeEffort, spentCost } from "../core/session/calls.js";

// Cost and effort in words, as `status` and the DONE screen show them (IMPL §2.2, §2.9). Unknown
// is never zero: a cost or effort with unknown parts says so, with what is known.

export function costText(cost: ReturnType<typeof spentCost>): string {
  if (cost.calls === 0) return "$0.00 (no model calls yet)";
  if (cost.state === "known")
    return `$${cost.value.toFixed(2)} (${cost.calls} model call${cost.calls === 1 ? "" : "s"}, estimated)`;
  return (
    `unknown: $${cost.knownPartsSum.toFixed(2)} known, ${cost.unknownCalls} call` +
    `${cost.unknownCalls === 1 ? "" : "s"} without a cost`
  );
}

export function effortText(effort: ReturnType<typeof activeEffort>["measured"]): string {
  if (effort.state === "known") return `${minutes(effort.value)} waiting for you`;
  if (effort.state === "unknown")
    return (
      `unknown: steps came from files, which aren't timed (${minutes(effort.knownPartsSum)} ` +
      "measured)"
    );
  return (
    `at least ${minutes(effort.value)}: ${effort.interruptedIntervals} interrupted, ` +
    `${effort.inProgressIntervals} in progress`
  );
}

export function minutes(ms: number): string {
  const m = Math.round(ms / 60_000);
  return `${m} minute${m === 1 ? "" : "s"}`;
}
