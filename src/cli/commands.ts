import { parseArgs } from "node:util";
import { openRepositoryFs } from "../adapters/fs/node-repository-fs.js";
import { openGitReader } from "../adapters/git/git-reader.js";
import { LockLostError, LockUnsupportedError } from "../adapters/storage/node-storage.js";
import {
  type ContextSelectionSettings,
  selectContext,
  settingsHash as settingsHashOf,
} from "../core/context/select.js";
import { DEFAULT_CONTEXT_SETTINGS } from "../core/context/tiers.js";
import { DEFAULT_TOKEN_SETTINGS } from "../core/context/token-settings.js";
import type { Effort } from "../core/request.js";
import {
  activeConfig,
  appendSnapshot,
  recordContextFacts,
  runAnalyse,
  runExpansionStep,
} from "../core/run/analysis.js";
import { runGenerateQuestions } from "../core/run/clarify.js";
import { rebuildRun, recaptureSnapshot } from "../core/run/rebuild.js";
import { activeEffort, spentCost, unfinishedWork } from "../core/session/calls.js";
import { currentState, unresolvedItems } from "../core/session/current.js";
import { SessionLog } from "../core/session/log.js";
import {
  confirmNotice,
  DATA_NOTICE_VERSION,
  needsNotice,
  parseNotices,
  serialiseNotices,
} from "../core/session/notices.js";
import {
  type RecordOf,
  SESSION_FORMAT,
  SESSION_SCHEMA_VERSION,
  type SessionFile,
  type SessionRecord,
} from "../core/session/records.js";
import {
  analysisResume,
  latestState,
  moveTo,
  nextStep,
  type Step,
} from "../core/session/stages.js";
import { HeldSession, SaveRefused } from "../core/session/store.js";
import { captureSnapshot, DEFAULT_SNAPSHOT_SETTINGS } from "../core/snapshot/snapshot.js";
import { answer } from "./answer.js";
import { apply } from "./apply.js";
import { analysisCheckLines, checksJson, checksLine, unresolvedTexts } from "./checks.js";
import type { CliDeps } from "./deps.js";
import { CliStop, EXIT, refused, stopped, usageError } from "./exit.js";
import { exportSession } from "./export.js";
import { findingsOverview, wrap } from "./findings.js";
import { cannotSend, gitLine, render, summary } from "./inspect.js";
import {
  allRejectedStop,
  apiKey,
  CALL_NAME,
  callStop,
  costSoFar,
  rejectedInLastCall,
  runDeps,
  StepStop,
  tokenStop,
} from "./model-steps.js";
import { Prompter } from "./prompt.js";
import { recommend } from "./recommend.js";
import { review } from "./review.js";
import {
  CLI,
  directoryAt,
  findSession,
  header,
  headerFirst,
  type Opened,
  openForChange,
  openStorageFor,
  readableSessions,
  readSession,
  refuseStorageInside,
  releasedOnExit,
  repositoryRoot,
  type Storage,
  screenStart,
  sessionCommand,
  startText,
  takeLock,
} from "./sessions.js";
import { costText, effortText } from "./usage.js";

// The session commands (IMPL §2.2–§2.4, §2.11): start, status, continue and delete. Later
// slices of M7 add answer, recommend, review and apply. Each command returns its exit code;
// messages go to the injected streams.

/** The defaults `start` records in the first `generation_config` (IMPL §2.3). */
export const START_DEFAULTS = {
  model: "claude-opus-5-5",
  effort: "medium" as Effort,
  maxCostUsd: 5,
  questionBudget: 5,
  maxExpansionRequests: 5,
  expansionBytes: 60_000,
  expansionEntryBytes: 8_000,
} as const;

const EFFORTS: readonly Effort[] = ["low", "medium", "high", "xhigh", "max"];

export const COMMANDS = [
  "start",
  "status",
  "continue",
  "answer",
  "recommend",
  "review",
  "apply",
  "export",
  "delete",
] as const;

