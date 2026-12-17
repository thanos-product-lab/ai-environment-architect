import { join } from "node:path";
import { parseArgs } from "node:util";
import { openDestination } from "../adapters/fs/node-destination.js";
import { openRepositoryFs } from "../adapters/fs/node-repository-fs.js";
import { openGitReader } from "../adapters/git/git-reader.js";
import { activeConfig } from "../core/run/analysis.js";
import { rescanRepository } from "../core/run/rebuild.js";
import { type ApplyOutcome, applyArtifact } from "../core/session/apply.js";
import { recordReview } from "../core/session/artifacts.js";
import { activeEffort, recordFileInput, spentCost } from "../core/session/calls.js";
import { currentState, unresolvedItems } from "../core/session/current.js";
import { checkFreshness, type FreshnessBlocker, type Rescan } from "../core/session/freshness.js";
import type { RecordOf } from "../core/session/records.js";
import { completeIfApplied, latestState } from "../core/session/stages.js";
import { DESTINATION_PATH, type SnapshotSettings } from "../core/snapshot/snapshot.js";
import type { CliDeps } from "./deps.js";
import { EXIT, refused, stopped, usageError } from "./exit.js";
import { wrap } from "./findings.js";
import { render } from "./inspect.js";
import type { Prompter } from "./prompt.js";
import {
  CLI,
  findSession,
  type Opened,
  openForChange,
  openStorageFor,
  screenStart,
  sessionCommand,
} from "./sessions.js";
import { Terminal } from "./terminal.js";
import { costText, effortText } from "./usage.js";

// `apply --approve <hash>` (IMPL §2.9; DM §11.2): the only command that writes to the target
// repository, and only the proposal whose exact hash the developer gives. In order: the hash and
// the stage; the destination, which must be a regular file or absent; the freshness checks on a
// rescan; then the approval, and the attempt through `applyArtifact`, which rescans and checks
// again before it writes. A blocked result records one `blocked` attempt and writes nothing.

const ACTOR = "developer";

export async function apply(
  args: readonly string[],
  deps: CliDeps,
  prompter: Prompter,
): Promise<number> {
  const { values, positionals } = (() => {
    try {
      return parseArgs({
        args: [...args],
        options: {
          session: { type: "string" },
          approve: { type: "string" },
          acknowledge: { type: "string" },
          debug: { type: "boolean" },
        },
        allowPositionals: true,
        strict: true,
      });
    } catch (error) {
      throw usageError((error as Error).message);
    }
  })();
  if (positionals.length > 0) throw usageError("`apply` takes no arguments.");
  if (values.approve === undefined)
    throw usageError(
      "`apply` needs --approve <hash>: the content hash `review` printed for the proposed file.",
    );
  let acknowledge: number | undefined;
  if (values.acknowledge !== undefined) {
    if (!/^(0|[1-9][0-9]*)$/.test(values.acknowledge))
      throw usageError("--acknowledge takes the number of changed files a warning listed.");
    acknowledge = Number(values.acknowledge);
  }

  if (acknowledge !== undefined && deps.io.isTTY)
    throw usageError(
      "--acknowledge is for runs without a terminal. On a terminal, `apply` asks instead, so " +
        "the time is measured (IMPL §2.13).",
    );
  const storage = openStorageFor(deps);
  const sessionId = await findSession(storage, deps, values.session);
  const opened = await openForChange(storage, sessionId, deps, prompter);
  try {
    const artifact = proposal(opened, values.approve);
    return await new ApplyStep(opened, deps, prompter, artifact).run(acknowledge);
  } finally {
    await opened.release();
  }
}

/** The active proposal, if `hash` is its hash and the session is at apply (IMPL §2.9). */
function proposal(opened: Opened, hash: string): RecordOf<"artifact_revision"> {
  const { records } = opened.session;
  const state = latestState(records);
  if (state.outcome !== undefined)
    throw refused(`Session ${opened.sessionId} is finished (outcome ${state.outcome}).`);
  const artifact = currentState(records).activeArtifact;
  if (state.stage !== "apply" || artifact === undefined)
    throw refused(
      `There's no proposed file to apply. Run \`${sessionCommand(opened.sessionId, "review")}\` to decide on the ` +
        "recommendations and propose one.",
    );
  if (hash !== artifact.proposedHash)
    throw refused(
      "This isn't the hash of the proposed file. The proposal is " +
        `${artifact.proposedHash}; run \`${sessionCommand(opened.sessionId, "review")}\` to see it.`,
    );
  return artifact;
}

