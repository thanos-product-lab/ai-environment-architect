import { z } from "zod";
import { currentState } from "../../src/core/session/current.js";
import { type SessionRecord, scope } from "../../src/core/session/records.js";

// The answers file (`answers.json` in the run directory): `analyse` writes the open questions
// with empty answers; the developer fills in some, and `correction` before `regenerate`.
//
// An answer left `null` is a skip: `recommend` records the question as `skipped` (DM §8.1), as
// the clarify screen's Skip does (IMPL §2.6). The developer has seen the question here and chosen
// not to answer it, so it blocks what depends on it, and a held-back entry may name it. It is
// never left `open`: the CLI ends clarify with no question open, so call 4 never sees one.

const answer = z.strictObject({
  statement: z.string().min(1),
  scope,
  exceptions: z.array(z.string()),
});

export type AnswerFields = z.infer<typeof answer>;

const answersFile = z.strictObject({
  /** The session these answers are for (IMPL §2.6). */
  sessionId: z.string(),
  /** Leave `answer` null to skip a question: it is recorded as `skipped`. */
  questions: z.array(
    z.strictObject({
      questionId: z.string(),
      prompt: z.string(),
      reason: z.string(),
      options: z.array(z.string()),
      answer: answer.nullable(),
    }),
  ),
  /** Before `regenerate`: a new answer to a question answered in `recommend`. */
  correction: z.strictObject({ questionId: z.string(), ...answer.shape }).nullable(),
});

export type AnswersFile = z.infer<typeof answersFile>;

/**
 * `runId` is the old name for `sessionId`, from the live-run format (IMPL §2.6). It is read as
 * `sessionId`, so the recorded files still load; a file with both is refused, never guessed.
 */
function withSessionId(value: unknown): unknown {
  if (typeof value !== "object" || value === null || !("runId" in value)) return value;
  if ("sessionId" in value) throw new Error("answers.json: has both sessionId and runId");
  const { runId, ...rest } = value;
  return { sessionId: runId, ...rest };
}

/** The current open questions, in the order recorded, each with an empty answer. */
export function answersTemplate(sessionId: string, records: readonly SessionRecord[]): AnswersFile {
  const questions = [...currentState(records).questions.values()]
    .filter((q) => q.status === "open")
    .map((q) => ({
      questionId: q.questionId,
      prompt: q.prompt,
      reason: q.reason,
      options: q.options.map((o) => o.label),
      answer: null,
    }));
  return { sessionId, questions, correction: null };
}

export function parseAnswers(text: string): AnswersFile {
  const parsed = answersFile.safeParse(withSessionId(JSON.parse(text)));
  if (!parsed.success)
    throw new Error(
      `answers.json: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`,
    );
  return parsed.data;
}

export function serialiseAnswers(file: AnswersFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}
