import { type DetectedReference, detectReferences } from "../validation/references.js";
import type { Revised } from "./log.js";

// The paths and commands a `revise` keeps undeclared from its target block (IMPL §3.3.5,
// `validate/0.34.0`). Validation lets a `revise` leave a token undeclared when its target block
// holds it, and, in any operation, a span that names both a snapshot entry and a command known
// fact (`REF-001`). Apply's freshness check (DM §11.1) checks every undeclared path, a superset
// that can only add blockers; the review document (IMPL §2.8) passes the block's text, so it
// lists only what the block holds.

/** The snapshot's entries and the directories that hold them, as validation detected with. */
export function snapshotNames(files: readonly { readonly path: string }[]): ReadonlySet<string> {
  const names = new Set<string>();
  for (const { path } of files) {
    const segments = path.split("/");
    for (let end = 1; end <= segments.length; end++) names.add(segments.slice(0, end).join("/"));
  }
  return names;
}

/**
 * For a `revise`, the paths and commands its content holds that it doesn't declare, each once,
 * in document order, and, given the target block's text, only those the block holds too, with
 * the same kind and matching form; for an `add` or a `remove`, none.
 */
export function keptReferences(
  revision: Pick<Revised<"recommendation_revision">, "operation" | "content" | "references">,
  names: ReadonlySet<string>,
  blockText?: string,
): DetectedReference[] {
  if (revision.operation !== "revise" || revision.content === undefined) return [];
  const declared = new Set(revision.references.map((r) => `${r.kind}\u0000${r.value}`));
  const held =
    blockText === undefined
      ? undefined
      : new Set(
          detectReferences(blockText, { names }).references.map((d) => `${d.kind}\u0000${d.match}`),
        );
  const seen = new Set<string>();
  const kept: DetectedReference[] = [];
  for (const d of detectReferences(revision.content, { names }).references) {
    const key = `${d.kind}\u0000${d.match}`;
    if (declared.has(key) || seen.has(key) || held?.has(key) === false) continue;
    seen.add(key);
    kept.push(d);
  }
  return kept;
}
