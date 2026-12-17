import {
  chmodSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  CALLS_1_TO_3,
  type CliHarness,
  type CliHarnessOptions,
  FIRST_SESSION,
  recommendations,
  started,
  TWO_QUESTIONS,
} from "../../test/support/cli.js";
import {
  atRecommend,
  edit,
  latestState,
  ofType,
  onTerminal,
  session,
  sessionIdOf,
} from "../../test/support/cli-session.js";
import { sha256 } from "../core/hash.js";
import { temporaryName } from "../core/session/apply.js";
import { recordReview } from "../core/session/artifacts.js";
import { currentState } from "../core/session/current.js";
import { blockerText } from "./apply.js";
import { runCommand } from "./commands.js";

const ID = FIRST_SESSION;

// `apply --approve <hash>` (IMPL §2.9, §2.11; DM §11): the hash check, freshness with its blocked
// and warning tiers, the approval and the attempt, the write, and recovery of an interrupted one.

const harnesses: CliHarness[] = [];
afterEach(() => {
  for (const h of harnesses.splice(0)) h.cleanup();
});

const DECIDE = "[a] Accept   [r] Reject   [q] Quit without saving";
const WRITE_ANYWAY = "Write CLAUDE.md anyway?  [y/N]";

/** A session at stage apply, every one of `keys` accepted, and the proposal's hash. */
async function atApply(
  keys: Parameters<typeof recommendations>[0] = ["r1"],
  options: CliHarnessOptions = {},
): Promise<{ h: CliHarness; hash: string }> {
  const h = await atRecommend(harnesses, options);
  return { h, hash: await proposed(h, keys) };
}

async function proposed(h: CliHarness, keys: NonNullable<Parameters<typeof recommendations>[0]>) {
  if ((await runCommand(["recommend"], h.with({ script: [recommendations(keys)] }).deps)) !== 0)
    throw new Error("recommend failed");
  const { code } = await onTerminal(
    h,
    ["review"],
    [...keys.map(() => [DECIDE, "a"] as const), ["[y/N]", "y"]],
  );
  if (code !== 0) throw new Error("review failed");
  const artifact = currentState(session(h).records).activeArtifact;
  if (artifact === undefined) throw new Error("no proposal");
  return artifact.proposedHash;
}

/** A session started without `CLAUDE.md`, one question, and one new section accepted. */
async function atApplyWithoutDestination(): Promise<{ h: CliHarness; hash: string }> {
  const q2 = JSON.stringify({ questions: [JSON.parse(TWO_QUESTIONS).questions[1]] });
  const h = await started({
    script: [...CALLS_1_TO_3.slice(0, 2), q2],
    without: ["CLAUDE.md"],
  });
  harnesses.push(h);
  if ((await runCommand(["continue"], h.deps)) !== 0) throw new Error(h.err());
  const { code } = await onTerminal(
    h,
    ["answer"],
    [
      ["[s] Skip   [q] Save and quit", "1"],
      ["Press Enter to keep it", ""],
      ["an empty line ends them", ""],
      ["[x] Discard", "y"],
    ],
  );
  if (code !== 0) throw new Error("answer failed");
  return { h, hash: await proposed(h, ["r1"]) };
}

const claudeMd = (h: CliHarness) => join(h.repo, "CLAUDE.md");
const temporaryFiles = (h: CliHarness) => readdirSync(h.repo).filter((f) => f.endsWith(".tmp"));
const attempts = (h: CliHarness) => ofType(session(h), "apply_attempt");
const reviews = (h: CliHarness) => ofType(session(h), "review");

async function apply(h: CliHarness, hash: string, ...extra: string[]) {
  const run = h.with({});
  const code = await runCommand(["apply", "--approve", hash, ...extra], run.deps);
  return { code, out: run.out(), err: run.err() };
}

