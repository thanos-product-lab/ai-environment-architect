import { describe, expect, it } from "vitest";
import { callDraft, completedCall, newLog } from "../../../test/support/session.js";
import { sha256 } from "../hash.js";
import { answerQuestion, correctDecision } from "./answers.js";
import {
  type AnswersFile,
  answersTemplate,
  checkAnswers,
  openQuestions,
  questionsInOrder,
  readAnswers,
  scopeProblem,
} from "./answers-file.js";
import type { SessionLog } from "./log.js";

// The answers file checked as a whole before anything is written (IMPL §2.6).

const encode = (text: string) => new TextEncoder().encode(text);

type Scope = { kind: "repository" } | { kind: "paths"; paths: string[] };

function question(
  log: SessionLog,
  prompt: string,
  scope: Scope = { kind: "repository" },
  findingId = "fnd_0001",
) {
  return log.start({
    type: "question",
    producedBy: "call_0001",
    prompt,
    reason: "Unclear.",
    findingIds: [findingId],
    conflictIds: [],
    gapIds: [],
    options: [{ label: "Yes" }, { label: "No" }],
    scope,
    status: "open",
  });
}

const fields = (statement: string, scope: Scope = { kind: "repository" }) => ({
  statement,
  scope,
  exceptions: [],
});

function answered(log: SessionLog, questionId: string, statement = "Yes.") {
  return answerQuestion(log, {
    questionId,
    ...fields(statement),
    actor: "developer",
    decidedAt: "2026-11-01T10:20:00.000Z",
  }).decision;
}

/** A finding for the questions to resolve: a question needs one to be current. */
function finding(log: SessionLog): string {
  const snapshotId = log.append({
    type: "snapshot",
    capturedAt: "2026-11-01T10:15:00.000Z",
    scope: { roots: ["."] },
    exclusions: [],
    files: [{ path: "src/a.ts", status: "read", size: 1, hash: sha256(encode("a")) }] as never,
    destination: { state: "absent" },
    readFailures: [],
    stability: { state: "stable" },
    git: { state: "unknown", reason: "not_inspected" },
    ignoreRules: { state: "applied" },
  }).id;
  const evidence = log.append({
    type: "evidence",
    snapshotId,
    kind: "lines",
    path: "src/a.ts",
    fileHash: sha256(encode("a")),
    lineStart: 1,
    lineEnd: 1,
    excerpt: "export const a = 1;",
    basis: "code_observation",
  });
  return log.start({
    type: "finding",
    snapshotId,
    producedBy: "call_0001",
    status: "active",
    kind: "claim",
    statement: "Code is in one module.",
    mode: "descriptive",
    scope: { kind: "repository" },
    basis: ["code_observation"],
    evidenceIds: [evidence.id],
  }).findingId;
}

/** Two open questions, the second limited to `src/`. */
function twoQuestions() {
  const log = newLog();
  const findingId = finding(log);
  const one = question(log, "Do the tests run in CI?", { kind: "repository" }, findingId);
  const two = question(
    log,
    "Which client does src/ use?",
    { kind: "paths", paths: ["src"] },
    findingId,
  );
  return { log, one, two };
}

function file(log: SessionLog, edit: (f: AnswersFile) => AnswersFile = (f) => f): AnswersFile {
  return edit(answersTemplate("ses_0001", log.records));
}

describe("reading the file (IMPL §2.6)", () => {
  it("names every shape problem, each with its path", () => {
    const text = JSON.stringify({
      sessionId: "ses_0001",
      questions: [{ questionId: "q_1", answer: { statement: "", scope: { kind: "x" } } }],
      correction: null,
      extra: true,
    });
    const read = readAnswers(text);
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.problems.length).toBeGreaterThan(2);
    expect(read.problems.some((p) => p.includes("questions.0.prompt"))).toBe(true);
    expect(read.problems.some((p) => p.includes("extra"))).toBe(true);
  });

  it("names text that isn't JSON", () => {
    expect(readAnswers("{")).toMatchObject({
      ok: false,
      problems: [expect.stringContaining("JSON")],
    });
  });

  it("reads runId as the old name of sessionId, and refuses a file with both", () => {
    const body = { questions: [], correction: null };
    expect(readAnswers(JSON.stringify({ runId: "ses_a", ...body }))).toMatchObject({
      ok: true,
      file: { sessionId: "ses_a" },
    });
    expect(readAnswers(JSON.stringify({ runId: "ses_a", sessionId: "ses_a", ...body }))).toEqual({
      ok: false,
      problems: [expect.stringContaining("both")],
    });
  });
});

describe("open questions, in ranked order (IMPL §2.6)", () => {
  it("are the current open questions in the order recorded", () => {
    const { log, one, two } = twoQuestions();
    expect(openQuestions(log.records).map((q) => q.questionId)).toEqual([
      one.questionId,
      two.questionId,
    ]);
    answered(log, one.questionId);
    expect(openQuestions(log.records).map((q) => q.questionId)).toEqual([two.questionId]);
  });

  it("keep their ranked order after one is answered: by first revision, not latest", () => {
    const { log, one, two } = twoQuestions();
    answered(log, one.questionId);
    expect(questionsInOrder(log.records).map((q) => q.questionId)).toEqual([
      one.questionId,
      two.questionId,
    ]);
  });
});

