import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ALGORITHM_VERSION } from "../src/core/context/tiers.js";
import type { RecordOf, SessionRecord } from "../src/core/session/records.js";
import { VALIDATOR_VERSION } from "../src/core/validation/pipeline.js";
import { replayRun } from "./support/replay.js";

// Saved live runs replay through the current validator, for calibration (M6 live-run protocol):
// calls 3–5 from the session file alone, with no repository and no check of the algorithm
// version their context was selected with. Only `live-run` phases, which rebuild call 1's
// context, refuse a changed algorithm.

const KUTT = fileURLToPath(
  new URL("./fixtures/live/kutt/ses_4c7e4dc7-0c9d-4e7e-addd-0a67d94bad8a/", import.meta.url),
);

const pick = (events: readonly { itemKey: string; rule: string; outcome: string }[]) =>
  events.map(({ itemKey, rule, outcome }) => ({ itemKey, rule, outcome }));

describe("replaying the kutt run (ses_4c7e4dc7) under the current validator", () => {
  const replays = replayRun(KUTT);

  it("runs under validate/0.24.0, though call 1's context was selected by an older algorithm", () => {
    const records = (
      JSON.parse(readFileSync(`${KUTT}session.json`, "utf8")) as { records: SessionRecord[] }
    ).records;
    const callOne = records.find(
      (r): r is RecordOf<"model_call"> => r.type === "model_call" && r.purpose === "analyse",
    );
    expect(callOne?.inputManifest.algorithmVersion).not.toBe(ALGORITHM_VERSION);
    expect(VALIDATOR_VERSION).toBe("validate/0.24.0");
    expect(replays.map((r) => [r.seq, r.purpose, r.validatorVersion, r.status])).toEqual([
      [85, "generate_questions", "validate/0.24.0", "validated"],
      [103, "recommend", "validate/0.24.0", "validated"],
      [119, "regenerate_recommendations", "validate/0.24.0", "validated"],
    ]);
  });

  it("rebuilds each call's alias table from the records, equal to the one it recorded", () => {
    for (const replay of replays)
      expect(replay.aliases, replay.purpose).toEqual(replay.recordedAliases);
  });

  it("gives the outcome each call recorded: r1 REF-003, r2 REF-001, r3 REC-006 in call 4", () => {
    for (const replay of replays)
      expect(pick(replay.events), replay.purpose).toEqual(pick(replay.recordedEvents));
    expect(pick(replays[1]?.events ?? [])).toEqual([
      { itemKey: "r1", rule: "REF-003", outcome: "rejected" },
      { itemKey: "r2", rule: "REF-001", outcome: "rejected" },
      { itemKey: "r3", rule: "REC-006", outcome: "rejected" },
    ]);
  });
});
