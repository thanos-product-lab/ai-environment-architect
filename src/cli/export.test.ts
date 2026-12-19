import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  type CliHarness,
  type CliHarnessOptions,
  FIRST_SESSION,
  recommendations,
} from "../../test/support/cli.js";
import { atRecommend, ofType, onTerminal, session } from "../../test/support/cli-session.js";
import { SECRET_FIXTURES } from "../../test/support/secret-fixtures.js";
import { runCommand } from "./commands.js";

// `aea export` (IMPL §4.10, §2.2): the run export of a session to a new directory, after the
// secret scan and the privacy check, with no lock, no key and nothing sent.

const ID = FIRST_SESSION;
const harnesses: CliHarness[] = [];
const outs: string[] = [];
afterEach(() => {
  for (const h of harnesses.splice(0)) h.cleanup();
  for (const dir of outs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const DECIDE = "[a] Accept   [r] Reject   [q] Quit without saving";

/** A session through review, with `review.md` and a proposed file. */
async function reviewed(options: CliHarnessOptions = {}): Promise<CliHarness> {
  const h = await atRecommend(harnesses, options);
  if ((await runCommand(["recommend"], h.with({ script: [recommendations(["r1"])] }).deps)) !== 0)
    throw new Error("recommend failed");
  const { code } = await onTerminal(
    h,
    ["review"],
    [
      [DECIDE, "a"],
      ["[y/N]", "y"],
    ],
  );
  if (code !== 0) throw new Error("review failed");
  return h;
}

/** A new directory to export into, which doesn't exist yet. */
function outDir(): string {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), "aea-export-out-")));
  outs.push(parent);
  return join(parent, "export");
}

async function exportTo(
  h: CliHarness,
  out: string,
  more: CliHarnessOptions = {},
  ...extra: string[]
) {
  const run = h.with(more);
  const code = await runCommand(["export", "--session", ID, "--out", out, ...extra], run.deps);
  return { code, out: run.out(), err: run.err() };
}

/** Every file under `dir`, by relative path, with a hash of its bytes. */
function tree(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  const walk = (at: string): void => {
    for (const name of readdirSync(at)) {
      const path = join(at, name);
      if (statSync(path).isDirectory()) walk(path);
      else
        files[relative(dir, path).split(sep).join("/")] = createHash("sha256")
          .update(readFileSync(path))
          .digest("hex");
    }
  };
  walk(dir);
  return files;
}

const sessionDir = (h: CliHarness) => join(h.storage, "sessions", ID);

