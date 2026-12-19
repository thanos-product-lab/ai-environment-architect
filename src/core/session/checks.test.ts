import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ANALYSIS_CALLS,
  checkSummary,
  latestCalls,
  RECOMMENDATION_CALLS,
  rejectedRecommendations,
} from "./checks.js";
import type { SessionRecord } from "./records.js";

// What the checks refused (IMPL §2.16), derived from the recorded live sessions.

const LIVE = fileURLToPath(new URL("../../../test/fixtures/live/", import.meta.url));
const RUNS = readdirSync(LIVE, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .flatMap((repo) =>
    readdirSync(join(LIVE, repo.name))
      .filter((run) => run.startsWith("ses_"))
      .map((run) => `${repo.name}/${run}`),
  );
const KUTT = "kutt/ses_9cb95aa2-b69c-423d-a846-20b7a535208b";

const recordsOf = (run: string): SessionRecord[] =>
  JSON.parse(readFileSync(join(LIVE, run, "session.json"), "utf8")).records;

describe("the check summary (IMPL §2.16)", () => {
  it("gives kutt round 2's analysis and recommendation counts, by rule", () => {
    const records = recordsOf(KUTT);
    expect(checkSummary(records, ANALYSIS_CALLS)).toEqual({
      unit: "items",
      proposed: 48,
      proposedUnknown: 0,
      accepted: 33,
      relabelled: 2,
      rejected: 15,
      otherRejected: 0,
      byRule: [
        { rule: "SUP-001", count: 10 },
        { rule: "SUP-003", count: 4 },
        { rule: "SUP-002", count: 1 },
      ],
      unusableResponses: 0,
    });
    // Call 4 proposed 10 items: 7 recommendations and 3 held-back topics, counted apart.
    expect(checkSummary(records, RECOMMENDATION_CALLS)).toEqual({
      unit: "recommendations",
      proposed: 7,
      proposedUnknown: 0,
      accepted: 4,
      relabelled: 0,
      rejected: 3,
      otherRejected: 0,
      byRule: [
        { rule: "REF-001", count: 1 },
        { rule: "REF-004", count: 1 },
        { rule: "REF-005", count: 1 },
      ],
      unusableResponses: 0,
    });
  });

  it.each(RUNS)("%s: proposed is accepted plus rejected, for both summaries", (run) => {
    const records = recordsOf(run);
    for (const purposes of [ANALYSIS_CALLS, RECOMMENDATION_CALLS]) {
      const s = checkSummary(records, purposes);
      if (s === undefined) continue;
      expect(s.accepted + s.rejected).toBe(s.proposed);
      expect(s.byRule.reduce((n, r) => n + r.count, 0)).toBe(s.rejected + s.otherRejected);
    }
  });

  it("orders rules by count, then by rule ID bytewise", () => {
    const records = recordsOf(KUTT);
    // Two more REF-005 rejections from the recommend call, so it leads.
    const failed = records.find(
      (r) =>
        r.type === "recommendation_revision" && "rejectedBy" in r && r.rejectedBy[0] === "REF-005",
    ) as SessionRecord;
    const more = [1, 2].map((n) => ({ ...failed, id: `${failed.id}-${n}`, itemKey: `r${90 + n}` }));
    const summary = checkSummary([...records, ...more] as SessionRecord[], RECOMMENDATION_CALLS);
    expect(summary?.byRule.map((r) => r.rule)).toEqual(["REF-005", "REF-001", "REF-004"]);
  });

  it("counts calls 4 and 5's other rejected items apart from the recommendations", () => {
    const records = recordsOf(KUTT);
    const call = latestCalls(records).find(
      (c) => c.purpose === "recommend" && c.state === "completed",
    );
    if (call === undefined) throw new Error("no completed call 4");
    const heldBack = {
      type: "failed_item",
      id: "fitem_held",
      seq: 10_000,
      createdAt: call.createdAt,
      collection: "heldBack",
      status: "failed_validation",
      producedBy: call.modelCallId,
      itemKey: "heldBack/0",
      rejectedBy: ["HELD-001"],
      proposed: {},
    };
    const summary = checkSummary([...records, heldBack] as SessionRecord[], RECOMMENDATION_CALLS);
    expect(summary).toMatchObject({ proposed: 7, accepted: 4, rejected: 3, otherRejected: 1 });
    expect(summary?.byRule.map((r) => r.rule)).toContain("HELD-001");
  });

  it("is undefined before any call of its purposes completed", () => {
    const records = recordsOf(KUTT).filter(
      (r) => !(r.type === "model_call" && RECOMMENDATION_CALLS.includes(r.purpose)),
    );
    expect(checkSummary(records, RECOMMENDATION_CALLS)).toBeUndefined();
  });

  it("counts a response that failed the schema, and nothing from it", () => {
    const records = recordsOf(KUTT);
    const last = latestCalls(records).find(
      (c) => c.purpose === "recommend" && c.state === "failed",
    );
    if (last === undefined || !("validationEvents" in last)) throw new Error("no failed call");
    const schemaFailed = {
      ...last,
      seq: 10_000,
      validationEvents: [
        {
          itemKey: "$response",
          stage: "schema",
          rule: "SCHEMA",
          outcome: "rejected",
          detail: "(root): required",
        },
      ],
    };
    const summary = checkSummary(
      [...records, schemaFailed] as SessionRecord[],
      RECOMMENDATION_CALLS,
    );
    expect(summary).toMatchObject({ proposed: 7, accepted: 4, rejected: 3, unusableResponses: 1 });
  });
});

describe("rejected recommendations (IMPL §2.16)", () => {
  it("lists kutt round 2's three, in seq order, each with its rejecting event's detail", () => {
    const rejected = rejectedRecommendations(recordsOf(KUTT));
    expect(rejected.map((r) => [r.record.itemKey, r.rule, r.detail])).toEqual([
      ["r5", "REF-005", "an identifier not in the support"],
      ["r6", "REF-004", "no evidence of F-11 holds the reference"],
      ["r7", "REF-001", 'a path or command in the content is not declared: path "Node.js"'],
    ]);
  });

  it.each(RUNS)("%s: every rejected recommendation has its event", (run) => {
    for (const r of rejectedRecommendations(recordsOf(run))) expect(r.detail).toBeDefined();
  });
});
