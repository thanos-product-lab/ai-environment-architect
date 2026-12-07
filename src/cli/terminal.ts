import { closeInterval, openInterval } from "../core/session/calls.js";
import type { SessionLog } from "../core/session/log.js";
import { latestState } from "../core/session/stages.js";
import type { CliDeps } from "./deps.js";
import { refused } from "./exit.js";
import type { Prompter } from "./prompt.js";
import type { Opened } from "./sessions.js";

// The prompts of one interactive step, `answer` or `review`, timed as one effort interval
// (IMPL §2.6, §2.7, §4.6): opened, in a save of its own, as the first prompt is shown, and
// closed in the change that ends the step, so a process killed in between leaves it open for
// resume to close as interrupted (DM §13.2).

export class Terminal {
  readonly deps: CliDeps;
  readonly prompter: Prompter;
  readonly opened: Opened;
  private intervalId: string | undefined;

  constructor(opened: Opened, deps: CliDeps, prompter: Prompter) {
    this.opened = opened;
    this.deps = deps;
    this.prompter = prompter;
  }

  private async openEffort(): Promise<void> {
    if (this.intervalId !== undefined) return;
    const enteredAt = this.deps.clock.now().toISOString();
    await this.opened.session.change((log) => {
      this.intervalId = openInterval(
        log,
        latestState(log.records).stage,
        enteredAt,
      ).effortIntervalId;
    });
  }

  /** Closes the step's interval, inside the change that ends the step. */
  closeEffort(log: SessionLog): void {
    if (this.intervalId !== undefined)
      closeInterval(log, this.intervalId, this.deps.clock.now().toISOString());
  }

  /** Shows `text` and reads a line. Undefined at end of input. */
  async ask(text: string): Promise<string | undefined> {
    await this.openEffort();
    return (await this.prompter.line(text))?.trim();
  }

  /** Lines until an empty one, as one prompt; `quit` for `q` or the end of input. */
  async askLines(text: string): Promise<string[] | "quit"> {
    await this.openEffort();
    const lines: string[] = [];
    for (let first = true; ; first = false) {
      const line = (await this.prompter.line(first ? text : "> "))?.trim();
      if (line === undefined || line === "q") return "quit";
      if (line === "") return lines;
      lines.push(line);
    }
  }

  /** Closes the effort interval, and records nothing else, then refuses with `message`. */
  async refuseKeepingEffort(message: string): Promise<never> {
    if (this.intervalId !== undefined)
      await this.opened.session.change((log) => this.closeEffort(log));
    throw refused(message);
  }

  out(text: string): void {
    this.deps.io.out(text);
  }
}
