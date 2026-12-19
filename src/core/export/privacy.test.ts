import { describe, expect, it } from "vitest";
import { SECRET_FIXTURES } from "../../../test/support/secret-fixtures.js";
import { scanText } from "../context/secrets.js";
import { checkExport, type Forbidden, nameIn, refusalText } from "./privacy.js";

// The export's checks before anything is written (IMPL §4.10): the secret scan, then the
// privacy check of the local machine's paths, names, email and key.

const encode = (text: string) => new TextEncoder().encode(text);
const files = (entries: Record<string, string>) =>
  new Map(Object.entries(entries).map(([path, text]) => [path, encode(text)]));

const FORBIDDEN: readonly Forbidden[] = [
  { kind: "repository root", value: "/work/acme-repo" },
  { kind: "storage directory", value: "/var/aea-store" },
  { kind: "home directory", value: "/home/maria" },
  { kind: "API key", value: "key-for-the-test-0123456789" },
  { kind: "git email", value: "maria.k@example.invalid" },
  { kind: "host name", value: "maria-laptop" },
  { kind: "user name", value: "mariak" },
];

describe("the privacy check (IMPL §4.10)", () => {
  it.each([
    ["repository root", "cwd was /work/acme-repo/src"],
    ["storage directory", "stored in /var/aea-store/sessions"],
    ["home directory", "see /home/maria/.config"],
    ["API key", "the key was key-for-the-test-0123456789 here"],
    ["git email", "Author: maria.k@example.invalid"],
    ["host name", "built on maria-laptop.local"],
    ["user name", "owner mariak"],
  ] as const)(
    "refuses a file holding the %s, naming the file and the kind, never the value",
    (kind, text) => {
      const refusal = checkExport(files({ "a.json": "{}", "b.json": text }), FORBIDDEN);
      expect(refusal).toEqual({ path: "b.json", reason: "privacy", kind });
      const value = FORBIDDEN.find((f) => f.kind === kind)?.value as string;
      expect(refusalText(refusal as NonNullable<typeof refusal>)).not.toContain(value);
      expect(refusalText(refusal as NonNullable<typeof refusal>)).toBe(
        `b.json contains the ${kind}`,
      );
    },
  );

  it("passes files that hold none of the values", () => {
    expect(checkExport(files({ "a.json": "npm run dev", "b.md": "/home/other" }), FORBIDDEN)).toBe(
      undefined,
    );
  });

  it("matches paths, the key and the email exactly, case included", () => {
    expect(checkExport(files({ a: "/WORK/ACME-REPO" }), FORBIDDEN)).toBeUndefined();
    expect(checkExport(files({ a: "Maria.K@example.invalid" }), FORBIDDEN)).toBeUndefined();
  });

  it("skips an empty or missing value", () => {
    const empty: Forbidden[] = [
      { kind: "git email", value: "" },
      { kind: "API key", value: undefined },
    ];
    expect(checkExport(files({ a: "anything" }), empty)).toBeUndefined();
  });

  it("reports the first file in bytewise path order", () => {
    const refusal = checkExport(files({ "b.json": "mariak", "B.json": "mariak" }), FORBIDDEN);
    expect(refusal?.path).toBe("B.json");
  });

  it("never checks a host name of localhost", () => {
    const local: Forbidden[] = [{ kind: "host name", value: "localhost" }];
    expect(checkExport(files({ a: "postgres://u@localhost:5432/db" }), local)).toBeUndefined();
  });

  it("runs the secret scan first, naming the file and the rule, never the text", () => {
    const fixture = SECRET_FIXTURES.find((f) => f.rule === "private-key");
    const secret = fixture?.matches[0] as string;
    const refusal = checkExport(
      files({ "0001-analyse.request.json": secret, z: "mariak" }),
      FORBIDDEN,
    );
    expect(refusal).toEqual({
      path: "0001-analyse.request.json",
      reason: "secret",
      rule: "private-key",
    });
    const text = refusalText(refusal as NonNullable<typeof refusal>);
    expect(text).toBe("0001-analyse.request.json matches the secret scan (rule private-key)");
    expect(text).not.toContain(secret);
  });
});

