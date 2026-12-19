# Known limitations of v0.1.0

Everything already recorded elsewhere about what v0.1.0 gets wrong, doesn't check, doesn't have, or hasn't measured. Each entry links to the record it comes from. Abbreviations: IMPL is the [Implementation Specification](architecture/IMPLEMENTATION_SPEC.md), LIVE_RUNS the [live-run log](LIVE_RUNS.md).

## What it can get wrong

- **True findings are dropped by `SUP-001`.** Code rejects a finding when an inline-code token in it isn't in the lines it cites. On kutt this rejected 26% of the items proposed in calls 1–2 in round 1 (11 of 42, under the round 1 validator) and 21% in round 2 (10 of 48), against a target of 10%. Of round 2's 10, 3 named a token from outside the cited lines; 7 wrote a placeholder, glob or made-up path as inline code, which is correctly rejected. ([LIVE_RUNS, round 2 result](LIVE_RUNS.md#round-2-result))
- **`SUP-003` rejects some correct statements.** Round 1 removed every false positive in the old runs, but round 2's kutt run had three new ones: analyse `f6` ("for migrations only") and `f21`, and expansion `f6` ("when none is given"). ([LIVE_RUNS, kutt round 2 observations](LIVE_RUNS.md#ses_9cb95aa2-b69c-423d-a846-20b7a535208b--2026-12-17--kutt-round2))
- **`REF-001` reads a product name such as "Node.js" in plain text as a path,** and rejects the recommendation. It happened on kutt in both rounds. ([LIVE_RUNS, kutt round 2 observations](LIVE_RUNS.md#ses_9cb95aa2-b69c-423d-a846-20b7a535208b--2026-12-17--kutt-round2); [IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **`REF-004` needs a path in the supporting evidence, not just in the finding's statement.** A recommendation naming `server/views`, which the finding's statement and the tree hold but its excerpt doesn't, was rejected (kutt `r6`). ([LIVE_RUNS, kutt round 2 observations](LIVE_RUNS.md#ses_9cb95aa2-b69c-423d-a846-20b7a535208b--2026-12-17--kutt-round2))
- **`REF-003` rejects commands quoted only from CI workflows, Dockerfiles or Makefile recipes** unless they are known commands from a manifest, because those files count as code observations. This fails closed by decision. ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **The reference detector has known misses and over-detections.** Among them: fenced commands that don't start with a runner (`cd src && npm test`), commands across a soft line break, and a lowercase file name used as a word ("write a makefile"). Each of these misses fails open. ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **`SUP-001` matches a token as a substring,** so `./format.ts` is anchored by an excerpt holding `../format.ts`. ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **`REC-007` misses some directive language:** a task-list item (`- [ ] Run the tests`), and prose hidden by a stray backtick. ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **The justfile reader is line-based.** A `name:` inside a multi-line string reads as a recipe, and the word `private` anywhere in an attribute hides a public recipe. ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **The export's privacy check looks only for this machine's values:** the repository root, storage and home directories, API key, git email, and host and user names. A host or user name shorter than 5 characters, or a common account name, is caught only in a home path, an address or after `@`, and a home of one segment such as `/root` isn't checked. The key is checked only when it is set, and the README tells you to unset it after a session. Other people's names and addresses in repository content are exported as they are. ([IMPL §4.10](architecture/IMPLEMENTATION_SPEC.md#410-export))
- **An export holds repository content,** the excerpts sent to the model included, and has no option to leave them out. ([IMPL §4.10](architecture/IMPLEMENTATION_SPEC.md#410-export))
- **A session with text that matched the secret scan can't be exported,** if that text is still in its records: the export's scan refuses it rather than withholding it. ([IMPL §4.10](architecture/IMPLEMENTATION_SPEC.md#410-export))
- **On macOS, `aea` is also a system command.** macOS ships `/usr/bin/aea` (Apple Encrypted Archive). Unless an alias or shell function named `aea` points at this tool, or you run `node <clone>/dist/cli/main.js`, typing `aea` runs Apple's tool instead. The command keeps its name in v0.1.x. ([README, quick start](../README.md#quick-start))
- **The secret scan blocks known patterns only.** It can't catch every secret, and the selected files are sent to the model provider. ([IMPL §1.7](architecture/IMPLEMENTATION_SPEC.md#17-secret-scan); [ADR 0001](decisions/0001-standalone-typescript-cli.md))

## What it doesn't check

- **A `run: |` block scalar opened above the cited lines** is invisible to `SUP-003`, which sees only the cited lines. ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **An absence within one file** ("this file never imports X") has no form that passes, and needs a new kind of evidence (ofetch's `ufo`, kutt's `f20`). ([MILESTONES, M8](MILESTONES.md#m8--export-and-first-slice-release))
- **A claim spread across several citations** isn't checked file by file (ofetch `f5`, claude-code-action `f4`). ([MILESTONES, M8](MILESTONES.md#m8--export-and-first-slice-release))
- **A prose clause that no cited line supports** isn't checked (claude-code-action `f20`). ([MILESTONES, M8](MILESTONES.md#m8--export-and-first-slice-release))
- **Partial duplication of an existing `CLAUDE.md` block** isn't compared by any rule (claude-code-action `r5`). ([MILESTONES, M8](MILESTONES.md#m8--export-and-first-slice-release))
- **An absence asserted in free text,** without an absence claim, has no deterministic check, and nor does a claim about the parts of a file an excerpt left out. ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **What a `revise` keeps from its block.** Kept commands carry no reference and so no verification, and a new claim a `revise` makes about a kept token isn't checked. Apply still checks kept paths. ([MILESTONES, deferred](MILESTONES.md#deferred-past-v010))
- **Counts outside `SUP-002`'s word lists,** such as *once*, *twice*, *a couple* and ordinals. ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **Generic quotes.** The 12-character minimum may let an unhelpfully generic quote from code stand as a citation. ([IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section))
- **Commands are found, never run.** A command in the guidance is checked against manifests and documentation, not executed. ([ADR 0001, command execution boundary](decisions/0001-standalone-typescript-cli.md#command-execution-boundary))
- **Semantic changes.** Schema or architecture changes need deeper analysis than path and command checks give. ([Evaluation Requirements §3](product/EVALUATION_REQUIREMENTS.md#3-product-requirements-derived-from-the-plan))

## What isn't built yet

- **The evaluation projection of the export** (DM §14, IMPL §4.10.1): `export.json` mapped section by section to the Evaluation Requirements, with excerpts and exchanges by option. `aea export` writes the session itself instead, which holds every record the projection would draw on. ([MILESTONES, deferred](MILESTONES.md#deferred-past-v010))
- **Deferred past v0.1.0 on 6 December 2026:** editing a recommendation's wording; correcting the effort total by hand; `purge-inputs`; marking a finding wrong; adding paths or exclusions, or changing other context settings; refreshing a session after the repository changed; raising the budget or output limit, or skipping a stage, in a stopped session; listing sessions; the `cancelled` outcome. ([MILESTONES, deferred](MILESTONES.md#deferred-past-v010))
- **Deferred on 16 December 2026:** prompt caching, and comparing `effort` settings. ([MILESTONES, deferred](MILESTONES.md#deferred-past-v010))
- **Resuming an analysis that stopped after call 1 completed and before call 3 was sent.** It needs a new session. ([IMPL §2.15](architecture/IMPLEMENTATION_SPEC.md#215-open-points-for-this-section))
- **Setting the question budget or the expansion limits at `start`.** They are fixed at 5 questions and 5 expansion requests. ([IMPL §2.15](architecture/IMPLEMENTATION_SPEC.md#215-open-points-for-this-section))
- **A retry for call 2 or call 5 whose every result failed validation.** Analysis goes on with call 1's results; a regeneration's recommendations are withdrawn. ([IMPL §2.15](architecture/IMPLEMENTATION_SPEC.md#215-open-points-for-this-section))
- **The findings overview's Commands, Structure and Conventions groups.** v0.1.0 prints Findings, Conflicts and Gaps. ([IMPL §2.15](architecture/IMPLEMENTATION_SPEC.md#215-open-points-for-this-section))
- **Effort from files.** A step answered from an answers or selections file records effort as unknown, so sessions meant to measure effort must be run on a terminal. ([IMPL §2.13](architecture/IMPLEMENTATION_SPEC.md#213-measuring-effort))

## Provisional values

Set before any live run and not yet calibrated, listed in [IMPL §3.9](architecture/IMPLEMENTATION_SPEC.md#39-open-points-for-this-section):

- **Citation limits.** A cited range is at most 40 lines (`CIT-010`); format and combining characters don't count towards a quote's length (`CIT-007`).
- **`SUP-002`'s word lists** of spelled numbers and quantities.
- **`knownFactsBytes`** of 10,000 for the known-facts section.
- **`reservedOutputTokens` per call** (16,000, 12,000, 16,000, 16,000, 16,000). Every live call had a truncation rate of 0%, so there is no evidence to change it either way.
- **`effort` of `medium`.** Never compared with `high`.
- **The retry backoff** of 1, 2 and 4 seconds, and the 5-minute limit on a `retry-after` wait.
- **Prompt caching off for every call.**
- **The default context caps** were set in M2, from the development repositories, before any model call. Real token counts are recorded per run but have not been compared with them. ([IMPL §1.16](architecture/IMPLEMENTATION_SPEC.md#116-open-points-for-this-section); [MILESTONES, M6](MILESTONES.md#m6--claude-adapter-and-model-calls))
- **How often documentation sits outside the tier 2 locations** hasn't been counted, and `REF-003`'s rate on real commands rests on one case in three runs. ([MILESTONES, M6](MILESTONES.md#m6--claude-adapter-and-model-calls))

## Tested more narrowly than specified

- **A lock takeover while a process waits at a prompt** is tested for `delete` only, not at `answer`, `review` or apply's warning. They share the owner-token check of every save. ([MILESTONES, M7](MILESTONES.md#m7--interactive-cli))
- **The released prompts** are checked through the CLI's source, not the built `dist` CLI. ([MILESTONES, M7](MILESTONES.md#m7--interactive-cli))
- **The acceptance test on kutt** runs only on the developer's machine, since CI has no kutt checkout. With it go the checks that the review document stays out of the repository and that Git state is unchanged. ([MILESTONES, M7](MILESTONES.md#m7--interactive-cli))
- **Calibration round 2 re-ran kutt only.** ofetch and claude-code-action rest on their first live runs and the replay test. The prompt item on revising an existing block is untested live, because kutt has no `CLAUDE.md`, and no regeneration call ran in round 2. ([LIVE_RUNS, round 2 result](LIVE_RUNS.md#round-2-result); [MILESTONES, M8](MILESTONES.md#m8--export-and-first-slice-release))
- **Live runs: four in all,** three development repositories and one re-run, with one model and one effort setting. The rates are from those runs only. ([LIVE_RUNS](LIVE_RUNS.md))