class ApplyStep {
  readonly #opened: Opened;
  readonly #deps: CliDeps;
  readonly #prompter: Prompter;
  readonly #artifact: RecordOf<"artifact_revision">;
  /** A warning was shown, so the DONE screen starts on a line of its own. */
  #warned = false;

  constructor(
    opened: Opened,
    deps: CliDeps,
    prompter: Prompter,
    artifact: RecordOf<"artifact_revision">,
  ) {
    this.#opened = opened;
    this.#deps = deps;
    this.#prompter = prompter;
    this.#artifact = artifact;
  }

  get #path(): string {
    return join(this.#opened.root, DESTINATION_PATH);
  }

  async run(acknowledge: number | undefined): Promise<number> {
    const { session, root } = this.#opened;
    // Step 1: the destination, never through a symbolic link, and only inside the root.
    const destination = await openDestination(root);
    const found = await destination.inspect();
    if (found.state === "unavailable")
      throw refused(
        `${this.#path} isn't a regular file (${found.reason}), so it can't be written ` +
          "safely. Nothing was written.",
      );

    // Step 3's checks, before anything is recorded: a warning needs its answer first.
    // As parsed, an absent optional field is typed as possibly undefined.
    const settings = activeConfig(session.records).settings.snapshot as SnapshotSettings;
    const fs = await openRepositoryFs(root);
    const rescan = () => rescanRepository(settings, { fs, git: openGitReader(root) });
    const first = await rescan();
    const freshness = checkFreshness(session.records, this.#artifact, first);

    let effort: ((log: Parameters<Parameters<typeof session.change>[0]>[0]) => void) | undefined;
    if (freshness.state === "warn") {
      this.#warned = true;
      const paths = freshness.changedPaths;
      this.#deps.io.out(
        render([
          ...screenStart(this.#deps, "apply", this.#opened.sessionId),
          "Some files changed since inspection. None of them support this proposal.",
          "",
          ...paths.map((p) => `  ${p}`),
          "",
        ]),
      );
      if (this.#deps.io.isTTY) {
        const terminal = new Terminal(this.#opened, this.#deps, this.#prompter);
        const line = await terminal.ask("Write CLAUDE.md anyway?  [y/N] ");
        const answer = line?.toLowerCase();
        if (answer !== "y" && answer !== "yes")
          return terminal.refuseKeepingEffort("Nothing was written.");
        effort = (log) => terminal.closeEffort(log);
      } else {
        const count = `${paths.length} changed file${paths.length === 1 ? "" : "s"}`;
        if (acknowledge !== paths.length)
          throw refused(
            (acknowledge === undefined ? "" : `--acknowledge ${acknowledge} doesn't match. `) +
              `${count}. To write anyway: ` +
              `\`${sessionCommand(this.#opened.sessionId, "apply", `--approve ${this.#artifact.proposedHash} --acknowledge ${paths.length}`)}\``,
          );
        const at = this.#deps.clock.now().toISOString();
        effort = (log) => recordFileInput(log, "apply", at);
      }
    }

    // Step 2: the approval, unless a usable one with this hash is already recorded (DM §10).
    await session.change((log) => {
      effort?.(log);
      if (currentState(log.records).usableApproval === undefined)
        recordReview(log, {
          artifactRevisionId: this.#artifact.id,
          contentHash: this.#artifact.proposedHash,
          outcome: "approved",
          actor: ACTOR,
          reviewedAt: this.#deps.clock.now().toISOString(),
        });
    });

    // Steps 3–6. A blocked result is recorded from the rescan just reported, so what is
    // recorded is what was shown; otherwise `applyArtifact` rescans, since a prompt may have
    // waited.
    const outcome = await applyArtifact(
      session,
      {
        destination,
        rescan: freshness.state === "blocked" ? async (): Promise<Rescan> => first : rescan,
        content: this.#opened.locked,
        clock: this.#deps.clock,
      },
      freshness.state === "warn" ? { acknowledged: freshness.changedPaths } : {},
    );
    return this.#report(outcome);
  }

  async #report(outcome: ApplyOutcome): Promise<number> {
    switch (outcome.kind) {
      case "blocked":
        return this.#blocked(outcome.attempt);
      case "needs_acknowledgement":
        throw refused(
          "More files changed while `apply` was running. Nothing was written. Run it again to " +
            "see them.",
        );
      case "refused":
        if (outcome.reason === "destination_unsafe")
          throw refused(`${this.#path} isn't a regular file, so nothing was written.`);
        throw refused(
          outcome.reason === "interrupted_attempt"
            ? "An earlier apply is still marked as started. Nothing was written."
            : `The approval isn't usable. Run \`${sessionCommand(this.#opened.sessionId, "review")}\` to propose the file again.`,
        );
      case "failed": {
        const left =
          outcome.temporaryFileLeft === undefined
            ? ""
            : ` A temporary file was left behind: ${join(this.#opened.root, outcome.temporaryFileLeft)}. Delete it.`;
        throw stopped(`${failureText(outcome.attempt)}${left}`);
      }
      case "succeeded":
        await this.#opened.session.change((log) => completeIfApplied(log));
        return this.#done(outcome.attempt);
    }
  }

  #blocked(attempt: RecordOf<"apply_attempt">): number {
    const freshness = attempt.freshness;
    const blockers = freshness.state === "blocked" ? freshness.blockers : [];
    this.#deps.io.out(
      render([
        ...screenStart(this.#deps, "apply", this.#opened.sessionId),
        "Can't write: the repository changed in ways that affect this proposal.",
        "",
        ...blockers.flatMap((b) => wrap("  • ", blockerText(b))),
        "",
        ...wrap(
          "",
          "Nothing was written. Start a new session to analyse the current files (refresh " +
            `isn't in v0.1.0): ${CLI} start ${this.#opened.root}`,
        ),
      ]),
    );
    return EXIT.refused;
  }

  async #done(attempt: RecordOf<"apply_attempt">): Promise<number> {
    const records = this.#opened.session.records;
    const bytes = await this.#opened.locked.read(this.#artifact.proposedContent);
    const state = currentState(records);
    const rejected = [...state.selections.values()].filter((s) => s.state === "rejected").length;
    const applied = this.#artifact.selectedRevisionIds.length;
    const unresolved = unresolvedItems(records).length;
    this.#deps.io.out(
      render([
        ...(this.#warned ? [""] : []),
        `DONE · step 5 of 5 · session ${this.#opened.sessionId}`,
        "",
        `Wrote ${this.#path} (${(bytes?.length ?? 0).toLocaleString("en-US")} bytes)`,
        `Content: ${"resultHash" in attempt ? attempt.resultHash : this.#artifact.proposedHash}`,
        "Session outcome: applied",
        "",
        `  ${applied} change${applied === 1 ? "" : "s"} applied · ${rejected} recommendation` +
          `${rejected === 1 ? "" : "s"} rejected · ${unresolved} item${unresolved === 1 ? "" : "s"} unresolved`,
        `  Cost: ${costText(spentCost(records))}`,
        `  Your time: ${effortText(activeEffort(records, { lockedByLiveProcess: true }).measured)}`,
        "",
        "The file has not been committed. Review it in your editor and",
        "commit when you're ready.",
      ]),
    );
    return EXIT.done;
  }
}

