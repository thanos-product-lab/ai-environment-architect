import { isWithheldPath } from "../context/secrets.js";
import { comparePaths, normalisePath } from "../paths.js";
import type { Basis, CitableItem, Citation, Evidence } from "./citations.js";
import {
  type AcceptedItems,
  accept,
  type CheckEvent,
  type CrossItemCheck,
  type CrossItemRejection,
  type ItemCheck,
  reject,
} from "./pipeline.js";

// Support checks (IMPL §3.2.3). They run after provenance, on the evidence code extracted, and
// catch statements that clearly go beyond it. They never prove a claim right: what they can't
// check is left to the developer at review, labelled "source checked".
//
// The word lists are versioned with the validator: changing one changes what is accepted, so it
// increases `VALIDATOR_VERSION` (§3.5). Matching is whole-word and case-insensitive.

/** Directive language (SUP-004), also used by REC-007 (§3.3.5). "use … instead" is matched apart. */
export const DIRECTIVE_WORDS = [
  "must",
  "should",
  "always",
  "never",
  "do not",
  "don't",
  "required",
  "prefer",
] as const;

/** Words that may come between "only" and the list it names, as in "only on `main`" (SUP-003). */
export const LIST_PREPOSITIONS = ["on"] as const;

/**
 * SUP-004's own directive words, counted only by SUP-004: REC-007 and the prompts use
 * `DIRECTIVE_WORDS` alone (§3.2.3). "use … to" is matched apart.
 */
export const SUP004_DIRECTIVE_WORDS = ["keep"] as const;
/** SUP-004's own directive phrase, matched like "use … instead". */
export const USE_TO_PHRASE = "use … to";

/** Universal quantifiers that samples can't support (SUP-003). */
export const UNIVERSAL_WORDS = ["all", "every", "always", "never", "none", "only"] as const;

/**
 * Spelled numbers (SUP-002), allowed only where a cited excerpt holds the same word, as digits
 * are. "one" is left out: it is too often a pronoun. Provisional (§3.9).
 */
export const NUMBER_WORDS = [
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "dozen",
  "dozens",
  "hundred",
  "hundreds",
  "thousand",
  "thousands",
] as const;

/** Quantities and frequencies only counting could establish (SUP-002). Provisional (§3.9). */
export const QUANTITY_WORDS = [
  "most",
  "many",
  "several",
  "few",
  "numerous",
  "majority",
  "minority",
  "half",
  "mostly",
  "usually",
  "often",
  "typically",
  "frequently",
  "rarely",
  "seldom",
  "multiple",
] as const;

const PRESCRIPTIVE_BASES: ReadonlySet<Basis> = new Set(["documentation", "existing_guidance"]);

export interface SupportContext {
  /** Listed paths that may anchor a statement: never a withheld one (§1.11). */
  readonly anchorable: ReadonlySet<string>;
}

/**
 * What support may also see (§3.2.3): the call's citable items (§3.2.2), from which SUP-003
 * learns whether a citation runs to its file's last line. Without them, it never does.
 */
export type SupportInput = SupportContext & {
  readonly items?: ReadonlyMap<string, Pick<CitableItem, "path" | "snapshotHash" | "totalLines">>;
};

/** A finding as support sees it: its statement, and the evidence of its accepted citations. */
export interface SupportedFinding {
  readonly statement: string;
  readonly mode: "descriptive" | "prescriptive";
  readonly evidence?: readonly Evidence[];
}

export type SupportResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly rule: string; readonly detail: string };

/**
 * Snapshot entry paths, of any status, and the directories that contain them, in bytewise order.
 * A withheld path is left out: the model never saw its name, so it anchors nothing (§1.11).
 */
export function anchorablePaths(entries: readonly string[]): ReadonlySet<string> {
  const paths = new Set<string>();
  for (const entry of entries) {
    const segments = entry.split("/");
    for (let end = 1; end <= segments.length; end++) paths.add(segments.slice(0, end).join("/"));
  }
  return new Set([...paths].filter((path) => !isWithheldPath(path)).sort(comparePaths));
}

