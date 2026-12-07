import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { openStorage } from "../../src/adapters/storage/node-storage.js";
import { runCommand } from "../../src/cli/commands.js";
import { SessionLog } from "../../src/core/session/log.js";
import type { RecordOf, SessionFile, SessionRecord } from "../../src/core/session/records.js";
import { HeldSession, openSession } from "../../src/core/session/store.js";
import {
  CALLS_1_TO_3,
  type CliHarness,
  type CliHarnessOptions,
  started,
  TWO_QUESTIONS,
} from "./cli.js";

// Reading and changing a CLI test's stored session, and driving a command on a terminal.

/** A session at stage clarify with two open questions, the second limited to `src`. */
export async function atClarify(
  harnesses: CliHarness[],
  options: CliHarnessOptions = {},
): Promise<CliHarness> {
  const h = await started({
    script: [...CALLS_1_TO_3.slice(0, 2), TWO_QUESTIONS],
    ...options,
  });
  harnesses.push(h);
  if ((await runCommand(["continue"], h.deps)) !== 0) throw new Error(h.err());
  return h.with({ script: [] });
}

/** The harness's only session. */
export function sessionIdOf(h: CliHarness): string {
  const [id, ...rest] = readdirSync(join(h.storage, "sessions"));
  if (id === undefined || rest.length > 0) throw new Error("expected one session");
  return id;
}

export function session(h: CliHarness): SessionFile {
  return JSON.parse(
    readFileSync(join(h.storage, "sessions", sessionIdOf(h), "session.json"), "utf8"),
  );
}

/** Changes the stored session as another process would: under its lock, then releasing it. */
export async function edit(h: CliHarness, change: (log: SessionLog) => unknown): Promise<void> {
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

export const ofType = <T extends SessionRecord["type"]>(file: SessionFile, type: T) =>
  file.records.filter((r): r is RecordOf<T> => r.type === type);

export const latestState = (file: SessionFile) => ofType(file, "session_state").at(-1);

export const questions = (file: SessionFile) => {
  const latest = new Map<string, RecordOf<"question">>();
  for (const q of ofType(file, "question")) if ("questionId" in q) latest.set(q.questionId, q);
  return [...latest.values()];
};

export const decisions = (file: SessionFile) => ofType(file, "decision");

/** Runs `command` on a terminal and feeds it lines, each after the prompt it answers. */
export async function onTerminal(
  h: CliHarness,
  command: readonly string[],
  steps: readonly (readonly [string, string])[],
) {
  const tty = h.with({ tty: true });
  const run = runCommand(command, tty.deps);
  for (const [prompt, line] of steps) {
    await tty.waitFor(prompt);
    tty.type(line);
  }
  return { code: await run, tty };
}

/** Question 1 answered "Yes", question 2 left open: the session is at stage recommend. */
export async function atRecommend(
  list: CliHarness[],
  options: CliHarnessOptions = {},
): Promise<CliHarness> {
  const h = await atClarify(list, options);
  const { code } = await onTerminal(
    h,
    ["answer"],
    [
      ["[s] Skip   [q] Save and quit", "1"],
      ["Press Enter to keep it", ""],
      ["an empty line ends them", ""],
      ["[s] Skip   [q] Save and quit", "q"],
      ["[x] Discard", "y"],
    ],
  );
  if (code !== 0) throw new Error("answer failed");
  return h;
}
