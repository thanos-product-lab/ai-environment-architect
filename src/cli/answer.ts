import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { answerQuestion, correctDecision } from "../core/session/answers.js";
import {
  type AnswerFields,
  type AnswerPlan,
  answersTemplate,
  checkAnswers,
  currentDecision,
  openQuestions,
  questionsInOrder,
  readAnswers,
  scopeProblem,
  serialiseAnswers,
} from "../core/session/answers-file.js";
import { closeInterval, openInterval, recordFileInput } from "../core/session/calls.js";
import type { Revised, SessionLog } from "../core/session/log.js";
import type { RecordOf, SessionRecord } from "../core/session/records.js";
import { regenerationDue } from "../core/session/regeneration.js";
import { latestState, moveTo } from "../core/session/stages.js";
import type { CliDeps } from "./deps.js";
import { EXIT, refused, usageError } from "./exit.js";
import { findingsOverview } from "./findings.js";
import { render } from "./inspect.js";
import type { Prompter } from "./prompt.js";
import {
  CLI,
  findSession,
  header,
  type Opened,
  openForChange,
  openStorageFor,
  readSession,
} from "./sessions.js";

// `answer` (IMPL §2.6): the open questions on a terminal, with a summary before anything is
// saved, or from an answers file checked as a whole; and corrections of earlier answers.

type Question = Revised<"question">;
type Decision = RecordOf<"decision">;
type Scope = AnswerFields["scope"];

const ACTOR = "developer";

const HELD_BACK = "Recommendations that depend on this will be held back.";

const NO_TTY =
  `\`answer\` needs a terminal, or the answers in a file: \`${CLI} answer --answers <file>\`. ` +
  `\`${CLI} answer --template\` prints one to fill in.`;

export async function answer(
  args: readonly string[],
  deps: CliDeps,
  prompter: Prompter,
): Promise<number> {
  const { values, positionals } = (() => {
    try {
      return parseArgs({
        args: [...args],
        options: {
          session: { type: "string" },
          answers: { type: "string" },
          template: { type: "boolean" },
          correct: { type: "string" },
          debug: { type: "boolean" },
        },
        allowPositionals: true,
        strict: true,
      });
    } catch (error) {
      throw usageError((error as Error).message);
    }
  })();
  if (positionals.length > 0) throw usageError("`answer` takes no arguments.");
  if (values.template === true && (values.answers !== undefined || values.correct !== undefined))
    throw usageError("--template can't be combined with --answers or --correct.");
  if (values.answers !== undefined && values.correct !== undefined)
    throw usageError("A file's correction goes in its `correction` field, not --correct.");

  const storage = openStorageFor(deps);
  const sessionId = await findSession(storage, deps, values.session);

  if (values.template === true) {
    const file = await readSession(storage, sessionId);
    deps.io.out(serialiseAnswers(answersTemplate(sessionId, file.records)));
    return EXIT.done;
  }

  // The file is read and its shape checked before the lock; its records checks follow under it.
  let fromFile: ReturnType<typeof readAnswers> | undefined;
  if (values.answers !== undefined) {
    const path = resolve(deps.cwd, values.answers);
    let text: string;
    try {
      text = await readFile(path, "utf8");
    } catch {
      throw usageError(`The answers file ${path} can't be read.`);
    }
    fromFile = readAnswers(text);
    if (!fromFile.ok) throw usageError(problemsText(path, fromFile.problems));
  } else if (!deps.io.isTTY) throw usageError(NO_TTY);

  const opened = await openForChange(storage, sessionId, deps, prompter);
  try {
    refuseStage(opened);
    if (fromFile?.ok === true)
      return await answerFromFile(opened, fromFile.file, values.answers as string, deps);
    return await answerOnTerminal(opened, deps, prompter, values.correct);
  } finally {
    await opened.release();
  }
}

function problemsText(path: string, problems: readonly string[]): string {
  return [
    `The answers file ${path} wasn't applied. Nothing was recorded.`,
    ...problems.map((p) => `  - ${p}`),
  ].join("\n");
}

