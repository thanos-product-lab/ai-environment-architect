import { questionsInOrder } from "../core/session/answers-file.js";
import {
  ANALYSIS_CALLS,
  type CheckSummary,
  checkSummary,
  RECOMMENDATION_CALLS,
  type RejectedRecommendation,
  rejectedRecommendations,
} from "../core/session/checks.js";
import { type UnresolvedItem, unresolvedItems } from "../core/session/current.js";
import type { SessionRecord } from "../core/session/records.js";
import { wrap } from "./findings.js";
import type { Labels } from "./labels.js";
import { RULE_LABELS, ruleText } from "./rule-labels.js";

// What the checks refused (IMPL §2.16), in words: the summary by rule, each rejected
// recommendation with its reason, the status Checks line and the unresolved items. Display
// only: everything comes from the records.

const TEXT_LIMIT = 60;

/** `Checked by code: 48 proposed · 33 accepted, 2 relabelled · 15 rejected` (IMPL §2.16). */
export function summaryHeadline(summary: CheckSummary): string {
  const accepted =
    summary.relabelled === 0
      ? `${summary.accepted} accepted`
      : `${summary.accepted} accepted, ${summary.relabelled} relabelled`;
  const rejected = summary.rejected === 0 ? "none rejected" : `${summary.rejected} rejected`;
  const proposed =
    summary.unit === "recommendations"
      ? `${summary.proposed} ${summary.proposed === 1 ? "recommendation" : "recommendations"} proposed`
      : `${atLeast(summary)}${summary.proposed} proposed`;
  const other =
    summary.otherRejected === 0
      ? ""
      : ` · ${summary.otherRejected} other ${summary.otherRejected === 1 ? "item" : "items"} rejected`;
  const n = summary.unusableResponses;
  const unusable =
    n === 0 ? "" : ` · ${n} ${n === 1 ? "response" : "responses"} didn't match the expected format`;
  return `Checked by code: ${proposed} · ${accepted} · ${rejected}${other}${unusable}`;
}

/** "at least " when a call's proposed count is unknown: never counted as zero. */
function atLeast(summary: CheckSummary): string {
  return summary.proposedUnknown > 0 ? "at least " : "";
}

/** The headline, then one line per rule, its count right-aligned. */
export function summaryLines(summary: CheckSummary): string[] {
  const width = Math.max(3, ...summary.byRule.map((r) => String(r.count).length));
  return [
    ...wrap("", summaryHeadline(summary)),
    ...summary.byRule.flatMap((r) =>
      wrap(`  ${String(r.count).padStart(width)}  `, ruleText(r.rule)),
    ),
  ];
}

/** The analysis summary, calls 1 and 2: empty before either completed. */
export function analysisCheckLines(records: readonly SessionRecord[]): string[] {
  const summary = checkSummary(records, ANALYSIS_CALLS);
  return summary === undefined ? [] : summaryLines(summary);
}

/** The recommendation summary, calls 4 and 5, then each rejected recommendation (IMPL §2.16). */
export function recommendationCheckLines(
  records: readonly SessionRecord[],
  labels: Labels,
): string[] {
  const summary = checkSummary(records, RECOMMENDATION_CALLS);
  if (summary === undefined) return [];
  return [
    ...summaryLines(summary),
    ...rejectedRecommendations(records).flatMap((r) =>
      wrap("  ✗ ", `${targetText(r, labels)} · ${r.rule}: ${reasonText(r, records, labels)}`),
    ),
  ];
}

// --- aliases and targets ----------------------------------------------------------------------

function cut(text: string): string {
  const points = [...text.replace(/\s+/g, " ").trim()];
  return points.length <= TEXT_LIMIT ? points.join("") : `${points.slice(0, TEXT_LIMIT).join("")}…`;
}

/** An alias of `call`'s recorded table as the record's own text, quoted; a block by its label. */
function aliasText(
  alias: string,
  r: RejectedRecommendation,
  records: readonly SessionRecord[],
  labels: Labels,
): string | undefined {
  const entry = r.call.aliases.entries.find((e) => e.alias === alias);
  if (entry === undefined) return undefined;
  if (entry.target.kind === "block") {
    const { blockId } = entry.target;
    try {
      return labels.of(blockId);
    } catch {
      return undefined;
    }
  }
  if (entry.target.kind !== "record") return undefined;
  const { recordId } = entry.target;
  const record = records.find((x) => x.id === recordId);
  if (record === undefined) return undefined;
  if (record.type === "finding" && "statement" in record)
    return `the finding "${cut(record.statement)}"`;
  if (record.type === "decision") return `your decision "${cut(record.statement)}"`;
  if (record.type === "question" && "prompt" in record)
    return `the question "${cut(record.prompt)}"`;
  if (record.type === "conflict" && "description" in record)
    return `the conflict "${cut(record.description)}"`;
  if (record.type === "recommendation_revision" && "proposed" in record) {
    const content = (record.proposed as { readonly content?: unknown }).content;
    return typeof content === "string"
      ? `the recommendation "${cut(content)}"`
      : "a recommendation";
  }
  return undefined;
}

