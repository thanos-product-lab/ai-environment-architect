# Evaluation hand-off: v0.1.0 and v0.1.1

Draft, 19 December 2026. For the evaluation maintainer.

## What v0.1.0 and v0.1.1 are

Two tags of this repository. `v0.1.0` is commit `193a012`; `v0.1.1` is the later commit that adds this line. Both are a command-line tool, `aea`, that inspects one local repository and proposes changes to its root `CLAUDE.md`, writing only the exact file the developer approves by hash. It was released before the evaluation ran. The settings it freezes (model, effort, API version, prompts and schemas with their hashes, validator, detector and context-selection versions, price table and default limits) are in [V0.1.0_FREEZE.md](V0.1.0_FREEZE.md). The [release notes](RELEASE_NOTES_v0.1.0.md) summarise it.

- **The frozen settings are identical in both versions.** v0.1.1 only changes what the CLI displays: it shows what the checks rejected (IMPL §2.16). It sends the same requests and checks responses the same way.
- **New sessions should use v0.1.1.**
- **A session made with either version passes the freeze check.** Its `productVersion` reads `0.1.0` or `0.1.1`.

## Running a session and exporting it

Build from the `v0.1.1` tag as the README's quick start describes, set `ANTHROPIC_API_KEY` for one terminal, then:

```sh
aea start <repo> --max-cost-usd 5
aea continue --session <id>
aea answer --session <id>
aea recommend --session <id>
aea review --session <id>
aea apply --session <id> --approve sha256:<hash>
aea export --session <id> --out <dir>
```

Each command prints the next one. Answer and review on a terminal: a step answered from a file (`--answers`, `--selections`) records the developer's effort as unknown. `aea export` needs no key and sends nothing.

## What an export holds

- `session.json`: every record of the session, with the local path replaced by the repository's name. Failed items, superseded decisions, every model call's usage and cost, the effort intervals, and unknown values with their reasons are all in it.
- Each request sent to the model and each response, byte for byte, named `<seq>-<call>.request.json` and `.response.json`.
- The content files: the original `CLAUDE.md` and each proposed file, by hash.
- `review.md`, the review document, when there is one.
- `manifest.json`: each call's versions and hashes, and the session's generation settings.

The export holds repository content, so share it only as the repository's owner allows. Nothing is written if any file matches the secret scan, or holds the local machine's paths, user or host name, git email or API key.

The export mapped section by section to the Evaluation Requirements (`export.json`, DM §14 and IMPL §4.10.1) is **not built**: it is deferred past v0.1.0. Read `session.json` instead, which holds every record that mapping would draw on.

## Checking that a session was made with v0.1.0 or v0.1.1

Compare the export's `manifest.json` with the tables in [V0.1.0_FREEZE.md](V0.1.0_FREEZE.md), using the command in its "How to check a build" section. Each call's prompt, schema, validator, detector, API version and price table must match, and `productVersion` should be `0.1.0` or `0.1.1`. To check the build itself, check out the tag the session's version names, run `corepack pnpm check`, and compare the prompt and schema file hashes.

## Known limitations most likely to affect the evaluation

- **True findings are dropped.** The validator rejects what it can't confirm. On kutt, `SUP-001` rejected 21% of the items proposed in the first two calls (26% in the first run, counted the same way), against a target of 10%. Recommendations that would have rested on those findings are missing, not wrong.
- **Revising or removing an existing block has never run live.** The one live run on a repository with a `CLAUDE.md` (claude-code-action) proposed only additions, so its behaviour on existing guidance that needs correcting is untested live.
- **Coverage limits.** The checks are path, command and citation checks. Commands are found in manifests and documentation, never run. Semantic schema or architecture changes need deeper analysis than these checks give (Evaluation Requirements §3, "Maintenance").
- **It was tested narrowly:** four live runs on three repositories, with one model and one effort setting. The cost ($1.14) and the developer's time (about 4 minutes) come from one run on kutt.

The full list is in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## What is deliberately not frozen

- **Per-session choices:** `--model`, `--effort` and `--max-cost-usd` at `start`. The session records what was used, so check the manifest's `generation`.
- **The model's output.** The same input can give different findings, questions and recommendations. Each call records the model the API returned (`returnedModel`) as well as the one requested.
- **The developer's answers and decisions,** and so the final file.
- **The repository:** its commit and content, which the snapshot records with hashes and the git state.
- **What the API bills.** Cost is computed from the frozen price table (`prices/1.0.0`), which may differ from the actual invoice.
- **The provisional settings** listed in KNOWN_LIMITATIONS, such as `reservedOutputTokens` and the context caps. They are frozen at their v0.1.0 values but not calibrated.
- **The Node patch version.** `.node-version` pins 24.21.0, which the tests ran on; `package.json` accepts Node 24 or later.
