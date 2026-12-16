import { describe, expect, it } from "vitest";
import { keptReferences, snapshotNames } from "./kept-references.js";

// The paths and commands a `revise` keeps undeclared from its block (IMPL §2.8, §3.3.5; DM §11.1).

const names = snapshotNames([{ path: "src/a.ts" }, { path: "test/a.test.ts" }]);
const revise = (content: string, references: { kind: "path" | "command"; value: string }[] = []) =>
  ({ operation: "revise", content, references }) as Parameters<typeof keptReferences>[0];
const kept = (r: Parameters<typeof keptReferences>[0], block?: string) =>
  keptReferences(r, names, block).map((d) => `${d.kind} ${d.match}`);

describe("keptReferences", () => {
  it("lists a revise's undeclared paths and commands once each, in document order", () => {
    const r = revise("`src/a.ts` and `npm test`; `src/a.ts` again.");
    expect(kept(r)).toEqual(["path src/a.ts", "command npm test"]);
  });

  it("leaves out what the revise declares, by kind and value", () => {
    const r = revise("`src/a.ts` and `npm test`.", [{ kind: "path", value: "src/a.ts" }]);
    expect(kept(r)).toEqual(["command npm test"]);
  });

  it("lists nothing for an add", () => {
    const r = { ...revise("`src/a.ts`."), operation: "add" } as Parameters<
      typeof keptReferences
    >[0];
    expect(kept(r)).toEqual([]);
  });

  it("given the block's text, lists only what the block holds as a whole token", () => {
    // `test` names a snapshot directory, so it is a path that REF-001 may leave undeclared beside
    // a `test` script whether or not the block holds it; the block filter leaves it out.
    const r = revise("`src/a.ts`, `test` and `npm test`.");
    expect(kept(r)).toEqual(["path src/a.ts", "path test", "command npm test"]);
    expect(kept(r, "Sources in `src/a.ts`; `npm test:e2e` checks them.")).toEqual([
      "path src/a.ts",
    ]);
  });
});
