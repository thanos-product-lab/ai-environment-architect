import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { Basis, CitableItem, Citation, Evidence } from "./citations.js";
import {
  type AcceptedItems,
  accept,
  type CallValidator,
  VALIDATOR_VERSION,
  validateResponse,
} from "./pipeline.js";
import {
  anchorablePaths,
  checkSupport,
  DIRECTIVE_WORDS,
  distinctSourcesCheck,
  hasDirective,
  hasDistinctSources,
  LIST_PREPOSITIONS,
  NUMBER_WORDS,
  PERIOD_UNITS,
  QUANTITY_WORDS,
  SUP004_DIRECTIVE_WORDS,
  type SupportContext,
  type SupportedFinding,
  type SupportInput,
  supportCheck,
  UNIVERSAL_WORDS,
  USE_TO_PHRASE,
} from "./support.js";

// Support checks (IMPL §3.2.3): what code can check about whether a finding's accepted citations
// justify its statement. They run after provenance, on the evidence code extracted.

const WITHHELD = "keys/AKIAIOSFODNN7EXAMPLE.txt";

const context: SupportContext = {
  anchorable: anchorablePaths([
    "README.md",
    "apps/web/src/api.ts",
    "packages/ui/package.json",
    WITHHELD,
  ]),
};

function ev(excerpt: string, basis: Basis = "code_observation", path = "src/a.ts"): Evidence {
  return {
    kind: "lines",
    path,
    fileHash: "sha256:1111",
    lineStart: 1,
    lineEnd: 1,
    excerpt,
    basis,
  };
}

function finding(
  statement: string,
  evidence: Evidence[],
  mode: SupportedFinding["mode"] = "descriptive",
): SupportedFinding {
  return { statement, mode, evidence };
}

function rule(f: SupportedFinding): string | null {
  const result = checkSupport(f, context);
  return result.ok ? null : result.rule;
}

/**
 * Evidence for cited lines `lineStart`–`lineEnd` of a file of `totalLines` lines, with the
 * context that knows the file's length, as the call's items do (§3.2.2).
 */
function lines(
  path: string,
  lineStart: number,
  excerpt: string,
  totalLines = 1000,
): { evidence: Evidence; context: SupportInput } {
  const lineEnd = lineStart + excerpt.split("\n").length - 1;
  return {
    evidence: { ...ev(excerpt, "code_observation", path), lineStart, lineEnd },
    context: {
      ...context,
      items: new Map([["T1-001", { path, snapshotHash: "sha256:1111", totalLines }]]),
    },
  };
}

function ruleAt(statement: string, cited: { evidence: Evidence; context: SupportInput }) {
  const result = checkSupport(finding(statement, [cited.evidence]), cited.context);
  return result.ok ? null : result.rule;
}

describe("anchorable paths (IMPL §1.11)", () => {
  it("holds entries and the directories that contain them, never a withheld path", () => {
    expect([...context.anchorable]).toEqual([
      "README.md",
      "apps",
      "apps/web",
      "apps/web/src",
      "apps/web/src/api.ts",
      "keys",
      "packages",
      "packages/ui",
      "packages/ui/package.json",
    ]);
  });

  it("does not depend on the order entries are given in", () => {
    const shuffled = anchorablePaths([
      WITHHELD,
      "packages/ui/package.json",
      "apps/web/src/api.ts",
      "README.md",
    ]);
    expect([...shuffled]).toEqual([...context.anchorable]);
  });
});

describe("SUP-001 anchoring", () => {
  it("SUP-001 accepts inline code that appears in a cited excerpt", () => {
    expect(rule(finding("Requests go through `fetchJson`.", [ev("return fetchJson(url);")]))).toBe(
      null,
    );
  });

  it("SUP-001 rejects inline code in no cited excerpt and no listed path", () => {
    expect(rule(finding("Requests go through `httpGet`.", [ev("return fetchJson(url);")]))).toBe(
      "SUP-001",
    );
  });

  it("SUP-001 accepts a token equal to the path or file name of a cited item", () => {
    const cited = ev(
      "Run from the repository root.",
      "code_observation",
      ".github/scripts/check.py",
    );
    expect(rule(finding("`check.py` runs from the root.", [cited]))).toBe(null);
    expect(rule(finding("`.github/scripts/check.py` runs from the root.", [cited]))).toBe(null);
    expect(rule(finding("It runs .github/scripts/check.py from the root.", [cited]))).toBe(null);
    expect(rule(finding("It runs check.py from the root.", [cited]))).toBe(null);
  });

  it("SUP-001 doesn't accept a near name, a directory or a file name of an uncited item", () => {
    const cited = ev(
      "Run from the repository root.",
      "code_observation",
      ".github/scripts/check.py",
    );
    expect(rule(finding("`check.pyi` runs from the root.", [cited]))).toBe("SUP-001");
    expect(rule(finding("`scripts` runs from the root.", [cited]))).toBe("SUP-001");
    expect(rule(finding("`Check.py` runs from the root.", [cited]))).toBe("SUP-001");
    expect(rule(finding("`a.ts` runs from the root.", [cited]))).toBe("SUP-001");
  });

  it("SUP-001 matches exactly, with case", () => {
    expect(rule(finding("Requests go through `FetchJson`.", [ev("return fetchJson(url);")]))).toBe(
      "SUP-001",
    );
  });

  it("SUP-001 accepts a listed path, file or directory, with one trailing slash", () => {
    const evidence = [ev("export const api = 1;")];
    expect(rule(finding("The client lives in `apps/web/src/api.ts`.", evidence))).toBe(null);
    expect(rule(finding("The web app is under `apps/web/`.", evidence))).toBe(null);
    expect(rule(finding("The web app is under `apps/web//`.", evidence))).toBe("SUP-001");
  });

  it("SUP-001 accepts a bare path-like token that is listed, with trailing punctuation", () => {
    const evidence = [ev("export const api = 1;")];
    expect(rule(finding("See apps/web/src/api.ts.", evidence))).toBe(null);
    expect(rule(finding("UI config (packages/ui/package.json) is separate.", evidence))).toBe(null);
  });

  it("SUP-001 rejects a bare path-like token that is neither cited nor listed", () => {
    expect(rule(finding("See apps/web/src/client.ts for details.", [ev("const x = 1;")]))).toBe(
      "SUP-001",
    );
  });

  it("SUP-001 leaves bare text that is not path-like alone", () => {
    const evidence = [ev("const x = 1;")];
    expect(rule(finding("Reads and/or writes the README.md file.", evidence))).toBe(null);
    expect(rule(finding("Handles TCP/IP settings in apps/web.", evidence))).toBe(null);
  });

  it("SUP-001 removes one leading ./ before matching the file list", () => {
    const evidence = [ev("const x = 1;")];
    expect(rule(finding("The client is `./apps/web/src/api.ts`.", evidence))).toBe(null);
    expect(rule(finding("See ./apps/web/src/api.ts.", evidence))).toBe(null);
    expect(rule(finding("The web app is under `./apps/web/`.", evidence))).toBe(null);
    expect(rule(finding("The client is `././apps/web/src/api.ts`.", evidence))).toBe("SUP-001");
  });

  it("SUP-001 never resolves ../", () => {
    const evidence = [ev("const x = 1;")];
    expect(rule(finding("See `apps/web/../web/src/api.ts`.", evidence))).toBe("SUP-001");
    expect(rule(finding("See ../README.md.", evidence))).toBe("SUP-001");
  });

  it("SUP-001 matches excerpts with the token as written", () => {
    expect(rule(finding("Formats in `./format.ts`.", [ev("import dateformat.ts")]))).toBe(
      "SUP-001",
    );
    expect(rule(finding("Formats in `./format.ts`.", [ev("import './format.ts'")]))).toBe(null);
  });

  it("SUP-001 never accepts a withheld path as listed", () => {
    expect(rule(finding(`A key file sits at \`${WITHHELD}\`.`, [ev("const x = 1;")]))).toBe(
      "SUP-001",
    );
  });

  it("SUP-001 treats an unpaired backtick as plain text", () => {
    expect(rule(finding("A stray ` backtick here.", [ev("const x = 1;")]))).toBe(null);
  });

  it("SUP-001 pairs backticks from the left, empty pairs included", () => {
    expect(rule(finding("Uses `` and `x` here.", [ev("x")]))).toBe(null);
    expect(rule(finding("Use `` most `` files.", [ev("x")]))).toBe("SUP-002");
  });

  it("SUP-001 gives a detail without the token", () => {
    const result = checkSupport(finding("Uses `secretThing`.", [ev("const x = 1;")]), context);
    expect(result).toEqual({
      ok: false,
      rule: "SUP-001",
      detail: "inline code not in a cited excerpt or the file list",
    });
  });
});

