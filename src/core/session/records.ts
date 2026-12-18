import { z } from "zod";
import { ANALYSE_COLLECTION_LIMITS } from "../../schemas/analyse.js";
import { MAX_MATCHES } from "../context/expansion.js";
import { SECRET_RULES } from "../context/secrets.js";
import type { Hash } from "../hash.js";

// Session records (IMPL §4.3–§4.5; DM §5–§8). The session file is a header and an append-only
// list of immutable records. Every record shares an envelope: `type`, `id`, `seq`, `createdAt`.
// A record that can change has a lineage ID as well, shared by its revisions, and a `revision`.
//
// This defines the records §4.4–§4.6 and §4.8 produce, those of `recommend` (§3.3.5),
// selections (DM §9.2), artifact revisions (DM §9.4), reviews (DM §10) and apply attempts
// (DM §11.2).

export const SESSION_FORMAT = "ai-environment-architect/session";
export const SESSION_SCHEMA_VERSION = 2;

/** One row of the §4.4.1 table: the record ID prefix, and the lineage field and prefix if any. */
export interface RecordKind {
  readonly record: string;
  readonly lineage?: { readonly field: string; readonly prefix: string };
  /**
   * Numbered and chained within the session, with no lineage field: `session_state` and
   * `generation_config`.
   */
  readonly sessionLineage?: true;
}

export const RECORD_KINDS = {
  session_state: { record: "st", sessionLineage: true },
  generation_config: { record: "gc", sessionLineage: true },
  snapshot: { record: "snap" },
  content_notice: { record: "cn" },
  evidence: { record: "ev" },
  finding: { record: "fndr", lineage: { field: "findingId", prefix: "fnd" } },
  conflict: { record: "confr", lineage: { field: "conflictId", prefix: "conf" } },
  question: { record: "qr", lineage: { field: "questionId", prefix: "q" } },
  decision: { record: "dec" },
  recommendation_revision: {
    record: "rrev",
    lineage: { field: "recommendationId", prefix: "rec" },
  },
  held_back: { record: "hb" },
  no_change_reason: { record: "ncr" },
  selection: { record: "sel" },
  artifact_revision: { record: "art" },
  review: { record: "revw" },
  apply_attempt: { record: "applyr", lineage: { field: "applyAttemptId", prefix: "apply" } },
  model_call: { record: "callr", lineage: { field: "modelCallId", prefix: "call" } },
  effort_interval: { record: "effr", lineage: { field: "effortIntervalId", prefix: "eff" } },
  effort_correction: { record: "effc" },
  failed_item: { record: "fail" },
  inputs_purged: { record: "pur" },
  secret_withheld: { record: "sw" },
  expansion_round: { record: "exr" },
} as const satisfies Record<string, RecordKind>;

export type RecordTypeName = keyof typeof RECORD_KINDS;

/**
 * The statuses a revision may have and still be current (§4.4.1, the table's last column). A
 * type not listed has no status that rules it out.
 */
export const CURRENT_STATUSES: Partial<Record<RecordTypeName, ReadonlySet<string>>> = {
  finding: new Set(["active"]),
  conflict: new Set(["unresolved", "resolved"]),
  question: new Set(["open", "answered", "skipped", "unreached"]),
  recommendation_revision: new Set(["valid"]),
};

/** The types whose records form revisions: a lineage, or the session's own (§4.4.1). */
export type RevisableType =
  | "session_state"
  | "generation_config"
  | "finding"
  | "conflict"
  | "question"
  | "recommendation_revision"
  | "apply_attempt"
  | "model_call"
  | "effort_interval";

/**
 * The fields a revision may change (IMPL §4.9 check 3). Every other field repeats the revision
 * it supersedes exactly, besides the envelope, `revision`, `supersedes` and `revisedBy`, which
 * names who appended that revision and is never repeated. A field may appear or disappear only
 * if it is listed.
 */
export const REVISION_FIELDS: Readonly<Record<RevisableType, readonly string[]>> = {
  session_state: ["productVersion", "stage", "status", "outcome", "reason", "unsentPurpose"],
  // Raising or confirming the budget, or raising the output limit (§2.12, §4.6). Which of these
  // a revision may change depends on its reason: `GENERATION_CONFIG_CHANGES`.
  generation_config: ["budget", "reason", "settings", "settingsHash"],
  finding: ["status", "withdrawnReason"],
  conflict: ["findingIds", "status", "withdrawnReason", "resolvingDecisionId"],
  question: ["status", "unreachedReason"],
  recommendation_revision: [
    "kind",
    "operation",
    "target",
    "content",
    "rationale",
    "support",
    "references",
    "scope",
    "producedBy",
    "validationEvents",
    "status",
    "invalidatedReason",
    "secretRuleId",
  ],
  apply_attempt: ["state", "error", "resultHash", "endedAt"],
  // What the end adds to the `started` revision (§4.6).
  model_call: [
    "state",
    "returnedModel",
    "retainedResponseRef",
    "usage",
    "cost",
    "validationEvents",
    "counts",
    "correctedCitationRate",
    "citationsProposed",
    "questionOrder",
    "error",
    "endedAt",
    "durationMs",
  ],
  effort_interval: ["state", "leftAt"],
};

/**
 * What an invalidation of a recommendation revision changes (§4.4.1, §4.9 check 3):
 * `secretRuleId` only with the reason `secret_match`, which the record schema enforces.
 */
export const INVALIDATION_FIELDS: readonly string[] = [
  "status",
  "invalidatedReason",
  "secretRuleId",
];

/** The reasons a `generation_config` revision may give (§4.6). */
export const GENERATION_CONFIG_REASONS = [
  "budget_raised",
  "budget_confirmed",
  "output_limit_raised",
] as const;
export type GenerationConfigReason = (typeof GENERATION_CONFIG_REASONS)[number];

/**
 * What a `generation_config` revision may change, by its reason (§4.4.1, §4.9 check 3). Raising
 * the output limit changes `settings` only at `tokens.reservedOutputTokens`, which load and the
 * log check separately.
 */
export const GENERATION_CONFIG_CHANGES: Readonly<
  Record<GenerationConfigReason, readonly string[]>
> = {
  budget_raised: ["budget", "reason"],
  budget_confirmed: ["budget", "reason"],
  output_limit_raised: ["settings", "settingsHash", "reason"],
};

/** Never compared between revisions: the envelope, and what says how one follows another. */
export const REVISION_BOOKKEEPING: ReadonlySet<string> = new Set([
  "type",
  "id",
  "seq",
  "createdAt",
  "revision",
  "supersedes",
  "revisedBy",
]);

// --- Building blocks -------------------------------------------------------------------------

const HASH = /^sha256:[0-9a-f]{64}$/;
export const hash = z.custom<Hash>((value) => typeof value === "string" && HASH.test(value), {
  message: "a sha256:<64 hex> hash",
});

/** ISO 8601 UTC with milliseconds, as the injected clock gives it (§4.3). */
export const timestamp = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

/** An ID from the injected `IdSource`: the prefix, `_`, and an opaque suffix (§4.4.1). */
export const idWith = (prefix: string) => z.string().regex(new RegExp(`^${prefix}_[0-9A-Za-z-]+$`));

const recordId = (type: RecordTypeName) => idWith(RECORD_KINDS[type].record);
const lineageId = (prefix: string) => idWith(prefix);
const anyRecordId = z.string().regex(/^[a-z]+_[0-9A-Za-z-]+$/);

/** Content-addressed file in the session directory (§4.2). */
export const contentRef = z.string().regex(/^content\/sha256-[0-9a-f]{64}$/);

