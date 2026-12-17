import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  type CallReplay,
  changedItems,
  type DownstreamNote,
  downstreamNotes,
  type LoadedRun,
  loadRun,
  parseItemFrames,
  ReplayError,
  renderReport,
  replayCall,
  replayRun,
  summarise,
} from "../scripts/live/replay.js";
import { main, parseRange } from "../scripts/live-replay.js";
import { ALGORITHM_VERSION } from "../src/core/context/tiers.js";
import type { RecordOf, SessionRecord } from "../src/core/session/records.js";
import type { ValidationEvent } from "../src/core/validation/pipeline.js";
import { VALIDATOR_VERSION } from "../src/core/validation/pipeline.js";

// Saved live runs replay through the current validator, offline (IMPL §3.8.1): calls 1–2 from
// their retained requests and the session's records, calls 3–5 from the records alone. No
// repository, network or API is used.

const run = (path: string) => fileURLToPath(new URL(`./fixtures/live/${path}/`, import.meta.url));
const OFETCH = run("ofetch/ses_dd088742-387c-4d19-9a1b-a905eff40db9");
const KUTT = run("kutt/ses_4c7e4dc7-0c9d-4e7e-addd-0a67d94bad8a");
const CLAUDE_CODE_ACTION = run("claude-code-action/ses_fa6c4629-466a-4829-af36-65c6ee074510");
const KUTT_ROUND_2 = run("kutt/ses_9cb95aa2-b69c-423d-a846-20b7a535208b");

const pick = (events: readonly { itemKey: string; rule: string; outcome: string }[]) =>
  events.map(({ itemKey, rule, outcome }) => ({ itemKey, rule, outcome }));

/** The run's replayed calls; a call that didn't complete is reported, not replayed. */
const replayed = (dir: string, first: number, last: number): CallReplay[] =>
  replayRun(dir, { first, last }).calls.flatMap((call) => {
    if (call.kind === "replayed") return [call];
    if (call.code === "not_replayable") return [];
    throw new Error(`${call.purpose}: ${call.code}: ${call.reason}`);
  });

type Event = ValidationEvent;
const event = (itemKey: string, rule: string, detail: string): Event => ({
  itemKey,
  stage: "item",
  rule,
  outcome: "rejected",
  detail,
});

const SUP_R01 = "added a citation of each unanchored token's only occurrence in a cited item";
const SUP_001 = "inline code not in a cited excerpt or the file list";
type Ranges = readonly { item: string; lines: string }[];
/** SUP-R01's event: the citations before, and the line each added citation names. */
const anchored = (itemKey: string, before: Ranges, ...added: Ranges): Event => ({
  itemKey,
  stage: "item",
  rule: "SUP-R01",
  outcome: "corrected",
  detail: SUP_R01,
  original: { originalCitations: before, correctedCitations: [...before, ...added] },
});

/**
 * A recorded outcome the current validator gives differently, listed deliberately with its cause
 * (M6 live-run protocol, step 5): each recorded event in `from` becomes the replayed event at the
 * same place in `to`, or is gone when `to` is `null`.
 */
interface Difference {
  readonly seq: number;
  readonly cause: string;
  readonly events: readonly { readonly from: Event; readonly to: Event | null }[];
}

/** The recorded events with the listed differences applied: the stored expected result. */
function expected(recorded: readonly ValidationEvent[], differences: readonly Difference[]) {
  const same = (a: ValidationEvent, b: Event) =>
    a.itemKey === b.itemKey &&
    a.rule === b.rule &&
    a.outcome === b.outcome &&
    a.detail === b.detail;
  return recorded.flatMap((e) => {
    const listed = differences.flatMap((d) => d.events).find((d) => same(e, d.from));
    if (listed === undefined) return [e];
    return listed.to === null ? [] : [listed.to];
  });
}

