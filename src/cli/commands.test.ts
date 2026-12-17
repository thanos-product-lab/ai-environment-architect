import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  CALLS_1_TO_3,
  type CliHarness,
  type CliHarnessOptions,
  cliHarness,
  recorded,
} from "../../test/support/cli.js";
import { response } from "../../test/support/run-harness.js";
import { tickingClock } from "../../test/support/session.js";
import { loadReleasedPrompts } from "../adapters/prompts/released.js";
import { openStorage } from "../adapters/storage/node-storage.js";
import type { ModelRequest } from "../core/request.js";
import { SessionLog } from "../core/session/log.js";
import type { SessionFile, SessionRecord } from "../core/session/records.js";
import { moveTo } from "../core/session/stages.js";
import { HeldSession, openSession } from "../core/session/store.js";
import { runCommand } from "./commands.js";

// The session commands of M7's skeleton: start, status, continue (analysis) and delete, the
// lock, the exit codes and the data notice (IMPL §2.2–§2.4, §2.11, §2.12, §2.14).

const harnesses: CliHarness[] = [];
afterEach(() => {
  for (const h of harnesses.splice(0)) h.cleanup();
});

function setup(options: CliHarnessOptions = {}): CliHarness {
  const h = cliHarness(options);
  harnesses.push(h);
  return h;
}

/** A harness whose data notice for the repository is already confirmed, with no terminal. */
async function confirmed(options: CliHarnessOptions = {}): Promise<CliHarness> {
  const h = setup({ tty: true, ...options });
  const started = runCommand(["start", h.repo], h.deps);
  await h.shown("Continue? [y/N]");
  h.type("y");
  expect(await started).toBe(0);
  return h.with({ tty: false, ...options });
}

const sessionIds = (h: CliHarness) =>
  existsSync(join(h.storage, "sessions")) ? readdirSync(join(h.storage, "sessions")) : [];

function sessionFile(h: CliHarness, id: string): SessionFile {
  return JSON.parse(readFileSync(join(h.storage, "sessions", id, "session.json"), "utf8"));
}

const only = (h: CliHarness) => {
  const [id, ...rest] = sessionIds(h);
  if (id === undefined || rest.length > 0) throw new Error(`expected one session: ${rest}`);
  return id;
};

/** The adapter reports a network failure as a result, never by throwing. */
const failing = (request: ModelRequest) => ({
  kind: "connection" as const,
  requestBytes: new TextEncoder().encode(JSON.stringify(request)),
});
/** Enough failures for one call's automatic retries (IMPL §3.6). */
const FAILS = Array.from({ length: 4 }, () => failing);

/** Changes a stored session as another process would: under its lock, then releasing it. */
async function edit(h: CliHarness, change: (log: SessionLog) => unknown): Promise<void> {
  const result = await openStorage(h.storage, { pid: 7777, hostname: "devbox" }).lock(only(h), {
    startedAt: "2026-11-01T10:15:00.000Z",
    productVersion: "0.1.0",
  });
  if (result.state !== "acquired") throw new Error("expected the lock");
  const loaded = await openSession(result.session);
  if (!loaded.ok) throw new Error("expected the session to load");
  const { records, ...header } = loaded.file;
  await new HeldSession(result.session, header, new SessionLog(h.deps, records)).change(change);
  await result.session.release();
}

const deterministic = (h: CliHarness) =>
  sessionFile(h, only(h)).records.filter(
    (r: SessionRecord) => r.type === "finding" && r.producedBy === "deterministic",
  );

describe("exit codes (IMPL §2.2)", () => {
  it("an unknown command or option is a usage error, exit 2, and records nothing", async () => {
    const h = setup();
    expect(await runCommand(["frobnicate"], h.deps)).toBe(2);
    expect(await runCommand(["status", "--frobnicate"], h.deps)).toBe(2);
    expect(await runCommand(["start"], h.deps)).toBe(2);
    expect(h.err()).toContain("Usage:");
    expect(sessionIds(h)).toEqual([]);
  });
});