/**
 * Each alias in `text` (`F-11`, `D-1`, `B-8`) replaced by its record's text, when known. A
 * quoted value, which the model wrote, is left as it is.
 */
function withAliases(
  text: string,
  r: RejectedRecommendation,
  records: readonly SessionRecord[],
  labels: Labels,
): string {
  return text
    .split(/("(?:[^"\\]|\\.)*")/)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part.replace(
            /\b[A-Z]-[1-9][0-9]*\b/g,
            (alias) => aliasText(alias, r, records, labels) ?? alias,
          ),
    )
    .join("");
}

interface ProposedRecommendation {
  readonly operation?: string;
  readonly kind?: string;
  readonly content?: string;
  readonly target?: {
    readonly kind?: string;
    readonly heading?: string;
    readonly block?: string;
  };
}

/**
 * The recommendation as proposed. A regeneration records its whole `revise` action (§3.3.6),
 * whose `revision` is the recommendation.
 */
export function proposedRecommendation(r: RejectedRecommendation): ProposedRecommendation {
  const proposed = r.record.proposed as ProposedRecommendation & {
    readonly action?: string;
    readonly revision?: ProposedRecommendation;
  };
  return proposed.action === "revise" && typeof proposed.revision === "object"
    ? proposed.revision
    : proposed;
}

/** A block alias of the call's table as its block. */
function blockOf(alias: string, r: RejectedRecommendation) {
  const entry = r.call.aliases.entries.find((e) => e.alias === alias);
  return entry?.target.kind === "block" ? entry.target : undefined;
}

/** As the overview names a target (§2.7): `"Setup" (new section)`, `after Rules › item 1`. */
function targetText(r: RejectedRecommendation, labels: Labels): string {
  const target = proposedRecommendation(r).target;
  if (target?.kind === "newSection" && typeof target.heading === "string")
    return `"${target.heading}" (new section)`;
  const alias = target?.kind === "section" ? target.heading : target?.block;
  const block = typeof alias === "string" ? blockOf(alias, r) : undefined;
  const kind = target?.kind;
  if (block !== undefined && (kind === "block" || kind === "after" || kind === "section"))
    try {
      return labels.target({ kind, blockId: block.blockId, blockHash: block.hash });
    } catch {
      // A block not in the active snapshot: named generically below.
    }
  return "a block of CLAUDE.md";
}

// --- reasons ----------------------------------------------------------------------------------

const VALUE = String.raw`("(?:[^"\\]|\\.)*"|\(withheld: [^)]*\))`;

/** The rewrites of IMPL §2.16's table; `A` is an alias, replaced afterwards. */
const REWRITES: readonly (readonly [string, RegExp, (m: RegExpMatchArray) => string])[] = [
  [
    "REF-001",
    new RegExp(`^a path or command in the content is not declared: (path|command) ${VALUE}$`),
    (m) => `the checks read ${m[2]} as a ${m[1]}, and the recommendation didn't declare it`,
  ],
  [
    "REF-001",
    /^a path or command in the content is not declared$/,
    () => "the content names a path or command the recommendation didn't declare",
  ],
  [
    "REF-001",
    new RegExp(`^a declared reference is not in the content: (path|command) ${VALUE}$`),
    (m) => `it declared the ${m[1]} ${m[2]}, but its content doesn't contain it`,
  ],
  [
    "REF-001",
    /^a declared reference is not in the content$/,
    () => "it declared a reference its content doesn't contain",
  ],
  [
    "REF-002",
    /^a path not in the file list$/,
    () => "it names a path that isn't in the repository's file list",
  ],
  [
    "REF-003",
    new RegExp(`^the command ${VALUE} is not a known command`),
    (m) =>
      `the command ${m[1]} isn't a script of its finding, isn't written in a documentation ` +
      "excerpt, and wasn't stated in your answer",
  ],
  [
    "REF-004",
    /^no evidence of ([A-Z]-[1-9][0-9]*) holds the reference$/,
    (m) => `the evidence of ${m[1]} doesn't contain the reference it supports`,
  ],
  [
    "REF-005",
    /^an identifier not in the support$/,
    () => "it names something none of its supporting evidence contains",
  ],
  [
    "REC-001",
    /^([A-Z]-[1-9][0-9]*) is no longer current$/,
    (m) => `${m[1]} has changed since the recommendation was written`,
  ],
  [
    "REC-004",
    /^supported by existing guidance alone$/,
    () => "it rests only on what CLAUDE.md already says",
  ],
  [
    "REC-005",
    /^policy without a decision or uncontested documented policy$/,
    () => "it states policy without your decision or a documented rule behind it",
  ],
  [
    "REC-006",
    /^([A-Z]-[1-9][0-9]*) is a gap$/,
    (m) => `it relies on ${m[1]}, which the analysis couldn't establish`,
  ],
  [
    "REC-006",
    /^a fact cites the prescriptive finding ([A-Z]-[1-9][0-9]*)$/,
    (m) => `it states a fact, but relies on ${m[1]}, which states a rule`,
  ],
  [
    "REC-010",
    /^([A-Z]-[1-9][0-9]*) is an absence claim$/,
    (m) => `it relies on ${m[1]}, an absence claim, which can't support guidance yet`,
  ],
];

