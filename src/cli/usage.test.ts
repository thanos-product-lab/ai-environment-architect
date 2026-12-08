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
    const unknown = (noUsageCalls: number, unpricedCalls = 0, inProgressCalls = 0) =>
      ({
        state: "unknown",
        knownPartsSum: 0.3,
        unknownCalls: noUsageCalls + unpricedCalls + inProgressCalls,
        calls: 5,
        noUsageCalls,
        unpricedCalls,
        inProgressCalls,
      }) as Cost;
    expect(costText(unknown(2))).toBe("at least $0.30 (2 calls reported no usage)");
    expect(costText(unknown(1))).toBe("at least $0.30 (1 call reported no usage)");
  });

  it("says why else a cost is unknown: no price, or a call still running", () => {
    const of = (unpricedCalls: number, inProgressCalls: number) =>
      ({
        state: "unknown",
        knownPartsSum: 0,
        unknownCalls: unpricedCalls + inProgressCalls,
        calls: 3,
        noUsageCalls: 0,
        unpricedCalls,
        inProgressCalls,
      }) as Cost;
    expect(costText(of(3, 0))).toBe("at least $0.00 (3 calls with no price for the model)");
    expect(costText(of(0, 1))).toBe("at least $0.00 (1 call still running)");
    expect(costText(of(1, 1))).toBe(
      "at least $0.00 (1 call with no price for the model; 1 call still running)",
    );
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
