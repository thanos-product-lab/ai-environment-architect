import { parseArgs } from "node:util";
import { openRepositoryFs } from "../adapters/fs/node-repository-fs.js";
import { openGitReader } from "../adapters/git/git-reader.js";
import { LockLostError } from "../adapters/storage/node-storage.js";
import { runRecommend } from "../core/run/clarify.js";
import { rebuildRun } from "../core/run/rebuild.js";
import { runRegeneration } from "../core/run/regenerate.js";
import { skipQuestion } from "../core/session/answers.js";
import { openQuestions } from "../core/session/answers-file.js";
import { currentState } from "../core/session/current.js";
import type { RecordOf, SessionRecord } from "../core/session/records.js";
import { recommendationsInOrder } from "../core/session/selections-file.js";
import { latestState, moveTo, type RecommendStep, recommendStep } from "../core/session/stages.js";
import type { HeldSession } from "../core/session/store.js";
import { recommendationCheckLines } from "./checks.js";
import type { CliDeps } from "./deps.js";
import { EXIT, refused, stopped, usageError } from "./exit.js";
import { notAsked, wrap } from "./findings.js";
import { render } from "./inspect.js";
import type { Labels } from "./labels.js";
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
import type { Prompter } from "./prompt.js";
import {
  CLI,
  findSession,
  type Opened,
  openForChange,
  openStorageFor,
  readDestination,
  sessionCommand,
  startText,
} from "./sessions.js";

// `recommend` (IMPL §2.7, §2.12): call 4, or the regeneration (call 5) of the correction that is
// due, and nothing else. Before call 4, every question still open is recorded as skipped. It
// ends with the recommendations by section, the held-back topics and the next command. A stop
// says what will work next, from the records, and sends the session back to `recommend`.

export async function recommend(
  args: readonly string[],
  deps: CliDeps,
  prompter: Prompter,
): Promise<number> {
  const { values, positionals } = (() => {
    try {
      return parseArgs({
        args: [...args],
        options: { session: { type: "string" }, debug: { type: "boolean" } },
        allowPositionals: true,
        strict: true,
      });
    } catch (error) {
      throw usageError((error as Error).message);
    }
  })();
  if (positionals.length > 0) throw usageError("`recommend` takes no arguments.");
  const storage = openStorageFor(deps);
  const sessionId = await findSession(storage, deps, values.session);
  const opened = await openForChange(storage, sessionId, deps, prompter);
  try {
    refuseStage(opened.session.records, sessionId);
    deps.io.out(startText(deps, "recommend", sessionId));
    return await run(opened, deps);
  } finally {
    await opened.release();
  }
}

/** Stage `recommend`; or, once call 4 has completed, `review` or `apply` (IMPL §2.2). */
export function refuseStage(records: readonly SessionRecord[], sessionId: string): void {
  const state = latestState(records);
  if (state.outcome !== undefined)
    throw refused(`Session ${sessionId} is finished (outcome ${state.outcome}).`);
  const callFour = records.some(
    (r) => r.type === "model_call" && r.purpose === "recommend" && r.state === "completed",
  );
  if (state.stage === "recommend" || (callFour && ["review", "apply"].includes(state.stage)))
    return;
  if (state.stage === "inspect")
    throw refused(
      `The session hasn't been analysed yet. Run \`${sessionCommand(sessionId, "continue")}\` first.`,
    );
  if (state.stage === "clarify")
    throw refused(
      `Answer the questions first: \`${sessionCommand(sessionId, "answer")}\`, or ` +
        `\`${sessionCommand(sessionId, "continue")}\`.`,
    );
  throw refused(`Recommendations come after the questions; the session is at ${state.stage}.`);
}

