import { z } from "zod";
import { currentState } from "./current.js";
import type { Revised } from "./log.js";
import { type RecordOf, type SessionRecord, scope } from "./records.js";
import { regenerationDue } from "./regeneration.js";

// The answers file (IMPL §2.6): the live-run format, now public. `answer --template` prints the
// open questions with empty answers; the developer fills in some, and `correction` to change an
// earlier answer. The whole file is checked before anything is written, and every problem named.
//
// An answer left `null` records nothing: the question stays open, and `recommend` records it as
// `skipped` before call 4 (DM §8.1), as Skip does on a terminal.

const answer = z.strictObject({
  statement: z.string().min(1),
  scope,
  exceptions: z.array(z.string().min(1)),
});

export type AnswerFields = z.infer<typeof answer>;
type Scope = AnswerFields["scope"];
type Question = Revised<"question">;
type Decision = RecordOf<"decision">;

const answersFile = z.strictObject({
  /** The session these answers are for. */
  sessionId: z.string(),
  /** Leave `answer` null to leave a question open: `recommend` records it as `skipped`. */
  questions: z.array(
    z.strictObject({
      questionId: z.string(),
      prompt: z.string(),
      reason: z.string(),
      options: z.array(z.string()),
      answer: answer.nullable(),
    }),
  ),
  /** A new answer to a question answered before. */
  correction: z.strictObject({ questionId: z.string(), ...answer.shape }).nullable(),
});

export type AnswersFile = z.infer<typeof answersFile>;

/**
 * `runId` is the old name for `sessionId`, from the live-run format. It is read as `sessionId`,
 * so the recorded files still load; a file with both is refused, never guessed.
 */
function withSessionId(value: unknown): { ok: true; value: unknown } | { ok: false } {
  if (typeof value !== "object" || value === null || !("runId" in value))
    return { ok: true, value };
  if ("sessionId" in value) return { ok: false };
  const { runId, ...rest } = value;
  return { ok: true, value: { sessionId: runId, ...rest } };
}

export type AnswersRead =
  | { readonly ok: true; readonly file: AnswersFile }
  | { readonly ok: false; readonly problems: readonly string[] };

/** Reads the file's JSON and shape, naming every problem with its path. */
export function readAnswers(text: string): AnswersRead {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    return { ok: false, problems: [`not JSON: ${(error as Error).message}`] };
  }
  const aliased = withSessionId(json);
  if (!aliased.ok) return { ok: false, problems: ["has both sessionId and runId"] };
  const parsed = answersFile.safeParse(aliased.value);
  if (parsed.success) return { ok: true, file: parsed.data };
  return {
    ok: false,
    problems: parsed.error.issues.map(
      (i) => `${i.path.length === 0 ? "the file" : i.path.join(".")}: ${i.message}`,
    ),
  };
}

/** For the live-run tooling: the file, or an error naming every problem. */
export function parseAnswers(text: string): AnswersFile {
  const read = readAnswers(text);
  if (!read.ok) throw new Error(`answers.json: ${read.problems.join("; ")}`);
  return read.file;
}

