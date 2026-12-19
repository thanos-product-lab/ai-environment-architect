# Milestones

**AI Environment Architect · First slice**  
**Last updated:** 8 December 2026

This is the build order for the first slice: inspect → clarify → recommend → review → apply, for one repository and its root `CLAUDE.md`. It says *what to build when*. *How it behaves* is in the specs. Each step points to a spec section rather than repeating it.

The order is set by dependencies. Deterministic parts come first and are tested without a model; the Claude API arrives once there is a validated core to protect. There are no dates; add targets once M0 shows the pace.

## How to use this file

- **One milestone in progress at a time.** Its status is the single place to look for "what's next".
- **Tick a step in the same commit that completes it.** A step is complete when its "done when" condition holds, not when the code is written.
- **Steps that implement a spec section** name the argument for `/implement-spec`, for example `DM 7`.
- **If the plan changes,** edit it and add a line to the change log at the end. Don't leave finished or abandoned steps unticked.
- **Not in this plan:** evaluation tasks and runs. The product only has to produce what [Evaluation Requirements](product/EVALUATION_REQUIREMENTS.md) asks for.

## Overview

| # | Milestone | Model calls? | Status |
|---|---|---|---|
| M0 | Scaffold and development repositories | No | Done |
| M1 | Snapshot and destination parsing | No | Done |
| M2 | Context selection and "What we read" | No | Done |
| M3 | Validation core | No (recorded responses) | Done |
| M4 | Sessions and persistence | No | Done |
| M5 | Recommendations, assembly, review and apply | No (recorded responses) | Done |
| M6 | Claude adapter and model calls | Yes | Done |
| M7 | Interactive CLI | Yes | Done |
| M8 | Export and first-slice release | Yes | Not started |

---

## M0 · Scaffold and development repositories

**Goal:** a working toolchain, and real repositories to develop against that are not evaluation materials.

