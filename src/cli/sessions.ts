import { lstat, realpath, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { openDestination } from "../adapters/fs/node-destination.js";
import {
  checkStorageOutsideRepository,
  resolveStorageDirectory,
  STORAGE_OVERRIDE_VARIABLE,
} from "../adapters/storage/location.js";
import {
  type LockedSession,
  type LockOwner,
  type NodeStorage,
  openStorage,
  releaseOnExit,
} from "../adapters/storage/node-storage.js";
import type { GuidanceBlock } from "../core/destination/guidance-blocks.js";
import { recoverInterruptedApply } from "../core/session/apply.js";
import { recoverInterruptedWork } from "../core/session/calls.js";
import { SessionLog } from "../core/session/log.js";
import type { RecordOf, SessionFile, SessionRecord } from "../core/session/records.js";
import {
  appliedWithoutOutcome,
  completeIfApplied,
  lastActivity,
  latestState,
  type Stage,
} from "../core/session/stages.js";
import { HeldSession, openSession } from "../core/session/store.js";
import type { CliDeps } from "./deps.js";
import { refused, stopped, usageError } from "./exit.js";
import { wrap } from "./findings.js";
import { Labels } from "./labels.js";
import { describeLoadFailure } from "./load-failure.js";
import { CALL_NAME } from "./model-steps.js";
import type { Prompter } from "./prompt.js";

// Opening sessions for the commands (IMPL §2.2, §2.11, §4.2, §4.7): the storage directory,
// finding the session, the lock with its stale-lock prompt and takeover, the load checks and
// recovery. Every command that changes a session goes through `openForChange`.

export const CLI = "aea";

/**
 * A session's command as a message prints it (IMPL §2.1): always with `--session <id>`, so it
 * works from any directory. `aea apply --session ses_… --approve sha256:…`.
 */
export function sessionCommand(sessionId: string, command: string, rest = ""): string {
  return `${CLI} ${command} --session ${sessionId}${rest === "" ? "" : ` ${rest}`}`;
}

export const STEP_NUMBER: Readonly<Record<Stage, number>> = {
  inspect: 1,
  clarify: 2,
  recommend: 3,
  review: 4,
  apply: 5,
  complete: 5,
};

/** The line every screen starts with (IMPL §2.1): stage, position and session. */
export const header = (stage: Stage, sessionId: string) =>
  `${stage.toUpperCase()} · step ${STEP_NUMBER[stage]} of 5 · session ${sessionId}`;

// A message printed before a command's own screen, such as a takeover or a recovery, prints the
// header first, so every output starts with it (IMPL §2.1); the screen then leaves out a header
// already shown. Keyed by the run's output streams: one entry per command run.
const shownFirst = new WeakMap<object, string>();

/** Prints `line`, a header, before an early message, unless this run already printed it. */
export function headerFirst(deps: Pick<CliDeps, "io">, line: string): void {
  if (shownFirst.get(deps.io) === line) return;
  shownFirst.set(deps.io, line);
  deps.io.out(`${line}\n\n`);
}

/** A screen's opening lines: its header and a blank line, or none if they were just shown. */
export function screenStart(deps: Pick<CliDeps, "io">, stage: Stage, sessionId: string): string[] {
  const line = header(stage, sessionId);
  if (shownFirst.get(deps.io) !== line) return [line, ""];
  shownFirst.delete(deps.io);
  return [];
}

/** {@link screenStart} as text to print: the header and a blank line, or nothing. */
export const startText = (deps: Pick<CliDeps, "io">, stage: Stage, sessionId: string) =>
  screenStart(deps, stage, sessionId)
    .map((line) => `${line}\n`)
    .join("");

export interface Storage {
  readonly path: string;
  readonly store: NodeStorage;
}

/** The storage directory, resolved once (IMPL §4.2). A relative override is refused. */
export function openStorageFor(deps: CliDeps): Storage {
  const resolution = resolveStorageDirectory(deps.env, deps.home);
  if (!resolution.ok)
    throw refused(
      `${STORAGE_OVERRIDE_VARIABLE} is set to ${resolution.value}, but it must be an absolute path.`,
    );
  return { path: resolution.path, store: openStorage(resolution.path, deps.storage) };
}

/** Refuses a storage directory that is the repository root or inside it (IMPL §4.2). */
export async function refuseStorageInside(storage: Storage, root: string): Promise<void> {
  const check = await checkStorageOutsideRepository(storage.path, root);
  if (check.inside)
    throw refused(
      `The storage directory ${check.storage} is inside the repository ${check.repository}. ` +
        `Set ${STORAGE_OVERRIDE_VARIABLE}, or XDG_DATA_HOME, to a directory outside it.`,
    );
}

/** The repository containing `path`: the nearest directory with a `.git` entry, or `path`. */
export async function repositoryRoot(path: string): Promise<string> {
  const start = await realpath(path);
  for (let dir = start; ; dir = dirname(dir)) {
    try {
      await lstat(join(dir, ".git"));
      return dir;
    } catch {
      if (dirname(dir) === dir) return start;
    }
  }
}

/** Refuses a path that isn't a directory, as a usage error. */
export async function directoryAt(cwd: string, path: string): Promise<string> {
  const full = resolve(cwd, path);
  try {
    if ((await stat(full)).isDirectory()) return full;
  } catch {
    // Reported below.
  }
  throw usageError(`No directory at ${full}.`);
}

export interface Listed {
  readonly sessionId: string;
  readonly file: SessionFile;
}

/** Every session that passes the load checks; unreadable ones are skipped (IMPL §4.2). */
export async function readableSessions(storage: Storage): Promise<Listed[]> {
  const listed: Listed[] = [];
  for (const sessionId of await storage.store.listSessions()) {
    const loaded = await openSession(storage.store.reader(sessionId));
    if (loaded.ok) listed.push({ sessionId, file: loaded.file });
  }
  return listed;
}

/**
 * The session a command works on (IMPL §2.2): `--session`, or the most recent session whose root
 * is the repository containing the current directory, by its last record, then by ID.
 */
export async function findSession(
  storage: Storage,
  deps: CliDeps,
  option: string | undefined,
): Promise<string> {
  if (option !== undefined) {
    if (!(await storage.store.listSessions()).includes(option))
      throw refused(`No session ${option}. Only \`${CLI} start\` creates one.`);
    return option;
  }
  const root = await repositoryRoot(deps.cwd);
  const candidates = (await readableSessions(storage)).filter(
    (s) => s.file.session.repository.root === root,
  );
  const latest = candidates
    .map((s) => ({ id: s.sessionId, at: lastActivity(s.file.records) }))
    .sort((a, b) => (a.at === b.at ? (a.id < b.id ? -1 : 1) : a.at < b.at ? -1 : 1))
    .at(-1);
  if (latest === undefined)
    throw refused(
      `No session for the repository at ${root}. Start one with \`${CLI} start ${root}\`, ` +
        "or name one with --session.",
    );
  return latest.id;
}

/** Loads a session without the lock, for reading (IMPL §4.7). */
export async function readSession(storage: Storage, sessionId: string): Promise<SessionFile> {
  const loaded = await openSession(storage.store.reader(sessionId));
  if (loaded.ok) return loaded.file;
  if ("missing" in loaded) throw refused(`Session ${sessionId} has no session file.`);
  throw stopped(describeLoadFailure(loaded.failure, CLI));
}

export interface Opened {
  readonly sessionId: string;
  readonly session: HeldSession;
  readonly locked: LockedSession;
  readonly root: string;
  /** What recovery said, already printed. */
  readonly recovered: boolean;
  release(): Promise<void>;
}

const LOCK_INFO = (deps: CliDeps) => ({
  startedAt: deps.clock.now().toISOString(),
  productVersion: deps.productVersion,
});

/**
 * Takes the session's lock (IMPL §2.11): a held lock refuses, a stale one is offered for takeover
 * on a terminal, defaulting to no. Returns the locked session, or throws.
 */
export async function takeLock(
  storage: Storage,
  sessionId: string,
  deps: CliDeps,
  prompter: Prompter,
  /** The header to print before a takeover question, which is the run's first output. */
  lead: string,
): Promise<LockedSession> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await storage.store.lock(sessionId, LOCK_INFO(deps));
    if (result.state === "acquired") return result.session;
    if (result.state === "missing")
      throw refused(`No session ${sessionId}. Only \`${CLI} start\` creates one.`);
    const { owner, lockPath } = result;
    if (owner === undefined)
      throw refused(
        `Session ${sessionId} is locked, and the lock at ${lockPath} can't be read. ` +
          "If no other process is using the session, remove that file by hand.",
      );
    if (!result.stale) throw refused(`${heldBy(sessionId, owner, deps)} Nothing was changed.`);
    if (!deps.io.isTTY)
      throw refused(
        `${staleText(sessionId, owner, result.staleBecause, deps)}\n` +
          `Run the command in a terminal to take it over, or remove ${lockPath} by hand.`,
      );
    headerFirst(deps, lead);
    deps.io.out(`${staleText(sessionId, owner, result.staleBecause, deps)}\n\n`);
    const answer = await prompter.confirm(
      "Take over the session? Work the other process had in progress will be\n" +
        "recorded as interrupted. ",
    );
    if (answer !== "yes") throw refused("The lock was kept. Nothing was changed.");
    if (!(await storage.store.removeStaleLock(sessionId, owner)))
      throw refused(`The lock of session ${sessionId} changed meanwhile. Nothing was changed.`);
  }
  throw refused(`Session ${sessionId} was locked again meanwhile. Nothing was changed.`);
}

