import { createTwoFilesPatch, structuredPatch } from "diff";
import { currentState, type UnresolvedItem, unresolvedItems } from "../core/session/current.js";
import { keptReferences, snapshotNames } from "../core/session/kept-references.js";
import type { Revised } from "../core/session/log.js";
import type { RecordOf, SessionRecord } from "../core/session/records.js";
import { recommendationsInOrder } from "../core/session/selections-file.js";
import { reviewSection } from "./checks.js";
import { notAsked } from "./findings.js";
import { gitLine } from "./inspect.js";
import type { Labels } from "./labels.js";
import { sessionCommand } from "./sessions.js";

// The review document (IMPL §2.8): `review.md` in the session directory, derived from the
// records and written whole each time `review` runs. Markdown, plain enough to read as text.
// Record IDs a rationale names become labels with the record's own text, never IDs.

type Recommendation = Revised<"recommendation_revision">;
type State = ReturnType<typeof currentState>;

export interface Proposal {
  readonly hash: string;
  readonly original: Uint8Array | undefined;
  readonly proposed: Uint8Array;
  /** The notes on assembly (IMPL §2.7), already worded. */
  readonly notes: readonly string[];
}

export interface DocumentInput {
  readonly sessionId: string;
  readonly root: string;
  readonly records: readonly SessionRecord[];
  readonly labels: Labels;
  /** By `recommendationId`: those whose support is no longer current (IMPL §2.7). */
  readonly stale: ReadonlySet<string>;
  readonly proposal?: Proposal;
}

const BASIS_WORDS: Readonly<Record<string, string>> = {
  documentation: "documented",
  code_observation: "observed",
  existing_guidance: "existing guidance",
};

export const staleNote = (sessionId: string) =>
  "This relies on a decision or finding that has changed since it was written. Run " +
  `\`${sessionCommand(sessionId, "recommend")}\` to regenerate it, or reject it.`;

const decoder = new TextDecoder();

export function reviewDocument(input: DocumentInput): string {
  const { records } = input;
  const state = currentState(records);
  const snapshot = records.filter((r): r is RecordOf<"snapshot"> => r.type === "snapshot").at(-1);
  const lines = [
    "# Review of CLAUDE.md",
    "",
    `Session: ${input.sessionId}`,
    `Repository: ${input.root} (${snapshot === undefined ? "no snapshot" : gitLine(snapshot as unknown as Parameters<typeof gitLine>[0])})`,
    input.proposal === undefined
      ? "No proposal yet: decide on the recommendations first."
      : `Content hash: ${input.proposal.hash}`,
  ];
  const list = recommendationsInOrder(records);
  if (list.length === 0) lines.push("", "No recommendations for CLAUDE.md.");
  for (const [i, r] of list.entries()) lines.push("", ...recommendation(i + 1, r, input, state));
  lines.push("", "## Held back", "");
  if (state.heldBack.length === 0) lines.push("Nothing is held back.");
  for (const h of state.heldBack)
    lines.push(`- ${h.topic}: ${heldBy(h.blockedBy, state, records)}`);
  lines.push("", ...reviewSection(records, input.labels, (text) => fenced(text)));
  lines.push("", "## Still unresolved", "");
  const unresolved = unresolvedItems(records);
  if (unresolved.length === 0) lines.push("Nothing is unresolved.");
  for (const item of unresolved) lines.push(`- ${unresolvedLine(item)}`);
  if (input.proposal !== undefined) {
    if (input.proposal.notes.length > 0)
      lines.push("", "## Notes on assembly", "", ...input.proposal.notes.map((n) => `- ${n}`));
    lines.push("", "## Diff", "", ...fenced(unifiedDiff(input.proposal).join("\n"), "diff"));
  }
  return `${lines.join("\n")}\n`;
}

function recommendation(
  number: number,
  r: Recommendation,
  input: DocumentInput,
  state: State,
): string[] {
  const { labels } = input;
  const decision = state.selections.get(r.recommendationId)?.state ?? "undecided";
  const shown = decision === "pending" ? "undecided" : decision;
  const lines = [
    `## ${number}. ${r.operation} · ${r.kind} · ${labels.target(r.target)} · ${shown}`,
    "",
    `ID ${r.recommendationId} · revision ${r.revision}`,
    "",
  ];
  if (input.stale.has(r.recommendationId)) lines.push(`**${staleNote(input.sessionId)}**`, "");
  lines.push(...operation(r, labels), "");
  if (r.content !== undefined) lines.push("**Proposed content:**", "", ...fenced(r.content), "");
  lines.push(`**Rationale:** ${withLabels(r.rationale, input.records)}`, "", "**Support:**", "");
  for (const s of r.support) lines.push(...supportLines(s, input.records, state));
  lines.push("", "**References:**", "");
  const kept =
    r.target.kind === "block"
      ? keptReferences(r, keptNames(input.records), labels.text(r.target.blockId))
      : [];
  if (r.references.length === 0 && kept.length === 0) lines.push("None.");
  for (const ref of r.references) lines.push(`- ${referenceLine(ref, input.records)}`);
  // A revise's tokens kept from its block carry no reference (DM §9.1), so they are listed apart,
  // found as apply finds them (IMPL §2.8).
  if (kept.length > 0) {
    if (r.references.length > 0) lines.push("");
    lines.push("Kept from the existing block:", "", ...kept.map((d) => `- ${keptLine(d)}`));
  }
  return lines;
}