- [x] Decide the toolchain and record it as [ADR 0002](decisions/0002-toolchain.md): Node version, package manager, test runner, linter and formatter, Zod version, module format.
- [x] Create the layout in [`CLAUDE.md`](../CLAUDE.md#layout) with an empty passing test.
- [x] Add CI that runs typecheck, lint and tests on every push.
- [x] Fill in the Commands section of `CLAUDE.md`.
- [x] Add the hooks described in [`.claude/README.md`](../.claude/README.md#hooks).
- [x] Choose two or three development repositories, none of them Citizenship Workspace:
  - one small and well documented;
  - one with mixed conventions and little documentation;
  - one with an existing `CLAUDE.md`.
  Record them, with pinned commits, in `docs/DEVELOPMENT_REPOSITORIES.md`.
- [x] Set up local evaluation isolation if the evaluation materials are on this machine ([`.claude/README.md`](../.claude/README.md#evaluation-isolation-on-your-machine)).

**Done when:** CI passes on a clean clone, the hooks fire on an edit, and the development repositories are recorded.

## M1 · Snapshot and destination parsing

**Goal:** a reproducible record of what is in a repository, and a lossless, addressable parse of its `CLAUDE.md`.

- [x] Synthetic fixture repositories in `test/fixtures/repos/`: empty, no `CLAUDE.md`, empty `CLAUDE.md`, nested packages, secret-named files, large and binary files, unusual Markdown.
- [x] File listing, exclusions, hashing, statuses and stability check. `/implement-spec DM 6.1`, with the candidate rules in `IMPL 1.4`.
- [x] Guidance Block parsing with lossless round trip and fallback. `/implement-spec DM 7`
- [x] Git metadata: commit and dirty flag, as supporting data only.

**Done when:** parsing is byte-for-byte lossless on every fixture, the absent and empty destinations are distinguished, and snapshots are identical under different filesystem enumeration orders.

## M2 · Context selection and "What we read"

**Goal:** the deterministic context the model will see, and a first command that shows it on a real repository.

- [x] Excerpting, outlines and item rendering. `/implement-spec IMPL 1.6`
- [x] Tiers, including the test reserve. `/implement-spec IMPL 1.5`
- [x] Secret scan, with a fixture per rule. `/implement-spec IMPL 1.7`
- [x] The selection pipeline, the directory tree (IMPL §1.6, tier 4), `contextHash` and the input manifest. `/implement-spec IMPL 1.3`, then `IMPL 1.13`
- [x] A minimal command that prints the "What we read" summary (IMPL §2.4) for a repository and sends nothing.
- [x] Run it on each development repository, and record proposed changes to the default caps (IMPL §1.16).

**Done when:** the IMPL §1.15 items that don't need a model pass, and `contextHash` is identical across runs on each development repository.

The token check (IMPL §1.10) waits for M6, because it needs the provider's token count.

## M3 · Validation core

**Goal:** everything that decides whether model output is accepted, built and tested before any model is called.

- [x] Aliases and the validation pipeline with events. `/implement-spec IMPL 3.5`, and IMPL §3.2.1
- [x] Zod schemas for all five calls, with JSON Schema generation (IMPL §3.3, §3.7).
- [x] Citations, provenance and the `CIT-R01` correction. `/implement-spec IMPL 3.2.2`
- [x] Support checks. `/implement-spec IMPL 3.2.3`
- [x] Evidence basis and known facts from manifests. `/implement-spec IMPL 3.2.4`, then `IMPL 3.2.5`
- [x] Coverage-aware gap and absence checks. `/implement-spec IMPL 1.11`
- [x] Item validation for `analyse`, `analyse_expansion` and `generate_questions`, including question ranking and the corrected-citation rate (IMPL §3.3.2–§3.3.4, §3.2.2).
- [x] Adversarial fixtures for every rule of the first three calls (`analyse`, `analyse_expansion`, `generate_questions`), from the `fixture-adversary` agent.

**Done when:** every rule of the first three calls has a rejecting fixture and an accepted near miss, and the property tests in IMPL §3.8 pass.

## M4 · Sessions and persistence

**Goal:** sessions that survive interruption and can be trusted when reloaded.

- [x] **Write IMPL §4, persistence and export,** from DM §14–§15 and the Evaluation Requirements. Review it before coding.
- [x] Record types, IDs and lineage: the session file, the ID prefixes of every record type, the records of IMPL §4.4–§4.5 with their revisions and references, items that failed validation, and the conflict and finding records of the `analyse_expansion` outcomes, with `absence_check` evidence (IMPL §4.3–§4.5; DM §5, §6, §8). `/implement-spec IMPL 4.4`. The other record types get their fields with their own steps: model calls and effort (IMPL §4.6), purges (§4.8), and recommendations, selections, artifacts, reviews and apply (M5).
- [x] Load checks and schema versions, with no migrations before v0.1.0. `/implement-spec IMPL 4.9`. The checks cover the record types the file schema accepts; each later step extends them for its own types.
- [x] Atomic storage and the lock: the storage directory and its refusal inside the target repository, content-addressed files, whole-file atomic writes, the lock and stale locks, and the data-notice state (IMPL §4.2, §4.7). `/implement-spec IMPL 4.7`
- [x] Derived current state: current records, corrected findings, the active snapshot, stage, status and outcome, and completeness. `/implement-spec IMPL 4.4.2`. The derivations over M5's records move to the M5 steps that add them: held-back entries and the no-change reason, selections, the active artifact revision and the usable approval.
- [x] Model-call and effort records with interruption: the `started` and ended revisions, retries as separate calls, the budget with unknown costs, and effort as a lower bound. `/implement-spec IMPL 4.6`. Extend load check 4 to model-call references (`producedBy`, `revisedBy`, `modelCallId`, `retryOf`) and the alias tables (IMPL §4.9).
- [x] Retained inputs and responses, and `purge-inputs` in core and the storage adapter; the command itself comes with the CLI in M7. `/implement-spec IMPL 4.8`. Extend load check 7 to `retainedInputRef` and `retainedResponseRef`, unless purged (IMPL §4.9).

The export (IMPL §4.10) is specified here and built in M8.

**Done when:** a session can be interrupted after any step and reloaded unchanged, a corrupted, older-format or newer-format session is rejected clearly, and a second process cannot open a locked session.

## M5 · Recommendations, assembly, review and apply

**Goal:** the whole write path, driven by recorded recommendations instead of a model.

- [x] Reference detector, with an adversarial fixture and an accepted near miss for each token class and the path normalisation. `/implement-spec IMPL 3.4`. It matches paths through `normalisePath` (`src/core/paths.ts`), the one path normalisation of IMPL §1.11.
- [x] Deterministic assembly as a pure function over the parsed destination and accepted revisions: positions and anchors, section removal, additions anchored to removed content (including inside a section removed together with them), runs of removed blocks, separators copied from the anchor's next block, line-ending conversion, the reparse check, the failed-round-trip prefix check, conflicts between revisions that can't be combined, and attribution. Assembly fixtures in `test/fixtures/destinations/` (IMPL §3.8, "Selection and assembly"). `/implement-spec DM 9.3`
- [x] `recommend` item validation, with the valid and invalidated recommendation revisions, `held_back` and `no_change_reason` records, the `failed_item` collections `heldBack` and `noChangeReason`, and the current held-back entries and no-change reason (IMPL §4.4.2). Adversarial fixtures for every `REC`, `REF` and `HELD` rule and `DUP-004`, from the `fixture-adversary` agent. `/implement-spec IMPL 3.3.5`. Needs the two steps above: `REC-003` assembles each recommendation alone.
- [x] Selections and mutual exclusion, section removal included, with the current selections and selections, accepted or rejected, that count only while their revision is current (IMPL §4.4.2). `/implement-spec DM 9.1` for mutual exclusion, then `DM 9.2`. Target resolution (IMPL §4.4.2) is built here, because exclusion compares targets in the active snapshot
- [x] Artifact revisions, reviews and the usable approval, with the active artifact revision (IMPL §4.4.2). Extend the load checks (IMPL §4.9) to recommendation, selection, artifact and review references, target blocks (check 4) and artifact content (check 7), test the branches of checks 3–5 these records make reachable, and check the recommendation revision field list (IMPL §4.4.1). `/implement-spec DM 9.4`, then `DM 10`
- [x] Tiered freshness. `/implement-spec DM 11.1`
- [x] Apply and recovery, with the apply-attempt field list (IMPL §4.4.1), apply-attempt references (load check 4) and the apply-approval load check (check 8). `/implement-spec DM 11.2`
- [x] Change propagation and `regenerate_recommendations` validation: the affected set, `target_changed` invalidation over the target resolution built with selections, the trigger for an empty affected set, and the `actions` failed items. Until the invalidations are written after a refresh, `select` and `currentState` with a destination throw when any accepted recommendation's target doesn't resolve, and `exclusions` when any current one's doesn't; add a test for each that an unrelated unresolved target no longer does. `proposeArtifact` throws, likewise, when an accepted revision's target doesn't resolve or it depends on a decision that isn't current; once propagation invalidates or regenerates such revisions first, add a test that a corrected decision followed by proposing no longer throws. Adversarial fixtures for every `REGEN` rule and regeneration's `DUP-004`. `/implement-spec IMPL 3.3.6`, with DM §12.
- [x] Closing audit, with no `/implement-spec` argument: every `REC`, `REF`, `HELD` and `REGEN` rule and `DUP-004` has a rejecting fixture and an accepted near miss, and the IMPL §3.8 selection and assembly cases and the M5 items of IMPL §4.11 pass.

**Done when:** DM §17 passes for assembly, approval, freshness, apply, recovery and no-change, using recorded responses only.

## M6 · Claude adapter and model calls

**Goal:** real model calls, under the controls built in M2–M5.

- [x] Decide the Claude API SDK and record it as [ADR 0003](decisions/0003-claude-api-sdk.md): `@anthropic-ai/sdk` 1.4.0, API version `2026-10-21`, our schema sent unchanged, SDK retries off, non-streaming, refusal fallbacks off.
- [x] Claude API adapter (ADR 0003, IMPL §3.7): structured outputs, usage, cost basis, requested and returned model, `apiVersion`, `effort`, no sampling parameters. The adapter sends the generated JSON Schema (IMPL §3.7) unchanged as `output_config.format`, never through the SDK's schema helpers. The step also:
  - shows that the SDK's type declarations pass under TypeScript 7 with `skipLibCheck` off;
  - passes `timeout` itself on every request (ADR 0003), so that a raised output limit doesn't hit the SDK's non-streaming check;
  - adds a contract test, through an injected `fetch`, that the schema sent equals the committed file and that the body's bytes equal the retained input;
  - adds a test that retained requests, retained responses and the session file never contain an authentication header or the API key (IMPL §4.8, §4.11);
  - reorders the `analyse`, `recommend` and `regenerate_recommendations` schemas, optional fields last, with version bumps, through `/validation-rule`, and makes the generator refuse an optional field before a required one (IMPL §3.7). Parsing stays independent of key order, and no validation rule looks at it;
  - brings the records into line with IMPL v0.55: `cost.basis` is only `estimated`, a model call gains `apiVersion` and `priceTable`, `generation_config` gains `effort` with `reservedOutputTokens` and `safetyMargin` in the settings `settingsHash` covers, `unsentPurpose` is also allowed on the `stage_skipped` of a skipped call 2, a `generation_config` revision may also have the reason `output_limit_raised`, `invalidatedReason` gains `secret_match` with `secretRuleId`, a `secret_withheld` record type is added and left out of current state (IMPL §4.4.2), the unknown reasons for the proposed count and citation counts widen (IMPL §3.2.2, §3.5), and the session format goes to 2 (IMPL §4.4.1, §4.6, §4.9).
- [x] Token check and reduction order, including skipping a call 2 that doesn't fit, recorded as `stage_skipped` with `unsentPurpose: analyse_expansion`. `/implement-spec IMPL 1.10`
- [x] Generation budget: the estimate and the versioned price table (IMPL §3.6, §4.6), and `checkBeforeSend`, which estimates a send and runs `checkBudget`, built in M4.
- [x] Retry and failure policy. `/implement-spec IMPL 3.6`. Every send, retries included, goes through `checkBeforeSend` (`src/core/session/cost.ts`) and records its `budget`, `estimatedCost` and `priceTable`, with tests here; a call it stops is not sent.
- [x] Expansion execution: range checks, `expansionBytes` and the per-entry cap, the live hash check, search, `E-` items, the secret scan and the manifest's `expansion` entry. The static checks were built in M3. `/implement-spec IMPL 1.8`
- [x] Request assembly and running the calls: render validated records for calls 2–5 (IMPL §3.2.6, which so far is built only for known facts, so specify the rest of the format first), build each complete request, and run calls 1–5 in order through the core API (IMPL §1.2). Run the token check before every send: `checkContextCall` for calls 1–2, appending `skipExpansion` when call 2 is skipped; call 2's check starts from the context call 1 sent (`fits.context`), with the expansion results added by its `build`, never from the full selection, and each call's `fits.gap`, when set, is recorded as a deterministic finding before that call is sent (IMPL §1.10); and `checkTokens` with `excerptReductions` for calls 3–5, rendered by excerpt and tree depth. Add the per-item secret scan before aliases are given, regeneration's scan before the call (`src/core/session/regeneration.ts`, built in M5), and the operation that raises the output limit and sends the call again. Each request sets no cache breakpoint or lifetime, and its budget estimate passes `cachesInput: false`, with a test over the assembled requests (IMPL §4.6). Calls 2–5 number the known facts sent in call 1 first, with their call-1 aliases (IMPL §3.2.6, v0.62). Between calls 1 and 2, run the expansion round (`runExpansion`) and append its `expansion_round` with `recordExpansionRound`, after call 1's records and before call 2's token check, whether or not call 2 is sent; send call 2 only when the round returned an item, and otherwise record nothing as skipped; render the status block (`renderExpansionStatus`) before the `E` items; set call 2's manifest `expansion` to the round's ID, keeping `E` items out of its `items` (IMPL §1.8, §1.13). Test that the round is recorded when call 2 doesn't fit and when it returns no item. After recording the round, call `withholdBlockedFiles`; call 2 then leaves out call 1's items of each file in the round's `blocked`, marks it `[S]` in the tree and lists it in the manifest's `excluded` with `secret-scan:<rule ID>`, and calls 3–5 leave out the excerpts `blockedEvidenceIds` names (IMPL §1.8).
- [x] Prompts, version 1, for all five calls (IMPL §3.7): prompts released and loadable; CLI wiring in M7. The published package includes `prompts/`, and `loadReleasedPrompts` reads them relative to its install location, not the working directory. The `recommend` prompt tells the model to put every command and path in inline code: a plain-text command runs to the end of its clause, so `REF-003` accepts its arguments only from code (IMPL §3.3.5).
- [x] The scan of the complete request (IMPL §1.7): when it matches, leave out every record the match overlaps, and invalidate an overlapped recommendation as `secret_match`, then send the call again, instead of stopping it; a match that overlaps no record fails as an internal error. Deferred from the request-assembly step, where a match still stops the call.
- [x] Live-run tooling: the run script that refuses any root or `HEAD` but a listed one, the fixture export, and the rates script that writes `docs/LIVE_RUNS.md` (`pnpm live-run`, `pnpm live-rates`). The run goes in three phases, each its own process: `analyse` (calls 1–3, then `answers.json` to fill in), `recommend` (the answers, call 4, and an in-memory assembly check) and `regenerate` (a correction and call 5, which may run again while every earlier call 5 failed, reusing the correction and keeping the failed calls). A later phase rebuilds call 1's context from the pinned repository and refuses unless it equals call 1's recorded manifest. `test/fixtures/live/` is added to the Layout section of `CLAUDE.md`.
- [x] The contract test that replays the live fixtures through the validator and expects the same outcome (protocol step 5), and `pnpm live-replay`, which replays a range of calls of one or more saved runs and prints what a validator change would change (IMPL §3.8.1). Calls 1–2 are rebuilt from the retained request, checked against the recorded `contextHash`, manifest, expansion round and alias table, with the tier membership rebuilt from call 1's manifest; calls 3–5 from the records and the exported destination. Every completed call of the three runs is replayed in the contract test against its recorded events. Calls 1–2 reproduce exactly. The two differences are listed in the test, both in calls 4: ofetch's `r1`–`r3` now pass `REF-001` (IMPL v0.70), and kutt's details name the value (v0.75).
- [x] Manual live runs on each development repository, under the protocol below: ofetch (`ses_dd088742`), kutt (`ses_4c7e4dc7`) and claude-code-action (`ses_fa6c4629`), each exported as a fixture with its rates in `docs/LIVE_RUNS.md`. Prompt revisions from them so far: `recommend` 1.0.1 and 1.0.2. The rest go to calibration round 2 (M8).
- [x] Calibration round 1, validator only, measured by replay of the three runs (`docs/LIVE_RUNS.md`): `SUP-003` and `SUP-004` false positives removed, the `SUP-R01` anchoring correction and its mark on Evidence, `SUP-001` accepting a cited item's name, and the detector's file names and outside paths (`validate/0.25.0` to `validate/0.33.0`, `references/1.4.0` and `1.5.0`). Target 2 met; target 1 not met (29 of 124 `SUP-001` rejections, 23%, against at most 12) and carried to round 2; target 3 met for the 11 items checked by hand, with 6 awaiting the check.
- [x] Calibrate against real responses from the development repositories, citing the run IDs. Not met in M6; moved to calibration round 2 (M8), which has the live re-runs these need. **Closed on 19 December 2026 with its outcome:** round 2 re-ran kutt only (`ses_9cb95aa2`) and stopped there under the stopping rule set before it (`docs/LIVE_RUNS.md`, "Round 2 result"). Target 1 was not met (`SUP-001` rejected 21% of the items proposed in calls 1–2 on kutt, against at most 10%), nor target 2 on new statements (three apparent `SUP-003` false positives); both are known limitations in `docs/KNOWN_LIMITATIONS.md`. The provisional values below stay provisional for v0.1.0, listed there and in `docs/V0.1.0_FREEZE.md`. Each item's outcome:
  - everything marked provisional in IMPL §3.9, including `reservedOutputTokens` against the truncation rates. Every call of the three runs had a truncation rate of 0%, so there is no evidence yet to change the setting; round 2's kutt calls were not truncated either, and the values are unchanged;
  - `effort`: compare `medium` and `high` on one repository. Not run: each comparison is a further paid live run, and the prompts it would measure are about to change. Deferred past v0.1.0 (M8);
  - how often `REF-003` rejects real commands (once in three runs: kutt `r1`, a command cited with the wrong finding), and how often documentation sits outside the tier 2 locations, not yet counted (IMPL §3.9). Not measured further: round 2 re-ran kutt only; listed as provisional;
  - the default caps, with real token counts (IMPL §1.16). The counts are recorded per run but not yet compared with the caps. Not done: listed as provisional;
  - whole-file write performance (IMPL §4.12). Measured in M7 slice 5 on the recorded sessions (median 12–15 ms a save); whole-file writes stay.

**Done when:** a full session runs end to end on each development repository through the core API, and the live runs' rejection rates are recorded.

Met: all three development repositories ran calls 1–5 end to end through the core API, and their rates are in `docs/LIVE_RUNS.md`. Not met within M6: the setting calibrations above and the prompt revisions, moved to calibration round 2 (M8), and the round 1 target for `SUP-001`. Round 2 closed them on 17 December 2026 without meeting `SUP-001`'s target; the outcome is recorded above and in `docs/LIVE_RUNS.md`.

Live runs use the development repositories only.

### Live-run protocol

Every run that calls the real API follows these steps.

**Before the run**

1. **Only a development repository.** Use one of the three in [`DEVELOPMENT_REPOSITORIES.md`](DEVELOPMENT_REPOSITORIES.md), at its pinned commit, with a clean working tree. The run script refuses any other root and any other `HEAD`. Evaluation repositories and materials are never used.
2. **Set the account spending limit first.** Use an API key kept for live runs only, in a workspace of its own. Set a spend limit in the Claude Console before the first run, and write the amount and the date in the run log, never the key. The session's `maxCostUsd` stays below that limit.
3. **Record the setup.** The product commit, the prompt, schema, validator and detector versions, the model, the effort, `apiVersion`, and the price table's version and date. `retainModelInputs` stays on. The run script writes them to the run directory's `setup.json`, one entry per phase.

**During the run**

4. **A limit ends the run.** Reaching the spending limit or the session budget stops the run, and that is recorded. A limit is never raised during a run without a line in the run log.

**After the run**

5. **Every real response becomes a recorded fixture.** Each retained request and response goes to `test/fixtures/live/<repo>/<run-id>/<seq>-<call>.request.json` and `.response.json`, with a manifest giving the repository, its commit, the versions above and the call's recorded events and counts. The run's `session.json` goes beside them, with its local root path replaced by the repository's name, because replay needs the alias tables, the snapshot and the current records. So do the `content/` files the session names, and `answers.json`, the developer's answers and correction between phases. No exported file may hold a local path or the key: the export checks every file first, writes none if one does, and `pnpm live-run export` writes it again once the cause is fixed. A contract test replays each one through the validator and expects the same outcome. When the validator version changes, the expected outcome is updated deliberately, in its own commit. The repositories and their licences are named in [`test/fixtures/live/NOTICE`](../test/fixtures/live/NOTICE), which is updated with any new repository or pin.
6. **Rates by rule.** A script reads the session file, and the numbers are never counted by hand. For each call it records the items proposed, accepted, corrected, relabelled and rejected, the rejections and corrections by rule ID, and the corrected-citation rate. It also records schema failures, retries, refusals, tokens and cost, the truncation rate per call, and the share of sessions in which call 2 ran, which bears on prompt caching, deferred past v0.1.0 (IMPL §3.9). That share counts the saved sessions where it is known whether call 2 was needed: those whose call 1 completed, less any that stopped before the expansion round. Results are appended to `docs/LIVE_RUNS.md`, under the run ID, the date and the repository. A failed send has no response to keep, but is recorded there too. After a later phase of a run already logged, such as a second call 5, `pnpm live-rates --update` regenerates that run's tables in place, keeping its Console fields and Observations; the developer then updates the Console spend.
7. **Estimated against actual cost.** Compare the run's summed estimated cost, from the session file, with the actual spend the Claude Console shows for the live-run workspace, and record both in `docs/LIVE_RUNS.md` under the run ID.
8. **What a run changes.** A prompt revision is a new prompt version; a calibration changes a setting or `algorithmVersion`, or goes through `/validation-rule`. Each change cites the run IDs behind it and is followed by another run on the same repository.

## M7 · Interactive CLI

**Goal:** the CLI of IMPL §2, one command per step, on top of the working core. Scope is kept tight to reach v0.1.0 soon: what is left out is under "Deferred past v0.1.0".

- [x] **Slice 1: spec.** IMPL §2 rewritten with the commands, their preconditions, records and exit codes, the answers and selections files, approval by exact hash, the review document, resume and the lock, and the acceptance test (IMPL v0.97). jsdiff and `node:readline/promises` recorded in ADR 0002. After review (IMPL v0.98): the command `aea`, and the answers file's `sessionId`, with `runId` read as an old alias and a test of each.
- [x] **Slice 2: skeleton.** `start`, `status`, `continue` and `delete`, the lock, the exit codes and the data notice (IMPL §2.2–§2.4, §2.11, §2.12). Built with analysis (`continue` at `inspect`, calls 1–3 with the released prompts); `continue` at a later stage names the next command until slices 3–5 add it (IMPL v0.99).
  - The storage directory is resolved once and refused inside the repository before anything is read. A relative `$AI_ENVIRONMENT_ARCHITECT_HOME` is refused (IMPL §4.2).
  - Every command that changes a session takes the lock, releases it on exit, `SIGINT` and `SIGTERM` with `releaseOnExit`, and changes records only through `HeldSession` (IMPL §4.7).
  - Each such command runs the load checks, then apply recovery and `recoverInterruptedWork` (IMPL §2.11, §4.9). A load failure is shown with its check and record, and an older or newer format with its message.
  - The stale-lock rule gains its 24-hour age for other hosts, and takeover goes through `removeStaleLock` (IMPL §2.11, §4.7).
  - Each lock records an owner token, checked before every write. Test: a takeover during a waiting prompt makes the first process stop without writing.
  - Finding the session without `--session` skips unreadable sessions (IMPL §2.2, §4.3).
  - `delete` adds session removal to the storage adapter. It works even for a session that fails the load checks.
  - `status` shows unfinished work from `unfinishedWork`, and the retention policy (IMPL §1.12).
  - `continue` at `inspect` runs calls 1–3 with `loadReleasedPrompts()`, with the test that the built CLI records the released prompt versions and hashes (IMPL §3.7).
  - A change that can't be saved, and a file system without hard links, give their messages (IMPL §2.12).
- [x] **Slice 3: answer.** The findings overview and `answer` on a terminal and from an answers file, with `--template` and `--correct` (IMPL §2.5, §2.6, v0.100). The answers format moved from `scripts/live/` into `src/core/session/answers-file.ts`, and the live-run script imports it from there.
  - An answer is recorded only through `answerQuestion`, inside one `HeldSession.change`: it appends the decision before the question's `answered` revision, which regeneration's held-back unblocking relies on (IMPL §3.3.6).
  - A skip records nothing: the question stays open until `recommend` records it as skipped (slice 4). A correction goes through `correctDecision`, which refuses a decision already superseded, and is refused while another is due (`regenerationDue`).
  - A terminal `answer` is one effort interval, opened in its own save at the first prompt and closed at the summary, so a kill in between leaves a lower bound (IMPL v0.101). A file-driven step records one unknown with the reason `file_input`, which makes active effort unknown (IMPL §2.13, §4.6).
  - The overview has three groups, not §2.5's six (IMPL §2.15).
- [x] **Slice 4: recommend and review.** `recommend`, which first records every question still open as skipped (`skipQuestion`), with call 4, regenerations that are due, and the `emptied` message (IMPL §2.7). `review` on a terminal and from a selections file, with `--template`, the set checks and the stale message. The review document goes to the session directory (IMPL §2.8). Add jsdiff 9.0.0 (ADR 0002), outside the sandbox.
  - Through the CLI: a terminal `answer --correct` refused while a correction is due (exit 3), which needs a completed call 4.
  - On a terminal, `review` asks `a` or `r` for each recommendation in turn, refuses a clash at the prompt naming both, and marks one without current support (IMPL v0.102). Call 5's fresh retry is left out of v0.1.0 (IMPL §2.15).
  - A regeneration that completes with every result rejected withdraws the recommendations it was sent: each failed action invalidates its recommendation (IMPL §3.3.6). `review` writes no `review` record; apply does (slice 5).
- [x] **Slice 5: apply.** `apply --approve <hash>`: the hash check, the approving review, freshness with the blocked and warning tiers, the `applied` state after a `succeeded` attempt from apply or recovery, and the interrupted-apply messages (IMPL §2.9, §2.11; DM §11). Measure whole-file write performance here (IMPL §4.12).
  - A blocked apply records the approval and one `blocked` attempt and exits with 3; a warning is `[y/N]` on a terminal, or `--acknowledge <n>` with the count a refused run printed (IMPL v0.104).
  - Recovery reports each of DM §11.2's three cases, and every resume ends a session whose attempt `succeeded` as `applied` (`completeIfApplied`).
  - Whole-file writes measured on the live sessions: 12–15 ms a save (IMPL §4.12).
- [x] **Slice 6: end-to-end test and review.** The M7 acceptance test (IMPL §2.14), the rest of the IMPL §2.14 list, and a spec review of the whole CLI (IMPL v0.105).
  - Every screen's header first: the data notice and the resume messages print after the stage, position and session line, and `delete`'s header gives its position (IMPL §2.1).
  - Tests through the CLI for the truncation, refusal and failed-save messages (IMPL §2.12), and for `delete` registering and removing its exit and signal handlers (IMPL §2.2).
  - The acceptance test, `test/acceptance.test.ts`, runs the whole CLI on a temporary copy of kutt in two passes, and compares the written file with `acceptance/CLAUDE.md` and `CLAUDE.corrected.md`, stored with the run. It runs where `AEA_KUTT_CHECKOUT` names the checkout; CI skips it.
  - Cost and effort in plain words, the same in `status` and apply's summary.
  - The spec review's fixes: `review` refused after an all-rejected call 4; 80 columns with real-length IDs; the resume message's time; interval stages; `recommend`'s skips saved after its refusals; a cost's unknown part named by cause.

**Done when:** IMPL §2.14 passes, including the acceptance test on kutt's snapshot.

Met: the acceptance test passes both passes on kutt's snapshot, byte for byte, and its session exports and replays cleanly; every other IMPL §2.14 item has a named test. Not met in full, each with a narrower test than the item asks for:
  - a takeover while a process waits at a prompt is tested for `delete` only, not at `answer`, `review` or apply's warning. They share the owner-token check of every save, which M4 tests;
  - the released prompts are checked through `runCommand` on the source (calls 1–3, and calls 1–5 in the acceptance test), not through the built `dist` CLI;
  - the acceptance test, and with it the review document's absence from a real repository and its unchanged Git state, run only on the developer's machine: CI has no kutt checkout.

## M8 · Export and first-slice release

**Goal:** a complete, honest first slice that the evaluation pilot can use.

- [x] Calibration round 2 (prompts, one live re-run of all three repositories, one round only). Done on kutt only (`ses_9cb95aa2`): on 17 December 2026 the round stopped after kutt, because the stopping rule already applied, and claude-code-action and ofetch were not re-run. `SUP-001` rejected 10 of 48 items (21%); targets 1 and 2 not met, and both go to the README as known limitations (`docs/LIVE_RUNS.md`, "Round 2 result"). The re-runs go through the real CLI (`aea`), not the live-run script. It comes first, before dogfooding and the hand-off, because the prompts must be final before the evaluation is frozen, and M7 doesn't depend on them. The items are in `docs/LIVE_RUNS.md`, "Round 2": the prompt items (`SUP-001` tokens beyond the cited lines, `replace` rather than `withdraw`, preferring `revise` when guidance elaborates or corrects an existing block, citing the script fact for a command). Target 1 carries over: `SUP-001` rejects at most 10% of proposed items. If it still rejects more of the items proposed in calls 1–2 across the three re-runs, the rate and its causes go in the README as a known limitation, with no further prompt iteration before v0.1.0 (the stopping rule in `docs/LIVE_RUNS.md`). Prompt caching and the `effort` comparison are deferred past v0.1.0 (below). The re-runs also cover M6's other deferred calibrations (`reservedOutputTokens`, the default caps, `REF-003` and tier 2 rates), and the open points of calibration round 1:
  - a `run: |` block scalar opened above the cited lines, which `SUP-003` can't see (IMPL §3.9);
  - an absence within one file, which has no form that passes and needs a new kind of evidence (ofetch's `ufo`, kutt's `f20`);
  - claims spread across several citations, which support doesn't check file by file (ofetch `f5`, claude-code-action `f4`);
  - a prose clause no cited line supports, which support doesn't check (claude-code-action `f20`);
  - partial duplication of an existing block, which no rule compares (claude-code-action `r5`).
- [x] CLI sessions export what `pnpm live-rates` and `pnpm live-replay` read: the retained requests and responses, the manifest, `session.json` with its root replaced and `content/`, in the live-run layout (M6 protocol, step 5). Round 2's re-runs need it. The live-run's `setup.json` and `answers.json` have no CLI equivalent: the setup each call records, and the answers file when one was used, are added if the protocol still needs them. Done on 18 December 2026 as `aea export [--session <id>] --out <dir>` (IMPL §4.10), with `review.md` and a manifest in the form `docs/V0.1.0_FREEZE.md` checks, after the secret scan and the privacy check, which also guards `pnpm live-run`. It meets ADR 0001's item 7, by the developer's decision of 18 December 2026.
- [x] Check every item of ADR 0001's definition of done. Checked on 18 December 2026: items 1–6 and 8 are met, item 6 with the gap in IMPL §2.15 (no resume between calls 1 and 3); item 7, the export for evaluation, was not met then, and is met by `aea export` (above).
- [x] v0.1.1, display only: what the checks refused is shown at the end of analysis, after `recommend`, in the review document and in `status`, whose unresolved items are now in words (IMPL §2.16). No validator, prompt, schema or session format change; replay unchanged.
- [ ] A recorded demo run on kutt.
- [x] README: limitations. List everything under "Deferred past v0.1.0", that sessions meant to measure effort must be run interactively (IMPL §2.13), and the `SUP-001` rate and its causes if round 2 misses target 1. The full list is `docs/KNOWN_LIMITATIONS.md`.
- [ ] Update the README status, and tag `v0.1.0`.
- [ ] Hand the release to the evaluation maintainer for the pilot.

**Done when:** all of the above, with no open serious defects. The live CLI session requirement is met by kutt's round 2 run (`ses_9cb95aa2`); ofetch and claude-code-action are covered by their M6 runs and the replay contract test.

---

## Deferred past v0.1.0

Decided on 6 December 2026, to keep M7 small (IMPL §2.15). The README's limitations section (M8) lists them:

- Editing a recommendation's wording. The developer rejects it instead.
- Correcting the effort total by hand.
- `purge-inputs`. Deleting a session removes its retained exchanges too. Core and the storage adapter already have it (M4).
- Marking a finding as wrong, and taking the mark back. Core has both (M4).
- Adding paths or exclusions before analysis, or changing any other context setting (IMPL §1.14).
- Refreshing a session's analysis after the repository changed. A blocked apply means starting a new session.
- Raising the budget or the output limit, or skipping a stage, in a session that stopped. Such a session can't go on.
- Listing sessions (`sessions`).
- The `cancelled` outcome and a `cancel` command. `delete` removes a session instead.

Added on 16 December 2026, from calibration round 2 (IMPL §3.9):

- Prompt caching. A cache covers a request's prefix in order, tools, then the system prompt, then the messages, and our requests send no tools. Calls 1 and 2 have different system prompts, so it can't cover the context they share without restructuring every prompt.
- Comparing `effort` settings. Each comparison is a further paid live run; `medium` stays the default.
- Declaring the tokens a `revise` keeps from its block, with the block as support (IMPL §3.9). In v0.1.0 they stay undeclared and carry no reference: apply still checks kept paths, but a kept command has no verification.
- Checking a new claim a `revise` makes about a token it keeps (IMPL §3.9). No rule checks it, as none checks claims spread across citations.

Added on 18 December 2026, when `aea export` became the run export (IMPL §4.10):

- The evaluation projection (IMPL §4.10.1, DM §14): `export.json` mapped to the Evaluation Requirements, with text withheld for a secret match given as hashes, including the value a `REF-001` or `REF-003` detail names, each rationale's record references shown as labels (IMPL §3.2.6), excerpts and retained exchanges only by option, and saying when they were purged (IMPL §4.8). `aea export`'s `session.json` holds every record it would draw on.

## Later (not scheduled)

Maintenance checks for stale paths and commands; scoped rule files; a local web review UI; additional coding agents; multiple repositories. Each needs its own spec before it is scheduled.

## Change log

- **8 October 2026:** first version.
- **11 October 2026:** M2 reordered: excerpting first, then tiers, the secret scan, and the pipeline with the tree and manifest. Selection needs the excerpt function, and the tree is rendered after selection.
- **14 October 2026:** M2 calibration ran before the "What we read" command existed, through a scratch script that calls the same capture and selection pipeline and sends nothing. It led to the selection changes in IMPL v0.12 and v0.13 and the new default caps. The command step stays open.
- **20 October 2026:** the command is `aea inspect [path]` (IMPL §2.2), a preview of the screen `init` will show.
- **21 October 2026:** M3 reordered: the pipeline and schemas come first, so each rule is built on parsed output, and evidence basis and known facts are one step. Before it started, IMPL §3 and §1.11 were reconciled with M1 and M2 (IMPL v0.14, DM v0.9).
- **24 October 2026:** schemas moved to `src/schemas/` (IMPL v0.16). M6 notes that the adapter sends the generated schema unchanged, and that the package ships `prompts/` and loads it relative to its install location.
- **1 November 2026:** M3's fixture step covers the rules of the first three calls only. Fixtures for the `recommend` and regeneration rules and the reference detector move to M5, where those rules are built. M3 is done: every rule of the first three calls has a rejecting fixture and an accepted near miss, and the IMPL §3.8 property tests pass, with a whole-call determinism property added.
- **1 November 2026:** M4 started. IMPL §4 is written (IMPL v0.31, DM v0.20), and the M4 steps now follow its subsections in dependency order, each naming its `/implement-spec` argument. The export stays specified only and is built in M8.
- **1 November 2026:** the first M4 step covers the records of IMPL §4.4–§4.5 only; the other record types get their fields with their own steps. Building it settled `revisedBy`, single-rule `rejectedBy`, opaque ID suffixes, alias targets as record IDs and the content-notice fields (IMPL v0.32, DM v0.21).
- **1 November 2026:** the load-check step covers the record types the file schema accepts so far. The steps that add model calls, retained exchanges and the M5 records each extend the load checks for their types (IMPL v0.35).
- **2 November 2026:** M4 is done. The core and the storage adapter are built and tested; everything that needs a command moves to explicit M7 steps: opening a session under the lock, recovery on `resume`, interruption shown read-only, the stale-lock prompt, `purge-inputs` and `delete`. Records are appended and saved only through `HeldSession`, and load check 4 puts the first `generation_config` before every model call (IMPL v0.39–v0.40).
- **2 November 2026:** M5 started. IMPL §2.7, §2.11, §3.3.5, §3.3.6, §3.4, §3.5, §3.8, §3.9, §4.4, §4.9, §4.11 and §4.12 and DM §7, §9–§12 and §17–§18 were reconciled with M1–M4 (IMPL v0.41, DM v0.25). The M5 steps are reordered by dependency: assembly comes before `recommend` validation, which assembles each recommendation alone, and each rule's fixtures are written in the step that builds it, with a closing audit. M7 gains an explicit "regenerate recommendations" action.
- **3 November 2026:** M6's prompts step notes that the `recommend` prompt asks for commands and paths in inline code, because `REF-003` fails closed for plain-text commands (IMPL v0.46).
- **4 November 2026 (IMPL v0.51, DM v0.28):** target resolution (IMPL §4.4.2) moves from the change-propagation step to the selections step, because mutual exclusion compares targets in the active snapshot. Writing the `target_changed` invalidations stays with change propagation. Clashes between accepted selections are derived state that blocks final review (DM §9.2).
- **9 November 2026:** M6 started. The Claude API SDK is decided (ADR 0003), and IMPL §1.2, §1.8, §1.10, §3.6 and §3.7 were reconciled with M1–M5 and the current API (IMPL v0.55, DM v0.33). The M6 steps are reordered by dependency. New steps cover the budget estimate and price table, and request assembly and running the calls, which no step had. The live-run protocol is added, with `test/fixtures/live/NOTICE`.
- **12 November 2026:** the token check is built (IMPL v0.57): the check, the reduction order for every call, the call 1–2 reductions with their manifest record, the adapter's token count and model-limit lookup, and the `stage_skipped` record. The calls 3–5 order is a pure function until their requests are rendered, so running the check before each send moves to the request-assembly step.
- **15 November 2026:** the generation budget is built (IMPL v0.59): the price table, checked that day, the estimate, the cost after a call, and `checkBeforeSend`. There is no send path yet, so calling it before every send, retries included, moves to the retry step, with its tests. The live-run protocol compares the estimated cost with the Console's actual spend after each run.
- **18 November 2026:** the request-assembly step starts with the record format for calls 2–5 (IMPL v0.62), and is built in six commits: spec, rendering, request builders and scans, the core run API with the expansion wiring, the regeneration scan and output-limit raise, then the end-to-end test. Calls 2–5 number only the known facts sent in call 1. Prompt caching stays off, provisionally, and the rates script records how often call 2 runs. Placeholder prompts live in `test/fixtures/prompts/`, marked test-only.
- **21 November 2026:** the request-assembly step is done (IMPL v0.63): records rendered for calls 2–5, each call's request and manifest built, calls 1–5 run through the core API with the expansion round between calls 1 and 2, regeneration's scan, and the output-limit raise with its resend. An end-to-end test runs a full session on `test/fixtures/repos/end-to-end/` with a recorded response per call, under `test/fixtures/responses/<call>/sessions/`. The calls 3–5 manifest shape was settled with the developer (§1.13). The §1.7 rule for a match in the complete request becomes its own step.
- **21 November 2026:** the step for the scan of the complete request (IMPL §1.7) moves to just before the live-run tooling, so it is built before any request is sent to a live model.
- **21 November 2026:** `correctDecision` is added to core, so the M7 clarify step records changed answers through it.
- **21 November 2026:** `unmarkFinding` is added to core, for the M7 findings screen to take back a finding marked wrong (IMPL §4.5).
- **21 November 2026:** M6's prompts step covers releasing and loading the prompts; passing them to the CLI's model calls moves to a new M7 step. The schema and prompt histories move to JSON Lines files, which a CI job keeps append-only (IMPL v0.67).
- **22 November 2026:** the live-run tooling is built. The replay contract test becomes its own step, because replaying call 1 needs the repository's contents, which CI doesn't have, and how to rebuild a validation context without them isn't specified yet. Rebuilding call 1's context between phases stays live-run tooling; M7's resume specifies its own.
- **27 November 2026:** the first live run (ofetch, `ses_dd088742`) led to the reference detector `references/1.3.0` and `REF-003`'s decision route (IMPL v0.70, DM v0.35). Its other observations wait in `docs/LIVE_RUNS.md` as calibration candidates until all three repositories have run.
- **1 December 2026:** `skipQuestion` is added to core: the live-run script records a `null` answer as a skip, since the CLI never sends call 4 an open question. M7's clarify step uses it too.
- **6 December 2026:** M7 is cut to six slices: spec, skeleton, answer, recommend and review, apply, and the end-to-end test (IMPL v0.97). Each command runs one step. Every interactive step also takes a file. Approval is `apply --approve` with the exact hash. Editing wording, effort correction and `purge-inputs` are deferred past v0.1.0. The command name is `aea`, the package `ai-environment-architect`.
- **6 December 2026:** slice 1 approved with changes (IMPL v0.98): the command is `aea`, locks carry an owner token, file-driven steps record effort as unknown (`file_input`), and the answers file names `sessionId`. The six further deferrals are accepted and listed above. M8's round 2 re-runs go through the CLI, which exports what the live-run tools read, and M8 is done only after a live CLI session on each development repository.
- **6 December 2026:** M7 slice 2 is done. `start` records the snapshot alone, and analysis records the known facts before call 1, once per snapshot; analysis resumes from call 1 or at call 3, not in between (IMPL v0.99).
- **6 December 2026:** M7 slice 3 is done (IMPL v0.100). On a terminal, `answer` saves nothing until a summary of the decisions; a skip leaves the question open for `recommend` to record as skipped; corrections come through `--correct` or the file's `correction`.
- **6 December 2026:** after the slice 3 review, `answer` opens its effort interval at the first prompt and closes it at the summary (IMPL v0.101).
- **6 December 2026:** slice 4 done: `recommend` and `review`, with the review document, a/r decisions on a terminal and the selections file (IMPL v0.102).
- **7 December 2026:** after the slice 4 review, each review screen shows why, what it's based on and where the full evidence is, and a section clash names the heading (IMPL v0.103).
- **7 December 2026:** slice 5 done: `apply`, with freshness, the approval, the write and recovery (IMPL v0.104).
- **8 December 2026:** slice 6 done, and M7 with it: the acceptance test on kutt, the header first, the IMPL §2.12 tests, cost and effort in words, and the spec review's fixes (IMPL v0.105). Three §2.14 items are tested more narrowly than they ask; they're listed under M7's Done when.
- **16 December 2026:** calibration round 2 is prompts only, and one round: prompt caching and the `effort` comparison are deferred past v0.1.0, and if `SUP-001` still rejects more than 10% of the items proposed in calls 1–2 across the three re-runs, that goes in the README as a known limitation (IMPL v0.106).
- **17 December 2026:** calibration round 2 stops after kutt, by the developer's decision: the stopping rule already applied, so claude-code-action and ofetch are not re-run. M8's live CLI session requirement is met by kutt's round 2 run, with ofetch and claude-code-action covered by their M6 runs and the replay test. The dogfooding step becomes a recorded demo run on kutt.
- **18 December 2026:** README rewritten for v0.1.0, with `docs/KNOWN_LIMITATIONS.md` and `docs/V0.1.0_FREEZE.md`; ADR 0001's definition of done checked. The README status is updated; the `v0.1.0` tag is left to the developer.
- **18 December 2026 (later):** `aea export` built as the run export, with the privacy check, meeting ADR 0001's item 7; the evaluation projection moved to "Deferred past v0.1.0".
- **19 December 2026:** M6's calibration item closed with round 2's outcome: targets 1 and 2 not met, recorded as known limitations; the provisional values stay provisional for v0.1.0.
- **19 December 2026 (later):** v0.1.1 shows what the checks refused (IMPL §2.16), display only, by the developer's request.
