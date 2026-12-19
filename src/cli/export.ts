import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkStorageOutsideRepository } from "../adapters/storage/location.js";
import { checkExport, type Forbidden, refusalText } from "../core/export/privacy.js";
import { exportRun } from "../core/export/run-export.js";
import { comparePaths } from "../core/paths.js";
import { latestState } from "../core/session/stages.js";
import type { CliDeps } from "./deps.js";
import { EXIT, refused, stopped, usageError } from "./exit.js";
import { render } from "./inspect.js";
import { API_KEY_VARIABLE } from "./model-steps.js";
import {
  findSession,
  header,
  openStorageFor,
  readSession,
  refuseStorageInside,
} from "./sessions.js";

// `aea export` (IMPL §4.10, §2.2): the session as the live-run protocol exports it, written to a
// new directory. It takes no lock, needs no key and sends nothing, and writes nothing in the
// session directory. Every file is built and checked, the secret scan and then the privacy
// check, before the first is written.

/** What the usage and the command's output say about what an export holds. */
export const EXPORT_HOLDS = [
  "It holds content from the repository that was sent to the model.",
  "Share it only as the repository's owner would allow.",
];

export async function exportSession(args: readonly string[], deps: CliDeps): Promise<number> {
  let values: { session?: string | undefined; out?: string | undefined };
  let positionals: string[];
  try {
    ({ values, positionals } = parseArgs({
      args: [...args],
      options: {
        session: { type: "string" },
        out: { type: "string" },
        debug: { type: "boolean" },
      },
      allowPositionals: true,
      strict: true,
    }));
  } catch (error) {
    throw usageError(error instanceof Error ? error.message : String(error));
  }
  if (positionals.length > 0) throw usageError("`export` takes no arguments but its options.");
  if (values.out === undefined || values.out === "")
    throw usageError("`export` needs --out <dir>, a new or empty directory.");

  const storage = openStorageFor(deps);
  const sessionId = await findSession(storage, deps, values.session);
  const file = await readSession(storage, sessionId);
  const root = file.session.repository.root;
  const out = resolve(deps.cwd, values.out);
  if (await isDirectory(root)) {
    await refuseStorageInside(storage, root);
    if ((await checkStorageOutsideRepository(out, root)).inside)
      throw refused(
        `${out} is inside the repository ${root}. Only apply writes to a repository; ` +
          "choose a directory outside it. Nothing was written.",
      );
  }
  if ((await checkStorageOutsideRepository(out, storage.path)).inside)
    throw refused(
      `${out} is inside the storage directory ${storage.path}, which holds the sessions. ` +
        "Choose a directory outside it. Nothing was written.",
    );
  await refuseUnlessEmpty(out);

  const review = await storage.store.readReviewDocument(sessionId);
  const files = await exportRun(file, storage.store.reader(sessionId), review);
  const identity = await deps.localIdentity(root);
  const forbidden: readonly Forbidden[] = [
    { kind: "repository root", value: root },
    { kind: "storage directory", value: storage.path },
    { kind: "home directory", value: deps.home },
    { kind: "API key", value: deps.env[API_KEY_VARIABLE] },
    { kind: "git email", value: identity.gitEmail },
    { kind: "host name", value: identity.hostname },
    { kind: "user name", value: identity.username },
  ];
  const refusal = checkExport(files, forbidden);
  if (refusal !== undefined)
    throw refused(`Not exported: ${refusalText(refusal)}. Nothing was written to ${out}.`);

  try {
    await mkdir(out, { recursive: true });
    for (const path of [...files.keys()].sort(comparePaths)) {
      await mkdir(dirname(join(out, path)), { recursive: true });
      await writeFile(join(out, path), files.get(path) as Uint8Array, { flag: "wx" });
    }
  } catch (error) {
    const reason = error instanceof Error && "code" in error ? String(error.code) : String(error);
    throw stopped(
      `The export stopped while writing to ${out} (${reason}). It may hold part of the ` +
        "export: remove it and run the command again.",
    );
  }

  deps.io.out(
    render([
      header(latestState(file.records).stage, sessionId),
      "",
      `Exported ${files.size} files to`,
      `  ${out}`,
      `  ${summary([...files.keys()])}`,
      "",
      ...EXPORT_HOLDS,
    ]),
  );
  return EXIT.done;
}

/** Refuses `out` unless it is missing or an empty directory (IMPL §4.10). */
async function refuseUnlessEmpty(out: string): Promise<void> {
  let entries: string[];
  try {
    if (!(await stat(out)).isDirectory())
      throw refused(`${out} exists and isn't a directory. Nothing was written.`);
    entries = await readdir(out);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return;
    throw error;
  }
  if (entries.length > 0)
    throw refused(`${out} isn't empty. Export to a new or empty directory. Nothing was written.`);
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

/** "the session, its manifest, 4 requests, 4 responses, 2 content files, review.md". */
function summary(paths: readonly string[]): string {
  const count = (suffix: string) => paths.filter((p) => p.endsWith(suffix)).length;
  const content = paths.filter((p) => p.startsWith("content/")).length;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  return [
    "the session, its manifest",
    plural(count(".request.json"), "request"),
    plural(count(".response.json"), "response"),
    plural(content, "content file"),
    ...(paths.includes("review.md") ? ["review.md"] : []),
  ].join(", ");
}
