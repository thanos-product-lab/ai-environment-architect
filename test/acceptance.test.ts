import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { exportRun } from "../src/core/export/run-export.js";
import { callTwoShare, renderRates, runRates } from "../scripts/live/rates.js";
import { replayRun } from "../scripts/live/replay.js";
import { loadRun } from "../scripts/live-rates.js";
import { bodyBytes, messageBody, readMessage } from "../src/adapters/claude/client.js";
import { runCommand } from "../src/cli/commands.js";
import type { ModelPorts } from "../src/cli/deps.js";
import { openStorageFor } from "../src/cli/sessions.js";
import { sha256 } from "../src/core/hash.js";
import type { ModelRequest, SendResult } from "../src/core/request.js";
import { scopeProblem } from "../src/core/session/answers-file.js";

type Scope = Parameters<typeof scopeProblem>[0];

import { currentState } from "../src/core/session/current.js";
import {
  confirmNotice,
  DATA_NOTICE_VERSION,
  parseNotices,
  serialiseNotices,
} from "../src/core/session/notices.js";
import type { SessionFile } from "../src/core/session/records.js";
import { exclusions } from "../src/core/session/selections.js";
import type { SelectionsFile } from "../src/core/session/selections-file.js";
import { CALL_SCHEMAS } from "../src/schemas/index.js";
import { type CliHarness, cliHarness } from "./support/cli.js";
import { latestState, ofType, session, sessionIdOf } from "./support/cli-session.js";

// The M7 acceptance test (IMPL §2.14): the whole CLI on a temporary copy of kutt at its pinned
// commit, without a terminal, driven by the live run's recorded responses through a fake sender,
// with answers and selections files. The real checkout is only read, to copy it. It runs where
// AEA_KUTT_CHECKOUT names the checkout, on the developer's machine; CI skips it.
//
// Pass 1: start, continue (calls 1–3), answer, recommend (call 4), review, apply: applied.
// Pass 2: the same up to review, then a correction and recommend (call 5); the first proposal's
// hash is then refused, and a second review and apply end the session applied.
//
// Expected files: `acceptance/` in the run's directory. AEA_WRITE_EXPECTED=1 writes them from
// the run instead of checking, for a deliberate change, which the developer then reviews.

const CHECKOUT = process.env["AEA_KUTT_CHECKOUT"];
const PIN = "279b491b53bbd01fbae70f603222526962772061";
const RUN = new URL(
  "./fixtures/live/kutt/ses_4c7e4dc7-0c9d-4e7e-addd-0a67d94bad8a/",
  import.meta.url,
);
const EXPECTED = new URL("acceptance/", RUN);
const WRITE_EXPECTED = process.env["AEA_WRITE_EXPECTED"] === "1";
const API_KEY = { ANTHROPIC_API_KEY: "dummy-key-the-fake-never-sends" };

type Purpose = keyof typeof CALL_SCHEMAS;

/** The recorded calls each purpose answers with, in order. Seq 116 is the API's 400, skipped. */
const RECORDED: Readonly<Record<Purpose, readonly number[]>> = {
  analyse: [14],
  analyse_expansion: [68],
  generate_questions: [85],
  recommend: [103],
  regenerate_recommendations: [119],
};

const recordedSession = JSON.parse(readFileSync(new URL("session.json", RUN), "utf8")) as {
  records: {
    type: string;
    seq: number;
    revision: number;
    purpose?: string;
    inputManifest?: { contextHash: string; tokenCheck: { inputTokens: number } };
  }[];
};
const recordedCall = (seq: number) => {
  const call = recordedSession.records.find(
    (r) => r.type === "model_call" && r.seq === seq && r.revision === 1,
  );
  if (call?.inputManifest === undefined) throw new Error(`no recorded call at seq ${seq}`);
  return call.inputManifest;
};
const pad = (seq: number) => String(seq).padStart(4, "0");

