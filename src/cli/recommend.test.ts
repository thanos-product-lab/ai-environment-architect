import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  CALLS_1_TO_3,
  type CliHarness,
  FIRST_SESSION,
  recommendations,
  recorded,
  started,
} from "../../test/support/cli.js";
import {
  atClarify,
  atRecommend,
  decisions,
  latestState,
  ofType,
  onTerminal,
  questions,
  session,
  sessionIdOf,
} from "../../test/support/cli-session.js";
import type { Answer } from "../../test/support/run-harness.js";
import type { ModelRequest } from "../core/request.js";
import { runCommand } from "./commands.js";

const ID = FIRST_SESSION;

// `recommend` (IMPL §2.7, §2.12): call 4, the regeneration that is due, the overview, and what
// a stop says will work next.

const harnesses: CliHarness[] = [];
afterEach(() => {
  for (const h of harnesses.splice(0)) h.cleanup();
});

const QUESTION = "[s] Skip   [q] Save and quit";
const SCOPE = "Press Enter to keep it";
const EXCEPTIONS = "an empty line ends them";
const SUMMARY = "[x] Discard";

const failing: Answer = (request: ModelRequest) => ({
  kind: "connection" as const,
  requestBytes: new TextEncoder().encode(JSON.stringify(request)),
});
const FAILS = Array.from({ length: 4 }, () => failing);

/** One recommendation, which fails validation, and nothing else: every result is rejected. */
const allRejected = JSON.stringify({
  recommendations: [
    {
      key: "r9",
      kind: "fact",
      operation: "add",
      target: { kind: "newSection", heading: "Nothing" },
      rationale: "Unsupported.",
      support: ["D-9"],
      references: [],
      scope: { kind: "repository" },
      content: "Nothing supports this.",
    },
  ],
  heldBack: [],
});

async function recommend(h: CliHarness, script: readonly Answer[]) {
  const run = h.with({ script });
  return { code: await runCommand(["recommend"], run.deps), run };
}

