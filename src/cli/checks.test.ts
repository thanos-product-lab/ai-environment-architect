import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  CALLS_1_TO_3,
  type CliHarness,
  cliHarness,
  recommendations,
  started,
  TWO_QUESTIONS,
} from "../../test/support/cli.js";
import { atRecommend } from "../../test/support/cli-session.js";
import { parseGuidanceBlocks } from "../core/destination/guidance-blocks.js";
import type { UnresolvedItem } from "../core/session/current.js";
import type { SessionRecord } from "../core/session/records.js";
import { RULE_IDS } from "../core/validation/pipeline.js";
import {
  analysisCheckLines,
  checksLine,
  plainDetail,
  recommendationCheckLines,
  reviewSection,
  summaryHeadline,
  summaryLines,
  unresolvedText,
  unresolvedTexts,
} from "./checks.js";
import { runCommand } from "./commands.js";
import { Labels } from "./labels.js";
import { reviewDocument } from "./review-document.js";
import { RULE_LABELS } from "./rule-labels.js";

// What the checks refused, in words (IMPL §2.16).

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const KUTT_ID = "ses_9cb95aa2-b69c-423d-a846-20b7a535208b";
const KUTT = join(ROOT, "test/fixtures/live/kutt", KUTT_ID);
const kutt = (): SessionRecord[] =>
  JSON.parse(readFileSync(join(KUTT, "session.json"), "utf8")).records;
const NO_BLOCKS = new Labels([], new Uint8Array());
const fence = (text: string) => ["```", text, "```"];
/** A record or lineage ID, as status printed them before (`fnd_…`, `q_…`). */
const RECORD_ID = /\b[a-z]{1,8}_[0-9a-f]{8}-/;