/**
 * The model, faked from the run's records: each send of a purpose gets that purpose's next
 * recorded response; token counts and limits are the run's. A send the run didn't record fails.
 */
function recordedModel(h: () => CliHarness): ModelPorts & { readonly sent: Purpose[] } {
  const used: Partial<Record<Purpose, number>> = {};
  const sent: Purpose[] = [];
  const purposeOf = (request: ModelRequest): Purpose => {
    const found = (Object.keys(CALL_SCHEMAS) as Purpose[]).find(
      (p) => JSON.stringify(CALL_SCHEMAS[p].apiSchema) === JSON.stringify(request.schema),
    );
    if (found === undefined) throw new Error("a request with an unknown schema");
    return found;
  };
  const next = (purpose: Purpose, take: boolean): number => {
    const index = used[purpose] ?? 0;
    const seq = RECORDED[purpose][index];
    if (seq === undefined) throw new Error(`a ${purpose} call the run didn't record`);
    if (take) used[purpose] = index + 1;
    return seq;
  };
  return {
    sent,
    sender: {
      requestBytes: (request) => bodyBytes(messageBody(request)),
      async send(request): Promise<SendResult> {
        const purpose = purposeOf(request);
        const seq = next(purpose, true);
        sent.push(purpose);
        if (purpose === "analyse") {
          // The context must be the one the run sent, or the responses would be misread.
          const started = ofType(session(h()), "model_call")
            .filter((c) => c.purpose === "analyse")
            .at(-1);
          const hash =
            started !== undefined && "inputManifest" in started
              ? started.inputManifest?.contextHash
              : undefined;
          if (hash !== recordedCall(14).contextHash)
            throw new Error(
              `call 1's context hash is ${hash}, not the run's ${recordedCall(14).contextHash}`,
            );
        }
        const bytes = new Uint8Array(
          readFileSync(new URL(`${pad(seq)}-${purpose}.response.json`, RUN)),
        );
        return {
          kind: "response",
          requestBytes: bodyBytes(messageBody(request)),
          responseBytes: bytes,
          message: readMessage(bytes),
        };
      },
    },
    counter: {
      async countTokens(request) {
        return {
          state: "counted",
          inputTokens: recordedCall(next(purposeOf(request), false)).tokenCheck.inputTokens,
        };
      },
    },
    models: {
      async modelLimits() {
        return { state: "known", maxInputTokens: 1_000_000, maxOutputTokens: 128_000 };
      },
    },
  };
}

const git = (repo: string, ...args: string[]) =>
  execFileSync("git", ["-C", repo, ...args], {
    encoding: "utf8",
    env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
  }).trim();

/** Every working-tree file but `CLAUDE.md`, by path, with its hash. `.git` is checked by git. */
function workingFiles(repo: string): Map<string, string> {
  const files = new Map<string, string>();
  for (const entry of readdirSync(repo, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name).slice(repo.length + 1);
    if (path === "CLAUDE.md" || path.startsWith(".git/")) continue;
    files.set(
      path,
      createHash("sha256")
        .update(readFileSync(join(repo, path)))
        .digest("hex"),
    );
  }
  return files;
}

const harnesses: CliHarness[] = [];
afterAll(() => {
  for (const h of harnesses.splice(0)) h.cleanup();
});

/** A copy of the checkout, checked at the pin and clean, with the data notice confirmed. */
async function copy(): Promise<{ h: CliHarness; model: ReturnType<typeof recordedModel> }> {
  let h: CliHarness | undefined;
  const model = recordedModel(() => h as CliHarness);
  h = cliHarness({ copyOf: CHECKOUT as string, env: API_KEY, model });
  harnesses.push(h);
  expect(git(h.repo, "rev-parse", "HEAD")).toBe(PIN);
  expect(git(h.repo, "status", "--porcelain")).toBe("");
  const storage = openStorageFor(h.deps);
  const notices = confirmNotice(
    parseNotices(await storage.store.readNotices()),
    h.repo,
    DATA_NOTICE_VERSION,
    h.deps.clock.now(),
  );
  await storage.store.writeNotices(new TextEncoder().encode(serialiseNotices(notices)));
  return { h, model };
}