describe("start (IMPL §2.3, §2.4)", () => {
  it("shows the data notice on a terminal, and on yes records the session and sends nothing", async () => {
    const h = setup({ tty: true });
    const started = runCommand(["start", h.repo], h.deps);
    await h.shown("Continue? [y/N]");
    expect(h.out()).toContain("Selected files from this repository will be sent");
    h.type("y");
    expect(await started).toBe(0);

    const id = only(h);
    expect(h.out()).toMatch(new RegExp(`INSPECT · step 1 of 5 · session ${id}`));
    expect(h.out()).toContain("What will be sent for analysis");
    expect(h.out()).toContain(
      `Nothing has been sent. To send it for analysis:\n  aea continue --session ${only(h)}\n`,
    );
    expect(h.sent).toEqual([]);
    const types = sessionFile(h, id).records.map((r) => r.type);
    expect(types).toEqual(["session_state", "generation_config", "snapshot"]);
    expect(sessionFile(h, id).records[0]).toMatchObject({
      stage: "inspect",
      status: "awaiting_user",
    });
    expect(existsSync(join(h.storage, "notices.json"))).toBe(true);
    expect(existsSync(join(h.storage, "sessions", id, "session.lock"))).toBe(false);
  });

  it("on no, or q, reads and records nothing, and exits 3", async () => {
    for (const answer of ["n", "q", ""]) {
      const h = setup({ tty: true });
      const started = runCommand(["start", h.repo], h.deps);
      await h.shown("Continue? [y/N]");
      h.type(answer);
      expect(await started).toBe(3);
      expect(sessionIds(h)).toEqual([]);
      expect(existsSync(join(h.storage, "notices.json"))).toBe(false);
    }
  });

  it("without a terminal, refuses a notice not yet confirmed, exit 3, creating nothing", async () => {
    const h = setup();
    expect(await runCommand(["start", h.repo], h.deps)).toBe(3);
    expect(h.err()).toContain("The data notice hasn't been confirmed for this repository.");
    expect(sessionIds(h)).toEqual([]);
  });

  it("without a terminal, starts once the notice was confirmed for the root", async () => {
    const h = await confirmed();
    expect(await runCommand(["start", h.repo], h.deps)).toBe(0);
    expect(sessionIds(h)).toHaveLength(2);
  });

  it("names another session of the root that has no outcome, and starts the new one", async () => {
    const h = await confirmed();
    const first = only(h);
    expect(await runCommand(["start", h.repo], h.deps)).toBe(0);
    expect(h.out()).toContain(`aea continue --session ${first}`);
    expect(
      h
        .out()
        .split("\n")
        .filter((l) => l.length > 80 && !l.includes("/")),
    ).toEqual([]);
  });

  it("refuses without the API key, exit 3, before anything is read", async () => {
    const h = setup({ tty: true, env: { ANTHROPIC_API_KEY: "" } });
    expect(await runCommand(["start", h.repo], h.deps)).toBe(3);
    expect(h.err()).toContain("ANTHROPIC_API_KEY");
    expect(h.out()).not.toContain("Before we start");
  });

  it("refuses a relative storage override, exit 3", async () => {
    const h = setup({ tty: true, env: { AI_ENVIRONMENT_ARCHITECT_HOME: "relative/dir" } });
    expect(await runCommand(["start", h.repo], h.deps)).toBe(3);
    expect(h.err()).toContain("must be an absolute path");
  });

  it("refuses a storage directory inside the repository, exit 3", async () => {
    const h = setup({ tty: true });
    const inside = h.with({ env: { AI_ENVIRONMENT_ARCHITECT_HOME: join(h.repo, ".aea") } });
    expect(await runCommand(["start", h.repo], inside.deps)).toBe(3);
    expect(inside.err()).toContain("inside the repository");
    expect(existsSync(join(h.repo, ".aea"))).toBe(false);
  });

  it("exits 1 and creates no session when the destination rule stops it", async () => {
    const h = await confirmed();
    rmSync(join(h.repo, "CLAUDE.md"), { force: true });
    mkdirSync(join(h.repo, "CLAUDE.md"));
    const before = sessionIds(h).length;
    expect(await runCommand(["start", h.repo], h.deps)).toBe(1);
    expect(h.out()).toContain("No session was created.");
    expect(sessionIds(h)).toHaveLength(before);
  });

  it("refuses a path that isn't a directory, exit 2", async () => {
    const h = setup();
    expect(await runCommand(["start", join(h.repo, "nope")], h.deps)).toBe(2);
  });

  it("refuses an unknown effort or a budget that isn't a positive number, exit 2", async () => {
    const h = setup();
    expect(await runCommand(["start", h.repo, "--effort", "huge"], h.deps)).toBe(2);
    expect(await runCommand(["start", h.repo, "--max-cost-usd", "0"], h.deps)).toBe(2);
  });

  it("records the model, effort and budget it was given", async () => {
    const h = await confirmed();
    const args = ["start", h.repo, "--model", "claude-sonnet-5-5", "--effort", "high"];
    expect(await runCommand([...args, "--max-cost-usd", "2.5"], h.deps)).toBe(0);
    const id = sessionIds(h).find((s) => sessionFile(h, s).records.length > 0 && s !== only2(h));
    const config = sessionFile(h, id as string).records.find((r) => r.type === "generation_config");
    expect(config).toMatchObject({
      requestedModel: "claude-sonnet-5-5",
      effort: "high",
      budget: { maxCostUsd: 2.5 },
    });
  });
});

/** The first session of a harness that has two. */
const only2 = (h: CliHarness) => sessionIds(h).sort()[0];