describe("replaying every completed call of every committed run (IMPL §3.8.1)", () => {
  // Calls recorded under an older validator, which can't run again, are compared under the
  // current one against their stored expected result: the recorded events, with the differences
  // listed here. Calls 1–2 of all three runs reproduce exactly; only two calls 4 differ.
  const RUNS: readonly {
    name: string;
    dir: string;
    calls: number;
    differences: readonly Difference[];
    /** Call 2's notes on the listed call-1 changes: what it was sent, not simulated. */
    notes: readonly DownstreamNote[];
  }[] = [
    {
      name: "ofetch",
      dir: OFETCH,
      calls: 4,
      notes: [
        { key: "f1", kind: "not_sent" },
        { key: "f5", kind: "not_sent" },
        { key: "f6", kind: "not_sent" },
        { key: "f16", kind: "not_sent" },
      ],
      differences: [
        {
          seq: 18,
          cause:
            "SUP-R01 adds a citation of each token's only occurrence in a cited item (validate/0.30.0)",
          events: [
            {
              from: event("f16", "SUP-001", SUP_001),
              to: anchored(
                "f16",
                [
                  { item: "T5-006", lines: "31-34" },
                  { item: "T5-007", lines: "101-110" },
                ],
                { item: "T5-007", lines: "85-85" },
              ),
            },
          ],
        },
        {
          seq: 18,
          cause: "SUP-003 doesn't count a quantifier in a hyphenated compound (validate/0.25.0)",
          events: [
            {
              from: event(
                "f5",
                "SUP-003",
                'universal quantifier "only" from code observations only',
              ),
              to: null,
            },
          ],
        },
        {
          seq: 18,
          cause:
            "SUP-003 doesn't count only before inline code naming a whole cited list (validate/0.26.0)",
          events: [
            {
              from: event(
                "f1",
                "SUP-003",
                'universal quantifier "only" from code observations only',
              ),
              to: null,
            },
            {
              from: event(
                "f6",
                "SUP-003",
                'universal quantifier "only" from code observations only',
              ),
              to: null,
            },
          ],
        },
        {
          seq: 99,
          cause: "references/1.3.0 finds a snapshot file named in inline code (IMPL v0.70)",
          events: [
            {
              from: event("r1", "REF-001", "a declared reference is not in the content"),
              to: null,
            },
            {
              from: event("r2", "REF-001", "a declared reference is not in the content"),
              to: null,
            },
            {
              from: event("r3", "REF-001", "a path or command in the content is not declared"),
              to: null,
            },
          ],
        },
      ],
    },
    {
      name: "kutt",
      dir: KUTT,
      calls: 5,
      notes: [
        { key: "f2", kind: "not_sent" },
        { key: "f3", kind: "not_sent" },
        { key: "f11", kind: "not_sent" },
        { key: "f13", kind: "not_sent" },
        { key: "f23", kind: "not_sent" },
      ],
      differences: [
        {
          seq: 14,
          cause: "SUP-001 accepts a token equal to the file name of a cited item (validate/0.31.0)",
          events: [{ from: event("f2", "SUP-001", SUP_001), to: null }],
        },
        {
          seq: 14,
          cause:
            "SUP-R01 adds a citation of each token's only occurrence in a cited item (validate/0.30.0)",
          events: [
            {
              from: event("f3", "SUP-001", SUP_001),
              to: anchored(
                "f3",
                [
                  { item: "T5-025", lines: "362-363" },
                  { item: "T5-004", lines: "239-239" },
                  { item: "T5-025", lines: "576-578" },
                ],
                { item: "T5-025", lines: "361-361" },
              ),
            },
            {
              from: event("f23", "SUP-001", SUP_001),
              to: anchored(
                "f23",
                [
                  { item: "T5-020", lines: "11-14" },
                  { item: "T5-020", lines: "58-61" },
                  { item: "T5-022", lines: "84-90" },
                ],
                { item: "T5-020", lines: "33-33" },
              ),
            },
          ],
        },
        {
          seq: 14,
          cause: "SUP-004 reads its own directive use … to (validate/0.28.0)",
          events: [
            {
              from: event(
                "f13",
                "SUP-004",
                "no documentation or existing guidance citation with directive language",
              ),
              to: null,
            },
          ],
        },
        {
          seq: 14,
          cause:
            "SUP-003 reads every with a number and a unit of time as a period (validate/0.25.0)",
          events: [
            {
              from: event(
                "f11",
                "SUP-003",
                'universal quantifier "every" from code observations only',
              ),
              to: null,
            },
          ],
        },
        {
          seq: 103,
          cause: "REF-001 and REF-003 details name the value (IMPL v0.75)",
          events: [
            {
              from: event(
                "r1",
                "REF-003",
                "a command that is not a known command, in a documentation or guidance excerpt, or stated by its decision",
              ),
              to: event(
                "r1",
                "REF-003",
                'the command "npm start" is not a known command of its finding, in a documentation or guidance excerpt of it, or stated by its decision',
              ),
            },
            {
              from: event("r2", "REF-001", "a path or command in the content is not declared"),
              to: event(
                "r2",
                "REF-001",
                'a path or command in the content is not declared: path "Node.js"',
              ),
            },
          ],
        },
      ],
    },
    {
      name: "claude-code-action",
      dir: CLAUDE_CODE_ACTION,
      calls: 5,
      notes: [
        { key: "f3", kind: "not_sent" },
        { key: "f4", kind: "not_sent" },
        { key: "f15", kind: "not_sent" },
        { key: "f20", kind: "not_sent" },
        { key: "c2", kind: "not_sent" },
      ],
      differences: [
        {
          seq: 39,
          cause:
            "SUP-001 accepts a token equal to the path or file name of a cited item, so f4, f15 and f20 pass, and so does c2, whose member f20 now survives (validate/0.31.0)",
          events: [
            { from: event("f4", "SUP-001", SUP_001), to: null },
            { from: event("f15", "SUP-001", SUP_001), to: null },
            { from: event("f20", "SUP-001", SUP_001), to: null },
            {
              from: {
                itemKey: "c2",
                stage: "cross_item",
                rule: "CONF-001",
                outcome: "rejected",
                detail: "fewer than two member findings survived",
              },
              to: null,
            },
          ],
        },
        {
          seq: 39,
          cause: "SUP-004 reads its own directive keep (validate/0.28.0)",
          events: [
            {
              from: event(
                "f3",
                "SUP-004",
                "no documentation or existing guidance citation with directive language",
              ),
              to: null,
            },
          ],
        },
        {
          seq: 139,
          cause:
            "references/1.4.0 reads `claude-execution-output.json` as an identifier, and references/1.5.0 reads `/tmp/claude-execution-output.json` as an outside path, which F-22's excerpt holds (validate/0.33.0)",
          events: [
            {
              from: event(
                "r4",
                "REF-001",
                'a path or command in the content is not declared: path "claude-execution-output.json"',
              ),
              to: null,
            },
          ],
        },
        {
          seq: 100,
          cause:
            "SUP-003 doesn't count a quantifier quoted from a cited excerpt, so f2 passes and the revision it replaces F-34 with does too (validate/0.25.0)",
          events: [
            {
              from: event(
                "f2",
                "SUP-003",
                'universal quantifier "only" from code observations only',
              ),
              to: null,
            },
            {
              from: {
                ...event(
                  "revisions/2",
                  "REV-001",
                  "the replacement for F-34 did not pass validation",
                ),
                stage: "cross_item",
              },
              to: null,
            },
          ],
        },
      ],
    },
    {
      // Calibration round 2, through the CLI and under the current validator: nothing differs.
      name: "kutt round 2",
      dir: KUTT_ROUND_2,
      calls: 4,
      notes: [],
      differences: [],
    },
  ];

  it("runs under validate/0.34.0", () => {
    expect(VALIDATOR_VERSION).toBe("validate/0.34.0");
  });

  for (const { name, dir, calls: count, differences, notes } of RUNS)
    describe(name, () => {
      const calls = replayed(dir, 1, 5);

      it(`replays every completed call, ${count} of them, under the current validator`, () => {
        expect(calls).toHaveLength(count);
        for (const call of calls) expect(call.replayed.validatorVersion).toBe(VALIDATOR_VERSION);
        for (const difference of differences)
          expect(calls.map((c) => c.seq)).toContain(difference.seq);
      });

      it("gives the recorded events, detail and corrections included, with the listed differences", () => {
        for (const call of calls) {
          const listed = differences.filter((d) => d.seq === call.seq);
          expect(call.replayed.events, `${call.purpose} ${call.seq}`).toEqual(
            expected(call.recorded.events, listed),
          );
        }
      });

      it("gives the recorded counts and corrected-citation rate where no outcome differs", () => {
        for (const call of calls) {
          const outcomeDiffers = (e: Difference["events"][number]) =>
            e.to === null || e.to.rule !== e.from.rule || e.to.outcome !== e.from.outcome;
          if (differences.some((d) => d.seq === call.seq && d.events.some(outcomeDiffers)))
            continue;
          expect(call.replayed.counts, call.purpose).toEqual(call.recorded.counts);
          expect(call.replayed.correctedCitationRate, call.purpose).toEqual(
            call.recorded.correctedCitationRate,
          );
          expect(call.changes, call.purpose).toEqual([]);
        }
      });

      it("reports each listed outcome change, with a finding's citations", () => {
        for (const call of calls) {
          // The changes the listed differences imply, in response order.
          const listed = differences.filter((d) => d.seq === call.seq);
          const implied = changedItems(
            call.recorded.events,
            expected(call.recorded.events, listed),
            call.response,
          );
          expect(
            call.changes.map((c) => [c.key, c.before, c.after]),
            `${call.purpose} ${call.seq}`,
          ).toEqual(implied.map((c) => [c.key, c.before, c.after]));
          for (const change of call.changes.filter((c) => c.collection === "findings"))
            expect(change.citations.length, change.key).toBeGreaterThan(0);
        }
      });

      it("gives call 2's notes on the listed call-1 changes, and none elsewhere", () => {
        for (const call of calls)
          expect(call.notes, call.purpose).toEqual(
            call.purpose === "analyse_expansion" ? notes : [],
          );
      });
    });

  it("reports the kutt run's failed call 5 as not replayed", () => {
    const failed = replayRun(KUTT, { first: 5, last: 5 }).calls.filter(
      (c) => c.kind !== "replayed",
    );
    expect(failed).toEqual([
      {
        kind: "not_replayed",
        purpose: "regenerate_recommendations",
        seq: 116,
        code: "not_replayable",
        reason: "the call failed",
      },
    ]);
  });

  it("reports the kutt round 2 run's failed first call 4 as not replayed", () => {
    const failed = replayRun(KUTT_ROUND_2, { first: 4, last: 4 }).calls.filter(
      (c) => c.kind !== "replayed",
    );
    expect(failed).toEqual([
      {
        kind: "not_replayed",
        purpose: "recommend",
        seq: 117,
        code: "not_replayable",
        reason: "the call failed",
      },
    ]);
  });

  it("gives the kutt round 2 run's SUP-001 rejections in calls 1–2: 10 of 48", () => {
    const calls = replayed(KUTT_ROUND_2, 1, 2);
    const sum = (f: (c: CallReplay) => number) => calls.reduce((n, c) => n + f(c), 0);
    expect(sum((c) => c.replayed.counts.rejectedByRule["SUP-001"] ?? 0)).toBe(10);
    const proposed = (c: CallReplay) =>
      c.replayed.counts.proposed.state === "known" ? c.replayed.counts.proposed.value : Number.NaN;
    expect(sum(proposed)).toBe(48);
  });

  it("gives the claude-code-action run's recorded rejections by rule", () => {
    const [one, two] = replayed(CLAUDE_CODE_ACTION, 1, 2);
    expect(one?.recorded.counts.rejectedByRule).toEqual({
      "CONF-001": 1,
      "SUP-001": 12,
      "SUP-004": 1,
    });
    expect(one?.replayed.counts.rejectedByRule).toEqual({ "SUP-001": 9 });
    expect(one?.replayed.counts.relabelled).toBe(4);
    expect(two?.recorded.counts.rejectedByRule).toEqual({ "REV-001": 1, "SUP-003": 1 });
    expect(two?.replayed.counts.rejectedByRule).toEqual({});
  });

  it("reproduces the kutt run's CIT-R01 correction of f3", () => {
    const [one] = replayed(KUTT, 1, 1);
    expect(one?.replayed.events.find((e) => e.rule === "CIT-R01")).toEqual({
      itemKey: "f3/citations/0",
      stage: "item",
      rule: "CIT-R01",
      outcome: "corrected",
      detail: "range corrected to the quote's only occurrence",
      original: { correctedLines: "362-363", originalLines: "360-362" },
    });
  });

  it("sums the counts by rule across runs", () => {
    const summary = summarise(
      [CLAUDE_CODE_ACTION, KUTT, OFETCH].map((d) => replayRun(d, { first: 1, last: 2 })),
    );
    const sup001 = summary.find((row) => row.rule === "SUP-001");
    expect(sup001).toEqual({ rule: "SUP-001", outcome: "rejected", recorded: 36, replayed: 29 });
  });
});

