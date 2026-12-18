import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { gitEmail, readLocalIdentity } from "./local-identity.js";

// The values the export's privacy check refuses (IMPL §4.10), read from this machine.

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function repoWithEmail(email: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "aea-identity-")));
  made.push(dir);
  execFileSync("git", ["init", "-q", dir]);
  execFileSync("git", ["-C", dir, "config", "user.email", email]);
  return dir;
}

describe("the local identity (IMPL §4.10)", () => {
  it("reads git's user.email in the repository, where its own setting counts", async () => {
    const dir = repoWithEmail("repo-owner@example.invalid");
    expect(await gitEmail(dir)).toBe("repo-owner@example.invalid");
    expect((await readLocalIdentity(dir, dir)).gitEmail).toBe("repo-owner@example.invalid");
  });

  it("asks git in the home directory when the root is gone", async () => {
    const home = repoWithEmail("home-owner@example.invalid");
    expect((await readLocalIdentity(join(home, "missing"), home)).gitEmail).toBe(
      "home-owner@example.invalid",
    );
  });

  it("gives the host name, and a user name", async () => {
    const dir = repoWithEmail("x@example.invalid");
    const identity = await readLocalIdentity(dir, dir);
    expect(identity.hostname).toBe(hostname());
    expect(typeof identity.username).toBe("string");
  });
});
