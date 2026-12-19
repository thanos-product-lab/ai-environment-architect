import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkExport, type Forbidden } from "../src/core/export/privacy.js";
import { exportedReader, exportRun } from "../src/core/export/run-export.js";
import { loadSession } from "../src/core/session/load.js";

// The recorded live runs export again through the current exporter (IMPL §4.10): the same
// session file, exchanges and content files, passing the secret scan and the privacy check.

const RUNS = [
  "kutt/ses_9cb95aa2-b69c-423d-a846-20b7a535208b",
  "kutt/ses_4c7e4dc7-0c9d-4e7e-addd-0a67d94bad8a",
  "ofetch/ses_dd088742-387c-4d19-9a1b-a905eff40db9",
  "claude-code-action/ses_fa6c4629-466a-4829-af36-65c6ee074510",
];

/** A machine's values, invented: a home path, a short user name, a host and an email. */
const MACHINE: readonly Forbidden[] = [
  { kind: "repository root", value: "/Users/dev/kutt-round2" },
  { kind: "storage directory", value: "/Users/dev/.local/share/ai-environment-architect" },
  { kind: "home directory", value: "/Users/dev" },
  { kind: "API key", value: "sk-test-not-a-real-key-0000" },
  { kind: "git email", value: "dev@example.invalid" },
  { kind: "host name", value: "devbox" },
  { kind: "user name", value: "dev" },
];

/** A container's values: user `node` and home `/root`, and a macOS host name. */
const CONTAINER: readonly Forbidden[] = [
  { kind: "home directory", value: "/root" },
  { kind: "host name", value: "Dev-MacBook-Pro.local" },
  { kind: "user name", value: "node" },
  { kind: "user name", value: "root" },
];

function filesOf(dir: string): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  const walk = (at: string): void => {
    for (const name of readdirSync(at)) {
      const path = join(at, name);
      if (statSync(path).isDirectory()) walk(path);
      else out.set(relative(dir, path).split(sep).join("/"), new Uint8Array(readFileSync(path)));
    }
  };
  walk(dir);
  return out;
}

describe("the recorded live runs export again (IMPL §4.10)", () => {
  it.each(RUNS)("%s: the same session, exchanges and content, passing both checks", async (run) => {
    const dir = fileURLToPath(new URL(`./fixtures/live/${run}/`, import.meta.url));
    const recorded = filesOf(dir);
    const reader = exportedReader(recorded);
    const loaded = await loadSession(recorded.get("session.json") as Uint8Array, reader);
    if (!loaded.ok) throw new Error(`${run} doesn't load`);
    const out = await exportRun(loaded.file, reader);
    for (const [path, bytes] of out) {
      if (path === "manifest.json") continue;
      // Compared as buffers: a deep equality over megabytes of bytes is slow on CI runners.
      const before = recorded.get(path);
      expect(before !== undefined && Buffer.from(bytes).equals(before), path).toBe(true);
    }
    expect(checkExport(out, MACHINE)).toBeUndefined();
    expect(checkExport(out, CONTAINER)).toBeUndefined();
  });
});