/** `answer` needs analysis to have run, and no outcome (IMPL §2.6). */
function refuseStage(opened: Opened): void {
  const state = latestState(opened.session.records);
  if (state.outcome !== undefined)
    throw refused(`Session ${opened.sessionId} is finished (outcome ${state.outcome}).`);
  if (state.stage === "inspect")
    throw refused(`The session hasn't been analysed yet. Run \`${CLI} continue\` first.`);
}

/** Moves the session to `recommend` (`ready`), unless it is there already. */
function moveOn(log: SessionLog): void {
  const state = latestState(log.records);
  if (state.stage !== "recommend" || state.status !== "ready") moveTo(log, "recommend", "ready");
}

/** Every current question, in the order asked: open, answered, skipped or unreached. */
const allQuestions = questionsInOrder;

function scopeText(scope: Scope): string {
  return scope.kind === "repository" ? "the whole repository" : scope.paths.join(", ");
}

// --- from a file ------------------------------------------------------------------------------

async function answerFromFile(
  opened: Opened,
  file: Parameters<typeof checkAnswers>[0],
  path: string,
  deps: CliDeps,
): Promise<number> {
  const { session, sessionId } = opened;
  const check = checkAnswers(file, session.records, sessionId);
  if (!check.ok) throw usageError(problemsText(resolve(deps.cwd, path), check.problems));
  const { plan } = check;
  if (plan.answers.length === 0 && plan.correction === undefined && plan.leftOpen.length === 0)
    throw refused("The file has nothing to record: no open question and no correction.");

  const at = deps.clock.now().toISOString();
  await session.change((log) => {
    for (const { questionId, answer } of plan.answers)
      answerQuestion(log, { questionId, ...answer, actor: ACTOR, decidedAt: at });
    if (plan.correction !== undefined)
      correctDecision(log, {
        supersedes: plan.correction.supersedes,
        ...plan.correction.answer,
        actor: ACTOR,
        decidedAt: at,
      });
    recordFileInput(log, "clarify", at);
    moveOn(log);
  });
  deps.io.out(render(fileReport(opened, plan)));
  return EXIT.done;
}

function fileReport(opened: Opened, plan: AnswerPlan): string[] {
  const lines = [`${header("clarify", opened.sessionId)}`, ""];
  lines.push(
    `Recorded ${plan.answers.length} answer${plan.answers.length === 1 ? "" : "s"}` +
      (plan.correction === undefined ? "." : ", and the correction."),
  );
  for (const id of plan.leftOpen) lines.push(`Left open: ${id}. ${HELD_BACK}`);
  for (const id of plan.alreadyRecorded)
    lines.push(`Already recorded, not applied: ${id}. Change it with \`correction\`.`);
  lines.push("", `Next: ${CLI} recommend`);
  return lines;
}

// --- on a terminal ----------------------------------------------------------------------------

/** What the developer decided for one question, before anything is saved. */
type Draft =
  | { readonly kind: "answer"; readonly fields: AnswerFields; readonly decidedAt: string }
  | { readonly kind: "skip" }
  | { readonly kind: "quit" };

/**
 * The prompts of one `answer`. Its effort interval is opened, in a save of its own, as the first
 * prompt is shown, and closed in the change that ends the step (IMPL §2.6, §4.6), so a process
 * killed in between leaves it open for resume to close as interrupted (DM §13.2).
 */
class Terminal {
  readonly deps: CliDeps;
  readonly prompter: Prompter;
  readonly opened: Opened;
  private intervalId: string | undefined;

  constructor(opened: Opened, deps: CliDeps, prompter: Prompter) {
    this.opened = opened;
    this.deps = deps;
    this.prompter = prompter;
  }

  private async openEffort(): Promise<void> {
    if (this.intervalId !== undefined) return;
    const enteredAt = this.deps.clock.now().toISOString();
    await this.opened.session.change((log) => {
      this.intervalId = openInterval(
        log,
        latestState(log.records).stage,
        enteredAt,
      ).effortIntervalId;
    });
  }

