import { readFileSync } from "node:fs";
import { join } from "node:path";
import { escapeDelimiters, unescapeDelimiters } from "../../src/core/context/escape.js";
import type { LineRange } from "../../src/core/context/item.js";
import { canonicalJson } from "../../src/core/context/select.js";
import {
  AGENT_CONFIG_TOKEN_LIMIT,
  type SelectedTier,
  type TierMembership,
  tierOf,
} from "../../src/core/context/tiers.js";
import { sha256 } from "../../src/core/hash.js";
import { comparePaths } from "../../src/core/paths.js";
import { callAliasTable } from "../../src/core/requests/build.js";
import { numberRecords, type RecordNumbering } from "../../src/core/requests/records.js";
import {
  analyseExpansionValidationContext,
  questionValidationContext,
  type RecordsSnapshot,
  recommendValidationContext,
  type SentItem,
  sentFiles,
} from "../../src/core/run/contexts.js";
import { completedCallOne } from "../../src/core/run/rebuild.js";
import { lineageOf } from "../../src/core/session/log.js";
import type { RecordOf, SessionRecord } from "../../src/core/session/records.js";
import { regenerationInput } from "../../src/core/session/regeneration.js";
import type { AliasTable } from "../../src/core/validation/aliases.js";
import { type AnalyseContext, validateAnalyse } from "../../src/core/validation/analyse.js";
import { validateAnalyseExpansion } from "../../src/core/validation/analyse-expansion.js";
import { basisOf } from "../../src/core/validation/basis.js";
import type { CitableItem } from "../../src/core/validation/citations.js";
import { coverageIndex } from "../../src/core/validation/coverage.js";
import { expansionIndex } from "../../src/core/validation/expansion.js";
import { validateGenerateQuestions } from "../../src/core/validation/generate-questions.js";
import type {
  ValidationCounts,
  ValidationEvent,
  ValidationResult,
} from "../../src/core/validation/pipeline.js";
import { validateRecommend } from "../../src/core/validation/recommend.js";
import { DETECTOR_VERSION } from "../../src/core/validation/references.js";
import { validateRegenerate } from "../../src/core/validation/regenerate.js";
import { anchorablePaths } from "../../src/core/validation/support.js";

// Replaying a saved live run through the current validator, offline (IMPL §3.8.1). Calls 1–2 are
// rebuilt from what each was sent, parsed from its retained request and checked against its
// recorded manifest, expansion round and alias table; calls 3–5 from the records alone. No
// repository is read and nothing is sent. Replay measures validator changes only: a prompt change
// alters what the model writes, which only a live run shows.

// --- The run's exported files ----------------------------------------------------------------

export interface ExportedCall {
  readonly seq: number;
  readonly modelCallId: string;
  readonly purpose: string;
  readonly state: string;
  readonly request: string | null;
  readonly response: string | null;
}

export interface LoadedRun {
  readonly dir: string;
  readonly records: readonly SessionRecord[];
  readonly manifest: {
    readonly repository: string;
    readonly sessionId: string;
    readonly calls: readonly ExportedCall[];
  };
  /** An exported file, parsed. */
  read(file: string): unknown;
  /** An exported file's bytes. */
  bytes(file: string): Uint8Array;
}

export function loadRun(dir: string): LoadedRun {
  const json = (file: string): unknown => JSON.parse(readFileSync(join(dir, file), "utf8"));
  return {
    dir,
    records: (json("session.json") as { records: SessionRecord[] }).records,
    manifest: json("manifest.json") as LoadedRun["manifest"],
    read: json,
    bytes: (file) => new Uint8Array(readFileSync(join(dir, file))),
  };
}

/**
 * The destination's bytes as of `records`, from the export's `content/`: those of the latest
 * snapshot among them, which is the one `activeDestination` checks them against.
 */
function destinationOf(run: LoadedRun, records: readonly SessionRecord[]): Uint8Array | undefined {
  const snapshot = records.filter((r): r is RecordOf<"snapshot"> => r.type === "snapshot").at(-1);
  if (snapshot?.destination.state !== "present") return undefined;
  return run.bytes(join("content", snapshot.destination.hash.replace(":", "-")));
}

// --- Errors ----------------------------------------------------------------------------------

export type ReplayErrorCode =
  | "context_hash_mismatch"
  | "item_frame_unreadable"
  | "item_mismatch"
  | "expansion_item_mismatch"
  | "alias_table_mismatch"
  | "tier_mismatch"
  | "tier_unplaceable"
  | "not_replayable";

/** A replay that can't rebuild exactly what the call was sent stops here (IMPL §3.8.1). */
export class ReplayError extends Error {
  readonly code: ReplayErrorCode;
  readonly detail: string;
  constructor(code: ReplayErrorCode, detail: string) {
    super(`${code}: ${detail}`);
    this.code = code;
    this.detail = detail;
  }
}

// --- Item frames -----------------------------------------------------------------------------

export interface ParsedItem {
  readonly id: string;
  readonly path: string;
  readonly hash: string;
  readonly tier: number | undefined;
  readonly reason: string;
  readonly excerpt: boolean;
  readonly included: readonly LineRange[];
  readonly totalLines: number;
  /** Each sent line's text, with the delimiter escape reversed. */
  readonly lines: ReadonlyMap<number, string>;
  /** UTF-8 bytes of the frame as sent. */
  readonly bytes: number;
}

const STRING = /"(?:[^"\\]|\\.)*"/.source;
const HEADER_1 = new RegExp(`^<<<ITEM id=(\\S+) path=(${STRING}) hash=(${STRING})$`);
const HEADER_2 = new RegExp(`^ {8}(?:tier=(\\d) )?reason=(${STRING}) excerpt=(true|false)$`);
const HEADER_3 = new RegExp(`^ {8}included=(${STRING}) totalLines=(\\d+)>>>$`);
const CONTENT_LINE = /^( *)(\d+) \|(.*)$/;
const GAP = " …";
const utf8 = new TextEncoder();