describe("recommend: call 4 (IMPL §2.7)", () => {
  it("records the open question as skipped, sends call 4, and ends with the overview by section", async () => {
    const h = await atRecommend(harnesses);
    const id = sessionIdOf(h);
    const { code, run } = await recommend(h, [recommendations()]);
    expect(code).toBe(0);
    const file = session(h);
    expect(questions(file).map((q) => q.status)).toEqual(["answered", "skipped"]);
    const skippedAt = ofType(file, "question").findLast((q) => q.status === "skipped")?.seq ?? 0;
    const callAt = ofType(file, "model_call").find((c) => c.purpose === "recommend")?.seq ?? 0;
    expect(skippedAt).toBeLessThan(callAt);
    expect(latestState(file)).toMatchObject({ stage: "review", status: "ready" });

    const out = run.out();
    expect(out).toContain(`RECOMMEND · step 3 of 5 · session ${id}`);
    expect(out).toContain("Sending the recommendations call…");
    expect(out).toContain("2 recommendations for CLAUDE.md · 1 add · 1 revise");
    expect(out).toMatch(/ {2}Rules\n {4}2 {2}revise · policy · Rules › item 1\n/);
    expect(out).toMatch(/ {2}Testing \(new section\)\n {4}1 {2}add · policy\n/);
    expect(out).toContain("1 held back:");
    expect(out).toContain("Which test runner new tests should use (waits on a skipped question)");
    expect(out).toContain("Next: aea review");
    expect(out.split("\n").every((line) => line.length <= 80)).toBe(true);
  });

  it("a rejected request shows the API's error type and message, never the request or the key", async () => {
    const h = await atRecommend(harnesses, { env: { ANTHROPIC_API_KEY: "sk-ant-secret-key" } });
    const body = {
      type: "error",
      error: {
        type: "invalid_request_error",
        message: "Your credit balance is too low to access the Anthropic API.\nPlease go to Plans.",
      },
      request_id: "req_011",
    };
    let sentText = "";
    const rejected: Answer = (request: ModelRequest) => {
      sentText = JSON.stringify(request);
      return {
        kind: "http_error",
        requestBytes: new TextEncoder().encode(sentText),
        responseBytes: new TextEncoder().encode(JSON.stringify(body)),
        status: 400,
      };
    };
    const { code, run } = await recommend(h, [rejected]);
    expect(code).toBe(1);
    const err = run.err();
    expect(err).toContain(
      "The recommendations call failed after its retries: http_400 invalid_request_error: Your " +
        "credit balance is too low to access the Anthropic API. Please go to Plans.",
    );
    expect(err).not.toContain("sk-ant-secret-key");
    expect(err).not.toContain("req_011");
    expect(sentText).toContain("Do the tests also run in CI?");
    expect(err).not.toContain("Do the tests also run in CI?");
    // The record keeps the code-written message only (IMPL §4.6).
    const call = ofType(session(h), "model_call").findLast((c) => c.purpose === "recommend");
    expect(call).toMatchObject({
      state: "failed",
      error: { kind: "request", message: "http_400" },
    });
  });

  it("a rejected request whose body isn't an API error shows the status alone", async () => {
    const h = await atRecommend(harnesses);
    const rejected: Answer = (request: ModelRequest) => ({
      kind: "http_error",
      requestBytes: new TextEncoder().encode(JSON.stringify(request)),
      responseBytes: new TextEncoder().encode("<html>Bad gateway</html>"),
      status: 400,
    });
    const { code, run } = await recommend(h, [rejected]);
    expect(code).toBe(1);
    expect(run.err()).toContain("The recommendations call failed after its retries: http_400\n");
  });

  it("a long API error message is cut to 300 characters", async () => {
    const h = await atRecommend(harnesses);
    const message = "x".repeat(400);
    const rejected: Answer = (request: ModelRequest) => ({
      kind: "http_error",
      requestBytes: new TextEncoder().encode(JSON.stringify(request)),
      responseBytes: new TextEncoder().encode(
        JSON.stringify({ type: "error", error: { type: "invalid_request_error", message } }),
      ),
      status: 400,
    });
    const { run } = await recommend(h, [rejected]);
    expect(run.err()).toContain(
      `http_400 ${`invalid_request_error: ${"x".repeat(400)}`.slice(0, 299)}…\n`,
    );
  });

  it("counts the results validation left out", async () => {
    const h = await atRecommend(harnesses);
    const extra = JSON.parse(allRejected).recommendations;
    const { code, run } = await recommend(h, [recommendations(["r1"], extra)]);
    expect(code).toBe(0);
    expect(run.out()).toContain(
      "Some results couldn't be verified against your repository and were left out: 1.",
    );
    expect(run.out()).toContain("1 recommendation for CLAUDE.md · 1 add");
  });

  it("a failed call stops with exit 1, back at recommend, and running it again sends call 4 again", async () => {
    const h = await atRecommend(harnesses);
    const first = await recommend(h, FAILS);
    expect(first.code).toBe(1);
    expect(first.run.err()).toContain("The recommendations call failed after its retries");
    expect(first.run.err()).toContain(
      `Run \`aea recommend --session ${ID}\` again to send it again.`,
    );
    expect(latestState(session(h))).toMatchObject({ stage: "recommend", status: "awaiting_user" });
    const second = await recommend(h, [recommendations()]);
    expect(second.code).toBe(0);
  });

  it("every result rejected offers the one fresh retry, and after it, a new session", async () => {
    const h = await atRecommend(harnesses);
    const first = await recommend(h, [allRejected]);
    expect(first.code).toBe(1);
    expect(first.run.err()).toContain("Every result of the recommendations call failed validation");
    expect(first.run.err()).toContain(
      `Run \`aea recommend --session ${ID}\` again to send the recommendations call once more.`,
    );
    // review can't end the session as no_change in the stage's place (IMPL §2.12).
    const reviewed = h.with({ tty: true });
    expect(await runCommand(["review"], reviewed.deps)).toBe(3);
    expect(reviewed.err()).toContain(`Run \`aea recommend --session ${ID}\` again`);
    const second = await recommend(h, [allRejected]);
    expect(second.code).toBe(1);
    expect(second.run.err()).toContain("Start a new session: `aea start");
    const again = h.with({ tty: true });
    expect(await runCommand(["review"], again.deps)).toBe(3);
    expect(again.err()).toContain("failed validation twice");
    expect(latestState(session(h))).toMatchObject({ stage: "recommend" });
    const third = await recommend(h, [recommendations()]);
    expect(third.code).toBe(1);
    expect(third.run.sent).toHaveLength(0);
  });

  it("with no recommendations says so, and still names review as the next step", async () => {
    const h = await atRecommend(harnesses);
    const none = JSON.stringify({
      recommendations: [],
      heldBack: [],
      noChangeReason: "CLAUDE.md already says what the developer decided.",
    });
    const { code, run } = await recommend(h, [none]);
    expect(code).toBe(0);
    expect(run.out()).toContain("No recommendations for CLAUDE.md.");
    expect(run.out()).toContain("CLAUDE.md already says what the developer decided.");
    expect(run.out()).toContain("Next: aea review");
  });

  it("refuses with exit 3, sending nothing, when a file changed since the snapshot", async () => {
    const h = await atRecommend(harnesses);
    writeFileSync(join(h.repo, "src", "a.ts"), "export const changed = true;\n");
    const before = session(h).records.length;
    const { code, run } = await recommend(h, [recommendations()]);
    expect(code).toBe(3);
    expect(run.err()).toContain("Files in the repository changed");
    expect(run.sent).toHaveLength(0);
    // Nothing recorded, not even the open questions' skips (IMPL §2.2).
    expect(session(h).records).toHaveLength(before);
  });

  it("is refused at stage clarify, exit 3, and continue at recommend runs it", async () => {
    const h = await atClarify(harnesses);
    const refusedAt = await recommend(h, []);
    expect(refusedAt.code).toBe(3);
    expect(refusedAt.run.err()).toContain("aea answer");

    const at = await atRecommend(harnesses);
    const run = at.with({ script: [recommendations()] });
    expect(await runCommand(["continue"], run.deps)).toBe(0);
    expect(latestState(session(at))).toMatchObject({ stage: "review" });
  });

  it("with nothing due, sends nothing and moves to review", async () => {
    const h = await atRecommend(harnesses);
    await recommend(h, [recommendations()]);
    const again = await recommend(h, []);
    expect(again.code).toBe(0);
    expect(again.run.out()).toContain("Nothing is due: no call was needed.");
    expect(again.run.sent).toHaveLength(0);
    expect(latestState(session(h))).toMatchObject({ stage: "review" });
  });
});