// A letter, digit or underscore next to a match means it is part of a longer word.
const WORD = "[\\p{L}\\p{N}_]";
// Backticks pair from the left, so an empty pair is a token too.
const INLINE_CODE = /`([^`]*)`/g;
const LEADING = /^[("']+/;
const TRAILING = /[.,;:!?)"']+$/;
const EXTENSION = /\.[A-Za-z0-9]{1,10}$/;
/** Any Unicode decimal digit (Nd), matched as written: `５` is not `5`. */
const DIGITS = /\p{Nd}+/gu;
/** The directive phrase matched apart from `DIRECTIVE_WORDS`, as the prompts name it. */
export const USE_INSTEAD_PHRASE = "use … instead";

// "use … instead" counts only on one line, in that order.
const USE_INSTEAD = new RegExp(
  `(?<!${WORD})use(?!${WORD})[^\\n]*?(?<!${WORD})instead(?!${WORD})`,
  "iu",
);
/**
 * Where an imperative can begin, for SUP-004's own directives: a line's start, after any list
 * marker, heading mark or quote mark, or after `.`, `!`, `?`, `,`, `:` or `;` and whitespace.
 */
const CLAUSE_START =
  "(?:^[ \\t]*(?:(?:[-*+]|\\d+[.)])[ \\t]+|#{1,6}[ \\t]+|>[ \\t]*)*|[.!?,:;][ \\t]+)";
// "keep" as an imperative, not part of a hyphenated compound such as "keep-alive".
const KEEP = new RegExp(
  `${CLAUSE_START}(?:${SUP004_DIRECTIVE_WORDS.join("|")})(?!${WORD}|[-\\u2010])`,
  "imu",
);
// "use … to" as an imperative: "to" within three words after "use", on one line.
const USE_TO = new RegExp(
  `${CLAUSE_START}use(?!${WORD})(?:[ \\t]+\\S+){0,3}?[ \\t]+to(?!${WORD})`,
  "imu",
);

/** A hyphen joining a quantifier into a compound, as in "ESM-only" (SUP-003). */
const HYPHEN = /^[-\u2010]$/u;
/** Units of time after "every <number>", which make it a period (SUP-003). */
export const PERIOD_UNITS = [
  "ms",
  "milliseconds",
  "millisecond",
  "s",
  "sec",
  "seconds",
  "second",
  "min",
  "minutes",
  "minute",
  "h",
  "hr",
  "hours",
  "hour",
  "days",
  "day",
  "weeks",
  "week",
  "months",
  "month",
  "years",
  "year",
] as const;
const PERIOD = new RegExp(
  `^\\s+\\p{Nd}+(?:[_,.]\\p{Nd}+)*\\s*(?:${PERIOD_UNITS.join("|")})(?!${WORD})`,
  "iu",
);
const WORD_RUN = /[\p{L}\p{N}_]+/gu;
const SEPARATOR = "[^\\p{L}\\p{N}_]+";

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Stands in `masked` for a removed path-like token, which ends a phrase. */
const REMOVED = "\u0000";
/** Stands in `masked` for an inline-code token, in order, which ends a phrase too. */
const CODE = "\u0001";
const MARKER = new RegExp(`[${REMOVED}${CODE}]`, "u");
const MARKERS = new RegExp(`[${REMOVED}${CODE}]`, "gu");

/**
 * The inline-code tokens directly after "only" (SUP-003, a cited list): one token, or several
 * joined by commas whose last join holds "and" or "or", as in "`a`, `b` and `c"`. The longest
 * such run. Each `CODE` in the run is the next token of `code`.
 */