export function serialiseAnswers(file: AnswersFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

/**
 * Every current question in the order call 3 ranked them: the order of their first revisions,
 * since a later revision, such as `answered`, is appended after other questions.
 */
export function questionsInOrder(records: readonly SessionRecord[]): Question[] {
  const first = new Map<string, number>();
  for (const r of records)
    if (r.type === "question" && "questionId" in r && !first.has(r.questionId))
      first.set(r.questionId, r.seq);
  return [...currentState(records).questions.values()].sort(
    (a, b) => (first.get(a.questionId) ?? 0) - (first.get(b.questionId) ?? 0),
  );
}

/** The current open questions, in ranked order. */
export function openQuestions(records: readonly SessionRecord[]): Question[] {
  return questionsInOrder(records).filter((q) => q.status === "open");
}

/** The current decision answering a question: the one no other supersedes. */
export function currentDecision(
  records: readonly SessionRecord[],
  questionId: string,
): Decision | undefined {
  const decisions = records.filter(
    (r): r is Decision => r.type === "decision" && r.questionId === questionId,
  );
  const superseded = new Set(decisions.flatMap((d) => d.supersedes ?? []));
  return decisions.filter((d) => !superseded.has(d.id)).at(-1);
}

/** The current open questions, each with an empty answer. */
export function answersTemplate(sessionId: string, records: readonly SessionRecord[]): AnswersFile {
  const questions = openQuestions(records).map((q) => ({
    questionId: q.questionId,
    prompt: q.prompt,
    reason: q.reason,
    options: q.options.map((o) => o.label),
    answer: null,
  }));
  return { sessionId, questions, correction: null };
}

/** Why a path can't be in a scope: relative to the root, normalised, with `/` between parts. */
function pathProblem(path: string): string | undefined {
  if (path === "") return "an empty path";
  if (path.startsWith("/")) return `${path} is absolute; give it relative to the repository root`;
  if (path.includes("\\")) return `${path} uses \\; separate its parts with /`;
  if (path.split("/").some((part) => part === "" || part === "." || part === ".."))
    return `${path} isn't a plain relative path (no empty parts, . or ..)`;
  return undefined;
}

/**
 * Why `scope` can't be an answer's scope to a question of `asked` (IMPL §2.6): its paths must be
 * plain relative paths, each equal to or under one of the question's paths, if it has paths.
 */
export function scopeProblem(asked: Scope, given: Scope): string | undefined {
  if (given.kind === "repository")
    return asked.kind === "repository"
      ? undefined
      : `the whole repository is wider than the question's scope (${asked.paths.join(", ")})`;
  for (const path of given.paths) {
    const problem = pathProblem(path);
    if (problem !== undefined) return problem;
    if (asked.kind === "paths" && !asked.paths.some((p) => path === p || path.startsWith(`${p}/`)))
      return `${path} is outside the question's scope (${asked.paths.join(", ")})`;
  }
  return undefined;
}

export interface AnswerPlan {
  /** Open questions to answer, in file order. */
  readonly answers: readonly { readonly questionId: string; readonly answer: AnswerFields }[];
  /** Open questions with a `null` answer, which stay open. */
  readonly leftOpen: readonly string[];
  /** Entries for questions no longer open: not applied. */
  readonly alreadyRecorded: readonly string[];
  readonly correction?: {
    readonly questionId: string;
    /** The decision the correction supersedes. */
    readonly supersedes: string;
    readonly answer: AnswerFields;
  };
}

export type AnswersCheck =
  | { readonly ok: true; readonly plan: AnswerPlan }
  | { readonly ok: false; readonly problems: readonly string[] };

/**
 * The whole file's checks (IMPL §2.6), before anything is written: the session, each question
 * known and listed once, each scope inside its question's, every open question listed, and the
 * correction's question answered with no correction already due. Every problem is named.
 */
export function checkAnswers(
  file: AnswersFile,
  records: readonly SessionRecord[],
  sessionId: string,
): AnswersCheck {
  const problems: string[] = [];
  if (file.sessionId !== sessionId)
    problems.push(`sessionId is ${file.sessionId}, but these answers are for ${sessionId}`);
  const questions = currentState(records).questions;
  const seen = new Set<string>();
  const answers: { questionId: string; answer: AnswerFields }[] = [];
  const leftOpen: string[] = [];
  const alreadyRecorded: string[] = [];

  file.questions.forEach((entry, i) => {
    const where = `questions[${i}] (${entry.questionId})`;
    if (seen.has(entry.questionId)) {
      problems.push(`${where}: listed more than once`);
      return;
    }
    seen.add(entry.questionId);
    const question = questions.get(entry.questionId);
    if (question === undefined) {
      problems.push(`${where}: no such question in this session`);
      return;
    }
    if (question.status !== "open") {
      alreadyRecorded.push(entry.questionId);
      return;
    }
    if (entry.answer === null) {
      leftOpen.push(entry.questionId);
      return;
    }
    const problem = scopeProblem(question.scope, entry.answer.scope);
    if (problem !== undefined) problems.push(`${where}: ${problem}`);
    else answers.push({ questionId: entry.questionId, answer: entry.answer });
  });

  for (const question of openQuestions(records))
    if (!seen.has(question.questionId))
      problems.push(
        `question ${question.questionId} ("${question.prompt}") is open but not listed; ` +
          "list it with a null answer to leave it open",
      );

  let correction: AnswerPlan["correction"];
  if (file.correction !== null) {
    const { questionId, ...fields } = file.correction;
    const where = `correction (${questionId})`;
    const question = questions.get(questionId);
    const decision = currentDecision(records, questionId);
    const due = regenerationDue(records);
    if (question === undefined) problems.push(`${where}: no such question in this session`);
    else if (decision === undefined) problems.push(`${where}: the question hasn't been answered`);
    else if (due !== undefined)
      problems.push(
        `${where}: a correction is already due, and is regenerated before another is made`,
      );
    else {
      const problem = scopeProblem(question.scope, fields.scope);
      if (problem !== undefined) problems.push(`${where}: ${problem}`);
      else correction = { questionId, supersedes: decision.id, answer: fields };
    }
  }

  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    plan: {
      answers,
      leftOpen,
      alreadyRecorded,
      ...(correction === undefined ? {} : { correction }),
    },
  };
}