function formatRanges(ranges: readonly LineRange[]): string {
  return ranges.map((r) => (r.first === r.last ? `${r.first}` : `${r.first}-${r.last}`)).join(",");
}

function parseRanges(text: string): LineRange[] | undefined {
  if (text === "") return [];
  const ranges: LineRange[] = [];
  for (const part of text.split(",")) {
    const match = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (match === null) return undefined;
    ranges.push({ first: Number(match[1]), last: Number(match[2] ?? match[1]) });
  }
  return ranges;
}

/** The sent line numbers as ranges, adjacent lines joined. */
function rangesOf(numbers: readonly number[]): LineRange[] {
  const ranges: LineRange[] = [];
  for (const n of numbers) {
    const last = ranges.at(-1);
    if (last !== undefined && n === last.last + 1) ranges[ranges.length - 1] = { ...last, last: n };
    else ranges.push({ first: n, last: n });
  }
  return ranges;
}

/**
 * Every `<<<ITEM …>>>` frame in `text`, in order. Each is rendered again from what was parsed and
 * must equal the text read, so nothing the validator sees can differ from what was sent.
 */
export function parseItemFrames(text: string): ParsedItem[] {
  const lines = text.split("\n");
  const items: ParsedItem[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!(lines[i] ?? "").startsWith("<<<ITEM ")) continue;
    const start = i;
    const unreadable = (why: string): never => {
      throw new ReplayError("item_frame_unreadable", `frame at line ${start + 1}: ${why}`);
    };
    const h1 = HEADER_1.exec(unescapeDelimiters(lines[i] ?? ""));
    const h2 = HEADER_2.exec(unescapeDelimiters(lines[i + 1] ?? ""));
    const h3 = HEADER_3.exec(unescapeDelimiters(lines[i + 2] ?? ""));
    if (h1 === null || h2 === null || h3 === null) return unreadable("header");
    const id = h1[1] ?? "";
    const included = parseRanges(JSON.parse(h3[1] ?? '""') as string);
    if (included === undefined) return unreadable("included ranges");
    const totalLines = Number(h3[2]);
    const width = Math.max(4, `${totalLines}`.length);
    const end = `<<<END ${id}>>>`;

    let j = i + 3;
    let rendered = `${lines.slice(i, i + 3).join("\n")}\n`;
    let outline = false;
    for (const section of ["OUTLINE", "BLOCKS"]) {
      if (lines[j] !== section) continue;
      if (section === "OUTLINE") outline = true;
      rendered += `${section}\n`;
      j++;
      while (j < lines.length && !/^(?:BLOCKS|CONTENT)$/.test(lines[j] ?? "")) {
        rendered += `${lines[j]}\n`;
        j++;
      }
    }
    if (lines[j] !== "CONTENT") return unreadable("no CONTENT section");
    j++;
    const sent = new Map<number, string>();
    for (; j < lines.length && lines[j] !== end; j++) {
      const line = lines[j] ?? "";
      if (line === GAP) continue;
      const match = CONTENT_LINE.exec(line);
      const rest = match?.[3];
      if (match === null || rest === undefined || (rest !== "" && !rest.startsWith(" ")))
        return unreadable(`content line ${j + 1}`);
      sent.set(Number(match[2]), rest === "" ? "" : unescapeDelimiters(rest.slice(1)));
    }
    if (lines[j] !== end) return unreadable("no end");
    const numbers = [...sent.keys()];
    if (formatRanges(rangesOf(numbers)) !== formatRanges(included))
      return unreadable("content lines differ from the included ranges");

    // The same rendering as `Layout.finish` (IMPL §1.6).
    rendered += "CONTENT\n";
    let next = 1;
    for (const range of included) {
      if (range.first > next) rendered += `${GAP}\n`;
      for (let line = range.first; line <= range.last; line++) {
        const value = sent.get(line) ?? "";
        rendered += `${`${line}`.padStart(width, " ")} |${value === "" ? "" : ` ${escapeDelimiters(value)}`}\n`;
      }
      next = range.last + 1;
    }
    // An outline-only item sends no line, and one gap line stands for the whole content.
    if (next <= totalLines && (included.length > 0 || outline)) rendered += `${GAP}\n`;
    rendered += `${end}\n`;
    const read = `${lines.slice(start, j + 1).join("\n")}\n`;
    if (rendered !== read) return unreadable("doesn't render back to the text read");

    items.push({
      id,
      path: JSON.parse(h1[2] ?? '""') as string,
      hash: JSON.parse(h1[3] ?? '""') as string,
      tier: h2[1] === undefined ? undefined : Number(h2[1]),
      reason: JSON.parse(h2[2] ?? '""') as string,
      excerpt: h2[3] === "true",
      included,
      totalLines,
      lines: sent,
      bytes: utf8.encode(read).length,
    });
    i = j;
  }
  return items;
}

// --- Outcomes --------------------------------------------------------------------------------

type ModelCall = RecordOf<"model_call">;
type EndedCall = Extract<ModelCall, { validationEvents: unknown }>;
type RecordedCounts = EndedCall["counts"];
type RecordedRate = NonNullable<EndedCall["correctedCitationRate"]>;

export interface Outcome {
  readonly validatorVersion: string;
  readonly detectorVersion: string;
  readonly events: readonly ValidationEvent[];
  readonly counts: RecordedCounts;
  readonly correctedCitationRate?: RecordedRate;
}

/** The counts as a model call records them (IMPL §3.5). */
function recordedCounts(counts: ValidationCounts): RecordedCounts {
  return {
    proposed:
      counts.proposed.state === "known"
        ? { state: "known", value: counts.proposed.count }
        : { state: "unknown", reason: counts.proposed.reason },
    accepted: counts.accepted,
    corrected: counts.corrected,
    relabelled: counts.relabelled,
    rejectedByRule: Object.fromEntries(counts.rejectionsByRule.map((r) => [r.rule, r.count])),
  };
}