describe("apply (IMPL §2.9; DM §11.2)", () => {
  it("writes the proposed file, records the approval, the attempt and the outcome applied", async () => {
    const { h, hash } = await atApply();
    const { code, out } = await apply(h, hash);
    expect(code).toBe(0);
    const bytes = readFileSync(claudeMd(h));
    expect(sha256(bytes)).toBe(hash);
    expect(out).toContain(`DONE · step 5 of 5 · session ${sessionIdOf(h)}`);
    expect(out).toContain(`Wrote ${claudeMd(h)} (${bytes.length} bytes)`);
    expect(out).toContain(`Content: ${hash}`);
    expect(out).toContain("Session outcome: applied");
    expect(out).toContain("The file has not been committed.");
    expect(reviews(h)).toMatchObject([{ outcome: "approved", contentHash: hash }]);
    expect(attempts(h).map((a) => a.state)).toEqual(["started", "succeeded"]);
    expect(attempts(h)[1]).toMatchObject({ resultHash: hash, freshness: { state: "fresh" } });
    expect(latestState(session(h))).toMatchObject({
      stage: "complete",
      status: "completed",
      outcome: "applied",
    });
    expect(temporaryFiles(h)).toEqual([]);
  });

  it("refuses any hash but the proposal's, exit 3, recording and writing nothing", async () => {
    const { h, hash } = await atApply();
    const before = session(h).records.length;
    const original = readFileSync(claudeMd(h), "utf8");
    const wrong = `sha256:${"0".repeat(64)}`;
    const { code, err } = await apply(h, wrong);
    expect(code).toBe(3);
    expect(err).toContain(`This isn't the hash of the proposed file. The proposal is ${hash}`);
    expect(err).toContain(`run \`aea review --session ${ID}\` to see it.`);
    expect((await apply(h, hash.slice(0, 20))).code).toBe(3);
    expect(session(h).records).toHaveLength(before);
    expect(readFileSync(claudeMd(h), "utf8")).toBe(original);
  });

  it("is refused once the session is applied, or ended without changes, exit 3", async () => {
    const { h, hash } = await atApply();
    expect((await apply(h, hash)).code).toBe(0);
    const again = await apply(h, hash);
    expect(again.code).toBe(3);
    expect(again.err).toContain("finished (outcome applied)");
    expect(attempts(h)).toHaveLength(2);

    const other = await atRecommend(harnesses);
    await runCommand(["recommend"], other.with({ script: [recommendations(["r1"])] }).deps);
    await onTerminal(
      other,
      ["review"],
      [
        [DECIDE, "r"],
        ["[y/N]", "y"],
      ],
    );
    const original = readFileSync(claudeMd(other), "utf8");
    const none = await apply(other, hash);
    expect(none.code).toBe(3);
    expect(none.err).toContain("finished (outcome no_change)");
    expect(readFileSync(claudeMd(other), "utf8")).toBe(original);
  });

  it("refuses a symlinked destination, even one pointing outside the root, exit 3", async () => {
    const { h, hash } = await atApply();
    const outside = join(h.storage, "elsewhere.md");
    writeFileSync(outside, "# Elsewhere\n");
    rmSync(claudeMd(h));
    symlinkSync(outside, claudeMd(h));
    const before = session(h).records.length;
    const { code, err } = await apply(h, hash);
    expect(code).toBe(3);
    expect(err).toContain("isn't a regular file");
    expect(readFileSync(outside, "utf8")).toBe("# Elsewhere\n");
    expect(session(h).records).toHaveLength(before);
  });
});

describe("apply when the write fails (DM §11.2 steps 5 and 6)", () => {
  it("says the file wasn't changed and records the attempt failed, exit 1", async () => {
    const { h, hash } = await atApply();
    const original = readFileSync(claudeMd(h), "utf8");
    chmodSync(h.repo, 0o555);
    try {
      const { code, err } = await apply(h, hash);
      expect(code).toBe(1);
      expect(err).toContain(
        "The proposed file couldn't be written (permission denied). CLAUDE.md wasn't changed.",
      );
    } finally {
      chmodSync(h.repo, 0o755);
    }
    expect(readFileSync(claudeMd(h), "utf8")).toBe(original);
    expect(attempts(h).at(-1)).toMatchObject({
      state: "failed",
      error: { reason: "write_failed", detail: "permission_denied" },
    });
    expect(temporaryFiles(h)).toEqual([]);
    expect(latestState(session(h))).toMatchObject({ stage: "apply" });
  });
});