describe("continue at inspect: analysis (IMPL §2.4)", () => {
  it("runs calls 1–3 with the released prompts, and moves the session to clarify", async () => {
    const h = await confirmed({ script: CALLS_1_TO_3 });
    expect(await runCommand(["continue"], h.deps)).toBe(0);
    expect(h.sent).toHaveLength(3);
    const file = sessionFile(h, only(h));
    const calls = file.records.filter((r) => r.type === "model_call" && r.state === "completed");
    expect(calls.map((c) => ("purpose" in c ? c.purpose : ""))).toEqual([
      "analyse",
      "analyse_expansion",
      "generate_questions",
    ]);
    const released = loadReleasedPrompts();
    for (const call of calls)
      if (call.type === "model_call")
        expect(call).toMatchObject({
          promptVersion: released.prompt(call.purpose).version,
          promptHash: released.prompt(call.purpose).hash,
        });
    expect(file.records.filter((r) => r.type === "session_state").at(-1)).toMatchObject({
      stage: "clarify",
      status: "awaiting_user",
    });
    expect(h.out()).toContain("Next: aea answer");
    expect(h.out()).toContain("Findings  (");
    expect(h.out()).toContain("● The rules ask for the tests to run before pushing.");
    expect(h.out()).toContain("(existing guidance · 1");
    expect(h.out()).toContain("● `CLAUDE.md` is existing agent configuration. (found by code)");
    expect(h.out()).toContain("Conflicts  (0)\n  none");
    expect(h.out()).toContain("Gaps  (0)\n  none");
  });

  it("sends nothing when a file changed since start, and exits 3", async () => {
    const h = await confirmed({ script: CALLS_1_TO_3 });
    writeFileSync(join(h.repo, "README.md"), "changed\n");
    expect(await runCommand(["continue"], h.deps)).toBe(3);
    expect(h.sent).toEqual([]);
    expect(h.err()).toContain("changed since");
  });

  it("refuses without the API key, exit 3, sending nothing", async () => {
    const h = await confirmed({ script: CALLS_1_TO_3 });
    const noKey = h.with({ env: { ANTHROPIC_API_KEY: undefined } });
    expect(await runCommand(["continue"], noKey.deps)).toBe(3);
    expect(noKey.sent).toEqual([]);
  });

  it("a failed call 1 exits 1, and running it again retries from call 1", async () => {
    const h = await confirmed({ script: FAILS });
    expect(await runCommand(["continue"], h.deps)).toBe(1);
    expect(h.err()).toContain(`Run \`aea continue --session ${only(h)}\` again`);
    const states = sessionFile(h, only(h)).records.filter((r) => r.type === "session_state");
    expect(states.at(-1)).toMatchObject({ stage: "inspect", status: "awaiting_user" });
    const afterFailure = deterministic(h).length;
    expect(afterFailure).toBeGreaterThan(0);

    const again = h.with({ script: CALLS_1_TO_3 });
    expect(await runCommand(["continue"], again.deps)).toBe(0);
    // The known facts and gaps were recorded once, not again on the retry.
    expect(deterministic(h)).toHaveLength(afterFailure);
    expect(again.out()).not.toContain("The last run was interrupted");
  });

  it("shows each call's progress with the time and cost so far, and the expansion round", async () => {
    const h = await confirmed({ script: CALLS_1_TO_3 });
    expect(await runCommand(["continue"], h.deps)).toBe(0);
    expect(h.out()).toMatch(
      /The analysis call \(1 of 3\) finished\. {2}\(\d+s · (at least )?\$\d+\.\d\d so far\)/,
    );
    expect(h.out()).toContain("The analysis asked to read more:");
  });

  it("moves the session to recommend when no question is open", async () => {
    const none = JSON.stringify({ ...JSON.parse(recorded("generate_questions")), questions: [] });
    const h = await confirmed({ script: [...CALLS_1_TO_3.slice(0, 2), none] });
    expect(await runCommand(["continue"], h.deps)).toBe(0);
    expect(h.out()).toContain("Next: aea recommend");
    const states = sessionFile(h, only(h)).records.filter((r) => r.type === "session_state");
    expect(states.at(-1)).toMatchObject({ stage: "recommend", status: "ready" });
  });

  it("a failed call 3 resumes at call 3, sending calls 1 and 2 only once", async () => {
    const h = await confirmed({ script: [...CALLS_1_TO_3.slice(0, 2), ...FAILS] });
    expect(await runCommand(["continue"], h.deps)).toBe(1);
    expect(h.err()).toContain(`Run \`aea continue --session ${only(h)}\` again`);
    const again = h.with({ script: CALLS_1_TO_3.slice(2) });
    expect(await runCommand(["continue"], again.deps)).toBe(0);
    expect(again.sent).toHaveLength(1);
    expect(again.out()).toContain("Next: aea answer");
  });

  it("a failed call 2 can't be resumed in v0.1.0: it says so, and exits 1 again", async () => {
    const h = await confirmed({ script: [CALLS_1_TO_3[0] as string, ...FAILS] });
    expect(await runCommand(["continue"], h.deps)).toBe(1);
    expect(h.err()).toContain("can't resume an analysis that stopped after its first call");
    expect(h.err()).not.toContain("Run `aea continue` again");
    const again = h.with({ script: CALLS_1_TO_3 });
    expect(await runCommand(["continue"], again.deps)).toBe(1);
    expect(again.sent).toEqual([]);
  });

  it("call 1 with every result rejected exits 1; continue sends the identical request once more", async () => {
    const bogus = JSON.stringify({
      ...JSON.parse(recorded("analyse")),
      findings: [
        {
          key: "f1",
          statement: "Nothing here.",
          mode: "descriptive",
          scope: { kind: "repository" },
          citations: [{ item: "T9-99", lines: "1-1", quote: "nothing" }],
        },
      ],
      gaps: [],
      absenceClaims: [],
      conflicts: [],
      expansionRequests: [],
    });
    const h = await confirmed({ script: [bogus] });
    expect(await runCommand(["continue"], h.deps)).toBe(1);
    expect(h.err()).toContain("failed validation");
    expect(h.err()).toContain(
      `Run \`aea continue --session ${only(h)}\` to send the analysis call (1 of 3) once more.`,
    );

    const again = h.with({ script: CALLS_1_TO_3 });
    expect(await runCommand(["continue"], again.deps)).toBe(0);
    expect(again.sent[0]).toEqual(h.sent[0]);
    const calls = sessionFile(h, only(h)).records.filter(
      (r) => r.type === "model_call" && r.purpose === "analyse",
    );
    expect(calls.at(-1)).toMatchObject({ state: "completed", attempt: 2 });
  });

  it("a budget stop exits 1 and asks for a new session, never to run continue again", async () => {
    const h = await confirmed();
    await runCommand(["start", h.repo, "--max-cost-usd", "0.0001"], h.deps);
    const id = sessionIds(h).find((s) => sessionFile(h, s).records.length > 0 && s !== only2(h));
    const run = h.with({ script: CALLS_1_TO_3 });
    expect(await runCommand(["continue", "--session", id as string], run.deps)).toBe(1);
    expect(run.sent).toEqual([]);
    expect(run.err()).toContain("The generation budget was reached.");
    expect(run.err()).toContain("Start a new session");
    expect(run.err()).not.toContain("aea continue");
  });

  it("a request that doesn't fit the model's input limit exits 1, sends nothing, and asks for a new session", async () => {
    const h = await confirmed({ script: CALLS_1_TO_3, maxInputTokens: 50 });
    expect(await runCommand(["continue"], h.deps)).toBe(1);
    expect(h.sent).toEqual([]);
    expect(h.err()).toMatch(/needs \d+ input tokens and the model takes 50/);
    expect(h.err()).toContain("Start a new session");
    expect(h.err()).not.toContain("aea continue");
  });

  it("says how many results were left out when some, not all, failed validation", async () => {
    const one = JSON.parse(recorded("analyse"));
    const bogus = {
      key: "f99",
      statement: "Nothing here.",
      mode: "descriptive",
      scope: { kind: "repository" },
      citations: [{ item: "T9-99", lines: "1-1", quote: "nothing" }],
    };
    const withBogus = JSON.stringify({ ...one, findings: [...one.findings, bogus] });
    const h = await confirmed({ script: [withBogus, ...CALLS_1_TO_3.slice(1)] });
    expect(await runCommand(["continue"], h.deps)).toBe(0);
    expect(h.out()).toContain(
      "Some results couldn't be verified against your repository and were left out: 1.",
    );
  });

  it("call 3 with every question rejected exits 1; continue sends it once more", async () => {
    const three = JSON.parse(recorded("generate_questions"));
    const rejected = JSON.stringify({
      ...three,
      questions: three.questions.map((q: Record<string, unknown>) => ({
        ...q,
        resolves: ["F-999"],
      })),
    });
    const h = await confirmed({ script: [...CALLS_1_TO_3.slice(0, 2), rejected] });
    expect(await runCommand(["continue"], h.deps)).toBe(1);
    expect(h.err()).toContain(
      `Run \`aea continue --session ${only(h)}\` to send the questions call (3 of 3) once more.`,
    );
    const again = h.with({ script: CALLS_1_TO_3.slice(2) });
    expect(await runCommand(["continue"], again.deps)).toBe(0);
    expect(again.sent).toEqual([h.sent[2]]);
  });

  it("registers the lock's exit and signal handlers, and removes them when it ends", async () => {
    const events: string[] = [];
    const signals = {
      pid: 4242,
      on: (event: string) => events.push(`on ${event}`),
      off: (event: string) => events.push(`off ${event}`),
      kill: () => {},
    };
    const h = await confirmed({ script: CALLS_1_TO_3 });
    for (const args of [["continue"], ["start", h.repo]]) {
      events.length = 0;
      const withSignals = h.with({ signals });
      expect(await runCommand(args, withSignals.deps)).toBe(0);
      for (const event of ["exit", "SIGINT", "SIGTERM"]) {
        expect(events).toContain(`on ${event}`);
        expect(events).toContain(`off ${event}`);
      }
    }
  });
});

