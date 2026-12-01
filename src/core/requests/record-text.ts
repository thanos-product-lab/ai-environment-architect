import { currentState } from "../session/current.js";
import { activeDestination } from "../session/exclusion.js";
import { lineageOf } from "../session/log.js";
import type { RecordOf, SessionRecord } from "../session/records.js";
import {
  blockAlias,
  CALL_ALIAS_KINDS,
  storedReferences,
  textAliasPattern,
} from "../validation/aliases.js";

// Record references inside model-written text (IMPL §3.2.6). Validation stores each alias a
// rationale names as the record ID, or block hash, it named (§3.2.1), because aliases are
// numbered again in every call: `D-2` in one call can be another decision in the next. Sending
// the text, code writes each ID as this call's alias; showing it, as a label the developer can
// read. Text validated before `validate/0.22.0` still holds its call's aliases, which are first
// resolved through that call's alias table.

export interface TextRecords {
  readonly records: readonly SessionRecord[];
  readonly destination: Uint8Array | undefined;
}

/**
 * A stored reference: a record ID, its prefix and a UUID (or, in tests, a number), never a hyphen
 * after it, so `dec_<uuid>-based` is the ID and `-based`; or a block's hash and occurrence.
 */
const STORED =
  /(?<![\p{L}\p{N}_-])(?:[a-z]+_(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9]+)|sha256:[0-9a-f]{64}#[1-9][0-9]*)(?![\p{L}\p{N}_])/gu;

/** The first validator version that stores aliases in text as IDs. */
const IDS_SINCE = [0, 22, 0] as const;

type Kind = "finding" | "conflict" | "question" | "decision" | "recommendation";

const KINDS: Partial<Record<SessionRecord["type"], Kind>> = {
  finding: "finding",
  conflict: "conflict",
  question: "question",
  decision: "decision",
  recommendation_revision: "recommendation",
};

/** Why a record is shown without an alias: in the order the support line uses (§3.2.6). */
export type StaleReason = "superseded" | "withdrawn" | "withheld" | "not current";
export const STALE_ORDER: readonly StaleReason[] = [
  "superseded",
  "withdrawn",
  "withheld",
  "not current",
];

interface Index {
  readonly byId: ReadonlyMap<string, SessionRecord>;
  /** Why each lineage, or decision, isn't current; absent when it is. */
  stale(kind: Kind, id: string): StaleReason | undefined;
}

// By the array and its length: a log appends to one array in place, and records are never
// changed or removed, so its length says which records it holds.
const indexes = new WeakMap<readonly SessionRecord[], { length: number; index: Index }>();

function indexOf(records: readonly SessionRecord[]): Index {
  const cached = indexes.get(records);
  if (cached !== undefined && cached.length === records.length) return cached.index;
  const byId = new Map(records.map((r) => [r.id, r]));
  const state = currentState(records);
  const superseded = new Set<string>();
  const withheld = new Set<string>();
  const withdrawn = new Set<string>();
  for (const r of records) {
    if (r.type === "decision") for (const id of r.supersedes ?? []) superseded.add(id);
    if (r.type === "secret_withheld") withheld.add(r.itemId);
    if (r.type === "finding" && "findingId" in r) {
      if (r.status === "withdrawn") withdrawn.add(r.findingId);
      else withdrawn.delete(r.findingId);
    }
  }
  const current: Record<Kind, ReadonlyMap<string, unknown>> = {
    finding: state.findings,
    conflict: state.conflicts,
    question: state.questions,
    decision: state.decisions,
    recommendation: state.recommendations,
  };
  const index: Index = {
    byId,
    stale: (kind, id) => {
      if (withheld.has(id)) return "withheld";
      if (current[kind].has(id)) return undefined;
      if (kind === "decision" && superseded.has(id)) return "superseded";
      if (kind === "finding" && withdrawn.has(id)) return "withdrawn";
      return "not current";
    },
  };
  indexes.set(records, { length: records.length, index });
  return index;
}

/** Why a finding lineage or decision isn't current, for the support line (§3.2.6). */
export function staleReason(
  records: readonly SessionRecord[],
  kind: "finding" | "decision",
  id: string,
): StaleReason {
  return indexOf(records).stale(kind, id) ?? "not current";
}

function versionBefore(version: string | undefined, since: readonly number[]): boolean {
  const parts = /(\d+)\.(\d+)\.(\d+)$/
    .exec(version ?? "")
    ?.slice(1)
    .map(Number);
  if (parts === undefined) return false;
  for (const [i, part] of parts.entries()) {
    const limit = since[i] ?? 0;
    if (part !== limit) return part < limit;
  }
  return false;
}