/** What the recommendation does, with the target block quoted as it is in CLAUDE.md. */
function operation(r: Recommendation, labels: Labels): string[] {
  const { target } = r;
  if (r.operation === "add") {
    if (target.kind === "newSection")
      return [
        `**Adds** a new section, ${target.heading}` +
          (target.after === undefined
            ? ", at the end of the file."
            : `, ${labels.target({ kind: "after", ...target.after })}.`),
      ];
    return [`**Adds** ${labels.target(target)}.`];
  }
  if (target.kind === "newSection") throw new Error(`a ${r.operation} has a block target`);
  const block = labels.block(target.blockId);
  if (r.operation === "remove" && block.type === "heading") {
    const section = labels.sectionBlocks(target.blockId);
    const first = section.slice(0, 3).flatMap((b) => labels.text(b.blockId).split(/\r\n|\r|\n/));
    return [
      `**Removes** the section ${labels.sectionName(target.blockId)} (${section.length} blocks). It begins:`,
      "",
      ...quoted(first.join("\n")),
    ];
  }
  const verb = r.operation === "revise" ? "Revises" : "Removes";
  return [`**${verb}** ${labels.of(target.blockId)}:`, "", ...quoted(labels.text(target.blockId))];
}

function supportLines(
  support: Recommendation["support"][number],
  records: readonly SessionRecord[],
  state: State,
): string[] {
  if (support.kind === "decision") {
    const decision = state.decisions.get(support.decisionId);
    const text = decision?.statement ?? "(a decision that is no longer current)";
    return [`- Your decision: "${text}"`];
  }
  const finding = state.findings.get(support.findingId);
  if (finding === undefined) return ["- A finding that is no longer current."];
  const bases =
    "basis" in finding ? finding.basis.map((b) => BASIS_WORDS[b] ?? b).join(", ") : "found by code";
  const lines = [`- Finding: "${finding.statement}" (${bases})`];
  const byId = new Map(records.map((r) => [r.id, r]));
  for (const id of finding.evidenceIds) {
    const ev = byId.get(id);
    if (ev?.type !== "evidence") continue;
    if (ev.kind === "lines") {
      const range =
        ev.lineStart === ev.lineEnd
          ? `line ${ev.lineStart}`
          : `lines ${ev.lineStart}–${ev.lineEnd}`;
      const label =
        ev.added !== undefined
          ? " (added by code, `SUP-R01`)"
          : ev.correction !== undefined
            ? ` (corrected from lines ${ev.correction.originalLines} to ${ev.correction.correctedLines})`
            : "";
      lines.push(
        `  - \`${ev.path}\`, ${range}${label}:`,
        "",
        ...fenced(ev.excerpt).map((l) => `    ${l}`),
        "",
      );
    } else if (ev.kind === "entry") lines.push(`  - \`${ev.path}\` is in the repository.`);
    else lines.push(`  - No file matches \`${ev.pathGlob}\`.`);
  }
  return lines;
}

/** A kept token with its verification label (IMPL §2.7): it has no fact or decision to name. */
function keptLine(d: { readonly kind: "path" | "command"; readonly match: string }): string {
  return d.kind === "path"
    ? `path \`${d.match}\`: exists`
    : `command \`${d.match}\`: found, not run`;
}

/** The latest snapshot's names, as `review` proposes against it (IMPL §2.8). */
function keptNames(records: readonly SessionRecord[]): ReadonlySet<string> {
  const snapshot = records.filter((r): r is RecordOf<"snapshot"> => r.type === "snapshot").at(-1);
  return snapshotNames(snapshot?.files ?? []);
}

function referenceLine(
  ref: Recommendation["references"][number],
  records: readonly SessionRecord[],
): string {
  if (ref.kind === "path") return `path \`${ref.value}\`: exists`;
  const from =
    "supportingDecisionId" in ref
      ? `stated in your decision ${withLabels(ref.supportingDecisionId, records)}`
      : `from ${withLabels(ref.supportingFindingId, records)}`;
  return `command \`${ref.value}\`: found, not run (${from})`;
}

/**
 * What a recommendation rests on, one short item per source, for the review screen (IMPL §2.7):
 * "your answer to '<question>'", or "<basis> · <path>" for each piece of a finding's evidence,
 * with "(added by code)" on a citation code added. In support order, without repeats.
 */
