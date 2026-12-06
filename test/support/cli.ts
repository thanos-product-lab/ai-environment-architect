import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import type { ExitSignals, StorageOptions } from "../../src/adapters/storage/node-storage.js";
import type { CliDeps } from "../../src/cli/deps.js";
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
  /** The same harness with other options: a second process on the same storage. */
  with(options: CliHarnessOptions): CliHarness;
  cleanup(): void;
}

export function cliHarness(options: CliHarnessOptions = {}): CliHarness {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), "aea-repo-")));
  cpSync(FIXTURE, repo, { recursive: true });
  const storage = realpathSync(mkdtempSync(join(tmpdir(), "aea-store-")));
  return build(repo, storage, options, uuidLikeIds(), tickingClock());
}

/** IDs counting up per prefix, as long as the real ones (`ses_` and a UUID), for line widths. */
function uuidLikeIds(): IdSource {
  const counts = countingIds();
  return { next: (prefix) => `${counts.next(prefix)}-0000-4000-8000-000000000000` };
}

function build(
  repo: string,
  storage: string,
  options: CliHarnessOptions,
  ids: IdSource,
  clock: ReturnType<typeof tickingClock>,
): CliHarness {
  let out = "";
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
    clock,
    ids,
    storage: {
      pid: 4242,
      hostname: "devbox",
      isRunning: (pid) => pid === 4242,
      ...options.storage,
    },
    model: () => ({ sender: run.sender, counter: run.counter, models: run.models }),
    sleep: run.sleep,
    productVersion: "0.1.0",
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
    with: (more) => build(repo, storage, { ...options, ...more }, ids, clock),
    cleanup() {
      rmSync(repo, { recursive: true, force: true });
      rmSync(storage, { recursive: true, force: true });
    },
  };
  return harness;
}