export const SESSION_USAGE = `  aea start <repo> [--model <id>] [--effort <level>] [--max-cost-usd <n>]
      Start a session for the repository: the data notice, then what will be
      sent. Nothing is sent until \`aea continue\`.
  aea status [--session <id>] [--json]
      Show the session's stage, the next command, cost and effort.
  aea continue [--session <id>] [--answers <file>]
      Run the session's next step, with that step's options.
  aea answer [--session <id>] [--answers <file> | --template | --correct <question>]
      Answer the questions on a terminal, or from a file; or change an answer.
  aea recommend [--session <id>]
      Send the recommendations call, or the regeneration a correction made due.
  aea review [--session <id>] [--selections <file> | --template]
      Decide on the recommendations, and propose the file with its hash.
  aea apply --approve <hash> [--session <id>] [--acknowledge <n>]
      Write the proposed file: the only command that writes to the repository.
  aea export [--session <id>] --out <dir>
      Copy the session, with what was sent to the model, to a new directory.
      It holds repository content: share it only as the repository's owner
      would allow. Needs no key and sends nothing.
  aea delete <session-id>
      Delete a session and everything kept with it, after confirmation.
`;

/** Runs one session command. Usage errors, refusals and stops are messages, never throws. */
export async function runCommand(args: readonly string[], deps: CliDeps): Promise<number> {
  const debug = args.includes("--debug");
  const prompter = new Prompter(deps.io);
  try {
    const [command, ...rest] = args;
    switch (command) {
      case "start":
        return await start(rest, deps, prompter);
      case "status":
        return await status(rest, deps);
      case "continue":
        return await continueSession(rest, deps, prompter);
      case "delete":
        return await deleteSession(rest, deps, prompter);
      case "answer":
        return await answer(rest, deps, prompter);
      case "recommend":
        return await recommend(rest, deps, prompter);
      case "review":
        return await review(rest, deps, prompter);
      case "apply":
        return await apply(rest, deps, prompter);
      case "export":
        return await exportSession(rest, deps);
      default:
        throw usageError(`Unknown command: ${command ?? "(none)"}.`);
    }
  } catch (error) {
    if (error instanceof CliStop) {
      deps.io.err(`${error.message}\n`);
      if (error.withUsage) deps.io.err(`\nUsage:\n${SESSION_USAGE}`);
      return error.code;
    }
    if (error instanceof LockLostError || error instanceof LockUnsupportedError) {
      deps.io.err(`${error.message}\n`);
      return EXIT.stopped;
    }
    if (error instanceof SaveRefused || savingFailed(error)) {
      // Never source content: the message names the check, or the file system's reason.
      deps.io.err(
        `The last change wasn't saved: ${(error as Error).message}.\n` +
          "The session stays as it was last saved; run the step again once the cause is fixed.\n",
      );
      return EXIT.stopped;
    }
    const detail = error instanceof Error ? error.message : String(error);
    deps.io.err(`The command stopped: ${detail}\n`);
    if (debug && error instanceof Error && error.stack !== undefined)
      deps.io.err(`\n${error.stack}\n`);
    return EXIT.stopped;
  } finally {
    prompter.close();
  }
}

const DEBUG = { debug: { type: "boolean" } } as const;

/** Parses a command's arguments; an unknown option or a missing value is a usage error. */
/** A file-system failure while writing, such as a full disk. */
function savingFailed(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    ["ENOSPC", "EDQUOT", "EROFS"].includes(String(error.code))
  );
}

function parse<T>(read: () => T): T {
  try {
    return read();
  } catch (error) {
    throw usageError(error instanceof Error ? error.message : String(error));
  }
}

const parsed = <O extends NonNullable<Parameters<typeof parseArgs>[0]>["options"]>(
  args: readonly string[],
  options: O,
) =>
  parse(() =>
    parseArgs({
      args: [...args],
      options: { ...options, ...DEBUG } as O & typeof DEBUG,
      allowPositionals: true,
      strict: true,
    }),
  );

// --- start ------------------------------------------------------------------------------------

const DATA_NOTICE = `Before we start

Selected files from this repository will be sent to the model provider
for analysis. You'll see exactly which files before anything is sent.

• Excluded by default: dependencies, build output, lockfiles, .env files,
  keys and personal Claude settings. Files your .gitignore ignores are
  not sent either, when git is available to list them.
• Files matching known secret patterns are blocked. Pattern matching
  can't detect every kind of credential.
• What's sent is kept locally with the session so it can be replayed.
  You can delete it with the session at any time.

`;