export interface ItemChange {
  /** The item's local key, alias or position. */
  readonly key: string;
  /** `<rule> <outcome>` of every event naming the item or a sub-item, in event order. */
  readonly before: readonly string[];
  readonly after: readonly string[];
  /**
   * Whether an event on the item's own key rejected it. A sub-item's rejection, such as a dropped
   * citation, leaves the item accepted.
   */
  readonly rejectedBefore: boolean;
  readonly rejectedAfter: boolean;
  readonly statement: string | undefined;
  /** The item's cited lines as proposed, `<item> <lines>: <quote>`, for checking it by hand. */
  readonly citations: readonly string[];
  /**
   * Citations code added (SUP-R01, IMPL §3.2.3), `<item> <lines>: <excerpt>`, the excerpt when
   * the finding was accepted. Empty when none was added.
   */
  readonly added?: readonly string[];
  /** The response collection the item is in, when the response names it. */
  readonly collection: string | undefined;
}

export type DownstreamNote =
  /** Call 1 accepts the item now, but call 2 was never sent it. */
  | { readonly key: string; readonly kind: "not_sent" }
  /** Call 2 was sent the item's record under `alias`; `items` are the call-2 items naming it. */
  | {
      readonly key: string;
      readonly kind: "referred";
      readonly alias: string;
      readonly items: string[];
    }
  /** No single record call 1 produced matches the item. */
  | { readonly key: string; readonly kind: "unmatched" | "ambiguous" };

export interface CallReplay {
  readonly kind: "replayed";
  readonly purpose: string;
  readonly seq: number;
  readonly modelCallId: string;
  readonly status: string;
  readonly recorded: Outcome;
  readonly replayed: Outcome;
  /** The parsed response, for statements and references. */
  readonly response: unknown;
  readonly changes: readonly ItemChange[];
  readonly notes: readonly DownstreamNote[];
  /** The table the call recorded and, for calls 2–5, the one rebuilt from the records. */
  readonly recordedAliases: AliasTable;
  readonly aliases: AliasTable;
}

export interface NotReplayed {
  readonly kind: "not_replayed";
  readonly purpose: string;
  readonly seq: number;
  readonly code: ReplayErrorCode;
  readonly reason: string;
}

const ITEM_KEY = /^(?:[a-z]{1,2}[0-9]+|[A-Z]+-[0-9]+|\$response|noChangeReason)$/;

/** The item an event names: its own key, or for a positional key `<collection>/<index>`. */
function itemOf(eventKey: string): string {
  const parts = eventKey.split("/");
  const first = parts[0] ?? "";
  return ITEM_KEY.test(first) ? first : parts.slice(0, 2).join("/");
}

/** Each response item by key, in response order, with its collection. */
function responseItems(response: unknown): Map<string, { collection: string; item: unknown }> {
  const items = new Map<string, { collection: string; item: unknown }>();
  if (typeof response !== "object" || response === null) return items;
  for (const [collection, value] of Object.entries(response)) {
    if (!Array.isArray(value)) continue;
    value.forEach((item, index) => {
      const key =
        typeof item === "object" && item !== null && "key" in item && typeof item.key === "string"
          ? item.key
          : `${collection}/${index}`;
      if (!items.has(key)) items.set(key, { collection, item });
    });
  }
  return items;
}

function citationsOf(item: unknown): string[] {
  if (typeof item !== "object" || item === null || !("citations" in item)) return [];
  const citations = (item as { citations: unknown }).citations;
  if (!Array.isArray(citations)) return [];
  return citations.flatMap((c: unknown) => {
    if (typeof c !== "object" || c === null) return [];
    const { item, lines, quote } = c as Record<string, unknown>;
    return [`${String(item)} ${String(lines)}: ${JSON.stringify(quote)}`];
  });
}

function statementOf(item: unknown): string | undefined {
  if (typeof item !== "object" || item === null) return undefined;
  const fields = item as Record<string, unknown>;
  for (const field of ["statement", "pathGlob", "description", "reason", "topic", "content"]) {
    const value = fields[field];
    if (typeof value === "string") return value;
  }
  return undefined;
}

/** Every item whose events differ between the recorded and replayed validation, in response order. */
export function changedItems(
  recorded: readonly ValidationEvent[],
  replayed: readonly ValidationEvent[],
  response: unknown,
): ItemChange[] {
  const outcomes = (events: readonly ValidationEvent[]) => {
    const byItem = new Map<string, string[]>();
    for (const event of events) {
      const item = itemOf(event.itemKey);
      byItem.set(item, [...(byItem.get(item) ?? []), `${event.rule} ${event.outcome}`]);
    }
    return byItem;
  };
  const before = outcomes(recorded);
  const after = outcomes(replayed);
  const rejects = (events: readonly ValidationEvent[], key: string) =>
    events.some((e) => e.itemKey === key && e.outcome === "rejected");
  const items = responseItems(response);
  const order = [...items.keys()];
  const keys = [...new Set([...order, ...before.keys(), ...after.keys()])].filter(
    (key) => before.has(key) || after.has(key),
  );
  return keys.flatMap((key): ItemChange[] => {
    const was = before.get(key) ?? [];
    const now = after.get(key) ?? [];
    if (was.join("\n") === now.join("\n")) return [];
    const found = items.get(key);
    return [
      {
        key,
        before: was,
        after: now,
        rejectedBefore: rejects(recorded, key),
        rejectedAfter: rejects(replayed, key),
        statement: statementOf(found?.item),
        citations: citationsOf(found?.item),
        collection: found?.collection,
      },
    ];
  });
}

