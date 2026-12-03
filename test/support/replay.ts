import { readFileSync } from "node:fs";
import { join } from "node:path";
import { completedCallOne } from "../../scripts/live/rebuild.js";
import { callAliasTable } from "../../src/core/requests/build.js";
import { numberRecords, type RecordNumbering } from "../../src/core/requests/records.js";
import {
  questionValidationContext,
  type RecordsSnapshot,
  recommendValidationContext,
} from "../../src/core/run/contexts.js";
import { lineageOf } from "../../src/core/session/log.js";
import type { RecordOf, SessionRecord } from "../../src/core/session/records.js";
import { regenerationInput } from "../../src/core/session/regeneration.js";
import type { AliasTable } from "../../src/core/validation/aliases.js";
import { validateGenerateQuestions } from "../../src/core/validation/generate-questions.js";
import type { ValidationEvent } from "../../src/core/validation/pipeline.js";
import { validateRecommend } from "../../src/core/validation/recommend.js";
import { validateRegenerate } from "../../src/core/validation/regenerate.js";

// Replaying a saved live run's calls 3–5 through the current validator, for calibration (M6
// live-run protocol). Their validation contexts need only the records and the snapshot record's
// file list, exclusions and ignore rules, so the repository isn't read, call 1's context isn't
// rebuilt, and the manifest's algorithm version isn't checked: only `live-run` phases refuse a
// changed algorithm. Calls 1 and 2 need the content sent, which the replay contract step of M6
// is still to specify.

export const REPLAYABLE = [
  "generate_questions",
  "recommend",
  "regenerate_recommendations",
] as const;
export type ReplayableCall = (typeof REPLAYABLE)[number];

export interface Replay {
  readonly purpose: ReplayableCall;
  readonly seq: number;
  /** The table rebuilt from the records, which must equal the one the call recorded. */
  readonly aliases: AliasTable;
  readonly recordedAliases: AliasTable;
  readonly validatorVersion: string;
  readonly status: string;
  readonly events: readonly ValidationEvent[];
  readonly recordedEvents: readonly ValidationEvent[];
}

type Call = RecordOf<"model_call">;

/** Every completed call 3–5 of the run, replayed in order. */
export function replayRun(dir: string): Replay[] {
  const records = (
    JSON.parse(readFileSync(join(dir, "session.json"), "utf8")) as { records: SessionRecord[] }
  ).records;
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as {
    calls: {
      seq: number;
      modelCallId: string;
      purpose: string;
      state: string;
      response: string | null;
    }[];
  };
  const snapshot = records.filter((r): r is RecordOf<"snapshot"> => r.type === "snapshot").at(-1);
  if (snapshot === undefined) throw new Error("no snapshot");
  // The record as calls 3–5 read a snapshot: a parsed optional field may hold `undefined`.
  const listing: RecordsSnapshot = {
    files: snapshot.files,
    ignoreRules: snapshot.ignoreRules,
    exclusions: snapshot.exclusions.map(({ except, ...rule }) =>
      except === undefined ? rule : { ...rule, except },
    ),
  } as RecordsSnapshot;
  const byId = new Map(records.map((r) => [r.id, r]));
  const callOne = completedCallOne(records);
  if (callOne === undefined) throw new Error("call 1 didn't complete");
  const knownFactsSent = callOne.aliases.entries.flatMap((entry) => {
    if (entry.kind !== "F" || entry.target.kind !== "record") return [];
    const finding = byId.get(entry.target.recordId);
    return finding?.type === "finding" && "findingId" in finding ? [finding.findingId] : [];
  });
  const config = records
    .filter((r): r is RecordOf<"generation_config"> => r.type === "generation_config")
    .at(-1);

  return manifest.calls
    .filter(
      (c): c is typeof c & { purpose: ReplayableCall; response: string } =>
        c.state === "completed" &&
        c.response !== null &&
        (REPLAYABLE as readonly string[]).includes(c.purpose),
    )
    .map((entry) => {
      const calls = records.filter(
        (r): r is Call => r.type === "model_call" && r.modelCallId === entry.modelCallId,
      );
      const started = calls[0] as Call;
      const ended = calls.at(-1) as Call;
      const before = records.filter((r) => r.seq < started.seq);
      const recommendations = started.aliases.entries.flatMap((e) => {
        if (e.kind !== "R" || e.target.kind !== "record") return [];
        const revision = byId.get(e.target.recordId);
        return revision === undefined ? [] : [lineageOf(revision) as string];
      });
      const numbering: RecordNumbering = {
        call: entry.purpose,
        knownFactsSent,
        ...(entry.purpose === "regenerate_recommendations" ? { recommendations } : {}),
      };
      const numbered = numberRecords(before, numbering);
      const aliases = callAliasTable(entry.purpose, numbered, {
        records: before,
        destination: undefined,
      });
      const response = JSON.parse(readFileSync(join(dir, entry.response), "utf8")) as {
        content: { type: string; text?: string }[];
      };
      const text = response.content.find((b) => b.type === "text")?.text ?? "";
      const result =
        entry.purpose === "generate_questions"
          ? validateGenerateQuestions(
              text,
              questionValidationContext(listing, aliases, numbered, config?.questionBudget ?? 5),
            ).result
          : entry.purpose === "recommend"
            ? validateRecommend(
                text,
                recommendValidationContext(listing, aliases, numbered, before, undefined),
              ).result
            : validateRegenerate(text, {
                ...recommendValidationContext(listing, aliases, numbered, before, undefined),
                ...regenerationInput(before, undefined, aliases, recommendations),
              }).result;
      return {
        purpose: entry.purpose,
        seq: entry.seq,
        aliases,
        recordedAliases: started.aliases,
        validatorVersion: result.validatorVersion,
        status: result.status,
        events: result.events,
        recordedEvents: "validationEvents" in ended ? (ended.validationEvents ?? []) : [],
      };
    });
}