function positiveNumber(value: string | undefined, option: string): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw usageError(`${option} must be a positive number.`);
  return n;
}

async function start(args: readonly string[], deps: CliDeps, prompter: Prompter) {
  const { values, positionals } = parsed(args, {
    model: { type: "string" },
    effort: { type: "string" },
    "max-cost-usd": { type: "string" },
  });
  if (positionals.length !== 1) throw usageError("`start` needs the repository's path.");
  const effort = (values.effort ?? START_DEFAULTS.effort) as Effort;
  if (!EFFORTS.includes(effort)) throw usageError(`--effort must be one of ${EFFORTS.join(", ")}.`);
  const maxCostUsd =
    positiveNumber(values["max-cost-usd"], "--max-cost-usd") ?? START_DEFAULTS.maxCostUsd;
  const model = values.model ?? START_DEFAULTS.model;

  const directory = await directoryAt(deps.cwd, positionals[0] as string);
  const root = await repositoryRoot(directory);
  apiKey(deps);
  const storage = openStorageFor(deps);
  await refuseStorageInside(storage, root);

  const sessionId = deps.ids.next("ses");

  // The data notice, before anything is read (§2.3), under the header of the session to be.
  const notices = parseNotices(await storage.store.readNotices());
  if (needsNotice(notices, root, DATA_NOTICE_VERSION)) {
    if (!deps.io.isTTY)
      throw refused(
        "The data notice hasn't been confirmed for this repository. Run " +
          `\`${CLI} start ${root}\` in a terminal once to read and confirm it.`,
      );
    headerFirst(deps, header("inspect", sessionId));
    deps.io.out(`Repository  ${root}\n\n${DATA_NOTICE}`);
    if ((await prompter.confirm("Continue?")) !== "yes") throw refused("Nothing was read or sent.");
    const confirmed = confirmNotice(notices, root, DATA_NOTICE_VERSION, deps.clock.now());
    await storage.store.writeNotices(new TextEncoder().encode(serialiseNotices(confirmed)));
  }

  const settings: ContextSelectionSettings = {
    snapshot: DEFAULT_SNAPSHOT_SETTINGS,
    context: DEFAULT_CONTEXT_SETTINGS,
    tokens: DEFAULT_TOKEN_SETTINGS,
  };
  headerFirst(deps, header("inspect", sessionId));
  deps.io.out("Listing files, hashing and selecting context…\n");
  const fs = await openRepositoryFs(root);
  const snapshot = await captureSnapshot(
    { fs, git: openGitReader(root), clock: deps.clock, ids: deps.ids },
    settings.snapshot,
  );
  const context = await selectContext(snapshot, settings, fs);
  if (context.state !== "ready") {
    deps.io.out(render([...cannotSend(context), "", "No session was created."]));
    return EXIT.stopped;
  }

  const others = (await readableSessions(storage)).filter(
    (s) =>
      s.file.session.repository.root === root && latestState(s.file.records).outcome === undefined,
  );

  const locked = await storage.store.lock(
    sessionId,
    { startedAt: deps.clock.now().toISOString(), productVersion: deps.productVersion },
    { create: true },
  );
  if (locked.state !== "acquired") throw stopped(`Couldn't create session ${sessionId}.`);
  const release = releasedOnExit(locked.session, deps);
  try {
    const log = new SessionLog(deps);
    log.start({
      type: "session_state",
      productVersion: deps.productVersion,
      stage: "inspect",
      status: "awaiting_user",
    });
    log.start({
      type: "generation_config",
      settings,
      settingsHash: settingsHashOf(settings),
      requestedModel: model,
      effort,
      budget: { maxCostUsd },
      expansion: {
        maxExpansionRequests: START_DEFAULTS.maxExpansionRequests,
        expansionBytes: START_DEFAULTS.expansionBytes,
        expansionEntryBytes: START_DEFAULTS.expansionEntryBytes,
      },
      questionBudget: START_DEFAULTS.questionBudget,
      retainModelInputs: true,
    });
    const sessionHeader: Omit<SessionFile, "records"> = {
      format: SESSION_FORMAT,
      schemaVersion: SESSION_SCHEMA_VERSION,
      writtenBy: deps.productVersion,
      session: {
        id: sessionId,
        createdAt: deps.clock.now().toISOString(),
        productVersion: deps.productVersion,
        adapter: "claude-code",
        outputScope: ["root CLAUDE.md"],
        repository: { name: basename(root), root },
        targetPath: "CLAUDE.md",
      },
    };
    const session = new HeldSession(locked.session, sessionHeader, log);
    await session.change((l, files) => appendSnapshot(l, files, snapshot));
  } finally {
    await release();
  }

  const lines = [
    ...screenStart(deps, "inspect", sessionId),
    `Repository  ${root}`,
    `Git         ${gitLine(snapshot)}`,
    `Model       ${model} · effort ${effort} · budget $${maxCostUsd.toFixed(2)} · ` +
      `up to ${START_DEFAULTS.questionBudget} questions`,
    "",
    ...summary(snapshot, context, settings, "What will be sent for analysis", [
      "Nothing has been sent. To send it for analysis:",
      `  ${sessionCommand(sessionId, "continue")}`,
      `To see every file and the reason for each: ${CLI} inspect ${root} --list`,
    ]),
  ];
  for (const other of others)
    lines.push(
      "",
      "Another session for this repository has no outcome yet. To resume it instead:",
      `  ${sessionCommand(other.sessionId, "continue")}`,
    );
  deps.io.out(render(lines));
  return EXIT.done;
}