/** Whether `value` holds `alias` as a whole string anywhere. */
function names(value: unknown, alias: string): boolean {
  if (value === alias) return true;
  if (Array.isArray(value)) return value.some((v) => names(v, alias));
  if (typeof value === "object" && value !== null)
    return Object.values(value).some((v) => names(v, alias));
  return false;
}

/**
 * What a call-1 change means for call 2, which is still validated against what it was sent
 * (IMPL §3.8.1): an item now accepted was never sent to it; an item accepted before was sent as a
 * record, and the call-2 items naming that record's alias are listed. Nothing is simulated.
 */
export function downstreamNotes(
  run: LoadedRun,
  callOne: Pick<CallReplay, "modelCallId" | "changes">,
  callTwo: Pick<CallReplay, "recordedAliases" | "response">,
): DownstreamNote[] {
  const produced = run.records.filter(
    (r) =>
      (r.type === "finding" || r.type === "conflict") &&
      "producedBy" in r &&
      r.producedBy === callOne.modelCallId,
  );
  const callTwoItems = [...responseItems(callTwo.response)];
  return callOne.changes.flatMap((change): DownstreamNote[] => {
    if (change.rejectedBefore)
      return change.rejectedAfter ? [] : [{ key: change.key, kind: "not_sent" }];
    const matches = produced.filter((r) => {
      if (r.type === "conflict")
        return (
          change.collection === "conflicts" &&
          "description" in r &&
          r.description === change.statement
        );
      if (r.type !== "finding") return false;
      const kind = { findings: "claim", gaps: "gap", absenceClaims: "absence" }[
        change.collection ?? ""
      ];
      if (r.kind !== kind) return false;
      if (kind === "absence") return "pathGlob" in r && r.pathGlob === change.statement;
      return "statement" in r && r.statement === change.statement;
    });
    const lineages = new Set(matches.map((r) => lineageOf(r)));
    if (lineages.size !== 1)
      return [{ key: change.key, kind: lineages.size === 0 ? "unmatched" : "ambiguous" }];
    const lineage = [...lineages][0];
    const revisions = new Set(run.records.filter((r) => lineageOf(r) === lineage).map((r) => r.id));
    const entry = callTwo.recordedAliases.entries.find(
      (e) => e.target.kind === "record" && revisions.has(e.target.recordId),
    );
    if (entry === undefined) return [{ key: change.key, kind: "not_sent" }];
    return [
      {
        key: change.key,
        kind: "referred",
        alias: entry.alias,
        items: callTwoItems.filter(([, { item }]) => names(item, entry.alias)).map(([key]) => key),
      },
    ];
  });
}

// --- Rebuilding calls 1–2 --------------------------------------------------------------------

const CALL_NUMBER: Readonly<Record<string, number>> = {
  analyse: 1,
  analyse_expansion: 2,
  generate_questions: 3,
  recommend: 4,
  regenerate_recommendations: 5,
};
const RESULTS_FRAME = "<<<CALL 1 RESULTS>>>";

function userContent(body: unknown): string {
  const messages = (body as { messages?: { content: string | { text?: string }[] }[] }).messages;
  if (messages?.length !== 1) throw new ReplayError("not_replayable", "not one user message");
  const content = messages[0]?.content ?? "";
  return typeof content === "string" ? content : content.map((part) => part.text ?? "").join("");
}

function responseText(body: unknown): string {
  const blocks = (body as { content?: { type: string; text?: string }[] }).content ?? [];
  return blocks.find((block) => block.type === "text")?.text ?? "";
}

function parsedResponse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** An item as a manifest or an expansion round records it; a round's has no reason. */
interface RecordedItem {
  readonly id: string;
  readonly path?: string | undefined;
  readonly fileHash: string;
  readonly reason?: string | undefined;
  readonly includedLines: string;
  readonly totalLines: number;
  readonly excerpt: boolean;
  readonly bytes: number;
}

/** The parsed items, checked field by field against the recorded ones. */
function checkItems(
  parsed: readonly ParsedItem[],
  recorded: readonly RecordedItem[],
  code: "item_mismatch" | "expansion_item_mismatch",
): void {
  const want = recorded.map((r) =>
    canonicalJson([
      r.id,
      r.path ?? null,
      r.fileHash,
      r.reason ?? null,
      r.includedLines,
      r.totalLines,
      r.excerpt,
      r.bytes,
    ]),
  );
  const got = parsed.map((p) =>
    canonicalJson([
      p.id,
      p.path,
      p.hash,
      code === "item_mismatch" ? p.reason : null,
      formatRanges(p.included),
      p.totalLines,
      p.excerpt,
      p.bytes,
    ]),
  );
  const at = want.findIndex((w, i) => w !== got[i]);
  if (want.length !== got.length || at !== -1)
    throw new ReplayError(
      code,
      at === -1
        ? `${got.length} items sent, ${want.length} recorded`
        : `item ${recorded[at]?.id ?? at + 1}`,
    );
}

/** The tier its reason gives a manifest entry, if any. */
function reasonTier(reason: string): number | undefined {
  const match = /^(?:token-check:)?tier([1235])(?::|$)/.exec(reason);
  return match === null ? undefined : Number(match[1]);
}

/**
 * Tier membership, which the session doesn't record, rebuilt from call 1's manifest (IMPL §3.8.1).
 * Package READMEs and imported files are the only tier 2 and tier 1 files the path rules don't
 * place, so a tier 2 entry they don't place names a package, and a tier 1 entry an import, whatever
 * its reason says: a skipped entry's reason, `tier2:cap-reached`, doesn't name its group. Every
 * entry must then get its recorded tier back, or the basis could differ from live validation's.
 */