async function run(opened: Opened, deps: CliDeps): Promise<number> {
  const { session, root } = opened;
  const step = recommendStep(session.records);
  if (step.kind === "retried")
    throw stopped(
      `${allRejectedStop("recommend")} Its fresh retry was rejected too, and skipping a stage ` +
        `isn't in v0.1.0. Start a new session: \`${CLI} start ${root}\`.`,
    );
  if (step.kind === "nothing_due") {
    await session.change((log) => moveTo(log, "review", "ready"));
    deps.io.out("Nothing is due: no call was needed.\n");
    deps.io.out(
      render([
        "",
        ...(await overview(opened)),
        "",
        `Next: ${sessionCommand(opened.sessionId, "review")}`,
      ]),
    );
    return EXIT.done;
  }

  const key = apiKey(deps);
  const fs = await openRepositoryFs(root);
  const rebuilt = await rebuildRun(session.records, { fs, git: openGitReader(root) });
  if (!rebuilt.ok) {
    if (rebuilt.changed)
      throw refused(
        "Files in the repository changed since the analysis, so nothing was sent.\n" +
          `Start a new session to analyse it as it is now: \`${CLI} start ${root}\`.`,
      );
    throw stopped(`The analysis's context can't be rebuilt: ${rebuilt.reason}.`);
  }
  const runDepsFor = runDeps(deps, key, fs);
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

  // The questions still open are skipped in the change before the send, after every check that
  // can refuse, so a refusal (exit 3) records nothing (IMPL §2.2, §2.7).
  const open = step.kind === "regenerate" ? [] : openQuestions(session.records);
  await session.change((log) => {
    for (const q of open) skipQuestion(log, { questionId: q.questionId });
    moveTo(log, "recommend", "running");
  });
  try {
    if (step.kind === "regenerate")
      await regenerate(session, step, runDepsFor, rebuilt.run, deps, progress, opened.sessionId);
    else {
      deps.io.out(`Sending the ${CALL_NAME.recommend}…\n`);
      const fresh = step.kind === "fresh_retry" ? { freshRetryOf: step.modelCallId } : {};
      const four = await runRecommend(session, runDepsFor, rebuilt.run, fresh);
      if (four.kind === "stopped") throw tokenStop("recommend", four.check);
      if (four.kind === "failed" || four.kind === "not_sent")
        throw new StepStop(await callStop("recommend", four, session));
      if (four.kind !== "completed") throw new StepStop(`The ${CALL_NAME.recommend} wasn't sent.`);
      if (four.allRejected) throw new StepStop(allRejectedStop("recommend"));
      progress(`The ${CALL_NAME.recommend} finished.`);
    }
  } catch (error) {
    // Back to waiting for the developer, unless the lock is no longer this process's.
    if (!(error instanceof LockLostError))
      await session.change((log) => moveTo(log, "recommend", "awaiting_user")).catch(() => {});
    if (error instanceof StepStop)
      throw stopped(
        `${error.message}\nWhat was recorded is saved. ` +
          (error.final
            ? `Start a new session: \`${CLI} start ${root}\`.`
            : nextAction(session.records, root, opened.sessionId)),
      );
    throw error;
  }

  await session.change((log) => moveTo(log, "review", "ready"));
  deps.io.out(
    render([
      "",
      ...(await overview(opened)),
      "",
      `Next: ${sessionCommand(opened.sessionId, "review")}`,
    ]),
  );
  return EXIT.done;
}

async function regenerate(
  session: HeldSession,
  step: Extract<RecommendStep, { kind: "regenerate" }>,
  runDepsFor: ReturnType<typeof runDeps>,
  run: Parameters<typeof runRegeneration>[2],
  deps: CliDeps,
  progress: (line: string) => void,
  sessionId: string,
): Promise<void> {
  deps.io.out(`Sending the ${CALL_NAME.regenerate_recommendations}…\n`);
  const before = session.records.length;
  let emptied = false;
  const five = await runRegeneration(session, runDepsFor, run, {
    kind: "decision",
    decisionId: step.decisionId,
  });
  // A due correction always has a part to send (`regenerationDue`), so this is a guard: it
  // comes after the key and rebuild checks only because they can't tell it apart in advance.
  if (five.kind === "no_call") {
    deps.io.out("Your correction changes no recommendation, so no call was needed.\n");
    return;
  }
  for (const part of five.calls) {
    if (part.kind === "emptied") {
      // Once, naming only the rules this run matched (IMPL §1.7, §2.7).
      if (!emptied) deps.io.out(emptiedLine(session.records.slice(before)));
      emptied = true;
      continue;
    }
    if (part.kind === "stopped") throw tokenStop("regenerate_recommendations", part.check);
    if (part.kind === "failed" || part.kind === "not_sent")
      throw new StepStop(await callStop("regenerate_recommendations", part, session));
    if (part.kind !== "completed")
      throw new StepStop(`The ${CALL_NAME.regenerate_recommendations} wasn't sent.`);
    if (part.allRejected)
      // A completed call ended the correction's being due, so the next action is `review`.
      throw new StepStop(
        `${allRejectedStop("regenerate_recommendations")} The recommendations it was sent ` +
          "relied on your earlier answer, and were withdrawn. Running `recommend` again " +
          `would send nothing; \`${sessionCommand(sessionId, "answer", "--correct <question>")}\` ` +
          "makes a new " +
          "regeneration due.",
      );
    progress(`The ${CALL_NAME.regenerate_recommendations} finished.`);
  }
}

/** A part whose every recommendation matched the secret scan (IMPL §1.7, §2.7). */
function emptiedLine(records: readonly SessionRecord[]): string {
  const rules = [
    ...new Set(
      records.flatMap((r) =>
        r.type === "recommendation_revision" &&
        "invalidatedReason" in r &&
        r.invalidatedReason === "secret_match" &&
        r.secretRuleId !== undefined
          ? [r.secretRuleId]
          : [],
      ),
    ),
  ];
  const which = rules.length === 0 ? "" : ` (${rules.join(", ")})`;
  return `${wrap(
    "",
    `Some recommendations were removed because they matched the secret scan${which}; no ` +
      "call was needed for them.",
  ).join("\n")}\n`;
}