function basename(path: string): string {
  return path.split("/").filter(Boolean).at(-1) ?? path;
}

/** `lines` after a blank line, or nothing when there are none. */
function withBlank(lines: readonly string[]): string[] {
  return lines.length === 0 ? [] : ["", ...lines];
}

// --- status -----------------------------------------------------------------------------------

const NEXT_COMMAND: Readonly<Record<Step, string | undefined>> = {
  analysis: "continue",
  answer: "answer",
  recommend: "recommend",
  review: "review",
  apply: "apply",
  none: undefined,
};

/** The next command, with `--session` (IMPL §2.1), and apply's with the proposal's hash. */
function nextCommand(records: readonly SessionRecord[], sessionId: string): string | undefined {
  const step = nextStep(records);
  const command = NEXT_COMMAND[step];
  if (command === undefined) return undefined;
  if (step !== "apply") return sessionCommand(sessionId, command);
  return sessionCommand(sessionId, command, `--approve ${proposedHash(records) ?? "<hash>"}`);
}

/** The active artifact revision's hash (DM §10): the one `apply` accepts. */
function proposedHash(records: readonly SessionRecord[]): string | undefined {
  const active = currentState(records).activeArtifact;
  return active !== undefined && "proposedHash" in active
    ? (active.proposedHash as string)
    : undefined;
}

async function status(args: readonly string[], deps: CliDeps) {
  const { values, positionals } = parsed(args, {
    session: { type: "string" },
    json: { type: "boolean" },
  });
  if (positionals.length > 0) throw usageError("`status` takes no arguments.");
  const storage = openStorageFor(deps);
  const sessionId = await findSession(storage, deps, values.session);
  const file = await readSession(storage, sessionId);
  const { records } = file;
  const peek = await storage.store.peekLock(sessionId);
  const lockedByLiveProcess = peek.state === "held" && !peek.stale;
  const state = latestState(records);
  const next = nextCommand(records, sessionId);
  const cost = spentCost(records);
  const effort = activeEffort(records, { lockedByLiveProcess }).measured;
  const unresolved = unresolvedItems(records);
  const unfinished = unfinishedWork(records, { lockedByLiveProcess });

  if (values.json === true) {
    deps.io.out(
      `${JSON.stringify(
        {
          sessionId,
          repository: file.session.repository.root,
          stage: state.stage,
          status: state.status,
          ...(state.outcome === undefined ? {} : { outcome: state.outcome }),
          next: next ?? null,
          cost,
          effort,
          checks: checksJson(records),
          unresolved: unresolvedTexts(records).map((u) => ({
            kind: u.item.kind,
            id: u.item.id,
            ...(u.number === undefined ? {} : { number: u.number }),
            text: u.text,
          })),
          unfinished,
        },
        null,
        2,
      )}\n`,
    );
    return EXIT.done;
  }

  const costLine = costText(cost);
  const effortLine = effortText(effort);
  const lines = [
    header(state.stage, sessionId),
    "",
    `Repository  ${file.session.repository.root}`,
    `Status      ${state.status.replace("_", " ")}${state.outcome === undefined ? "" : ` · outcome ${state.outcome}`}`,
    `Next        ${next ?? "nothing: the session is finished"}`,
    `Cost        ${costLine}`,
    `Effort      ${effortLine}`,
    "Retention   requests and responses are kept with the session, until",
    `            ${CLI} delete ${sessionId}`,
  ];
  const checks = checksLine(records);
  if (checks !== undefined) lines.splice(7, 0, ...wrap("Checks      ", checks));
  if (unresolved.length > 0)
    lines.push(
      "",
      ...unresolvedTexts(records).flatMap((u, i) =>
        wrap(i === 0 ? "Unresolved  " : "            ", u.text),
      ),
    );
  for (const call of unfinished.calls)
    lines.push(`Model call ${call.modelCallId} is ${call.progress.replace("_", " ")}.`);
  for (const interval of unfinished.intervals)
    lines.push(
      `A prompt (${interval.effortIntervalId}) is ${interval.progress.replace("_", " ")}.`,
    );
  deps.io.out(render(lines));
  return EXIT.done;
}