const CODE_RUN = new RegExp(
  `^(?: (?:${LIST_PREPOSITIONS.join("|")}))? ${CODE}(?:(?:\\s*,\\s*${CODE})*\\s*,?\\s*(?:and|or)\\s+${CODE})?(?!\\S)`,
  "iu",
);
/** A bracketed list in an excerpt: a JSON array or a YAML flow sequence, with no bracket inside. */
const LIST = /\[([^[\]]*)\]/gu;
/** Files whose bracketed lists are JSON arrays or YAML flow sequences (SUP-003). */
const LIST_FILE = /\.(?:json|jsonc|yaml|yml)$/u;
/** Files whose block sequences are lists (SUP-003). */
const YAML_FILE = /\.(?:yaml|yml)$/u;
const QUOTED = /^(["'])(.*)\1$/su;

/**
 * The elements of each list in one citation's lines (SUP-003, §3.2.3): a flow list that is a
 * key's value or the root list, with both brackets in the lines, and in a YAML file a block
 * sequence of scalars under one key, or at the root, that is seen to end. `endsFile` is whether
 * the lines run to the file's last line.
 */
function listsIn(evidence: Evidence, endsFile: boolean): string[][] {
  if (!LIST_FILE.test(evidence.path)) return [];
  const { excerpt } = evidence;
  const atStart = evidence.lineStart === 1;
  const lists: string[][] = [];
  for (const match of excerpt.matchAll(LIST)) {
    const body = match[1] ?? "";
    if (/[{}]/u.test(body)) continue;
    const before = excerpt.slice(0, match.index).trimEnd();
    if (!before.endsWith(":") && !(atStart && before === "")) continue;
    const parts = body.split(",").map((part) => part.trim());
    if (parts.length > 0 && parts.at(-1) === "") parts.pop();
    lists.push(parts.map((part) => QUOTED.exec(part)?.[2] ?? part));
  }
  if (YAML_FILE.test(evidence.path)) lists.push(...blockSequences(excerpt, atStart, endsFile));
  return lists;
}

/** A key line with nothing after its colon but an optional comment; never an item. */
const KEY_LINE = /^( *)(?!-(?:\s|$)|#)[^#\s][^#]*?:(?:[ \t]+#.*)?[ \t]*$/u;
/** A line that opens a block scalar (`key: |`, `key: >-`), whose lines are text, not YAML. */
const BLOCK_SCALAR = /:[ \t]*[|>][-+0-9]*[ \t]*(?:#.*)?$/u;
/** A block sequence item: its indentation and its text. */
const ITEM_LINE = /^( *)-(?:[ \t]+(.*?))?[ \t]*$/u;
const SKIPPED = /^\s*(?:#.*)?$/u;

/** An item's scalar, unquoted and without its comment; undefined when it isn't a scalar. */
function scalarOf(text: string | undefined): string | undefined {
  const value = (text ?? "").replace(/[ \t]+#.*$/u, "").trim();
  if (value === "" || /^[[{|>&*!]/u.test(value) || /^-(?:\s|$)/u.test(value)) return undefined;
  const quoted = QUOTED.exec(value);
  if (quoted !== null) {
    const [, mark = "", inner = ""] = quoted;
    return inner.includes(mark) ? undefined : inner;
  }
  if (value.includes(": ") || value.endsWith(":")) return undefined;
  return value;
}

/**
 * Whether line `at`, indented `indent`, lies inside a block scalar opened by an earlier line of
 * the excerpt: each less-indented line above it, nearest first, is its parent, up to one that
 * opens a block scalar.
 */
function inBlockScalar(lines: readonly string[], at: number, indent: number): boolean {
  let within = indent;
  for (let above = at - 1; above >= 0 && within > 0; above--) {
    const line = lines[above] ?? "";
    if (SKIPPED.test(line)) continue;
    const depth = line.length - line.trimStart().length;
    if (depth >= within) continue;
    if (BLOCK_SCALAR.test(line)) return true;
    within = depth;
  }
  return false;
}

/** The YAML block sequences in `excerpt`, under one key or at the root, seen to end. */
function blockSequences(excerpt: string, atStart: boolean, endsFile: boolean): string[][] {
  const lines = excerpt.split("\n");
  const lists: string[][] = [];
  for (let at = 0; at < lines.length; at++) {
    const key = KEY_LINE.exec(lines[at] ?? "");
    const root = at === 0 && atStart && key === null;
    if (key === null && !root) continue;
    const keyIndent = key === null ? 0 : (key[1] ?? "").length;
    if (key !== null && inBlockScalar(lines, at, keyIndent)) continue;
    let next = key === null ? at : at + 1;
    while (next < lines.length && SKIPPED.test(lines[next] ?? "")) next++;
    const first = ITEM_LINE.exec(lines[next] ?? "");
    if (first === null) continue;
    const indent = (first[1] ?? "").length;
    if (indent < keyIndent || (root && indent !== 0)) continue;
    const items: string[] = [];
    let ended = false;
    let scalar = true;
    for (; next < lines.length; next++) {
      const line = lines[next] ?? "";
      if (SKIPPED.test(line)) continue;
      const item = ITEM_LINE.exec(line);
      if (item !== null && (item[1] ?? "").length === indent) {
        const value = scalarOf(item[2]);
        if (value === undefined) scalar = false;
        else items.push(value);
        continue;
      }
      if (line.length - line.trimStart().length > indent) scalar = false;
      ended = true;
      break;
    }
    if (scalar && (ended || endsFile)) lists.push(items);
  }
  return lists;
}

/**
 * Whether "only", ending at `end` of `text`, is directly followed by inline-code tokens that
 * together name every element of one list in a cited excerpt, in any order (SUP-003): it
 * restates the list. Part of a list, or a token not in it, doesn't.
 */
function namesCitedList(
  text: string,
  end: number,
  code: readonly string[],
  evidence: readonly Evidence[],
  endsFile: (evidence: Evidence) => boolean,
): boolean {
  const run = CODE_RUN.exec(text.slice(end));
  if (run === null) return false;
  const first = text.slice(0, end).split(CODE).length - 1;
  const count = run[0].split(CODE).length - 1;
  const tokens = new Set(code.slice(first, first + count));
  return evidence.some((e) =>
    listsIn(e, endsFile(e)).some((list) => {
      const elements = new Set(list);
      return elements.size === tokens.size && [...elements].every((x) => tokens.has(x));
    }),
  );
}

/**
 * Whether the quantifier at `start`–`end` of `text` is quoted from a cited excerpt (SUP-003): the
 * quantifier with the word before and the word after it, or with two words on its one side when
 * the other has none, occurs in an excerpt in that order. A removed token ends a side, so its
 * neighbours are the statement's own words. With fewer than two neighbours it isn't quoted.
 */
function quotedFromExcerpt(
  text: string,
  start: number,
  end: number,
  excerpts: readonly string[],
): boolean {
  const left = text.slice(0, start);
  const right = text.slice(end);
  const from = Math.max(left.lastIndexOf(REMOVED), left.lastIndexOf(CODE)) + 1;
  const beforeWords = [...left.slice(from).matchAll(WORD_RUN)].map((m) => m[0]);
  const cut = right.search(MARKER);
  const afterWords = [...(cut < 0 ? right : right.slice(0, cut)).matchAll(WORD_RUN)].map(
    (m) => m[0],
  );
  const quantifier = text.slice(start, end);
  let words: string[];
  if (beforeWords.length > 0 && afterWords.length > 0)
    words = [beforeWords.at(-1) ?? "", quantifier, afterWords[0] ?? ""];
  else if (beforeWords.length >= 2) words = [...beforeWords.slice(-2), quantifier];
  else if (afterWords.length >= 2) words = [quantifier, ...afterWords.slice(0, 2)];
  else return false;
  const parts = words.map(escapeRegExp);
  const phrase = new RegExp(`(?<!${WORD})${parts.join(SEPARATOR)}(?!${WORD})`, "iu");
  return excerpts.some((excerpt) => phrase.test(excerpt));
}

const WORD_CHAR = new RegExp(`^${WORD}$`, "u");

/** Whether `text[hyphen]` is a hyphen with a word character at `text[far]`: a compound. */
function joined(text: string, hyphen: number, far: number): boolean {
  return HYPHEN.test(text[hyphen] ?? "") && WORD_CHAR.test(text[far] ?? "");
}

/**
 * The first universal quantifier in `text` that is a claim (SUP-003, §3.2.3), checking each
 * occurrence: one in a hyphenated compound, "every" as a period, "only" naming a cited list, or
 * one quoted with its neighbours from a cited excerpt doesn't count.
 */
function universalClaim(
  text: string,
  code: readonly string[],
  evidence: readonly Evidence[],
  endsFile: (evidence: Evidence) => boolean,
): string | undefined {
  const excerpts = evidence.map((e) => e.excerpt);
  for (const word of UNIVERSAL_WORDS) {
    const pattern = new RegExp(`(?<!${WORD})${word}(?!${WORD})`, "giu");
    for (const match of text.matchAll(pattern)) {
      const start = match.index;
      const end = start + match[0].length;
      if (joined(text, start - 1, start - 2) || joined(text, end, end + 1)) continue;
      if (word === "every" && PERIOD.test(text.slice(end))) continue;
      if (word === "only" && namesCitedList(text, end, code, evidence, endsFile)) continue;
      if (quotedFromExcerpt(text, start, end, excerpts)) continue;
      return word;
    }
  }
  return undefined;
}

function wordPattern(word: string): RegExp {
  const source = word
    .split(" ")
    .map((part) => part.replace("'", "['’]"))
    .join("[ \\t]+");
  return new RegExp(`(?<!${WORD})${source}(?!${WORD})`, "iu");
}

const patterns = new Map<string, RegExp>();
function containsWord(text: string, word: string): boolean {
  let pattern = patterns.get(word);
  if (pattern === undefined) {
    pattern = wordPattern(word);
    patterns.set(word, pattern);
  }
  return pattern.test(text);
}

/** Bare path-like tokens (§3.2.3): segments joined by `/`, the last ending in a file extension. */
function isPathLike(token: string): boolean {
  const last = token.slice(token.lastIndexOf("/") + 1);
  return token.includes("/") && EXTENSION.test(last);
}

/**
 * A whitespace-separated word of bare text as a path-like token (§3.2.3): leading `("'` and
 * trailing `.,;:!?)"'` removed. Undefined if the word isn't path-like.
 */
export function barePathToken(word: string): string | undefined {
  const bare = stripTokenPunctuation(word);
  return isPathLike(bare) ? bare : undefined;
}

/** A word without the leading `("'` and trailing `.,;:!?)"'` of §3.2.3. */
export function stripTokenPunctuation(word: string): string {
  return word.replace(LEADING, "").replace(TRAILING, "");
}

interface Tokens {
  readonly code: readonly string[];
  readonly paths: readonly string[];
  /** The inline-code and path-like tokens, in the order they appear in the statement. */
  readonly ordered: readonly string[];
  /** The statement without its inline code and path-like tokens, which SUP-001 checks. */
  readonly rest: string;
  /** As `rest`, with each path-like token marked by `REMOVED` and each inline-code token by `CODE`. */
  readonly masked: string;
}

function tokenize(statement: string): Tokens {
  const code = [...statement.matchAll(INLINE_CODE)].map((match) => match[1] ?? "");
  const paths: string[] = [];
  const rest: string[] = [];
  const masked: string[] = [];
  const ordered: string[] = [];
  let codeIndex = 0;
  // A marker character written in the statement itself would stand for a token; it is a space.
  for (const token of statement
    .replace(MARKERS, " ")
    .replace(INLINE_CODE, ` ${CODE} `)
    .split(/\s+/)) {
    const bare = token === CODE ? undefined : barePathToken(token);
    if (bare !== undefined) {
      paths.push(bare);
      ordered.push(bare);
      masked.push(REMOVED);
    } else if (token === CODE) {
      masked.push(CODE);
      ordered.push(code[codeIndex++] ?? "");
    } else {
      rest.push(token);
      masked.push(token);
    }
  }
  return { code, paths, ordered, rest: rest.join(" "), masked: masked.join(" ") };
}

/**
 * SUP-001 to SUP-004 on one finding. `own` is how many of its Evidence entries come from the
 * model's citations, the rest being added by SUP-R01: SUP-003 and SUP-004 judge only those.
 * The default counts all of them as the model's, so a caller holding a corrected finding must pass
 * it. Added lines come from items the finding already cites, so the set of bases is unchanged.
 */
export function checkSupport(
  finding: SupportedFinding,
  context: SupportInput,
  own: number = finding.evidence?.length ?? 0,
): SupportResult {
  const evidence = finding.evidence;
  if (evidence === undefined) throw new Error("support checks run after citations");
  // The model's own citations; an added line can't supply directive language or a phrase.
  const cited = evidence.slice(0, own);
  const excerpts = evidence.map((e) => e.excerpt);
  const { code, paths, rest, masked } = tokenize(finding.statement);

  // SUP-001: every inline-code and path-like token is in a cited excerpt or is a listed path.
  const anchored = (token: string): boolean => isAnchored(token, evidence, context);
  if (!code.every(anchored))
    return failure("SUP-001", "inline code not in a cited excerpt or the file list");
  if (!paths.every(anchored))
    return failure("SUP-001", "a path not in a cited excerpt or the file list");

  // SUP-002: no counts. A number is allowed only where a cited excerpt holds it whole.
  for (const [digits] of rest.matchAll(DIGITS)) {
    const whole = new RegExp(`(?<!\\p{Nd})${digits}(?!\\p{Nd})`, "u");
    if (!excerpts.some((excerpt) => whole.test(excerpt)))
      return failure("SUP-002", "a number not in a cited excerpt");
  }
  for (const word of NUMBER_WORDS)
    if (containsWord(rest, word) && !excerpts.some((excerpt) => containsWord(excerpt, word)))
      return failure("SUP-002", `number word "${word}" not in a cited excerpt`);
  for (const word of QUANTITY_WORDS)
    if (containsWord(rest, word)) return failure("SUP-002", `counted quantity "${word}"`);

  // SUP-003: samples support "some", not "all".
  if (finding.mode === "descriptive" && cited.every((e) => e.basis === "code_observation")) {
    const endsFile = (e: Evidence) =>
      [...(context.items?.values() ?? [])].some(
        (item) =>
          item.path === e.path && item.snapshotHash === e.fileHash && item.totalLines === e.lineEnd,
      );
    const word = universalClaim(masked, code, cited, endsFile);
    if (word !== undefined)
      return failure("SUP-003", `universal quantifier "${word}" from code observations only`);
  }

  // SUP-004: a prescriptive finding needs a documented or configured directive.
  if (
    finding.mode === "prescriptive" &&
    !cited.some((e) => PRESCRIPTIVE_BASES.has(e.basis) && hasSupportDirective(e.excerpt))
  )
    return failure(
      "SUP-004",
      "no documentation or existing guidance citation with directive language",
    );

  return { ok: true };
}

/**
 * Whether an excerpt holds directive language for SUP-004: the shared list, or SUP-004's own
 * words and "use … to" on one line (§3.2.3).
 */
function hasSupportDirective(text: string): boolean {
  return hasDirective(text) || KEEP.test(text) || USE_TO.test(text);
}

/** Whether text holds directive language (§3.2.3 list, or "use … instead" on one line). */
export function hasDirective(text: string): boolean {
  return DIRECTIVE_WORDS.some((word) => containsWord(text, word)) || USE_INSTEAD.test(text);
}

function failure(rule: string, detail: string): SupportResult {
  return { ok: false, rule, detail };
}

/** The fixed detail of a SUP-R01 correction (§3.2.3). */
const SUP_R01_DETAIL =
  "added a citation of each unanchored token's only occurrence in a cited item";

/** A finding with its accepted citations, Evidence parallel to them (§3.2.2). */
type CitedFinding = SupportedFinding & { readonly citations: readonly Citation[] };

/** Overlapping occurrences of `token` in `text`. */
function occurrences(text: string, token: string): number {
  let count = 0;
  for (let at = text.indexOf(token); at !== -1; at = text.indexOf(token, at + 1)) count++;
  return count;
}

/**
 * SUP-R01 (§3.2.3): when every token SUP-001 would reject occurs exactly once in the sent lines
 * of the items the finding cites, a citation of each such line, after the finding's own. One file
 * line sent in two items counts once and names the first cited. Undefined when nothing is to
 * be added, or when any token occurs more than once or nowhere there.
 */
function anchoringCorrection<V extends CitedFinding>(
  value: V,
  context: SupportContext & { readonly items: ReadonlyMap<string, CitableItem> },
): { readonly value: V; readonly event: CheckEvent } | undefined {
  const evidence = value.evidence;
  if (evidence === undefined) throw new Error("support checks run after citations");
  const anchored = (token: string): boolean => isAnchored(token, evidence, context);
  // In the order they appear in the statement.
  const tokens = tokenize(value.statement).ordered.filter((token) => !anchored(token));
  if (tokens.length === 0) return undefined;
  const aliases = [...new Set(value.citations.map((citation) => citation.item))];
  const added = new Map<string, { citation: Citation; evidence: Evidence }>();
  for (const token of tokens) {
    const lines = new Map<
      string,
      { alias: string; item: CitableItem; line: number; text: string }
    >();
    let count = 0;
    for (const alias of aliases) {
      const item = context.items.get(alias);
      for (const run of item?.sent ?? [])
        run.lines.forEach((text, index) => {
          const found = occurrences(text, token);
          const line = run.first + index;
          const key = `${item?.path}\u0000${line}`;
          if (found === 0 || item === undefined || lines.has(key)) return;
          lines.set(key, { alias, item, line, text });
          count += found;
        });
    }
    const [only] = [...lines.entries()];
    if (count !== 1 || only === undefined) return undefined;
    const [key, { alias, item, line, text }] = only;
    if (!added.has(key))
      added.set(key, {
        citation: { item: alias, lines: `${line}-${line}`, quote: text },
        evidence: {
          kind: "lines",
          path: item.path,
          fileHash: item.snapshotHash,
          lineStart: line,
          lineEnd: line,
          excerpt: text,
          basis: item.basis,
        },
      });
  }
  const citations = [...value.citations, ...[...added.values()].map((a) => a.citation)];
  const ranges = (list: readonly Citation[]) => list.map(({ item, lines }) => ({ item, lines }));
  return {
    value: {
      ...value,
      citations,
      evidence: [...evidence, ...[...added.values()].map((a) => a.evidence)],
    },
    event: {
      rule: "SUP-R01",
      outcome: "corrected",
      detail: SUP_R01_DETAIL,
      original: {
        originalCitations: ranges(value.citations),
        correctedCitations: ranges(citations),
      },
    },
  };
}

/**
 * SUP-R01, then SUP-001 to SUP-004, as an item check after provenance (§3.3.2 step 3). The
 * correction is recorded even when a later support rule rejects the finding.
 */
export function supportCheck<
  V extends CitedFinding,
  C extends SupportContext & { readonly items: ReadonlyMap<string, CitableItem> },
>(): ItemCheck<V, C> {
  return (value, context) => {
    const correction = anchoringCorrection(value, context);
    const finding = correction?.value ?? value;
    const events = correction === undefined ? [] : [correction.event];
    const result = checkSupport(finding, context, value.evidence?.length ?? 0);
    return result.ok ? accept(finding, ...events) : reject(result.rule, result.detail, ...events);
  };
}

/**
 * SUP-001's test for one token (§3.2.3): it is in a cited excerpt, is a listed path, or is the
 * path or file name of an item the finding cites, exactly as written.
 */
function isAnchored(
  token: string,
  evidence: readonly Evidence[],
  context: SupportContext,
): boolean {
  return (
    evidence.some(
      (e) =>
        e.excerpt.includes(token) ||
        e.path === token ||
        e.path.slice(e.path.lastIndexOf("/") + 1) === token,
    ) || isListed(token, context)
  );
}

/**
 * Whether a path token names a listed path, after the path normalisation of §1.11: one leading
 * `./` and one trailing `/` removed, and a `..` segment naming nothing. Excerpts are matched with
 * the token as written.
 */
export function isListed(token: string, context: SupportContext): boolean {
  const path = normalisePath(token);
  return path !== undefined && context.anchorable.has(path);
}

/**
 * SUP-005: every member cites at least one file that not every other member cites, so no side of
 * the conflict rests only on sources the others share.
 */
export function hasDistinctSources(memberPaths: readonly (readonly string[])[]): boolean {
  const members = memberPaths.map((paths) => new Set(paths));
  return members.every((own, i) =>
    [...own].some((path) => members.some((other, j) => j !== i && !other.has(path))),
  );
}

export interface DistinctSourcesSpec<A, C, K extends keyof A & string> {
  readonly collection: K;
  /** The evidence paths of each member finding, local keys and `F` aliases alike. */
  readonly memberPaths: (
    conflict: A[K],
    surviving: AcceptedItems<A>,
    context: C,
  ) => readonly (readonly string[])[];
}

/** SUP-005 as a cross-item check, run after CONF-001 (§3.3.2 step 7). */
export function distinctSourcesCheck<A, C, K extends keyof A & string>(
  spec: DistinctSourcesSpec<A, C, K>,
): CrossItemCheck<A, C> {
  return (surviving, context) =>
    surviving[spec.collection].flatMap((conflict): CrossItemRejection<A>[] =>
      hasDistinctSources(spec.memberPaths(conflict.value, surviving, context))
        ? []
        : [
            {
              collection: spec.collection,
              index: conflict.index,
              rule: "SUP-005",
              detail: "a member finding cites no file that not every other member cites",
            },
          ],
    );
}