describe("parsing and checking what a call was sent (IMPL §3.8.1)", () => {
  const cca = loadRun(CLAUDE_CODE_ACTION);
  const entry = (purpose: string) => {
    const found = cca.manifest.calls.find((c) => c.purpose === purpose && c.state === "completed");
    if (found === undefined) throw new Error(purpose);
    return found;
  };
  /** The run with one call's user content changed. */
  const tampered = (purpose: string, change: (text: string) => string): LoadedRun => ({
    ...cca,
    read: (file) => {
      const body = cca.read(file) as { messages: { content: string | { text: string }[] }[] };
      if (file !== entry(purpose).request) return body;
      const message = body.messages[0];
      const text =
        typeof message?.content === "string"
          ? message.content
          : (message?.content ?? []).map((p) => p.text).join("");
      return { ...body, messages: [{ ...message, content: change(text) }] };
    },
  });
  const code = (f: () => unknown) => {
    try {
      f();
    } catch (error) {
      if (error instanceof ReplayError) return error.code;
      throw error;
    }
    return "none";
  };

  it("reverses the delimiter escape in content lines and headers", () => {
    const text =
      '<<<ITEM id=T1-001 path="a>>\\>b.md" hash="sha256:00"\n' +
      '        tier=1 reason="tier1:agent-config" excerpt=true\n' +
      '        included="2-3" totalLines=4>>>\n' +
      "CONTENT\n" +
      " …\n" +
      "   2 | x <<\\<y\n" +
      "   3 |\n" +
      " …\n" +
      "<<<END T1-001>>>\n";
    const [item] = parseItemFrames(text);
    expect(item).toMatchObject({
      id: "T1-001",
      path: "a>>>b.md",
      reason: "tier1:agent-config",
      excerpt: true,
      included: [{ first: 2, last: 3 }],
      totalLines: 4,
    });
    expect(item?.lines.get(2)).toBe("x <<<y");
    expect(item?.lines.get(3)).toBe("");
  });

  it("reads an outline-only item, whose one gap line stands for the whole content", () => {
    const text =
      '<<<ITEM id=T5-001 path="a.ts" hash="sha256:00"\n' +
      '        tier=5 reason="tier5:rank1" excerpt=true\n' +
      '        included="" totalLines=40>>>\n' +
      "OUTLINE\n" +
      "   1 function a (omitted)\n" +
      "CONTENT\n" +
      " …\n" +
      "<<<END T5-001>>>\n";
    const [item] = parseItemFrames(text);
    expect(item).toMatchObject({ id: "T5-001", excerpt: true, included: [], totalLines: 40 });
    expect(item?.lines.size).toBe(0);
  });

  it("refuses a frame that doesn't render back to what was read", () => {
    const text =
      '<<<ITEM id=T1-001 path="a.md" hash="sha256:00"\n' +
      '        tier=1 reason="r" excerpt=false\n' +
      '        included="1" totalLines=1>>>\n' +
      "CONTENT\n" +
      "  1 | x\n" +
      "<<<END T1-001>>>\n";
    expect(code(() => parseItemFrames(text))).toBe("item_frame_unreadable");
  });

  it("refuses a context that doesn't hash to the manifest's contextHash", () => {
    const run = tampered("analyse", (t) => t.replace("CONTENT\n", "CONTENT\n\n"));
    expect(code(() => replayCall(run, entry("analyse")))).toBe("context_hash_mismatch");
    const two = tampered("analyse_expansion", (t) => `${t.slice(0, 40)}x${t.slice(41)}`);
    expect(code(() => replayCall(two, entry("analyse_expansion")))).toBe("context_hash_mismatch");
  });

  it("refuses items that differ from the manifest's", () => {
    const run: LoadedRun = {
      ...cca,
      records: cca.records.map((r) =>
        r.type === "model_call" && r.purpose === "analyse" && r.state === "started"
          ? {
              ...r,
              inputManifest: {
                ...r.inputManifest,
                items: r.inputManifest.items.map((item, i) =>
                  i === 3 ? { ...item, includedLines: "1-2" } : item,
                ),
              },
            }
          : r,
      ),
    };
    expect(code(() => replayCall(run, entry("analyse")))).toBe("item_mismatch");
  });

  it("refuses E items that differ from the expansion round's", () => {
    const run: LoadedRun = {
      ...cca,
      records: cca.records.map((r) =>
        r.type === "expansion_round"
          ? {
              ...r,
              requests: r.requests.map((q, i) =>
                i === 0 && "items" in q
                  ? { ...q, items: q.items.map((item) => ({ ...item, bytes: item.bytes + 1 })) }
                  : q,
              ),
            }
          : r,
      ),
    } as LoadedRun;
    expect(code(() => replayCall(run, entry("analyse_expansion")))).toBe("expansion_item_mismatch");
  });

  it("refuses a recorded alias table the rebuild doesn't give", () => {
    const run: LoadedRun = {
      ...cca,
      records: cca.records.map((r) =>
        r.type === "model_call" && r.purpose === "analyse_expansion" && r.state === "started"
          ? {
              ...r,
              aliases: {
                ...r.aliases,
                entries: r.aliases.entries.filter((e) => e.alias !== "C-1"),
              },
            }
          : r,
      ),
    };
    expect(code(() => replayCall(run, entry("analyse_expansion")))).toBe("alias_table_mismatch");
  });

  it("refuses a manifest whose tiers the rebuilt membership doesn't reproduce", () => {
    const run: LoadedRun = {
      ...cca,
      records: cca.records.map((r) =>
        r.type === "model_call" && r.purpose === "analyse" && r.state === "started"
          ? {
              ...r,
              inputManifest: {
                ...r.inputManifest,
                // README.md is tier 2 by the path rules alone.
                skipped: [
                  ...r.inputManifest.skipped,
                  { path: "README.md", reason: "tier3:cap-reached" },
                ],
              },
            }
          : r,
      ),
    };
    expect(code(() => replayCall(run, entry("analyse")))).toBe("tier_mismatch");
  });

  it("refuses an E item of a listed-only file the manifest doesn't place", () => {
    const round = cca.records.find(
      (r): r is RecordOf<"expansion_round"> => r.type === "expansion_round",
    );
    const callOne = cca.records.find(
      (r): r is RecordOf<"model_call"> =>
        r.type === "model_call" && r.purpose === "analyse" && r.state === "started",
    );
    const placed = new Set(
      [...(callOne?.inputManifest.items ?? []), ...(callOne?.inputManifest.skipped ?? [])].map(
        (e) => ("path" in e ? e.path : undefined),
      ),
    );
    // An E item the manifest doesn't place, such as `.github/egress-firewall.yaml`.
    const path = round?.requests
      .flatMap((q) => ("items" in q ? q.items : []))
      .flatMap((item) => ("path" in item ? [item.path] : []))
      .find((p) => !placed.has(p));
    expect(path).toBeDefined();
    const run: LoadedRun = {
      ...cca,
      records: cca.records.map((r) =>
        r.type === "snapshot"
          ? {
              ...r,
              files: r.files.map((f) =>
                f.path === path && f.status === "read"
                  ? { ...f, status: "listed_only", reason: "too_large" }
                  : f,
              ),
            }
          : r,
      ),
    } as LoadedRun;
    expect(code(() => replayCall(run, entry("analyse_expansion")))).toBe("tier_unplaceable");
  });
});

