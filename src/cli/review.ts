import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { proposeArtifact } from "../core/session/artifacts.js";
import { recordFileInput } from "../core/session/calls.js";
import { currentState, unresolvedItems } from "../core/session/current.js";
import type { Revised, SessionLog } from "../core/session/log.js";
import type { RecordOf, SessionRecord } from "../core/session/records.js";
import { affectedRecommendations } from "../core/session/regeneration.js";
import { type Exclusion, exclusions, select } from "../core/session/selections.js";
import {
  type Choice,
  checkSelections,
  readSelections,
  recommendationsInOrder,
  type SelectionPlan,
  selectionsTemplate,
  serialiseSelections,
} from "../core/session/selections-file.js";
import { latestState, moveTo, recommendStep } from "../core/session/stages.js";
import type { CliDeps } from "./deps.js";
import { EXIT, fileError, refused, usageError } from "./exit.js";
import { wrap } from "./findings.js";
import { render } from "./inspect.js";
import type { Labels } from "./labels.js";
import type { Prompter } from "./prompt.js";
import { describe } from "./recommend.js";
import {
  basedOn,
  diffCounts,
  type Proposal,
  reviewDocument,
  staleNote,
  withLabels,
} from "./review-document.js";
import {
  CLI,
  type Destination,
  findSession,
  header,
  type Opened,
  openForChange,
  openStorageFor,
  readDestination,
  readSession,
  type Storage,
  sessionCommand,
  startText,
} from "./sessions.js";
import { Terminal } from "./terminal.js";

// `review` (IMPL §2.7, §2.8, §2.10): the review document, then a decision on each current
// recommendation, on a terminal or from a selections file. The decisions are checked as a set
// and saved with the proposal in one change; a failed check discards it. Nothing is written to
// the repository: the proposal is a content file in the session, written only by `apply`.

type Recommendation = Revised<"recommendation_revision">;

const ACTOR = "developer";

const noTty = (sessionId: string) =>
  `\`review\` needs a terminal, or the decisions in a file: ` +
  `\`${sessionCommand(sessionId, "review", "--selections <file>")}\`. ` +
  `\`${sessionCommand(sessionId, "review", "--template")}\` prints one to fill in.`;

export async function review(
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
          selections: { type: "string" },
          template: { type: "boolean" },
          debug: { type: "boolean" },
        },
        allowPositionals: true,
        strict: true,
      });
    } catch (error) {
      throw usageError((error as Error).message);
    }
  })();
  if (positionals.length > 0) throw usageError("`review` takes no arguments.");
  if (values.template === true && values.selections !== undefined)
    throw usageError("--template can't be combined with --selections.");
  const storage = openStorageFor(deps);
  const sessionId = await findSession(storage, deps, values.session);

  if (values.template === true) {
    const file = await readSession(storage, sessionId);
    refuseStage(file.records, sessionId, file.session.repository.root);
    deps.io.out(serialiseSelections(selectionsTemplate(sessionId, file.records)));
    return EXIT.done;
  }

  let fromFile:
    | { readonly path: string; readonly read: ReturnType<typeof readSelections> }
    | undefined;
  if (values.selections !== undefined) {
    const path = resolve(deps.cwd, values.selections);
    let text: string;
    try {
      text = await readFile(path, "utf8");
    } catch {
      throw usageError(`The selections file ${path} can't be read.`);
    }
    fromFile = { path, read: readSelections(text) };
    if (!fromFile.read.ok) throw fileError(problemsText(path, fromFile.read.problems));
  } else if (!deps.io.isTTY) throw usageError(noTty(sessionId));

  const opened = await openForChange(storage, sessionId, deps, prompter);
  try {
    refuseStage(opened.session.records, sessionId, opened.root);
    const step = new ReviewStep(opened, storage, deps, await readDestination(opened));
    deps.io.out(startText(deps, "review", sessionId));
    await step.writeDocument();
    if (fromFile?.read.ok === true) return await step.fromFile(fromFile.path, fromFile.read.file);
    return await step.onTerminal(new Terminal(opened, deps, prompter));
  } finally {
    await opened.release();
  }
}

function problemsText(path: string, problems: readonly string[]): string {
  return [
    `The selections file ${path} wasn't applied. Nothing was recorded.`,
    ...problems.flatMap((p) => wrap("  - ", p)),
  ].join("\n");
}