// --- continue ---------------------------------------------------------------------------------

async function continueSession(args: readonly string[], deps: CliDeps, prompter: Prompter) {
  const { values, positionals } = parsed(args, {
    session: { type: "string" },
    answers: { type: "string" },
    selections: { type: "string" },
    template: { type: "boolean" },
  });
  if (positionals.length > 0) throw usageError("`continue` takes no arguments.");
  const storage = openStorageFor(deps);
  const sessionId = await findSession(storage, deps, values.session);
  // The step's own command takes the step's options (IMPL §2.2).
  const step = nextStep((await readSession(storage, sessionId)).records);
  if (step === "answer") return answer(args, deps, prompter);
  if (step === "review") return review(args, deps, prompter);
  if (values.answers !== undefined)
    throw usageError("--answers is for the answer step; this session's next step is another.");
  if (values.selections !== undefined || values.template === true)
    throw usageError(
      "--selections and --template are for the answer and review steps; this session's next " +
        "step is another.",
    );
  if (step === "recommend") return recommend(args, deps, prompter);
  const opened = await openForChange(storage, sessionId, deps, prompter);
  try {
    const step = nextStep(opened.session.records);
    if (step !== "analysis")
      deps.io.out(startText(deps, latestState(opened.session.records).stage, sessionId));
    switch (step) {
      case "analysis":
        return await analysis(opened, deps);
      case "none":
        throw refused(
          `Session ${sessionId} is finished (outcome ${latestState(opened.session.records).outcome}). ` +
            `\`${sessionCommand(sessionId, "status")}\` shows it.`,
        );
      case "apply":
        throw refused(
          "`continue` never approves a write. To approve and write the proposed file:\n" +
            `  ${nextCommand(opened.session.records, sessionId)}`,
        );
      default:
        // Every step `continue` runs is dispatched before the session is opened.
        throw new Error(`continue reached the ${step} step after opening the session`);
    }
  } finally {
    await opened.release();
  }
}