function membershipOf(manifest: ModelCall["inputManifest"], sourceExtensions: readonly string[]) {
  const entries = [...manifest.items, ...manifest.skipped].flatMap((entry) => {
    const tier = reasonTier(entry.reason);
    return "path" in entry && entry.path !== undefined && tier !== undefined
      ? [{ path: entry.path, tier }]
      : [];
  });
  const byPath: TierMembership = { packages: [], imports: [], sourceExtensions };
  const unplaced = (tier: number) =>
    entries.filter((e) => e.tier === tier && tierOf(e.path, byPath) !== tier).map((e) => e.path);
  const membership: TierMembership = {
    packages: [...new Set(unplaced(2).map((path) => path.split("/").slice(0, -1).join("/")))].sort(
      comparePaths,
    ),
    imports: [...new Set(unplaced(1))].sort(comparePaths),
    sourceExtensions,
  };
  for (const entry of entries)
    if (tierOf(entry.path, membership) !== (entry.tier as SelectedTier))
      throw new ReplayError("tier_mismatch", `${entry.path} is tier ${entry.tier} in the manifest`);
  return { membership, placed: new Set(entries.map((e) => e.path)) };
}

function citable(
  items: readonly ParsedItem[],
  membership: TierMembership,
): Map<string, CitableItem> {
  return new Map(
    items.map((item) => [
      item.id,
      {
        path: item.path,
        snapshotHash: item.hash as CitableItem["snapshotHash"],
        // No file is read again, so none can have changed (IMPL §3.8.1).
        currentHash: item.hash as CitableItem["snapshotHash"],
        basis: basisOf(item.path, membership),
        totalLines: item.totalLines,
        sent: item.included.map((range) => ({
          first: range.first,
          lines: Array.from(
            { length: range.last - range.first + 1 },
            (_, k) => item.lines.get(range.first + k) ?? "",
          ),
        })),
      },
    ]),
  );
}

function sentItems(items: readonly ParsedItem[]): SentItem[] {
  return items.map((item) => ({
    id: item.id,
    path: item.path,
    hash: item.hash as SentItem["hash"],
    included: item.included,
    totalLines: item.totalLines,
  }));
}

/** The snapshot as validation reads it: a parsed optional field may hold `undefined`. */
function listingOf(snapshot: RecordOf<"snapshot">): RecordsSnapshot {
  return {
    files: snapshot.files,
    ignoreRules: snapshot.ignoreRules,
    exclusions: snapshot.exclusions.map(({ except, ...rule }) =>
      except === undefined ? rule : { ...rule, except },
    ),
  } as RecordsSnapshot;
}

function aliasesOfKind(table: AliasTable, kind: string): string[] {
  return table.entries.filter((e) => e.kind === kind).map((e) => e.alias);
}

function sameTable(a: AliasTable, b: AliasTable): boolean {
  return canonicalJson(a) === canonicalJson(b);
}

interface CallRecords {
  readonly started: ModelCall;
  readonly ended: ModelCall;
}

function callRecords(run: LoadedRun, entry: ExportedCall): CallRecords {
  const calls = run.records.filter(
    (r): r is ModelCall => r.type === "model_call" && r.modelCallId === entry.modelCallId,
  );
  const started = calls[0];
  const ended = calls.at(-1);
  if (started === undefined || ended === undefined || ended.state !== "completed")
    throw new ReplayError("not_replayable", `call ${entry.modelCallId} didn't complete`);
  return { started, ended };
}

function recordedOutcome({ started, ended }: CallRecords): Outcome {
  if (ended.state === "started") throw new ReplayError("not_replayable", "no end record");
  return {
    validatorVersion: ended.validatorVersion,
    detectorVersion: started.detectorVersion,
    events: ended.validationEvents,
    counts: ended.counts,
    ...(ended.correctedCitationRate === undefined
      ? {}
      : { correctedCitationRate: ended.correctedCitationRate }),
  };
}

function knownFactsSent(records: readonly SessionRecord[]): string[] {
  const callOne = completedCallOne(records);
  if (callOne === undefined) throw new ReplayError("not_replayable", "call 1 didn't complete");
  const byId = new Map(records.map((r) => [r.id, r]));
  return callOne.aliases.entries.flatMap((entry) => {
    if (entry.kind !== "F" || entry.target.kind !== "record") return [];
    const finding = byId.get(entry.target.recordId);
    return finding?.type === "finding" && "findingId" in finding ? [finding.findingId] : [];
  });
}

/** The `F` aliases of the known-facts section sent. */
function sentFactAliases(context: string): string[] {
  const start = context.indexOf("<<<KNOWN FACTS>>>\n");
  const end = context.indexOf("<<<END KNOWN FACTS>>>\n");
  if (start === -1 || end === -1) return [];
  return context
    .slice(start, end)
    .split("\n")
    .flatMap((line) => /^(F-[0-9]+) {2}/.exec(line)?.[1] ?? []);
}