/** Runs one command without a terminal; its exit code, and output for the report. */
async function run(h: CliHarness, ...args: string[]) {
  const once = h.with({});
  const code = await runCommand(args, once.deps);
  return { code, out: once.out(), err: once.err() };
}

async function ok(h: CliHarness, ...args: string[]): Promise<string> {
  const result = await run(h, ...args);
  if (result.code !== 0)
    throw new Error(`aea ${args.join(" ")} exited ${result.code}:\n${result.out}\n${result.err}`);
  return result.out;
}

/** The run's answers file, on the new session's IDs (IMPL §2.14 step 4). */
function answersFor(h: CliHarness, withCorrection: boolean): string {
  const recorded = JSON.parse(readFileSync(new URL("answers.json", RUN), "utf8"));
  const current = [...currentState(session(h).records).questions.values()];
  const byPrompt = new Map(current.map((q) => [q.prompt, q.questionId]));
  const scopeOf = new Map(current.map((q) => [q.questionId, q.scope]));
  const idOf = (old: string) => {
    const prompt = recorded.questions.find(
      (q: { questionId: string }) => q.questionId === old,
    )?.prompt;
    const id = byPrompt.get(prompt);
    if (id === undefined) throw new Error(`no question in the new session asks: ${prompt}`);
    return id;
  };
  const { runId: _alias, ...rest } = recorded;
  const file = {
    ...rest,
    sessionId: sessionIdOf(h),
    // The run predates the rule that an answer keeps or narrows its question's scope (IMPL
    // §2.6): an answer wider than its question's scope is given the question's scope.
    questions: recorded.questions.map(
      (q: { questionId: string; answer: { scope: unknown } | null }) => {
        const questionId = idOf(q.questionId);
        const asked = scopeOf.get(questionId) as Scope;
        const answer =
          q.answer === null || scopeProblem(asked, q.answer.scope as Scope) === undefined
            ? q.answer
            : { ...q.answer, scope: asked };
        return { ...q, questionId, answer };
      },
    ),
    correction: withCorrection
      ? { ...recorded.correction, questionId: idOf(recorded.correction.questionId) }
      : null,
  };
  const path = join(h.storage, withCorrection ? "answers-correction.json" : "answers.json");
  writeFileSync(path, JSON.stringify(file, null, 2));
  return path;
}

/** Every current recommendation accepted, in order, unless it excludes one already accepted. */
async function selectionsFor(h: CliHarness): Promise<string> {
  const template = JSON.parse(await ok(h, "review", "--template")) as SelectionsFile;
  const records = session(h).records;
  const accepted = new Set<string>();
  const file = {
    ...template,
    selections: template.selections.map((s) => {
      const clash = exclusions(records, undefined, s.recommendationId).some((e) =>
        accepted.has(e.recommendationId),
      );
      if (!clash) accepted.add(s.recommendationId);
      return { ...s, choice: clash ? "reject" : "accept" };
    }),
  };
  const path = join(
    h.storage,
    `selections-${template.selections.map((s) => s.revision).join("")}.json`,
  );
  writeFileSync(path, JSON.stringify(file, null, 2));
  return path;
}

const hashIn = (out: string) => {
  const hash = /aea apply --approve (sha256:[0-9a-f]{64})/.exec(out)?.[1];
  if (hash === undefined) throw new Error(`review printed no hash:\n${out}`);
  return hash;
};