describe("outcome changes and their effect on call 2 (IMPL §3.8.1)", () => {
  const cca = loadRun(CLAUDE_CODE_ACTION);
  const [one, two] = replayed(CLAUDE_CODE_ACTION, 1, 2);
  if (one === undefined || two === undefined) throw new Error("no calls");

  // As if a changed rule accepted f20, and rejected c1, the conflict call 2 was sent as C-1.
  const events: ValidationEvent[] = [
    ...one.recorded.events.filter((e) => e.itemKey !== "f20" && e.itemKey !== "c2"),
    { itemKey: "c1", stage: "cross_item", rule: "CONF-001", outcome: "rejected", detail: "x" },
  ];
  const changes = changedItems(one.recorded.events, events, one.response);

  it("names each item whose outcome changed, with its rules before and after and its statement", () => {
    expect(changes.find((c) => c.key === "f20")?.citations.length).toBeGreaterThan(0);
    expect(changes.find((c) => c.key === "f20")?.citations[0]).toMatch(/^[TE]\d?-\d+ \d+-\d+: "/);
    expect(changes.map((c) => [c.key, c.before, c.after])).toEqual([
      ["f20", ["SUP-001 rejected"], []],
      ["c1", [], ["CONF-001 rejected"]],
      ["c2", ["CONF-001 rejected"], []],
    ]);
    expect(changes[0]?.statement).toMatch(/^`base-action\/CLAUDE.md` lists integration tests/);
    expect(changes[1]?.statement).toMatch(/^`base-action\/CLAUDE.md` says execution logs go to/);
  });

  it("notes what call 2 was never sent, and the call-2 items that refer to a changed record", () => {
    const notes = downstreamNotes(cca, { ...one, changes }, two);
    expect(notes).toEqual([
      { key: "f20", kind: "not_sent" },
      { key: "c1", kind: "referred", alias: "C-1", items: [] },
      { key: "c2", kind: "not_sent" },
    ]);
  });

  it("treats a dropped citation as a sub-item: its finding was still sent to call 2", () => {
    // As if call 1's f6, sent to call 2, had lost a citation to CIT-009, which a change restores.
    const dropped: ValidationEvent = {
      itemKey: "f6/citations/1",
      stage: "item",
      rule: "CIT-009",
      outcome: "rejected",
      detail: "x",
    };
    const change = changedItems(
      [...one.recorded.events, dropped],
      one.recorded.events,
      one.response,
    );
    expect(change.map((c) => [c.key, c.before, c.after, c.rejectedBefore])).toEqual([
      ["f6", ["CIT-009 rejected"], [], false],
    ]);
    const [note] = downstreamNotes(cca, { ...one, changes: change }, two);
    expect(note).toMatchObject({ key: "f6", kind: "referred" });
  });

  it("lists the call-2 items that name a changed record's alias", () => {
    const gaps = changedItems(
      one.recorded.events,
      [
        ...one.recorded.events.filter((e) => e.itemKey !== "g4"),
        { itemKey: "g4", stage: "item", rule: "GAP-001", outcome: "rejected", detail: "x" },
      ],
      one.response,
    );
    const notes = downstreamNotes(cca, { ...one, changes: gaps }, two);
    expect(notes).toEqual([{ key: "g4", kind: "referred", alias: "F-35", items: ["revisions/3"] }]);
  });
});

describe("the kutt run's calls 3–5 (IMPL §3.8.1)", () => {
  it("replay though call 1's context was selected by an older algorithm", () => {
    const records = (
      JSON.parse(readFileSync(`${KUTT}session.json`, "utf8")) as { records: SessionRecord[] }
    ).records;
    const callOne = records.find(
      (r): r is RecordOf<"model_call"> => r.type === "model_call" && r.purpose === "analyse",
    );
    expect(callOne?.inputManifest.algorithmVersion).not.toBe(ALGORITHM_VERSION);
    const replays = replayed(KUTT, 3, 5);
    expect(replays.map((r) => [r.seq, r.purpose, r.status])).toEqual([
      [85, "generate_questions", "validated"],
      [103, "recommend", "validated"],
      [119, "regenerate_recommendations", "validated"],
    ]);
    expect(pick(replays[1]?.replayed.events ?? [])).toEqual([
      { itemKey: "r1", rule: "REF-003", outcome: "rejected" },
      { itemKey: "r2", rule: "REF-001", outcome: "rejected" },
      { itemKey: "r3", rule: "REC-006", outcome: "rejected" },
    ]);
  });
});

describe("the live-replay report (IMPL §3.8.1)", () => {
  it("shows ofetch's r1–r3, rejected under references/1.2.0 and accepted since 1.3.0", () => {
    const run = replayRun(OFETCH, { first: 4, last: 4 });
    const [call] = run.calls;
    expect(
      call?.kind === "replayed" ? call.changes.map((c) => [c.key, c.before, c.after]) : [],
    ).toEqual([
      ["r1", ["REF-001 rejected"], []],
      ["r2", ["REF-001 rejected"], []],
      ["r3", ["REF-001 rejected"], []],
    ]);
    const report = renderReport([run]);
    expect(report).toContain("detector:  recorded references/1.2.0, replayed references/1.5.0");
    expect(report).toContain("REF-001 rejected             recorded   3  replayed   0  *");
    expect(report).toContain("    r1: REF-001 rejected → accepted");
    expect(report).toContain("Summary across 1 run");
  });

  it("exits 2 on bad usage, and 0 when every call rebuilds", () => {
    const quiet = { write: () => true };
    const out = process.stdout.write;
    const err = process.stderr.write;
    process.stdout.write = quiet.write as typeof process.stdout.write;
    process.stderr.write = quiet.write as typeof process.stderr.write;
    try {
      expect(main([])).toBe(2);
      expect(main(["--calls", "6", CLAUDE_CODE_ACTION])).toBe(2);
      expect(main(["--calls", "1-2", CLAUDE_CODE_ACTION])).toBe(0);
    } finally {
      process.stdout.write = out;
      process.stderr.write = err;
    }
  });

  it("reads a call range", () => {
    expect(parseRange("1-2")).toEqual({ first: 1, last: 2 });
    expect(parseRange("4")).toEqual({ first: 4, last: 4 });
    expect(parseRange("2-1")).toBeUndefined();
    expect(parseRange("0-6")).toBeUndefined();
  });
});
