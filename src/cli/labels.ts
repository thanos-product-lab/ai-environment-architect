import type { GuidanceBlock } from "../core/destination/guidance-blocks.js";
import type { Revised } from "../core/session/log.js";

// How blocks and targets are named on screen and in the review document (IMPL §2.7, §2.8): a
// block by its section path and its place among the section's blocks of its type
// (`Rules › item 1`), a heading by its section path (`Rules (heading)`), and a recommendation's
// target by where it acts (`after Rules › item 1`, `new section Testing`).

type Target = Revised<"recommendation_revision">["target"];

const TYPE_WORD: Readonly<Record<GuidanceBlock["type"], string>> = {
  heading: "heading",
  paragraph: "paragraph",
  list_item: "item",
  code_block: "code block",
  other: "block",
};

const decoder = new TextDecoder();

/** A block's own text: its source bytes, as written. */
export function blockText(block: GuidanceBlock, bytes: Uint8Array): string {
  return decoder.decode(bytes.subarray(block.sourceSpan.start, block.sourceSpan.end));
}

/** A heading's text, without its markers: `## Setup ##` and a setext heading both give `Setup`. */
export function headingText(block: GuidanceBlock, bytes: Uint8Array): string {
  const first = blockText(block, bytes).split(/\r\n|\r|\n/)[0] ?? "";
  return first
    .replace(/^ {0,3}#{1,6}(?:\s+|$)/, "")
    .replace(/\s+#+\s*$/, "")
    .trim();
}

/** The section a block belongs to; for a heading, the section it opens. */
export function sectionPath(block: GuidanceBlock, bytes: Uint8Array): readonly string[] {
  return block.type === "heading"
    ? [...block.headingPath, headingText(block, bytes)]
    : block.headingPath;
}

const samePath = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((part, i) => part === b[i]);

export function blockLabel(
  block: GuidanceBlock,
  blocks: readonly GuidanceBlock[],
  bytes: Uint8Array,
): string {
  if (block.type === "heading") return `${sectionPath(block, bytes).join(" › ")} (heading)`;
  const index = blocks.indexOf(block);
  const place = blocks
    .slice(0, index + 1)
    .filter((b) => b.type === block.type && samePath(b.headingPath, block.headingPath)).length;
  return [...block.headingPath, `${TYPE_WORD[block.type]} ${place}`].join(" › ");
}

/** Labels for one destination's blocks: the active snapshot's. */
export class Labels {
  readonly #blocks: readonly GuidanceBlock[];
  readonly #bytes: Uint8Array;
  readonly #byId: ReadonlyMap<string, GuidanceBlock>;

  constructor(blocks: readonly GuidanceBlock[], bytes: Uint8Array) {
    this.#blocks = blocks;
    this.#bytes = bytes;
    this.#byId = new Map(blocks.map((b) => [b.blockId, b]));
  }

  block(blockId: string): GuidanceBlock {
    const block = this.#byId.get(blockId);
    if (block === undefined) throw new Error(`no block ${blockId} in the active snapshot`);
    return block;
  }

  /** `Rules › item 1`. */
  of(blockId: string): string {
    return blockLabel(this.block(blockId), this.#blocks, this.#bytes);
  }

  text(blockId: string): string {
    return blockText(this.block(blockId), this.#bytes);
  }

  sectionName(blockId: string): string {
    return sectionPath(this.block(blockId), this.#bytes).join(" › ");
  }

  /** Where a target acts: `Rules › item 1`, `after …`, `at the end of …`, `new section …`. */
  target(target: Target): string {
    switch (target.kind) {
      case "block":
        return this.of(target.blockId);
      case "after":
        return `after ${this.of(target.blockId)}`;
      case "section":
        return `at the end of ${this.sectionName(target.blockId)}`;
      case "newSection":
        return `new section ${target.heading}`;
    }
  }

  /** The section a recommendation is grouped under in the overview. */
  section(target: Target): string {
    if (target.kind === "newSection") return `${target.heading} (new section)`;
    const path = sectionPath(this.block(target.blockId), this.#bytes);
    return path.length === 0 ? "Before the first heading" : path.join(" › ");
  }

  /** A heading's section: the heading and every block after it within it, subsections included. */
  sectionBlocks(headingId: string): readonly GuidanceBlock[] {
    const heading = this.block(headingId);
    const path = sectionPath(heading, this.#bytes);
    const start = this.#blocks.indexOf(heading);
    const within = (b: GuidanceBlock) =>
      sectionPath(b, this.#bytes).length > path.length &&
      samePath(sectionPath(b, this.#bytes).slice(0, path.length), path);
    const rest = this.#blocks.slice(start + 1);
    const end = rest.findIndex((b) => !within(b) && !samePath(b.headingPath, path));
    return [heading, ...(end < 0 ? rest : rest.slice(0, end))];
  }
}