describe("SUP-002 no model counts", () => {
  it("SUP-002 rejects a number that no cited excerpt holds", () => {
    expect(rule(finding("The app has 5 components.", [ev("export function A() {}")]))).toBe(
      "SUP-002",
    );
  });

  it("SUP-002 accepts a number that a cited excerpt holds as a whole number", () => {
    expect(rule(finding("Requests time out after 5000 ms.", [ev("timeoutMs: 5000,")]))).toBe(null);
  });

  it("SUP-002 does not accept a number found only inside a longer one", () => {
    expect(rule(finding("Requests time out after 500 ms.", [ev("timeoutMs: 5000,")]))).toBe(
      "SUP-002",
    );
  });

  it("SUP-002 rejects a quantity word whatever its case", () => {
    expect(rule(finding("Most files export a default.", [ev("export default A;")]))).toBe(
      "SUP-002",
    );
    expect(rule(finding("Handlers usually return JSON.", [ev("return json(body);")]))).toBe(
      "SUP-002",
    );
  });

  it("SUP-002 matches whole words only", () => {
    // "fewer" is not "few", "almost" is not "most", "oftentimes" is not "often".
    expect(rule(finding("Fewer exports than almost oftentimes.", [ev("const x = 1;")]))).toBe(null);
  });

  it("SUP-002 accepts a spelled number that a cited excerpt holds", () => {
    expect(rule(finding("Retries happen three times.", [ev("// retry Three times")]))).toBe(null);
    expect(rule(finding("Retries happen three times.", [ev("retries: 3")]))).toBe("SUP-002");
  });

  it("SUP-002 ignores numbers and words inside anchored tokens", () => {
    expect(
      rule(finding("Version lives in `v2Config` and `most_recent`.", [ev("v2Config most_recent")])),
    ).toBe(null);
  });

  it("SUP-002 treats any Unicode decimal digit as a number, matched as written", () => {
    expect(rule(finding("The router has ٥ handlers.", [ev("const x = 1;")]))).toBe("SUP-002");
    expect(rule(finding("The router has ٥ handlers.", [ev("// ٥ handlers")]))).toBe(null);
    expect(rule(finding("Timeout is ５ seconds.", [ev("timeout = 5")]))).toBe("SUP-002");
    // A run ends at any decimal digit, so ٥ is not found inside ٥0.
    expect(rule(finding("The router has ٥ handlers.", [ev("// ٥0 handlers")]))).toBe("SUP-002");
  });

  it("SUP-002 does not count 'one'", () => {
    expect(rule(finding("The client is one of the entry points.", [ev("const x = 1;")]))).toBe(
      null,
    );
  });

  it("SUP-002 names the list entry, not the statement's text", () => {
    expect(checkSupport(finding("MOST files are small.", [ev("x")]), context)).toEqual({
      ok: false,
      rule: "SUP-002",
      detail: 'counted quantity "most"',
    });
    expect(checkSupport(finding("There are 7 of them.", [ev("x")]), context)).toEqual({
      ok: false,
      rule: "SUP-002",
      detail: "a number not in a cited excerpt",
    });
  });
});