describe("continue at later stages (IMPL §2.2)", () => {
  it("refuses at stage apply, exit 3, and prints the apply --approve line", async () => {
    const h = await confirmed();
    await edit(h, (log) => moveTo(log, "apply", "awaiting_user"));
    expect(await runCommand(["continue"], h.deps)).toBe(3);
    expect(h.out()).toContain(`APPLY · step 5 of 5 · session ${only(h)}`);
    expect(h.err()).toContain(`aea apply --session ${only(h)} --approve <hash>`);
  });

  it("refuses a session with an outcome, exit 3", async () => {
    const h = await confirmed();
    await edit(h, (log) =>
      log.revise("session_state", "session_state", {
        stage: "complete",
        status: "completed",
        outcome: "no_change",
      }),
    );
    expect(await runCommand(["continue"], h.deps)).toBe(3);
    expect(h.err()).toContain("is finished (outcome no_change)");
  });

  it("at clarify runs answer: without a terminal or a file, that is exit 2", async () => {
    const h = await confirmed({ script: CALLS_1_TO_3 });
    await runCommand(["continue"], h.deps);
    expect(await runCommand(["continue"], h.deps)).toBe(2);
    expect(h.err()).toContain("`answer` needs a terminal, or the answers in a file");
  });

  it("refuses at stage apply, exit 3, and prints the apply line: it never approves", async () => {
    const h = await confirmed();
    await edit(h, (log) => moveTo(log, "apply", "awaiting_user"));
    expect(await runCommand(["continue"], h.deps)).toBe(3);
    expect(h.err()).toContain("aea apply");
  });
});