const count = z.int().min(0);
const lineNumber = z.int().min(1);
const nonEmpty = z.string().min(1);

/** A path, or its hash when the secret scan withholds the name (IMPL §1.7). */
export const recordedPath = z.union([
  z.strictObject({ path: z.string() }),
  z.strictObject({ pathHash: hash }),
]);

export const scope = z.union([
  z.strictObject({ kind: z.literal("repository") }),
  z.strictObject({ kind: z.literal("paths"), paths: z.array(z.string()).min(1) }),
]);

export const basis = z.enum(["documentation", "code_observation", "existing_guidance"]);

export const callPurpose = z.enum([
  "analyse",
  "analyse_expansion",
  "generate_questions",
  "recommend",
  "regenerate_recommendations",
]);

/** `producedBy` for a model call: the call's lineage ID (§4.4.1). */
const modelCallId = lineageId(RECORD_KINDS.model_call.lineage.prefix);
/**
 * The model call that appended a revision after the first, when one did: `producedBy` stays the
 * call that created the lineage (§4.4.1). Never repeated from the revision before.
 */
const revisedBy = modelCallId.optional();
const findingId = lineageId(RECORD_KINDS.finding.lineage.prefix);
const conflictId = lineageId(RECORD_KINDS.conflict.lineage.prefix);
const questionId = lineageId(RECORD_KINDS.question.lineage.prefix);

const envelope = <T extends RecordTypeName>(type: T) => ({
  type: z.literal(type),
  id: recordId(type),
  seq: z.int().min(1),
  createdAt: timestamp,
});

/** Revision fields. `supersedes` is absent on a first revision that replaces nothing. */
const revisioned = {
  revision: z.int().min(1),
  supersedes: z.array(anyRecordId).min(1).optional(),
};

/**
 * An item that failed validation (§4.4.3): the envelope, and only these fields. `proposed` is
 * the item exactly as written after the schema stage, its aliases and local keys unresolved.
 */
const failedFields = {
  status: z.literal("failed_validation"),
  itemKey: nonEmpty,
  /** The one rule that rejected it: an item stops at its first rejection (§3.5). */
  rejectedBy: z.tuple([nonEmpty]),
  proposed: z.json(),
};

// --- Session state and configuration (§4.4.1, DM §5) -----------------------------------------

export const stage = z.enum(["inspect", "clarify", "recommend", "review", "apply", "complete"]);
export const status = z.enum([
  "ready",
  "running",
  "awaiting_user",
  "blocked",
  "failed",
  "completed",
  "cancelled",
]);
export const outcome = z.enum(["applied", "no_change", "failed", "cancelled"]);

export const sessionStateRecord = z
  .strictObject({
    ...envelope("session_state"),
    ...revisioned,
    productVersion: nonEmpty,
    stage,
    status,
    outcome: outcome.optional(),
    /** Set when the change isn't a normal step. */
    reason: z.enum(["interrupted", "budget_reached", "stage_skipped"]).optional(),
    /**
     * With `budget_reached`, the purpose of the call the budget left unsent; with a
     * `stage_skipped` written because call 2 didn't fit (§1.10), `analyse_expansion`.
     */
    unsentPurpose: callPurpose.optional(),
  })
  .refine((r) => r.reason !== "budget_reached" || r.unsentPurpose !== undefined, {
    message: "budget_reached names the purpose it left unsent",
    path: ["unsentPurpose"],
  })
  .refine(
    (r) =>
      r.unsentPurpose === undefined ||
      r.reason === "budget_reached" ||
      (r.reason === "stage_skipped" && r.unsentPurpose === "analyse_expansion"),
    {
      message:
        "unsentPurpose is set only for budget_reached, or as analyse_expansion for stage_skipped",
      path: ["unsentPurpose"],
    },
  );

const snapshotSettings = z.strictObject({
  maxReadableFileBytes: z.int().min(1),
  userExclusions: z.array(z.string()),
  sessionStoragePath: z.string().optional(),
  includeIgnored: z.array(z.string()),
});

const contextSettings = z.strictObject({
  initialContextBytes: count,
  knownFactsBytes: count,
  tierCaps: z.strictObject({
    tier1: count,
    tier2: count,
    tier3: count,
    tier4: count,
    tier5: count,
  }),
  maxDestinationBytes: count,
  perFileCaps: z.strictObject({ tier2: count, tier3: count, tier5: count }),
  testReserveBytes: count,
  testExampleBytes: count,
  maxSourceFiles: count,
  sourceExtensions: z.array(z.string()),
  treeDepth: count,
  treeCollapseThreshold: count,
});

const outputTokens = z.int().min(1);

/** The token check's settings (§1.10), which change what it removes. */
const tokenSettings = z.strictObject({
  /** Per call, sent as `max_tokens`. */
  reservedOutputTokens: z.strictObject({
    analyse: outputTokens,
    analyse_expansion: outputTokens,
    generate_questions: outputTokens,
    recommend: outputTokens,
    regenerate_recommendations: outputTokens,
  }),
  /** A fraction of the model's input limit. */
  safetyMargin: z.number().min(0).lt(1),
});

/** The effective selection settings, whose canonical JSON gives `settingsHash` (IMPL §1.3). */
export const selectionSettings = z.strictObject({
  snapshot: snapshotSettings,
  context: contextSettings,
  tokens: tokenSettings,
});

/** `output_config.effort` (IMPL §3.7). */
export const effort = z.enum(["low", "medium", "high", "xhigh", "max"]);

export const generationConfigRecord = z
  .strictObject({
    ...envelope("generation_config"),
    ...revisioned,
    /**
     * Why a revision after the first was appended: raising or confirming the budget, or raising
     * the output limit (§4.6).
     */
    reason: z.enum(GENERATION_CONFIG_REASONS).optional(),
    settings: selectionSettings,
    settingsHash: hash,
    requestedModel: nonEmpty,
    /** Sent on every call; outside `settingsHash`, like the model (§3.7). */
    effort,
    /** The generation budget: a token ceiling, a cost ceiling in USD, both or neither. */
    budget: z.strictObject({
      maxTokens: z.int().min(1).optional(),
      maxCostUsd: z.number().positive().optional(),
    }),
    /** IMPL §1.8. Not part of `settingsHash`, which covers the initial context only. */
    expansion: z.strictObject({
      maxExpansionRequests: z.int().min(0).max(ANALYSE_COLLECTION_LIMITS.expansionRequests),
      expansionBytes: count,
      expansionEntryBytes: count,
    }),
    questionBudget: count,
    retainModelInputs: z.boolean(),
  })
  .refine((r) => r.revision === 1 || r.reason !== undefined, {
    message: "a revision after the first gives its reason",
    path: ["reason"],
  });

// --- Snapshot (DM §6.1, §7) ------------------------------------------------------------------

const entryKind = z.enum(["file", "directory", "symlink", "other"]);
const failureReason = z.enum(["not_found", "permission_denied", "not_regular_file", "io_error"]);
const readFailureReason = z.union([failureReason, z.literal("path_not_utf8")]);
const listedOnlyReason = z.enum(["too_large", "contains_nul", "not_utf8"]);
const gitUnknownReason = z.enum([
  "not_inspected",
  "git_missing",
  "git_too_old",
  "not_a_repository",
  "unsafe_repository",
  "git_error",
]);

