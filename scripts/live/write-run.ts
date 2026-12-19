import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { checkExport, type Forbidden, refusalText } from "../../src/core/export/privacy.js";

// The live-run script's last step (M6 live-run protocol, step 5; IMPL §4.10): the run
// directory's files are checked, the secret scan and then the privacy check, and written only if
// both pass. A refusal writes nothing and exits with 3.

export type WriteRunResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: 3; readonly message: string };

export async function writeRunDirectory(
  files: ReadonlyMap<string, Uint8Array>,
  forbidden: readonly Forbidden[],
  runDir: string,
): Promise<WriteRunResult> {
  const refusal = checkExport(files, forbidden);
  if (refusal !== undefined)
    return {
      ok: false,
      code: 3,
      message: `Not exported: ${refusalText(refusal)}. Nothing was written to ${runDir}.`,
    };
  for (const [path, bytes] of files) {
    await mkdir(dirname(join(runDir, path)), { recursive: true });
    await writeFile(join(runDir, path), bytes);
  }
  return { ok: true };
}
