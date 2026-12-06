import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  CALLS_1_TO_3,
  type CliHarness,
  type CliHarnessOptions,
  started,
  TWO_QUESTIONS,
} from "../../test/support/cli.js";
import { openStorage } from "../adapters/storage/node-storage.js";
import type { AnswersFile } from "../core/session/answers-file.js";
import { SessionLog } from "../core/session/log.js";
import type { RecordOf, SessionFile, SessionRecord } from "../core/session/records.js";
import { HeldSession, openSession } from "../core/session/store.js";
import { runCommand } from "./commands.js";

// `answer` (IMPL §2.6): on a terminal, from a file, and corrections.

const harnesses: CliHarness[] = [];
afterEach(() => {
  for (const h of harnesses.splice(0)) h.cleanup();
});

/** A session at stage clarify with two open questions, the second limited to `src`. */
async function atClarify(options: CliHarnessOptions = {}): Promise<CliHarness> {
  const h = await started({
    script: [...CALLS_1_TO_3.slice(0, 2), TWO_QUESTIONS],
    ...options,
  });
  harnesses.push(h);
  if ((await runCommand(["continue"], h.deps)) !== 0) throw new Error(h.err());
  return h.with({ script: [] });
}

/** The harness's only session. */
function sessionIdOf(h: CliHarness): string {
  const [id, ...rest] = readdirSync(join(h.storage, "sessions"));
  if (id === undefined || rest.length > 0) throw new Error("expected one session");
  return id;
}

function session(h: CliHarness): SessionFile {
  return JSON.parse(
    readFileSync(join(h.storage, "sessions", sessionIdOf(h), "session.json"), "utf8"),
  );
}

/** Changes the stored session as another process would: under its lock, then releasing it. */
async function edit(h: CliHarness, change: (log: SessionLog) => unknown): Promise<void> {
  const result = await openStorage(h.storage, { pid: 7777, hostname: "devbox" }).lock(
    sessionIdOf(h),
    { startedAt: "2026-11-01T10:15:00.000Z", productVersion: "0.1.0" },
  );
  if (result.state !== "acquired") throw new Error("expected the lock");
  const loaded = await openSession(result.session);
  if (!loaded.ok) throw new Error("expected the session to load");
  const { records, ...header } = loaded.file;
  await new HeldSession(result.session, header, new SessionLog(h.deps, records)).change(change);
  await result.session.release();
}

/** The intervals after the first `before`: one opened and closed, with its end measured. */
function expectOneClosedInterval(file: SessionFile, before: number): void {
  const added = ofType(file, "effort_interval").slice(before);
  expect(added.map((i) => i.state)).toEqual(["open", "closed"]);
  expect(new Set(added.map((i) => i.effortIntervalId)).size).toBe(1);
  expect(added[1]).toMatchObject({ leftAt: { state: "known" } });
}

const ofType = <T extends SessionRecord["type"]>(file: SessionFile, type: T) =>
  file.records.filter((r): r is RecordOf<T> => r.type === type);

const latestState = (file: SessionFile) => ofType(file, "session_state").at(-1);

const questions = (file: SessionFile) => {
  const latest = new Map<string, RecordOf<"question">>();
  for (const q of ofType(file, "question")) if ("questionId" in q) latest.set(q.questionId, q);
  return [...latest.values()];
};

const decisions = (file: SessionFile) => ofType(file, "decision");

/** Runs `answer` on a terminal and feeds it lines, each after the prompt it answers. */
async function interactive(
  h: CliHarness,
  steps: readonly (readonly [string, string])[],
  args: readonly string[] = [],
) {
  const tty = h.with({ tty: true });
  const run = runCommand(["answer", ...args], tty.deps);
  for (const [prompt, line] of steps) {
    await tty.waitFor(prompt);
    tty.type(line);
  }
  return { code: await run, tty };
}

const QUESTION = "[s] Skip   [q] Save and quit";
const SCOPE = "Press Enter to keep it";
const EXCEPTIONS = "an empty line ends them";
const SUMMARY = "[x] Discard";