function replayCallOneOrTwo(run: LoadedRun, entry: ExportedCall, request: unknown, text: string) {
  const { records } = run;
  const calls = callRecords(run, entry);
  const { started } = calls;
  const manifest = started.inputManifest;
  const before = records.filter((r) => r.seq < started.seq);
  const config = before
    .filter((r): r is RecordOf<"generation_config"> => r.type === "generation_config")
    .at(-1);
  const snapshot = records.find(
    (r): r is RecordOf<"snapshot"> => r.type === "snapshot" && r.id === manifest.snapshotId,
  );
  if (config === undefined || snapshot === undefined)
    throw new ReplayError("not_replayable", "no generation config or snapshot before the call");

  // 1. What was sent: the call's context, then for call 2 the `E` items after the results.
  const user = userContent(request);
  const cut = entry.purpose === "analyse" ? user.length : user.indexOf(RESULTS_FRAME);
  if (cut === -1) throw new ReplayError("context_hash_mismatch", "no call-1 results frame");
  const context = user.slice(0, cut);
  if (sha256(utf8.encode(context)) !== manifest.contextHash)
    throw new ReplayError(
      "context_hash_mismatch",
      `the context sent isn't ${manifest.contextHash}`,
    );
  const items = parseItemFrames(context);
  checkItems(items, manifest.items, "item_mismatch");

  // 2. Tiers, from call 1's manifest, the context call 2 starts from.
  const callOne = records.find(
    (r): r is ModelCall =>
      r.type === "model_call" &&
      r.state === "started" &&
      r.purpose === "analyse" &&
      (entry.purpose === "analyse" ? r.id === started.id : true),
  );
  const round =
    manifest.expansion === null
      ? undefined
      : records.find(
          (r): r is RecordOf<"expansion_round"> =>
            r.type === "expansion_round" && r.id === manifest.expansion?.expansionRoundId,
        );
  const callOneManifest =
    entry.purpose === "analyse"
      ? manifest
      : (
          records.find(
            (r): r is ModelCall =>
              r.type === "model_call" &&
              r.state === "started" &&
              r.modelCallId === round?.modelCallId,
          ) ?? callOne
        )?.inputManifest;
  if (callOneManifest === undefined) throw new ReplayError("not_replayable", "no call 1");
  const { membership, placed } = membershipOf(
    callOneManifest,
    config.settings.context.sourceExtensions,
  );

  const listing = listingOf(snapshot);
  const anchorable = anchorablePaths(snapshot.files.map((f) => f.path));
  const recordedAliases = started.aliases;
  if (canonicalJson(aliasesOfKind(recordedAliases, "T")) !== canonicalJson(items.map((i) => i.id)))
    throw new ReplayError("alias_table_mismatch", "T entries aren't the items sent");
  const sentFacts = sentFactAliases(context);
  // Call 1's `F` entries are exactly the known facts sent; call 2's are checked once numbered.
  if (
    entry.purpose === "analyse" &&
    canonicalJson(sentFacts) !== canonicalJson(aliasesOfKind(recordedAliases, "F"))
  )
    throw new ReplayError("alias_table_mismatch", "F entries aren't the known facts sent");

  if (entry.purpose === "analyse") {
    const byId = new Map(records.map((r) => [r.id, r]));
    const sent = new Set(sentFacts);
    const knownFacts = recordedAliases.entries.flatMap((e) => {
      if (e.kind !== "F" || e.target.kind !== "record" || !sent.has(e.alias)) return [];
      const fact = byId.get(e.target.recordId);
      if (fact?.type !== "finding" || fact.kind !== "claim" || !("evidenceIds" in fact))
        throw new ReplayError("alias_table_mismatch", `${e.alias} isn't a known fact`);
      return [
        {
          alias: e.alias,
          statement: fact.statement,
          scope: fact.scope,
          paths: fact.evidenceIds.flatMap((id) => {
            const evidence = byId.get(id);
            return evidence !== undefined && "path" in evidence && typeof evidence.path === "string"
              ? [evidence.path]
              : [];
          }),
        },
      ];
    });
    const sentFilesList = sentFiles(sentItems(items));
    const validationContext: AnalyseContext = {
      aliases: recordedAliases,
      items: citable(items, membership),
      anchorable,
      coverage: coverageIndex(listing, sentFilesList),
      expansion: expansionIndex({
        files: snapshot.files,
        scopeRoots: snapshot.scope.roots,
        sent: sentFilesList,
        maxRequests: config.expansion.maxExpansionRequests,
        blocked: manifest.excluded.flatMap((e) =>
          "path" in e && "reason" in e && e.reason.startsWith("secret-scan:") ? [e.path] : [],
        ),
      }),
      knownFacts,
    };
    const validation = validateAnalyse(text, validationContext);
    return { calls, recordedAliases, aliases: recordedAliases, validation };
  }

  // Call 2: the `E` items, checked against the round, then the numbered call-1 records.
  if (round === undefined) throw new ReplayError("not_replayable", "no expansion round");
  const expansion = parseItemFrames(user.slice(cut));
  const roundItems = round.requests.flatMap((q) => ("items" in q ? q.items : []));
  checkItems(
    expansion,
    roundItems.map((item) => ({
      ...item,
      path: "path" in item ? item.path : undefined,
    })) as RecordedItem[],
    "expansion_item_mismatch",
  );
  if (
    canonicalJson(aliasesOfKind(recordedAliases, "E")) !== canonicalJson(expansion.map((i) => i.id))
  )
    throw new ReplayError("alias_table_mismatch", "E entries aren't the E items sent");
  for (const item of expansion) {
    const file = snapshot.files.find((f) => f.path === item.path);
    if (!placed.has(item.path) && file?.status === "listed_only")
      throw new ReplayError(
        "tier_unplaceable",
        `${item.path} is listed only and not in the manifest`,
      );
  }
  // Call 2's own token-check gap is recorded after its table is built (§1.10, §3.3.3): after the
  // round, and after any earlier send of call 2, whose gap a resend numbers.
  const since = Math.max(
    round.seq,
    ...before
      .filter((r) => r.type === "model_call" && r.purpose === "analyse_expansion")
      .map((r) => r.seq),
  );
  const numberedFrom = before.filter(
    (r) =>
      !(
        r.type === "finding" &&
        r.seq > since &&
        r.kind === "gap" &&
        r.producedBy === "deterministic" &&
        "statement" in r &&
        r.statement === AGENT_CONFIG_TOKEN_LIMIT
      ),
  );
  const numbering: RecordNumbering = {
    call: "analyse_expansion",
    knownFactsSent: knownFactsSent(records),
  };
  const numbered = numberRecords(numberedFrom, numbering);
  const facts = new Set(numbering.knownFactsSent.map((_, i) => `F-${i + 1}`));
  const factsNumbered = numbered.findings.map((f) => f.alias).filter((a) => facts.has(a));
  if (canonicalJson(sentFacts) !== canonicalJson(factsNumbered))
    throw new ReplayError("alias_table_mismatch", "the known facts sent aren't those numbered");
  const all = [...items, ...expansion];
  const aliases = callAliasTable(
    "analyse_expansion",
    numbered,
    { records: numberedFrom, destination: destinationOf(run, numberedFrom) },
    all.map((i) => i.id),
  );
  if (!sameTable(aliases, recordedAliases))
    throw new ReplayError("alias_table_mismatch", "the numbered records give another table");
  const validationContext = analyseExpansionValidationContext(
    listing,
    recordedAliases,
    citable(all, membership),
    sentItems(all),
    numbered,
    numberedFrom,
  );
  const validation = validateAnalyseExpansion(text, validationContext);
  return { calls, recordedAliases, aliases, validation };
}