describe("apply when the repository changed (DM §11.1)", () => {
  it("blocks a file added in a supporting finding's scope", async () => {
    const { h, hash } = await atApply();
    writeFileSync(join(h.repo, "src/new.ts"), "export const b = 1;\n");
    const { code, out } = await apply(h, hash);
    expect(code).toBe(3);
    expect(out).toContain(
      "  • src/new.ts was added (a path added in a supporting finding's scope)",
    );
  });

  it("reuses the approval after a blocked attempt, and a refused run saves nothing", async () => {
    const { h, hash } = await atApply();
    const original = readFileSync(claudeMd(h), "utf8");
    writeFileSync(claudeMd(h), "# Rules\n\n- Edited by hand.\n");
    expect((await apply(h, hash)).code).toBe(3);
    const file = join(h.storage, "sessions", sessionIdOf(h), "session.json");
    const saved = readFileSync(file);
    expect((await apply(h, `sha256:${"0".repeat(64)}`)).code).toBe(3);
    expect(readFileSync(file)).toEqual(saved);

    writeFileSync(claudeMd(h), original);
    expect((await apply(h, hash)).code).toBe(0);
    expect(reviews(h)).toHaveLength(1);
    expect(attempts(h).map((a) => a.state)).toEqual(["blocked", "started", "succeeded"]);
  });

  it("blocks when CLAUDE.md was edited: one blocked attempt, nothing written, exit 3", async () => {
    const { h, hash } = await atApply();
    writeFileSync(claudeMd(h), "# Rules\n\n- Edited by hand.\n");
    const { code, out } = await apply(h, hash);
    expect(code).toBe(3);
    expect(out).toContain("Can't write: the repository changed in ways that affect this proposal.");
    expect(out).toContain("  • CLAUDE.md was edited since inspection (the destination changed)");
    expect(out.replace(/\n/g, " ")).toContain(
      "Nothing was written. Start a new session to analyse the current files (refresh isn't " +
        `in v0.1.0): aea start ${h.repo}`,
    );
    expect(readFileSync(claudeMd(h), "utf8")).toBe("# Rules\n\n- Edited by hand.\n");
    expect(reviews(h)).toHaveLength(1);
    expect(attempts(h)).toMatchObject([{ state: "blocked", freshness: { state: "blocked" } }]);
    expect(latestState(session(h))).toMatchObject({ stage: "apply" });
  });

  it("blocks when CLAUDE.md appeared since inspection (absent → present)", async () => {
    const { h, hash } = await atApplyWithoutDestination();
    writeFileSync(claudeMd(h), "# Written meanwhile\n");
    const { code, out } = await apply(h, hash);
    expect(code).toBe(3);
    expect(out).toContain("  • CLAUDE.md was added since inspection (the destination changed)");
    expect(readFileSync(claudeMd(h), "utf8")).toBe("# Written meanwhile\n");
    expect(attempts(h).map((a) => a.state)).toEqual(["blocked"]);
  });

  it("creates CLAUDE.md when it was absent and still is", async () => {
    const { h, hash } = await atApplyWithoutDestination();
    const { code } = await apply(h, hash);
    expect(code).toBe(0);
    expect(sha256(readFileSync(claudeMd(h)))).toBe(hash);
  });

  it("blocks when a file cited by a supporting finding was edited", async () => {
    const { h, hash } = await atApply(["r6"]);
    const manifest = join(h.repo, "package.json");
    writeFileSync(manifest, `${readFileSync(manifest, "utf8")}\n`);
    const { code, out } = await apply(h, hash);
    expect(code).toBe(3);
    expect(out).toContain("  • package.json changed (a cited file changed)");
    expect(attempts(h).map((a) => a.state)).toEqual(["blocked"]);
  });

  it("on a terminal, lists an unrelated edit and writes after y, recording the acknowledgement", async () => {
    const { h, hash } = await atApply();
    writeFileSync(join(h.repo, "src/a.ts"), "export const a = 2;\n");
    const { code, tty } = await onTerminal(h, ["apply", "--approve", hash], [[WRITE_ANYWAY, "y"]]);
    expect(code).toBe(0);
    expect(tty.out()).toContain(
      "Some files changed since inspection. None of them support this proposal.\n\n  src/a.ts\n",
    );
    expect(sha256(readFileSync(claudeMd(h)))).toBe(hash);
    expect(attempts(h).at(-1)).toMatchObject({
      state: "succeeded",
      freshness: { state: "acknowledged", changedPaths: ["src/a.ts"] },
    });
    expect(ofType(session(h), "effort_interval").slice(-2)).toMatchObject([
      { state: "open", stage: "apply" },
      { state: "closed" },
    ]);
  });

  it("on a terminal, No writes and records nothing but the prompt's effort, exit 3", async () => {
    const { h, hash } = await atApply();
    writeFileSync(join(h.repo, "src/a.ts"), "export const a = 2;\n");
    const original = readFileSync(claudeMd(h), "utf8");
    const before = session(h).records.length;
    const { code } = await onTerminal(h, ["apply", "--approve", hash], [[WRITE_ANYWAY, "n"]]);
    expect(code).toBe(3);
    expect(readFileSync(claudeMd(h), "utf8")).toBe(original);
    const added = session(h).records.slice(before);
    expect(added.map((r) => r.type)).toEqual(["effort_interval", "effort_interval"]);
  });

  it("on a terminal, q writes nothing, and Y counts as yes", async () => {
    const { h, hash } = await atApply();
    writeFileSync(join(h.repo, "src/a.ts"), "export const a = 2;\n");
    const quit = await onTerminal(h, ["apply", "--approve", hash], [[WRITE_ANYWAY, "q"]]);
    expect(quit.code).toBe(3);
    expect(attempts(h)).toEqual([]);
    const yes = await onTerminal(h, ["apply", "--approve", hash], [[WRITE_ANYWAY, "Y"]]);
    expect(yes.code).toBe(0);
    expect(sha256(readFileSync(claudeMd(h)))).toBe(hash);
  });

  it("refuses --acknowledge on a terminal, which asks instead, exit 2", async () => {
    const { h, hash } = await atApply();
    const tty = h.with({ tty: true });
    expect(await runCommand(["apply", "--approve", hash, "--acknowledge", "1"], tty.deps)).toBe(2);
    expect(tty.err()).toContain("--acknowledge is for runs without a terminal");
  });

  it("without a terminal, needs --acknowledge with the number of paths it listed", async () => {
    const { h, hash } = await atApply();
    writeFileSync(join(h.repo, "src/a.ts"), "export const a = 2;\n");
    const before = session(h).records.length;

    const unasked = await apply(h, hash);
    expect(unasked.code).toBe(3);
    expect(unasked.out).toContain("  src/a.ts\n");
    expect(unasked.err).toContain(
      `1 changed file. To write anyway: \`aea apply --session ${ID} --approve ${hash} --acknowledge 1\``,
    );
    const wrong = await apply(h, hash, "--acknowledge", "2");
    expect(wrong.code).toBe(3);
    expect(session(h).records).toHaveLength(before);
    expect(temporaryFiles(h)).toEqual([]);

    const right = await apply(h, hash, "--acknowledge", "1");
    expect(right.code).toBe(0);
    expect(sha256(readFileSync(claudeMd(h)))).toBe(hash);
    const added = session(h).records.slice(before);
    expect(added.find((r) => r.type === "effort_interval" && r.state === "closed")).toMatchObject({
      leftAt: { state: "unknown", reason: "file_input" },
    });
    expect(attempts(h).at(-1)).toMatchObject({
      freshness: { state: "acknowledged", changedPaths: ["src/a.ts"] },
    });
  });
});