export const snapshotFile = z.union([
  z.strictObject({ path: z.string(), status: z.literal("read"), size: count, hash }),
  z.strictObject({
    path: z.string(),
    status: z.literal("listed_only"),
    size: count,
    hash,
    reason: listedOnlyReason,
  }),
  z.strictObject({
    path: z.string(),
    status: z.literal("ignored"),
    kind: z.literal("file"),
    size: count,
    hash,
  }),
  z.strictObject({ path: z.string(), status: z.literal("ignored"), kind: z.literal("directory") }),
  z.strictObject({
    path: z.string(),
    status: z.literal("excluded"),
    kind: entryKind,
    rule: z.string(),
  }),
  z.strictObject({ path: z.string(), status: z.literal("symlink"), target: z.string() }),
  z.strictObject({
    path: z.string(),
    status: z.literal("unreadable"),
    kind: entryKind,
    reason: readFailureReason,
  }),
]);

export const exclusionRule = z.strictObject({
  pattern: z.string(),
  source: z.enum(["default", "user", "session_storage"]),
  group: z.enum([
    "version_control",
    "dependencies",
    "build_output",
    "lockfiles",
    "secret_names",
    "personal_agent_config",
    "binary_and_media",
    "user",
    "session_storage",
  ]),
  except: z.array(z.string()).optional(),
  ignoreCase: z.boolean(),
});

const blockFields = {
  blockId: z.string(),
  headingPath: z.array(z.string()),
  sourceSpan: z.strictObject({ start: count, end: count }),
  hash,
};

export const guidanceBlock = z.union([
  z.strictObject({
    ...blockFields,
    type: z.enum(["heading", "paragraph", "code_block", "other"]),
  }),
  z.strictObject({
    ...blockFields,
    type: z.literal("list_item"),
    listMarker: z.strictObject({ indent: z.string(), marker: z.string() }),
  }),
]);

const destination = z.union([
  z.strictObject({ state: z.literal("absent") }),
  /** The bytes are in `content/`; never inlined (§4.3). */
  z.strictObject({
    state: z.literal("present"),
    contentRef,
    hash,
    blocks: z.array(guidanceBlock),
    lineEndings: z.strictObject({
      style: z.enum(["lf", "crlf", "cr", "mixed", "none"]),
      counts: z.strictObject({ lf: count, crlf: count, cr: count }),
    }),
    roundTrip: z.union([
      z.strictObject({ state: z.literal("verified") }),
      z.strictObject({
        state: z.literal("failed"),
        reason: z.enum([
          "parser_error",
          "span_order",
          "content_outside_blocks",
          "hash_mismatch",
          "duplicate_block_id",
          "rebuild_mismatch",
        ]),
      }),
    ]),
  }),
  z.strictObject({
    state: z.literal("unavailable"),
    reason: z.union([
      z.literal("symlink"),
      listedOnlyReason,
      z.literal("case_variant"),
      failureReason,
    ]),
  }),
]);

export const gitMetadata = z.union([
  z.strictObject({ state: z.literal("unknown"), reason: gitUnknownReason }),
  z.strictObject({
    state: z.literal("known"),
    objectFormat: z.enum(["sha1", "sha256"]),
    commit: z.string().nullable(),
    workingTreeDirty: z.union([z.boolean(), z.literal("unknown")]),
    modifiedPaths: z.array(z.string()),
    deletedPaths: z.array(z.string()),
    untrackedCount: count,
    uncomparedPaths: z.array(z.string()),
    submodules: z.array(z.string()),
  }),
]);

export const ignoreRules = z.union([
  z.strictObject({ state: z.literal("applied") }),
  z.strictObject({ state: z.literal("not_applied"), reason: gitUnknownReason }),
]);

/** Immutable. A refresh appends a new snapshot (DM §6.1); the latest is active (§4.4.2). */
export const snapshotRecord = z.strictObject({
  ...envelope("snapshot"),
  capturedAt: timestamp,
  scope: z.strictObject({ roots: z.array(z.string()) }),
  exclusions: z.array(exclusionRule),
  files: z.array(snapshotFile),
  destination,
  readFailures: z.array(z.strictObject({ path: z.string(), reason: readFailureReason })),
  stability: z.union([
    z.strictObject({ state: z.literal("stable") }),
    z.strictObject({ state: z.literal("unstable"), changedPaths: z.array(z.string()) }),
  ]),
  git: gitMetadata,
  ignoreRules,
});

// --- Evidence and content notices (DM §6.2, IMPL §3.3.2 step 10, §4.5) -----------------------

const snapshotId = recordId("snapshot");
const lineRangeText = z.string().regex(/^[1-9][0-9]*-[1-9][0-9]*$/);

export const evidenceRecord = z.union([
  z
    .strictObject({
      ...envelope("evidence"),
      snapshotId,
      kind: z.literal("lines"),
      path: z.string(),
      fileHash: hash,
      lineStart: lineNumber,
      lineEnd: lineNumber,
      excerpt: z.string(),
      basis,
      /** A `CIT-R01` correction records both ranges (DM §6.2). */
      correction: z
        .strictObject({ originalLines: lineRangeText, correctedLines: lineRangeText })
        .optional(),
      /** A citation code added, not the model, and the rule that added it (DM §6.2). */
      added: z.strictObject({ rule: z.literal("SUP-R01") }).optional(),
    })
    .refine((r) => r.added === undefined || r.correction === undefined, {
      message: "an added citation has no corrected range",
    })
    .refine((r) => r.added === undefined || r.lineStart === r.lineEnd, {
      message: "an added citation is one line",
    }),
  z.strictObject({
    ...envelope("evidence"),
    snapshotId,
    kind: z.literal("entry"),
    path: z.string(),
    fileHash: hash,
    basis: z.literal("code_observation"),
  }),
  /** The file-list check behind an accepted absence claim. No path, hash, lines or excerpt. */
  z.strictObject({
    ...envelope("evidence"),
    snapshotId,
    kind: z.literal("absence_check"),
    /** After the path normalisation of IMPL §1.11. */
    pathGlob: z.string(),
    /** In path order; a withheld one by hash. */
    unenteredDirectories: z.array(recordedPath),
    basis: z.literal("code_observation"),
  }),
]);

/** Immutable. Refers to the snapshot, which stays immutable. Never changes behaviour. */
export const contentNoticeRecord = z.strictObject({
  ...envelope("content_notice"),
  snapshotId,
  modelCallId,
  /** The `T` or `E` alias the notice named, resolved by code to the path and hash below. */
  item: z.string(),
  path: z.string(),
  fileHash: hash,
  lineStart: lineNumber,
  lineEnd: lineNumber,
  description: z.string(),
});

// --- Findings (DM §6.3, IMPL §4.4.3, §4.5) ---------------------------------------------------

const findingProducedBy = z.union([modelCallId, z.literal("deterministic")]);
const findingStatus = z.enum(["active", "withdrawn"]);
const findingWithdrawnReason = z.enum(["withdrawn_by_model"]);

const findingRevision = {
  ...envelope("finding"),
  findingId,
  ...revisioned,
  snapshotId,
  producedBy: findingProducedBy,
  status: findingStatus,
  withdrawnReason: findingWithdrawnReason.optional(),
  revisedBy,
  evidenceIds: z.array(recordId("evidence")),
};

/** A citation as proposed that failed, or was merged into an earlier one (`CIT-009`). */
export const failedCitation = z.strictObject({
  item: z.string(),
  lines: z.string(),
  quote: z.string(),
  rejectedBy: z.array(nonEmpty).min(1),
});

const commandKind = z.enum(["script", "target", "recipe", "task"]);

/** What a known fact records about its source (IMPL §3.2.5). */
export const knownFactDetail = z.union([
  z.strictObject({
    type: z.literal("agent_configuration"),
    path: z.string(),
    importedBy: z.string().optional(),
  }),
  z.strictObject({
    type: z.literal("workspace_package"),
    path: z.string(),
    declaredIn: z.string(),
  }),
  z.strictObject({
    type: z.literal("command"),
    file: z.string(),
    kind: commandKind,
    name: z.string(),
    status: z.literal("found_not_run"),
  }),
]);