// --- Calls 3–5 -------------------------------------------------------------------------------

function replayRecordCall(run: LoadedRun, entry: ExportedCall, text: string) {
  const { records } = run;
  const calls = callRecords(run, entry);
  const { started } = calls;
  // The snapshot and config in force when the call started.
  const before = records.filter((r) => r.seq < started.seq);
  const snapshot = before.filter((r): r is RecordOf<"snapshot"> => r.type === "snapshot").at(-1);
  const config = before
    .filter((r): r is RecordOf<"generation_config"> => r.type === "generation_config")
    .at(-1);
  if (snapshot === undefined || config === undefined)
    throw new ReplayError("not_replayable", "no snapshot or generation config before the call");
  const listing = listingOf(snapshot);
  const byId = new Map(records.map((r) => [r.id, r]));
  const destination = destinationOf(run, before);
  const recommendations = started.aliases.entries.flatMap((e) => {
    if (e.kind !== "R" || e.target.kind !== "record") return [];
    const revision = byId.get(e.target.recordId);
    return revision === undefined ? [] : [lineageOf(revision) as string];
  });
  const purpose = entry.purpose as
    | "generate_questions"
    | "recommend"
    | "regenerate_recommendations";
  const numbered = numberRecords(before, {
    call: purpose,
    knownFactsSent: knownFactsSent(records),
    ...(purpose === "regenerate_recommendations" ? { recommendations } : {}),
  });
  const aliases = callAliasTable(purpose, numbered, {
    records: before,
    destination: destination,
  });
  if (!sameTable(aliases, started.aliases))
    throw new ReplayError("alias_table_mismatch", "the records give another table");
  const validation =
    purpose === "generate_questions"
      ? validateGenerateQuestions(
          text,
          questionValidationContext(listing, aliases, numbered, config.questionBudget),
        )
      : purpose === "recommend"
        ? validateRecommend(
            text,
            recommendValidationContext(listing, aliases, numbered, before, destination),
          )
        : validateRegenerate(text, {
            ...recommendValidationContext(listing, aliases, numbered, before, destination),
            ...regenerationInput(before, destination, aliases, recommendations),
          });
  return { calls, recordedAliases: started.aliases, aliases, validation: { ...validation } };
}

// --- Replaying calls and runs ----------------------------------------------------------------

/**
 * The citations SUP-R01 added to a finding, from its event, with each one's excerpt when the
 * finding was accepted (IMPL §3.2.3, §3.8.1).
 */
function addedCitations(key: string, result: ValidationResult<unknown>): string[] {
  const event = result.events.find((e) => e.itemKey === key && e.rule === "SUP-R01");
  const original = event?.original as
    | {
        originalCitations: readonly { item: string; lines: string }[];
        correctedCitations: readonly { item: string; lines: string }[];
      }
    | undefined;
  if (original === undefined) return [];
  const accepted =
    result.status === "validated"
      ? ((result.accepted as Record<string, readonly unknown[]>)["findings"] ?? []).find(
          (f) => (f as { key?: string }).key === key,
        )
      : undefined;
  const evidence = (
    accepted as { value?: { evidence?: readonly { excerpt: string }[] } } | undefined
  )?.value?.evidence;
  const from = original.originalCitations.length;
  return original.correctedCitations.slice(from).map(({ item, lines }, index) => {
    const excerpt = evidence?.[from + index]?.excerpt;
    return `${item} ${lines}${excerpt === undefined ? "" : `: ${JSON.stringify(excerpt)}`}`;
  });
}

/** One completed call, replayed. Throws `ReplayError` when it can't be rebuilt exactly. */
export function replayCall(run: LoadedRun, entry: ExportedCall): CallReplay {
  if (entry.state !== "completed")
    throw new ReplayError("not_replayable", `the call ${entry.state}`);
  if (entry.request === null || entry.response === null)
    throw new ReplayError("not_replayable", "its request or response wasn't retained");
  const request = run.read(entry.request);
  const text = responseText(run.read(entry.response));
  const rebuilt =
    entry.purpose === "analyse" || entry.purpose === "analyse_expansion"
      ? replayCallOneOrTwo(run, entry, request, text)
      : replayRecordCall(run, entry, text);
  const { result } = rebuilt.validation;
  const rate =
    "correctedCitationRate" in rebuilt.validation
      ? rebuilt.validation.correctedCitationRate
      : undefined;
  const recorded = recordedOutcome(rebuilt.calls);
  const replayed: Outcome = {
    validatorVersion: result.validatorVersion,
    detectorVersion: DETECTOR_VERSION,
    events: result.events,
    counts: recordedCounts(result.counts),
    ...(rate === undefined ? {} : { correctedCitationRate: rate }),
  };
  const response = parsedResponse(text);
  return {
    kind: "replayed",
    purpose: entry.purpose,
    seq: entry.seq,
    modelCallId: entry.modelCallId,
    status: result.status,
    recorded,
    replayed,
    response,
    changes: changedItems(recorded.events, replayed.events, response).map((change) => {
      const added = addedCitations(change.key, result);
      return added.length === 0 ? change : { ...change, added };
    }),
    notes: [],
    recordedAliases: rebuilt.recordedAliases,
    aliases: rebuilt.aliases,
  };
}