describe("the scope of an answer (IMPL §2.6)", () => {
  it("may be any path list under a repository question, or the repository", () => {
    expect(scopeProblem({ kind: "repository" }, { kind: "repository" })).toBeUndefined();
    expect(scopeProblem({ kind: "repository" }, { kind: "paths", paths: ["a/b"] })).toBeUndefined();
  });

  it("must stay inside a question's paths: equal to or under one", () => {
    const q: Scope = { kind: "paths", paths: ["src", "lib/x"] };
    expect(scopeProblem(q, { kind: "paths", paths: ["src", "lib/x/y"] })).toBeUndefined();
    expect(scopeProblem(q, { kind: "repository" })).toMatch(/wider/);
    expect(scopeProblem(q, { kind: "paths", paths: ["srcs"] })).toMatch(/srcs/);
    expect(scopeProblem(q, { kind: "paths", paths: ["lib"] })).toMatch(/lib/);
  });

  it.each(["/abs", "a/../b", "./a", "a//b", "a/", "a\\b", ""])("refuses the path %j", (path) => {
    expect(scopeProblem({ kind: "repository" }, { kind: "paths", paths: [path] })).toBeDefined();
  });
});

describe("checking the whole file (IMPL §2.6)", () => {
  it("plans each answer, and leaves a null answer open", () => {
    const { log, one, two } = twoQuestions();
    const f = file(log, (f) => ({
      ...f,
      questions: [
        { ...(f.questions[0] as AnswersFile["questions"][number]), answer: fields("Yes.") },
        f.questions[1] as AnswersFile["questions"][number],
      ],
    }));
    expect(checkAnswers(f, log.records, "ses_0001")).toEqual({
      ok: true,
      plan: {
        answers: [{ questionId: one.questionId, answer: fields("Yes.") }],
        leftOpen: [two.questionId],
        alreadyRecorded: [],
      },
    });
  });

  it("names every problem at once, each with its entry", () => {
    const { log, two } = twoQuestions();
    const template = file(log);
    const entry = template.questions[1] as AnswersFile["questions"][number];
    const f: AnswersFile = {
      sessionId: "ses_other",
      questions: [
        { ...entry, answer: fields("Axios.", { kind: "paths", paths: ["lib"] }) },
        { ...entry },
        { ...entry, questionId: "q_unknown" },
      ],
      correction: null,
    };
    const check = checkAnswers(f, log.records, "ses_0001");
    expect(check.ok).toBe(false);
    if (check.ok) return;
    expect(check.problems).toEqual([
      expect.stringContaining("ses_other"),
      expect.stringMatching(new RegExp(`questions\\[0\\] \\(${two.questionId}\\).*lib`)),
      expect.stringMatching(/questions\[1\].*more than once/),
      expect.stringMatching(/questions\[2\] \(q_unknown\).*no such question/),
      expect.stringMatching(/is open but not listed/),
    ]);
  });

  it("lists an entry for a question no longer open as already recorded, and doesn't apply it", () => {
    const { log, one } = twoQuestions();
    answered(log, one.questionId);
    const f = file(log);
    f.questions.unshift({
      questionId: one.questionId,
      prompt: "",
      reason: "",
      options: [],
      answer: fields("No."),
    });
    const check = checkAnswers(f, log.records, "ses_0001");
    expect(check).toMatchObject({ ok: true, plan: { alreadyRecorded: [one.questionId] } });
  });

  it("plans a correction of an answered question, naming the decision it supersedes", () => {
    const { log, one } = twoQuestions();
    const decision = answered(log, one.questionId);
    const f = file(log, (f) => ({
      ...f,
      correction: { questionId: one.questionId, ...fields("No.") },
    }));
    expect(checkAnswers(f, log.records, "ses_0001")).toMatchObject({
      ok: true,
      plan: { correction: { questionId: one.questionId, supersedes: decision.id } },
    });
  });

  it("refuses a correction of a question never answered", () => {
    const { log, one } = twoQuestions();
    const f = file(log, (f) => ({
      ...f,
      correction: { questionId: one.questionId, ...fields("No.") },
    }));
    expect(checkAnswers(f, log.records, "ses_0001")).toEqual({
      ok: false,
      problems: [expect.stringMatching(/correction .*hasn't been answered/)],
    });
  });

  it("refuses a correction while another is due", () => {
    const { log, one } = twoQuestions();
    const d = answered(log, one.questionId);
    const call = log.start(callDraft({ purpose: "recommend" }));
    log.revise("model_call", call.modelCallId, completedCall());
    log.start({
      type: "recommendation_revision",
      kind: "policy",
      operation: "add",
      target: { kind: "newSection", heading: "Testing" },
      content: "Run the tests in CI.",
      rationale: "Answered.",
      support: [{ kind: "decision", decisionId: d.id }],
      references: [],
      scope: { kind: "repository" },
      producedBy: call.modelCallId,
      status: "valid",
    });
    correctDecision(log, {
      supersedes: d.id,
      ...fields("No."),
      actor: "developer",
      decidedAt: "2026-11-01T10:30:00.000Z",
    });
    const f = file(log, (f) => ({
      ...f,
      correction: { questionId: one.questionId, ...fields("Maybe.") },
    }));
    expect(checkAnswers(f, log.records, "ses_0001")).toEqual({
      ok: false,
      problems: [expect.stringMatching(/already due, and is regenerated/)],
    });
  });
});