describe("aea export (IMPL §4.10)", () => {
  it("writes the session, the exchanges, the content files, review.md and the manifest", async () => {
    const h = await reviewed();
    const out = outDir();
    const { code, out: stdout } = await exportTo(h, out);
    expect(code).toBe(0);

    const files = Object.keys(tree(out));
    const calls = ofType(session(h), "model_call").filter((c) => c.state === "started");
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      const base = `${String(call.seq).padStart(4, "0")}-${call.purpose}`;
      expect(files).toContain(`${base}.request.json`);
      const exported = readFileSync(join(out, `${base}.request.json`));
      const kept = readFileSync(join(sessionDir(h), call.retainedInputRef as string));
      expect(exported.equals(kept), base).toBe(true);
    }
    expect(files).toContain("session.json");
    expect(files).toContain("manifest.json");
    expect(files.filter((f) => f.startsWith("content/")).length).toBeGreaterThan(0);
    // The review document, with the root in its header replaced by the repository's name.
    const review = readFileSync(join(sessionDir(h), "review.md"), "utf8");
    const name = session(h).session.repository.name;
    expect(review).toContain(`Repository: ${h.repo} (`);
    expect(readFileSync(join(out, "review.md"), "utf8")).toBe(
      review.replace(`Repository: ${h.repo} (`, `Repository: ${name} (`),
    );
    const exported = JSON.parse(readFileSync(join(out, "session.json"), "utf8"));
    expect(exported.session.repository.root).toBe(exported.session.repository.name);

    expect(stdout).toContain(`· session ${ID}`);
    expect(stdout).toContain("It holds content from the repository that was sent to the model.");
    expect(stdout).toContain("Share it only as the repository's owner would allow.");
    expect(stdout.split("\n").every((line) => line.length <= 80 || line.includes(out))).toBe(true);
  });

  it("gives each call's versions in the freeze document's form, and the generation settings", async () => {
    const h = await reviewed();
    const out = outDir();
    expect((await exportTo(h, out)).code).toBe(0);
    const manifest = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8"));
    const records = session(h).records;
    const started = ofType(session(h), "model_call").filter((c) => c.state === "started");
    expect(manifest.calls).toHaveLength(started.length);
    for (const [i, call] of started.entries())
      expect(manifest.calls[i].versions).toEqual({
        promptVersion: call.promptVersion,
        promptHash: call.promptHash,
        schemaVersion: call.schemaVersion,
        schemaHash: call.schemaHash,
        validatorVersion: call.validatorVersion,
        detectorVersion: call.detectorVersion,
        apiVersion: call.apiVersion,
        priceTable: call.priceTable,
      });
    const config = records.find((r) => r.type === "generation_config");
    expect(manifest.productVersion).toBe(session(h).session.productVersion);
    expect(manifest.generation[0]).toMatchObject({
      requestedModel: config?.type === "generation_config" ? config.requestedModel : undefined,
      effort: "medium",
      questionBudget: 5,
    });
  });

  it("needs no key, takes no lock and leaves the session directory as it was", async () => {
    const h = await reviewed();
    const before = tree(sessionDir(h));
    const out = outDir();
    const { code } = await exportTo(h, out, { env: { ANTHROPIC_API_KEY: undefined } });
    expect(code).toBe(0);
    expect(tree(sessionDir(h))).toEqual(before);
    expect(existsSync(join(sessionDir(h), "session.lock"))).toBe(false);
  });

  it("writes the same bytes twice", async () => {
    const h = await reviewed();
    const [a, b] = [outDir(), outDir()];
    expect((await exportTo(h, a)).code).toBe(0);
    expect((await exportTo(h, b)).code).toBe(0);
    expect(tree(a)).toEqual(tree(b));
  });

  it("leaves out review.md when the session has none", async () => {
    const h = await atRecommend(harnesses);
    const out = outDir();
    expect((await exportTo(h, out)).code).toBe(0);
    expect(existsSync(join(out, "review.md"))).toBe(false);
    expect(existsSync(join(out, "session.json"))).toBe(true);
  });

  it("exports into an empty directory that exists", async () => {
    const h = await reviewed();
    const out = outDir();
    mkdirSync(out);
    expect((await exportTo(h, out)).code).toBe(0);
  });

  it("refuses an --out that isn't empty, with exit 3, writing nothing", async () => {
    const h = await reviewed();
    const out = outDir();
    mkdirSync(out);
    writeFileSync(join(out, "keep.txt"), "mine");
    const { code, err } = await exportTo(h, out);
    expect(code).toBe(3);
    expect(err).toContain(`${out} isn't empty`);
    expect(readdirSync(out)).toEqual(["keep.txt"]);
  });

  it("refuses an --out that is a file", async () => {
    const h = await reviewed();
    const out = outDir();
    mkdirSync(join(out, ".."), { recursive: true });
    writeFileSync(out, "a file");
    const { code, err } = await exportTo(h, out);
    expect(code).toBe(3);
    expect(err).toContain("exists and isn't a directory");
  });

  it("refuses an --out inside the repository, writing nothing there", async () => {
    const h = await reviewed();
    const before = tree(h.repo);
    const { code, err } = await exportTo(h, join(h.repo, "export"));
    expect(code).toBe(3);
    expect(err).toContain("is inside the repository");
    expect(tree(h.repo)).toEqual(before);
  });

  it("refuses an --out inside the storage directory, writing nothing in the session", async () => {
    const h = await reviewed();
    const before = tree(sessionDir(h));
    const { code, err } = await exportTo(h, join(sessionDir(h), "export"));
    expect(code).toBe(3);
    expect(err).toContain("is inside the storage directory");
    expect(tree(sessionDir(h))).toEqual(before);
  });

  it("refuses when the storage directory is inside the repository, exit 3", async () => {
    const h = await reviewed();
    const inside = join(h.repo, ".aea-store");
    mkdirSync(join(inside, "sessions"), { recursive: true });
    cpSync(sessionDir(h), join(inside, "sessions", ID), { recursive: true });
    const { code, err } = await exportTo(h, outDir(), {
      env: { AI_ENVIRONMENT_ARCHITECT_HOME: inside },
    });
    expect(code).toBe(3);
    expect(err).toContain("is inside the repository");
  });

  it("stops with exit 1, naming the directory, when a write fails", async () => {
    const h = await reviewed();
    const parent = realpathSync(mkdtempSync(join(tmpdir(), "aea-export-ro-")));
    outs.push(parent);
    chmodSync(parent, 0o500);
    try {
      const out = join(parent, "export");
      const { code, err } = await exportTo(h, out);
      expect(code).toBe(1);
      expect(err).toContain(`The export stopped while writing to ${out}`);
    } finally {
      chmodSync(parent, 0o700);
    }
  });

  it("needs --out, exit 2", async () => {
    const h = await reviewed();
    const run = h.with({});
    expect(await runCommand(["export", "--session", ID], run.deps)).toBe(2);
    expect(run.err()).toContain("`export` needs --out <dir>");
  });

  it("refuses an unknown session, exit 3", async () => {
    const h = await reviewed();
    const run = h.with({});
    const code = await runCommand(
      ["export", "--session", "ses_99990000-0000-4000-8000-000000000000", "--out", outDir()],
      run.deps,
    );
    expect(code).toBe(3);
  });

  it("finds the repository's latest session without --session", async () => {
    const h = await reviewed();
    const out = outDir();
    const run = h.with({});
    expect(await runCommand(["export", "--out", out], run.deps)).toBe(0);
    expect(run.out()).toContain(`· session ${ID}`);
  });

  it.each([
    ["git email", { identity: { hostname: "devbox", username: "devuser", gitEmail: ID } }],
    ["host name", { identity: { hostname: "package", username: "devuser", gitEmail: undefined } }],
    ["user name", { identity: { hostname: "devbox", username: "package", gitEmail: undefined } }],
    ["API key", { env: { ANTHROPIC_API_KEY: ID } }],
  ] as const)(
    "refuses an export holding the %s, naming the file and kind, never the value",
    async (kind, more) => {
      const h = await reviewed();
      const out = outDir();
      const { code, err } = await exportTo(h, out, more as CliHarnessOptions);
      expect(code).toBe(3);
      expect(err).toMatch(
        new RegExp(`^Not exported: \\S+ contains the ${kind}\\. Nothing was written`),
      );
      expect(err).not.toContain("package");
      expect(err.replace(`-${ID}`, "")).not.toMatch(/ses_0001.*contains/);
      expect(existsSync(out)).toBe(false);
    },
  );

  it("refuses a file that matches the secret scan, naming the file and the rule", async () => {
    const h = await reviewed();
    const secret = SECRET_FIXTURES.find((f) => f.rule === "private-key")?.matches[0] as string;
    writeFileSync(join(sessionDir(h), "review.md"), `# Review\n\n${secret}\n`);
    const out = outDir();
    const { code, err } = await exportTo(h, out);
    expect(code).toBe(3);
    expect(err).toContain("Not exported: review.md matches the secret scan (rule private-key).");
    expect(err).not.toContain(secret);
    expect(existsSync(out)).toBe(false);
  });

  it("is in the usage, with what an export holds", async () => {
    const h = await reviewed();
    const run = h.with({});
    expect(await runCommand(["frobnicate"], run.deps)).toBe(2);
    expect(run.err()).toContain("aea export [--session <id>] --out <dir>");
    expect(run.err()).toContain(
      "It holds repository content: share it only as the repository's owner",
    );
  });
});