/** Analysis: `continue` at stage `inspect` (IMPL §2.4). Calls 1–3. */
async function analysis(opened: Opened, deps: CliDeps): Promise<number> {
  const { session, root, sessionId } = opened;
  deps.io.out(startText(deps, "inspect", sessionId));
  const key = apiKey(deps);
  const resume = analysisResume(session.records);
  if (resume.kind === "cannot_resume" || resume.kind === "retried")
    throw stopped(nextAction(session.records, root, sessionId));

  const config = activeConfig(session.records);
  // As parsed, an absent optional field is typed as possibly undefined.
  const settings = config.settings as ContextSelectionSettings;
  const snapshotRecord = session.records
    .filter((r): r is RecordOf<"snapshot"> => r.type === "snapshot")
    .at(-1);
  if (snapshotRecord === undefined) throw stopped(`Session ${sessionId} has no snapshot.`);
  const fs = await openRepositoryFs(root);
  const readDeps = { fs, git: openGitReader(root) };
  deps.io.out("Reading the repository again…\n");
  const recaptured = await recaptureSnapshot(snapshotRecord, settings.snapshot, readDeps);
  if (!recaptured.ok)
    throw refused(
      "Files in the repository changed since `start`, so nothing was sent.\n" +
        `Start a new session to analyse it as it is now: \`${CLI} start ${root}\`.`,
    );
  const context = await selectContext(recaptured.snapshot, settings, fs);
  if (context.state !== "ready") {
    deps.io.out(render(cannotSend(context)));
    throw stopped("The context can't be sent. Nothing was sent.");
  }
  const run = runDeps(deps, key, fs);
  const destination =
    recaptured.snapshot.destination.state === "present"
      ? recaptured.snapshot.destination.bytes
      : undefined;
  const began = deps.clock.now().getTime();
  const progress = (line: string) => {
    const seconds = Math.round((deps.clock.now().getTime() - began) / 1000);
    deps.io.out(`${line}  (${seconds}s · ${costSoFar(session.records)} so far)\n`);
    const left = rejectedInLastCall(session.records);
    if (left > 0)
      deps.io.out(
        `Some results couldn't be verified against your repository and were left out: ${left}.\n`,
      );
  };

  await session.change((log) => moveTo(log, "inspect", "running"));
  try {
    if (
      resume.kind === "from_start" ||
      (resume.kind === "fresh_retry" && resume.purpose === "analyse")
    ) {
      const fresh = resume.kind === "fresh_retry" ? { freshRetryOf: resume.modelCallId } : {};
      const inspection = await recordContextFacts(session, context, snapshotRecord.id);
      deps.io.out(`Sending the ${CALL_NAME.analyse}…\n`);
      const one = await runAnalyse(session, run, { context, inspection, destination }, fresh);
      if (one.kind === "stopped") throw tokenStop("analyse", one.stop);
      if (one.kind !== "completed") throw new StepStop(await callStop("analyse", one, session));
      if (one.allRejected) throw new StepStop(allRejectedStop("analyse"));
      progress(`The ${CALL_NAME.analyse} finished.`);

      const two = await runExpansionStep(session, run, { callOne: one, inspection, destination });
      if (two.kind !== "no_round") deps.io.out(render(expansionLines(two.round)));
      if (two.kind === "skipped")
        deps.io.out(
          "The extra reading didn't fit the model's input limit, so it couldn't be analysed.\n" +
            "The session continues with the first analysis, and will be marked incomplete.\n",
        );
      else if (two.kind === "stopped") throw tokenStop("analyse_expansion", two.stop);
      else if (two.kind === "failed" || two.kind === "not_sent")
        throw new StepStop(await callStop("analyse_expansion", two, session));
      else if (two.kind === "completed") progress(`The ${CALL_NAME.analyse_expansion} finished.`);

      deps.io.out(`Sending the ${CALL_NAME.generate_questions}…\n`);
      const three = await runGenerateQuestions(session, run, {
        sent: one.sent,
        inspection,
        destination,
      });
      await questionsOutcome(three, session);
    } else {
      const rebuilt = await rebuildRun(session.records, readDeps);
      if (!rebuilt.ok) throw new StepStop(`The analysis can't be resumed: ${rebuilt.reason}.`);
      const fresh = resume.kind === "fresh_retry" ? { freshRetryOf: resume.modelCallId } : {};
      deps.io.out(`Sending the ${CALL_NAME.generate_questions}…\n`);
      await questionsOutcome(await runGenerateQuestions(session, run, rebuilt.run, fresh), session);
    }
    progress(`The ${CALL_NAME.generate_questions} finished.`);
  } catch (error) {
    // Back to waiting for the developer, unless the lock is no longer this process's.
    if (!(error instanceof LockLostError))
      await session.change((log) => moveTo(log, "inspect", "awaiting_user")).catch(() => {});
    if (error instanceof StepStop)
      throw stopped(
        `${error.message}\nWhat was recorded is saved. ` +
          (error.final
            ? `Start a new session: \`${CLI} start ${root}\`.`
            : nextAction(session.records, root, sessionId)),
      );
    throw error;
  }

  const open = [...currentState(session.records).questions.values()].filter(
    (q) => q.status === "open",
  );
  if (open.length > 0) await session.change((log) => moveTo(log, "clarify", "awaiting_user"));
  else await session.change((log) => moveTo(log, "recommend", "ready"));
  deps.io.out(
    render([
      "",
      ...findingsOverview(session.records),
      ...withBlank(analysisCheckLines(session.records)),
      "",
      `Analysis finished, with ${open.length} question${open.length === 1 ? "" : "s"} for you.`,
      "",
      `Next: ${sessionCommand(sessionId, open.length > 0 ? "answer" : "recommend")}`,
    ]),
  );
  return EXIT.done;
}