const harnesses: CliHarness[] = [];
const dirs: string[] = [];
afterEach(() => {
  for (const h of harnesses.splice(0)) h.cleanup();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("the rule labels (IMPL §2.16)", () => {
  it("has a label for every rule the validator has, and no other", () => {
    expect(Object.keys(RULE_LABELS).sort()).toEqual([...RULE_IDS].sort());
  });

  it("matches the spec's table, row for row", () => {
    const spec = readFileSync(join(ROOT, "docs/architecture/IMPLEMENTATION_SPEC.md"), "utf8");
    const section = spec.slice(spec.indexOf("### 2.16"), spec.indexOf("## 3. Model calls"));
    const table = section.slice(section.indexOf("| Rule | Label |"));
    const rows = [...table.matchAll(/^\| `([^`]+)` \| (.+) \|$/gm)].map((m) => [m[1], m[2]]);
    expect(rows).toEqual([...RULE_IDS].map((id) => [id, RULE_LABELS[id]]));
  });
});

describe("plain details (IMPL §2.16)", () => {
  it.each([
    [
      "REF-001",
      'a path or command in the content is not declared: path "Node.js"',
      'the checks read "Node.js" as a path, and the recommendation didn\'t declare it',
    ],
    [
      "REF-001",
      'a path or command in the content is not declared: command "pnpm x"',
      'the checks read "pnpm x" as a command, and the recommendation didn\'t declare it',
    ],
    [
      "REF-001",
      "a path or command in the content is not declared",
      "the content names a path or command the recommendation didn't declare",
    ],
    [
      "REF-001",
      'a declared reference is not in the content: path "a/b.ts"',
      'it declared the path "a/b.ts", but its content doesn\'t contain it',
    ],
    [
      "REF-001",
      "a declared reference is not in the content",
      "it declared a reference its content doesn't contain",
    ],
    [
      "REF-002",
      "a path not in the file list",
      "it names a path that isn't in the repository's file list",
    ],
    [
      "REF-003",
      'the command "make x" is not a known command of its finding, in a documentation or guidance excerpt of it, or stated by its decision',
      "the command \"make x\" isn't a script of its finding, isn't written in a documentation excerpt, and wasn't stated in your answer",
    ],
    [
      "REF-004",
      "no evidence of F-11 holds the reference",
      "the evidence of F-11 doesn't contain the reference it supports",
    ],
    [
      "REF-005",
      "an identifier not in the support",
      "it names something none of its supporting evidence contains",
    ],
    ["REC-001", "F-2 is no longer current", "F-2 has changed since the recommendation was written"],
    [
      "REC-004",
      "supported by existing guidance alone",
      "it rests only on what CLAUDE.md already says",
    ],
    [
      "REC-005",
      "policy without a decision or uncontested documented policy",
      "it states policy without your decision or a documented rule behind it",
    ],
    ["REC-006", "F-3 is a gap", "it relies on F-3, which the analysis couldn't establish"],
    [
      "REC-006",
      "a fact cites the prescriptive finding F-29",
      "it states a fact, but relies on F-29, which states a rule",
    ],
    [
      "REC-010",
      "F-4 is an absence claim",
      "it relies on F-4, an absence claim, which can't support guidance yet",
    ],
  ])("%s: %s", (rule, detail, words) => {
    expect(plainDetail(rule, detail)).toBe(words);
  });

  it("keeps a detail no rewrite covers as recorded, and gives the label when there is none", () => {
    expect(plainDetail("REC-002", "B-9 names no block")).toBe("B-9 names no block");
    expect(plainDetail("DUP-004", undefined)).toBe("repeats another recommendation");
  });
});

describe("the summary's words (IMPL §2.16)", () => {
  const base = {
    unit: "items" as const,
    proposed: 5,
    proposedUnknown: 0,
    accepted: 5,
    relabelled: 0,
    rejected: 0,
    otherRejected: 0,
    byRule: [],
    unusableResponses: 0,
  };

  it("says none rejected, and leaves out relabelled when there are none", () => {
    expect(summaryLines(base)).toEqual([
      "Checked by code: 5 proposed · 5 accepted · none rejected",
    ]);
  });

  it("counts recommendations by name, other items and unusable responses apart", () => {
    expect(
      summaryHeadline({
        ...base,
        unit: "recommendations",
        proposed: 1,
        accepted: 0,
        rejected: 1,
        otherRejected: 2,
        unusableResponses: 1,
      }),
    ).toBe(
      "Checked by code: 1 recommendation proposed · 0 accepted · 1 rejected · 2 other items " +
        "rejected · 1 response didn't match the expected format",
    );
  });
});

describe("kutt round 2, rendered from its records (IMPL §2.16)", () => {
  it("prints the analysis summary that the end of continue shows", () => {
    expect(analysisCheckLines(kutt())).toEqual([
      "Checked by code: 48 proposed · 33 accepted, 2 relabelled · 15 rejected",
      "   10  names code the cited lines don't contain (SUP-001)",
      '    4  claims "all", "every", "only" or "none" from code alone (SUP-003)',
      "    1  a count or frequency the evidence can't support (SUP-002)",
    ]);
  });

  it("prints recommend's summary and each rejection, aliases as record text", () => {
    const lines = recommendationCheckLines(kutt(), NO_BLOCKS);
    expect(lines).toEqual([
      "Checked by code: 7 recommendations proposed · 4 accepted · 3 rejected",
      "    1  a path or command it didn't declare, or declared and didn't use (REF-001)",
      "    1  a reference its cited evidence doesn't contain (REF-004)",
      "    1  a name its supporting evidence doesn't contain (REF-005)",
      '  ✗ "Configuration" (new section) · REF-005: it names something none of its',
      "    supporting evidence contains",
      '  ✗ "Project structure" (new section) · REF-004: the evidence of the finding',
      '    "`server/server.js` resolves views from `custom/views` before…" doesn\'t',
      "    contain the reference it supports",
      '  ✗ "Setup and deployment" (new section) · REF-001: the checks read "Node.js" as',
      "    a path, and the recommendation didn't declare it",
    ]);
    for (const line of lines) expect([...line].length).toBeLessThanOrEqual(80);
  });

  it("names a prescriptive finding once in REC-006's reason, its alias as the finding's text", () => {
    const records = structuredClone(kutt()).map((r) => {
      if (r.type === "recommendation_revision" && "rejectedBy" in r && r.itemKey === "r6")
        return { ...r, rejectedBy: ["REC-006"] };
      if (r.type === "model_call" && "validationEvents" in r && r.purpose === "recommend")
        return {
          ...r,
          validationEvents: r.validationEvents.map((e) =>
            e.itemKey === "r6" && e.rule === "REF-004"
              ? { ...e, rule: "REC-006", detail: "a fact cites the prescriptive finding F-11" }
              : e,
          ),
        };
      return r;
    }) as SessionRecord[];
    const text = recommendationCheckLines(records, NO_BLOCKS).join("\n").replace(/\n +/g, " ");
    expect(text).toContain(
      '"Project structure" (new section) · REC-006: it states a fact, but relies on the finding ' +
        '"`server/server.js` resolves views from `custom/views` before…", which states a rule',
    );
    expect(text).not.toMatch(/finding the finding/);
  });

  it("writes the review section: never offered, each with content, rule and reason", () => {
    const text = reviewSection(kutt(), NO_BLOCKS, fence).join("\n");
    expect(text).toMatch(
      /^## Rejected by the checks\n\nThese were checked by code and rejected, so they were never offered for approval\./,
    );
    expect(text).toContain('### ✗ "Setup and deployment" (new section) · add · fact');
    expect(text).toContain(
      "Rule: a path or command it didn't declare, or declared and didn't use (REF-001)",
    );
    expect(text).toContain('Reason: the checks read "Node.js" as a path');
    expect(text).toContain("The OIDC prompt variable is `OIDC_PROMPT`");
    expect(text).toContain(
      "### Analysis\n\nChecked by code: 48 proposed · 33 accepted, 2 relabelled · 15 rejected\n\n" +
        "- 10: names code the cited lines don't contain (SUP-001)",
    );
  });

  it("places the section after Held back and before Still unresolved in review.md", () => {
    const doc = reviewDocument({
      sessionId: KUTT_ID,
      root: "kutt-round2",
      records: kutt(),
      labels: NO_BLOCKS,
      stale: new Set(),
    });
    const held = doc.indexOf("\n## Held back\n");
    const rejected = doc.indexOf("\n## Rejected by the checks\n");
    expect(held).toBeGreaterThan(0);
    expect(rejected).toBeGreaterThan(held);
    expect(doc.indexOf("\n## Still unresolved\n")).toBeGreaterThan(rejected);
  });

  it("gives status's Checks line and the unresolved items in words, with no record ID", () => {
    expect(checksLine(kutt())).toBe(
      "analysis items 33 of 48 accepted · recommendations 4 of 7 accepted",
    );
    const texts = unresolvedTexts(kutt());
    expect(texts.map((t) => t.text)).toEqual([
      "Not established: Which branch pull requests should target (`develop` or `main`) is not stated; the README Contributing section gives no branch rule while workflows build from both branches.",
      "Q-4 skipped: Should pull requests target `develop` or `main`?",
      "Q-6 not asked (question budget): Should handlers signal user-facing errors by throwing `CustomError` with a status code?",
      "Q-7 not asked (question budget): Are the texts of `verifyMailText` and `changeEmailText` swapped by mistake?",
    ]);
    for (const t of texts) expect(t.text).not.toMatch(RECORD_ID);
  });
});

/** The kutt round 2 session in a new storage directory, its exchanges under their refs. */
function restoredKutt(): string {
  const storage = realpathSync(mkdtempSync(join(tmpdir(), "aea-checks-store-")));
  dirs.push(storage);
  const dir = join(storage, "sessions", KUTT_ID);
  mkdirSync(dir, { recursive: true });
  cpSync(join(KUTT, "session.json"), join(dir, "session.json"));
  cpSync(join(KUTT, "content"), join(dir, "content"), { recursive: true });
  const manifest = JSON.parse(readFileSync(join(KUTT, "manifest.json"), "utf8")) as {
    calls: {
      retainedInputRef: string | null;
      request: string;
      retainedResponseRef: string | null;
      response: string | null;
    }[];
  };
  for (const c of manifest.calls)
    for (const [ref, file] of [
      [c.retainedInputRef, c.request],
      [c.retainedResponseRef, c.response],
    ] as const)
      if (ref !== null && file !== null) {
        mkdirSync(dirname(join(dir, ref)), { recursive: true });
        cpSync(join(KUTT, file), join(dir, ref));
      }
  return storage;
}

describe("the commands (IMPL §2.16)", () => {
  it("status shows the Checks line, and the unresolved items in words, on kutt round 2", async () => {
    const h = cliHarness({ env: { AI_ENVIRONMENT_ARCHITECT_HOME: restoredKutt() } });
    harnesses.push(h);
    expect(await runCommand(["status", "--session", KUTT_ID], h.deps)).toBe(0);
    const out = h.out();
    expect(out).toContain(
      "Effort      about 4 minutes\n" +
        "Checks      analysis items 33 of 48 accepted · recommendations 4 of 7 accepted\n",
    );
    expect(out).toContain(
      "Unresolved  Not established: Which branch pull requests should target (`develop`\n",
    );
    expect(out).toContain(
      "            Q-4 skipped: Should pull requests target `develop` or `main`?\n",
    );
    expect(out.slice(out.indexOf("Unresolved"))).not.toMatch(RECORD_ID);
  });

  it("status --json adds checks, and each unresolved item's words and number", async () => {
    const h = cliHarness({ env: { AI_ENVIRONMENT_ARCHITECT_HOME: restoredKutt() } });
    harnesses.push(h);
    expect(await runCommand(["status", "--session", KUTT_ID, "--json"], h.deps)).toBe(0);
    const json = JSON.parse(h.out());
    expect(json.checks.analysis).toEqual({
      unit: "items",
      proposed: 48,
      proposedUnknown: 0,
      accepted: 33,
      relabelled: 2,
      rejected: 15,
      otherRejected: 0,
      rejectedByRule: { "SUP-001": 10, "SUP-003": 4, "SUP-002": 1 },
    });
    expect(json.checks.recommendations.rejected).toBe(3);
    expect(json.unresolved[1]).toMatchObject({
      kind: "question",
      number: 4,
      text: "Q-4 skipped: Should pull requests target `develop` or `main`?",
    });
    expect(json.unresolved[1].id).toMatch(/^q_/);
  });

  it("the end of analysis prints the summary after the overview, before the next step", async () => {
    const h = await started({ script: [...CALLS_1_TO_3.slice(0, 2), TWO_QUESTIONS] });
    harnesses.push(h);
    expect(await runCommand(["continue"], h.deps)).toBe(0);
    const out = h.out();
    const summary = out.indexOf("Checked by code: ");
    expect(summary).toBeGreaterThan(out.indexOf("What the analysis found"));
    expect(summary).toBeLessThan(out.indexOf("Analysis finished"));
  });

  it("recommend prints its summary and each rejection before the overview", async () => {
    const h = await atRecommend(harnesses);
    const undeclared = {
      key: "r9",
      kind: "fact",
      operation: "add",
      target: { kind: "newSection", heading: "Layout" },
      rationale: "F-1 shows the layout.",
      support: ["F-1"],
      references: [],
      scope: { kind: "repository" },
      content: "Sources live in `src/nowhere/index.ts`.",
    };
    const run = h.with({ script: [recommendations(["r1"], [undeclared])] });
    expect(await runCommand(["recommend"], run.deps)).toBe(0);
    const out = run.out();
    const at = out.indexOf("Checked by code: 2 recommendations proposed · 1 accepted · 1 rejected");
    expect(at).toBeGreaterThan(0);
    expect(out).toContain(
      '  ✗ "Layout" (new section) · REF-001: the checks read "src/nowhere/index.ts"',
    );
    expect(at).toBeLessThan(out.indexOf("recommendation for CLAUDE.md"));
  });
});

// --- targets, aliases and call 5, on kutt's records changed in place (IMPL §2.16) -------------

const DESTINATION = new TextEncoder().encode(
  ["# Rules", "", "- Run the tests before pushing.", "", "## Setup", "", "Install first.", ""].join(
    "\n",
  ),
);
const DESTINATION_BLOCKS = parseGuidanceBlocks(DESTINATION).blocks;
const LABELS = new Labels(DESTINATION_BLOCKS, DESTINATION);
const blockAt = (n: number) => DESTINATION_BLOCKS[n] as (typeof DESTINATION_BLOCKS)[number];

interface Mutable {
  type?: string;
  purpose?: string;
  status?: string;
  itemKey?: string;
  aliases?: unknown;
  validationEvents?: unknown;
  counts?: unknown;
  proposed?: Record<string, unknown>;
}

/**
 * Kutt round 2's records with call 4's alias table given block aliases `B-1` (the Rules item)
 * and `B-2` (the Setup heading), and changes to the failed revisions and their events, by key.
 */
function changed(
  change: (failed: Map<string, Mutable>, events: Record<string, unknown>[]) => void,
  purpose?: string,
): SessionRecord[] {
  const records = structuredClone(kutt()) as unknown as Mutable[];
  const calls = records.filter((r) => r.type === "model_call" && r.purpose === "recommend");
  for (const call of calls) {
    const aliases = call.aliases as { entries: Record<string, unknown>[] };
    aliases.entries.push(
      {
        alias: "B-1",
        kind: "B",
        target: { kind: "block", blockId: blockAt(1).blockId, hash: blockAt(1).hash },
      },
      {
        alias: "B-2",
        kind: "B",
        target: { kind: "block", blockId: blockAt(2).blockId, hash: blockAt(2).hash },
      },
    );
    if (purpose !== undefined) call.purpose = purpose;
  }
  const failed = new Map(
    records
      .filter((r) => r.type === "recommendation_revision" && r.status === "failed_validation")
      .map((r) => [r.itemKey as string, r]),
  );
  const last = calls.at(-1) as Mutable;
  change(failed, last.validationEvents as Record<string, unknown>[]);
  return records as unknown as SessionRecord[];
}

const setTarget = (r: Mutable | undefined, target: unknown) => {
  if (r?.proposed !== undefined) r.proposed["target"] = target;
};
const setDetail = (events: Record<string, unknown>[], key: string, detail: string) => {
  for (const e of events)
    if (e["itemKey"] === key && e["outcome"] === "rejected") e["detail"] = detail;
};

describe("targets and aliases in words (IMPL §2.16)", () => {
  it("names block, after and section targets as the overview does, and one it can't resolve", () => {
    const records = changed((failed) => {
      setTarget(failed.get("r5"), { kind: "block", block: "B-1" });
      setTarget(failed.get("r6"), { kind: "section", heading: "B-2" });
      setTarget(failed.get("r7"), { kind: "after", block: "B-9" });
    });
    const lines = recommendationCheckLines(records, LABELS).join("\n");
    expect(lines).toContain(`  ✗ ${LABELS.of(blockAt(1).blockId)} · REF-005:`);
    expect(lines).toContain(
      `  ✗ at the end of ${LABELS.sectionName(blockAt(2).blockId)} · REF-004:`,
    );
    expect(lines).toContain("  ✗ a block of CLAUDE.md · REF-001:");
  });

  it("puts decisions, questions, conflicts and blocks in words, and leaves quoted values alone", () => {
    const records = changed((_, events) => {
      setDetail(events, "r5", "B-1 names no block; see D-1");
      setDetail(
        events,
        "r6",
        'a path or command in the content is not declared: path "docs/F-1-notes.md"',
      );
    });
    const lines = recommendationCheckLines(records, LABELS).join(" ").replace(/\s+/g, " ");
    expect(lines).toContain(`${LABELS.of(blockAt(1).blockId)} names no block; see your decision "`);
    expect(lines).toContain('not declared: path "docs/F-1-notes.md"');
  });

  it("words a call-5 revise from its revision: target, operation, kind and content", () => {
    const records = changed((failed) => {
      const r = failed.get("r7");
      if (r === undefined) throw new Error("no r7");
      r.proposed = {
        target: "R-1",
        action: "revise",
        reason: "Your corrected answer changes it.",
        revision: {
          operation: "revise",
          kind: "fact",
          target: { kind: "block", block: "B-1" },
          content: "- Run the full suite before pushing.",
        },
      };
    }, "regenerate_recommendations");
    const terminal = recommendationCheckLines(records, LABELS).join("\n");
    expect(terminal).toContain(`  ✗ ${LABELS.of(blockAt(1).blockId)} · REF-001:`);
    const review = reviewSection(records, LABELS, fence).join("\n");
    expect(review).toContain(`### ✗ ${LABELS.of(blockAt(1).blockId)} · revise · fact`);
    expect(review).toContain("- Run the full suite before pushing.");
  });

  it("says no recommendation was rejected, and still gives the analysis", () => {
    const records = kutt().filter(
      (r) => !(r.type === "recommendation_revision" && "rejectedBy" in r),
    );
    const review = reviewSection(records, NO_BLOCKS, fence).join("\n");
    expect(review).toContain("No recommendation was rejected.");
    expect(review).toContain("### Analysis\n\nChecked by code: 48 proposed");
  });

  it("says at least, never zero, when a completed call's proposed count is unknown", () => {
    const records = structuredClone(kutt()) as unknown as Mutable[];
    const call = records
      .filter((r) => r.type === "model_call" && r.purpose === "analyse_expansion")
      .at(-1);
    (call?.counts as Record<string, unknown>)["proposed"] = {
      state: "unknown",
      reason: "no_response",
    };
    const lines = analysisCheckLines(records as unknown as SessionRecord[]);
    expect(lines[0]).toBe(
      "Checked by code: at least 37 proposed · 33 accepted, 2 relabelled · 15 rejected",
    );
    expect(checksLine(records as unknown as SessionRecord[])).toContain(
      "analysis items 33 of at least 37 accepted",
    );
  });
});

describe("unresolved items in words (IMPL §2.16)", () => {
  it("words a conflict by its description", () => {
    const item = {
      kind: "conflict",
      id: "con_1",
      record: { description: "CLAUDE.md says fetch; the docs say the client" },
    };
    expect(unresolvedText(item as unknown as UnresolvedItem, 0).text).toBe(
      "Conflict: CLAUDE.md says fetch; the docs say the client",
    );
  });

  it("words an open question by its number, on ofetch's recorded session", () => {
    const records = JSON.parse(
      readFileSync(
        join(
          ROOT,
          "test/fixtures/live/ofetch/ses_dd088742-387c-4d19-9a1b-a905eff40db9/session.json",
        ),
        "utf8",
      ),
    ).records as SessionRecord[];
    expect(unresolvedTexts(records).map((t) => t.text.split(":")[0])).toContain("Q-4 open");
  });

  it("status --json gives checks as null before their calls", async () => {
    const h = await started({ script: [...CALLS_1_TO_3.slice(0, 2), TWO_QUESTIONS] });
    harnesses.push(h);
    expect(await runCommand(["continue"], h.deps)).toBe(0);
    const read = h.with({});
    expect(await runCommand(["status", "--json"], read.deps)).toBe(0);
    const json = JSON.parse(read.out());
    expect(json.checks.analysis).not.toBeNull();
    expect(json.checks.recommendations).toBeNull();
    expect(json.unresolved[0].text).toMatch(/^Q-1 open: /);
  });
});