describe("paths, host names and JSON (IMPL §4.10)", () => {
  it("matches a path only up to a path boundary", () => {
    const home: Forbidden[] = [{ kind: "home directory", value: "/Users/dev" }];
    expect(checkExport(files({ a: "/Users/devon/x" }), home)).toBeUndefined();
    expect(checkExport(files({ a: "/Users/dev.backup" }), home)).toBeUndefined();
    for (const text of ["/Users/dev", "/Users/dev/x", '"/Users/dev"', "at /Users/dev: here"])
      expect(checkExport(files({ a: text }), home), text).toMatchObject({ kind: "home directory" });
  });

  it("doesn't check a path of one segment, such as a home of /root", () => {
    const root: Forbidden[] = [{ kind: "home directory", value: "/root" }];
    expect(checkExport(files({ a: "RUN --mount=type=cache,target=/root/.npm" }), root)).toBe(
      undefined,
    );
  });

  it("checks a host name with and without a trailing .local", () => {
    const host: Forbidden[] = [{ kind: "host name", value: "Maria-MacBook-Pro.local" }];
    expect(checkExport(files({ a: "maria@Maria-MacBook-Pro ~ %" }), host)).toMatchObject({
      kind: "host name",
    });
    expect(checkExport(files({ a: "on Maria-MacBook-Pro.local" }), host)).toMatchObject({
      kind: "host name",
    });
  });

  it("scans a JSON file's decoded strings, so an escape can't hide a secret", () => {
    // Fixtures whose match JSON's escaped quotes break, as in a retained request.
    const hidden = SECRET_FIXTURES.flatMap((f) => f.matches).filter(
      (m) => scanText(JSON.stringify({ text: m })) === undefined,
    );
    expect(hidden.length).toBeGreaterThan(0);
    for (const match of hidden) {
      const json = JSON.stringify({ text: match });
      expect(checkExport(files({ "0001-analyse.request.json": json }), []), match).toMatchObject({
        reason: "secret",
      });
      // Outside a JSON file, the text is scanned as it stands.
      expect(checkExport(files({ "review.md": json }), [])).toBeUndefined();
    }
  });
});

describe("the name rule (IMPL §4.10)", () => {
  it("matches a name of 5 or more characters only standing alone", () => {
    expect(nameIn("owner mariak.", "mariak")).toBe(true);
    expect(nameIn("mariak", "mariak")).toBe(true);
    expect(nameIn("maria-laptop.local", "maria-laptop")).toBe(true);
    expect(nameIn("mariakis", "mariak")).toBe(false);
    expect(nameIn("x_mariak", "mariak")).toBe(false);
    expect(nameIn("2mariak", "mariak")).toBe(false);
    expect(nameIn("MARIAK", "mariak")).toBe(false);
  });

  it("matches a short name only in a home path or next to @", () => {
    for (const text of ["npm run dev", "devDependencies", "a dev server", "/dev/null", "src/dev/x"])
      expect(nameIn(text, "dev"), text).toBe(false);
    for (const text of [
      "/home/dev/x",
      "/Users/dev",
      "C:\\Users\\dev\\x",
      '"C:\\\\Users\\\\dev\\\\x"',
      "~dev/.ssh",
      "dev@example.invalid",
      "ssh me@dev",
    ])
      expect(nameIn(text, "dev"), text).toBe(true);
    expect(nameIn("/home/devon", "dev")).toBe(false);
  });

  it("doesn't take a package version for an address", () => {
    for (const text of [
      "uses: actions/setup-node@v6",
      "npm i node@20",
      "pkg/node@latest-x",
      "a.node@b",
    ])
      expect(nameIn(text, "node"), text).toBe(false);
    for (const text of ["node@buildhost", "ssh node@10.0.0.1x", '"node@host"', "(node@host)"])
      expect(nameIn(text, "node"), text).toBe(!text.startsWith("ssh node@1"));
  });

  it("treats a common account name like a short one", () => {
    expect(nameIn("the runner starts the job", "runner")).toBe(false);
    expect(nameIn("path_to_bun: /home/runner/.bun/bin/bun", "runner")).toBe(true);
    expect(nameIn("an ubuntu image", "ubuntu")).toBe(false);
    expect(nameIn("ubuntu@ip-10-0-0-1", "ubuntu")).toBe(true);
  });

  it("treats a name with characters regular expressions use as plain text", () => {
    expect(nameIn("owner a.b+c", "a.b+c")).toBe(true);
    expect(nameIn("owner aXb+c", "a.b+c")).toBe(false);
  });
});
