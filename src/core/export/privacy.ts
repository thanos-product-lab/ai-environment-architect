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

/** The first refusal, files in bytewise path order: any secret first, then any privacy hit. */
export function checkExport(
  files: ReadonlyMap<string, Uint8Array>,
  forbidden: readonly Forbidden[],
): ExportRefusal | undefined {
  const texts = [...files.keys()]
    .sort(comparePaths)
    .map((path) => ({ path, text: new TextDecoder().decode(files.get(path)) }));
  for (const { path, text } of texts) {
    const secret = findSecret(text);
    if (secret !== undefined) return { path, reason: "secret", rule: secret.ruleId };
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
    const hit = NAME_KINDS.has(kind) ? nameIn(text, value) : text.includes(value);
    if (hit) return kind;
  }
  return undefined;
}

/**
 * The name rule (IMPL §4.10): exact, case included, and standing alone. A short or common name
 * only right after `/home/`, `/Users/`, `\Users\` (any number of backslashes, as JSON escapes
 * them) or `~`, or right before or after `@`.
 */
export function nameIn(text: string, name: string): boolean {
  const n = escapeRegExp(name);
  const before = "(?<![A-Za-z0-9_])";
  const after = "(?![A-Za-z0-9_])";
  const pattern =
    name.length < SHORT_NAME || COMMON_NAMES.includes(name)
      ? `(?:/home/|/Users/|\\\\+Users\\\\+|~)${n}${after}|${before}${n}@|@${n}${after}`
      : `${before}${n}${after}`;
  return new RegExp(pattern, "u").test(text);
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