describe("finding the session (IMPL §2.2, §4.3)", () => {
  it("without --session, uses the most recent session of the repository", async () => {
    const h = await confirmed();
    await runCommand(["start", h.repo], h.deps);
    const [, second] = sessionIds(h).sort((a, b) =>
      sessionFile(h, a).session.createdAt < sessionFile(h, b).session.createdAt ? -1 : 1,
    );
    expect(await runCommand(["status"], h.deps)).toBe(0);
    expect(h.out()).toContain(`session ${second}`);
  });

  it("skips a session that fails its load checks", async () => {
    const h = await confirmed();
    const first = only(h);
    await runCommand(["start", h.repo], h.deps);
    const second = sessionIds(h).find((id) => id !== first) as string;
    writeFileSync(join(h.storage, "sessions", second, "session.json"), "{");
    expect(await runCommand(["status"], h.deps)).toBe(0);
    expect(h.out()).toContain(`session ${first}`);
  });

  it("an ID with no session is reported, exit 3, and nothing is created", async () => {
    const h = setup();
    expect(await runCommand(["status", "--session", "ses_missing"], h.deps)).toBe(3);
    expect(await runCommand(["continue", "--session", "ses_missing"], h.deps)).toBe(3);
    expect(h.err()).toContain("No session ses_missing");
    expect(sessionIds(h)).toEqual([]);
  });

  it("no session for the repository is exit 3", async () => {
    const h = setup();
    expect(await runCommand(["status"], h.deps)).toBe(3);
    expect(h.err()).toContain("aea start");
  });
});

describe("status (IMPL §2.2)", () => {
  it("shows stage, next command, cost and retention, takes no lock and writes nothing", async () => {
    const h = await confirmed();
    const id = only(h);
    const before = readFileSync(join(h.storage, "sessions", id, "session.json"));
    expect(await runCommand(["status"], h.deps)).toBe(0);
    expect(h.out()).toContain(`INSPECT · step 1 of 5 · session ${id}`);
    expect(h.out()).toContain("Next        aea continue");
    expect(h.out()).toContain("Cost        $0.00\n");
    expect(h.out()).toContain("kept with the session");
    // Within 80 columns, except a line that holds a path (IMPL §2.4), with a full-length ID.
    const long = h
      .out()
      .split("\n")
      .filter((l) => l.length > 80 && !l.includes("/"));
    expect(long).toEqual([]);
    expect(readFileSync(join(h.storage, "sessions", id, "session.json"))).toEqual(before);
    expect(existsSync(join(h.storage, "sessions", id, "session.lock"))).toBe(false);
  });

  it("works while another process holds the lock", async () => {
    const h = await confirmed();
    const id = only(h);
    await openStorage(h.storage, { pid: 9999, hostname: "devbox" }).lock(id, {
      startedAt: "2026-11-01T10:15:00.000Z",
      productVersion: "0.1.0",
    });
    expect(await runCommand(["status"], h.deps)).toBe(0);
  });

  it("prints JSON with --json", async () => {
    const h = await confirmed();
    expect(await runCommand(["status", "--json"], h.deps)).toBe(0);
    expect(JSON.parse(h.out().slice(h.out().indexOf("{")))).toMatchObject({
      sessionId: only(h),
      stage: "inspect",
      next: `aea continue --session ${only(h)}`,
    });
  });

  it("a session that fails its load checks is exit 1, naming the check", async () => {
    const h = await confirmed();
    const path = join(h.storage, "sessions", only(h), "session.json");
    writeFileSync(path, readFileSync(path, "utf8").slice(0, 40));
    expect(await runCommand(["status", "--session", only(h)], h.deps)).toBe(1);
    expect(h.err()).toContain("load check 1");
  });
});

