import { describe, expect, it } from "vitest";
import { parseGuidanceBlocks } from "../core/destination/guidance-blocks.js";
import { blockLabel, Labels } from "./labels.js";

// How a block and a recommendation's target are named on screen and in the review document
// (IMPL §2.7): section path, then the block's place among the section's blocks of its type.

const bytes = new TextEncoder().encode(
  [
    "Intro before any heading.",
    "",
    "# Rules",
    "",
    "- Run the tests before pushing.",
    "- Keep commits small.",
    "",
    "Some prose.",
    "",
    "## Setup",
    "",
    "```sh",
    "pnpm install",
    "```",
    "",
  ].join("\n"),
);
const { blocks } = parseGuidanceBlocks(bytes);
const labels = new Labels(blocks, bytes);
const id = (n: number) => blocks[n]?.blockId as string;

describe("block labels (IMPL §2.7)", () => {
  it("names a block by its section path and its place among the section's blocks of its type", () => {
    expect(blocks.map((b) => blockLabel(b, blocks, bytes))).toEqual([
      "paragraph 1",
      "Rules (heading)",
      "Rules › item 1",
      "Rules › item 2",
      "Rules › paragraph 1",
      "Rules › Setup (heading)",
      "Rules › Setup › code block 1",
    ]);
  });

  it("names each kind of target, and the section a recommendation is grouped under", () => {
    const at = (n: number) => ({
      blockId: id(n),
      blockHash: blocks[n]?.hash as `sha256:${string}`,
    });
    expect(labels.target({ kind: "block", ...at(2) })).toBe("Rules › item 1");
    expect(labels.target({ kind: "after", ...at(3) })).toBe("after Rules › item 2");
    expect(labels.target({ kind: "section", ...at(5) })).toBe("at the end of Rules › Setup");
    expect(labels.target({ kind: "newSection", heading: "Testing" })).toBe("new section Testing");
    expect(labels.section({ kind: "block", ...at(2) })).toBe("Rules");
    expect(labels.section({ kind: "block", ...at(1) })).toBe("Rules");
    expect(labels.section({ kind: "after", ...at(0) })).toBe("Before the first heading");
    expect(labels.section({ kind: "newSection", heading: "Testing" })).toBe(
      "Testing (new section)",
    );
  });

  it("counts the blocks a section holds, subsections included", () => {
    expect(labels.sectionBlocks(id(1))).toHaveLength(6);
    expect(labels.sectionBlocks(id(5))).toHaveLength(2);
  });
});
