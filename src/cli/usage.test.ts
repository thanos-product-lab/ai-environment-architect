import { describe, expect, it } from "vitest";
import { costText, duration, effortText } from "./usage.js";

// Cost and effort in words, as `status` and apply's DONE screen show them (IMPL §2.2, §2.9).

type Cost = Parameters<typeof costText>[0];
type Effort = Parameters<typeof effortText>[0];

describe("costText", () => {
  it("is the dollar amount when every call's cost is known", () => {
    expect(costText({ state: "known", value: 0.4123, calls: 5 } as Cost)).toBe("$0.41");
    expect(costText({ state: "known", value: 0, calls: 0 } as Cost)).toBe("$0.00");
  });

  it("is a lower bound naming the calls that reported no usage", () => {
    expect(
      costText({ state: "unknown", knownPartsSum: 0.3, unknownCalls: 2, calls: 5 } as Cost),
    ).toBe("at least $0.30 (2 calls reported no usage)");
    expect(
      costText({ state: "unknown", knownPartsSum: 0, unknownCalls: 1, calls: 1 } as Cost),
    ).toBe("at least $0.00 (1 call reported no usage)");
  });
});

describe("effortText", () => {
  it("is under a minute, or about N minutes", () => {
    expect(effortText({ state: "known", value: 0 } as Effort)).toBe("under a minute");
    expect(effortText({ state: "known", value: 59_999 } as Effort)).toBe("under a minute");
    expect(effortText({ state: "known", value: 90_000 } as Effort)).toBe("about 2 minutes");
    expect(effortText({ state: "known", value: 840_000 } as Effort)).toBe("about 14 minutes");
    expect(duration(60_000)).toBe("about 1 minute");
  });

  it("says at least for a lower bound", () => {
    expect(effortText({ state: "lower_bound", value: 300_000 } as Effort)).toBe(
      "at least about 5 minutes",
    );
    expect(effortText({ state: "lower_bound", value: 10_000 } as Effort)).toBe(
      "at least a few seconds",
    );
  });

  it("says a step answered from a file wasn't measured, never zero", () => {
    expect(effortText({ state: "unknown", reason: "file_input", knownPartsSum: 0 } as Effort)).toBe(
      "not measured (answered from files)",
    );
  });
});