describe("answer on a terminal (IMPL §2.6)", () => {
  it("asks in ranked order, then saves the decisions after the summary, and moves to recommend", async () => {
    const h = await atClarify();
    const id = sessionIdOf(h);
    const { code, tty } = await interactive(h, [
      [QUESTION, "1"],
      [SCOPE, ""],
      [EXCEPTIONS, "Docs-only changes"],
      ["", ""],
      [QUESTION, "s"],
      [SUMMARY, "y"],
    ]);
    expect(code).toBe(0);
    const out = tty.out();
    expect(out).toContain(`CLARIFY · step 2 of 5 · session ${id}\nQuestion 1 of 2`);
    expect(out.indexOf("Do the tests also run in CI?")).toBeLessThan(
      out.indexOf("Which test runner should new tests use?"),
    );
    expect(out).toContain("Why we're asking: The rules say the tests run before pushing");
    expect(out).toContain(`CLARIFY · step 2 of 5 · session ${id}\n\nWhat the analysis found:`);
    expect(out).toContain("  1  Yes");
    expect(out).toContain("Applies to: src");
    expect(out).toContain("Recommendations that depend on this will be held back.");
    expect(out).toContain(
      `CLARIFY · step 2 of 5 · session ${id}\nSummary, before anything is saved`,
    );
    expect(out.split("\n").every((line) => line.length <= 80)).toBe(true);
    expect(out).toContain('"Yes"');
    expect(out).toContain("Except: Docs-only changes");

    const file = session(h);
    expect(decisions(file)).toEqual([
      expect.objectContaining({
        statement: "Yes",
        scope: { kind: "repository" },
        exceptions: ["Docs-only changes"],
        origin: "answered_question",
        actor: "developer",
      }),
    ]);
    expect(questions(file).map((q) => q.status)).toEqual(["answered", "open"]);
    expect(latestState(file)).toMatchObject({ stage: "recommend", status: "ready" });
    // One interval: opened at the first prompt, closed at the summary.
    const intervals = ofType(file, "effort_interval");
    expect(intervals.map((i) => i.state)).toEqual(["open", "closed"]);
    expect(intervals[1]).toMatchObject({ leftAt: { state: "known" } });
    expect(out).toContain("Next: aea recommend");
  });

  it("before the summary, saves only the open effort interval, written as the first prompt shows", async () => {
    const h = await atClarify();
    const before = session(h).records.length;
    const tty = h.with({ tty: true });
    const run = runCommand(["answer"], tty.deps);
    await tty.waitFor(QUESTION);
    tty.type("1");
    await tty.waitFor(SCOPE);
    tty.type("");
    await tty.waitFor(EXCEPTIONS);
    tty.type("");
    await tty.waitFor(QUESTION);
    const added = session(h).records.slice(before);
    expect(added).toEqual([expect.objectContaining({ type: "effort_interval", state: "open" })]);
    tty.type("q");
    await tty.waitFor(SUMMARY);
    tty.type("y");
    expect(await run).toBe(0);
  });

  it("a kill before the summary leaves effort a lower bound, not a smaller known value (DM §13.2)", async () => {
    const h = await atClarify();
    // The killed process: its lock's owner is no longer running, and it never reaches the summary.
    const killed = h.with({ tty: true, storage: { pid: 5555 } });
    const abandoned = runCommand(["answer"], killed.deps);
    await killed.waitFor(QUESTION);
    killed.type("1");
    await killed.waitFor(SCOPE);

    const status = h.with({});
    expect(await runCommand(["status", "--json"], status.deps)).toBe(0);
    expect(JSON.parse(status.out()).effort).toMatchObject({
      state: "lower_bound",
      interruptedIntervals: 1,
    });
    // Resuming takes the stale lock and closes the interval as interrupted.
    const resumed = h.with({ tty: true });
    const run = runCommand(["answer"], resumed.deps);
    await resumed.waitFor("[y/N]");
    resumed.type("y");
    await resumed.waitFor(QUESTION);
    resumed.type("q");
    await resumed.waitFor(SUMMARY);
    resumed.type("x");
    expect(await run).toBe(3);
    const closed = ofType(session(h), "effort_interval").filter((i) => i.state === "closed");
    expect(closed[0]).toMatchObject({ leftAt: { state: "unknown", reason: "interrupted" } });
    const after = h.with({});
    await runCommand(["status", "--json"], after.deps);
    expect(JSON.parse(after.out()).effort.state).toBe("lower_bound");
    // The abandoned process, woken, writes nothing: its lock was taken over.
    killed.input.end();
    expect(await abandoned).toBe(1);
  });

  it("takes the developer's own answer, and a narrower scope inside the question's, refusing one outside", async () => {
    const h = await atClarify();
    const { code, tty } = await interactive(h, [
      [QUESTION, "s"],
      [QUESTION, "Vitest, through the shared config"],
      [SCOPE, "lib"],
      [SCOPE, "src/a.ts"],
      [EXCEPTIONS, ""],
      [SUMMARY, "y"],
    ]);
    expect(code).toBe(0);
    expect(tty.out()).toContain("lib is outside the question's scope (src)");
    expect(decisions(session(h))).toEqual([
      expect.objectContaining({
        statement: "Vitest, through the shared config",
        scope: { kind: "paths", paths: ["src/a.ts"] },
      }),
    ]);
  });

  it("changes an answer from the summary, then saves the new one", async () => {
    const h = await atClarify();
    const { code } = await interactive(h, [
      [QUESTION, "1"],
      [SCOPE, ""],
      [EXCEPTIONS, ""],
      [QUESTION, "s"],
      [SUMMARY, "1"],
      [QUESTION, "2"],
      [SCOPE, ""],
      [EXCEPTIONS, ""],
      [SUMMARY, "y"],
    ]);
    expect(code).toBe(0);
    expect(decisions(session(h)).map((d) => d.statement)).toEqual(["No"]);
  });

  it("q goes to the summary: the questions not reached stay open", async () => {
    const h = await atClarify();
    const { code } = await interactive(h, [
      [QUESTION, "q"],
      [SUMMARY, "y"],
    ]);
    expect(code).toBe(0);
    const file = session(h);
    expect(decisions(file)).toEqual([]);
    expect(questions(file).map((q) => q.status)).toEqual(["open", "open"]);
    expect(latestState(file)).toMatchObject({ stage: "recommend" });
  });

  it("discarding records no decision, saves the effort intervals, and exits 3", async () => {
    const h = await atClarify();
    const { code, tty } = await interactive(h, [
      [QUESTION, "1"],
      [SCOPE, ""],
      [EXCEPTIONS, ""],
      [QUESTION, "s"],
      [SUMMARY, "x"],
    ]);
    expect(code).toBe(3);
    expect(tty.err()).toContain("No answer was recorded");
    const file = session(h);
    expect(decisions(file)).toEqual([]);
    expect(latestState(file)).toMatchObject({ stage: "clarify" });
    expect(ofType(file, "effort_interval").filter((i) => i.state === "closed")).toHaveLength(1);
  });

  it("q at the scope prompt, or at the exceptions prompt, goes to the summary without that answer", async () => {
    for (const steps of [
      [
        [QUESTION, "1"],
        [SCOPE, "q"],
      ],
      [
        [QUESTION, "1"],
        [SCOPE, ""],
        [EXCEPTIONS, "q"],
      ],
    ] as const) {
      const h = await atClarify();
      const { code, tty } = await interactive(h, [...steps, [SUMMARY, "y"]]);
      expect(code).toBe(0);
      expect(tty.out()).toContain("No question was answered.");
      expect(decisions(session(h))).toEqual([]);
    }
  });

  it("answers a question left open, again at recommend before call 4", async () => {
    const h = await atClarify();
    await interactive(h, [
      [QUESTION, "s"],
      [QUESTION, "s"],
      [SUMMARY, "y"],
    ]);
    expect(latestState(session(h))).toMatchObject({ stage: "recommend" });
    const { code } = await interactive(h, [
      [QUESTION, "2"],
      [SCOPE, ""],
      [EXCEPTIONS, ""],
      [QUESTION, "q"],
      [SUMMARY, "y"],
    ]);
    expect(code).toBe(0);
    expect(decisions(session(h)).map((d) => d.statement)).toEqual(["No"]);
  });

  it("each decision is dated when it was given, not when the summary saved it", async () => {
    const h = await atClarify();
    await interactive(h, [
      [QUESTION, "1"],
      [SCOPE, ""],
      [EXCEPTIONS, ""],
      [QUESTION, "1"],
      [SCOPE, ""],
      [EXCEPTIONS, ""],
      [SUMMARY, "y"],
    ]);
    const file = session(h);
    const [one, two] = decisions(file);
    const saved = latestState(file)?.createdAt as string;
    expect((one?.decidedAt as string) < (two?.decidedAt as string)).toBe(true);
    expect((two?.decidedAt as string) < saved).toBe(true);
  });

  it("is refused for a finished session, exit 3", async () => {
    const h = await atClarify();
    await edit(h, (log) =>
      log.revise("session_state", "session_state", {
        stage: "complete",
        status: "completed",
        outcome: "no_change",
      }),
    );
    const tty = h.with({ tty: true });
    expect(await runCommand(["answer"], tty.deps)).toBe(3);
    expect(tty.err()).toContain("is finished");
  });

  it("without a terminal and without --answers, exits 2 naming the file option, and records nothing", async () => {
    const h = await atClarify();
    const before = session(h).records.length;
    expect(await runCommand(["answer"], h.deps)).toBe(2);
    expect(h.err()).toContain("`answer` needs a terminal, or the answers in a file");
    expect(h.err()).toContain("aea answer --template");
    expect(session(h).records).toHaveLength(before);
  });

  it("is refused at stage inspect, exit 3", async () => {
    const h = await started();
    harnesses.push(h);
    const tty = h.with({ tty: true });
    expect(await runCommand(["answer"], tty.deps)).toBe(3);
    expect(tty.err()).toContain("aea continue");
  });
});