/** Call 3 with seven questions: with the budget of 5, the last two are recorded unreached. */
function sevenQuestions(): string {
  const first = JSON.parse(recorded("generate_questions")).questions[0];
  const more = [["F-2"], ["F-1"], ["F-4"], ["F-1", "F-2"], ["F-2", "F-4"], ["F-1", "F-4"]].map(
    (resolves, i) => ({
      key: `q${i + 2}`,
      prompt: `Which test runner should package ${i + 2} use?`,
      reason: "The manifest names vitest, but nothing says it is required.",
      resolves,
      scope: { kind: "repository" },
      options: [{ label: "vitest" }, { label: "Any runner" }],
    }),
  );
  return JSON.stringify({ questions: [first, ...more] });
}

describe("recommend: topics held back by an unreached question (IMPL §2.7, §2.8)", () => {
  it("says the question was beyond the question budget, naming it, not that it waits", async () => {
    const h = await started({ script: [...CALLS_1_TO_3.slice(0, 2), sevenQuestions()] });
    harnesses.push(h);
    expect(await runCommand(["continue"], h.deps)).toBe(0);
    expect(questions(session(h)).map((q) => q.status)).toEqual([
      ...Array(5).fill("open"),
      "unreached",
      "unreached",
    ]);
    const answered = await onTerminal(
      h,
      ["answer"],
      [
        [QUESTION, "1"],
        [SCOPE, ""],
        [EXCEPTIONS, ""],
        [QUESTION, "q"],
        [SUMMARY, "y"],
      ],
    );
    expect(answered.code).toBe(0);
    const callFour = JSON.stringify({
      recommendations: [],
      heldBack: [
        { topic: "Package 6's test runner", blockedBy: ["Q-6"] },
        { topic: "Packages 2 and 6", blockedBy: ["Q-2", "Q-6"] },
        { topic: "Packages 6 and 7", blockedBy: ["Q-6", "Q-7"] },
      ],
      noChangeReason: "Every topic waits on a question.",
    });
    const { code, run } = await recommend(h, [callFour]);
    expect(code, run.err()).toBe(0);
    const out = run.out();
    expect(out).toContain("3 held back:");
    expect(out).toContain("Packages 6 and 7 (its questions were beyond the question budget of 5)");
    expect(out).toContain(
      "Package 6's test runner (its question was beyond the question budget of 5)",
    );
    expect(out).toContain(
      "Packages 2 and 6 (waits on a skipped question; another was beyond the question\n  budget of 5)",
    );
    expect(out).not.toContain("an open question");

    // With nothing to decide, review writes the document and ends the session (IMPL §2.10).
    expect((await onTerminal(h, ["review"], [])).code).toBe(0);
    const document = readFileSync(join(h.storage, "sessions", ID, "review.md"), "utf8");
    expect(document).toContain(
      '- Package 6\'s test runner: question "Which test runner should package 6 use?" was ' +
        "beyond the question budget of 5",
    );
  });
});

