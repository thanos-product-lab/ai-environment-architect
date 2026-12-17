import { afterEach, describe, expect, it } from "vitest";
import {
  CALLS_1_TO_3,
  type CliHarness,
  cliHarness,
  recommendations,
  TWO_QUESTIONS,
} from "../../test/support/cli.js";
import { onTerminal, sessionIdOf } from "../../test/support/cli-session.js";
import { runCommand } from "./commands.js";
import { run } from "./main.js";

// Every command a message names for a session carries `--session <id>`, so it works from any
// directory, such as the product repository when the session's repository is elsewhere (IMPL §2.1).

const harnesses: CliHarness[] = [];
afterEach(() => {
  for (const h of harnesses.splice(0)) h.cleanup();
});

const SESSION_COMMANDS = "continue|status|answer|recommend|review|apply";

/** Each `aea <command>` in `text` for a session that doesn't name it with `--session`. */
function bare(text: string, sessionId: string): string[] {
  const named = new RegExp(`\\baea (?:${SESSION_COMMANDS})\\b(?! --session ${sessionId}\\b)`, "g");
  return [...text.matchAll(named)].map((m) => text.slice(m.index, m.index + 40));
}

describe("printed commands name the session (IMPL §2.1)", () => {
  it("every hint and next command from start to apply has --session <id>", async () => {
    const shown: string[] = [];
    const keep = (h: CliHarness) => shown.push(h.out(), h.err());

    const h = cliHarness({ tty: true, script: [...CALLS_1_TO_3.slice(0, 2), TWO_QUESTIONS] });
    harnesses.push(h);
    const starting = runCommand(["start", h.repo], h.deps);
    await h.shown("Continue? [y/N]");
    h.type("y");
    expect(await starting).toBe(0);
    keep(h);
    const id = sessionIdOf(h);

    const analysis = h.with({ tty: false });
    expect(await runCommand(["continue"], analysis.deps)).toBe(0);
    keep(analysis);

    const status = h.with({ tty: false });
    expect(await runCommand(["status"], status.deps)).toBe(0);
    keep(status);

    // Question 1 answered, question 2 left open.
    const answered = await onTerminal(
      h,
      ["answer"],
      [
        ["[s] Skip   [q] Save and quit", "1"],
        ["Press Enter to keep it", ""],
        ["an empty line ends them", ""],
        ["[s] Skip   [q] Save and quit", "q"],
        ["[x] Discard", "y"],
      ],
    );
    expect(answered.code).toBe(0);
    keep(answered.tty);

    const recommend = h.with({ tty: false, script: [recommendations(["r1", "r2"])] });
    expect(await runCommand(["recommend"], recommend.deps)).toBe(0);
    keep(recommend);

    const reviewed = await onTerminal(
      h,
      ["review"],
      [
        ["[a] Accept   [r] Reject", "a"],
        ["[a] Accept   [r] Reject", "r"],
        ["[y/N]", "y"],
      ],
    );
    expect(reviewed.code).toBe(0);
    keep(reviewed.tty);

    const atApply = h.with({ tty: false });
    expect(await runCommand(["continue"], atApply.deps)).toBe(3);
    keep(atApply);

    const all = shown.join("\n");
    expect(bare(all, id)).toEqual([]);
    for (const command of ["continue", "answer", "recommend", "review", "apply"])
      expect(all, command).toContain(`aea ${command} --session ${id}`);
    expect(all).toMatch(new RegExp(`aea apply --session ${id} --approve sha256:[0-9a-f]{64}`));
  });

  it("start's `inspect --list` hint is a command that runs", async () => {
    const h = cliHarness({ tty: true });
    harnesses.push(h);
    const starting = runCommand(["start", h.repo], h.deps);
    await h.shown("Continue? [y/N]");
    h.type("y");
    expect(await starting).toBe(0);
    const hint = h.out().match(/To see every file and the reason for each: aea (inspect .+)$/m);
    const args = hint?.[1]?.split(" ");
    expect(args).toEqual(["inspect", h.repo, "--list"]);
    const listed = await run(args ?? []);
    expect(listed.code).toBe(0);
    expect(listed.output).toContain("INSPECT · preview · no session · nothing is sent");
    expect(listed.output).toContain("Sent");
  });
});