function heldBy(sessionId: string, owner: LockOwner, deps: CliDeps): string {
  return (
    `Session ${sessionId} is locked by process ${owner.pid} on ${owner.hostname}, ` +
    `since ${ago(owner.startedAt, deps)}.`
  );
}

function staleText(
  sessionId: string,
  owner: LockOwner,
  because: "process" | "age" | undefined,
  deps: CliDeps,
): string {
  if (because === "age")
    return (
      `Session ${sessionId} is locked by process ${owner.pid} on ${owner.hostname}. The lock was\n` +
      `taken ${ago(owner.startedAt, deps)}, and that process may still be running. Take over\n` +
      "only if you know it has stopped."
    );
  return (
    `Session ${sessionId} is locked by process ${owner.pid} on this machine, which is\n` +
    `no longer running. The lock was taken ${ago(owner.startedAt, deps)} by version ` +
    `${owner.productVersion}.`
  );
}

/**
 * Removes the lock on exit, `SIGINT` and `SIGTERM` (IMPL §2.2, §4.7). Returns the release to run
 * when the command ends.
 */
export function releasedOnExit(locked: LockedSession, deps: CliDeps): () => Promise<void> {
  const stopReleasing = deps.signals === undefined ? () => {} : releaseOnExit(locked, deps.signals);
  return async () => {
    stopReleasing();
    await locked.release();
  };
}