export const gapCoverage = z.union([
  z.strictObject({ state: z.literal("inspected") }),
  z.strictObject({
    state: z.literal("not_inspected"),
    entries: z.array(recordedPath),
    directories: z.array(recordedPath),
  }),
]);

const gapType = z.enum([
  "no_command",
  "no_documentation",
  "undetermined_ownership",
  "undetermined_convention",
  "other",
]);

const claimFinding = z.strictObject({
  ...findingRevision,
  kind: z.literal("claim"),
  statement: z.string(),
  mode: z.enum(["descriptive", "prescriptive"]),
  scope,
  /** Derived from the evidence: the set of its bases (IMPL §3.2.4). */
  basis: z.array(basis).min(1),
  evidenceIds: z.array(recordId("evidence")).min(1),
  uncertainty: z.string().optional(),
  /** Model-produced findings only (DM §6.3). */
  droppedCitations: count.optional(),
  failedCitations: z.array(failedCitation).optional(),
  /** Known facts only. */
  fact: knownFactDetail.optional(),
});

const gapFinding = z.strictObject({
  ...findingRevision,
  kind: z.literal("gap"),
  statement: z.string(),
  gapType,
  /** Shown names; withheld ones are in `relatedPathHashes` (IMPL §1.7). */
  relatedPaths: z.array(z.string()),
  relatedPathHashes: z.array(hash).optional(),
  coverage: gapCoverage,
});

const absenceFinding = z.strictObject({
  ...findingRevision,
  kind: z.literal("absence"),
  /** Written by code, never by the model (IMPL §1.11). */
  statement: z.string(),
  /** The glob as the model wrote it, as the statement quotes it. */
  pathGlob: z.string(),
  /** The model's reason, not shown as the claim. */
  reason: z.string(),
  basis: z.tuple([z.literal("code_observation")]),
  evidenceIds: z.tuple([recordId("evidence")]),
});

const failedFinding = z.strictObject({
  ...envelope("finding"),
  ...failedFields,
  kind: z.enum(["claim", "gap", "absence"]),
  producedBy: modelCallId,
});

const withdrawnHasReason = (r: { status: string; withdrawnReason?: string | undefined }) =>
  (r.status === "withdrawn") === (r.withdrawnReason !== undefined);
const withdrawnMessage = { message: "withdrawnReason is set exactly when withdrawn" };
const revisedLater = (r: { revision: number; revisedBy?: string | undefined }) =>
  r.revisedBy === undefined || r.revision > 1;
const revisedMessage = { message: "revisedBy is set only on a revision after the first" };

export const findingRecord = z.union([
  claimFinding.refine(withdrawnHasReason, withdrawnMessage).refine(revisedLater, revisedMessage),
  gapFinding.refine(withdrawnHasReason, withdrawnMessage).refine(revisedLater, revisedMessage),
  absenceFinding.refine(withdrawnHasReason, withdrawnMessage).refine(revisedLater, revisedMessage),
  failedFinding,
]);

// --- Conflicts (DM §6.5, IMPL §4.5) ----------------------------------------------------------

export const conflictWithdrawnReason = z.enum([
  "withdrawn_by_model",
  "member_withdrawn",
  "members_merged",
  "sources_not_distinct",
]);

const conflictRevision = z
  .strictObject({
    ...envelope("conflict"),
    conflictId,
    ...revisioned,
    snapshotId,
    producedBy: modelCallId,
    revisedBy,
    findingIds: z.array(findingId).min(2),
    description: z.string(),
    status: z.enum(["unresolved", "resolved", "withdrawn"]),
    withdrawnReason: conflictWithdrawnReason.optional(),
    resolvingDecisionId: recordId("decision").optional(),
  })
  .refine(withdrawnHasReason, withdrawnMessage)
  .refine(revisedLater, revisedMessage)
  .refine((r) => (r.status === "resolved") === (r.resolvingDecisionId !== undefined), {
    message: "resolvingDecisionId is set exactly when resolved",
  })
  .refine((r) => r.resolvingDecisionId === undefined || r.revisedBy === undefined, {
    message: "a revision the developer causes names its decision, not revisedBy",
  });

const failedConflict = z.strictObject({
  ...envelope("conflict"),
  ...failedFields,
  producedBy: modelCallId,
});

export const conflictRecord = z.union([conflictRevision, failedConflict]);

// --- Questions and decisions (DM §8) ---------------------------------------------------------

const questionRevision = z
  .strictObject({
    ...envelope("question"),
    questionId,
    ...revisioned,
    producedBy: modelCallId,
    prompt: z.string(),
    reason: z.string(),
    findingIds: z.array(findingId),
    conflictIds: z.array(conflictId),
    gapIds: z.array(findingId),
    /** Suggested answers; always presented as suggestions. */
    options: z.array(z.strictObject({ label: z.string() })),
    scope,
    status: z.enum(["open", "answered", "skipped", "unreached"]),
    unreachedReason: z.enum(["session_ended", "budget"]).optional(),
  })
  .refine((r) => (r.status === "unreached") === (r.unreachedReason !== undefined), {
    message: "unreachedReason is set exactly when unreached",
  })
  // As the model output's `resolves` (1–10, IMPL §3.3.4): a question is about something.
  .refine((r) => r.findingIds.length + r.conflictIds.length + r.gapIds.length > 0, {
    message: "a question resolves at least one finding, gap or conflict",
  });

const failedQuestion = z.strictObject({
  ...envelope("question"),
  ...failedFields,
  producedBy: modelCallId,
});

export const questionRecord = z.union([questionRevision, failedQuestion]);

/** No lineage: a correction is a new decision whose `supersedes` names the old one (DM §8.2). */
export const decisionRecord = z
  .strictObject({
    ...envelope("decision"),
    statement: z.string(),
    scope,
    exceptions: z.array(z.string()),
    questionId: questionId.optional(),
    conflictId: conflictId.optional(),
    /** Set on a `developer_correction` of a finding, which is then corrected (IMPL §4.5). */
    findingId: findingId.optional(),
    origin: z.enum(["answered_question", "developer_correction"]),
    actor: nonEmpty,
    decidedAt: timestamp,
    supersedes: z.tuple([recordId("decision")]).optional(),
  })
  .refine((r) => r.findingId === undefined || r.origin === "developer_correction", {
    message: "only a developer_correction names a finding",
  });

// --- Items that failed validation (§4.4.3) ---------------------------------------------------

// --- Recommendations (DM §9.1, IMPL §4.4.1) --------------------------------------------------

const recommendationId = lineageId(RECORD_KINDS.recommendation_revision.lineage.prefix);
const recommendationProducedBy = z.union([modelCallId, z.literal("developer_edit")]);

/** A captured block, by ID and hash in the snapshot active when the revision was created. */
const blockRef = z.strictObject({ blockId: nonEmpty, blockHash: hash });

export const recommendationTarget = z.union([
  z.strictObject({ kind: z.literal("block"), ...blockRef.shape }),
  z.strictObject({ kind: z.literal("after"), ...blockRef.shape }),
  z.strictObject({ kind: z.literal("section"), ...blockRef.shape }),
  z.strictObject({
    kind: z.literal("newSection"),
    heading: z.string(),
    after: blockRef.optional(),
  }),
]);

/** Typed: a finding by lineage ID, so REC-001 sees its current state; a decision by record ID. */
export const recommendationSupport = z.union([
  z.strictObject({ kind: z.literal("finding"), findingId }),
  z.strictObject({ kind: z.literal("decision"), decisionId: recordId("decision") }),
]);

