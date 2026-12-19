import type { LocalIdentity } from "../adapters/git/local-identity.js";
import type { ExitSignals, StorageOptions } from "../adapters/storage/node-storage.js";
import type { Clock, IdSource } from "../core/ports.js";
import type { RunDeps } from "../core/run/analysis.js";

// Everything the session commands touch, injected (IMPL §2.1), so tests drive the terminal and
// the file paths alike. `main.ts` builds the real ones; nothing in `src/cli` reads
// `process.env`, the clock or the terminal except through these.

export interface CliIo {
  /** Standard output. */
  out(text: string): void;
  /** Standard error. */
  err(text: string): void;
  /** Standard input, which prompts read lines from. */
  readonly input: NodeJS.ReadableStream;
  /** Whether standard input is a terminal: prompts are allowed only then. */
  readonly isTTY: boolean;
}

/** The model's ports: the Claude adapter, or a fake that replays recorded responses. */
export type ModelPorts = Pick<RunDeps, "sender" | "counter" | "models">;

export interface CliDeps {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly home: string;
  readonly io: CliIo;
  readonly clock: Clock;
  readonly ids: IdSource;
  /** The storage adapter's process ID, host, process check, token and time. */
  readonly storage?: StorageOptions;
  /** The model's ports, given the API key. */
  model(apiKey: string): ModelPorts;
  /** Waits before a retry (IMPL §3.6). */
  sleep(ms: number): Promise<void>;
  readonly productVersion: string;
  /** This machine's host and user names and git email, for the export's privacy check (IMPL §4.10). */
  localIdentity(root: string): Promise<LocalIdentity>;
  /** The process, for removing the lock on exit and signals; tests leave it out. */
  readonly signals?: ExitSignals;
}
