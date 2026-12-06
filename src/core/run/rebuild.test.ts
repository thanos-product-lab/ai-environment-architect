import { describe, expect, it } from "vitest";
import { fixedClock, fixedIds, MemoryFs } from "../../../test/support/memory-fs.js";
import { newLog } from "../../../test/support/session.js";
import { recordSnapshot } from "../session/snapshot.js";
import { captureSnapshot, DEFAULT_SNAPSHOT_SETTINGS } from "../snapshot/snapshot.js";
import { recaptureSnapshot } from "./rebuild.js";

// Analysis checks, before call 1, that the repository is still the one `start` recorded
// (IMPL §2.4): every file, hash and the destination, captured again under the recorded ID.

const NODES = { "CLAUDE.md": "# Guide\n", "package.json": '{"name":"x"}\n', "src/a.ts": "a\n" };

async function recorded(nodes: Record<string, string>) {
  const snapshot = await captureSnapshot(
    { fs: new MemoryFs(nodes), clock: fixedClock, ids: fixedIds },
    DEFAULT_SNAPSHOT_SETTINGS,
  );
  return recordSnapshot(newLog(), snapshot).record;
}

describe("recaptureSnapshot (IMPL §2.4)", () => {
  it("gives the snapshot again when nothing changed", async () => {
    const record = await recorded(NODES);
    const again = await recaptureSnapshot(record, DEFAULT_SNAPSHOT_SETTINGS, {
      fs: new MemoryFs(NODES),
    });
    expect(again.ok).toBe(true);
    if (again.ok) expect(again.snapshot.id).toBe(record.id);
  });

  it.each([
    ["a changed file", { ...NODES, "src/a.ts": "b\n" }],
    ["an added file", { ...NODES, "src/b.ts": "b\n" }],
    ["a changed CLAUDE.md", { ...NODES, "CLAUDE.md": "# Other\n" }],
  ])("reports %s", async (_name, nodes) => {
    const record = await recorded(NODES);
    expect(
      await recaptureSnapshot(record, DEFAULT_SNAPSHOT_SETTINGS, { fs: new MemoryFs(nodes) }),
    ).toEqual({ ok: false, changed: true });
  });
});