export const structuredReference = z.union([
  z.strictObject({
    kind: z.literal("path"),
    value: z.string(),
    supportingFindingId: findingId,
    evidenceId: recordId("evidence"),
    verification: z.literal("exists_in_snapshot"),
  }),
  z.strictObject({
    kind: z.literal("command"),
    value: z.string(),
    supportingFindingId: findingId,
    evidenceId: recordId("evidence"),
    verification: z.literal("found_not_run"),
  }),
  // A command a current decision states in inline code (IMPL §3.3.5, REF-003): no evidence.
  z.strictObject({
    kind: z.literal("command"),
    value: z.string(),
    supportingDecisionId: recordId("decision"),
    verification: z.literal("stated_by_developer"),
  }),
]);

export const invalidatedReason = z.enum([
  "revalidation_failed",
  "not_reconsidered",
  "dropped_by_model",
  "secret_match",
  "target_changed",
]);

/** A secret-scan rule ID (§1.7). Never the matched text. */
const secretRuleId = nonEmpty;

/** A model-produced revision's events are on its model call (DM §9.1). */
function onlyEditsHoldEvents(r: { validationEvents?: unknown; producedBy: string }): boolean {
  return r.validationEvents === undefined || r.producedBy === "developer_edit";
}
const eventsMessage = { message: "only a developer_edit revision holds its own validationEvents" };

const recommendationRevision = z
  .strictObject({
    ...envelope("recommendation_revision"),
    recommendationId,
    ...revisioned,
    kind: z.enum(["fact", "policy"]),
    operation: z.enum(["add", "revise", "remove"]),
    target: recommendationTarget,
    content: z.string().optional(),
    rationale: z.string(),
    support: z.array(recommendationSupport).min(1),
    references: z.array(structuredReference),
    scope,
    producedBy: recommendationProducedBy,
    /** Set only by an invalidation a model call causes (§4.4.1). */
    revisedBy,
    /** A `developer_edit` revision's own events; a model's are on its call (DM §9.1). */
    validationEvents: z.array(z.lazy(() => validationEvent)).optional(),
    status: z.enum(["valid", "invalidated"]),
    invalidatedReason: invalidatedReason.optional(),
    /** The rule a `secret_match` invalidation matched (§1.7). */
    secretRuleId: secretRuleId.optional(),
  })
  .refine((r) => (r.status === "invalidated") === (r.invalidatedReason !== undefined), {
    message: "invalidatedReason is set exactly when invalidated",
  })
  .refine((r) => (r.invalidatedReason === "secret_match") === (r.secretRuleId !== undefined), {
    message: "secretRuleId is set exactly when the reason is secret_match",
    path: ["secretRuleId"],
  })
  .refine((r) => r.revisedBy === undefined || r.status === "invalidated", {
    message: "only an invalidation sets revisedBy",
  })
  .refine((r) => (r.operation === "remove") === (r.content === undefined), {
    message: "content is set exactly for add and revise",
  })
  .refine(onlyEditsHoldEvents, eventsMessage);

/**
 * A recommendation revision that failed validation keeps its lineage, so one recommendation's
 * history stays together, and supersedes nothing (§4.4.3).
 */
const failedRecommendationRevision = z.strictObject({
  ...envelope("recommendation_revision"),
  recommendationId,
  revision: z.int().min(1),
  ...failedFields,
  producedBy: recommendationProducedBy,
  /** A failed `developer_edit` keeps its events, since no model call holds them. */
  validationEvents: z.array(z.lazy(() => validationEvent)).optional(),
});

export const recommendationRevisionRecord = z.union([
  recommendationRevision,
  failedRecommendationRevision.refine(onlyEditsHoldEvents, eventsMessage),
]);

/** One accepted `heldBack` entry (§3.3.5): blocked by questions and conflicts, by lineage ID. */
export const heldBackRecord = z.strictObject({
  ...envelope("held_back"),
  topic: z.string(),
  blockedBy: z.array(z.union([questionId, conflictId])).min(1),
  modelCallId,
});

/** An accepted `noChangeReason` (REC-009). */
export const noChangeReasonRecord = z.strictObject({
  ...envelope("no_change_reason"),
  reason: z.string(),
  modelCallId,
});

/**
 * Immutable (DM §9.2): the developer's choice for one exact revision. The latest per
 * `recommendationId` is current, and counts only while its revision is (§4.4.2).
 */
export const selectionRecord = z.strictObject({
  ...envelope("selection"),
  recommendationId,
  revisionId: recordId("recommendation_revision"),
  state: z.enum(["pending", "accepted", "rejected"]),
  actor: nonEmpty,
  selectedAt: timestamp,
});

// --- Artifact revisions and reviews (DM §9.4, §10) -------------------------------------------

/**
 * One change in the proposed file (DM §9.4), in file order: a `revise` or `remove` names its
 * original block, by block ID in the artifact's snapshot; new content its bytes in the proposal.
 */
export const attributionEntry = z
  .strictObject({
    revisionId: recordId("recommendation_revision"),
    operation: z.enum(["add", "revise", "remove"]),
    originalBlockId: nonEmpty.optional(),
    proposedSpan: z.strictObject({ start: count, end: count }).optional(),
  })
  .refine((e) => (e.operation === "add") === (e.originalBlockId === undefined), {
    message: "a revise or remove names its original block, and an add doesn't",
  })
  .refine((e) => (e.operation === "remove") === (e.proposedSpan === undefined), {
    message: "new content has a proposed span, and a removal doesn't",
  });

/**
 * Immutable (DM §9.4): an assembled proposal. `revision` numbers the session's artifact revisions
 * from 1. The content is in a content-addressed file (§4.2).
 */
export const artifactRevisionRecord = z.strictObject({
  ...envelope("artifact_revision"),
  revision: z.int().min(1),
  snapshotId,
  targetPath: z.literal("CLAUDE.md"),
  /** `absent`, or the hash of the snapshot's destination, whose bytes are in the snapshot. */
  original: z.union([z.literal("absent"), hash]),
  proposedContent: contentRef,
  proposedHash: hash,
  /** The accepted recommendation revisions used, in the order of their recommendations. */
  selectedRevisionIds: z.array(recordId("recommendation_revision")).min(1),
  /** The current decision versions those revisions depend on. */
  decisionIds: z.array(recordId("decision")),
  attribution: z.array(attributionEntry).min(1),
});

/** Immutable (DM §10). An approval of the exact content hash the developer was shown. */
export const reviewRecord = z.strictObject({
  ...envelope("review"),
  artifactRevisionId: recordId("artifact_revision"),
  contentHash: hash,
  outcome: z.enum(["approved", "rejected"]),
  actor: nonEmpty,
  reviewedAt: timestamp,
  comment: z.string().optional(),
});

// --- Apply attempts (DM §11.1, §11.2) --------------------------------------------------------

const findingLineage = lineageId(RECORD_KINDS.finding.lineage.prefix);

/** One blocking freshness rule that held (DM §11.1), as `checkFreshness` gives it. */
export const freshnessBlocker = z.union([
  z.strictObject({
    rule: z.literal("destination"),
    from: z.union([z.literal("absent"), hash]),
    to: z.union([z.literal("absent"), z.literal("unavailable"), hash]),
  }),
  z.strictObject({
    rule: z.literal("cited_file"),
    path: z.string(),
    change: z.enum(["changed", "removed"]),
    findingId: findingLineage,
  }),
  z.strictObject({
    rule: z.literal("missing_reference"),
    value: z.string(),
    revisionId: recordId("recommendation_revision"),
  }),
  z.strictObject({
    rule: z.literal("scope"),
    path: z.string(),
    change: z.enum(["added", "removed"]),
    findingId: findingLineage,
  }),
]);