  /** Closes the step's interval, inside the change that ends the step. */
  closeEffort(log: SessionLog): void {
    if (this.intervalId !== undefined)
      closeInterval(log, this.intervalId, this.deps.clock.now().toISOString());
  }

  /** Shows `text` and reads a line. Undefined at end of input. */
  async ask(text: string): Promise<string | undefined> {
    await this.openEffort();
    return (await this.prompter.line(text))?.trim();
  }

  /** Lines until an empty one, as one prompt; `quit` for `q` or the end of input. */
  async askLines(text: string): Promise<string[] | "quit"> {
    await this.openEffort();
    const lines: string[] = [];
    for (let first = true; ; first = false) {
      const line = (await this.prompter.line(first ? text : "> "))?.trim();
      if (line === undefined || line === "q") return "quit";
      if (line === "") return lines;
      lines.push(line);
    }
  }

  /** Closes the effort interval, and records nothing else, then refuses with `message`. */
  async refuseKeepingEffort(message: string): Promise<never> {
    if (this.intervalId !== undefined)
      await this.opened.session.change((log) => this.closeEffort(log));
    throw refused(message);
  }

  out(text: string): void {
    this.deps.io.out(text);
  }
}

async function answerOnTerminal(
  opened: Opened,
  deps: CliDeps,
  prompter: Prompter,
  correct: string | undefined,
): Promise<number> {
  const { session } = opened;
  const terminal = new Terminal(opened, deps, prompter);
  if (correct !== undefined)
    return correction(opened, terminal, pickQuestion(session.records, correct));
  const open = openQuestions(session.records);
  if (open.length === 0) {
    refuseDue(session.records);
    return correction(opened, terminal, await chooseAnswered(opened, terminal));
  }
  // An open question is answered at clarify, or at recommend before call 4 (IMPL §2.2, §2.6).
  const stage = latestState(session.records).stage;
  if (!(stage === "clarify" || (stage === "recommend" && !recommendCompleted(session.records))))
    throw refused(
      `Questions are answered before recommendations are made; at stage ${stage}, ` +
        `\`${CLI} answer --correct <question>\` changes an answer.`,
    );

  terminal.out(
    render([header("clarify", opened.sessionId), "", ...findingsOverview(session.records)]),
  );
  const drafts = new Map<string, Draft>();
  for (const [i, question] of open.entries()) {
    const draft = await askQuestion(terminal, opened, question, {
      position: `Question ${i + 1} of ${open.length}`,
      defaultScope: question.scope,
    });
    if (draft.kind === "quit") break;
    drafts.set(question.questionId, draft);
  }

  for (;;) {
    const asked = open.filter((q) => drafts.has(q.questionId));
    const choice = await summary(terminal, opened, asked, drafts);
    if (choice === "discard") return discard(terminal);
    if (choice === "save") break;
    const question = asked[choice] as Question;
    const draft = await askQuestion(terminal, opened, question, {
      position: `Question ${open.indexOf(question) + 1} of ${open.length}`,
      defaultScope: question.scope,
    });
    if (draft.kind !== "quit") drafts.set(question.questionId, draft);
  }

  const decided = open.flatMap((q) => {
    const draft = drafts.get(q.questionId);
    return draft?.kind === "answer" ? [{ questionId: q.questionId, draft }] : [];
  });
  await session.change((log) => {
    terminal.closeEffort(log);
    for (const { questionId, draft } of decided)
      answerQuestion(log, {
        questionId,
        ...draft.fields,
        actor: ACTOR,
        decidedAt: draft.decidedAt,
      });
    moveOn(log);
  });
  const left = openQuestions(session.records).length;
  deps.io.out(
    render([
      "",
      `Saved ${decided.length} decision${decided.length === 1 ? "" : "s"}.` +
        (left === 0 ? "" : ` ${left} question${left === 1 ? " is" : "s are"} still open.`),
      ...(left === 0
        ? []
        : [
            `\`${CLI} answer\` can still answer ${left === 1 ? "it" : "them"}; ` +
              `\`${CLI} recommend\` records ${left === 1 ? "it" : "them"} as skipped.`,
          ]),
      "",
      `Next: ${CLI} recommend`,
    ]),
  );
  return EXIT.done;
}