/**
 * The text as stored since `validate/0.22.0`: for text a model call validated before, its
 * aliases replaced through that call's alias table. Other text is returned unchanged.
 */
export function storedText(
  text: string,
  producedBy: string | undefined,
  records: readonly SessionRecord[],
): string {
  if (producedBy === undefined) return text;
  const call = records.find(
    (r): r is RecordOf<"model_call"> => r.type === "model_call" && r.modelCallId === producedBy,
  );
  if (call === undefined || !versionBefore(call.validatorVersion, IDS_SINCE)) return text;
  const stored = storedReferences(call.aliases);
  return text.replace(textAliasPattern(CALL_ALIAS_KINDS[call.aliases.call]), (alias) => {
    return stored.get(alias) ?? alias;
  });
}

/** The block a stored block reference names: the occurrence-th block with that hash. */
function blockOf<B extends { readonly hash: string }>(blocks: readonly B[], token: string) {
  const [hash, occurrence] = token.split("#");
  return blocks.filter((b) => b.hash === hash)[Number(occurrence) - 1];
}

/**
 * The text with each stored reference as a neutral placeholder: what the secret scan reads
 * before the call's aliases are known, since the IDs and hashes are code's, never sent (§1.7).
 */
export function withoutStoredReferences(text: string): string {
  return text.replace(STORED, "[ref]");
}

/** Replaces each stored reference: `record` for a known record, `block` for a block. */
function replaceStored(
  text: string,
  records: readonly SessionRecord[],
  record: (kind: Kind, id: string, value: SessionRecord) => string,
  block: (token: string) => string,
): string {
  const { byId } = indexOf(records);
  return text.replace(STORED, (token) => {
    if (token.startsWith("sha256:")) return block(token);
    const value = byId.get(token);
    const kind = value === undefined ? undefined : KINDS[value.type];
    if (value === undefined || kind === undefined) return token;
    return record(kind, lineageOf(value) ?? value.id, value);
  });
}

/**
 * The text as a call sends it (§3.2.6): each stored reference as the call's alias, or, with none,
 * its kind and why it isn't sent, such as `[decision: superseded]`.
 */
export function textForCall(
  text: string,
  producedBy: string | undefined,
  context: TextRecords,
  aliasOf: (id: string) => string | undefined,
): string {
  const { records } = context;
  const blocks = activeDestination(records, context.destination).blocks;
  return replaceStored(
    storedText(text, producedBy, records),
    records,
    (kind, id) => aliasOf(id) ?? `[${kind}: ${indexOf(records).stale(kind, id) ?? "not sent"}]`,
    (token) => {
      const block = blockOf(blocks, token);
      return block === undefined
        ? "[block: not in the file]"
        : blockAlias(blocks.indexOf(block) + 1);
    },
  );
}

const LABEL_LENGTH = 60;

function excerpt(text: string): string {
  const points = [...text];
  return points.length <= LABEL_LENGTH ? text : `${points.slice(0, LABEL_LENGTH - 1).join("")}…`;
}

function ownText(record: SessionRecord): string {
  const fields = record as unknown as Record<string, unknown>;
  for (const field of ["statement", "description", "prompt"])
    if (typeof fields[field] === "string") return fields[field] as string;
  if (record.type === "recommendation_revision" && "operation" in record)
    return record.content?.split(/\r\n|\r|\n/)[0] ?? record.operation;
  return "";
}

/**
 * The text as the developer reads it: each stored reference as a label with the record's own
 * text, `[decision: "Run the tests."]`, and why it isn't current when it isn't, `[decision,
 * superseded: "…"]`; a block as its first line.
 */
export function textForDeveloper(text: string, context: TextRecords, producedBy?: string): string {
  const { records } = context;
  const blocks = activeDestination(records, context.destination).blocks;
  const decoder = new TextDecoder();
  return replaceStored(
    storedText(text, producedBy, records),
    records,
    (kind, id, value) => {
      const reason = indexOf(records).stale(kind, id);
      return `[${kind}${reason === undefined ? "" : `, ${reason}`}: ${JSON.stringify(excerpt(ownText(value)))}]`;
    },
    (token) => {
      const block = blockOf(blocks, token);
      if (block === undefined || context.destination === undefined)
        return "[block: not in the file]";
      const { start, end } = block.sourceSpan;
      const first = decoder.decode(context.destination.subarray(start, end)).split(/\r\n|\r|\n/)[0];
      return `[block: ${JSON.stringify(excerpt(first ?? ""))}]`;
    },
  );
}