describe("SUP-003 no universal claims from samples", () => {
  it("SUP-003 rejects a universal quantifier on code observations only", () => {
    expect(rule(finding("All handlers return JSON.", [ev("return json(body);")]))).toBe("SUP-003");
    for (const word of ["every", "always", "never", "none", "only"])
      expect(rule(finding(`Handlers ${word} return JSON.`, [ev("return json(body);")]))).toBe(
        "SUP-003",
      );
  });

  it("SUP-003 accepts the claim when some citation is documentation or guidance", () => {
    expect(
      rule(
        finding("All handlers return JSON.", [
          ev("return json(body);"),
          ev("Handlers return JSON.", "documentation", "docs/api.md"),
        ]),
      ),
    ).toBe(null);
  });

  it("SUP-003 does not apply to prescriptive findings", () => {
    expect(
      rule(
        finding(
          "Handlers must always return JSON.",
          [ev("Handlers must return JSON.", "documentation", "docs/api.md")],
          "prescriptive",
        ),
      ),
    ).toBe(null);
  });

  it("SUP-003 matches whole words only, and ignores anchored tokens", () => {
    expect(rule(finding("The install script is overall small.", [ev("x")]))).toBe(null);
    expect(rule(finding("Scripts call `npm run all`.", [ev("npm run all")]))).toBe(null);
  });

  it("SUP-003 doesn't count a quantifier in a hyphenated compound", () => {
    expect(rule(finding("An ESM-only package with type-only imports.", [ev("x")]))).toBe(null);
    expect(rule(finding("A type‐only import.", [ev("x")]))).toBe(null);
    expect(rule(finding("Routes are validated--all of them.", [ev("x")]))).toBe("SUP-003");
    expect(rule(finding("Handlers return -only JSON.", [ev("x")]))).toBe("SUP-003");
    expect(rule(finding("An ESM-only package that publishes only dist.", [ev("x")]))).toBe(
      "SUP-003",
    );
  });

  it("SUP-003 reads every with a number and a unit of time as a period", () => {
    expect(rule(finding("The job runs every 30_000 ms.", [ev("setInterval(run, 30_000)")]))).toBe(
      null,
    );
    expect(rule(finding("The job runs every 5 minutes.", [ev("cron('*/5', run) // 5")]))).toBe(
      null,
    );
    expect(rule(finding("The job runs every 1,000 seconds.", [ev("1,000")]))).toBe(null);
    expect(rule(finding("The job runs every 5s.", [ev("5")]))).toBe(null);
    expect(rule(finding("The job runs every 5 MS.", [ev("5")]))).toBe(null);
    expect(rule(finding("The job runs every, 5 ms.", [ev("5")]))).toBe("SUP-003");
    expect(rule(finding("The job runs every 5 jobs.", [ev("5")]))).toBe("SUP-003");
    expect(rule(finding("Every job runs.", [ev("x")]))).toBe("SUP-003");
  });

  it("SUP-003 doesn't count a quantifier quoted, with its neighbours, from a cited excerpt", () => {
    const excerpt = ev("# Add a host only when a workflow step needs it.");
    expect(rule(finding("It says to add a host only when a step needs it.", [excerpt]))).toBe(null);
    expect(rule(finding("Add a HOST only, when a step needs it.", [excerpt]))).toBe(null);
    expect(rule(finding("Hosts are added only for steps.", [excerpt]))).toBe("SUP-003");
    expect(rule(finding("Only add a host when needed.", [excerpt]))).toBe("SUP-003");
  });

  it("SUP-003 needs two neighbours to call a quantifier quoted", () => {
    expect(rule(finding("All handlers return JSON.", [ev("// register all handlers")]))).toBe(
      "SUP-003",
    );
    expect(rule(finding("All handlers return JSON.", [ev("all handlers return JSON")]))).toBe(null);
    expect(rule(finding("Handlers return JSON always.", [ev("return JSON always")]))).toBe(null);
    expect(rule(finding("Only.", [ev("Only.")]))).toBe("SUP-003");
  });

  it("SUP-003 ends a quoted phrase at inline code or a path", () => {
    expect(rule(finding("`ofetch` always retries `GET`.", [ev("ofetch always retries GET")]))).toBe(
      "SUP-003",
    );
    expect(rule(finding("`a` never `b`.", [ev("a never b")]))).toBe("SUP-003");
    expect(rule(finding("It publishes only `dist`.", [ev('it publishes only "dist"')]))).toBe(null);
    expect(rule(finding("It publishes only `dist`.", [ev('publishes only "dist"')]))).toBe(
      "SUP-003",
    );
  });

  it("SUP-003 rejects when any occurrence is left", () => {
    const excerpt = ev("# Add a host only when a workflow step needs it.");
    expect(rule(finding("Add a host only when needed; it is only read by CI.", [excerpt]))).toBe(
      "SUP-003",
    );
  });

  it("SUP-003 doesn't count only before inline code naming every element of a cited list", () => {
    const include = ev('  "include": ["src", "test"]', "code_observation", "tsconfig.json");
    expect(rule(finding("It type-checks only `src` and `test`.", [include]))).toBe(null);
    expect(rule(finding("It type-checks only `test` OR `src`.", [include]))).toBe(null);
    expect(rule(finding("It type-checks only `src`, and `test`.", [include]))).toBe(null);
    expect(rule(finding("It type-checks only `src`, `src` and `test`.", [include]))).toBe(null);
    const files = ev('"files": [\n  "dist",\n]', "code_observation", "package.json");
    expect(rule(finding("It publishes only `dist`.", [files]))).toBe(null);
    const hosts = ev("hosts: [a, 'b', c]", "code_observation", ".github/hosts.yml");
    expect(rule(finding("Hosts: only `a`, `b`, and `c`.", [hosts]))).toBe(null);
  });

  it("SUP-003 still counts only before part of a list, an extra token or no list", () => {
    const include = ev('  "include": ["src", "test"]', "code_observation", "tsconfig.json");
    expect(rule(finding("It type-checks only `src`.", [include]))).toBe("SUP-003");
    const extra = ev('["src", "test"],\n"docs": true', "code_observation", "tsconfig.json");
    expect(rule(finding("Only `src`, `test` and `docs`.", [extra]))).toBe("SUP-003");
    const scalar = ev('"include": "src"', "code_observation", "tsconfig.json");
    expect(rule(finding("It type-checks only `src`.", [scalar]))).toBe("SUP-003");
    expect(rule(finding("It type-checks only `src` `test`.", [include]))).toBe("SUP-003");
    const path = ev('["src/a.ts"]', "code_observation", "tsconfig.json");
    expect(rule(finding("It reads only src/a.ts.", [path]))).toBe("SUP-003");
    const braces = ev('[{"x": 1}, "a"]', "code_observation", "a.json");
    expect(rule(finding("Only `a`.", [braces]))).toBe("SUP-003");
    expect(rule(finding("All of `src` and `test`.", [include]))).toBe("SUP-003");
    expect(
      rule(
        finding("It type-checks only `src` and `test`.", [
          ev('"include": ["src"]', "code_observation", "tsconfig.json"),
          ev('"exclude": ["test"]', "code_observation", "b.json"),
        ]),
      ),
    ).toBe("SUP-003");
  });

  it("SUP-003 ends a list run that has no and or or before its last token", () => {
    const include = ev('  "include": ["src", "test"]', "code_observation", "tsconfig.json");
    expect(rule(finding("It lints only `src`, `test` being skipped.", [include]))).toBe("SUP-003");
    expect(rule(finding("It lints only `src`, `test`, with care.", [include]))).toBe("SUP-003");
  });

  it("SUP-003 reads lists only in cited JSON and YAML files", () => {
    expect(rule(finding("It reads only `key`.", [ev("return config[key];")]))).toBe("SUP-003");
    const link = ev("See [Setup](#setup)", "code_observation", "README.md");
    expect(rule(finding("It documents only `Setup`.", [link]))).toBe("SUP-003");
    expect(rule(finding("Hosts: only `a`.", [ev("[a]", "code_observation", "a.jsonc")]))).toBe(
      null,
    );
  });

  it("SUP-003 reads a flow list only if both its brackets are in one citation's lines", () => {
    const first = lines("package.json", 7, '  "files": ["dist",');
    expect(ruleAt("It publishes only `dist`.", first)).toBe("SUP-003");
    const whole = lines("package.json", 7, '  "files": [\n    "dist"\n  ],');
    expect(ruleAt("It publishes only `dist`.", whole)).toBe(null);
  });

  it("SUP-003 reads only a key's list or the root list, never one nested in a list", () => {
    expect(ruleAt("Only `src`.", lines("a.json", 1, '[["src"], "test"]'))).toBe("SUP-003");
    expect(ruleAt("Only `src`.", lines("a.json", 3, '  ["src"],'))).toBe("SUP-003");
    expect(ruleAt("Only `src`.", lines("a.json", 3, '{ "a": ["src"] }'))).toBe(null);
    expect(ruleAt("Only `src` and `test`.", lines("a.json", 1, '["src", "test"]'))).toBe(null);
    expect(ruleAt("Only `src` and `test`.", lines("a.json", 2, '["src", "test"]'))).toBe("SUP-003");
    expect(ruleAt("Only `a`.", lines("a.yml", 4, "branches:\n  [a]"))).toBe(null);
  });

  it("SUP-003 lets one listed preposition come between only and its list", () => {
    const include = lines("tsconfig.json", 3, '  "include": ["src", "test"]');
    expect(ruleAt("It checks only on `src` and `test`.", include)).toBe(null);
    expect(ruleAt("It checks only in `src` and `test`.", include)).toBe("SUP-003");
    expect(ruleAt("It checks only within `src` and `test`.", include)).toBe("SUP-003");
    expect(ruleAt("It checks only on in `src` and `test`.", include)).toBe("SUP-003");
    expect(ruleAt("It checks `src` only on `test`.", include)).toBe("SUP-003");
    const pr = lines("ci.yml", 3, "pull_request:\n  branches: [main]");
    expect(ruleAt("It pushes only to `main`.", pr)).toBe("SUP-003");
  });

  it("SUP-003 reads a YAML block sequence under one key whose end is in the cited lines", () => {
    const workflow = "    branches:\n      - develop";
    expect(ruleAt("It runs only on `develop`.", lines("ci.yml", 5, workflow, 6))).toBe(null);
    expect(
      ruleAt("It runs only on `develop`.", lines("ci.yml", 5, "    branches: # develop", 6)),
    ).toBe("SUP-003");
    expect(ruleAt("It runs only on `develop`.", lines("ci.yml", 5, workflow, 9))).toBe("SUP-003");
    const ended = "    branches:\n      - develop\n      - main\n    tags:";
    expect(ruleAt("It runs only on `develop`.", lines("ci.yml", 5, ended))).toBe("SUP-003");
    expect(ruleAt("It runs only on `develop` and `main`.", lines("ci.yml", 5, ended))).toBe(null);
    const spaced = 'on:\n  - develop # default\n\n  # release\n  - "main"\nx: 1';
    expect(ruleAt("Only `main` or `develop`.", lines("a.yaml", 3, spaced))).toBe(null);
    const level = "key:\n- a\n- b\nother: 1";
    expect(ruleAt("Only `a` and `b`.", lines("a.yml", 3, level))).toBe(null);
  });

  it("SUP-003 reads a key line only with nothing after its colon but a comment", () => {
    expect(ruleAt("Only `a`.", lines("a.yml", 3, "foo: bar # note:\n- a\nx: 1"))).toBe("SUP-003");
    expect(ruleAt("Only `a`.", lines("a.yml", 3, "key:#c\n  - a\nx: 1"))).toBe("SUP-003");
    expect(ruleAt("Only `a`.", lines("a.yml", 3, "key: # list\n  - a\nx: 1"))).toBe(null);
  });

  it("SUP-003 reads a quoted item only if its quote mark isn't inside it", () => {
    expect(ruleAt("Only `a: b`.", lines("a.yml", 3, 'k:\n  - "a: b"\nz: 1'))).toBe(null);
    const mapping = lines("a.yml", 3, 'k:\n  - "a": "b"\nz: 1');
    expect(ruleAt('Only `a": "b`.', mapping)).toBe("SUP-003");
  });

  it("SUP-003 doesn't read a block sequence inside a cited block scalar", () => {
    const script = "run: |\n  cat <<EOF\n  branches:\n    - develop\n  EOF";
    expect(ruleAt("It runs only on `develop`.", lines("ci.yml", 3, script))).toBe("SUP-003");
    const folded = "note: >-\n  text\n  branches:\n    - develop\n  more";
    expect(ruleAt("It runs only on `develop`.", lines("ci.yml", 3, folded))).toBe("SUP-003");
    const sibling = "run: |\n  echo\nbranches:\n  - develop\nx: 1";
    expect(ruleAt("It runs only on `develop`.", lines("ci.yml", 3, sibling))).toBe(null);
  });

  it("SUP-003 reads a root block sequence from the file's first line", () => {
    expect(ruleAt("Only `a` and `b`.", lines("a.yml", 1, "- a\n- b", 2))).toBe(null);
    expect(ruleAt("Only `a` and `b`.", lines("a.yml", 2, "- a\n- b", 3))).toBe("SUP-003");
  });

  it("SUP-003 doesn't read a block sequence of non-scalars, or in a JSON file", () => {
    expect(ruleAt("Only `a`.", lines("a.yml", 3, "k:\n  - - a\nz: 1"))).toBe("SUP-003");
    expect(ruleAt("Only `a`.", lines("a.yml", 3, "k:\n  - name: a\nz: 1"))).toBe("SUP-003");
    expect(ruleAt("Only `a`.", lines("a.yml", 3, "k:\n  - a\n    b\nz: 1"))).toBe("SUP-003");
    expect(ruleAt("Only `a`.", lines("a.yml", 3, "k:\n  - [a]\nz: 1"))).toBe("SUP-003");
    expect(ruleAt("Only `a`.", lines("a.yml", 3, "k: # a\n  -\nz: 1"))).toBe("SUP-003");
    expect(ruleAt("Only `a`.", lines("a.json", 3, "k:\n  - a\nz: 1"))).toBe("SUP-003");
    expect(ruleAt("Only `a`.", lines("a.yml", 3, "k: x\n  - a\nz: 1"))).toBe("SUP-003");
  });

  it("SUP-003 treats a marker character written in the statement as a space", () => {
    const files = ev('"files": ["dist"], "everything": 1', "code_observation", "package.json");
    expect(rule(finding("\u0001 It publishes only `everything`; `dist` is built.", [files]))).toBe(
      "SUP-003",
    );
    expect(rule(finding("It publishes only \u0001everything; see `dist`.", [files]))).toBe(
      "SUP-003",
    );
    expect(rule(finding("It publishes only \u0000 `dist`.", [files]))).toBe(null);
  });

  it("SUP-003 runs after SUP-002", () => {
    expect(rule(finding("All 4 handlers return JSON.", [ev("return json(body);")]))).toBe(
      "SUP-002",
    );
  });
});

