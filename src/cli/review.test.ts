import {
  appendFileSync,
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { type CliHarness, FIRST_SESSION, recommendations } from "../../test/support/cli.js";
import {
  atRecommend,
  latestState,
  ofType,
  onTerminal,
  session,
  sessionIdOf,
} from "../../test/support/cli-session.js";
import type { ModelRequest } from "../core/request.js";
import type { SelectionsFile } from "../core/session/selections-file.js";
import { recommendationsInOrder } from "../core/session/selections-file.js";
import { runCommand } from "./commands.js";
import { basedOn } from "./review-document.js";

const ID = FIRST_SESSION;

// `review` (IMPL §2.7, §2.8, §2.10): the review document, decisions on a terminal or from a
// selections file, the set checks, the proposal with its hash, and the session without changes.

const harnesses: CliHarness[] = [];
afterEach(() => {
  for (const h of harnesses.splice(0)) h.cleanup();
});

const failing = (request: ModelRequest) => ({
  kind: "connection" as const,
  requestBytes: new TextEncoder().encode(JSON.stringify(request)),
});
const FAILS = Array.from({ length: 4 }, () => failing);

const DECIDE = "[a] Accept   [r] Reject   [q] Quit without saving";
const CONFIRM = "[y/N]";

/** A session at stage review with call 4's `keys` recommendations. */
async function atReview(
  keys: Parameters<typeof recommendations>[0] = ["r1", "r2"],
): Promise<CliHarness> {
  const h = await atRecommend(harnesses);
  const run = h.with({ script: [recommendations(keys)] });
  if ((await runCommand(["recommend"], run.deps)) !== 0) throw new Error(run.err());
  return h;
}

const review = (h: CliHarness, steps: readonly (readonly [string, string])[]) =>
  onTerminal(h, ["review"], steps);

const documentOf = (h: CliHarness) =>
  readFileSync(join(h.storage, "sessions", sessionIdOf(h), "review.md"), "utf8");

/**
 * Lines over 80 columns, leaving out paths and hashes, which can't be wrapped. The test terminal
 * doesn't echo input, so text after a prompt lands on the prompt's line: the prompt is dropped.
 */
const longLines = (h: CliHarness, out: string) =>
  out
    .split("\n")
    .map((line) => line.replace(/^> /, ""))
    .filter((line) => line.length > 80 && !line.includes(h.storage) && !line.includes("sha256:"));

const claudeMd = (h: CliHarness) => readFileSync(join(h.repo, "CLAUDE.md"), "utf8");

describe("the review document's references (IMPL §2.8)", () => {
  it("lists the paths and commands a revise keeps from its block, instead of None.", async () => {
    // The end-to-end fixture with a third block holding a path and a command; the lines call 1
    // quotes stay where they were.
    const dir = mkdtempSync(join(tmpdir(), "aea-kept-"));
    const repo = join(dir, "end-to-end");
    cpSync(fileURLToPath(new URL("../../test/fixtures/repos/end-to-end/", import.meta.url)), repo, {
      recursive: true,
    });
    appendFileSync(
      join(repo, "CLAUDE.md"),
      "- Sources live in `src/a.ts`; `npm test` runs them.\n",
    );
    try {
      const h = await atRecommend(harnesses, { copyOf: repo });
      const kept = {
        key: "r7",
        kind: "fact",
        operation: "revise",
        target: { kind: "block", block: "B-3" },
        rationale: "The developer said the tests also run in CI.",
        support: ["D-1"],
        references: [],
        scope: { kind: "repository" },
        content: "- Sources live in `src/a.ts`; `npm test` runs them, in CI as well.",
      };
      const run = h.with({ script: [recommendations(["r1"], [kept])] });
      if ((await runCommand(["recommend"], run.deps)) !== 0) throw new Error(run.err());
      const { code } = await review(h, [[DECIDE, "q"]]);
      expect(code).not.toBe(2);
      const document = documentOf(h);
      const section = document.slice(document.indexOf("## 2. revise"));
      expect(section).toContain(
        "**References:**\n\nKept from the existing block:\n\n- path `src/a.ts`: exists\n- command `npm test`: found, not run\n",
      );
      expect(section.slice(0, section.indexOf("## Held back"))).not.toContain("None.");
      // An add with no references still says None.
      const first = document.slice(document.indexOf("## 1. add"), document.indexOf("## 2. revise"));
      expect(first).toContain("**References:**\n\nNone.");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("review on a terminal (IMPL §2.7)", () => {
  it("asks a or r for each in turn, then proposes the file and prints its hash and the apply line", async () => {
    const h = await atReview();
    const id = sessionIdOf(h);
    const before = claudeMd(h);
    const { code, tty } = await review(h, [
      [DECIDE, "a"],
      [DECIDE, "r"],
      [CONFIRM, "y"],
    ]);
    expect(code).toBe(0);
    const out = tty.out();
    expect(out).toContain(`REVIEW · step 4 of 5 · session ${id}`);
    expect(out).toContain("2 recommendations. Read them in full in:");
    expect(out).toContain(join(h.storage, "sessions", id, "review.md"));
    expect(out).toContain(
      [
        "Recommendation 1 of 2 · add · policy · new section Testing",
        "",
        "  Run the tests in CI as well as before pushing.",
        "",
        'Why: [decision: "Yes"] says where the tests run.',
        "Based on: your answer to 'Do the tests also run in CI?'",
        "Full evidence: review.md, recommendation 1",
        "",
        "  [a] Accept   [r] Reject   [q] Quit without saving",
      ].join("\n"),
    );
    expect(out).toContain("Recommendation 2 of 2 · revise · policy · Rules › item 1");
    expect(out).toContain(
      "  - Run the tests before pushing.\nbecomes\n  - Run the tests before pushing, and in CI.",
    );
    expect(out).toContain("Accept 1 · reject 2?");

    const file = session(h);
    const artifact = ofType(file, "artifact_revision").at(-1);
    expect(artifact).toBeDefined();
    const hash = artifact?.proposedHash as string;
    expect(out).toContain("Proposed CLAUDE.md · 1 accepted · 1 rejected · +");
    expect(out).toContain(`Content: ${hash}`);
    expect(out).toContain(`  aea apply --session ${ID} --approve ${hash}`);
    expect(longLines(h, out)).toEqual([]);

    const selections = ofType(file, "selection");
    expect(selections.map((s) => s.state)).toEqual(["rejected", "accepted"]);
    expect(latestState(file)).toMatchObject({ stage: "apply", status: "awaiting_user" });
    expect(
      ofType(file, "effort_interval")
        .slice(-2)
        .map((i) => i.state),
    ).toEqual(["open", "closed"]);
    // Nothing is written to the repository: only `apply` writes, with the hash.
    expect(claudeMd(h)).toBe(before);

    const document = documentOf(h);
    expect(document).toContain(`Content hash: ${hash}`);
    expect(document).toContain("## 1. add · policy · new section Testing · accepted");
    expect(document).toContain("## 2. revise · policy · Rules › item 1 · rejected");
    expect(document).toContain('[decision: "Yes"]');
    expect(document).toContain("+Run the tests in CI as well as before pushing.");
    expect(document).toMatch(/--- CLAUDE\.md\n\+\+\+ CLAUDE\.md \(proposed\)/);
    expect(document).toContain("## Still unresolved");
    expect(document).toContain("Which test runner should new tests use? (skipped)");
  });

  it("writes the review document before asking, with no diff yet", async () => {
    const h = await atReview();
    const tty = h.with({ tty: true });
    const run = runCommand(["review"], tty.deps);
    await tty.waitFor(DECIDE);
    const document = documentOf(h);
    expect(document).toContain("No proposal yet: decide on the recommendations first");
    expect(document).toContain("## 1. add · policy · new section Testing · undecided");
    expect(document).not.toContain("## Diff");
    // Only in the session directory, never in the repository (IMPL §2.8).
    const inRepo = readdirSync(h.repo, { recursive: true }).map(String);
    expect(inRepo.filter((p) => p.endsWith("review.md"))).toEqual([]);
    tty.type("q");
    expect(await run).toBe(3);
  });

  it("refuses an accept that clashes with one already accepted, naming both, and asks again", async () => {
    const h = await atReview(["r1", "r2", "r3"]);
    const { code, tty } = await review(h, [
      [DECIDE, "r"],
      [DECIDE, "a"],
      [DECIDE, "a"],
      ["instead.", "r"],
      [CONFIRM, "y"],
    ]);
    expect(code).toBe(0);
    expect(tty.out().replace(/\n/g, " ")).toContain(
      "Recommendation 3 removes Rules › item 1, which recommendation 2 also changes, and 2 " +
        "is accepted. Reject this one, or quit (q) and review again to reject 2 instead.",
    );
    expect(longLines(h, tty.out())).toEqual([]);
    expect(ofType(session(h), "selection").map((s) => s.state)).toEqual([
      "rejected",
      "rejected",
      "accepted",
    ]);
  });

  it("names the removed section in a section clash, and says how to keep this one", async () => {
    const h = await atReview(["r5", "r2"]);
    const { code, tty } = await review(h, [
      [DECIDE, "a"],
      [DECIDE, "a"],
      ["reject 1.", "r"],
      [CONFIRM, "y"],
    ]);
    expect(code).toBe(0);
    expect(tty.out().replace(/\n/g, " ")).toContain(
      "Recommendation 1 removes the section 'Rules', which contains the block this one " +
        "changes. To keep this one, quit (q), review again, and reject 1.",
    );
    expect(longLines(h, tty.out())).toEqual([]);
  });

  it("from the other side: this one removes the section that holds an accepted one's block", async () => {
    const h = await atReview(["r2", "r5"]);
    const { tty } = await review(h, [
      [DECIDE, "a"],
      [DECIDE, "a"],
      ["reject 1.", "q"],
    ]);
    expect(tty.out().replace(/\n/g, " ")).toContain(
      "This one removes the section 'Rules', which contains the block recommendation 1 " +
        "changes. To keep this one, quit (q), review again, and reject 1.",
    );
  });

  it("shows each source a recommendation is based on, and cuts the rationale to one line", async () => {
    const h = await atReview(["r6"]);
    const { tty } = await review(h, [[DECIDE, "q"]]);
    const out = tty.out();
    expect(out).toContain(
      [
        "Based on: your answer to 'Do the tests also run in CI?'",
        "          observed · CLAUDE.md",
        "          observed · package.json",
        "          existing guidance · CLAUDE.md",
        "          observed · notes/extra.txt",
        "Full evidence: review.md, recommendation 1",
      ].join("\n"),
    );
    const why = out.split("\n").find((line) => line.startsWith("Why: ")) as string;
    expect(why).toMatch(/^Why: The manifest's test script, .*…$/);
    expect(why.length).toBe(80);
    expect(longLines(h, out)).toEqual([]);
  });

  it("marks evidence code added, in the based-on list", async () => {
    const h = await atReview(["r6"]);
    const records = session(h).records.map((r) =>
      r.type === "evidence" && r.kind === "lines"
        ? { ...r, added: { rule: "SUP-R01" as const } }
        : r,
    );
    const r6 = recommendationsInOrder(records)[0];
    expect(basedOn(r6 as NonNullable<typeof r6>, records)).toContain(
      "existing guidance · CLAUDE.md (added by code)",
    );
  });

  // Each of the two cases builds a whole session, so they are two tests, each within the timeout.
  it("notes an addition whose anchor is removed", async () => {
    const h = await atReview(["r3", "r4"]);
    const { code, tty } = await review(h, [
      [DECIDE, "a"],
      [DECIDE, "a"],
      [CONFIRM, "y"],
    ]);
    expect(code).toBe(0);
    expect(tty.out().replace(/\n/g, " ")).toContain(
      "Recommendation 2 adds text after Rules › item 1, which recommendation 1 removes: the " +
        "text goes where that block was.",
    );
    expect(documentOf(h)).toContain("which recommendation 1 removes");
  });

  it("notes a section left with only its heading", async () => {
    const other = await atReview(["r1", "r3"]);
    const second = await review(other, [
      [DECIDE, "r"],
      [DECIDE, "a"],
      [CONFIRM, "y"],
    ]);
    expect(second.code).toBe(0);
    expect(second.tty.out().replace(/\n/g, " ")).toContain(
      "With these decisions, the section Rules keeps its heading and nothing else.",
    );
  });

  it("rejecting every one ends the session without changes, and writes nothing", async () => {
    const h = await atReview();
    const before = claudeMd(h);
    const { code, tty } = await review(h, [
      [DECIDE, "r"],
      [DECIDE, "r"],
      [CONFIRM, "y"],
    ]);
    expect(code).toBe(0);
    expect(tty.out()).toContain(`DONE · no changes · session ${sessionIdOf(h)}`);
    expect(tty.out()).toContain("Your existing CLAUDE.md was kept as it is.");
    expect(tty.out()).toContain("0 changes · 2 recommendations rejected · 1 item unresolved");
    expect(latestState(session(h))).toMatchObject({
      stage: "complete",
      status: "completed",
      outcome: "no_change",
    });
    expect(ofType(session(h), "artifact_revision")).toEqual([]);
    expect(claudeMd(h)).toBe(before);
  });

  it("with no recommendation, ends the session without changes, asking nothing", async () => {
    const h = await atRecommend(harnesses);
    const none = JSON.stringify({
      recommendations: [],
      heldBack: [],
      noChangeReason: "Nothing to change.",
    });
    await runCommand(["recommend"], h.with({ script: [none] }).deps);
    const tty = h.with({ tty: true });
    expect(await runCommand(["review"], tty.deps)).toBe(0);
    expect(tty.out()).toContain("0 changes · 0 recommendations rejected");
    expect(latestState(session(h))).toMatchObject({ outcome: "no_change" });
  });

  it("q quits without saving a decision, exit 3; so does No at the summary", async () => {
    const h = await atReview();
    const quit = await review(h, [[DECIDE, "q"]]);
    expect(quit.code).toBe(3);
    expect(quit.tty.err()).toContain("No decision was saved.");
    const no = await review(h, [
      [DECIDE, "a"],
      [DECIDE, "r"],
      [CONFIRM, "n"],
    ]);
    expect(no.code).toBe(3);
    const file = session(h);
    expect(ofType(file, "selection")).toEqual([]);
    expect(latestState(file)).toMatchObject({ stage: "review" });
    expect(ofType(file, "effort_interval").filter((i) => i.state === "closed").length).toBe(3);
  });

  it("without a terminal or --selections, exits 2 naming the file option", async () => {
    const h = await atReview();
    const run = h.with({});
    expect(await runCommand(["review"], run.deps)).toBe(2);
    expect(run.err()).toContain("`review` needs a terminal, or the decisions in a file");
    expect(run.err()).toContain(`aea review --session ${ID} --template`);
  });

  it("is refused before call 4, exit 3, and continue at review runs it", async () => {
    const h = await atRecommend(harnesses);
    const tty = h.with({ tty: true });
    expect(await runCommand(["review"], tty.deps)).toBe(3);
    expect(tty.err()).toContain("aea recommend");

    const at = await atReview();
    const { code } = await onTerminal(
      at,
      ["continue"],
      [
        [DECIDE, "r"],
        [DECIDE, "r"],
        [CONFIRM, "y"],
      ],
    );
    expect(code).toBe(0);
  });
});

describe("review from a selections file (IMPL §2.7)", () => {
  async function template(h: CliHarness): Promise<SelectionsFile> {
    const t = h.with({});
    expect(await runCommand(["review", "--template"], t.deps)).toBe(0);
    return JSON.parse(t.out());
  }

  function write(h: CliHarness, file: unknown): string {
    const path = join(h.storage, "selections.json");
    writeFileSync(path, JSON.stringify(file));
    return path;
  }

  const choose = (file: SelectionsFile, choices: readonly ("accept" | "reject")[]) => ({
    ...file,
    selections: file.selections.map((s, i) => ({ ...s, choice: choices[i] ?? null })),
  });

  it("--template lists every current recommendation with no choice, records nothing", async () => {
    const h = await atReview();
    const before = session(h).records.length;
    const file = await template(h);
    expect(file.sessionId).toBe(sessionIdOf(h));
    expect(file.selections.map((s) => [s.number, s.revision, s.choice])).toEqual([
      [1, 1, null],
      [2, 1, null],
    ]);
    expect(session(h).records).toHaveLength(before);
  });

  it("a file step records its interval at the stage it ran at, not a fixed one (IMPL §4.6)", async () => {
    const h = await atReview();
    const t = h.with({});
    await runCommand(["answer", "--template"], t.deps);
    const file = JSON.parse(t.out());
    const [decision] = ofType(session(h), "decision");
    file.correction = {
      questionId: decision?.questionId,
      statement: "Only on main.",
      scope: { kind: "repository" },
      exceptions: [],
    };
    const path = join(h.storage, "answers.json");
    writeFileSync(path, JSON.stringify(file));
    expect(latestState(session(h))?.stage).toBe("review");
    expect(await runCommand(["answer", "--answers", path], h.with({}).deps)).toBe(0);
    expect(ofType(session(h), "effort_interval").at(-1)).toMatchObject({ stage: "review" });
  });

  it("records the decisions and the proposal in one change, with a file_input interval", async () => {
    const h = await atReview();
    const path = write(h, choose(await template(h), ["accept", "reject"]));
    const before = session(h).records.length;
    const run = h.with({});
    expect(await runCommand(["review", "--selections", path], run.deps)).toBe(0);
    const added = session(h).records.slice(before);
    expect(added.map((r) => r.type)).toEqual([
      "effort_interval",
      "effort_interval",
      "selection",
      "selection",
      "artifact_revision",
      "session_state",
    ]);
    expect(added[1]).toMatchObject({ leftAt: { state: "unknown", reason: "file_input" } });
    expect(run.out()).toContain(`aea apply --session ${ID} --approve sha256:`);
  });

  it("continue at review takes --template and --selections, as review does (IMPL §2.2)", async () => {
    const h = await atReview();
    const t = h.with({});
    expect(await runCommand(["continue", "--template"], t.deps)).toBe(0);
    const file: SelectionsFile = JSON.parse(t.out());
    const path = write(h, choose(file, ["reject", "reject"]));
    const run = h.with({});
    expect(await runCommand(["continue", "--selections", path], run.deps)).toBe(0);
    expect(latestState(session(h))).toMatchObject({ outcome: "no_change" });
  });

  it("names a stale accepted recommendation in the file, exit 2, nothing recorded", async () => {
    const h = await atReview();
    const { code } = await onTerminal(
      h,
      ["answer", "--correct", "1"],
      [
        ["[s] Skip   [q] Save and quit", "Only in CI."],
        ["Press Enter to keep it", ""],
        ["an empty line ends them", ""],
        ["[x] Discard", "y"],
      ],
    );
    expect(code).toBe(0);
    expect(await runCommand(["recommend"], h.with({ script: FAILS }).deps)).toBe(1);
    const path = write(h, choose(await template(h), ["accept", "reject"]));
    const before = session(h).records.length;
    const run = h.with({});
    expect(await runCommand(["review", "--selections", path], run.deps)).toBe(2);
    expect(run.err().replace(/\n\s*/g, " ")).toContain(
      "Recommendation 1 relies on a decision or finding that has changed",
    );
    expect(longLines(h, run.err())).toEqual([]);
    expect(session(h).records).toHaveLength(before);
  });

  it("checks the whole file first: every problem named, exit 2, nothing recorded", async () => {
    const h = await atReview();
    const file = choose(await template(h), ["accept"]);
    const path = write(h, { ...file, sessionId: "ses_other" });
    const before = session(h).records.length;
    const run = h.with({});
    expect(await runCommand(["review", "--selections", path], run.deps)).toBe(2);
    expect(run.err()).toContain("ses_other");
    expect(run.err().replace(/\n\s*/g, " ")).toContain('no choice: write "accept" or "reject"');
    expect(run.err()).not.toContain("Usage:");
    expect(session(h).records).toHaveLength(before);
  });

  it("refuses accepted recommendations that clash, naming both, exit 2", async () => {
    const h = await atReview(["r1", "r2", "r3"]);
    const path = write(h, choose(await template(h), ["reject", "accept", "accept"]));
    const before = session(h).records.length;
    const run = h.with({});
    expect(await runCommand(["review", "--selections", path], run.deps)).toBe(2);
    expect(run.err().replace(/\n\s*/g, " ")).toContain(
      "Recommendations 2 and 3 can't both be accepted: recommendation 3 removes Rules › item " +
        "1, which recommendation 2 also changes. Reject one of them.",
    );
    expect(session(h).records).toHaveLength(before);
  });
});

describe("review after a correction that wasn't regenerated (IMPL §2.7)", () => {
  async function correctedAt(h: CliHarness): Promise<void> {
    const { code } = await onTerminal(
      h,
      ["answer", "--correct", "1"],
      [
        ["[s] Skip   [q] Save and quit", "Only in CI."],
        ["Press Enter to keep it", ""],
        ["an empty line ends them", ""],
        ["[x] Discard", "y"],
      ],
    );
    expect(code).toBe(0);
  }

  it("marks the recommendations without current support, refuses to accept them, and allows rejecting", async () => {
    const h = await atReview();
    await correctedAt(h);
    const failed = h.with({ script: FAILS });
    expect(await runCommand(["recommend"], failed.deps)).toBe(1);

    const { code, tty } = await review(h, [
      [DECIDE, "a"],
      ["or reject it.", "r"],
      [DECIDE, "r"],
      [CONFIRM, "y"],
    ]);
    expect(code).toBe(0);
    const out = tty.out().replace(/\n/g, " ");
    expect(out).toContain(
      "This relies on a decision or finding that has changed since it was written. Run " +
        `\`aea recommend --session ${ID}\` to regenerate it, or reject it.`,
    );
    expect(out).toContain("Recommendation 1 can't be accepted: it relies on");
    expect(documentOf(h)).toContain("This relies on a decision or finding that has changed");
    expect(latestState(session(h))).toMatchObject({ outcome: "no_change" });
  });

  it("a regeneration whose every result is rejected withdraws what it was sent", async () => {
    const h = await atReview(["r1"]);
    await correctedAt(h);
    const rejectedAll = JSON.stringify({
      actions: [
        {
          target: "R-1",
          action: "revise",
          reason: "The decision changed.",
          revision: {
            kind: "policy",
            operation: "add",
            target: { kind: "newSection", heading: "Testing" },
            rationale: "Unsupported.",
            support: ["D-9"],
            references: [],
            scope: { kind: "repository" },
            content: "Run the tests in CI.",
          },
        },
      ],
      additions: [],
      heldBack: [],
    });
    const regen = h.with({ script: [rejectedAll] });
    expect(await runCommand(["recommend"], regen.deps)).toBe(1);
    expect(regen.err()).toContain("were withdrawn");
    expect(regen.err()).toContain(
      `Run \`aea review --session ${ID}\` to decide on the recommendations as they are.`,
    );
    const tty = h.with({ tty: true });
    expect(await runCommand(["review"], tty.deps)).toBe(0);
    expect(tty.out()).toContain("0 changes · 0 recommendations rejected");
  });
});
