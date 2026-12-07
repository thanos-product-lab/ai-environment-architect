import { API_VERSION } from "../adapters/claude/client.js";
import { PRICE_TABLE } from "../adapters/claude/prices.js";
import { loadReleasedPrompts } from "../adapters/prompts/released.js";
import type { RunDeps } from "../core/run/analysis.js";
import { spentCost } from "../core/session/calls.js";
import type { RecordOf, SessionRecord } from "../core/session/records.js";
import type { HeldSession } from "../core/session/store.js";
import type { CliDeps } from "./deps.js";
import { refused } from "./exit.js";

// What the steps that send model calls share (IMPL §2.4, §2.7, §2.12): the API key, the run's
// dependencies, the calls' names, and the wording of a stop, so analysis and `recommend` say the
// same thing for the same situation.

export const API_KEY_VARIABLE = "ANTHROPIC_API_KEY";

export function apiKey(deps: CliDeps): string {
  const key = deps.env[API_KEY_VARIABLE];
  if (key === undefined || key.trim() === "")
    throw refused(
      `${API_KEY_VARIABLE} isn't set. Set it to your Anthropic API key, for example\n` +
        `  export ${API_KEY_VARIABLE}=sk-ant-…\nthen run the command again. Nothing was read or sent.`,
    );
  return key;
}

export function runDeps(deps: CliDeps, key: string, fs: RunDeps["fs"]): RunDeps {
  return {
    ...deps.model(key),
    prices: PRICE_TABLE,
    clock: deps.clock,
    sleep: deps.sleep,
    fs,
    prompts: loadReleasedPrompts(),
    apiVersion: API_VERSION,
  };
}

/**
 * A stop in a step that sends model calls: what happened, for the message. A `final` stop can't be cleared by running
 * the step again in this session (the budget, or a request that doesn't fit); otherwise the next
 * action comes from the records' resume rule.
 */
export class StepStop extends Error {
  readonly final: boolean;
  constructor(message: string, final = false) {
    super(message);
    this.final = final;
  }
}

export const CALL_NAME = {
  analyse: "analysis call (1 of 3)",
  analyse_expansion: "expansion call (2 of 3)",
  generate_questions: "questions call (3 of 3)",
  recommend: "recommendations call",
  regenerate_recommendations: "regeneration call",
} as const;

export type StepCall = keyof typeof CALL_NAME;

/** The calls each step sends, in order: what a budget stop lists as not run (IMPL §2.12). */
const STEP_CALLS: readonly (readonly StepCall[])[] = [
  ["analyse", "analyse_expansion", "generate_questions"],
  ["recommend"],
  ["regenerate_recommendations"],
];

export function allRejectedStop(call: StepCall): string {
  return (
    `Every result of the ${CALL_NAME[call]} failed validation against your repository, ` +
    "so none was used."
  );
}

export function callStop(
  call: StepCall,
  outcome: { kind: "failed"; error: { kind: string; message: string } } | { kind: "not_sent" },
  session: HeldSession,
): string {
  if (outcome.kind === "not_sent") {
    const calls = STEP_CALLS.find((step) => step.includes(call)) ?? [call];
    const remaining = calls.slice(calls.indexOf(call)).map((c) => `the ${CALL_NAME[c]}`);
    throw new StepStop(
      `The generation budget was reached. Not run: ${remaining.join(", ")}. Raising the ` +
        "budget isn't in v0.1.0; give the new session a higher --max-cost-usd.",
      true,
    );
  }
  const { error } = outcome;
  if (error.kind === "truncated") {
    const reserved = session.records
      .filter((r): r is RecordOf<"model_call"> => r.type === "model_call")
      .at(-1)?.inputManifest.tokenCheck?.reservedOutputTokens;
    return (
      `The ${CALL_NAME[call]}'s response reached its output limit, so nothing from it was used ` +
      `(reservedOutputTokens: ${reserved ?? "unknown"}). Raising the limit isn't in v0.1.0, ` +
      "so running the step again sends the same request with the same limit."
    );
  }
  if (error.kind === "refusal")
    return `The model declined the ${CALL_NAME[call]}. ${error.message}`;
  return `The ${CALL_NAME[call]} failed after its retries: ${error.message}`;
}

/** A request that doesn't fit: final, since the same snapshot and settings fit no better. */
export function tokenStop(
  call: StepCall,
  stop:
    | { state: "stopped"; stop: { inputTokens: number; contextLimit: number } }
    | { state: "context_exceeds_input_limit"; inputTokens: number; contextLimit: number }
    | { state: "limit_unavailable"; reason: string }
    | { state: string },
): StepStop {
  const name = CALL_NAME[call];
  if (stop.state === "stopped" && "stop" in stop)
    return new StepStop(
      `The ${name} needs ${stop.stop.inputTokens} input tokens and the model takes ` +
        `${stop.stop.contextLimit}. CLAUDE.md is always sent whole: shorten it, or give the ` +
        "new session a model with a larger input limit (--model). Nothing was sent.",
      true,
    );
  if (stop.state === "context_exceeds_input_limit" && "inputTokens" in stop)
    return new StepStop(
      `The ${name} needs ${stop.inputTokens} input tokens and the model takes ` +
        `${stop.contextLimit}, even with every removable part left out. The known facts, the ` +
        "manifests and CLAUDE.md are never removed. Give the new session a model with a " +
        "larger input limit (--model). Nothing was sent.",
      true,
    );
  // The lookup may work next time.
  if (stop.state === "limit_unavailable" && "reason" in stop)
    return new StepStop(
      `The model's input limit couldn't be looked up (${stop.reason}), so the ${name} wasn't sent.`,
    );
  return new StepStop(`The ${name} doesn't fit the model's input limit, so it wasn't sent.`, true);
}

/** The items the last call's validation rejected (§2.12); the details are in the export. */
export function rejectedInLastCall(records: readonly SessionRecord[]): number {
  const last = records.filter((r): r is RecordOf<"model_call"> => r.type === "model_call").at(-1);
  if (last === undefined || last.state !== "completed") return 0;
  // Items, not rule events: one item can break more than one rule.
  const { proposed, accepted } = last.counts;
  return proposed.state === "known" ? Math.max(0, proposed.value - accepted) : 0;
}

export function costSoFar(records: readonly SessionRecord[]): string {
  const cost = spentCost(records);
  return cost.state === "known"
    ? `$${cost.value.toFixed(2)}`
    : `at least $${cost.knownPartsSum.toFixed(2)}`;
}
