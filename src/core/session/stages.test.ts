import { describe, expect, it } from "vitest";
import { callDraft, completedCall, newLog } from "../../../test/support/session.js";
import { recoverInterruptedWork } from "./calls.js";
import type { SessionLog } from "./log.js";
import { analysisResume, lastActivity, moveTo, nextStep } from "./stages.js";

// What `continue` runs next, and the stage changes the CLI records (IMPL §2.2, §2.4).

function started(): SessionLog {
  const log = newLog();
  log.start({
    type: "session_state",
    productVersion: "0.1.0",
    stage: "inspect",
    status: "awaiting_user",
  });
  return log;
}

describe("nextStep (IMPL §2.2, continue)", () => {
  it.each([
    ["inspect", "analysis"],
    ["clarify", "answer"],
    ["recommend", "recommend"],
    ["review", "review"],
    ["apply", "apply"],
  ] as const)("at stage %s it is %s", (stage, step) => {
    const log = started();
    moveTo(log, stage, "ready");
    expect(nextStep(log.records)).toBe(step);
  });

  it("is none once the session has an outcome", () => {
    const log = started();
    log.revise("session_state", "session_state", {
      stage: "complete",
      status: "completed",
      outcome: "no_change",
    });
    expect(nextStep(log.records)).toBe("none");
  });
});

describe("moveTo", () => {
  it("changes stage and status, and clears a reason the last state had", () => {
    const log = started();
    log.revise("session_state", "session_state", { status: "ready", reason: "interrupted" });
    const state = moveTo(log, "clarify", "awaiting_user");
    expect(state).toMatchObject({ stage: "clarify", status: "awaiting_user" });
    expect("reason" in state && state.reason !== undefined).toBe(false);
  });
});

function completed(log: SessionLog): void {
  const call = log.start(callDraft({ purpose: "analyse" }));
  log.revise("model_call", call.modelCallId, completedCall());
}

describe("analysisResume (IMPL §2.4, §2.12)", () => {
  it("runs from call 1 while no call 1 has completed", () => {
    const log = started();
    expect(analysisResume(log.records)).toEqual({ kind: "from_start" });
    log.start(callDraft({ purpose: "analyse" }));
    expect(analysisResume(log.records)).toEqual({ kind: "from_start" });
  });

  it("runs call 3 again once the earlier run reached it", () => {
    const log = started();
    completed(log);
    log.start(callDraft({ purpose: "generate_questions" }));
    expect(analysisResume(log.records)).toEqual({ kind: "questions" });
  });

  it("can't resume between call 1 and call 3", () => {
    const log = started();
    completed(log);
    expect(analysisResume(log.records)).toEqual({ kind: "cannot_resume" });
  });

  it.each(["analyse", "generate_questions"] as const)(
    "offers the one fresh retry when the last %s call completed with every item rejected",
    (purpose) => {
      const log = started();
      if (purpose === "generate_questions") completed(log);
      const call = allRejected(log, purpose);
      expect(analysisResume(log.records)).toEqual({
        kind: "fresh_retry",
        purpose,
        modelCallId: call,
      });
    },
  );

  it("a fresh retry that failed has used the step's one fresh retry", () => {
    const log = started();
    const first = allRejected(log, "analyse");
    const retry = log.start(callDraft({ purpose: "analyse", retryOf: first, attempt: 2 }));
    recoverInterruptedWork(log);
    expect(log.revisions("model_call", retry.modelCallId).at(-1)?.state).toBe("interrupted");
    expect(analysisResume(log.records)).toEqual({ kind: "retried", purpose: "analyse" });
  });

  it("after the fresh retry also rejected everything, there is no other", () => {
    const log = started();
    const first = allRejected(log, "analyse");
    allRejected(log, "analyse", first);
    expect(analysisResume(log.records)).toEqual({ kind: "retried", purpose: "analyse" });
  });
});

function allRejected(
  log: SessionLog,
  purpose: "analyse" | "generate_questions",
  retryOf?: string,
): string {
  const call = log.start(
    callDraft(retryOf === undefined ? { purpose } : { purpose, retryOf, attempt: 2 }),
  );
  log.revise("model_call", call.modelCallId, {
    ...completedCall(),
    counts: {
      proposed: { state: "known", value: 3 },
      accepted: 0,
      corrected: 0,
      relabelled: 0,
      rejectedByRule: { "CIT-001": 3 },
    },
  });
  return call.modelCallId;
}

describe("lastActivity", () => {
  it("is the time of the last record", () => {
    const log = started();
    moveTo(log, "clarify", "ready");
    expect(lastActivity(log.records)).toBe(log.records.at(-1)?.createdAt);
  });
});