/** The plain words for a recorded rule and detail, aliases not yet replaced. */
export function plainDetail(rule: string, detail: string | undefined): string {
  if (detail === undefined) return RULE_LABELS[rule] ?? rule;
  for (const [r, pattern, words] of REWRITES) {
    if (r !== rule) continue;
    const m = detail.match(pattern);
    if (m !== null) return words(m);
  }
  return detail;
}

function reasonText(
  r: RejectedRecommendation,
  records: readonly SessionRecord[],
  labels: Labels,
): string {
  return withAliases(plainDetail(r.rule, r.detail), r, records, labels);
}

// --- the review document ----------------------------------------------------------------------

/** "Rejected by the checks" (IMPL §2.8, §2.16), after "Held back". */
export function reviewSection(
  records: readonly SessionRecord[],
  labels: Labels,
  fenced: (text: string) => string[],
): string[] {
  const lines = [
    "## Rejected by the checks",
    "",
    "These were checked by code and rejected, so they were never offered for approval.",
    "",
  ];
  const rejected = rejectedRecommendations(records);
  if (rejected.length === 0) lines.push("No recommendation was rejected.");
  for (const r of rejected) {
    const proposed = proposedRecommendation(r);
    const what = [proposed.operation, proposed.kind].filter((x) => typeof x === "string");
    lines.push(
      `### ✗ ${targetText(r, labels)}${what.length === 0 ? "" : ` · ${what.join(" · ")}`}`,
      "",
      `Rule: ${ruleText(r.rule)}`,
      "",
      `Reason: ${reasonText(r, records, labels)}`,
      "",
    );
    if (typeof proposed.content === "string")
      lines.push("Proposed content:", "", ...fenced(proposed.content), "");
  }
  const analysis = checkSummary(records, ANALYSIS_CALLS);
  lines.push(...(rejected.length === 0 ? [""] : []), "### Analysis", "");
  if (analysis === undefined) lines.push("No analysis call has completed.");
  else {
    lines.push(summaryHeadline(analysis));
    if (analysis.byRule.length > 0)
      lines.push("", ...analysis.byRule.map((r) => `- ${r.count}: ${ruleText(r.rule)}`));
  }
  return lines;
}

// --- status -----------------------------------------------------------------------------------

/** `analysis items 33 of 48 accepted · recommendations 7 of 10 accepted`, or undefined. */
export function checksLine(records: readonly SessionRecord[]): string | undefined {
  const parts: string[] = [];
  const analysis = checkSummary(records, ANALYSIS_CALLS);
  if (analysis !== undefined)
    parts.push(
      `analysis items ${analysis.accepted} of ${atLeast(analysis)}${analysis.proposed} accepted`,
    );
  const recommendations = checkSummary(records, RECOMMENDATION_CALLS);
  if (recommendations !== undefined)
    parts.push(
      `recommendations ${recommendations.accepted} of ${recommendations.proposed} accepted`,
    );
  return parts.length === 0 ? undefined : parts.join(" · ");
}

/** The JSON form of the two summaries, `null` before their calls (IMPL §2.16). */
export function checksJson(records: readonly SessionRecord[]) {
  const json = (s: CheckSummary | undefined) =>
    s === undefined
      ? null
      : {
          unit: s.unit,
          proposed: s.proposed,
          proposedUnknown: s.proposedUnknown,
          accepted: s.accepted,
          relabelled: s.relabelled,
          rejected: s.rejected,
          otherRejected: s.otherRejected,
          rejectedByRule: Object.fromEntries(s.byRule.map((r) => [r.rule, r.count])),
        };
  return {
    analysis: json(checkSummary(records, ANALYSIS_CALLS)),
    recommendations: json(checkSummary(records, RECOMMENDATION_CALLS)),
  };
}

const QUESTION_STATUS: Readonly<Record<string, string>> = {
  open: "open",
  skipped: "skipped",
};

export interface UnresolvedText {
  readonly item: UnresolvedItem;
  readonly text: string;
  /** A question's number in the order asked, as `answer --correct` takes it. */
  readonly number?: number;
}

/** The unresolved items in words, never by record ID (IMPL §2.16). */
export function unresolvedTexts(records: readonly SessionRecord[]): UnresolvedText[] {
  const order = questionsInOrder(records).map((q) => q.questionId);
  return unresolvedItems(records).map((item) => unresolvedText(item, order.indexOf(item.id) + 1));
}

/** One unresolved item in words; `number` is a question's place in the order asked. */
export function unresolvedText(item: UnresolvedItem, number: number): UnresolvedText {
  if (item.kind === "gap") return { item, text: `Not established: ${item.record.statement}` };
  if (item.kind === "conflict") return { item, text: `Conflict: ${item.record.description}` };
  const status =
    item.status === "unreached"
      ? `not asked (${item.unreachedReason === "budget" ? "question budget" : "session ended"})`
      : (QUESTION_STATUS[item.status] ?? item.status);
  return { item, number, text: `Q-${number} ${status}: ${item.record.prompt}` };
}