/** One question: an option, an own answer, skip or quit; then the scope and the exceptions. */
async function askQuestion(
  terminal: Terminal,
  opened: Opened,
  question: Question,
  options: { readonly position: string; readonly defaultScope: Scope; readonly current?: Decision },
): Promise<Draft> {
  const lines = [
    "",
    header("clarify", opened.sessionId),
    options.position,
    "",
    question.prompt,
    "",
    `Why we're asking: ${question.reason}`,
    `Applies to: ${scopeText(question.scope)}`,
  ];
  if (options.current !== undefined) lines.push(`Current answer: "${options.current.statement}"`);
  if (question.options.length > 0) {
    lines.push("");
    for (const [i, o] of question.options.entries()) lines.push(`  ${i + 1}  ${o.label}`);
  }
  lines.push(
    "",
    question.options.length > 0 ? "Type a number, or your own answer." : "Type your answer.",
    "  [s] Skip   [q] Save and quit",
  );
  terminal.out(render(lines));

  let statement: string | undefined;
  while (statement === undefined) {
    const line = await terminal.ask("> ");
    if (line === undefined || line === "q") return { kind: "quit" };
    if (line === "s") {
      terminal.out(`Skipped. ${HELD_BACK}\n`);
      return { kind: "skip" };
    }
    if (/^\d+$/.test(line)) {
      const option = question.options[Number(line) - 1];
      if (option === undefined) terminal.out(`There is no option ${line}.\n`);
      else statement = option.label;
    } else if (line.length > 1) statement = line;
    else if (line !== "") terminal.out("Type a number, your own answer, s or q.\n");
  }

  let scope: Scope | undefined;
  while (scope === undefined) {
    const line = await terminal.ask(
      `Applies to: ${scopeText(options.defaultScope)}. Press Enter to keep it, or type the paths\n` +
        "it applies to, separated by commas:\n> ",
    );
    if (line === undefined || line === "") {
      scope = options.defaultScope;
      break;
    }
    if (line === "q") return { kind: "quit" };
    const paths = line
      .split(",")
      .map((p) => p.trim().replace(/\/+$/, ""))
      .filter((p) => p !== "");
    const candidate: Scope = { kind: "paths", paths };
    const problem =
      paths.length === 0 ? "no path was given" : scopeProblem(question.scope, candidate);
    if (problem === undefined) scope = candidate;
    else terminal.out(`${problem}.\n`);
  }

  const exceptions = await terminal.askLines(
    "Exceptions, one per line (an empty line ends them):\n> ",
  );
  if (exceptions === "quit") return { kind: "quit" };
  const decidedAt = terminal.deps.clock.now().toISOString();
  return { kind: "answer", fields: { statement, scope, exceptions }, decidedAt };
}

/** The summary: a choice to save, discard, or change the answer at an index of `asked`. */
async function summary(
  terminal: Terminal,
  opened: Opened,
  asked: readonly Question[],
  drafts: ReadonlyMap<string, Draft>,
): Promise<"save" | "discard" | number> {
  const lines = ["", header("clarify", opened.sessionId), "Summary, before anything is saved", ""];
  if (asked.length === 0) lines.push("  No question was answered.");
  asked.forEach((q, i) => {
    lines.push(`  ${i + 1}  ${q.prompt}`);
    const draft = drafts.get(q.questionId);
    if (draft?.kind === "answer") {
      lines.push(`     "${draft.fields.statement}"`);
      lines.push(`     Applies to: ${scopeText(draft.fields.scope)}`);
      for (const e of draft.fields.exceptions) lines.push(`     Except: ${e}`);
    } else lines.push("     Skipped: recommendations that depend on it will be held back.");
  });
  const change = asked.length === 0 ? "" : `   [1-${asked.length}] Change an answer`;
  lines.push("", `  [y] Save${change}   [x] Discard`);
  terminal.out(render(lines));
  for (;;) {
    const line = await terminal.ask("> ");
    // End of input, like q, saves (IMPL §2.1, "q saves and quits").
    if (line === undefined || line === "y" || line === "q") return "save";
    if (line === "x") return "discard";
    const n = Number(line);
    if (/^\d+$/.test(line) && n >= 1 && n <= asked.length) return n - 1;
    if (line !== "") terminal.out(`Type y, x${asked.length === 0 ? "" : ", or a number"}.\n`);
  }
}

