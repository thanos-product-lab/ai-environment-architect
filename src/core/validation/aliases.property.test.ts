import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Hash } from "../hash.js";
import type { AliasEntry, AliasTable } from "./aliases.js";
import { aliasesToIds, idsToAliases } from "./aliases.js";

// Aliases in free text (IMPL §3.2.1): a rationale or reason is stored with each alias replaced by
// what it names, and no validation event records it, so the model's exact text must stay
// recoverable through the writing call's alias table.

const hash = (c: string): Hash => `sha256:${c.repeat(64)}`;

/** A call 5 table: records with real-shaped IDs, and blocks of which some are equal. */
const table = fc
  .record({
    findings: fc.uniqueArray(fc.uuid(), { minLength: 1, maxLength: 4 }),
    decisions: fc.uniqueArray(fc.uuid(), { minLength: 0, maxLength: 3 }),
    recommendations: fc.uniqueArray(fc.uuid(), { minLength: 0, maxLength: 2 }),
    // Hashes from a small set, so identical blocks are common.
    blocks: fc.array(fc.constantFrom("1", "2", "3"), { minLength: 1, maxLength: 6 }),
  })
  .map(({ findings, decisions, recommendations, blocks }): AliasTable => {
    const records = (kind: "F" | "D" | "R", prefix: string, ids: readonly string[]) =>
      ids.map(
        (id, i): AliasEntry => ({
          alias: `${kind}-${i + 1}`,
          kind,
          target: { kind: "record", recordId: `${prefix}_${id}` },
        }),
      );
    return {
      call: "regenerate_recommendations",
      entries: [
        ...records("F", "fndr", findings),
        ...records("D", "dec", decisions),
        ...records("R", "rrev", recommendations),
        ...blocks.map(
          (c, i): AliasEntry => ({
            alias: `B-${i + 1}`,
            kind: "B",
            target: { kind: "block", blockId: `Guide/paragraph-${i + 1}`, hash: hash(c) },
          }),
        ),
      ],
    };
  });

// Words with no capitals, digits or hex letters, so they can't form an alias or a stored ID.
const word = fc.string({
  unit: fc.constantFrom("g", "h", "x", "y", " ", "-", ".", "_", "'"),
  maxLength: 6,
});

/** Text of words and the table's aliases, often joined by hyphens: `F-3-F-5`, `D-1-based`. */
const text = table.chain((t) =>
  fc
    .array(
      fc.oneof(
        word,
        fc.constantFrom(...t.entries.map((e) => e.alias)),
        fc.constantFrom(...t.entries.map((e) => e.alias)).map((alias) => `${alias}-`),
      ),
      { maxLength: 12 },
    )
    .map((pieces) => ({ table: t, text: pieces.join("") })),
);

describe("aliases in free text (IMPL §3.2.1)", () => {
  it("decoding stored text with the writing call's table gives the model's exact text", () => {
    fc.assert(
      fc.property(text, ({ table: t, text: written }) => {
        const stored = aliasesToIds(written, t);
        if (!stored.ok) throw new Error("every alias is in the table");
        expect(idsToAliases(stored.text, t)).toBe(written);
      }),
    );
  });

  it("stores each of two identical blocks as a different reference", () => {
    const t: AliasTable = {
      call: "recommend",
      entries: [1, 2].map((n) => ({
        alias: `B-${n}`,
        kind: "B",
        target: { kind: "block", blockId: `Guide/paragraph-${n}`, hash: hash("1") },
      })),
    };
    const stored = aliasesToIds("B-2 repeats B-1-style text.", t);
    expect(stored).toEqual({
      ok: true,
      text: `${hash("1")}#2 repeats ${hash("1")}#1-style text.`,
    });
    if (stored.ok) expect(idsToAliases(stored.text, t)).toBe("B-2 repeats B-1-style text.");
  });
});
