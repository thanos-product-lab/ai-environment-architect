import { describe, expect, it } from "vitest";
import { callDraft, completedCall, newLog } from "../../../test/support/session.js";
import { recoverInterruptedWork } from "./calls.js";
import type { SessionLog } from "./log.js";
import {
  analysisResume,
  completeIfApplied,
  lastActivity,
  latestState,
  moveTo,
  nextStep,
  recommendStep,
} from "./stages.js";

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
  purpose: "analyse" | "generate_questions" | "recommend",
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

describe("recommendStep (IMPL §2.7, §2.12)", () => {
  function analysed(): SessionLog {
    const log = started();
    completed(log);
    const three = log.start(callDraft({ purpose: "generate_questions" }));
    log.revise("model_call", three.modelCallId, completedCall());
    return log;
  }

  it("sends call 4 while none has completed, also after one failed or was interrupted", () => {
    const log = analysed();
    expect(recommendStep(log.records)).toEqual({ kind: "recommend" });
    log.start(callDraft({ purpose: "recommend" }));
    recoverInterruptedWork(log);
    expect(recommendStep(log.records)).toEqual({ kind: "recommend" });
  });

  it("offers call 4's one fresh retry when it completed with every item rejected", () => {
    const log = analysed();
    const call = allRejected(log, "recommend");
    expect(recommendStep(log.records)).toEqual({ kind: "fresh_retry", modelCallId: call });
  });

  it("has no other once the fresh retry rejected everything too, or didn't complete", () => {
    const log = analysed();
    const first = allRejected(log, "recommend");
    allRejected(log, "recommend", first);
    expect(recommendStep(log.records)).toEqual({ kind: "retried" });

    const other = analysed();
    const again = allRejected(other, "recommend");
    other.start(callDraft({ purpose: "recommend", retryOf: again, attempt: 2 }));
    recoverInterruptedWork(other);
    expect(recommendStep(other.records)).toEqual({ kind: "retried" });
  });

  it("has nothing due once call 4 completed and no correction is due", () => {
    const log = analysed();
    const four = log.start(callDraft({ purpose: "recommend" }));
    log.revise("model_call", four.modelCallId, completedCall());
    expect(recommendStep(log.records)).toEqual({ kind: "nothing_due" });
  });
});

describe("lastActivity", () => {
  it("is the time of the last record", () => {
    const log = started();
    moveTo(log, "clarify", "ready");
    expect(lastActivity(log.records)).toBe(log.records.at(-1)?.createdAt);
  });
});

describe("completeIfApplied (IMPL §2.9)", () => {
  const H = `sha256:${"a".repeat(64)}` as const;
  function attempt(log: SessionLog, state: "started" | "blocked") {
    return log.start({
      type: "apply_attempt",
      artifactRevisionId: "art_1",
      reviewId: "revw_1",
      expectedOriginal: "absent",
      intendedHash: H,
      freshness:
        state === "blocked"
          ? {
              state: "blocked",
              blockers: [{ rule: "destination", from: "absent", to: H }],
              changedPaths: [],
            }
          : { state: "fresh" },
      state,
      startedAt: "2026-11-01T10:00:00.000Z",
      ...(state === "blocked"
        ? { endedAt: { state: "known", value: "2026-11-01T10:00:00.000Z" } }
        : {}),
    } as never) as { applyAttemptId: string };
  }

  it("ends the session applied after a succeeded attempt, once", () => {
    const log = started();
    moveTo(log, "apply", "awaiting_user");
    const a = attempt(log, "started");
    expect(completeIfApplied(log)).toBe(false);
    log.revise("apply_attempt", a.applyAttemptId, {
      state: "succeeded",
      resultHash: H,
      endedAt: { state: "known", value: "2026-11-01T10:00:01.000Z" },
    });
    expect(completeIfApplied(log)).toBe(true);
    expect(latestState(log.records)).toMatchObject({
      stage: "complete",
      status: "completed",
      outcome: "applied",
    });
    expect(completeIfApplied(log)).toBe(false);
  });

  it("does nothing for a blocked attempt", () => {
    const log = started();
    moveTo(log, "apply", "awaiting_user");
    attempt(log, "blocked");
    expect(completeIfApplied(log)).toBe(false);
    expect(latestState(log.records).outcome).toBeUndefined();
  });
});