/**
 * The freshness result an attempt records (DM §11.2): fresh, warnings the developer acknowledged,
 * or blocked. An unacknowledged warning starts no attempt.
 */
export const recordedFreshness = z.union([
  z.strictObject({ state: z.literal("fresh") }),
  z.strictObject({ state: z.literal("acknowledged"), changedPaths: z.array(z.string()).min(1) }),
  z.strictObject({
    state: z.literal("blocked"),
    blockers: z.array(freshnessBlocker).min(1),
    changedPaths: z.array(z.string()),
  }),
]);

/** What the destination held when an attempt failed or needs recovery. */
const observedDestination = z.union([z.literal("absent"), z.literal("unavailable"), hash]);

/**
 * Why an attempt failed or needs recovery. Code-written; `detail` is the storage adapter's
 * failure reason, never file content.
 */
export const applyError = z.union([
  z.strictObject({ reason: z.literal("interrupted_before_write") }),
  z.strictObject({ reason: z.literal("destination_changed"), destination: observedDestination }),
  z.strictObject({ reason: z.literal("write_failed"), detail: nonEmpty }),
  z.strictObject({ reason: z.literal("result_mismatch"), destination: observedDestination }),
  z.strictObject({ reason: z.literal("destination_conflict"), destination: observedDestination }),
]);

const applyFields = {
  ...envelope("apply_attempt"),
  applyAttemptId: lineageId(RECORD_KINDS.apply_attempt.lineage.prefix),
  artifactRevisionId: recordId("artifact_revision"),
  /** The usable approval it wrote under (DM §10). */
  reviewId: recordId("review"),
  /** The artifact's `original`: the destination's hash, or `absent`. */
  expectedOriginal: z.union([z.literal("absent"), hash]),
  /** The artifact's `proposedHash`. */
  intendedHash: hash,
  freshness: recordedFreshness,
  startedAt: timestamp,
};

/** Unknown, with the reason `interrupted`, when recovery records it (§4.6 "unknown is never zero"). */
const endedAt = z.union([
  z.strictObject({ state: z.literal("known"), value: timestamp }),
  z.strictObject({ state: z.literal("unknown"), reason: z.literal("interrupted") }),
]);

/**
 * DM §11.2. `started` is saved before the temporary file is written; each later state is a new
 * revision, recovery included. A blocked freshness check records one `blocked` revision and
 * nothing is written.
 */
export const applyAttemptRecord = z.union([
  z.strictObject({
    ...applyFields,
    revision: z.literal(1),
    state: z.literal("started"),
    freshness: z.union([recordedFreshness.options[0], recordedFreshness.options[1]]),
  }),
  z.strictObject({
    ...applyFields,
    revision: z.literal(1),
    state: z.literal("blocked"),
    freshness: recordedFreshness.options[2],
    endedAt,
  }),
  z.strictObject({
    ...applyFields,
    revision: z.literal(2),
    supersedes: z.tuple([recordId("apply_attempt")]),
    freshness: z.union([recordedFreshness.options[0], recordedFreshness.options[1]]),
    state: z.literal("succeeded"),
    /** The destination's hash after the write. */
    resultHash: hash,
    endedAt,
  }),
  z.strictObject({
    ...applyFields,
    revision: z.literal(2),
    supersedes: z.tuple([recordId("apply_attempt")]),
    freshness: z.union([recordedFreshness.options[0], recordedFreshness.options[1]]),
    state: z.enum(["failed", "recovery_required"]),
    error: applyError,
    endedAt,
  }),
]);

/** Collections with no record type of their own (§4.4.3). */
export const failedItemCollection = z.enum([
  "revisions",
  "expansionRequests",
  "contentNotices",
  "heldBack",
  "actions",
  "noChangeReason",
]);

export const failedItemRecord = z.strictObject({
  ...envelope("failed_item"),
  ...failedFields,
  collection: failedItemCollection,
  producedBy: modelCallId,
});

// --- Model calls (§4.6, DM §13.1) ------------------------------------------------------------

/** A measurement that can be missing (§4.1): unknown is never zero. */
export const known = <T extends z.ZodType>(value: T) =>
  z.union([
    z.strictObject({ state: z.literal("known"), value }),
    z.strictObject({ state: z.literal("unknown"), reason: nonEmpty }),
  ]);

/** A total of parts, any of which may be unknown (§4.10.1 "Totals and unknowns"). */
export const total = z.union([
  z.strictObject({ state: z.literal("known"), value: z.number().min(0) }),
  z.strictObject({
    state: z.literal("unknown"),
    reason: nonEmpty,
    knownPartsSum: z.number().min(0),
  }),
]);

const aliasKind = z.enum(["T", "E", "F", "C", "Q", "D", "R", "B"]);

/** IMPL §3.2.1. `F`, `C`, `Q`, `D` and `R` targets are record IDs: the exact revisions sent. */
const ALIAS_TARGET_KINDS: Readonly<Record<z.infer<typeof aliasKind>, string>> = {
  T: "item",
  E: "item",
  F: "record",
  C: "record",
  Q: "record",
  D: "record",
  R: "record",
  B: "block",
};

export const aliasTable = z.strictObject({
  call: callPurpose,
  entries: z.array(
    z
      .strictObject({
        alias: nonEmpty,
        kind: aliasKind,
        target: z.union([
          z.strictObject({ kind: z.literal("item"), itemId: nonEmpty }),
          z.strictObject({ kind: z.literal("record"), recordId: anyRecordId }),
          z.strictObject({ kind: z.literal("block"), blockId: z.string(), hash }),
        ]),
      })
      .refine((e) => ALIAS_TARGET_KINDS[e.kind] === e.target.kind, {
        message: "an alias's target is of its kind: T and E items, B blocks, others records",
      }),
  ),
});

/** IMPL §3.5. No text from the response. */
export const validationEvent = z.strictObject({
  itemKey: nonEmpty,
  stage: z.enum(["schema", "item", "cross_item"]),
  rule: nonEmpty,
  outcome: z.enum(["rejected", "corrected", "relabelled"]),
  detail: z.string(),
  // JSON, as the file is; `unknown` so the pipeline's events can be stored as they are.
  original: z.unknown().optional(),
});

const inputsRef = z.string().regex(/^inputs\/sha256-[0-9a-f]{64}\.json$/);
const responsesRef = z.string().regex(/^responses\/sha256-[0-9a-f]{64}\.json$/);

const manifestTier = z.union([
  z.strictObject({
    tier: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(5)]),
    capBytes: count,
    budgetBytes: count,
    usedBytes: count,
    items: count,
    skipped: count,
    testExamples: count.optional(),
  }),
  z.strictObject({ tier: z.literal(4), capBytes: count, usedBytes: count, treeDepth: count }),
]);

/** One removal by the token check, in the order made (IMPL §1.10, §1.13). */
const reduction = z.union([
  z.strictObject({
    step: z.enum(["tier5", "tier2", "tier1", "excerpt"]),
    id: nonEmpty,
    path: z.string(),
    bytes: count,
  }),
  z.strictObject({
    step: z.enum(["tier5", "tier2", "tier1", "excerpt"]),
    id: nonEmpty,
    pathHash: hash,
    bytes: count,
  }),
  z.strictObject({ step: z.literal("tree_depth"), treeDepth: count }),
]);

/** What the token check counted and removed (IMPL §1.10, §1.13). */
const tokenCheck = z.strictObject({
  model: nonEmpty,
  method: z.enum(["provider_count", "estimate"]),
  inputTokens: count,
  reservedOutputTokens: z.int().min(1),
  contextLimit: z.int().min(1),
  reductions: z.array(reduction),
});