describe("SUP-004 prescriptive needs a prescriptive source", () => {
  const prescriptive = (evidence: Evidence[]) =>
    finding("Handlers return JSON.", evidence, "prescriptive");

  it("SUP-004 rejects a prescriptive finding citing only code", () => {
    expect(rule(prescriptive([ev("// always return JSON")]))).toBe("SUP-004");
  });

  it("SUP-004 rejects documentation without directive language", () => {
    expect(rule(prescriptive([ev("Handlers return JSON.", "documentation", "docs/api.md")]))).toBe(
      "SUP-004",
    );
  });

  it("SUP-004 accepts each directive word in documentation or guidance", () => {
    const sources = [
      "Handlers MUST return JSON.",
      "Handlers should return JSON.",
      "Always return JSON.",
      "Never return HTML.",
      "Do not return HTML.",
      "Don't return HTML.",
      "Don’t return HTML.",
      "JSON is required.",
      "Prefer JSON responses.",
      "Use JSON instead of XML.",
    ];
    for (const excerpt of sources) {
      expect(rule(prescriptive([ev(excerpt, "documentation", "docs/api.md")]))).toBe(null);
      expect(rule(prescriptive([ev(excerpt, "existing_guidance", "CLAUDE.md")]))).toBe(null);
    }
  });

  it("SUP-004 does not count inflections or parts of words", () => {
    for (const excerpt of ["JSON is preferred.", "It requires JSON.", "Mustard.", "unused"])
      expect(rule(prescriptive([ev(excerpt, "documentation", "docs/api.md")]))).toBe("SUP-004");
  });

  it("SUP-004 needs 'use' and 'instead' on the same line, in that order", () => {
    const doc = (excerpt: string) => prescriptive([ev(excerpt, "documentation", "docs/api.md")]);
    expect(rule(doc("Use JSON\ninstead of XML."))).toBe("SUP-004");
    expect(rule(doc("Instead, use JSON."))).toBe("SUP-004");
  });

  it("SUP-004 matches 'do not' only across spaces or tabs", () => {
    const doc = (excerpt: string) => prescriptive([ev(excerpt, "documentation", "docs/api.md")]);
    expect(rule(doc("Do \t not return HTML."))).toBe(null);
    for (const separator of ["\n", "\r", "\u00a0", "\u2028"])
      expect(rule(doc(`Do${separator}not return HTML.`))).toBe("SUP-004");
  });

  it("SUP-004 accepts its own directives, keep and use … to, in documentation or guidance", () => {
    const doc = (excerpt: string) => prescriptive([ev(excerpt, "documentation", "docs/api.md")]);
    expect(rule(doc("Keep such commands self-contained."))).toBe(null);
    expect(rule(doc("KEEP handlers small."))).toBe(null);
    expect(rule(doc("- Keep handlers small."))).toBe(null);
    expect(rule(doc("## Keep it short"))).toBe(null);
    expect(rule(doc("> Keep it short"))).toBe(null);
    expect(rule(doc("Note: keep it short."))).toBe(null);
    expect(rule(doc("It is slow. Keep it short."))).toBe(null);
    expect(rule(doc("not installed by default, use `npm` to install them"))).toBe(null);
    expect(rule(doc("1. Use the CLI to deploy."))).toBe(null);
    expect(rule(doc("Use to deploy."))).toBe(null);
    const guidance = prescriptive([
      ev("Use pnpm to add packages.", "existing_guidance", "CLAUDE.md"),
    ]);
    expect(rule(guidance)).toBe(null);
  });

  it("SUP-004 doesn't count keep or use … to in code, inflected, or across lines", () => {
    const doc = (excerpt: string) => prescriptive([ev(excerpt, "documentation", "docs/api.md")]);
    expect(rule(prescriptive([ev("// keep this in sync")]))).toBe("SUP-004");
    expect(rule(doc("The cache keeps entries."))).toBe("SUP-004");
    expect(rule(doc("It used to install them."))).toBe("SUP-004");
    expect(rule(doc("Use npm\nto install them."))).toBe("SUP-004");
    expect(rule(doc("To install them, use npm."))).toBe("SUP-004");
    expect(rule(doc("The upkeep is small."))).toBe("SUP-004");
    expect(rule(doc("Handlers keep their state."))).toBe("SUP-004");
    expect(rule(doc("Although we try to keep the original file names."))).toBe("SUP-004");
    expect(rule(doc("Keep-alive connections are reused."))).toBe("SUP-004");
    expect(rule(doc("We use Redis to cache sessions."))).toBe("SUP-004");
    expect(rule(doc("Please use [kutt.to](https://kutt.to)."))).toBe("SUP-004");
    expect(rule(doc("The prefix to use for branches (defaults to 'claude/')."))).toBe("SUP-004");
    expect(rule(doc("Use the cache for a long time to come."))).toBe("SUP-004");
  });

  it("SUP-004's own directives are not directive language for REC-007 or the prompts", () => {
    expect(hasDirective("Keep such commands self-contained.")).toBe(false);
    expect(hasDirective("use npm to install them")).toBe(false);
    expect(DIRECTIVE_WORDS).not.toContain("keep");
  });

  it("SUP-004 does not apply to descriptive findings", () => {
    expect(rule(finding("Handlers return JSON.", [ev("return json(body);")]))).toBe(null);
  });
});