/** "3 hours ago", from the injected clock; never the locale. */
export function ago(iso: string, deps: Pick<CliDeps, "clock">): string {
  const ms = deps.clock.now().getTime() - Date.parse(iso);
  if (!Number.isFinite(ms)) return "at an unknown time";
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 1) return "less than a minute ago";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  return `${Math.round(hours / 24)} days ago`;
}

/**
 * Opens a session to change it (IMPL §2.2): the storage check against its repository, the lock,
 * the load checks, then recovery: apply recovery, then interrupted calls, intervals and state.
 */
export async function openForChange(
  storage: Storage,
  sessionId: string,
  deps: CliDeps,
  prompter: Prompter,
): Promise<Opened> {
  const before = await readSession(storage, sessionId);
  const root = before.session.repository.root;
  await refuseStorageInside(storage, root).catch((error: unknown) => {
    // A repository that is gone can't hold the storage directory.
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return;
    throw error;
  });

  const lead = header(latestState(before.records).stage, sessionId);
  const locked = await takeLock(storage, sessionId, deps, prompter, lead);
  const release = releasedOnExit(locked, deps);
  try {
    const loaded = await openSession(locked);
    if (!loaded.ok)
      throw "missing" in loaded
        ? refused(`Session ${sessionId} has no session file.`)
        : stopped(describeLoadFailure(loaded.failure, CLI));
    const { records, ...header } = loaded.file;
    const session = new HeldSession(
      locked,
      { ...header, writtenBy: deps.productVersion },
      new SessionLog(deps, records),
    );
    const recovered = await recover(session, sessionId, root, deps, lead);
    return { sessionId, session, locked, root, recovered, release };
  } catch (error) {
    await release();
    throw error;
  }
}

