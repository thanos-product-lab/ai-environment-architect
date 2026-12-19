import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { PassThrough } from "node:stream";
import type { LocalIdentity } from "../../src/adapters/git/local-identity.js";
import type { ExitSignals, StorageOptions } from "../../src/adapters/storage/node-storage.js";
import { runCommand } from "../../src/cli/commands.js";
import type { CliDeps, ModelPorts } from "../../src/cli/deps.js";
import type { IdSource } from "../../src/core/ports.js";
import type { ModelRequest } from "../../src/core/request.js";
import type { CallPurpose } from "../../src/core/validation/aliases.js";
import { MemoryFs } from "./memory-fs.js";
import { type Answer, scriptedRunDeps } from "./run-harness.js";
import { countingIds, tickingClock } from "./session.js";

// The CLI run in-process with everything it touches injected (IMPL §2.1): a temporary copy of a
// fixture repository, a temporary storage directory, streams instead of the terminal, and a
// model that answers each send from a script of recorded responses. Never a live model.

const FIXTURE = new URL("../fixtures/repos/end-to-end/", import.meta.url);

/** The recorded response of `call` for the end-to-end fixture. */
export const recorded = (call: CallPurpose): string =>
  readFileSync(
    new URL(`../fixtures/responses/${call}/sessions/end-to-end.json`, import.meta.url),
    "utf8",
  );

export const CALLS_1_TO_3: readonly Answer[] = [
  recorded("analyse"),
  recorded("analyse_expansion"),
  recorded("generate_questions"),
];

export interface CliHarnessOptions {
  readonly tty?: boolean;
  readonly script?: readonly Answer[];
  readonly env?: Record<string, string | undefined>;
  readonly storage?: StorageOptions;
  /** The process, for the exit and signal handlers; left out, none are registered. */
  readonly signals?: ExitSignals;
  /** The model's input limit the fake reports. */
  readonly maxInputTokens?: number;
  /** Fixture files left out of the repository's copy, such as `CLAUDE.md`. */
  readonly without?: readonly string[];
  /**
   * A directory to copy instead of the end-to-end fixture, `.git` included, into a temporary
   * directory under its own name, so the repository's name is kept. The original is only read.
   */
  readonly copyOf?: string;
  /** The model ports, in place of the scripted sender. */
  readonly model?: ModelPorts;
  /** The clock, in place of the harness's ticking one, to make time pass between runs. */
  readonly clock?: ReturnType<typeof tickingClock>;
  /** The machine's names and git email the export checks for; invented by default. */
  readonly identity?: LocalIdentity;
}

export interface CliHarness {
  readonly deps: CliDeps;
  /** The repository's real path: a temporary copy of the fixture. */
  readonly repo: string;
  readonly storage: string;
  readonly input: PassThrough;
  readonly sent: ModelRequest[];
  /** Everything written to standard output and error so far. */
  out(): string;
  err(): string;
  /** Types a line, as the developer would. */
  type(line: string): void;
  /** Resolves once standard output contains `text`. */
  shown(text: string): Promise<void>;
  /**
   * Resolves once `text` appears after where the last `waitFor` found its text, so a prompt that
   * repeats is waited for each time.
   */
  waitFor(text: string): Promise<void>;
  /** The same harness with other options: a second process on the same storage. */
  with(options: CliHarnessOptions): CliHarness;
  cleanup(): void;
}

export function cliHarness(options: CliHarnessOptions = {}): CliHarness {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), "aea-repo-")));
  const repo = options.copyOf === undefined ? parent : join(parent, basename(options.copyOf));
  cpSync(options.copyOf ?? FIXTURE, repo, { recursive: true, verbatimSymlinks: true });
  for (const path of options.without ?? []) rmSync(join(repo, path));
  const storage = realpathSync(mkdtempSync(join(tmpdir(), "aea-store-")));
  return build(repo, storage, options, uuidLikeIds(), tickingClock(), parent);
}

/** The first session a harness starts. */
export const FIRST_SESSION = "ses_00010000-0000-4000-8000-000000000000";

/** IDs counting up per prefix, as long as the real ones (`ses_` and a UUID), for line widths. */
function uuidLikeIds(): IdSource {
  const counts = countingIds();
  // `ses_0001` and 32 more characters: `ses_00010000-0000-4000-8000-000000000000`, 40 in all.
  return { next: (prefix) => `${counts.next(prefix)}0000-0000-4000-8000-000000000000` };
}