/** The checks every pass ends with (IMPL §2.14 step 6), and the file against the stored one. */
async function checkApplied(
  h: CliHarness,
  before: Map<string, string>,
  hash: string,
  expected: string,
) {
  const written = readFileSync(join(h.repo, "CLAUDE.md"));
  expect(sha256(written)).toBe(hash);
  expect(latestState(session(h))).toMatchObject({ stage: "complete", outcome: "applied" });
  expect(existsSync(join(h.storage, "sessions", sessionIdOf(h), "review.md"))).toBe(true);
  expect(
    readdirSync(h.repo, { recursive: true }).some((p) => String(p).endsWith("review.md")),
  ).toBe(false);
  expect(workingFiles(h.repo)).toEqual(before);
  expect(git(h.repo, "rev-parse", "HEAD")).toBe(PIN);
  expect(git(h.repo, "status", "--porcelain")).toBe("?? CLAUDE.md");
  // `status` runs the load checks: exit 1 if the session fails one.
  expect((await run(h, "status")).code).toBe(0);

  const path = new URL(expected, EXPECTED);
  if (WRITE_EXPECTED) {
    mkdirSync(dirname(path.pathname), { recursive: true });
    writeFileSync(path, written);
  } else expect(written).toEqual(readFileSync(path));
}

/** The session exported as `pnpm live-run` would, then read by live-rates and live-replay. */
async function checkExports(h: CliHarness): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), "aea-export-"));
  try {
    const sessionDir = join(h.storage, "sessions", sessionIdOf(h));
    const file = session(h) as SessionFile;
    const files = await exportRun(
      file,
      { read: (ref) => readFile(join(sessionDir, ref)).then((b) => new Uint8Array(b)) },
      [],
    );
    for (const [path, bytes] of files) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), bytes);
    }
    const loaded = await loadRun(dir);
    expect(renderRates(runRates(loaded), callTwoShare([loaded]))).toContain("kutt");
    const replay = replayRun(dir, { first: 1, last: 5 });
    for (const call of replay.calls) {
      expect(
        call,
        `${call.purpose} at seq ${call.seq}: ${JSON.stringify(call).slice(0, 400)}`,
      ).toMatchObject({
        kind: "replayed",
      });
      if (call.kind === "replayed")
        expect(call.changes, `${call.purpose} at seq ${call.seq}`).toEqual([]);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe.skipIf(CHECKOUT === undefined)("the M7 acceptance test on kutt (IMPL §2.14)", () => {
  it("pass 1: start to applied, with files for the answers and the decisions", async () => {
    const { h, model } = await copy();
    const before = workingFiles(h.repo);
    await ok(h, "start", h.repo);
    await ok(h, "continue");
    await ok(h, "answer", "--answers", answersFor(h, false));
    await ok(h, "recommend");
    const hash = hashIn(await ok(h, "review", "--selections", await selectionsFor(h)));
    await ok(h, "apply", "--approve", hash);
    expect(model.sent).toEqual(["analyse", "analyse_expansion", "generate_questions", "recommend"]);
    await checkApplied(h, before, hash, "CLAUDE.md");
    await checkExports(h);
  }, 120_000);

  it("pass 2: a correction after review regenerates, and the earlier proposal can't be approved", async () => {
    const { h, model } = await copy();
    const before = workingFiles(h.repo);
    await ok(h, "start", h.repo);
    await ok(h, "continue");
    await ok(h, "answer", "--answers", answersFor(h, false));
    await ok(h, "recommend");
    const first = hashIn(await ok(h, "review", "--selections", await selectionsFor(h)));

    await ok(h, "answer", "--answers", answersFor(h, true));
    await ok(h, "recommend");
    expect(model.sent.at(-1)).toBe("regenerate_recommendations");
    const refused = await run(h, "apply", "--approve", first);
    expect(refused.code).toBe(3);
    expect(readdirSync(h.repo).includes("CLAUDE.md")).toBe(false);

    const second = hashIn(await ok(h, "review", "--selections", await selectionsFor(h)));
    await ok(h, "apply", "--approve", second);
    expect(model.sent).toEqual([
      "analyse",
      "analyse_expansion",
      "generate_questions",
      "recommend",
      "regenerate_recommendations",
    ]);
    await checkApplied(h, before, second, "CLAUDE.corrected.md");
    await checkExports(h);
  }, 120_000);
});
