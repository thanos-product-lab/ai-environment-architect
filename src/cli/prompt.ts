import { createInterface, type Interface } from "node:readline/promises";
import type { CliIo } from "./deps.js";

// Prompts (IMPL §2.1), on `node:readline/promises`. Lines are queued as they arrive, so a line
// typed before its prompt is shown isn't lost. Input that ends answers every later prompt with
// nothing, which each prompt reads as its default: no.

export type Confirmation = "yes" | "no" | "quit";

export class Prompter {
  readonly #io: CliIo;
  #reader: Interface | undefined;
  readonly #lines: string[] = [];
  #waiting: ((line: string | undefined) => void) | undefined;
  #closed = false;

  constructor(io: CliIo) {
    this.#io = io;
  }

  /** Shows `question` and reads one line, or undefined once input has ended. */
  async line(question: string): Promise<string | undefined> {
    this.#open();
    this.#io.out(question);
    const queued = this.#lines.shift();
    if (queued !== undefined) return queued;
    if (this.#closed) return undefined;
    return new Promise((resolve) => {
      this.#waiting = resolve;
    });
  }

  /** `[y/N]`, defaulting to no; `q` quits (IMPL §2.1). */
  async confirm(question: string): Promise<Confirmation> {
    const answer = (await this.line(`${question} [y/N] `))?.trim().toLowerCase();
    if (answer === "q") return "quit";
    return answer === "y" || answer === "yes" ? "yes" : "no";
  }

  close(): void {
    this.#reader?.close();
  }

  #open(): void {
    if (this.#reader !== undefined) return;
    const reader = createInterface({ input: this.#io.input, terminal: false });
    reader.on("line", (line) => {
      const waiting = this.#waiting;
      this.#waiting = undefined;
      if (waiting === undefined) this.#lines.push(line);
      else waiting(line);
    });
    reader.on("close", () => {
      this.#closed = true;
      const waiting = this.#waiting;
      this.#waiting = undefined;
      waiting?.(undefined);
    });
    this.#reader = reader;
  }
}