describe("the lock (IMPL §2.11)", () => {
  async function heldBy(h: CliHarness, pid: number, hostname = "devbox", startedAt?: string) {
    const result = await openStorage(h.storage, { pid, hostname }).lock(only(h), {
      startedAt: startedAt ?? "2026-11-01T10:15:00.000Z",
      productVersion: "0.1.0",
    });
    if (result.state !== "acquired") throw new Error("expected the lock");
    return result.session;
  }

  it("a lock held by a running process: names it and exits 3 without changes", async () => {
    const h = await confirmed({ storage: { isRunning: () => true } });
    await heldBy(h, 9999);
    const before = readFileSync(join(h.storage, "sessions", only(h), "session.json"));
    expect(await runCommand(["continue"], h.deps)).toBe(3);
    expect(h.err()).toContain("locked by process 9999 on devbox");
    expect(readFileSync(join(h.storage, "sessions", only(h), "session.json"))).toEqual(before);
  });

  it("a stale lock without a terminal is reported with its path, exit 3", async () => {
    const h = await confirmed({ storage: { isRunning: (pid) => pid === 4242 } });
    await heldBy(h, 9999);
    expect(await runCommand(["continue"], h.deps)).toBe(3);
    expect(h.err()).toContain("session.lock");
  });

  it("a stale lock on a terminal: no keeps it and exits 3", async () => {
    const h = await confirmed({ storage: { isRunning: (pid) => pid === 4242 } });
    await heldBy(h, 9999);
    const tty = h.with({ tty: true });
    const run = runCommand(["continue"], tty.deps);
    await tty.shown("Take over the session?");
    expect(tty.out()).toContain("which is\nno longer running");
    tty.type("n");
    expect(await run).toBe(3);
    expect(existsSync(join(h.storage, "sessions", only(h), "session.lock"))).toBe(true);
  });

  it("q at the takeover question keeps the lock and exits 3", async () => {
    const h = await confirmed({ storage: { isRunning: (pid) => pid === 4242 } });
    await heldBy(h, 9999);
    const tty = h.with({ tty: true });
    const run = runCommand(["continue"], tty.deps);
    await tty.shown("Take over the session?");
    tty.type("q");
    expect(await run).toBe(3);
    expect(existsSync(join(h.storage, "sessions", only(h), "session.lock"))).toBe(true);
  });

  it("taking over a stale lock records the other process's work as interrupted", async () => {
    const h = await confirmed({ storage: { isRunning: (pid) => pid === 4242 } });
    // The other process was running a step when it died.
    const other = await heldBy(h, 9999);
    const loaded = await openSession(other);
    if (!loaded.ok) throw new Error("expected the session to load");
    const { records, ...header } = loaded.file;
    const held = new HeldSession(other, header, new SessionLog(h.deps, records));
    await held.change((log) => moveTo(log, "inspect", "running"));

    const tty = h.with({ tty: true, script: CALLS_1_TO_3 });
    const run = runCommand(["continue"], tty.deps);
    await tty.shown("Take over the session?");
    tty.type("y");
    expect(await run).toBe(0);
    expect(tty.out()).toContain("The last run was interrupted");
    const states = sessionFile(h, only(h)).records.filter((r) => r.type === "session_state");
    expect(states.some((s) => "reason" in s && s.reason === "interrupted")).toBe(true);
    expect(tty.sent).toHaveLength(3);
  });

  it("an unreadable lock is refused with its path, exit 3, and never removed", async () => {
    const h = await confirmed();
    const lock = join(h.storage, "sessions", only(h), "session.lock");
    writeFileSync(lock, "not a lock");
    expect(await runCommand(["continue"], h.with({ tty: true }).deps)).toBe(3);
    expect(readFileSync(lock, "utf8")).toBe("not a lock");
  });

  it("a storage directory that refuses hard links is exit 1, naming it", async () => {
    const refusing = async () => {
      throw Object.assign(new Error("not supported"), { code: "ENOTSUP" });
    };
    const h = await confirmed();
    const noLinks = h.with({ storage: { link: refusing } });
    expect(await runCommand(["start", h.repo], noLinks.deps)).toBe(1);
    expect(noLinks.err()).toContain(h.storage);
  });

  it("another host's lock is stale only after 24 hours, and says it may still be running", async () => {
    const now = () => new Date("2026-11-03T00:00:00.000Z");
    const h = await confirmed({ storage: { now } });
    await heldBy(h, 9999, "build-7", "2026-11-01T10:15:00.000Z");
    const tty = h.with({ tty: true, storage: { now } });
    const run = runCommand(["continue"], tty.deps);
    await tty.shown("Take over the session?");
    expect(tty.out()).toContain("on build-7");
    expect(tty.out()).toContain("may still be running");
    tty.type("n");
    expect(await run).toBe(3);
  });
});

