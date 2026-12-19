# Known limitations of v0.1.0

v0.1.1 only changes what's displayed, so this list applies to both.

Everything already recorded elsewhere about what v0.1.0 gets wrong, doesn't check, doesn't have, or hasn't measured. Each entry links to the record it comes from. Abbreviations: IMPL is the [Implementation Specification](architecture/IMPLEMENTATION_SPEC.md), LIVE_RUNS the [live-run log](LIVE_RUNS.md).

## What it can get wrong

- **True findings get dropped because they name code their cited lines don't contain (`SUP-001`).** The check rejects a finding when a piece of inline code in it isn't in the lines it points to. On kutt, it rejected 26% of the items proposed in calls 1–2 in round 1 (11 of 42, under the round 1 checks) and 21% in round 2 (10 of 48), against a target of 10%. The v0.1.1 demo run measured the same 21% (9 of 43). Of round 2's 10, 3 named something real from outside the cited lines. The other 7 wrote a placeholder, a glob or a made-up path as if it were code, and those were rightly rejected. ([LIVE_RUNS, round 2 result](LIVE_RUNS.md#round-2-result))
- **Some correct sentences are rejected as sweeping claims (`SUP-003`).** Round 1 fixed every wrong rejection in the earlier runs, but round 2's kutt run had three new ones: analyse `f6` ("for migrations only") and `f21`, and expansion `f6` ("when none is given"). ([LIVE_RUNS, kutt round 2 observations](LIVE_RUNS.md#ses_9cb95aa2-b69c-423d-a846-20b7a535208b--2026-12-17--kutt-round2))
- **Plain-text product names like "Node.js" are read as file names, and the suggestion is rejected (`REF-001`).** It happened in three kutt runs: round 1, round 2 and the demo. ([LIVE_RUNS, demo run](LIVE_RUNS.md#ses_93aa35d7-e735-4b2a-afb8-eecbd6d769da--2026-12-19--kutt--demo-run-v011); [LIVE_RUNS, kutt round 2 observations](LIVE_RUNS.md#ses_9cb95aa2-b69c-423d-a846-20b7a535208b--2026-12-17--kutt-round2); [IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **A path in a suggestion has to appear in the quoted evidence, not just in the finding's wording (`REF-004`).** A suggestion naming `server/views` was rejected (kutt `r6`): the finding's statement and the file tree had it, but the quoted lines didn't. ([LIVE_RUNS, kutt round 2 observations](LIVE_RUNS.md#ses_9cb95aa2-b69c-423d-a846-20b7a535208b--2026-12-17--kutt-round2))
- **Commands found only in CI workflows, Dockerfiles or Makefile recipes are rejected (`REF-003`),** unless a manifest also lists them. Those files count as code someone wrote, not as documentation. I chose to reject in this case rather than let them through. ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **The code that spots paths and commands in text misses some and over-reads others.** For example, it misses a command in a code block that doesn't start with a runner (`cd src && npm test`) or that wraps onto the next line, and it reads a lowercase file name used as a word ("write a makefile") as a path. When it misses something, that thing goes unchecked rather than rejected. ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **Code names are matched as part of longer text (`SUP-001`),** so `./format.ts` counts as found in a quote that holds `../format.ts`. ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **Some instructions aren't recognised as instructions (`REC-007`):** a checklist item (`- [ ] Run the tests`), and text hidden by a stray backtick. ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **The justfile reader works line by line.** A `name:` inside a multi-line string looks like a recipe, and the word `private` anywhere in an attribute hides a public recipe. ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **The export's privacy check only looks for details of this machine:** the repository folder, the storage and home folders, the API key, your git email, and your host and user names. A host or user name shorter than 5 characters, or a common account name, is only caught in a home path, an address or after `@`. A one-part home folder such as `/root` isn't checked. The key is only checked while it's set, and the README tells you to unset it after a session. Other people's names and addresses in the repository are exported as they are. ([IMPL §4.10](architecture/IMPLEMENTATION_SPEC.md#410-export))
- **An export always includes repository content,** including the excerpts sent to the model. There's no option to leave them out. ([IMPL §4.10](architecture/IMPLEMENTATION_SPEC.md#410-export))
- **A session can't be exported if its records still hold text that matched the secret scan.** The export refuses the whole thing rather than leaving that text out. ([IMPL §4.10](architecture/IMPLEMENTATION_SPEC.md#410-export))
- **On macOS, `aea` is also a built-in command.** macOS ships `/usr/bin/aea` (Apple Encrypted Archive). Unless an alias or shell function called `aea` points at this tool, or you run `node <clone>/dist/cli/main.js`, typing `aea` runs Apple's tool instead. The command keeps its name in v0.1.x. ([README, Try it](../README.md#try-it))
- **The secret scan only catches known patterns.** It can't catch every secret, and the selected files are sent to the model provider. ([IMPL §1.7](architecture/IMPLEMENTATION_SPEC.md#17-secret-scan); [ADR 0001](decisions/0001-standalone-typescript-cli.md))

## What it doesn't check

- **A `run: |` block that starts above the cited lines** is invisible to the check for sweeping claims, which only sees the cited lines (`SUP-003`). ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **"This file never imports X" can't be said.** A claim that something is missing from inside one file has no form that passes, and needs a new kind of evidence (ofetch's `ufo`, kutt's `f20`). ([MILESTONES, M8](MILESTONES.md#m8--export-and-first-slice-release))
- **A claim spread over several citations** isn't checked file by file (ofetch `f5`, claude-code-action `f4`). ([MILESTONES, M8](MILESTONES.md#m8--export-and-first-slice-release))
- **A plain-prose part of a claim that no cited line supports** isn't checked (claude-code-action `f20`). ([MILESTONES, M8](MILESTONES.md#m8--export-and-first-slice-release))
- **A suggestion that partly repeats something already in `CLAUDE.md`** isn't caught by any check (claude-code-action `r5`). ([MILESTONES, M8](MILESTONES.md#m8--export-and-first-slice-release))
- **"There is no X" written in ordinary text,** rather than as a proper absence claim, can't be checked by code. Neither can a claim about the parts of a file that the excerpt left out. ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **What a `revise` keeps from the existing block.** Commands it keeps aren't checked, and neither is anything new it says about them. Apply still checks that kept paths exist. ([MILESTONES, deferred](MILESTONES.md#deferred-past-v010))
- **Counting words the number check doesn't know (`SUP-002`),** such as *once*, *twice*, *a couple* and ordinals. ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **Vague quotes.** A quote only needs 12 characters, so a generic line of code can count as a citation without really showing anything. ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **Commands are found, never run.** A command in a suggestion is checked against manifests and documentation, not by trying it. ([ADR 0001, command execution boundary](decisions/0001-standalone-typescript-cli.md#command-execution-boundary))
- **Changes in meaning.** Schema or architecture changes need deeper analysis than checking paths and commands. ([Evaluation Requirements §3](product/EVALUATION_REQUIREMENTS.md#3-product-requirements-derived-from-the-plan))

## What isn't built yet

- **The evaluation version of the export** (DM §14, IMPL §4.10.1): an `export.json` laid out section by section to match the Evaluation Requirements, with excerpts and model exchanges as an option. For now `aea export` copies the session itself, which holds every record that version would use. ([MILESTONES, deferred](MILESTONES.md#deferred-past-v010))
- **Put off past v0.1.0 on 6 December 2026:** editing a suggestion's wording; correcting the effort total by hand; `purge-inputs`; marking a finding as wrong; adding paths or exclusions, or changing other context settings; refreshing a session after the repository changed; raising the budget or output limit, or skipping a stage, in a stopped session; listing sessions; the `cancelled` outcome. ([MILESTONES, deferred](MILESTONES.md#deferred-past-v010))
- **Put off on 16 December 2026:** prompt caching, and comparing `effort` settings. ([MILESTONES, deferred](MILESTONES.md#deferred-past-v010))
- **Picking up an analysis that stopped after call 1 finished and before call 3 was sent.** You need a new session. ([IMPL §2.15](architecture/IMPLEMENTATION_SPEC.md#215-open-points-for-this-section))
- **Choosing the question limit or the expansion limits at `start`.** They're fixed at 5 questions and 5 expansion requests. ([IMPL §2.15](architecture/IMPLEMENTATION_SPEC.md#215-open-points-for-this-section))
- **A retry when every result of call 2 or call 5 fails the checks.** The analysis carries on with call 1's results, and a regeneration's suggestions are withdrawn. ([IMPL §2.15](architecture/IMPLEMENTATION_SPEC.md#215-open-points-for-this-section))
- **The Commands, Structure and Conventions groups in the findings overview.** v0.1.0 shows Findings, Conflicts and Gaps. ([IMPL §2.15](architecture/IMPLEMENTATION_SPEC.md#215-open-points-for-this-section))
- **Effort from files.** A step answered from an answers or selections file records effort as unknown, so a session meant to measure effort has to be run in a terminal. ([IMPL §2.13](architecture/IMPLEMENTATION_SPEC.md#213-measuring-effort))

## Provisional values

Set before any live run and not yet calibrated, listed in [IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section):

- **Citation limits.** A cited range can be at most 40 lines (`CIT-010`). Formatting and combining characters don't count towards a quote's length (`CIT-007`).
- **The lists of number words** (spelled-out numbers and quantities) that the number check knows (`SUP-002`).
- **`knownFactsBytes`** of 10,000 for the known-facts section.
- **`reservedOutputTokens` per call** (16,000, 12,000, 16,000, 16,000, 16,000). No live call was ever cut short (a truncation rate of 0%), so there's no evidence to change it either way.
- **`effort` of `medium`.** Never compared with `high`.
- **The wait between retries** of 1, 2 and 4 seconds, and the 5-minute limit on a `retry-after` wait.
- **Prompt caching off for every call.**
- **The default limits on how much context is sent** were set in M2, from the development repositories, before any model call. Real token counts are recorded for each run but haven't been compared with them. ([IMPL §1.16](architecture/IMPLEMENTATION_SPEC.md#116-open-points-for-this-section); [MILESTONES, M6](MILESTONES.md#m6--claude-adapter-and-model-calls))
- **How often documentation lives outside the usual places (tier 2)** hasn't been counted, and how often real commands fail `REF-003` rests on one case in three runs. ([MILESTONES, M6](MILESTONES.md#m6--claude-adapter-and-model-calls))

## Tested more narrowly than specified

- **Taking over a session's lock while another process waits at a prompt** is only tested for `delete`, not at `answer`, `review` or apply's warning. They all use the same ownership check on every save. ([MILESTONES, M7](MILESTONES.md#m7--interactive-cli))
- **The released prompts** are checked through the CLI's source code, not the built CLI in `dist`. ([MILESTONES, M7](MILESTONES.md#m7--interactive-cli))
- **The acceptance test on kutt** only runs on the developer's machine, because CI has no copy of kutt. So do the checks that the review document stays out of the repository and that Git state is unchanged. ([MILESTONES, M7](MILESTONES.md#m7--interactive-cli))
- **Calibration round 2 only re-ran kutt.** ofetch and claude-code-action rest on their first live runs and the replay test. The prompt change for revising an existing block hasn't been tried live, because kutt has no `CLAUDE.md`, and no regeneration call ran in round 2. ([LIVE_RUNS, round 2 result](LIVE_RUNS.md#round-2-result); [MILESTONES, M8](MILESTONES.md#m8--export-and-first-slice-release))
- **Live runs: five in all:** three development repositories, a re-run of kutt, and the v0.1.1 demo run on kutt, with one model and one effort setting. The demo run isn't in the replay test. The rates come from those runs only. ([LIVE_RUNS](LIVE_RUNS.md))
