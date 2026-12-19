import { comparePaths } from "../paths.js";
import type { ContentReader } from "../session/load.js";
import type { RecordOf, SessionFile } from "../session/records.js";
import { serialiseSession } from "../session/serialise.js";

// The run export (IMPL §4.10), for `aea export` and the live-run fixtures (M6 live-run protocol,
// step 5): each retained request and response as `<seq>-<call>.request.json` and
// `.response.json`, the content files the session names, the review document when there is one,
// a manifest, and `session.json` with its local root replaced by the repository's name. `<seq>`
// is the `seq` of the call's `started` revision, so each file names its record.
//
// It only builds the files. Whoever writes them runs `checkExport` (privacy.ts) over everything
// it writes first, so a refusal writes nothing (IMPL §4.10).

type ModelCall = RecordOf<"model_call">;

export interface ManifestCall {
  readonly seq: number;
  readonly modelCallId: string;
  readonly purpose: ModelCall["purpose"];
  readonly attempt: number;
  readonly retryOf?: string;
  readonly state: ModelCall["state"];
  readonly request: string;
  readonly response: string | null;
  readonly retainedInputRef: string | null;
  readonly retainedResponseRef: string | null;
  /** The fields `docs/V0.1.0_FREEZE.md` checks. */
  readonly versions: {
    readonly promptVersion: string;
    readonly promptHash: string;
    readonly schemaVersion: string;
    readonly schemaHash: string;
    readonly validatorVersion: string;
    readonly detectorVersion: string;
    readonly apiVersion: string;
    readonly priceTable: ModelCall["priceTable"];
  };
  readonly requestedModel: string;
  readonly returnedModel: unknown;
  readonly error?: unknown;
  readonly counts?: unknown;
  readonly validationEvents?: unknown;
}

type GenerationConfig = RecordOf<"generation_config">;

/** A `generation_config` revision's settings, as the freeze document lists them. */
export interface ManifestGeneration {
  readonly revision: number;
  readonly requestedModel: GenerationConfig["requestedModel"];
  readonly effort: GenerationConfig["effort"];
  readonly budget: GenerationConfig["budget"];
  readonly questionBudget: GenerationConfig["questionBudget"];
  readonly expansion: GenerationConfig["expansion"];
}

export interface RunManifest {
  readonly repository: string;
  readonly commit: string | null;
  readonly sessionId: string;
  /** The session header's, the version that created it. Absent in fixtures before IMPL v0.108. */
  readonly productVersion?: string;
  readonly generation?: readonly ManifestGeneration[];
  readonly calls: readonly ManifestCall[];
}

export const pad = (seq: number) => String(seq).padStart(4, "0");

/**
 * The files of a run directory, by path relative to it. `reviewDocument` is the session's
 * `review.md`, which no record names, when there is one.
 */