describe("delete (IMPL §2.2)", () => {
  it("needs the session ID", async () => {
    const h = await confirmed();
    expect(await runCommand(["delete"], h.deps)).toBe(2);
  });

  it("without a terminal refuses, exit 3, and removes nothing", async () => {
    const h = await confirmed();
    expect(await runCommand(["delete", only(h)], h.deps)).toBe(3);
    expect(sessionIds(h)).toHaveLength(1);
  });

  it("on a terminal asks, defaulting to no", async () => {
    const h = await confirmed();
    const tty = h.with({ tty: true });
    const run = runCommand(["delete", only(h)], tty.deps);
    await tty.shown("[y/N]");
    tty.type("");
    expect(await run).toBe(3);
    expect(sessionIds(h)).toHaveLength(1);
  });

  it("q at the confirmation deletes nothing, exit 3", async () => {
    const h = await confirmed();
    const tty = h.with({ tty: true });
    const run = runCommand(["delete", only(h)], tty.deps);
    await tty.shown("[y/N]");
    tty.type("q");
    expect(await run).toBe(3);
    expect(sessionIds(h)).toHaveLength(1);
  });

  it("on yes removes the whole session directory, even one that fails its load checks", async () => {
    const h = await confirmed();
    const id = only(h);
    writeFileSync(join(h.storage, "sessions", id, "session.json"), "{");
    const tty = h.with({ tty: true });
    const run = runCommand(["delete", id], tty.deps);
    await tty.shown("[y/N]");
    tty.type("y");
    expect(await run).toBe(0);
    expect(sessionIds(h)).toEqual([]);
  });

  it("a takeover while it waits at the prompt makes it stop without deleting, exit 1", async () => {
    const h = await confirmed({ storage: { isRunning: () => false } });
    const id = only(h);
    const tty = h.with({ tty: true });
    const run = runCommand(["delete", id], tty.deps);
    await tty.shown("[y/N]");

    // Another process finds this one's lock stale and takes the session over.
    const other = openStorage(h.storage, { pid: 5151, hostname: "devbox", isRunning: () => false });
    const held = await other.lock(id, {
      startedAt: "2026-11-01T10:15:00.000Z",
      productVersion: "0.1.0",
    });
    if (held.state !== "held" || held.owner === undefined) throw new Error("expected held");
    expect(await other.removeStaleLock(id, held.owner)).toBe(true);
    const taken = await other.lock(id, {
      startedAt: "2026-11-01T10:15:00.000Z",
      productVersion: "0.1.0",
    });
    expect(taken.state).toBe("acquired");
    const lock = readFileSync(join(h.storage, "sessions", id, "session.lock"), "utf8");

    tty.type("y");
    expect(await run).toBe(1);
    expect(tty.err()).toContain(
      "Another process took over this session while this one was waiting.",
    );
    expect(sessionIds(h)).toEqual([id]);
    // The new owner's lock is still in place.
    expect(readFileSync(join(h.storage, "sessions", id, "session.lock"), "utf8")).toBe(lock);
  });

  it("a lock held by a running process is refused, exit 3, and nothing is removed", async () => {
    const h = await confirmed({ storage: { isRunning: () => true } });
    await openStorage(h.storage, { pid: 9999, hostname: "devbox" }).lock(only(h), {
      startedAt: "2026-11-01T10:15:00.000Z",
      productVersion: "0.1.0",
    });
    expect(await runCommand(["delete", only(h)], h.with({ tty: true }).deps)).toBe(3);
    expect(sessionIds(h)).toHaveLength(1);
  });

  it("a session with no directory is exit 3", async () => {
    const h = setup({ tty: true });
    expect(await runCommand(["delete", "ses_missing"], h.deps)).toBe(3);
  });
});

describe("every output starts with its header (IMPL §2.1)", () => {
  const firstLine = (text: string) => text.split("\n")[0];
  const count = (text: string, line: string) => text.split("\n").filter((l) => l === line).length;

  it("prints no colour codes, so nothing is told by colour alone (IMPL §2.1)", async () => {
    const h = await confirmed({ script: CALLS_1_TO_3 });
    const run = h.with({});
    expect(await runCommand(["continue"], run.deps)).toBe(0);
    expect(await runCommand(["status"], run.deps)).toBe(0);
    expect(run.out() + run.err()).not.toContain(`${String.fromCharCode(27)}[`);
  });

  it("start: the header comes before the data notice and the progress lines, once", async () => {
    const h = setup({ tty: true });
    const run = runCommand(["start", h.repo], h.deps);
    await h.shown("Continue? [y/N]");
    h.type("y");
    expect(await run).toBe(0);
    const line = `INSPECT · step 1 of 5 · session ${only(h)}`;
    expect(firstLine(h.out())).toBe(line);
    expect(h.out().indexOf("Before we start")).toBeGreaterThan(0);
    expect(count(h.out(), line)).toBe(1);
    // With the notice confirmed, before the progress lines.
    const again = h.with({});
    expect(await runCommand(["start", h.repo], again.deps)).toBe(0);
    expect(firstLine(again.out())).toMatch(/^INSPECT · step 1 of 5 · session ses_/);
    expect(again.out().indexOf("Listing files")).toBeGreaterThan(0);
  });

  it("a takeover and the resume message come after the header, which isn't repeated", async () => {
    const h = await confirmed({ storage: { isRunning: (pid) => pid === 4242 } });
    const other = await openStorage(h.storage, { pid: 9999, hostname: "devbox" }).lock(only(h), {
      startedAt: "2026-11-01T10:15:00.000Z",
      productVersion: "0.1.0",
    });
    if (other.state !== "acquired") throw new Error("expected the lock");
    const loaded = await openSession(other.session);
    if (!loaded.ok) throw new Error("expected the session to load");
    const { records, ...header } = loaded.file;
    await new HeldSession(other.session, header, new SessionLog(h.deps, records)).change((log) =>
      moveTo(log, "inspect", "running"),
    );

    const later = tickingClock(Date.UTC(2026, 10, 1, 13, 15, 0));
    const tty = h.with({ tty: true, script: CALLS_1_TO_3, clock: later });
    const run = runCommand(["continue"], tty.deps);
    await tty.shown("Take over the session?");
    tty.type("y");
    expect(await run).toBe(0);
    const line = `INSPECT · step 1 of 5 · session ${only(h)}`;
    expect(firstLine(tty.out())).toBe(line);
    expect(tty.out().indexOf("is locked by process 9999")).toBeGreaterThan(0);
    expect(tty.out().indexOf("Resuming")).toBeGreaterThan(tty.out().indexOf("Take over"));
    // Dated by the work that was interrupted, not by recovery's own records.
    expect(tty.out()).toContain("last active 3 hours ago");
    expect(count(tty.out(), line)).toBe(1);
  });

  it("delete's header gives the session's position, or only its ID if it can't be read", async () => {
    const h = await confirmed();
    const id = only(h);
    const tty = h.with({ tty: true });
    const run = runCommand(["delete", id], tty.deps);
    await tty.shown("[y/N]");
    expect(firstLine(tty.out())).toBe(`INSPECT · step 1 of 5 · session ${id}`);
    tty.type("n");
    expect(await run).toBe(3);

    writeFileSync(join(h.storage, "sessions", id, "session.json"), "{");
    const broken = h.with({ tty: true });
    const again = runCommand(["delete", id], broken.deps);
    await broken.shown("[y/N]");
    expect(firstLine(broken.out())).toBe(`session ${id} (it can't be read)`);
    broken.type("n");
    expect(await again).toBe(3);
  });
});