/** What running `recommend` again will do (IMPL §2.7, §2.12). */
function nextAction(records: readonly SessionRecord[], root: string, sessionId: string): string {
  const step = recommendStep(records);
  const recommend = sessionCommand(sessionId, "recommend");
  switch (step.kind) {
    case "recommend":
      return `Run \`${recommend}\` again to send it again.`;
    case "fresh_retry":
      return `Run \`${recommend}\` again to send the ${CALL_NAME.recommend} once more.`;
    case "regenerate":
      return `Run \`${recommend}\` again to retry the regeneration.`;
    case "retried":
      return `Skipping a stage isn't in v0.1.0. Start a new session: \`${CLI} start ${root}\`.`;
    case "nothing_due":
      return `Run \`${sessionCommand(sessionId, "review")}\` to decide on the recommendations as they are.`;
  }
}

// --- the overview -----------------------------------------------------------------------------

type Recommendation = ReturnType<typeof recommendationsInOrder>[number];

const OPERATIONS = ["add", "revise", "remove"] as const;

/** The recommendations by section, then what is held back (IMPL §2.7). */
async function overview(opened: Opened): Promise<string[]> {
  const records = opened.session.records;
  const labels = (await readDestination(opened)).labels;
  const checks = recommendationCheckLines(records, labels);
  return [
    ...checks,
    ...(checks.length === 0 ? [] : [""]),
    ...recommendationLines(records, labels),
    ...heldBackLines(records),
  ];
}

export function recommendationLines(records: readonly SessionRecord[], labels: Labels): string[] {
  const list = recommendationsInOrder(records);
  if (list.length === 0) {
    const reason = currentState(records).noChangeReason;
    return [
      "No recommendations for CLAUDE.md.",
      ...(reason === undefined ? [] : wrap("", reason.reason)),
    ];
  }
  const counts = OPERATIONS.flatMap((op) => {
    const n = list.filter((r) => r.operation === op).length;
    return n === 0 ? [] : [`${n} ${op}`];
  });
  const lines = [
    `${list.length} recommendation${list.length === 1 ? "" : "s"} for CLAUDE.md · ${counts.join(" · ")}`,
  ];
  const groups = new Map<string, string[]>();
  for (const [i, r] of list.entries()) {
    const section = labels.section(r.target);
    const group = groups.get(section) ?? [];
    groups.set(section, group);
    group.push(...wrap(`    ${i + 1}  `, describe(r, labels)));
  }
  for (const [section, entries] of groups) lines.push(...wrap("  ", section), ...entries);
  return lines;
}

/** `revise · policy · Rules › item 1`; a new section's heading is its group's name. */
export function describe(r: Recommendation, labels: Labels): string {
  const parts: string[] = [r.operation, r.kind];
  if (r.target.kind !== "newSection") parts.push(labels.target(r.target));
  return parts.join(" · ");
}

function heldBackLines(records: readonly SessionRecord[]): string[] {
  const state = currentState(records);
  if (state.heldBack.length === 0) return [];
  return [
    "",
    `${state.heldBack.length} held back:`,
    ...state.heldBack.flatMap((h) => wrap("  ", `${h.topic} (${blockers(h, state, records)})`)),
  ];
}

/**
 * What holds a topic back: "waits on a skipped question", or, for a question never asked,
 * "its question was beyond the question budget of 5" ("its questions were" for more than one);
 * both, "waits on a skipped question; another was beyond the question budget of 5" ("others
 * were"). Questions unreached for different reasons give both reasons, joined by "and" (IMPL §2.7).
 */
function blockers(
  entry: RecordOf<"held_back">,
  state: ReturnType<typeof currentState>,
  records: readonly SessionRecord[],
): string {
  const waits: string[] = [];
  const unasked: string[] = [];
  for (const id of entry.blockedBy) {
    const question = state.questions.get(id);
    if (question === undefined) waits.push("an unresolved conflict");
    else if (question.status === "unreached")
      unasked.push(notAsked(question.unreachedReason, records));
    else waits.push(question.status === "skipped" ? "a skipped question" : "an open question");
  }
  const why = [...new Set(unasked)].join(" and ");
  const many = unasked.length > 1;
  if (waits.length === 0) return `its question${many ? "s were" : " was"} ${why}`;
  const waitsOn = `waits on ${[...new Set(waits)].join(" and ")}`;
  if (unasked.length === 0) return waitsOn;
  return `${waitsOn}; ${many ? "others were" : "another was"} ${why}`;
}
