import type { Revised, SessionLog } from "./log.js";
import type { RecordOf } from "./records.js";

// Answering a question (DM §8, IMPL §4.4.1 "question", §3.3.6).
//
// The decision is appended first, then the question's `answered` revision, in one change, so
// one save writes both. Regeneration judges whether a decision unblocks a held-back entry by the
// records before the decision, where the question is still open or skipped (§3.3.6).

type Decision = RecordOf<"decision">;

export interface AnswerRequest {
  readonly questionId: string;
  readonly statement: string;
  readonly scope: Decision["scope"];
  readonly exceptions: readonly string[];
  readonly actor: string;
  readonly decidedAt: string;
}

export interface Answer {
  readonly decision: Decision;
  readonly question: Revised<"question">;
}

/**
 * Appends the decision that answers an open or skipped question, then the question's `answered`
 * revision. Call it inside one `HeldSession.change`. Answering a question in any other state, or
 * one that doesn't exist, is a bug in the caller.
 */
export function answerQuestion(log: SessionLog, request: AnswerRequest): Answer {
  const current = log
    .revisions("question", request.questionId)
    .filter((r) => r.status !== "failed_validation" && !log.isSuperseded(r.id))
    .at(-1);
  if (current === undefined) throw new Error(`no current question ${request.questionId}`);
  if (current.status !== "open" && current.status !== "skipped")
    throw new Error(`${request.questionId} is ${current.status}, so it can't be answered`);
  const decision = log.append({
    type: "decision",
    statement: request.statement,
    scope: request.scope,
    exceptions: request.exceptions,
    questionId: request.questionId,
    origin: "answered_question",
    actor: request.actor,
    decidedAt: request.decidedAt,
  });
  const question = log.revise("question", request.questionId, { status: "answered" });
  return { decision, question };
}

/**
 * Marks an open question skipped (DM §8.1): the developer saw it and chose not to answer, so
 * what depends on it is held back. It records no decision, and the question can still be
 * answered later. Skipping a question in any other state, or one that doesn't exist, is a bug in
 * the caller.
 */
export function skipQuestion(
  log: SessionLog,
  request: { readonly questionId: string },
): Revised<"question"> {
  const current = log
    .revisions("question", request.questionId)
    .filter((r) => r.status !== "failed_validation" && !log.isSuperseded(r.id))
    .at(-1);
  if (current === undefined) throw new Error(`no current question ${request.questionId}`);
  if (current.status !== "open")
    throw new Error(`${request.questionId} is ${current.status}, so it can't be skipped`);
  return log.revise("question", request.questionId, { status: "skipped" });
}

export interface CorrectionRequest {
  /** The decision being corrected, by record ID. */
  readonly supersedes: string;
  readonly statement: string;
  readonly scope: Decision["scope"];
  readonly exceptions: readonly string[];
  readonly actor: string;
  readonly decidedAt: string;
}

/**
 * Appends a correction of a decision (DM §8.2): a new decision that names the one it supersedes,
 * and answers what it answered, with its question, conflict, finding and origin. Decisions have
 * no lineage, so the new one is a record of its own (IMPL §4.4.1). A withheld decision may be
 * corrected, as the developer is asked to (IMPL §2.12); a decision already superseded may not,
 * nor anything that isn't a decision. A finding marked wrong stays marked: `unmarkFinding` takes
 * that back. Call it inside one `HeldSession.change`.
 */
export function correctDecision(log: SessionLog, request: CorrectionRequest): Decision {
  const old = log.get(request.supersedes);
  if (old === undefined) throw new Error(`no decision ${request.supersedes}`);
  if (old.type !== "decision") throw new Error(`${request.supersedes} isn't a decision`);
  if (log.isSuperseded(old.id)) throw new Error(`${old.id} is already superseded`);
  return log.append({
    type: "decision",
    statement: request.statement,
    scope: request.scope,
    exceptions: request.exceptions,
    ...(old.questionId === undefined ? {} : { questionId: old.questionId }),
    ...(old.conflictId === undefined ? {} : { conflictId: old.conflictId }),
    ...(old.findingId === undefined ? {} : { findingId: old.findingId }),
    origin: old.origin,
    actor: request.actor,
    decidedAt: request.decidedAt,
    supersedes: [old.id],
  });
}

export interface UnmarkRequest {
  /** The current `developer_correction` that marks the finding wrong, by record ID. */
  readonly supersedes: string;
  /** The developer's words, such as "The finding is right after all." */
  readonly statement: string;
  readonly actor: string;
  readonly decidedAt: string;
}

/**
 * Takes back a finding the developer marked wrong (IMPL §4.5): a new `developer_correction` that
 * supersedes the one naming the finding and names none, so the finding is current again and the
 * change propagates as any decision change does (DM §12). It keeps the old one's scope and
 * conflict. Refuses a decision that names no finding, one already superseded, and anything that
 * isn't a decision. Call it inside one `HeldSession.change`.
 */
export function unmarkFinding(log: SessionLog, request: UnmarkRequest): Decision {
  const old = log.get(request.supersedes);
  if (old === undefined) throw new Error(`no decision ${request.supersedes}`);
  if (old.type !== "decision") throw new Error(`${request.supersedes} isn't a decision`);
  if (old.origin !== "developer_correction" || old.findingId === undefined)
    throw new Error(`${old.id} doesn't mark a finding wrong`);
  if (log.isSuperseded(old.id)) throw new Error(`${old.id} is already superseded`);
  return log.append({
    type: "decision",
    statement: request.statement,
    scope: old.scope,
    exceptions: [],
    ...(old.conflictId === undefined ? {} : { conflictId: old.conflictId }),
    origin: "developer_correction",
    actor: request.actor,
    decidedAt: request.decidedAt,
    supersedes: [old.id],
  });
}
