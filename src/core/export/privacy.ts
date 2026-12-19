import { findSecret, type SecretRuleId } from "../context/secrets.js";
import { comparePaths } from "../paths.js";

// The export's checks before anything is written (IMPL §4.10), for `aea export` and the live-run
// script alike: the secret scan (§1.7) over every file, then the privacy check of the values that
// would identify the local machine. A refusal names the file and the rule or the kind of value,
// never the value or the matched text. The values come from the caller: core reads neither the
// environment nor the operating system.

export type ForbiddenKind =
  | "repository root"
  | "storage directory"
  | "home directory"
  | "product directory"
  | "API key"
  | "git email"
  | "host name"
  | "user name";

export interface Forbidden {
  readonly kind: ForbiddenKind;
  /** Skipped when missing or empty. */
  readonly value: string | undefined;
}

export type ExportRefusal =
  | { readonly path: string; readonly reason: "secret"; readonly rule: SecretRuleId }
  | { readonly path: string; readonly reason: "privacy"; readonly kind: ForbiddenKind };

/**
 * Account names too likely to be ordinary words in repository content: matched only where they
 * name someone, as names shorter than `SHORT_NAME` are.
 */
export const COMMON_NAMES: readonly string[] = [
  "admin",
  "build",
  "docker",
  "guest",
  "runner",
  "server",
  "ubuntu",
  "users",
  "vagrant",
  "worker",
];

/** A host or user name shorter than this is matched only in a home path or next to `@`. */
export const SHORT_NAME = 5;

const NAME_KINDS: ReadonlySet<ForbiddenKind> = new Set(["host name", "user name"]);
const PATH_KINDS: ReadonlySet<ForbiddenKind> = new Set([
  "repository root",
  "storage directory",
  "home directory",
  "product directory",
]);

/** The first refusal, files in bytewise path order: any secret first, then any privacy hit. */
export function checkExport(
  files: ReadonlyMap<string, Uint8Array>,
  forbidden: readonly Forbidden[],
): ExportRefusal | undefined {
  const texts = [...files.keys()]
    .sort(comparePaths)
    .map((path) => ({ path, text: new TextDecoder().decode(files.get(path)) }));
  for (const { path, text } of texts) {
    const secret = secretIn(path, text);
    if (secret !== undefined) return { path, reason: "secret", rule: secret };
  }
  for (const { path, text } of texts) {
    const kind = privacyHit(text, forbidden);
    if (kind !== undefined) return { path, reason: "privacy", kind };
  }
  return undefined;
}

/** The kind of the first forbidden value `text` holds. */
export function privacyHit(
  text: string,
  forbidden: readonly Forbidden[],
): ForbiddenKind | undefined {
  for (const { kind, value } of forbidden) {
    if (value === undefined || value === "") continue;
    if (kind === "host name" && value === "localhost") continue;
    const hit = NAME_KINDS.has(kind)
      ? hostNames(kind, value).some((name) => nameIn(text, name))
      : PATH_KINDS.has(kind)
        ? pathIn(text, value)
        : text.includes(value);
    if (hit) return kind;
  }
  return undefined;
}

/**
 * The name rule (IMPL §4.10): exact, case included, and standing alone. A short or common name
 * only right after `/home/`, `/Users/`, `\Users\` (any number of backslashes, as JSON escapes
 * them) or `~`; as the user in an address, `name@host`, not part of a word or path before it and
 * not a package version after it (`setup-node@v6` and `node@20` aren't addresses); or right
 * after `@`.
 */
export function nameIn(text: string, name: string): boolean {
  const n = escapeRegExp(name);
  const before = "(?<![A-Za-z0-9_])";
  const after = "(?![A-Za-z0-9_])";
  const pattern =
    name.length < SHORT_NAME || COMMON_NAMES.includes(name)
      ? `(?:/home/|/Users/|\\\\+Users\\\\+|~)${n}${after}` +
        `|(?<![A-Za-z0-9_./+-])${n}@(?!v?[0-9])|@${n}${after}`
      : `${before}${n}${after}`;
  return new RegExp(pattern, "u").test(text);
}

/**
 * A path value, exactly, ending at a path boundary, so `/Users/dev` doesn't match in
 * `/Users/devon`. A path of one segment, such as a home of `/root`, isn't checked: it names
 * nothing the user name doesn't, and `/root/.npm` is common in Dockerfiles.
 */
export function pathIn(text: string, path: string): boolean {
  const trimmed = path.replace(/\/+$/, "");
  if (trimmed.split("/").filter(Boolean).length < 2) return false;
  return new RegExp(`${escapeRegExp(trimmed)}(?![A-Za-z0-9_.-])`, "u").test(text);
}

/** A host name, and without a trailing `.local`, as macOS gives it (`Name-MacBook-Pro.local`). */
function hostNames(kind: ForbiddenKind, value: string): string[] {
  if (kind !== "host name" || !value.endsWith(".local")) return [value];
  const short = value.slice(0, -".local".length);
  return short === "" ? [value] : [value, short];
}

/**
 * The secret scan of one file: its text, and for a JSON file each string value decoded too, so
 * an escape (`\"`, `\n`) can't hide a match (IMPL §1.7, §4.10).
 */
function secretIn(path: string, text: string): SecretRuleId | undefined {
  const found = findSecret(text);
  if (found !== undefined) return found.ruleId;
  if (!path.endsWith(".json")) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  const strings: string[] = [];
  const walk = (value: unknown): void => {
    if (typeof value === "string") strings.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (typeof value === "object" && value !== null)
      for (const [key, inner] of Object.entries(value)) {
        strings.push(key);
        walk(inner);
      }
  };
  walk(parsed);
  for (const value of strings) {
    const hit = findSecret(value);
    if (hit !== undefined) return hit.ruleId;
  }
  return undefined;
}

/** What the CLI and the script print: the file and the rule or kind, never the value. */
export function refusalText(refusal: ExportRefusal): string {
  return refusal.reason === "secret"
    ? `${refusal.path} matches the secret scan (rule ${refusal.rule})`
    : `${refusal.path} contains the ${refusal.kind}`;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}