function discard(terminal: Terminal): Promise<never> {
  return terminal.refuseKeepingEffort(
    "No answer was recorded. The time spent on the questions was.",
  );
}

/** Whether call 4 has completed, after which open questions are no longer asked. */
function recommendCompleted(records: readonly SessionRecord[]): boolean {
  return records.some(
    (r) => r.type === "model_call" && r.purpose === "recommend" && r.state === "completed",
  );
}

/** A correction waits until the one already due has been regenerated (IMPL §2.7). */
function refuseDue(records: readonly SessionRecord[]): void {
  if (regenerationDue(records) !== undefined)
    throw refused(`A correction is already due. Run \`${CLI} recommend\` to regenerate first.`);
}

// --- corrections ------------------------------------------------------------------------------

/** `--correct <question>`: the question's ID, or its number in the order asked. */
function pickQuestion(records: readonly SessionRecord[], selector: string): Question {
  const all = allQuestions(records);
  const question = /^\d+$/.test(selector)
    ? all[Number(selector) - 1]
    : all.find((q) => q.questionId === selector);
  if (question === undefined) throw refused(`No question ${selector} in this session.`);
  return question;
}

/** With no open question: the answered ones, by number, to pick one to change. */
async function chooseAnswered(opened: Opened, terminal: Terminal): Promise<Question> {
  const answered = allQuestions(opened.session.records).filter(
    (q) => currentDecision(opened.session.records, q.questionId) !== undefined,
  );
  if (answered.length === 0) throw refused("There is no question to answer, and none answered.");
  const lines = [
    header("clarify", opened.sessionId),
    "",
    "Every question has been answered or skipped.",
    "",
  ];
  answered.forEach((q, i) => {
    const decision = currentDecision(opened.session.records, q.questionId) as Decision;
    lines.push(`  ${i + 1}  ${q.prompt}`, `     "${decision.statement}"`);
  });
  lines.push("", "Which answer do you want to change? A number, or q to quit.");
  terminal.out(render(lines));
  for (;;) {
    const line = await terminal.ask("> ");
    if (line === undefined || line === "q")
      return terminal.refuseKeepingEffort("Nothing was changed.");
    const n = Number(line);
    if (/^\d+$/.test(line) && n >= 1 && n <= answered.length) return answered[n - 1] as Question;
  }
}

async function correction(opened: Opened, terminal: Terminal, question: Question): Promise<number> {
  const { session } = opened;
  const current = currentDecision(session.records, question.questionId);
  if (current === undefined)
    throw refused(
      `Question ${question.questionId} hasn't been answered, so there is nothing to correct.`,
    );
  refuseDue(session.records);

  let draft: Draft = { kind: "quit" };
  for (;;) {
    const asked = await askQuestion(terminal, opened, question, {
      position: "Correction",
      defaultScope: current.scope,
      current,
    });
    if (asked.kind === "answer") draft = asked;
    const drafts = new Map<string, Draft>(
      draft.kind === "answer" ? [[question.questionId, draft]] : [],
    );
    const choice =
      draft.kind === "answer" ? await summary(terminal, opened, [question], drafts) : "discard";
    if (choice === "discard") return discard(terminal);
    if (choice === "save") break;
  }
  if (draft.kind !== "answer") return discard(terminal);
  const { fields, decidedAt } = draft;
  await session.change((log) => {
    terminal.closeEffort(log);
    correctDecision(log, { supersedes: current.id, ...fields, actor: ACTOR, decidedAt });
    moveOn(log);
  });
  terminal.out(render(["", "The correction was saved.", "", `Next: ${CLI} recommend`]));
  return EXIT.done;
}