describe("delete's exit and signal handlers (IMPL §2.2)", () => {
  type Listener = (arg: unknown) => void;
  function fakeProcess() {
    const listeners = new Map<string, Set<Listener>>();
    const killed: [number, string][] = [];
    return {
      killed,
      registered: () => [...listeners].filter(([, set]) => set.size > 0).map(([event]) => event),
      fire: (event: string, arg: unknown) => {
        for (const listener of [...(listeners.get(event) ?? [])]) listener(arg);
      },
      signals: {
        pid: 4321,
        on(event: string, listener: Listener) {
          listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
        },
        off(event: string, listener: Listener) {
          listeners.get(event)?.delete(listener);
        },
        kill(pid: number, signal: string) {
          killed.push([pid, signal]);
        },
      },
    };
  }

  it("registers them while it holds the lock, and removes them when it ends", async () => {
    const h = await confirmed();
    const proc = fakeProcess();
    const tty = h.with({ tty: true, signals: proc.signals });
    const run = runCommand(["delete", only(h)], tty.deps);
    await tty.shown("[y/N]");
    expect(proc.registered().sort()).toEqual(["SIGINT", "SIGTERM", "exit"]);
    tty.type("n");
    expect(await run).toBe(3);
    expect(proc.registered()).toEqual([]);
    expect(existsSync(join(h.storage, "sessions", only(h), "session.lock"))).toBe(false);
  });

  it("on SIGINT at the prompt, removes the lock and raises the signal again", async () => {
    const h = await confirmed();
    const id = only(h);
    const proc = fakeProcess();
    const tty = h.with({ tty: true, signals: proc.signals });
    const run = runCommand(["delete", id], tty.deps);
    await tty.shown("[y/N]");
    expect(existsSync(join(h.storage, "sessions", id, "session.lock"))).toBe(true);
    proc.fire("SIGINT", "SIGINT");
    expect(existsSync(join(h.storage, "sessions", id, "session.lock"))).toBe(false);
    expect(proc.killed).toEqual([[4321, "SIGINT"]]);
    expect(proc.registered()).toEqual([]);
    // The real process would end here; the test answers the prompt to finish the run.
    tty.type("n");
    await run;
    expect(sessionIds(h)).toEqual([id]);
  });
});

describe("errors and limits (IMPL §2.12)", () => {
  const withStop = (stopReason: string, refusalCategory?: string) => (request: ModelRequest) => {
    const sent = response(request, "{}");
    if (sent.kind !== "response" || sent.message === undefined) throw new Error("expected one");
    return {
      ...sent,
      message: {
        ...sent.message,
        stopReason,
        ...(refusalCategory === undefined ? {} : { refusalCategory }),
      },
    };
  };

  it("a response cut off at its limit: says nothing was used, names the limit, exit 1", async () => {
    const h = await confirmed();
    const run = h.with({ script: [withStop("max_tokens")] });
    expect(await runCommand(["continue"], run.deps)).toBe(1);
    const said = run.out() + run.err();
    expect(said).toContain("reached its output limit, so nothing from it was used");
    expect(said).toContain("reservedOutputTokens: 16000");
    // Not retried automatically.
    expect(run.sent).toHaveLength(1);
  });

  it("a declined request: says so with the category, after the one retry, exit 1", async () => {
    const h = await confirmed();
    const run = h.with({ script: [withStop("refusal", "cyber"), withStop("refusal", "cyber")] });
    expect(await runCommand(["continue"], run.deps)).toBe(1);
    const said = run.out() + run.err();
    expect(said).toContain("The model declined the");
    expect(said).toContain("cyber");
    expect(run.sent).toHaveLength(2);
  });

  it("a change that can't be saved: says so and why, keeps the last save, exit 1", async () => {
    const h = await confirmed();
    const file = join(h.storage, "sessions", only(h), "session.json");
    const before = readFileSync(file);
    const full = h.with({
      script: CALLS_1_TO_3,
      storage: {
        faultPoint: (point, path) => {
          if (point === "written" && path.includes("session.json"))
            throw Object.assign(new Error("no space left on device"), { code: "ENOSPC" });
        },
      },
    });
    expect(await runCommand(["continue"], full.deps)).toBe(1);
    expect(full.err()).toContain("The last change wasn't saved: no space left on device.");
    expect(full.err()).toContain("The session stays as it was last saved");
    expect(full.err()).not.toContain("    at ");
    expect(readFileSync(file)).toEqual(before);
  });
});
