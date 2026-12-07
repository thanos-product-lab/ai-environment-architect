import { describe, expect, it } from "vitest";
import { callDraft, completedCall, newLog } from "../../../test/support/session.js";
import { parseGuidanceBlocks } from "../destination/guidance-blocks.js";
import { sha256 } from "../hash.js";
import type { SessionLog } from "./log.js";
import {
  checkSelections,
  readSelections,
  recommendationsInOrder,
  type SelectionsFile,
  selectionsTemplate,
  serialiseSelections,
} from "./selections-file.js";

// The selections file of `review --selections` (IMPL §2.7): its shape, the template, and the
// checks against the session, all of which run before anything is recorded.

const SESSION = "ses_0001";
const encode = (text: string) => new TextEncoder().encode(text);

function fixture() {
  const log = newLog();
  const bytes = encode("# Rules\n\n- Run the tests before pushing.\n");
  const parsed = parseGuidanceBlocks(bytes);
  const snapshot = log.append({
    type: "snapshot",
    capturedAt: "2026-11-01T10:15:00.000Z",
    scope: { roots: ["."] },
    exclusions: [],
    files: [{ path: "CLAUDE.md", status: "read", size: bytes.length, hash: sha256(bytes) }],
    destination: {
      state: "present",
      contentRef: `content/${sha256(bytes).replace(":", "-")}`,
      hash: sha256(bytes),
      blocks: parsed.blocks as never,
      lineEndings: parsed.lineEndings,
      roundTrip: parsed.roundTrip,
    },
    readFailures: [],
    stability: { state: "stable" },
    git: { state: "unknown", reason: "not_inspected" },
    ignoreRules: { state: "applied" },
  });
  const ev = log.append({
    type: "evidence",
    snapshotId: snapshot.id,
    kind: "lines",
    path: "CLAUDE.md",
    fileHash: sha256(bytes),
    lineStart: 3,
    lineEnd: 3,
    excerpt: "- Run the tests before pushing.",
    basis: "existing_guidance",
  });
  const finding = log.start({
    type: "finding",
    snapshotId: snapshot.id,
    producedBy: "call_0001",
    status: "active",
    kind: "claim",
    statement: "The rules ask for the tests to run before pushing.",
    mode: "descriptive",
    scope: { kind: "repository" },
    basis: ["existing_guidance"],
    evidenceIds: [ev.id],
  });
  const call = log.start(callDraft({ purpose: "recommend" }));
  log.revise("model_call", call.modelCallId, completedCall());
  const item = parsed.blocks[1];
  if (item === undefined) throw new Error("no list item");
  const recommend = (content: string, operation: "add" | "revise" = "add") =>
    log.start({
      type: "recommendation_revision",
      kind: "fact",
      operation,
      target:
        operation === "add"
          ? { kind: "newSection", heading: "Testing" }
          : { kind: "block", blockId: item.blockId, blockHash: item.hash },
      content,
      rationale: "Helps.",
      support: [{ kind: "finding", findingId: finding.findingId }],
      references: [],
      scope: { kind: "repository" },
      producedBy: call.modelCallId,
      status: "valid",
    });
  const one = recommend("Run the tests in CI.");
  const two = recommend("- Run the tests before pushing, and in CI.", "revise");
  return { log, one, two };
}

function filled(log: SessionLog, choices: readonly ("accept" | "reject" | null)[]): SelectionsFile {
  const file = selectionsTemplate(SESSION, log.records);
  return {
    ...file,
    selections: file.selections.map((s, i) => ({ ...s, choice: choices[i] ?? null })),
  };
}

describe("the selections file (IMPL §2.7)", () => {
  it("numbers the current recommendations from 1, in the order of their current revisions", () => {
    const { log, one, two } = fixture();
    log.revise("recommendation_revision", one.recommendationId, { content: "Run them in CI." });
    expect(recommendationsInOrder(log.records).map((r) => r.recommendationId)).toEqual([
      two.recommendationId,
      one.recommendationId,
    ]);
  });

  it("the template lists every current recommendation, with its revision and no choice", () => {
    const { log, one, two } = fixture();
    const file = selectionsTemplate(SESSION, log.records);
    expect(file).toEqual({
      sessionId: SESSION,
      selections: [
        { number: 1, recommendationId: one.recommendationId, revision: 1, choice: null },
        { number: 2, recommendationId: two.recommendationId, revision: 1, choice: null },
      ],
    });
    expect(readSelections(serialiseSelections(file))).toEqual({ ok: true, file });
  });

  it("reads strictly: an unknown field, or a choice other than accept or reject, is named", () => {
    const result = readSelections(
      JSON.stringify({
        sessionId: SESSION,
        selections: [{ number: 1, recommendationId: "rec_1", revision: 1, choice: "maybe" }],
        extra: true,
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems.join("\n")).toMatch(/choice[\s\S]*extra/);
    expect(readSelections("{")).toEqual({
      ok: false,
      problems: [expect.stringMatching(/not JSON/)],
    });
  });

  it("gives the accepted and rejected revisions, rejections first, of a complete file", () => {
    const { log, one, two } = fixture();
    expect(checkSelections(filled(log, ["accept", "reject"]), log.records, SESSION)).toEqual({
      ok: true,
      plan: {
        reject: [{ recommendationId: two.recommendationId, revisionId: two.id, number: 2 }],
        accept: [{ recommendationId: one.recommendationId, revisionId: one.id, number: 1 }],
      },
    });
  });

  it("names every problem at once: the session, a missing choice, a missing or unknown one, a stale revision", () => {
    const { log, one } = fixture();
    const file = filled(log, [null, "accept"]);
    const stale = {
      ...file,
      sessionId: "ses_other",
      selections: [
        ...file.selections,
        { number: 3, recommendationId: "rec_unknown", revision: 1, choice: "reject" as const },
      ],
    };
    log.revise("recommendation_revision", one.recommendationId, { content: "Newer." });
    const result = checkSelections(stale, log.records, SESSION);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems).toEqual([
      expect.stringContaining("ses_other"),
      expect.stringMatching(/^1 \(rec_.*\): revision 1 is no longer current; it is now 2/),
      expect.stringMatching(/^3 \(rec_unknown\): no such recommendation/),
    ]);

    const missing = checkSelections(
      { ...filled(fixture().log, [null]), selections: [] },
      fixture().log.records,
      SESSION,
    );
    expect(missing.ok).toBe(false);
  });

  it("refuses a choice left null, and a recommendation listed twice", () => {
    const { log } = fixture();
    const file = filled(log, [null, "reject"]);
    const twice = {
      ...file,
      selections: [...file.selections, file.selections[1]],
    } as SelectionsFile;
    const result = checkSelections(twice, log.records, SESSION);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems).toEqual([
      expect.stringMatching(/^1 .*: no choice: write "accept" or "reject"/),
      expect.stringMatching(/^2 .*: listed more than once/),
    ]);
  });
});
