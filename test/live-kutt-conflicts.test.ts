import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { completedCallOne } from "../scripts/live/rebuild.js";
import { numberRecords, renderRecordSections } from "../src/core/requests/records.js";
import { currentState, unresolvedItems } from "../src/core/session/current.js";
import type { RecordOf, SessionRecord } from "../src/core/session/records.js";

// The kutt run (ses_4c7e4dc7): Q-1 asked which OIDC variable name is right, its `resolves` named
// the conflict C-1, and D-1 answered it. Calls 4 and 5 were sent C-1 as `[unresolved]`, so its
// members couldn't be support. Conflict resolution is now derived (IMPL §4.4.2, DM §6.5).

const RUN = "fixtures/live/kutt/ses_4c7e4dc7-0c9d-4e7e-addd-0a67d94bad8a";
const records = (
  JSON.parse(readFileSync(new URL(`./${RUN}/session.json`, import.meta.url), "utf8")) as {
    records: SessionRecord[];
  }
).records;

const OIDC_CONFLICT = "conf_f02a3da3-7b82-4bfe-b5e6-d8fc70f1b839";
const OIDC_QUESTION = "q_77ed29c0-fcc8-4196-8382-77220b8e95c2";

/** The records as call 4 was sent them: everything before its first revision. */
function beforeRecommend(): SessionRecord[] {
  const call = records.find(
    (r): r is RecordOf<"model_call"> => r.type === "model_call" && r.purpose === "recommend",
  );
  if (call === undefined) throw new Error("no recommend call");
  return records.filter((r) => r.seq < call.seq);
}

describe("the kutt run's OIDC conflict, replayed (IMPL §4.4.2, §3.2.6)", () => {
  it("is resolved by the decision that answered Q-1, so the review no longer lists it", () => {
    const decision = [...currentState(records).decisions.values()].find(
      (d) => d.questionId === OIDC_QUESTION,
    );
    expect(currentState(records).conflicts.get(OIDC_CONFLICT)).toMatchObject({
      status: "resolved",
      resolvingDecisionId: decision?.id,
    });
    expect(unresolvedItems(records).map((i) => i.id)).not.toContain(OIDC_CONFLICT);
  });

  it("renders in the recommend input as C-1 [resolved · D-1], beside Q-1 [answered · D-1]", () => {
    const sent = beforeRecommend();
    const callOne = completedCallOne(sent);
    if (callOne === undefined) throw new Error("call 1 didn't complete");
    const byId = new Map(sent.map((r) => [r.id, r]));
    const knownFactsSent = callOne.aliases.entries.flatMap((entry) => {
      if (entry.kind !== "F" || entry.target.kind !== "record") return [];
      const finding = byId.get(entry.target.recordId);
      return finding?.type === "finding" && "findingId" in finding ? [finding.findingId] : [];
    });
    const numbered = numberRecords(sent, { call: "recommend", knownFactsSent });
    expect(numbered.aliasOf(OIDC_CONFLICT)).toBe("C-1");
    expect(numbered.aliasOf(OIDC_QUESTION)).toBe("Q-1");
    const out = renderRecordSections(numbered, {
      records: sent,
      destination: undefined,
      withheldExcerpts: new Set(),
      removedExcerpts: new Set(),
    });
    expect(out.conflicts).toMatch(/^C-1 {2}\[resolved · D-1\] {2}members: /m);
    expect(out.questions).toMatch(/^Q-1 {2}\[answered · D-1\]/m);
  });
});
