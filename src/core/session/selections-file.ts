import { z } from "zod";
import { currentState } from "./current.js";
import type { Revised } from "./log.js";
import type { SessionRecord } from "./records.js";

// The selections file of `review --selections` (IMPL §2.7). `review --template` prints every
// current recommendation with its revision and no choice; the developer writes `accept` or
// `reject` for each. The file is checked as a whole against the session before anything is
// recorded, and every problem named. Clashes, assembly and stale support are checked after,
// on the accepted set, the same way for a file and a terminal.

type Recommendation = Revised<"recommendation_revision">;

const selectionsFile = z.strictObject({
  /** The session these selections are for. */
  sessionId: z.string(),
  selections: z.array(
    z.strictObject({
      /** A copy for the reader: the recommendation's number in the review. Not read. */
      number: z.int().min(1),
      recommendationId: z.string(),
      /** The revision the developer read: refused unless it is still the current one. */
      revision: z.int().min(1),
      /** `null` in the template, until the developer decides. */
      choice: z.enum(["accept", "reject"]).nullable(),
    }),
  ),
});

export type SelectionsFile = z.infer<typeof selectionsFile>;

export type SelectionsRead =
  | { readonly ok: true; readonly file: SelectionsFile }
  | { readonly ok: false; readonly problems: readonly string[] };

/** Reads the file's JSON and shape, naming every problem with its path. */
export function readSelections(text: string): SelectionsRead {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    return { ok: false, problems: [`not JSON: ${(error as Error).message}`] };
  }
  const parsed = selectionsFile.safeParse(json);
  if (parsed.success) return { ok: true, file: parsed.data };
  return {
    ok: false,
    problems: parsed.error.issues.map(
      (i) => `${i.path.length === 0 ? "the file" : i.path.join(".")}: ${i.message}`,
    ),
  };
}

export function serialiseSelections(file: SelectionsFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

/**
 * The current recommendations, numbered from 1 in the order of their current revisions (IMPL
 * §2.7): a recommendation revised later moves after the others.
 */
export function recommendationsInOrder(records: readonly SessionRecord[]): Recommendation[] {
  return [...currentState(records).recommendations.values()].sort((a, b) => a.seq - b.seq);
}

export function selectionsTemplate(
  sessionId: string,
  records: readonly SessionRecord[],
): SelectionsFile {
  return {
    sessionId,
    selections: recommendationsInOrder(records).map((r, i) => ({
      number: i + 1,
      recommendationId: r.recommendationId,
      revision: r.revision,
      choice: null,
    })),
  };
}

/** One decision, by the current revision it names, with the recommendation's number. */
export interface Choice {
  readonly recommendationId: string;
  readonly revisionId: string;
  readonly number: number;
}

/** What a checked file decides: every current recommendation, in number order within each. */
export interface SelectionPlan {
  readonly reject: readonly Choice[];
  readonly accept: readonly Choice[];
}

export type SelectionsCheck =
  | { readonly ok: true; readonly plan: SelectionPlan }
  | { readonly ok: false; readonly problems: readonly string[] };

/**
 * Checks a file against the session: the session ID, every recommendation known, listed once,
 * with its current revision and a choice, and every current one listed. Each problem names its
 * entry by number and recommendation ID.
 */
export function checkSelections(
  file: SelectionsFile,
  records: readonly SessionRecord[],
  sessionId: string,
): SelectionsCheck {
  const problems: string[] = [];
  if (file.sessionId !== sessionId)
    problems.push(`the file is for session ${file.sessionId}, not ${sessionId}`);
  const ordered = recommendationsInOrder(records);
  const numberOf = new Map(ordered.map((r, i) => [r.recommendationId, i + 1]));
  const current = new Map(ordered.map((r) => [r.recommendationId, r]));
  const seen = new Set<string>();
  const reject: Choice[] = [];
  const accept: Choice[] = [];
  for (const entry of file.selections) {
    const where = `${entry.number} (${entry.recommendationId})`;
    const recommendation = current.get(entry.recommendationId);
    if (recommendation === undefined) {
      problems.push(`${where}: no such recommendation is current in this session`);
      continue;
    }
    if (seen.has(entry.recommendationId)) {
      problems.push(`${where}: listed more than once`);
      continue;
    }
    seen.add(entry.recommendationId);
    if (entry.revision !== recommendation.revision) {
      problems.push(
        `${where}: revision ${entry.revision} is no longer current; it is now ` +
          `${recommendation.revision}. Print a new template and decide on what it shows`,
      );
      continue;
    }
    if (entry.choice === null) {
      problems.push(`${where}: no choice: write "accept" or "reject"`);
      continue;
    }
    const choice = {
      recommendationId: entry.recommendationId,
      revisionId: recommendation.id,
      number: numberOf.get(entry.recommendationId) as number,
    };
    (entry.choice === "accept" ? accept : reject).push(choice);
  }
  for (const [i, r] of ordered.entries())
    if (!seen.has(r.recommendationId))
      problems.push(`${i + 1} (${r.recommendationId}): current, but not listed`);
  if (problems.length > 0) return { ok: false, problems };
  const byNumber = (a: Choice, b: Choice) => a.number - b.number;
  return { ok: true, plan: { reject: reject.sort(byNumber), accept: accept.sort(byNumber) } };
}
