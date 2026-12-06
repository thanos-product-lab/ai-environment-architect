import { describe, expect, it } from "vitest";
import { wrap } from "./findings.js";

// The findings overview's layout (IMPL §2.5); its content is tested through `continue` and
// `answer` in commands.test.ts and answer.test.ts.

describe("wrapping an overview line (IMPL §2.5)", () => {
  it("keeps a line within the width, indenting the lines after the first", () => {
    const lines = wrap("  ● ", "word ".repeat(30).trim(), 40);
    expect(lines.every((l) => l.length <= 40)).toBe(true);
    expect(lines[0]?.startsWith("  ● word")).toBe(true);
    expect(lines[1]?.startsWith("    word")).toBe(true);
  });

  it("leaves a single long word on its own line rather than cutting it", () => {
    const long = "a".repeat(60);
    expect(wrap("  ● ", `x ${long}`, 40)).toEqual(["  ● x", `    ${long}`]);
  });
});