export function basedOn(r: Recommendation, records: readonly SessionRecord[]): string[] {
  const state = currentState(records);
  const byId = new Map(records.map((x) => [x.id, x]));
  const items = r.support.flatMap((s): string[] => {
    if (s.kind === "decision") {
      const decision = state.decisions.get(s.decisionId);
      if (decision === undefined) return ["a decision that is no longer current"];
      if (decision.questionId !== undefined) {
        const question = state.questions.get(decision.questionId);
        if (question !== undefined) return [`your answer to '${question.prompt}'`];
      }
      if (decision.conflictId !== undefined) {
        const conflict = state.conflicts.get(decision.conflictId);
        if (conflict !== undefined) return [`your decision on '${conflict.description}'`];
      }
      return [`your decision '${decision.statement}'`];
    }
    const finding = state.findings.get(s.findingId);
    if (finding === undefined) return ["a finding that is no longer current"];
    if (!("evidenceIds" in finding)) return [];
    return finding.evidenceIds.flatMap((id) => {
      const ev = byId.get(id);
      if (ev?.type !== "evidence") return [];
      if (ev.kind === "absence_check") return [`observed · no file matches ${ev.pathGlob}`];
      const added = ev.kind === "lines" && ev.added !== undefined ? " (added by code)" : "";
      return [`${BASIS_WORDS[ev.basis] ?? ev.basis} · ${ev.path}${added}`];
    });
  });
  return [...new Set(items)];
}

/** Replaces each record or lineage ID in `text` with a label holding the record's own text. */
export function withLabels(text: string, records: readonly SessionRecord[]): string {
  const state = currentState(records);
  return text.replace(/\b[a-z]{2,8}_[0-9A-Za-z-]+\b/g, (id) => {
    const decision = state.decisions.get(id);
    if (decision !== undefined) return `[decision: "${decision.statement}"]`;
    const finding = state.findings.get(id);
    if (finding !== undefined) return `[finding: "${finding.statement}"]`;
    const question = state.questions.get(id);
    if (question !== undefined) return `[question: "${question.prompt}"]`;
    const conflict = state.conflicts.get(id);
    if (conflict !== undefined) return `[conflict: "${conflict.description}"]`;
    const record = records.find((r) => r.id === id);
    if (record?.type === "decision") return `[decision: "${record.statement}"]`;
    return id;
  });
}

/**
 * What holds a topic back: "waits on question "…" (skipped)"; a question never asked says why,
 * "question "…" was beyond the question budget of 5" (IMPL §2.8).
 */
function heldBy(ids: readonly string[], state: State, records: readonly SessionRecord[]): string {
  const waits: string[] = [];
  const unasked: string[] = [];
  for (const id of ids) {
    const question = state.questions.get(id);
    if (question?.status === "unreached")
      unasked.push(
        `question "${question.prompt}" was ${notAsked(question.unreachedReason, records)}`,
      );
    else waits.push(blocker(id, state));
  }
  return [...(waits.length === 0 ? [] : [`waits on ${waits.join(", ")}`]), ...unasked].join("; ");
}

function blocker(id: string, state: State): string {
  const question = state.questions.get(id);
  if (question !== undefined) return `question "${question.prompt}" (${question.status})`;
  const conflict = state.conflicts.get(id);
  return conflict === undefined
    ? "an item no longer current"
    : `conflict "${conflict.description}"`;
}

function unresolvedLine(item: UnresolvedItem): string {
  if (item.kind === "gap") return `Gap: ${item.record.statement}`;
  if (item.kind === "conflict") return `Conflict: ${item.record.description}`;
  if (item.status === "unreached")
    return `${item.record.prompt} (Not asked (${item.unreachedReason === "budget" ? "question budget" : "session ended"}))`;
  return `${item.record.prompt} (${item.status})`;
}

/** The unified diff of the proposal, three lines of context (IMPL §2.8; ADR 0002). */
export function unifiedDiff(proposal: Proposal): string[] {
  const before = proposal.original === undefined ? "" : decoder.decode(proposal.original);
  const patch = createTwoFilesPatch(
    "CLAUDE.md",
    "CLAUDE.md (proposed)",
    before,
    decoder.decode(proposal.proposed),
    undefined,
    undefined,
    { context: 3 },
  );
  // The first line is jsdiff's `Index:` banner and a rule; the file headers follow.
  return patch
    .split("\n")
    .filter((line, i) => !(i < 2 && (line.startsWith("Index:") || /^=+$/.test(line))))
    .filter((line, i, all) => !(i === all.length - 1 && line === ""));
}

/** Lines added and removed, for the final screen. */
export function diffCounts(proposal: Proposal): {
  readonly added: number;
  readonly removed: number;
} {
  const before = proposal.original === undefined ? "" : decoder.decode(proposal.original);
  const patch = structuredPatch(
    "a",
    "b",
    before,
    decoder.decode(proposal.proposed),
    undefined,
    undefined,
    {
      context: 0,
    },
  );
  let added = 0;
  let removed = 0;
  for (const hunk of patch.hunks)
    for (const line of hunk.lines) {
      if (line.startsWith("+")) added++;
      else if (line.startsWith("-")) removed++;
    }
  return { added, removed };
}

/** A fenced block long enough to hold any run of backticks in `text`. */
function fenced(text: string, info = ""): string[] {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = "`".repeat(longest + 1);
  return [`${fence}${info}`, ...text.replace(/\n$/, "").split("\n"), fence];
}

function quoted(text: string): string[] {
  return text
    .replace(/\n$/, "")
    .split(/\r\n|\r|\n/)
    .map((line) => (line === "" ? ">" : `> ${line}`));
}