describe("support check order (IMPL §3.2.3, §3.5)", () => {
  it("needs the evidence of the finding's accepted citations", () => {
    expect(() =>
      checkSupport({ statement: "Handlers return JSON.", mode: "descriptive" }, context),
    ).toThrow();
  });

  it("reports SUP-001 before any other rule", () => {
    expect(rule(finding("All 5 handlers use `httpGet`.", [ev("x")], "prescriptive"))).toBe(
      "SUP-001",
    );
  });

  it("rejects the item through the pipeline after its citations' events", () => {
    const schema = z.strictObject({
      findings: z.array(
        z.strictObject({
          key: z.string(),
          statement: z.string(),
          mode: z.enum(["descriptive", "prescriptive"]),
          excerpt: z.string(),
        }),
      ),
    });
    type Item = SupportedFinding & { key: string; citations: readonly Citation[] };
    type Context = SupportContext & { readonly items: ReadonlyMap<string, CitableItem> };
    const call: CallValidator<z.infer<typeof schema>, Context, { findings: Item }> = {
      schema,
      order: ["findings"],
      collections: {
        findings: {
          items: (response) =>
            response.findings.map((f) => ({
              key: f.key,
              statement: f.statement,
              mode: f.mode,
              citations: [],
              evidence: [ev(f.excerpt)],
            })),
          key: (item) => ({ kind: "local", key: item.key }),
          checks: [(item) => accept(item), supportCheck()],
        },
      },
      crossItem: [],
    };
    const result = validateResponse(
      call,
      JSON.stringify({
        findings: [
          { key: "f1", statement: "Most files are small.", mode: "descriptive", excerpt: "x" },
          { key: "f2", statement: "Files are small.", mode: "descriptive", excerpt: "x" },
        ],
      }),
      { ...context, items: new Map() },
    );
    expect(result.events).toEqual([
      {
        itemKey: "f1",
        stage: "item",
        rule: "SUP-002",
        outcome: "rejected",
        detail: 'counted quantity "most"',
      },
    ]);
    expect(result.status === "validated" && result.accepted.findings.map((f) => f.key)).toEqual([
      "f2",
    ]);
  });
});