/** A blocking change and the rule that blocked it (IMPL §2.9; DM §11.1). */
export function blockerText(b: FreshnessBlocker): string {
  switch (b.rule) {
    case "destination": {
      const what =
        b.from === "absent"
          ? "was added since inspection"
          : b.to === "absent"
            ? "was removed since inspection"
            : b.to === "unavailable"
              ? "can't be read safely"
              : "was edited since inspection";
      return `${DESTINATION_PATH} ${what} (the destination changed)`;
    }
    case "cited_file":
      return `${b.path} ${b.change === "changed" ? "changed" : "was removed"} (a cited file changed)`;
    case "missing_reference":
      return `${b.value} is missing (a referenced path is missing)`;
    case "scope":
      return `${b.path} was ${b.change} (a path ${b.change} in a supporting finding's scope)`;
  }
}

/** What a failed attempt did to CLAUDE.md, in words (DM §11.2 steps 5 and 6). */
function failureText(attempt: RecordOf<"apply_attempt">): string {
  const error = "error" in attempt ? attempt.error : undefined;
  switch (error?.reason) {
    case "write_failed":
      return (
        `The proposed file couldn't be written (${WRITE_FAILURES[error.detail] ?? error.detail}). ` +
        "CLAUDE.md wasn't changed. Run the same command again once that is fixed."
      );
    case "destination_changed":
      return (
        "CLAUDE.md changed while `apply` was writing, so it wasn't replaced: something else " +
        "edited it. Nothing of the proposal was written."
      );
    case "result_mismatch":
      return (
        "CLAUDE.md was replaced, but it now holds something other than the proposed file: " +
        "something else edited it at the same moment. Check it in your editor."
      );
    default:
      return "The write failed. Check CLAUDE.md in your editor.";
  }
}

const WRITE_FAILURES: Readonly<Record<string, string>> = {
  exists: "a file with the temporary name is already there",
  permission_denied: "permission denied",
  no_space: "no space left on the disk",
  io_error: "an input or output error",
};