async function recover(
  session: HeldSession,
  sessionId: string,
  root: string,
  deps: CliDeps,
  lead: string,
): Promise<boolean> {
  let recovered = false;
  // Read before recovery appends its own records, which are dated now.
  const lastActive = lastActivity(session.records);
  const calls = new Map<string, RecordOf<"model_call">>();
  for (const r of session.records) if (r.type === "model_call") calls.set(r.modelCallId, r);
  const interruptedCall = [...calls.values()].find((c) => c.state === "started")?.purpose;
  if (session.records.some((r) => r.type === "apply_attempt")) {
    const apply = await recoverInterruptedApply(session, await openDestination(root));
    for (const attempt of apply.attempts) {
      recovered = true;
      headerFirst(deps, lead);
      deps.io.out(`${recoveredApply(attempt, sessionId)}\n`);
    }
    for (const name of apply.temporaryFilesLeft) {
      headerFirst(deps, lead);
      deps.io.out(`A temporary file couldn't be removed: ${join(root, name)}. Delete it.\n`);
    }
    // A succeeded attempt ends the session, also when the stop came between the two saves.
    if (appliedWithoutOutcome(session.records)) {
      await session.change((log) => completeIfApplied(log));
      recovered = true;
    }
  }
  if (needsRecovery(session.records)) {
    await session.change((log) => recoverInterruptedWork(log));
    recovered = true;
    const state = latestState(session.records);
    headerFirst(deps, header(state.stage, sessionId));
    const during = interruptedCall === undefined ? "" : ` during the ${CALL_NAME[interruptedCall]}`;
    deps.io.out(
      `Resuming ${sessionId} · stage: ${state.stage.toUpperCase()} · ` +
        `last active ${ago(lastActive, deps)}\n\n` +
        `${wrap("", `The last run was interrupted${during}. It was recorded as interrupted and can be run again.`).join("\n")}\n\n`,
    );
  }
  return recovered;
}

/** What recovery found an interrupted apply had done (IMPL §2.11; DM §11.2). */
function recoveredApply(attempt: RecordOf<"apply_attempt">, sessionId: string): string {
  const lead = "The last apply was interrupted.";
  if (attempt.state === "succeeded") return `${lead} The write had completed. Nothing more to do.`;
  if (attempt.state === "failed")
    return (
      `${lead} The write didn't happen. To write it now: ` +
      `\`${sessionCommand(sessionId, "apply", `--approve ${attempt.intendedHash}`)}\``
    );
  return `${lead} CLAUDE.md now contains something else. Review it before continuing.`;
}

function needsRecovery(records: readonly SessionRecord[]): boolean {
  const latest = new Map<string, SessionRecord>();
  for (const r of records)
    if (r.type === "model_call") latest.set(r.modelCallId, r);
    else if (r.type === "effort_interval") latest.set(r.effortIntervalId, r);
  const unfinished = [...latest.values()].some(
    (r) =>
      (r.type === "model_call" && r.state === "started") ||
      (r.type === "effort_interval" && r.state === "open"),
  );
  return unfinished || latestState(records).status === "running";
}

/** The active snapshot's CLAUDE.md, as the session kept it (IMPL §4.3), with its block labels. */
export interface Destination {
  /** Undefined when CLAUDE.md was absent. */
  readonly bytes: Uint8Array | undefined;
  readonly blocks: readonly GuidanceBlock[];
  readonly labels: Labels;
}

/** Reads CLAUDE.md's bytes from the session's own `content/`, never from the repository. */
export async function readDestination(opened: Opened): Promise<Destination> {
  const snapshot = opened.session.records
    .filter((r): r is RecordOf<"snapshot"> => r.type === "snapshot")
    .at(-1);
  const destination = snapshot?.destination;
  if (destination?.state !== "present")
    return { bytes: undefined, blocks: [], labels: new Labels([], new Uint8Array()) };
  const bytes = await opened.locked.read(destination.contentRef);
  if (bytes === undefined)
    throw stopped(`The session's copy of CLAUDE.md (${destination.contentRef}) is missing.`);
  const blocks = destination.blocks as readonly GuidanceBlock[];
  return { bytes, blocks, labels: new Labels(blocks, bytes) };
}