/**
 * IMPL §1.13: paths, hashes and reasons, never source content. `tokenCheck` is null until the
 * token check (§1.10) runs, and `expansion` until the expansion round (§1.8) records its own.
 */
export const inputManifest = z.strictObject({
  manifestVersion: z.literal(2),
  algorithmVersion: nonEmpty,
  secretRulesVersion: nonEmpty,
  declarationPatternsVersion: nonEmpty,
  settingsHash: hash,
  snapshotId,
  contextHash: hash,
  retainedInputRef: inputsRef.nullable(),
  budget: z.strictObject({ initialContextBytes: count, usedBytes: count }),
  knownFacts: z.strictObject({
    capBytes: count,
    usedBytes: count,
    facts: count,
    leftOut: count,
  }),
  tokenCheck: tokenCheck.nullable(),
  tiers: z.array(manifestTier),
  items: z.array(
    z.strictObject({
      id: nonEmpty,
      path: z.string(),
      fileHash: hash,
      reason: nonEmpty,
      excerpt: z.boolean(),
      includedLines: z.string(),
      totalLines: count,
      bytes: count,
    }),
  ),
  skipped: z.array(
    z.union([
      z.strictObject({ path: z.string(), reason: nonEmpty }),
      z.strictObject({ pathHash: hash, reason: nonEmpty }),
    ]),
  ),
  excluded: z.array(
    z.union([
      z.strictObject({ path: z.string(), rule: z.string() }),
      z.strictObject({ pathHash: hash, rule: z.string() }),
      z.strictObject({ path: z.string(), reason: z.string().regex(/^secret-scan:/) }),
      z.strictObject({ pathHash: hash, reason: z.string().regex(/^secret-scan:/) }),
    ]),
  ),
  ignoreRules,
  ignored: z.array(recordedPath),
  /** Call 2 only: the round's `expansion_round` record, by record ID (§1.8, §1.13). */
  expansion: z.strictObject({ expansionRoundId: recordId("expansion_round") }).nullable(),
});

/** The limits in force when the call was sent, and the spend the §3.6 check counted (§4.6). */
export const callBudget = z.strictObject({
  maxTokens: z.int().min(1).optional(),
  maxCostUsd: z.number().positive().optional(),
  spentCostUsd: total,
  spentTokens: total,
});

const modelCallStartedFields = {
  ...envelope("model_call"),
  modelCallId,
  purpose: callPurpose,
  /** The sends for one step, from 1. */
  attempt: z.int().min(1),
  /** The previous attempt's `modelCallId`. */
  retryOf: modelCallId.optional(),
  requestedModel: nonEmpty,
  /** The `anthropic-version` the SDK sends (§3.7). */
  apiVersion: nonEmpty,
  /** The price table used for `estimatedCost` and `cost` (§4.6). */
  priceTable: z.strictObject({ version: nonEmpty, date: z.iso.date() }),
  promptVersion: nonEmpty,
  promptHash: hash,
  schemaVersion: nonEmpty,
  schemaHash: hash,
  validatorVersion: nonEmpty,
  detectorVersion: nonEmpty,
  inputManifest,
  retainedInputRef: inputsRef.nullable(),
  aliases: aliasTable,
  budget: callBudget,
  /** The §3.6 estimate in USD: for the budget only, never reported as the call's cost. */
  estimatedCost: known(z.number().min(0)),
  /** The §3.6 estimate in tokens: for the budget only, never reported as the call's usage. */
  estimatedTokens: known(count),
  startedAt: timestamp,
};

/** Why no response was parsed (§3.5, §3.6). */
const unparsedReason = z.enum(["truncated", "refusal", "unexpected_stop", "no_response"]);

const correctedCitationRate = z.union([
  z.strictObject({
    state: z.literal("known"),
    corrected: count,
    checked: z.int().min(1),
    rate: z.number().min(0).max(1),
  }),
  z.strictObject({
    state: z.literal("unknown"),
    reason: z.union([z.enum(["schema_failed", "no_citations"]), unparsedReason]),
  }),
]);

const citationsProposed = z.union([
  z.strictObject({ state: z.literal("known"), count }),
  z.strictObject({
    state: z.literal("unknown"),
    reason: z.union([z.literal("schema_failed"), unparsedReason]),
  }),
]);

const modelCallStarted = z.strictObject({
  ...modelCallStartedFields,
  revision: z.literal(1),
  state: z.literal("started"),
});

const modelCallEnded = z.strictObject({
  ...modelCallStartedFields,
  revision: z.literal(2),
  supersedes: z.tuple([recordId("model_call")]),
  state: z.enum(["completed", "failed", "interrupted"]),
  returnedModel: known(nonEmpty),
  retainedResponseRef: responsesRef.nullable(),
  usage: z.strictObject({
    input: known(count),
    output: known(count),
    cacheRead: known(count),
    cacheWrite: known(count),
  }),
  cost: known(
    z.strictObject({
      amount: z.number().min(0),
      currency: z.literal("USD"),
      /** The API reports usage, not cost, so a known cost is always priced from the table. */
      basis: z.literal("estimated"),
    }),
  ),
  validationEvents: z.array(validationEvent),
  counts: z.strictObject({
    /** Unknown when the response failed the schema or wasn't parsed (§3.5). */
    proposed: z.union([
      z.strictObject({ state: z.literal("known"), value: count }),
      z.strictObject({
        state: z.literal("unknown"),
        reason: z.union([z.enum(["schema_failed", "interrupted"]), unparsedReason]),
      }),
    ]),
    accepted: count,
    corrected: count,
    relabelled: count,
    rejectedByRule: z.record(nonEmpty, z.int().min(1)),
  }),
  /** `analyse` and `analyse_expansion` only (§3.2.2). */
  correctedCitationRate: correctedCitationRate.optional(),
  citationsProposed: citationsProposed.optional(),
  /** `generate_questions` only: the model's order, for ranking class 5 (§3.3.4). */
  questionOrder: z.array(nonEmpty).optional(),
  /** Code-generated, with no source content. */
  error: z.strictObject({ kind: nonEmpty, message: nonEmpty }).optional(),
  endedAt: known(timestamp),
  durationMs: known(count),
});

const CITED_PURPOSES: ReadonlySet<string> = new Set(["analyse", "analyse_expansion"]);

export const modelCallRecord = z
  .union([modelCallStarted, modelCallEnded])
  .refine((r) => (r.attempt === 1) === (r.retryOf === undefined), {
    message: "retryOf is set exactly when attempt is after the first",
    path: ["retryOf"],
  })
  .refine(
    (r) =>
      r.state === "started" ||
      CITED_PURPOSES.has(r.purpose) ||
      (r.correctedCitationRate === undefined && r.citationsProposed === undefined),
    { message: "only analyse and analyse_expansion record citation counts" },
  )
  .refine(
    (r) =>
      r.state === "started" || r.purpose === "generate_questions" || r.questionOrder === undefined,
    { message: "only generate_questions records questionOrder" },
  )
  // It may have been billed, so its end, usage and cost are never known, let alone zero (§4.6).
  .refine(
    (r) =>
      r.state !== "interrupted" ||
      [
        r.endedAt,
        r.durationMs,
        r.cost,
        r.usage.input,
        r.usage.output,
        r.usage.cacheRead,
        r.usage.cacheWrite,
      ].every((value) => value.state === "unknown"),
    { message: "an interrupted call's end, duration, usage and cost are unknown" },
  );

// --- Effort (§4.6, §2.13, DM §13.2) ----------------------------------------------------------