describe("SUP-005 conflicts need distinct sources", () => {
  it("SUP-005 counts distinct file paths, not items", () => {
    expect(hasDistinctSources([["src/a.ts"], ["src/a.ts"]])).toBe(false);
    expect(hasDistinctSources([["src/a.ts", "src/a.ts"], []])).toBe(false);
    expect(hasDistinctSources([["src/a.ts"], ["docs/a.md"]])).toBe(true);
  });

  it("SUP-005 needs every member to cite a file that not every other member cites", () => {
    expect(hasDistinctSources([["src/a.ts", "docs/a.md"], ["src/a.ts"]])).toBe(false);
    expect(
      hasDistinctSources([
        ["src/a.ts", "docs/a.md"],
        ["docs/a.md", "src/a.ts"],
      ]),
    ).toBe(false);
    expect(hasDistinctSources([["src/a.ts", "docs/a.md"], ["src/b.ts"]])).toBe(true);
    expect(hasDistinctSources([["a.md"], ["a.md", "b.md"], ["b.md"]])).toBe(true);
    expect(hasDistinctSources([["a.md"], ["b.md"], []])).toBe(false);
    expect(hasDistinctSources([["a.md", "b.md"]])).toBe(false);
  });

  it("SUP-005 rejects a conflict whose findings cite one file, as a cross-item check", () => {
    type Finding = { key: string; paths: string[] };
    type Conflict = { key: string; findings: string[] };
    type Accepted = { findings: Finding; conflicts: Conflict };
    const check = distinctSourcesCheck<Accepted, SupportContext, "conflicts">({
      collection: "conflicts",
      memberPaths: (conflict, surviving) =>
        conflict.findings.map(
          (key) => surviving.findings.find((f) => f.key === key)?.value.paths ?? [],
        ),
    });
    const surviving: AcceptedItems<Accepted> = {
      findings: [
        {
          key: "f1",
          index: 0,
          value: { key: "f1", paths: ["src/a.ts"] },
          corrected: false,
          relabelled: false,
        },
        {
          key: "f2",
          index: 1,
          value: { key: "f2", paths: ["src/a.ts"] },
          corrected: false,
          relabelled: false,
        },
        {
          key: "f3",
          index: 2,
          value: { key: "f3", paths: ["docs/a.md"] },
          corrected: false,
          relabelled: false,
        },
      ],
      conflicts: [
        {
          key: "c1",
          index: 0,
          value: { key: "c1", findings: ["f1", "f2"] },
          corrected: false,
          relabelled: false,
        },
        {
          key: "c2",
          index: 1,
          value: { key: "c2", findings: ["f1", "f3"] },
          corrected: false,
          relabelled: false,
        },
      ],
    };
    expect(check(surviving, context)).toEqual([
      {
        collection: "conflicts",
        index: 0,
        rule: "SUP-005",
        detail: "a member finding cites no file that not every other member cites",
      },
    ]);
  });
});