describe("answer from a file (IMPL §2.6)", () => {
  async function template(h: CliHarness): Promise<AnswersFile> {
    const t = h.with({});
    expect(await runCommand(["answer", "--template"], t.deps)).toBe(0);
    return JSON.parse(t.out());
  }

  function write(h: CliHarness, file: unknown): string {
    const path = join(h.storage, "answers.json");
    writeFileSync(path, typeof file === "string" ? file : JSON.stringify(file));
    return path;
  }

  it("--template prints every open question with an empty answer, takes no lock and records nothing", async () => {
    const h = await atClarify();
    const before = session(h).records.length;
    const file = await template(h);
    expect(file.sessionId).toBe(sessionIdOf(h));
    expect(file.questions.map((q) => [q.prompt, q.answer])).toEqual([
      ["Do the tests also run in CI?", null],
      ["Which test runner should new tests use?", null],
    ]);
    expect(file.correction).toBeNull();
    expect(session(h).records).toHaveLength(before);
  });

  it("records the answers in one change with one file_input interval; a null answer stays open", async () => {
    const h = await atClarify();
    const file = await template(h);
    const [one, two] = file.questions as [
      AnswersFile["questions"][number],
      AnswersFile["questions"][number],
    ];
    one.answer = {
      statement: "Yes, on every push.",
      scope: { kind: "repository" },
      exceptions: [],
    };
    const run = h.with({});
    expect(await runCommand(["answer", "--answers", write(h, file)], run.deps)).toBe(0);
    const saved = session(h);
    expect(decisions(saved).map((d) => d.statement)).toEqual(["Yes, on every push."]);
    expect(questions(saved).map((q) => q.status)).toEqual(["answered", "open"]);
    expect(latestState(saved)).toMatchObject({ stage: "recommend", status: "ready" });
    const intervals = ofType(saved, "effort_interval");
    expect(intervals.at(-1)).toMatchObject({
      state: "closed",
      leftAt: { state: "unknown", reason: "file_input" },
    });
    expect(run.out()).toContain(two.questionId);

    const status = h.with({});
    await runCommand(["status"], status.deps);
    expect(status.out()).toContain("Effort      unknown: steps came from files");
    const json = h.with({});
    await runCommand(["status", "--json"], json.deps);
    expect(JSON.parse(json.out()).effort).toMatchObject({ state: "unknown", reason: "file_input" });
  });

  it("checks the whole file first: any problem exits 2, names every problem, and records nothing", async () => {
    const h = await atClarify();
    const file = await template(h);
    const [one] = file.questions as [AnswersFile["questions"][number]];
    one.answer = {
      statement: "Yes.",
      scope: { kind: "paths", paths: ["../outside"] },
      exceptions: [],
    };
    file.questions.pop();
    const path = join(h.storage, "sessions", sessionIdOf(h), "session.json");
    const before = readFileSync(path, "utf8");
    const run = h.with({});
    expect(await runCommand(["answer", "--answers", write(h, file)], run.deps)).toBe(2);
    expect(run.err()).toContain("../outside");
    expect(run.err()).toContain("is open but not listed");
    expect(readFileSync(path, "utf8")).toBe(before);
  });

  it("a file that isn't JSON, or can't be read, exits 2", async () => {
    const h = await atClarify();
    const run = h.with({});
    expect(await runCommand(["answer", "--answers", write(h, "{")], run.deps)).toBe(2);
    expect(run.err()).toContain("not JSON");
    expect(await runCommand(["answer", "--answers", join(h.storage, "nope.json")], run.deps)).toBe(
      2,
    );
  });

  it("continue with --answers at a step other than answer is a usage error, exit 2", async () => {
    const h = await started();
    harnesses.push(h);
    expect(await runCommand(["continue", "--answers", "answers.json"], h.deps)).toBe(2);
    expect(h.err()).toContain("--answers is for the answer step");
  });

  it("continue at clarify runs answer, passing --answers on", async () => {
    const h = await atClarify();
    const file = await template(h);
    const run = h.with({});
    expect(await runCommand(["continue", "--answers", write(h, file)], run.deps)).toBe(0);
    expect(latestState(session(h))).toMatchObject({ stage: "recommend" });
  });
});

