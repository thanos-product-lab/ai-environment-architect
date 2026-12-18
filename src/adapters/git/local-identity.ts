import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import { hostname, userInfo } from "node:os";

// What would identify this machine in an export (IMPL §4.10): its host name, the user's name and
// git's `user.email`. Read only for the export's privacy check; none of it is recorded.
//
// Unlike the repository reader (`git-reader.ts`), this reads the developer's own git
// configuration, global included, because that is where `user.email` usually is. It runs
// `git config --get` only, which writes nothing.

export interface LocalIdentity {
  readonly hostname: string;
  readonly username: string;
  /** Git's `user.email`, if set. */
  readonly gitEmail: string | undefined;
}

/** The identity, with git asked in `root` when it is a directory, so a repository's own setting counts. */
export async function readLocalIdentity(root: string, home: string): Promise<LocalIdentity> {
  return {
    hostname: hostname(),
    username: osUsername(),
    gitEmail: await gitEmail((await isDirectory(root)) ? root : home),
  };
}

function osUsername(): string {
  try {
    return userInfo().username;
  } catch {
    // No user entry for this process's ID, as in some containers: there is no name to leak.
    return "";
  }
}

/** `git config --get user.email` in `cwd`; undefined when unset or git is missing. */
export function gitEmail(cwd: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile(
      "git",
      ["config", "--get", "user.email"],
      { cwd, encoding: "utf8", env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } },
      (error, stdout) => {
        const value = error === null ? stdout.trim() : "";
        resolve(value === "" ? undefined : value);
      },
    );
  });
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}