const effortFields = {
  ...envelope("effort_interval"),
  effortIntervalId: lineageId(RECORD_KINDS.effort_interval.lineage.prefix),
  /** The stage the developer was working on. */
  stage,
  enteredAt: timestamp,
};

export const effortIntervalRecord = z.union([
  z.strictObject({ ...effortFields, revision: z.literal(1), state: z.literal("open") }),
  z
    .strictObject({
      ...effortFields,
      revision: z.literal(2),
      supersedes: z.tuple([recordId("effort_interval")]),
      state: z.literal("closed"),
      /** Unknown, with the reason `interrupted`, for an interval closed on resume. */
      leftAt: known(timestamp),
    })
    .refine((r) => r.leftAt.state === "unknown" || r.leftAt.value >= r.enteredAt, {
      // Both are ISO 8601 UTC with milliseconds, so they compare as strings.
      message: "leftAt is not before enteredAt",
      path: ["leftAt"],
    }),
]);

/** The developer's corrected total, with a reason; a later one supersedes it (§2.13). */
export const effortCorrectionRecord = z.strictObject({
  ...envelope("effort_correction"),
  totalMs: count,
  reason: nonEmpty,
  supersedes: z.tuple([recordId("effort_correction")]).optional(),
});

/**
 * Written by `purge-inputs` (§4.8): the retained exchanges of every call before it may be gone.
 * Its place in `seq` is all it records.
 */
export const inputsPurgedRecord = z.strictObject({ ...envelope("inputs_purged") });

/**
 * An item whose text matched the secret scan (§1.7, §4.4.1): every revision of it, earlier or
 * later, is left out of current state and later calls. Never the matched text.
 */
export const secretWithheldRecord = z.strictObject({
  ...envelope("secret_withheld"),
  /** A finding, conflict or question lineage ID, or a decision's record ID. */
  itemId: z.string().regex(/^(fnd|conf|q|dec)_[0-9A-Za-z-]+$/),
  secretRuleId,
});

/** One of the secret scan's rule IDs (IMPL §1.7). */
const secretRuleIdOf = z.enum(SECRET_RULES.map((rule) => rule.id));

// --- The expansion round (IMPL §1.8, §1.13) --------------------------------------------------

const expansionItemFields = {
  id: z.string().regex(/^E-[1-9][0-9]*$/),
  fileHash: hash,
  excerpt: z.boolean(),
  includedLines: z.string(),
  totalLines: count,
  bytes: count,
};

/** A path, or its hash when the secret scan withholds the name (IMPL §1.7). */
const expansionItem = z.union([
  z.strictObject({ ...expansionItemFields, path: z.string() }),
  z.strictObject({ ...expansionItemFields, pathHash: hash }),
]);

const expansionKind = z.enum(["read", "search"]);

/**
 * Immutable, at most one per session: every expansion request of call 1, in response order, with
 * its outcome. `rule` is set exactly for a rejected request; `items` for an executed one, and
 * `matches` and `capped` for an executed search. Never matched text or content.
 */
export const expansionRoundRecord = z
  .strictObject({
    ...envelope("expansion_round"),
    snapshotId,
    /** Call 1, whose response held the requests. */
    modelCallId,
    budgetBytes: count,
    usedBytes: count,
    requests: z
      .array(
        z.union([
          z.strictObject({
            index: count,
            kind: expansionKind,
            outcome: z.literal("rejected"),
            /** A static or execution rule ID, or `secret-scan:<rule ID>`. */
            rule: z.union([
              z.string().regex(/^[A-Z]+-[0-9]{3}$/),
              z.enum(SECRET_RULES.map((rule) => `secret-scan:${rule.id}` as const)),
            ]),
          }),
          z.strictObject({
            index: count,
            kind: z.literal("read"),
            outcome: z.literal("executed"),
            items: z.array(expansionItem),
          }),
          z.strictObject({
            index: count,
            kind: z.literal("search"),
            outcome: z.literal("executed"),
            matches: z.int().min(0).max(MAX_MATCHES),
            capped: z.boolean(),
            items: z.array(expansionItem),
          }),
        ]),
      )
      .min(1),
    /** Files a secret match blocked for the rest of the session, in path order (§1.8). */
    blocked: z.array(
      z.union([
        z.strictObject({ path: z.string(), secretRuleId: secretRuleIdOf }),
        z.strictObject({ pathHash: hash, secretRuleId: secretRuleIdOf }),
      ]),
    ),
  })
  .superRefine((round, ctx) => {
    // Requests are every one of call 1's, in response order; `E` IDs run from 1 in execution
    // order; `usedBytes` is the items' total (IMPL §1.8, §1.13).
    let next = 1;
    let total = 0;
    round.requests.forEach((request, position) => {
      if (request.index !== position)
        ctx.addIssue({ code: "custom", message: `request ${position} has index ${request.index}` });
      if (request.outcome === "rejected") return;
      for (const item of request.items) {
        if (item.id !== `E-${next}`)
          ctx.addIssue({
            code: "custom",
            message: `${item.id} is out of order; expected E-${next}`,
          });
        next++;
        total += item.bytes;
      }
    });
    if (total !== round.usedBytes)
      ctx.addIssue({
        code: "custom",
        message: `usedBytes ${round.usedBytes} isn't the items' ${total}`,
      });
  });

// --- The file (§4.3) -------------------------------------------------------------------------

// A plain union: the finding, conflict, question and evidence variants are unions themselves.
export const sessionRecord = z.union([
  sessionStateRecord,
  generationConfigRecord,
  snapshotRecord,
  contentNoticeRecord,
  evidenceRecord,
  findingRecord,
  conflictRecord,
  questionRecord,
  decisionRecord,
  recommendationRevisionRecord,
  heldBackRecord,
  noChangeReasonRecord,
  selectionRecord,
  artifactRevisionRecord,
  reviewRecord,
  applyAttemptRecord,
  failedItemRecord,
  modelCallRecord,
  effortIntervalRecord,
  effortCorrectionRecord,
  inputsPurgedRecord,
  secretWithheldRecord,
  expansionRoundRecord,
]);

export const sessionHeader = z.strictObject({
  id: idWith("ses"),
  createdAt: timestamp,
  productVersion: nonEmpty,
  adapter: z.literal("claude-code"),
  outputScope: z.tuple([z.literal("root CLAUDE.md")]),
  /** `root` is the real path of the resolved root: the session's repository identity. */
  repository: z.strictObject({ name: z.string(), root: z.string() }),
  targetPath: z.literal("CLAUDE.md"),
});

export const sessionFile = z.strictObject({
  format: z.literal(SESSION_FORMAT),
  schemaVersion: z.literal(SESSION_SCHEMA_VERSION),
  /** The product version that last wrote the file. */
  writtenBy: nonEmpty,
  session: sessionHeader,
  records: z.array(sessionRecord),
});

export type SessionRecord = z.infer<typeof sessionRecord>;
export type SessionFile = z.infer<typeof sessionFile>;
export type SessionHeader = z.infer<typeof sessionHeader>;
export type RecordOf<T extends SessionRecord["type"]> = Extract<SessionRecord, { type: T }>;
export type FindingRecord = RecordOf<"finding">;
export type ConflictRecord = RecordOf<"conflict">;
export type EvidenceRecord = RecordOf<"evidence">;
export type ModelCallRecord = RecordOf<"model_call">;
export type EffortIntervalRecord = RecordOf<"effort_interval">;
export type Known<T> = { state: "known"; value: T } | { state: "unknown"; reason: string };
export type Total = z.infer<typeof total>;
export type CallBudget = z.infer<typeof callBudget>;