/**
 * Once call 4 has completed with a result validation kept, at stage `recommend`, `review` or
 * `apply`, with no outcome. A call 4 whose every result was rejected leaves the stage to
 * `recommend`, so `review` can't end the session as `no_change` in its place (IMPL §2.12).
 */
function refuseStage(records: readonly SessionRecord[], sessionId: string, root: string): void {
  const state = latestState(records);
  if (state.outcome !== undefined)
    throw refused(`Session ${sessionId} is finished (outcome ${state.outcome}).`);
  const step = recommendStep(records).kind;
  if (step === "fresh_retry")
    throw refused(
      "Every result of the recommendations call failed validation, so there's nothing to " +
        `review. Run \`${sessionCommand(sessionId, "recommend")}\` again to send it once more.`,
    );
  if (step === "retried")
    throw refused(
      "The recommendations call failed validation twice, so there's nothing to review. " +
        `Start a new session: \`${CLI} start ${root}\`.`,
    );
  if (step === "recommend" || !["recommend", "review", "apply"].includes(state.stage))
    throw refused(
      `There are no recommendations to review yet. Run \`${sessionCommand(sessionId, "recommend")}\` first` +
        (state.stage === "clarify" || state.stage === "inspect"
          ? `, after \`${sessionCommand(sessionId, "continue")}\`.`
          : "."),
    );
}

/** A set of decisions that can't be kept, with what to do: on a terminal, decide again. */
class SetProblem extends Error {}

/** Accepted recommendations whose support is no longer current: nothing is kept (exit 3). */
class StaleProblem extends Error {}

type Saved =
  | { readonly kind: "no_change"; readonly rejected: number }
  | {
      readonly kind: "proposed";
      readonly artifact: RecordOf<"artifact_revision">;
      readonly content: Uint8Array | undefined;
      readonly accepted: number;
      readonly rejected: number;
    };

class ReviewStep {
  readonly #opened: Opened;
  readonly #storage: Storage;
  readonly #deps: CliDeps;
  readonly #destination: Destination;

  constructor(opened: Opened, storage: Storage, deps: CliDeps, destination: Destination) {
    this.#opened = opened;
    this.#storage = storage;
    this.#deps = deps;
    this.#destination = destination;
  }