function build(
  repo: string,
  storage: string,
  options: CliHarnessOptions,
  ids: IdSource,
  clock: ReturnType<typeof tickingClock>,
  parent: string,
): CliHarness {
  let out = "";
  let cursor = 0;
  let err = "";
  const input = new PassThrough();
  const { deps: run, sent } = scriptedRunDeps(
    new MemoryFs({}),
    options.script ?? [],
    options.maxInputTokens === undefined ? {} : { maxInputTokens: options.maxInputTokens },
  );
  const deps: CliDeps = {
    cwd: repo,
    env: {
      AI_ENVIRONMENT_ARCHITECT_HOME: storage,
      ANTHROPIC_API_KEY: "test-key",
      ...options.env,
    },
    home: storage,
    io: {
      out: (text) => {
        out += text;
      },
      err: (text) => {
        err += text;
      },
      input,
      isTTY: options.tty ?? false,
    },
    clock: options.clock ?? clock,
    ids,
    storage: {
      pid: 4242,
      hostname: "devbox",
      isRunning: (pid) => pid === 4242,
      ...options.storage,
    },
    model: () => options.model ?? { sender: run.sender, counter: run.counter, models: run.models },
    sleep: run.sleep,
    productVersion: "0.1.0",
    localIdentity: async () =>
      options.identity ?? { hostname: "devbox", username: "devuser", gitEmail: undefined },
    ...(options.signals === undefined ? {} : { signals: options.signals }),
  };
  const harness: CliHarness = {
    deps,
    repo,
    storage,
    input,
    sent,
    out: () => out,
    err: () => err,
    type: (line) => input.write(`${line}\n`),
    async shown(text) {
      for (let i = 0; i < 500 && !out.includes(text); i++)
        await new Promise((resolve) => setTimeout(resolve, 2));
      if (!out.includes(text)) throw new Error(`never shown: ${text}\n---\n${out}`);
    },
    async waitFor(text) {
      for (let i = 0; i < 500 && out.indexOf(text, cursor) < 0; i++)
        await new Promise((resolve) => setTimeout(resolve, 2));
      const at = out.indexOf(text, cursor);
      if (at < 0) throw new Error(`never shown: ${text}\n---\n${out.slice(cursor)}`);
      cursor = at + text.length;
    },
    with: (more) => build(repo, storage, { ...options, ...more }, ids, clock, parent),
    cleanup() {
      rmSync(parent, { recursive: true, force: true });
      rmSync(storage, { recursive: true, force: true });
    },
  };
  return harness;
}

/** A harness with a session started and its data notice confirmed, then without a terminal. */
export async function started(options: CliHarnessOptions = {}): Promise<CliHarness> {
  const h = cliHarness({ tty: true, ...options });
  const run = runCommand(["start", h.repo], h.deps);
  await h.shown("Continue? [y/N]");
  h.type("y");
  if ((await run) !== 0) throw new Error(`start failed: ${h.err()}`);
  return h.with({ tty: false, ...options });
}

/** Call 3's recorded response with a second question, limited to `src`. */
export const TWO_QUESTIONS = JSON.stringify({
  questions: [
    ...JSON.parse(recorded("generate_questions")).questions,
    {
      key: "q2",
      prompt: "Which test runner should new tests use?",
      reason: "The manifest names vitest, but nothing says it is required.",
      resolves: ["F-2"],
      scope: { kind: "paths", paths: ["src"] },
      options: [{ label: "vitest" }, { label: "Any runner" }],
    },
  ],
});

/** A recommendation for the end-to-end fixture's call 4, by its key. */
const RECOMMENDATION = {
  r1: {
    key: "r1",
    kind: "policy",
    operation: "add",
    target: { kind: "newSection", heading: "Testing" },
    rationale: "D-1 says where the tests run.",
    support: ["D-1"],
    references: [],
    scope: { kind: "repository" },
    content: "Run the tests in CI as well as before pushing.",
  },
  r2: {
    key: "r2",
    kind: "policy",
    operation: "revise",
    target: { kind: "block", block: "B-2" },
    rationale: "The developer said the tests also run in CI.",
    support: ["D-1"],
    references: [],
    scope: { kind: "repository" },
    content: "- Run the tests before pushing, and in CI.",
  },
  r3: {
    key: "r3",
    kind: "policy",
    operation: "remove",
    target: { kind: "block", block: "B-2" },
    rationale: "The developer decided the tests run in CI.",
    support: ["D-1"],
    references: [],
    scope: { kind: "repository" },
  },
  r4: {
    key: "r4",
    kind: "policy",
    operation: "add",
    target: { kind: "after", block: "B-2" },
    rationale: "The developer decided the tests run in CI.",
    support: ["D-1"],
    references: [],
    scope: { kind: "repository" },
    content: "- Keep the tests green in CI.",
  },
  r5: {
    key: "r5",
    kind: "policy",
    operation: "remove",
    target: { kind: "block", block: "B-1" },
    rationale: "The developer decided the rules move to CI.",
    support: ["D-1"],
    references: [],
    scope: { kind: "repository" },
  },
  r6: {
    key: "r6",
    kind: "policy",
    operation: "add",
    target: { kind: "newSection", heading: "Commands" },
    rationale:
      "The manifest's test script, the existing rules and D-1 all say how the tests run: " +
      "before pushing, and in CI as well.",
    support: ["D-1", "F-1", "F-2", "F-3", "F-4"],
    references: [],
    scope: { kind: "repository" },
    content: "Run the tests before pushing; CI runs them too.",
  },
} as const;

/** Call 4's response with `keys`' recommendations, and one topic held back by question 2. */
export function recommendations(
  keys: readonly (keyof typeof RECOMMENDATION)[] = ["r1", "r2"],
  extra: readonly unknown[] = [],
): string {
  return JSON.stringify({
    recommendations: [...keys.map((k) => RECOMMENDATION[k]), ...extra],
    heldBack: [{ topic: "Which test runner new tests should use", blockedBy: ["Q-2"] }],
  });
}