export async function exportRun(
  file: SessionFile,
  content: ContentReader,
  reviewDocument?: Uint8Array,
): Promise<Map<string, Uint8Array>> {
  const name = file.session.repository.name;
  const out = new Map<string, Uint8Array>();
  const encode = (text: string) => new TextEncoder().encode(text);
  const read = async (ref: string) => {
    const bytes = await content.read(ref);
    if (bytes === undefined) throw new Error(`the session names ${ref}, which is missing`);
    return bytes;
  };

  const lineages = new Map<string, ModelCall[]>();
  for (const r of file.records)
    if (r.type === "model_call")
      lineages.set(r.modelCallId, [...(lineages.get(r.modelCallId) ?? []), r]);
  const calls: ManifestCall[] = [];
  for (const [modelCallId, revisions] of lineages) {
    const started = revisions[0] as ModelCall;
    const last = revisions.at(-1) as ModelCall;
    const base = `${pad(started.seq)}-${started.purpose}`;
    const request = `${base}.request.json`;
    if (started.retainedInputRef !== null) out.set(request, await read(started.retainedInputRef));
    const responseRef = last.state === "started" ? null : last.retainedResponseRef;
    const response = responseRef === null ? null : `${base}.response.json`;
    if (response !== null && responseRef !== null) out.set(response, await read(responseRef));
    calls.push({
      seq: started.seq,
      modelCallId,
      purpose: started.purpose,
      attempt: started.attempt,
      ...(started.retryOf === undefined ? {} : { retryOf: started.retryOf }),
      state: last.state,
      request,
      response,
      retainedInputRef: started.retainedInputRef,
      retainedResponseRef: responseRef,
      versions: {
        promptVersion: started.promptVersion,
        promptHash: started.promptHash,
        schemaVersion: started.schemaVersion,
        schemaHash: started.schemaHash,
        validatorVersion: started.validatorVersion,
        detectorVersion: started.detectorVersion,
        apiVersion: started.apiVersion,
        priceTable: started.priceTable,
      },
      requestedModel: started.requestedModel,
      returnedModel: last.state === "started" ? null : last.returnedModel,
      ...(last.state === "started"
        ? {}
        : {
            ...(last.error === undefined ? {} : { error: last.error }),
            counts: last.counts,
            validationEvents: last.validationEvents,
          }),
    });
  }

  for (const ref of contentRefs(file)) out.set(ref, await read(ref));
  const snapshot = file.records.find((r) => r.type === "snapshot");
  const manifest: RunManifest = {
    repository: name,
    commit:
      snapshot?.type === "snapshot" && snapshot.git.state === "known" ? snapshot.git.commit : null,
    sessionId: file.session.id,
    productVersion: file.session.productVersion,
    generation: file.records
      .filter((r): r is GenerationConfig => r.type === "generation_config")
      .map((g) => ({
        revision: g.revision,
        requestedModel: g.requestedModel,
        effort: g.effort,
        budget: g.budget,
        questionBudget: g.questionBudget,
        expansion: g.expansion,
      })),
    calls,
  };
  if (reviewDocument !== undefined) out.set("review.md", withoutRoot(reviewDocument, file));
  out.set("manifest.json", encode(`${JSON.stringify(manifest, null, 2)}\n`));
  out.set(
    "session.json",
    encode(
      serialiseSession({ ...file, session: { ...file.session, repository: { name, root: name } } }),
    ),
  );

  return out;
}

/** Every `content/` reference anywhere in the records, sorted bytewise. */
function contentRefs(file: SessionFile): string[] {
  const found = new Set<string>();
  const walk = (value: unknown): void => {
    if (typeof value === "string") {
      if (/^content\/sha256-[0-9a-f]{64}$/.test(value)) found.add(value);
    } else if (Array.isArray(value)) value.forEach(walk);
    else if (typeof value === "object" && value !== null) Object.values(value).forEach(walk);
  };
  walk(file.records);
  return [...found].sort(comparePaths);
}

/** A reader for an exported run: the session's own references, resolved through its manifest. */
export function exportedReader(files: ReadonlyMap<string, Uint8Array>): ContentReader {
  const manifest = JSON.parse(
    new TextDecoder().decode(files.get("manifest.json") ?? new Uint8Array()),
  ) as RunManifest;
  const byRef = new Map<string, string>();
  for (const call of manifest.calls) {
    if (call.retainedInputRef !== null) byRef.set(call.retainedInputRef, call.request);
    if (call.retainedResponseRef !== null && call.response !== null)
      byRef.set(call.retainedResponseRef, call.response);
  }
  return { read: async (ref) => files.get(byRef.get(ref) ?? ref) };
}

/**
 * `review.md` with its header's root replaced by the repository's name, as in `session.json`
 * (IMPL §4.10). Only the header line is changed: a root anywhere else is left for the privacy
 * check to refuse.
 */
function withoutRoot(review: Uint8Array, file: SessionFile): Uint8Array {
  const { name, root } = file.session.repository;
  const text = new TextDecoder().decode(review);
  const line = `Repository: ${root} (`;
  const at = text.indexOf(line);
  if (at < 0) return review;
  return new TextEncoder().encode(
    `${text.slice(0, at)}Repository: ${name} (${text.slice(at + line.length)}`,
  );
}