describe("word lists (IMPL §3.2.3)", () => {
  // Any change to a list changes what is accepted, so it must increase validatorVersion (§3.5).
  it("pins the versioned lists", () => {
    expect({
      version: VALIDATOR_VERSION,
      directive: DIRECTIVE_WORDS,
      universal: UNIVERSAL_WORDS,
      numbers: NUMBER_WORDS,
      quantities: QUANTITY_WORDS,
      periodUnits: PERIOD_UNITS,
      listPrepositions: LIST_PREPOSITIONS,
      sup004Directives: [...SUP004_DIRECTIVE_WORDS, USE_TO_PHRASE],
    }).toEqual({
      sup004Directives: ["keep", "use … to"],
      listPrepositions: ["on"],
      version: "validate/0.32.0",
      periodUnits: [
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
      ],
      directive: ["must", "should", "always", "never", "do not", "don't", "required", "prefer"],
      universal: ["all", "every", "always", "never", "none", "only"],
      numbers: [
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
      ],
      quantities: [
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
      ],
    });
  });
});

describe("SUP-R01 anchoring correction (IMPL §3.2.3)", () => {
  const CLIENT = [
    'import { log } from "./log";',
    "",
    "export async function getJson(url: string) {",
    "  const res = await fetch(url);",
    "  return res.json();",
    "}",
  ];
  const item = (path: string, lines: readonly string[], first = 1): CitableItem => ({
    path,
    snapshotHash: "sha256:1111",
    currentHash: "sha256:1111",
    basis: "code_observation",
    totalLines: lines.length + first - 1,
    sent: [{ first, lines }],
  });
  const items = new Map<string, CitableItem>([
    ["T5-001", item("src/client.ts", CLIENT)],
    ["T5-002", item("src/server.ts", ['import { createServer } from "node:http";'])],
    ["E-1", item("src/client.ts", CLIENT.slice(2, 5), 3)],
  ]);
  type Cited = SupportedFinding & { readonly citations: readonly Citation[] };
  const cite = (alias: string, line: number): { citation: Citation; evidence: Evidence } => {
    const found = items.get(alias) as CitableItem;
    const run = found.sent[0] as { first: number; lines: readonly string[] };
    const text = run.lines[line - run.first] ?? "";
    return {
      citation: { item: alias, lines: `${line}-${line}`, quote: text },
      evidence: {
        ...ev(text, "code_observation", found.path),
        lineStart: line,
        lineEnd: line,
      },
    };
  };
  const cited = (statement: string, ...cites: { citation: Citation; evidence: Evidence }[]) => ({
    statement,
    mode: "descriptive" as const,
    citations: cites.map((c) => c.citation),
    evidence: cites.map((c) => c.evidence),
  });
  const run = (value: Cited) =>
    supportCheck<Cited, SupportContext & { items: ReadonlyMap<string, CitableItem> }>()(
      value,
      { ...context, items },
      { localKeys: new Set() },
    );

  it("SUP-R01 adds a citation of each token's only occurrence, after the finding's own", () => {
    const value = cited("The client's `getJson` returns `res.json()`.", cite("T5-001", 4));
    const result = run(value);
    expect(result.kind).toBe("accept");
    if (result.kind !== "accept") return;
    expect(result.value.statement).toBe(value.statement);
    expect(result.value.citations).toEqual([
      value.citations[0],
      { item: "T5-001", lines: "3-3", quote: CLIENT[2] },
      { item: "T5-001", lines: "5-5", quote: CLIENT[4] },
    ]);
    expect(result.value.evidence?.map((e) => [e.lineStart, e.lineEnd, e.excerpt])).toEqual([
      [4, 4, CLIENT[3]],
      [3, 3, CLIENT[2]],
      [5, 5, CLIENT[4]],
    ]);
    expect(result.events).toEqual([
      {
        rule: "SUP-R01",
        outcome: "corrected",
        detail: "added a citation of each unanchored token's only occurrence in a cited item",
        original: {
          originalCitations: [{ item: "T5-001", lines: "4-4" }],
          correctedCitations: [
            { item: "T5-001", lines: "4-4" },
            { item: "T5-001", lines: "3-3" },
            { item: "T5-001", lines: "5-5" },
          ],
        },
      },
    ]);
  });

  it("SUP-R01 adds one citation for two tokens on one line", () => {
    const result = run(cited("It uses `await` with `fetch`.", cite("T5-001", 5)));
    expect(result.kind === "accept" && result.value.citations.map((c) => c.lines)).toEqual([
      "5-5",
      "4-4",
    ]);
  });

  it("SUP-R01 counts a line sent in two cited items once, and names the first cited", () => {
    const result = run(cited("It returns `res.json()`.", cite("E-1", 3), cite("T5-001", 4)));
    expect(result.kind === "accept" && result.value.citations.at(-1)).toEqual({
      item: "E-1",
      lines: "5-5",
      quote: CLIENT[4],
    });
  });

  it("SUP-R01 corrects nothing when a token occurs twice: SUP-001 rejects as before", () => {
    const result = run(cited("The result is kept in `res`.", cite("T5-001", 3)));
    expect(result).toMatchObject({ kind: "reject", rule: "SUP-001" });
    expect(result.events).toEqual([]);
  });

  it("SUP-R01 doesn't look in an item the finding doesn't cite", () => {
    const result = run(cited("The client is served by `createServer`.", cite("T5-001", 4)));
    expect(result).toMatchObject({ kind: "reject", rule: "SUP-001" });
  });

  it("SUP-R01 adds nothing unless every unanchored token occurs exactly once", () => {
    const result = run(cited("`getJson` calls `fetchJson`.", cite("T5-001", 4)));
    expect(result).toMatchObject({ kind: "reject", rule: "SUP-001" });
    expect(result.events).toEqual([]);
  });

  it("SUP-R01 adds nothing for a token that names a cited item, though it occurs once there", () => {
    // `client.ts` is the cited item's file name; SUP-001 accepts it before SUP-R01 looks.
    const lines = ["// client.ts: the HTTP client", "export const get = 1;"];
    const own = new Map([["T5-003", item("src/client.ts", lines)]]);
    const result = supportCheck<
      Cited,
      SupportContext & { items: ReadonlyMap<string, CitableItem> }
    >()(
      {
        statement: "`client.ts` exports `get`.",
        mode: "descriptive",
        citations: [{ item: "T5-003", lines: "2-2", quote: lines[1] as string }],
        evidence: [
          {
            ...ev(lines[1] as string, "code_observation", "src/client.ts"),
            lineStart: 2,
            lineEnd: 2,
          },
        ],
      },
      { ...context, items: own },
      { localKeys: new Set() },
    );
    expect(result).toEqual({ kind: "accept", value: expect.anything(), events: [] });
  });

  it("SUP-R01 leaves a finding whose tokens are anchored alone", () => {
    const result = run(cited("It calls `fetch(url)`; see README.md.", cite("T5-001", 4)));
    expect(result).toEqual({ kind: "accept", value: expect.anything(), events: [] });
  });

  it("SUP-R01 adds citations in the order the tokens appear in the statement", () => {
    // `json` also occurs inside the prose before `getJson`; its place as a token is later.
    const result = run(cited("The json from `getJson` is `json`.", cite("T5-001", 4)));
    expect(result.kind === "accept" && result.value.citations.map((c) => c.lines)).toEqual([
      "4-4",
      "3-3",
      "5-5",
    ]);
  });

  it("SUP-R01 counts overlapping occurrences, so a token found twice that way is rejected", () => {
    const lines = ["const tag = 'aaa';", "export { tag };"];
    const own = new Map([["T5-003", item("src/tag.ts", lines)]]);
    const result = supportCheck<
      Cited,
      SupportContext & { items: ReadonlyMap<string, CitableItem> }
    >()(
      {
        statement: "The tag is built from `aa`.",
        mode: "descriptive",
        citations: [{ item: "T5-003", lines: "2-2", quote: lines[1] as string }],
        evidence: [
          { ...ev(lines[1] as string, "code_observation", "src/tag.ts"), lineStart: 2, lineEnd: 2 },
        ],
      },
      { ...context, items: own },
      { localKeys: new Set() },
    );
    expect(result).toMatchObject({ kind: "reject", rule: "SUP-001" });
  });

  it("SUP-R01 corrects a bare path-like token too", () => {
    const lines = ["import cfg from './config.json';", "export default cfg;"];
    const own = new Map([["T5-003", item("src/load.ts", lines)]]);
    const result = supportCheck<
      Cited,
      SupportContext & { items: ReadonlyMap<string, CitableItem> }
    >()(
      {
        statement: "It loads ./config.json at start.",
        mode: "descriptive",
        citations: [{ item: "T5-003", lines: "2-2", quote: lines[1] as string }],
        evidence: [
          {
            ...ev(lines[1] as string, "code_observation", "src/load.ts"),
            lineStart: 2,
            lineEnd: 2,
          },
        ],
      },
      { ...context, items: own },
      { localKeys: new Set() },
    );
    expect(result.kind === "accept" && result.value.citations.map((c) => c.lines)).toEqual([
      "2-2",
      "1-1",
    ]);
  });

  it("SUP-R01 is recorded even when a later support rule rejects the finding", () => {
    const result = run(cited("`getJson` is called 3 times.", cite("T5-001", 4)));
    expect(result).toMatchObject({ kind: "reject", rule: "SUP-002" });
    expect(result.events.map((e) => e.rule)).toEqual(["SUP-R01"]);
  });

  const ownItem = (path: string, lines: readonly string[], basis: Basis): CitableItem => ({
    ...item(path, lines),
    basis,
  });
  const checkWith = (
    found: CitableItem,
    alias: string,
    statement: string,
    line: number,
    mode: "descriptive" | "prescriptive",
  ) => {
    const run0 = found.sent[0] as { first: number; lines: readonly string[] };
    const text = run0.lines[line - 1] as string;
    return supportCheck<Cited, SupportContext & { items: ReadonlyMap<string, CitableItem> }>()(
      {
        statement,
        mode,
        citations: [{ item: alias, lines: `${line}-${line}`, quote: text }],
        evidence: [{ ...ev(text, found.basis, found.path), lineStart: line, lineEnd: line }],
      },
      { ...context, items: new Map([[alias, found]]) },
      { localKeys: new Set() },
    );
  };

  it("SUP-004 judges only the model's own citations: an added line's directive doesn't count", () => {
    const guide = ownItem(
      "docs/guide.md",
      ["## Packages", "The repository is a workspace.", "You must use `pnpm` for every install."],
      "documentation",
    );
    const result = checkWith(guide, "T2-001", "Installs go through `pnpm`.", 2, "prescriptive");
    expect(result).toMatchObject({ kind: "reject", rule: "SUP-004" });
    expect(result.events.map((e) => e.rule)).toEqual(["SUP-R01"]);
    // With the directive line cited by the model itself, it passes.
    expect(checkWith(guide, "T2-001", "Installs go through `pnpm`.", 3, "prescriptive").kind).toBe(
      "accept",
    );
  });

  it("SUP-003 judges only the model's own citations: an added line can't supply a quoted phrase", () => {
    const code = ownItem(
      "src/retry.ts",
      ["export const retries = 3;", "// withRetry says that all calls retry once"],
      "code_observation",
    );
    const statement = "For `withRetry`, the comment says that all calls retry once.";
    const result = checkWith(code, "T5-003", statement, 1, "descriptive");
    expect(result).toMatchObject({ kind: "reject", rule: "SUP-003" });
    expect(result.events.map((e) => e.rule)).toEqual(["SUP-R01"]);
    expect(checkWith(code, "T5-003", statement, 2, "descriptive").kind).toBe("accept");
  });

  it("SUP-R01 never matches a token holding a line break", () => {
    const result = run(cited("It holds `fetch(url);\n  return`.", cite("T5-001", 3)));
    expect(result).toMatchObject({ kind: "reject", rule: "SUP-001" });
  });

  it("SUP-002 sees the added evidence", () => {
    const lines = ["const limit = 42;", "const timeout = limit * 2;"];
    const own = new Map([["T5-003", item("src/limits.ts", lines)]]);
    const value: Cited = {
      statement: "The `limit` is 42.",
      mode: "descriptive",
      citations: [{ item: "T5-003", lines: "2-2", quote: lines[1] as string }],
      evidence: [
        {
          ...ev(lines[1] as string, "code_observation", "src/limits.ts"),
          lineStart: 2,
          lineEnd: 2,
        },
      ],
    };
    const result = supportCheck<
      Cited,
      SupportContext & { items: ReadonlyMap<string, CitableItem> }
    >()(value, { ...context, items: own }, { localKeys: new Set() });
    expect(result.kind).toBe("reject");
    const anchored = { ...value, statement: "`const limit` is 42." };
    expect(
      supportCheck<Cited, SupportContext & { items: ReadonlyMap<string, CitableItem> }>()(
        anchored,
        { ...context, items: own },
        { localKeys: new Set() },
      ).kind,
    ).toBe("accept");
  });
});