describe("corrections (IMPL §2.6)", () => {
  async function answeredFirst(): Promise<CliHarness> {
    const h = await atClarify();
    const { code } = await interactive(h, [
      [QUESTION, "1"],
      [SCOPE, ""],
      [EXCEPTIONS, ""],
      [QUESTION, "s"],
      [SUMMARY, "y"],
    ]);
    expect(code).toBe(0);
    return h;
  }

  it("--correct on a terminal records a superseding decision, by question number or ID", async () => {
    const h = await answeredFirst();
    const first = decisions(session(h))[0] as RecordOf<"decision">;
    const before = ofType(session(h), "effort_interval").length;
    const { code, tty } = await interactive(
      h,
      [
        [QUESTION, "2"],
        [SCOPE, ""],
        [EXCEPTIONS, ""],
        [SUMMARY, "y"],
      ],
      ["--correct", "1"],
    );
    expect(code).toBe(0);
    expectOneClosedInterval(session(h), before);
    expect(tty.out()).toContain('Current answer: "Yes"');
    const all = decisions(session(h));
    expect(all.at(-1)).toMatchObject({ statement: "No", supersedes: [first.id] });

    const { code: again } = await interactive(
      h,
      [
        [QUESTION, "1"],
        [SCOPE, ""],
        [EXCEPTIONS, ""],
        [SUMMARY, "y"],
      ],
      ["--correct", first.questionId as string],
    );
    expect(again).toBe(0);
    expect(decisions(session(h))).toHaveLength(3);
  });

  it("x at a correction's summary discards it, saving only the effort intervals, exit 3", async () => {
    const h = await answeredFirst();
    const before = ofType(session(h), "effort_interval").length;
    const { code } = await interactive(
      h,
      [
        [QUESTION, "2"],
        [SCOPE, ""],
        [EXCEPTIONS, ""],
        [SUMMARY, "x"],
      ],
      ["--correct", "1"],
    );
    expect(code).toBe(3);
    expect(decisions(session(h))).toHaveLength(1);
    expectOneClosedInterval(session(h), before);
  });

  it("q when asked which answer to change records only its effort interval, exit 3", async () => {
    const h = await atClarify();
    await interactive(h, [
      [QUESTION, "1"],
      [SCOPE, ""],
      [EXCEPTIONS, ""],
      [QUESTION, "2"],
      [SCOPE, ""],
      [EXCEPTIONS, ""],
      [SUMMARY, "y"],
    ]);
    const closed = () =>
      ofType(session(h), "effort_interval").filter((i) => i.state === "closed").length;
    const before = closed();
    const { code, tty } = await interactive(h, [["Which answer do you want to change?", "q"]]);
    expect(code).toBe(3);
    expect(tty.err()).toContain("Nothing was changed.");
    expect(closed()).toBe(before + 1);
    expect(decisions(session(h))).toHaveLength(2);
  });

  it("refuses to correct a question that hasn't been answered, exit 3", async () => {
    const h = await answeredFirst();
    const tty = h.with({ tty: true });
    expect(await runCommand(["answer", "--correct", "2"], tty.deps)).toBe(3);
    expect(tty.err()).toContain("hasn't been answered");
  });

  it("from a file, records the correction with a file_input interval", async () => {
    const h = await answeredFirst();
    const t = h.with({});
    await runCommand(["answer", "--template"], t.deps);
    const file = JSON.parse(t.out()) as AnswersFile;
    const questionId = decisions(session(h))[0]?.questionId as string;
    file.correction = {
      questionId,
      statement: "Only on main.",
      scope: { kind: "repository" },
      exceptions: [],
    };
    const path = join(h.storage, "answers.json");
    writeFileSync(path, JSON.stringify(file));
    const run = h.with({});
    expect(await runCommand(["answer", "--answers", path], run.deps)).toBe(0);
    expect(decisions(session(h)).at(-1)).toMatchObject({ statement: "Only on main." });
  });

  it("with no open question, a terminal answer asks which answer to change", async () => {
    const h = await atClarify();
    await interactive(h, [
      [QUESTION, "1"],
      [SCOPE, ""],
      [EXCEPTIONS, ""],
      [QUESTION, "2"],
      [SCOPE, ""],
      [EXCEPTIONS, ""],
      [SUMMARY, "y"],
    ]);
    const { code, tty } = await interactive(h, [
      ["Which answer do you want to change?", "2"],
      [QUESTION, "vitest only"],
      [SCOPE, ""],
      [EXCEPTIONS, ""],
      [SUMMARY, "y"],
    ]);
    expect(code).toBe(0);
    expect(tty.out()).toContain("Which test runner should new tests use?");
    expect(decisions(session(h)).at(-1)).toMatchObject({ statement: "vitest only" });
  });
});
