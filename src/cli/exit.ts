// The exit codes every command uses (IMPL §2.2).

export const EXIT = {
  /** The step finished. */
  done: 0,
  /** The step started and stopped; what was recorded before the stop is saved. */
  stopped: 1,
  /** Usage or input. */
  usage: 2,
  /** Refused before the step began. */
  refused: 3,
} as const;

export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

/** Ends a command with `code` and a plain message for standard error. */
export class CliStop extends Error {
  readonly code: Exclude<ExitCode, 0>;
  /** Exit 2 only: print the usage after the message. A file's problems don't. */
  readonly withUsage: boolean;
  constructor(code: Exclude<ExitCode, 0>, message: string, withUsage = code === EXIT.usage) {
    super(message);
    this.code = code;
    this.withUsage = withUsage;
  }
}

export const refused = (message: string) => new CliStop(EXIT.refused, message);
export const stopped = (message: string) => new CliStop(EXIT.stopped, message);
export const usageError = (message: string) => new CliStop(EXIT.usage, message);
/** Exit 2 for an answers or selections file that can't be applied: the problems, no usage. */
export const fileError = (message: string) => new CliStop(EXIT.usage, message, false);
