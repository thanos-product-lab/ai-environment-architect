// Replaying saved live runs through the current validator, offline (IMPL §3.8.1):
//
//   pnpm live-replay [--calls <first>-<last>] test/fixtures/live/<repo>/<run-id> …
//
// For each call in the range (default 1-5) it prints the validator and detector versions, the
// events by rule and outcome, recorded against replayed, every item whose outcome changed, and for call 2 what
// a call-1 change means for what call 2 was sent; then a summary across the runs given. It reads
// only the exported files: no repository, network or API. It measures validator changes only; a
// prompt change needs a live run. It exits 1 when a call fails a check of the rebuild, and 2 on
// bad usage.

import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { type CallRange, failedCheck, renderReport, replayRun } from "./live/replay.js";

const USAGE = "Usage: pnpm live-replay [--calls <first>-<last>] <run-dir> …\n";

export function parseRange(text: string): CallRange | undefined {
  const match = /^([1-5])(?:-([1-5]))?$/.exec(text);
  if (match === null) return undefined;
  const range = { first: Number(match[1]), last: Number(match[2] ?? match[1]) };
  return range.first <= range.last ? range : undefined;
}

export function main(argv: readonly string[]): number {
  let parsed: ReturnType<
    typeof parseArgs<{
      options: { calls: { type: "string" } };
      allowPositionals: true;
      args: string[];
    }>
  >;
  try {
    parsed = parseArgs({
      args: [...argv],
      options: { calls: { type: "string" } },
      allowPositionals: true,
    });
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n${USAGE}`);
    return 2;
  }
  const range = parseRange(parsed.values.calls ?? "1-5");
  if (range === undefined || parsed.positionals.length === 0) {
    process.stderr.write(USAGE);
    return 2;
  }
  const runs = parsed.positionals.map((dir) => replayRun(dir, range));
  process.stdout.write(renderReport(runs));
  // A call stopped by a check means the rebuild failed: a bug, not a finding (IMPL §3.8.1).
  return runs.some((run) => run.calls.some(failedCheck)) ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  process.exitCode = main(process.argv.slice(2));