async function questionsOutcome(
  three: Awaited<ReturnType<typeof runGenerateQuestions>>,
  session: HeldSession,
): Promise<void> {
  if (three.kind === "stopped") throw tokenStop("generate_questions", three.check);
  if (three.kind !== "completed") {
    if (three.kind === "failed" || three.kind === "not_sent")
      throw new StepStop(await callStop("generate_questions", three, session));
    throw new StepStop(`The ${CALL_NAME.generate_questions} wasn't sent.`);
  }
  if (three.allRejected) throw new StepStop(allRejectedStop("generate_questions"));
}

/** What running `continue` again will do, from the records as they are now (IMPL §2.4, §2.12). */
function nextAction(records: readonly SessionRecord[], root: string, sessionId: string): string {
  const startAgain = `Start a new session: \`${CLI} start ${root}\`.`;
  const again = sessionCommand(sessionId, "continue");
  const resume = analysisResume(records);
  switch (resume.kind) {
    case "fresh_retry":
      return `Run \`${again}\` to send the ${CALL_NAME[resume.purpose]} once more.`;
    case "retried":
      return (
        `The ${CALL_NAME[resume.purpose]}'s results failed validation again, and skipping ` +
        `a stage isn't in v0.1.0. ${startAgain}`
      );
    case "cannot_resume":
      return `v0.1.0 can't resume an analysis that stopped after its first call. ${startAgain}`;
    default:
      return `Run \`${again}\` again to retry.`;
  }
}

function expansionLines(round: RecordOf<"expansion_round">): string[] {
  const executed = round.requests.filter((r) => r.outcome === "executed").length;
  const rejected = round.requests.length - executed;
  return [
    `The analysis asked to read more: ${round.requests.length} request` +
      `${round.requests.length === 1 ? "" : "s"}, ${executed} accepted, ${rejected} rejected ` +
      `(${round.usedBytes} of ${round.budgetBytes} bytes).`,
  ];
}

// --- delete -----------------------------------------------------------------------------------

async function deleteSession(args: readonly string[], deps: CliDeps, prompter: Prompter) {
  const { positionals } = parsed(args, {});
  if (positionals.length !== 1) throw usageError("`delete` needs the session ID.");
  const sessionId = positionals[0] as string;
  const storage: Storage = openStorageFor(deps);
  if (!(await storage.store.listSessions()).includes(sessionId))
    throw refused(`No session ${sessionId}.`);
  if (!deps.io.isTTY)
    throw refused(
      `Deleting a session needs confirmation on a terminal. Nothing was deleted.\n` +
        `Run \`${CLI} delete ${sessionId}\` in a terminal.`,
    );
  // The header gives the session's position; a session that fails the load checks can still be
  // deleted, under a header without it.
  const lead = await readSession(storage, sessionId).then(
    (file) => header(latestState(file.records).stage, sessionId),
    () => `session ${sessionId} (it can't be read)`,
  );
  const locked = await takeLock(storage, sessionId, deps, prompter, lead);
  const release = releasedOnExit(locked, deps);
  try {
    headerFirst(deps, lead);
    const answer = await prompter.confirm(
      `Delete session ${sessionId}, with the requests and responses kept with it?`,
    );
    if (answer !== "yes") throw refused("Nothing was deleted.");
    await locked.removeSession();
    deps.io.out(`Session ${sessionId} was deleted.\n`);
    return EXIT.done;
  } finally {
    await release();
  }
}