export interface CallRange {
  readonly first: number;
  readonly last: number;
}

export interface RunReplay {
  readonly sessionId: string;
  readonly repository: string;
  readonly calls: readonly (CallReplay | NotReplayed)[];
}

/** Every exported call of the run in the range, in order; call 2 with its downstream notes. */
export function replayRun(dir: string, range: CallRange): RunReplay {
  const run = loadRun(dir);
  const attempt = (entry: ExportedCall): CallReplay | NotReplayed => {
    try {
      return replayCall(run, entry);
    } catch (error) {
      if (!(error instanceof ReplayError)) throw error;
      return {
        kind: "not_replayed",
        purpose: entry.purpose,
        seq: entry.seq,
        code: error.code,
        reason: error.detail,
      };
    }
  };
  const inRange = run.manifest.calls.filter((c) => {
    const n = CALL_NUMBER[c.purpose];
    return n !== undefined && n >= range.first && n <= range.last;
  });
  const calls = inRange.map(attempt);
  const callOneEntry = run.manifest.calls
    .filter((c) => c.purpose === "analyse" && c.state === "completed")
    .at(-1);
  return {
    sessionId: run.manifest.sessionId,
    repository: run.manifest.repository,
    calls: calls.map((call) => {
      if (
        call.kind !== "replayed" ||
        call.purpose !== "analyse_expansion" ||
        callOneEntry === undefined
      )
        return call;
      const callOne =
        calls.find((c): c is CallReplay => c.kind === "replayed" && c.seq === callOneEntry.seq) ??
        attempt(callOneEntry);
      if (callOne.kind !== "replayed") return call;
      return { ...call, notes: downstreamNotes(run, callOne, call) };
    }),
  };
}

/** Whether a call stopped at a check, as opposed to one that can't be replayed at all. */
export function failedCheck(call: CallReplay | NotReplayed): boolean {
  return call.kind === "not_replayed" && call.code !== "not_replayable";
}

// --- Summary and report ----------------------------------------------------------------------

export interface SummaryRow {
  readonly rule: string;
  readonly outcome: string;
  readonly recorded: number;
  readonly replayed: number;
}

/** Events by rule and outcome across every replayed call, recorded against replayed. */
export function summarise(runs: readonly RunReplay[]): SummaryRow[] {
  const rows = new Map<
    string,
    { rule: string; outcome: string; recorded: number; replayed: number }
  >();
  const add = (events: readonly ValidationEvent[], side: "recorded" | "replayed") => {
    for (const { rule, outcome } of events) {
      const key = `${rule} ${outcome}`;
      const row = rows.get(key) ?? { rule, outcome, recorded: 0, replayed: 0 };
      row[side]++;
      rows.set(key, row);
    }
  };
  for (const run of runs)
    for (const call of run.calls)
      if (call.kind === "replayed") {
        add(call.recorded.events, "recorded");
        add(call.replayed.events, "replayed");
      }
  return [...rows.values()].sort(
    (a, b) => comparePaths(a.rule, b.rule) || comparePaths(a.outcome, b.outcome),
  );
}

function ruleRows(call: CallReplay): SummaryRow[] {
  return summarise([{ sessionId: "", repository: "", calls: [call] }]);
}

function table(rows: readonly SummaryRow[]): string[] {
  if (rows.length === 0) return ["  (no events)"];
  return rows.map(
    (r) =>
      `  ${`${r.rule} ${r.outcome}`.padEnd(28)} recorded ${`${r.recorded}`.padStart(3)}  replayed ${`${r.replayed}`.padStart(3)}${r.recorded === r.replayed ? "" : "  *"}`,
  );
}

/** The plain-text report of IMPL §3.8.1: each call, then the summary across runs. */
export function renderReport(runs: readonly RunReplay[]): string {
  const out: string[] = [];
  for (const run of runs) {
    out.push(`${run.sessionId} · ${run.repository}`, "");
    for (const call of run.calls) {
      const n = CALL_NUMBER[call.purpose];
      out.push(`Call ${n} · ${call.purpose} · seq ${call.seq}`);
      if (call.kind === "not_replayed") {
        out.push(`  not replayed (${call.code}): ${call.reason}`, "");
        continue;
      }
      out.push(
        `  validator: recorded ${call.recorded.validatorVersion}, replayed ${call.replayed.validatorVersion}`,
        `  detector:  recorded ${call.recorded.detectorVersion}, replayed ${call.replayed.detectorVersion}`,
        ...table(ruleRows(call)),
      );
      if (call.changes.length === 0) out.push("  outcome changes: none");
      else {
        out.push("  outcome changes:");
        for (const change of call.changes)
          out.push(
            `    ${change.key}: ${change.before.join(", ") || "accepted"} → ${change.after.join(", ") || "accepted"}`,
            ...(change.statement === undefined
              ? []
              : [`      ${JSON.stringify(change.statement)}`]),
            ...change.citations.map((citation) => `      cites ${citation}`),
            ...(change.added ?? []).map((citation) => `      adds  ${citation}`),
          );
      }
      if (call.purpose === "analyse_expansion" && call.notes.length > 0) {
        out.push("  call 1 changes, against what call 2 was sent (not simulated):");
        for (const note of call.notes)
          out.push(
            note.kind === "not_sent"
              ? `    ${note.key}: accepted now, never sent to call 2`
              : note.kind === "referred"
                ? `    ${note.key}: sent as ${note.alias}; named by ${note.items.join(", ") || "no call-2 item"}`
                : `    ${note.key}: ${note.kind} match among call 1's records`,
          );
      }
      out.push("");
    }
  }
  out.push(
    `Summary across ${runs.length} run${runs.length === 1 ? "" : "s"}`,
    ...table(summarise(runs)),
  );
  return `${out.join("\n")}\n`;
}