  get #records(): readonly SessionRecord[] {
    return this.#opened.session.records;
  }

  /** A command for this session, as a message prints it (IMPL §2.1). */
  #command(command: string, rest?: string): string {
    return sessionCommand(this.#opened.sessionId, command, rest);
  }

  get #labels(): Labels {
    return this.#destination.labels;
  }

  get #path(): string {
    return join(this.#storage.path, "sessions", this.#opened.sessionId, "review.md");
  }

  /** By `recommendationId`: those whose support changed and wasn't regenerated (DM §12). */
  #stale(): ReadonlySet<string> {
    return new Set(affectedRecommendations(this.#records, []));
  }

  #numbers(): ReadonlyMap<string, number> {
    return new Map(
      recommendationsInOrder(this.#records).map((r, i) => [r.recommendationId, i + 1]),
    );
  }

  async writeDocument(proposal?: Proposal): Promise<void> {
    const text = reviewDocument({
      sessionId: this.#opened.sessionId,
      root: this.#opened.root,
      records: this.#records,
      labels: this.#labels,
      stale: this.#stale(),
      ...(proposal === undefined ? {} : { proposal }),
    });
    await this.#opened.locked.writeReviewDocument(new TextEncoder().encode(text));
  }

  // --- from a file ----------------------------------------------------------------------------

  async fromFile(path: string, file: Parameters<typeof checkSelections>[0]): Promise<number> {
    const check = checkSelections(file, this.#records, this.#opened.sessionId);
    if (!check.ok) throw fileError(problemsText(path, check.problems));
    const problems = this.#setProblems(check.plan.accept);
    if (problems.length > 0) throw fileError(problemsText(path, problems));
    const at = this.#deps.clock.now().toISOString();
    // The stage the step ran at: review also runs at recommend and apply (IMPL §2.2, §4.6).
    const stage = latestState(this.#records).stage;
    try {
      return await this.#finish(
        await this.#save(check.plan, (log) => recordFileInput(log, stage, at)),
      );
    } catch (error) {
      if (error instanceof SetProblem) throw fileError(problemsText(path, [error.message]));
      if (error instanceof StaleProblem) throw refused(error.message);
      throw error;
    }
  }

  /** The accepted set's clashes and stale members, each named, before anything is saved. */
  #setProblems(accept: readonly Choice[]): string[] {
    const problems: string[] = [];
    const stale = this.#stale();
    const accepted = new Set(accept.map((c) => c.recommendationId));
    const numbers = this.#numbers();
    for (const choice of accept) {
      if (stale.has(choice.recommendationId))
        problems.push(
          `Recommendation ${choice.number} relies on a decision or finding that has changed ` +
            `since it was written: run \`${this.#command("recommend")}\` to regenerate it, or reject it.`,
        );
      for (const e of exclusions(this.#records, this.#destination.bytes, choice.recommendationId))
        if (
          accepted.has(e.recommendationId) &&
          (numbers.get(e.recommendationId) ?? 0) < choice.number
        )
          problems.push(
            this.#pairProblem(numbers.get(e.recommendationId) as number, choice.number, e),
          );
    }
    return [...new Set(problems)];
  }

  /** Two accepted recommendations that exclude each other, both named. */
  #pairProblem(first: number, second: number, e: Exclusion): string {
    const list = recommendationsInOrder(this.#records);
    const a = list[first - 1] as Recommendation;
    const b = list[second - 1] as Recommendation;
    return (
      `Recommendations ${first} and ${second} can't both be accepted: recommendation ` +
      `${second} ${this.#why(b, first, a, e)}. Reject one of them.`
    );
  }

  /**
   * Why `r` (number `n`) clashes with `other` (number `m`), worded from `r`'s side: "removes
   * Rules › item 1, which recommendation 2 also changes" (IMPL §2.7). Built from parts, never by
   * rewriting text that holds headings from CLAUDE.md.
   */
  #why(r: Recommendation, m: number, other: Recommendation, e: Exclusion): string {
    const verb = (x: Recommendation) => (x.operation === "remove" ? "removes" : "changes");
    const target = (x: Recommendation) =>
      x.target.kind === "newSection" ? "" : this.#labels.of(x.target.blockId);
    if (e.reason === "same_block")
      return `${verb(r)} ${target(r)}, which recommendation ${m} also changes`;
    if (e.sectionRemovedBy === r.recommendationId && r.target.kind !== "newSection")
      return (
        `removes the section ${this.#labels.sectionName(r.target.blockId)}, which holds ` +
        `${target(other)}, which recommendation ${m} ${verb(other)}`
      );
    return `${verb(r)} ${target(r)}, in a section recommendation ${m} removes`;
  }

  // --- on a terminal --------------------------------------------------------------------------

  async onTerminal(terminal: Terminal): Promise<number> {
    const list = recommendationsInOrder(this.#records);
    if (list.length === 0) return this.#finish(await this.#save({ reject: [], accept: [] }));
    this.#deps.io.out(
      render([
        `${list.length} recommendation${list.length === 1 ? "" : "s"}. Read them in full in:`,
        `  ${this.#path}`,
      ]),
    );
    for (;;) {
      const plan = await this.#decide(terminal, list);
      const accepted = plan.accept.map((c) => c.number);
      const rejected = plan.reject.map((c) => c.number);
      const line = await terminal.ask(
        `\nAccept ${accepted.length === 0 ? "none" : accepted.join(", ")} · reject ` +
          `${rejected.length === 0 ? "none" : rejected.join(", ")}?  [y/N] `,
      );
      if (line?.toLowerCase() !== "y" && line?.toLowerCase() !== "yes")
        return terminal.refuseKeepingEffort(
          `Nothing was saved. Run \`${this.#command("review")}\` to decide again.`,
        );
      try {
        return await this.#finish(await this.#save(plan, (log) => terminal.closeEffort(log)));
      } catch (error) {
        if (!(error instanceof SetProblem)) {
          if (error instanceof StaleProblem) await terminal.refuseKeepingEffort(error.message);
          throw error;
        }
        this.#deps.io.out(`\n${wrapped(error.message)}\nDecide on the recommendations again.\n`);
      }
    }
  }

  /** `a` or `r` for each, in number order. A clash or a stale one is refused at its prompt. */
  async #decide(terminal: Terminal, list: readonly Recommendation[]): Promise<SelectionPlan> {
    const stale = this.#stale();
    const accept: Choice[] = [];
    const reject: Choice[] = [];
    for (const [i, r] of list.entries()) {
      const number = i + 1;
      this.#deps.io.out(render(["", ...this.#screen(r, number, list.length, stale)]));
      for (;;) {
        const line = await terminal.ask("> ");
        if (line === undefined || line === "q")
          return terminal.refuseKeepingEffort(
            `No decision was saved. Run \`${this.#command("review")}\` to decide again.`,
          );
        const choice = { recommendationId: r.recommendationId, revisionId: r.id, number };
        if (line === "r") {
          reject.push(choice);
          break;
        }
        if (line !== "a") {
          this.#deps.io.out("Type a, r or q.\n");
          continue;
        }
        if (stale.has(r.recommendationId)) {
          this.#deps.io.out(
            `${wrapped(
              `Recommendation ${number} can't be accepted: it relies on a decision or finding ` +
                `that has changed. Run \`${this.#command("recommend")}\` to regenerate it, or reject it.`,
            )}\n`,
          );
          continue;
        }
        const clash = this.#clashWith(r, accept);
        if (clash !== undefined) {
          this.#deps.io.out(`${wrapped(clash)}\n`);
          continue;
        }
        accept.push(choice);
        break;
      }
    }
    return { reject, accept };
  }

  #clashWith(r: Recommendation, accept: readonly Choice[]): string | undefined {
    const accepted = new Map(accept.map((c) => [c.recommendationId, c.number]));
    const e = exclusions(this.#records, this.#destination.bytes, r.recommendationId).find((x) =>
      accepted.has(x.recommendationId),
    );
    if (e === undefined) return undefined;
    const numbers = this.#numbers();
    const n = numbers.get(r.recommendationId) as number;
    const m = accepted.get(e.recommendationId) as number;
    const other = recommendationsInOrder(this.#records)[m - 1] as Recommendation;
    if (e.reason !== "same_block") {
      // A section removal: name the heading the remover takes (IMPL §2.7).
      const remover = e.sectionRemovedBy === r.recommendationId ? r : other;
      const heading =
        remover.target.kind === "newSection"
          ? ""
          : this.#labels.sectionName(remover.target.blockId);
      const fix = `To keep this one, quit (q), review again, and reject ${m}.`;
      return remover === other
        ? `Recommendation ${m} removes the section '${heading}', which contains the block this ` +
            `one changes. ${fix}`
        : `This one removes the section '${heading}', which contains the block recommendation ` +
            `${m} changes. ${fix}`;
    }
    return (
      `Recommendation ${n} ${this.#why(r, m, other, e)}, and ${m} is accepted. Reject this ` +
      `one, or quit (q) and review again to reject ${m} instead.`
    );
  }

  #screen(r: Recommendation, number: number, total: number, stale: ReadonlySet<string>): string[] {
    const labels = this.#labels;
    const lines = [
      header("review", this.#opened.sessionId),
      ...wrap("", `Recommendation ${number} of ${total} · ${describeWithTarget(r, labels)}`),
      "",
    ];
    const indent = (text: string) =>
      text
        .replace(/\n$/, "")
        .split(/\r\n|\r|\n/)
        .map((l) => `  ${l}`);
    const target = r.target;
    if (r.operation === "add") lines.push(...indent(r.content ?? ""));
    else if (target.kind !== "newSection") {
      const block = labels.block(target.blockId);
      if (r.operation === "remove" && block.type === "heading")
        lines.push(
          `Removes the section ${labels.sectionName(target.blockId)} ` +
            `(${labels.sectionBlocks(target.blockId).length} blocks).`,
        );
      else {
        lines.push(...indent(labels.text(target.blockId)));
        if (r.operation === "revise") lines.push("becomes", ...indent(r.content ?? ""));
        else lines.push("is removed.");
      }
    }
    lines.push("", oneLine("Why: ", withLabels(r.rationale, this.#records)));
    for (const [i, item] of basedOn(r, this.#records).entries())
      lines.push(...wrap(i === 0 ? "Based on: " : "          ", item));
    lines.push(`Full evidence: review.md, recommendation ${number}`);
    if (stale.has(r.recommendationId))
      lines.push("", ...wrap("", staleNote(this.#opened.sessionId)));
    lines.push("", "  [a] Accept   [r] Reject   [q] Quit without saving");
    return lines;
  }

  // --- saving ---------------------------------------------------------------------------------

  /**
   * The selections, rejections first, and the proposal, in one change with `effort`. A set that
   * can't be kept throws before anything is saved (IMPL §2.7).
   */
  async #save(plan: SelectionPlan, effort?: (log: SessionLog) => void): Promise<Saved> {
    const bytes = this.#destination.bytes;
    const at = this.#deps.clock.now().toISOString();
    const saved = await this.#opened.session.change((log, files): Saved => {
      effort?.(log);
      const selection = (c: Choice, state: "accepted" | "rejected") => ({
        recommendationId: c.recommendationId,
        revisionId: c.revisionId,
        state,
        actor: ACTOR,
        selectedAt: at,
      });
      for (const c of plan.reject) select(log, bytes, selection(c, "rejected"));
      for (const c of plan.accept) {
        const outcome = select(log, bytes, selection(c, "accepted"));
        if (!outcome.selected) {
          const e = outcome.exclusions[0] as Exclusion;
          const m = this.#numbers().get(e.recommendationId) as number;
          throw new SetProblem(this.#pairProblem(Math.min(m, c.number), Math.max(m, c.number), e));
        }
      }
      const proposed = proposeArtifact(log, bytes);
      const counts = { accepted: plan.accept.length, rejected: plan.reject.length };
      switch (proposed.kind) {
        case "nothing_accepted":
          log.revise("session_state", "session_state", {
            stage: "complete",
            status: "completed",
            outcome: "no_change",
            reason: undefined,
            unsentPurpose: undefined,
          });
          return { kind: "no_change", rejected: plan.reject.length };
        case "created":
          files.contents.push(proposed.content);
          moveTo(log, "apply", "awaiting_user");
          return {
            kind: "proposed",
            artifact: proposed.artifact,
            content: proposed.content,
            ...counts,
          };
        case "active":
          moveTo(log, "apply", "awaiting_user");
          return { kind: "proposed", artifact: proposed.artifact, content: undefined, ...counts };
        case "clash": {
          const [one, two] = (proposed.clashes[0] as (typeof proposed.clashes)[number])
            .recommendationIds;
          const numbers = this.#numbers();
          throw new SetProblem(
            `Recommendations ${numbers.get(one)} and ${numbers.get(two)} can't both be accepted. ` +
              "Reject one of them.",
          );
        }
        case "stale": {
          const numbers = this.#numbers();
          throw new StaleProblem(
            "These accepted recommendations rely on findings or decisions that have changed, and " +
              `couldn't be regenerated: ${proposed.recommendationIds.map((id) => numbers.get(id)).join(", ")}. ` +
              `Reject them, or run \`${this.#command("recommend")}\` to try regenerating again.`,
          );
        }
        case "assembly_failed": {
          const { failure } = proposed;
          if (failure.kind !== "conflict")
            throw new Error(`assembly failed its ${failure.check} check: an internal error`);
          const byRevision = new Map(
            recommendationsInOrder(log.records).map((r, i) => [r.id, i + 1]),
          );
          const first = byRevision.get(failure.conflictsWith);
          const second = byRevision.get(failure.revisionId);
          throw new SetProblem(
            `Recommendations ${first} and ${second} can't both be accepted: together, ` +
              `${second}'s text would merge into ${first}'s. Reject one of them.`,
          );
        }
      }
    });
    return saved;
  }

  async #finish(saved: Saved): Promise<number> {
    if (saved.kind === "no_change") return this.#noChange(saved.rejected);
    const content =
      saved.content ?? (await this.#opened.locked.read(saved.artifact.proposedContent));
    if (content === undefined) throw new Error(`${saved.artifact.proposedContent} is missing`);
    const proposal: Proposal = {
      hash: saved.artifact.proposedHash,
      original: this.#destination.bytes,
      proposed: content,
      notes: this.#notes(saved.artifact),
    };
    await this.writeDocument(proposal);
    const { added, removed } = diffCounts(proposal);
    this.#deps.io.out(
      render([
        "",
        `Proposed CLAUDE.md · ${saved.accepted} accepted · ${saved.rejected} rejected · ` +
          `+${added} −${removed} lines`,
        `Content: ${proposal.hash}`,
        ...(proposal.notes.length === 0 ? [] : ["", ...proposal.notes.flatMap((n) => wrap("", n))]),
        "",
        "The review document now has the full diff. To write this file:",
        `  ${this.#command("apply", `--approve ${proposal.hash}`)}`,
      ]),
    );
    return EXIT.done;
  }

  /** The session ends without changes (IMPL §2.10). */
  async #noChange(rejected: number): Promise<number> {
    await this.writeDocument();
    const unresolved = unresolvedItems(this.#records).length;
    this.#deps.io.out(
      render([
        "",
        `DONE · no changes · session ${this.#opened.sessionId}`,
        "",
        "Your existing CLAUDE.md was kept as it is.",
        "",
        `  0 changes · ${rejected} recommendation${rejected === 1 ? "" : "s"} rejected · ` +
          `${unresolved} item${unresolved === 1 ? "" : "s"} unresolved`,
      ]),
    );
    return EXIT.done;
  }

  /** The notes on assembly (IMPL §2.7): removed anchors, and sections left with a heading only. */
  #notes(artifact: RecordOf<"artifact_revision">): string[] {
    const labels = this.#labels;
    const blocks = this.#destination.blocks;
    const state = currentState(this.#records);
    const numbers = this.#numbers();
    const accepted = artifact.selectedRevisionIds.flatMap((id) => {
      const r = [...state.recommendations.values()].find((x) => x.id === id);
      return r === undefined ? [] : [r];
    });
    const removes = accepted.filter(
      (r) => r.operation === "remove" && r.target.kind !== "newSection",
    );
    /** The remove that takes `blockId`, directly or with its section. */
    const removerOf = (blockId: string) =>
      removes.find((r) => {
        if (r.target.kind === "newSection") return false;
        if (r.target.blockId === blockId) return true;
        const block = labels.block(r.target.blockId);
        return (
          block.type === "heading" &&
          labels.sectionBlocks(r.target.blockId).some((b) => b.blockId === blockId)
        );
      });
    const notes: string[] = [];
    for (const r of accepted) {
      if (r.operation !== "add" || r.target.kind === "newSection") continue;
      const remover = removerOf(r.target.blockId);
      if (remover === undefined) continue;
      notes.push(
        `Recommendation ${numbers.get(r.recommendationId)} adds text ${labels.target(r.target)}, ` +
          `which recommendation ${numbers.get(remover.recommendationId)} removes: the text goes ` +
          `where that ${r.target.kind === "section" ? "section" : "block"} was.`,
      );
    }
    const removed = new Set(
      blocks.filter((b) => removerOf(b.blockId) !== undefined).map((b) => b.blockId),
    );
    for (const heading of blocks.filter((b) => b.type === "heading" && !removed.has(b.blockId))) {
      const section = labels.sectionBlocks(heading.blockId).slice(1);
      const kept = section.filter((b) => !removed.has(b.blockId));
      const intoIt = accepted.some(
        (r) =>
          r.operation === "add" &&
          r.target.kind !== "newSection" &&
          (r.target.blockId === heading.blockId ||
            section.some((b) => r.target.kind !== "newSection" && b.blockId === r.target.blockId)),
      );
      if (section.length > 0 && kept.length === 0 && !intoIt)
        notes.push(
          `With these decisions, the section ${labels.sectionName(heading.blockId)} keeps its ` +
            "heading and nothing else.",
        );
    }
    return notes;
  }
}

/** `add · policy · new section Testing`: the overview's description, with every target named. */
function describeWithTarget(r: Recommendation, labels: Labels): string {
  return r.target.kind === "newSection"
    ? `${describe(r, labels)} · ${labels.target(r.target)}`
    : describe(r, labels);
}

/** A message kept within 80 columns (IMPL §2.1). */
function wrapped(text: string): string {
  return wrap("", text).join("\n");
}

/** `lead` and `text` on one line of at most 80 columns, cut with "…" (IMPL §2.7). */
function oneLine(lead: string, text: string, width = 80): string {
  const line = `${lead}${text.replace(/\s+/g, " ").trim()}`;
  return line.length <= width ? line : `${line.slice(0, width - 1).trimEnd()}…`;
}