describe("blockerText (IMPL §2.9)", () => {
  it("names the change and the rule for each kind of blocker", () => {
    const h = `sha256:${"b".repeat(64)}` as const;
    expect(
      [
        { rule: "destination", from: h, to: "absent" },
        { rule: "destination", from: h, to: "unavailable" },
        { rule: "cited_file", path: "docs/a.md", change: "removed", findingId: "fnd_1" },
        { rule: "missing_reference", value: "docs/setup.md", revisionId: "rrev_1" },
        { rule: "scope", path: "src/old.ts", change: "removed", findingId: "fnd_1" },
      ].map((b) => blockerText(b as never)),
    ).toEqual([
      "CLAUDE.md was removed since inspection (the destination changed)",
      "CLAUDE.md can't be read safely (the destination changed)",
      "docs/a.md was removed (a cited file changed)",
      "docs/setup.md is missing (a referenced path is missing)",
      "src/old.ts was removed (a path removed in a supporting finding's scope)",
    ]);
  });
});

describe("recovery of an interrupted apply (IMPL §2.11; DM §11.2)", () => {
  /**
   * The state a process leaves when killed after saving `started` and writing its temporary
   * file, before the rename: what step 4 and the first half of step 5 leave.
   */
  async function killedBeforeRename(h: CliHarness): Promise<string> {
    await edit(h, (log) => {
      const artifact = currentState(log.records).activeArtifact;
      if (artifact === undefined) throw new Error("no proposal");
      const review = recordReview(log, {
        artifactRevisionId: artifact.id,
        contentHash: artifact.proposedHash,
        outcome: "approved",
        actor: "developer",
        reviewedAt: "2026-11-01T10:30:00.000Z",
      });
      log.start({
        type: "apply_attempt",
        artifactRevisionId: artifact.id,
        reviewId: review.id,
        expectedOriginal: artifact.original,
        intendedHash: artifact.proposedHash,
        freshness: { state: "fresh" },
        state: "started",
        startedAt: "2026-11-01T10:30:01.000Z",
      });
    });
    const id = attempts(h).at(-1)?.applyAttemptId as string;
    const content = currentState(session(h).records).activeArtifact?.proposedContent as string;
    const bytes = readFileSync(join(h.storage, "sessions", sessionIdOf(h), content));
    writeFileSync(join(h.repo, temporaryName(id)), bytes);
    return id;
  }

  it("a kill between started and the rename: the next command records it failed, removes its temporary file, and apply then writes", async () => {
    const { h, hash } = await atApply();
    await killedBeforeRename(h);
    expect(temporaryFiles(h)).toHaveLength(1);
    // Any command that changes the session recovers first; this one is then refused.
    const run = h.with({});
    expect(await runCommand(["apply", "--approve", `sha256:${"0".repeat(64)}`], run.deps)).toBe(3);
    expect(run.out()).toContain(
      `The write didn't happen. To write it now: \`aea apply --session ${ID} --approve ${hash}\``,
    );
    // After the header, as every output starts with it (IMPL §2.1).
    expect(run.out().split("\n")[0]).toBe(`APPLY · step 5 of 5 · session ${sessionIdOf(h)}`);
    expect(temporaryFiles(h)).toEqual([]);
    expect(attempts(h).at(-1)).toMatchObject({
      state: "failed",
      error: { reason: "interrupted_before_write" },
    });

    const { code } = await apply(h, hash);
    expect(code).toBe(0);
    expect(sha256(readFileSync(claudeMd(h)))).toBe(hash);
    expect(reviews(h)).toHaveLength(1);
  });

  it("a kill after the rename: recorded succeeded, the outcome applied, nothing written again", async () => {
    const { h, hash } = await atApply();
    const id = await killedBeforeRename(h);
    const temporary = join(h.repo, temporaryName(id));
    writeFileSync(claudeMd(h), readFileSync(temporary));
    rmSync(temporary);
    const run = h.with({});
    expect(await runCommand(["apply", "--approve", hash], run.deps)).toBe(3);
    expect(run.out()).toContain("The write had completed. Nothing more to do.");
    expect(attempts(h).at(-1)).toMatchObject({ state: "succeeded", resultHash: hash });
    expect(latestState(session(h))).toMatchObject({ outcome: "applied" });
  });

  it("CLAUDE.md holding something else: recovery_required, reported as a conflict", async () => {
    const { h, hash } = await atApply();
    await killedBeforeRename(h);
    writeFileSync(claudeMd(h), "# Someone else's\n");
    const run = h.with({});
    expect(await runCommand(["apply", "--approve", `sha256:${"0".repeat(64)}`], run.deps)).toBe(3);
    expect(run.out()).toContain(
      "CLAUDE.md now contains something else. Review it before continuing.",
    );
    expect(attempts(h).at(-1)).toMatchObject({ state: "recovery_required" });
    expect(temporaryFiles(h)).toEqual([]);
    expect(readFileSync(claudeMd(h), "utf8")).toBe("# Someone else's\n");
    expect(existsSync(claudeMd(h))).toBe(true);

    // Applying now is blocked by the freshness checks: the destination changed.
    const { code, out } = await apply(h, hash);
    expect(code).toBe(3);
    expect(out).toContain("CLAUDE.md was edited since inspection");
    expect(readFileSync(claudeMd(h), "utf8")).toBe("# Someone else's\n");
  });
});