describe("recommend: a correction's regeneration (IMPL §2.7, §3.3.6)", () => {
  async function corrected(): Promise<CliHarness> {
    const h = await atRecommend(harnesses);
    expect((await recommend(h, [recommendations(["r1"])])).code).toBe(0);
    const { code } = await onTerminal(
      h,
      ["answer", "--correct", "1"],
      [
        [QUESTION, "Only in CI."],
        [SCOPE, ""],
        [EXCEPTIONS, ""],
        [SUMMARY, "y"],
      ],
    );
    expect(code).toBe(0);
    return h;
  }

  it("sends call 5 for the correction that is due, and shows the revised recommendation", async () => {
    const h = await corrected();
    expect(latestState(session(h))).toMatchObject({ stage: "recommend" });
    const { code, run } = await recommend(h, [recorded("regenerate_recommendations")]);
    expect(code).toBe(0);
    expect(run.out()).toContain("Sending the regeneration call…");
    expect(run.out()).toContain("1 recommendation for CLAUDE.md · 1 add");
    expect(latestState(session(h))).toMatchObject({ stage: "review" });
    expect(
      ofType(session(h), "model_call").some((c) => c.purpose === "regenerate_recommendations"),
    ).toBe(true);
  });

  it("a failed regeneration leaves the correction due: another correction is refused on a terminal", async () => {
    const h = await corrected();
    const failed = await recommend(h, FAILS);
    expect(failed.code).toBe(1);
    expect(failed.run.err()).toContain(
      `Run \`aea recommend --session ${ID}\` again to retry the regeneration.`,
    );
    const tty = h.with({ tty: true });
    expect(await runCommand(["answer", "--correct", "1"], tty.deps)).toBe(3);
    expect(tty.err()).toContain("A correction is already due");
    expect(decisions(session(h))).toHaveLength(2);
    const retried = await recommend(h, [recorded("regenerate_recommendations")]);
    expect(retried.code).toBe(0);
  });
});
