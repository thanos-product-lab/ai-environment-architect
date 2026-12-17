import { currentState } from "../core/session/current.js";
import type { Revised } from "../core/session/log.js";
import type { SessionRecord } from "../core/session/records.js";

// The findings overview (IMPL §2.5): printed at the end of analysis and at the start of `answer`
// on a terminal. Findings, conflicts and gaps, each with its group name, so neither colour nor
// the symbol is the only signal, and each finding's basis in words with its number of sources.

const WIDTH = 80;

const BASIS_WORDS: Readonly<Record<string, string>> = {
  documentation: "documented",
  code_observation: "observed",
  existing_guidance: "existing guidance",
};

/**
 * Wraps `text` after `lead`, within `width`, indenting the lines after the first. A span in
 * backticks, such as a printed command, is never broken, so it can be copied as printed.
 */
export function wrap(lead: string, text: string, width = WIDTH): string[] {
  const indent = " ".repeat(lead.length);
  const lines: string[] = [];
  let line = lead;
  const words = (text.match(/(?:`[^`]*`|\S)+/g) ?? []).map((w) => w.replace(/\s+/g, " "));
  for (const word of words) {
    const start = line === lead || line === indent;
    const next = start ? `${line}${word}` : `${line} ${word}`;
    if (next.length > width && !start) {
      lines.push(line);
      line = `${indent}${word}`;
    } else line = next;
  }
  lines.push(line);
  return lines;
}

function label(finding: Revised<"finding">): string {
  if (finding.producedBy === "deterministic") return "found by code";
  const basis = "basis" in finding ? finding.basis.map((b) => BASIS_WORDS[b] ?? b) : [];
  const sources = finding.evidenceIds.length;
  return [...basis, `${sources} source${sources === 1 ? "" : "s"}`].join(" · ");
}

/** The overview's groups, after the line "What the analysis found:". */
export function findingsOverview(records: readonly SessionRecord[]): string[] {
  const state = currentState(records);
  const findings = [...state.findings.values()];
  const claims = findings.filter((f) => f.kind !== "gap");
  const gaps = findings.filter((f) => f.kind === "gap");
  const conflicts = [...state.conflicts.values()].filter((c) => c.status === "unresolved");
  const lines = ["What the analysis found:", ""];
  lines.push(`Findings  (${claims.length})`);
  if (claims.length === 0) lines.push("  none");
  for (const f of claims) lines.push(...wrap("  ● ", `${f.statement}  (${label(f)})`));
  lines.push("", `Conflicts  (${conflicts.length})`);
  if (conflicts.length === 0) lines.push("  none");
  for (const c of conflicts) lines.push(...wrap("  ▲ ", c.description));
  lines.push("", `Gaps  (${gaps.length})`);
  if (gaps.length === 0) lines.push("  none");
  for (const g of gaps) lines.push(...wrap("  ○ ", g.statement));
  return lines;
}

/**
 * Why an unreached question wasn't asked (IMPL §2.7, §2.8): "beyond the question budget of 5",
 * naming the session's budget, or "not asked before the session ended".
 */
export function notAsked(
  reason: "budget" | "session_ended" | undefined,
  records: readonly SessionRecord[],
): string {
  if (reason !== "budget") return "not asked before the session ended";
  const budget = records.findLast((r) => r.type === "generation_config")?.questionBudget;
  return budget === undefined
    ? "beyond the question budget"
    : `beyond the question budget of ${budget}`;
}
