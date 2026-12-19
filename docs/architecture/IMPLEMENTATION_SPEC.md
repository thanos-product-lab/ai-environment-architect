# Implementation Specification

This is how the tool is built: how it picks files, what each command shows, how the model is called and checked, and how sessions are saved and exported. It's for anyone changing the code, and it's detailed enough to write tests from. The list of changes below runs for hundreds of lines, so skip to the [Contents](#contents) on a first read. Start with §1.1 Goals and §1.2 Call sequence for the overall flow, then §2.2 Commands for the CLI and §3.1 Principles for how the model's answers are checked. The records and rules this builds on are in the [Domain Model](DOMAIN_MODEL.md).

**AI Environment Architect · AI Product Studio**  
**Date:** 19 December 2026  
**Version:** 0.110  
**Status:** Implemented in v0.1.0 (tag v0.1.0, 19 December 2026). v0.1.1 (tag v0.1.1, 19 December 2026) added the display changes in §2.16. Later versions record changes below.

### Changes from v0.109

- **`REC-006`'s second detail has a rewrite (§2.16), by the developer's request of 19 December 2026.** "a fact cites the prescriptive finding A" now reads "it states a fact, but relies on A, which states a rule". Without the row, the alias replacement gave "the prescriptive finding the finding "…"". Display only.

### Changes from v0.108

- **What the checks refused is shown (§2.16, §2.2, §2.4, §2.7, §2.8), for v0.1.1, by the developer's request of 19 December 2026.** Display only, derived from the records every session already holds: the end of analysis and `recommend` print a summary of what code checked and rejected, by rule, with a plain-language label for each rule from one table; `recommend` lists each rejected recommendation with its rule and reason; the review document gains "Rejected by the checks", saying these were never offered for approval; `status` gains a `Checks` line and lists the unresolved items in words, never by ID. No validator, prompt, schema or session format changes, and replay is unchanged.

### Changes from v0.107

- **v0.1.0's export is the run export (§4.10, §2.2, §4.8), by the developer's decision of 18 December 2026.** `aea export [--session <id>] --out <dir>` writes the session as the live-run protocol exports it: `session.json` with its root replaced by the repository's name, the retained requests and responses, the content files, `review.md` when there is one, with the root in its header line replaced the same way, and `manifest.json`, whose calls now give their versions in the form `docs/V0.1.0_FREEZE.md` checks, with the session's generation settings. It reuses the live-run exporter, moved from `scripts/live/export.ts` to `src/core/export/run-export.ts`. It holds repository content, the retained exchanges included, and says so; `--include-excerpts` and `--include-inputs` are gone. The projection mapped to the Evaluation Requirements becomes §4.10.1, deferred past v0.1.0: the session file holds every record it would draw on. The export copies retained responses byte for byte, which §4.8 now allows; nothing is built from them.
- **The privacy check (§4.10), for `aea export` and `scripts/live-run.ts`.** To the forbidden values (the repository root, the storage directory, the home directory and the API key) it adds the host name, the user name and git's `user.email`, when set. A hit writes nothing, names the file and the kind of value, never the value, and exits with 3. The key and the email match exactly; a path matches exactly up to a path boundary, and a path of one segment, such as a home of `/root`, isn't checked. A host or user name matches exactly and only standing alone, a host name also without a trailing `.local`; one shorter than 5 characters, or a common account name, only in a home path, in an address (`name@host`, but not a package version such as `setup-node@v6`) or after `@`. The export also passes the secret scan (§1.7), as §4.10 already required, over each file and over each decoded string of a JSON file, since JSON's escapes can hide a match. `--out` is refused inside the storage directory too. Settled after the spec review, from the recorded fixtures: a user `node` and a home `/root` would otherwise have refused ofetch's and kutt's exports.

### Changes from v0.106

- **Printed commands name the session (§2.1), by the developer's direction.** Every command a message prints for a session, hints, next commands and `status --json`'s `next` included, carries `--session <id>`, so it works from any directory; round 2's run on kutt ran `aea` from the product repository, where a bare `aea recommend` finds no session. `start`'s "To send it for analysis:" puts its command on a line of its own, to stay within 80 columns, and `answer`'s closing lines, with questions left open, now read "`recommend` records them as skipped. To answer them first:" with the command on its own line. Wrapping never breaks a command in backticks across lines. Recovery's "To write it now" line after an interrupted apply carries the flag too. The `inspect <repo> --list` hint is kept: the command exists, and a test runs the hint as printed.
- **A rejected request shows the API's error (§2.12), by the developer's direction.** After `http_<status>`, the message adds the API's `error.type` and `error.message`, read from the failed call's retained response body for display only, on one line, with control and bidirectional characters removed, and cut to 300 characters together: "http_400 invalid_request_error: Your credit balance is too low…". The record's `error.message` stays code-written (§4.6), so the session format doesn't change. Only those two fields are shown, as the API sent them, never the request body or the key; the API's message may still repeat a value the request held. `HeldSession.readRetainedResponse` reads a response body only, never a request's. Without a retained body, or one that isn't an API error, the status is shown alone. §4.8's "for replay only" gains this one display-only reader. Round 2's kutt run showed only `http_400` for a credit-balance error.
- **A topic held back by an unreached question says why (§2.7, §2.8), by the developer's direction.** `recommend`'s overview said "waits on an open question" for a question never asked, because only a skipped question was named. It now says "its question was beyond the question budget of 5", naming the session's `questionBudget`, or, beside other blockers, "waits on a skipped question; another was beyond the question budget of 5". More than one such question reads "its questions were" or "others were". The review document's held-back list says the same for the question by name.

### Changes from v0.105

- **`answer --template` checks the stage (§2.6).** It is refused, exit 3, before analysis and for a finished session, and prints no file. `review --template` already checked its stage. Noted in the M7 spec review.
- **Prompt caching and the `effort` comparison deferred past v0.1.0, by the developer's direction (§1.2, §3.9).** Caching can't cover the context calls 1 and 2 share: a cache covers a request's prefix in order, tools, then the system prompt, then the messages, and our requests send no tools, so the shared context comes after each call's own system prompt. Covering it means restructuring every prompt. Comparing `effort` settings needs further paid live runs; `medium` stays the default. Neither is part of calibration round 2.
- **A `revise` may keep its block's tokens undeclared (§3.3.5, §3.9), `validate/0.34.0`, by the developer's direction.** In a `revise`, a path, command or identifier that the target block's own text holds as a token, with the same kind and matching form, may stay undeclared (`REF-001`) and needs no supporting excerpt (`REF-005`); a kept path must still be listed (`REF-002`). `add` and `remove` are unchanged, and there is no schema change. Kept tokens carry no reference in v0.1.0 (DM v0.42, §9.1), so apply's freshness check finds a `revise`'s undeclared paths again in its content and blocks on one that no longer exists (DM §11.1). Regeneration inherits the rule, for a `revise` action, an addition and a `keep`. A guidance-elaborating `revise` citing only a decision, such as claude-code-action's B-28, was otherwise rejected by `REF-001`, `REF-004` or `REF-005`. What is accepted changes, so the validator version increases. The three runs replay unchanged. Declaring kept tokens with the block as support is an open point for after v0.1.0, and so is a `revise` that keeps a token while making a new claim about it.
- **Prompts `recommend` 1.0.3 and `regenerate_recommendations` 1.0.3, calibration round 2, by the developer's direction (§3.7).** When new guidance elaborates or corrects what an existing block says, `revise` that block rather than add one beside it, keeping what the block says that still holds (claude-code-action `ses_fa6c4629`, `r2`, B-28). When a command is a known command fact, its reference's `support` is that fact, not another finding that mentions the command (kutt `ses_4c7e4dc7`, `r1`, `F-2` not `F-10`). And the rule of `validate/0.34.0`: in a `revise`, a token the target block already holds may stay out of `references` and needs no support, a kept path must still exist, and the new content still needs its own support. The validator, schemas and detector don't change.
- **The review document lists a `revise`'s kept tokens (§2.8), by the developer's direction.** Under References, "Kept from the existing block:" lists the paths and commands a `revise` keeps undeclared from its block, found as apply finds them (DM §11.1) and held by the block, each with its verification label, instead of "None." alone. Rendering only; the core helper is shared with apply, whose check of every undeclared path in a `revise` can only add blockers.
- **Prompts `analyse` 1.0.1 and `analyse_expansion` 1.0.1, calibration round 2, by the developer's direction (§3.7).** Every inline code token in a statement is in the lines cited for it, unless it is a path in the tree, and a statement about a file cites that file after round 1, `SUP-001` rejected 29 of the 124 items proposed in calls 1–2. `analyse_expansion` 1.0.1 also asks for `replace`, not `withdraw`, when a new finding takes a record's place, so `REV-001` keeps the record if the finding fails (ofetch `ses_dd088742`, `F-21`). The validator, schemas and detector don't change. `recommend` and `regenerate_recommendations` follow in 1.0.3, after the rule on tokens a `revise` keeps from its block (§3.3.5).

### Changes from v0.104

- **M7 slice 6, after the spec review.** `review` refuses (exit 3) while call 4 has no result validation kept, pointing to `recommend`'s fresh retry or to a new session, so it can't end the session as `no_change` (§2.2). `recommend` records the open questions' skips in the change that moves it to `running`, after the checks that refuse with exit 3, which then record nothing (§2.7). The resume message is dated by the session's last record before recovery, and names the call that was interrupted (§2.11). A file-driven step's effort interval has the stage the step ran at (§4.6). The answer screens wrap model text at 80 columns.
- **M7 slice 6, the header first (§2.1).** The data notice, a takeover's question and the recovery messages print after the stage, position and session line, which the command's screen then leaves out; `start` prints it before its progress lines, and `delete`'s header gives the session's position. `status` and `delete` drop their `STATUS ·` and `DELETE ·` prefixes, which took the line past 80 columns with a real session ID; the test harness's IDs are now as long as real ones.
- **M7 slice 6, cost and effort in words, by the developer's direction (§2.2, §2.9).** `status` and apply's DONE screen say cost as "$X", or "at least $X (N calls reported no usage)" when some is unknown, naming calls with no price, or still running, apart; and effort as "under a minute" or "about N minutes", with "at least" for a lower bound, and "not measured (answered from files)" when a step came from a file.
- **M7 slice 6, the acceptance test as built, by the developer's direction (§2.14).** Two passes: pass 1 from `start` to `applied`; pass 2 adds a correction after `review`, regenerates, and checks the first proposal's hash is refused. The written file is compared byte for byte with an expected file stored with the run, and the session's export must load in `live-rates` and replay cleanly in `live-replay`. The answer mapping gives an answer wider than its question's scope the question's scope.

### Changes from v0.103

- **M7 slice 5, apply, by the developer's direction (§2.2, §2.9).** A blocked apply now records the approval and one `blocked` attempt, as DM §11.2 orders, and exits with 3, not 1; each blocking change is listed with its rule, and the next step names `start`, since refresh isn't in v0.1.0. A warning is answered `[y/N]` on a terminal, replacing the typed "acknowledge"; without a TTY, `--acknowledge <n>` must equal the number of paths a refused run listed. An unsafe destination exits with 3. The success screen names the path written and the outcome.

### Changes from v0.102

- **The review screen's sources and the section clash (§2.7), by the developer's direction.** Each recommendation's screen now ends with "Why:" (the rationale, one line), "Based on:" (each source, briefly) and "Full evidence: review.md, recommendation N". A section clash names the section's heading and says how to keep this one.

### Changes from v0.101

- **M7 slice 4, recommend and review, by the developer's direction.** `recommend` records open questions as skipped before call 4, refuses when a file changed since the snapshot (exit 3), and ends with an overview by section: each recommendation's number, operation, kind and target, the held-back topics, and the next command. A stop says what works next, and sends the session back to `recommend`, `awaiting_user` (§2.2, §2.7). On a terminal, `review` asks for each recommendation in turn, `a` or `r`, replacing v0.100's list of numbers to accept; a clash is refused at the prompt, naming both recommendations, and one without current support is marked, with what to do (§2.7). The selections template's `choice` is `null` until filled in. The wording for clashes, assembly conflicts, stale recommendations, additions whose anchor is removed and emptied sections is set (§2.7). `review` with no recommendation, or none accepted, ends the session as `no_change`, exit 0, replacing the "no recommendations to decide" exit 3 (§2.2, §2.10). `review` is timed as one effort interval, as `answer` is. Call 5's fresh retry is left out of v0.1.0 (§2.12, §2.15). After the spec review: `continue` at `review` passes on `--selections` and `--template`; a file's problems print without the usage text; the §2.2 `review` row's exit 3 now names only what can reach it; the overview's "Before the first heading" group and no-change reason, and the `emptied` message's scope, are written down.

### Changes from v0.100

- **Slice 3 review by the developer: `answer`'s effort.** A terminal `answer` is timed as one effort interval: its `open` revision is saved on its own as the first prompt is shown, the only thing saved before the summary, and it is closed at the summary, in the change that saves the decisions, or alone on discard or quit. An `answer` killed in between, or one whose save fails, leaves it open, so resume closes it as interrupted and active effort is a lower bound, never a smaller known value (§2.2, §2.6, §2.13, §4.6; DM §13.2, v0.41). The interval's stage is the session's stage when `answer` runs, so a correction made at stage `review` counts as review effort. This replaces v0.100's per-prompt intervals written at the summary.

### Changes from v0.99

- **M7 slice 3, answer, by the developer's direction.** On a terminal, the questions are asked in ranked order, each followed by its scope, narrowed or kept, and its exceptions. Nothing is saved until a summary of the decisions, which can change any answer or discard them all; the decisions, and the prompts' effort intervals, are then saved in one change (§2.6). Skipping records nothing: the question stays open, and `recommend` records every question still open as skipped before call 4, as the live-run tooling did; an answers file's `null` answer does the same (§2.2, §2.6). The session moves to `recommend` after `answer` saves, also with questions left open, and `answer` can still answer them before `recommend`. `answer --correct <question>` makes a correction on a terminal, or the file's `correction` does. A file-driven `answer` records one `file_input` interval (§2.13). The effort intervals of a terminal `answer` are written with the decisions, not as each prompt is shown, so an `answer` that is killed before its summary saves no interval; this departs from §4.6's "written when the prompt is shown". The findings overview (§2.5) is built without the Commands, Structure and Conventions groups, which no record carries (§2.15). Questions keep their ranked order by their first revisions, since an `answered` revision is appended after the others. Each decision's `decidedAt` is when its exceptions were entered, not when the summary saved it. `q` at the scope or exceptions prompt drops that question's answer and goes to the summary. The position within a step ("Question 1 of 2", "Summary, before anything is saved", "What the analysis found:") goes on the line under the header, which a session ID of full length would push past 80 columns. An answers file's exceptions must each be at least one character; the live-run format allowed an empty string, which no recorded file uses.

### Changes from v0.98

- **M7 slice 2, the skeleton.** `start` records the session header, its state, the first `generation_config` and the snapshot only; analysis records the known facts and deterministic gaps before call 1, once per snapshot, so a retry doesn't record them twice (§2.2). `start` takes `--model`, `--effort` and `--max-cost-usd`, with their defaults, and reads the key from `ANTHROPIC_API_KEY`. The repository root is shown before the data notice, and the git state and model after it, since reading git state is reading the repository (§2.3). Analysis that stops goes back to `inspect`, `awaiting_user`; it resumes from call 1 while no call 1 has completed, at call 3 once one was sent, and not in between (§2.4, §2.15). `delete` exits with 1 when the lock is taken over at its prompt (§2.2). After the slice's review: the fresh retry of §2.12 is built for calls 1 and 3: a call whose every result failed validation stops analysis with exit 1, and `continue` sends the identical request once more (`analysisResume`, core's `freshRetryOf` run option); the token-fit gap, like the context's gaps, is recorded once per snapshot. A stop's message says what running `continue` again will do, by the resume rule. A stop that running again can't clear asks for a new session instead: the budget (naming the calls not run), and a request that doesn't fit the input limit. A truncated response says that running again sends the same request with the same limit. A fresh retry that doesn't complete has used the step's one fresh retry. After each call, the number of items validation left out is shown (§2.12). The expansion round is shown as counts of requests accepted and rejected. Call 2 with every result rejected doesn't stop analysis, an exception the developer accepted (§2.12, §2.15). Until slices 3–5, `continue` at `clarify`, `recommend` or `review` names the next command and exits with 3.

### Changes from v0.97

- **Slice 1 review by the developer.** The command is `aea`, the package `ai-environment-architect` (§2.1). Each lock records an owner token, checked before every write, so a process whose lock was taken over while it waited writes nothing (§2.11, §4.7). A file-driven step records an effort interval unknown with the reason `file_input`, saved with its `open` revision in one change, which makes active effort unknown, never zero; sessions meant to measure effort must be run interactively (§2.13, §4.6). `<cli>` was replaced everywhere, in the historical change entries too. The answers file names the session `sessionId`, with `runId` accepted as an old alias (§2.6). The extra deferrals of §2.15 are accepted.

### Changes from v0.96

- **M7's CLI (§2), decided with the developer.** One command per step on a session: `start`, `status`, `answer`, `recommend`, `review`, `apply`, `continue` and `delete`, each with its preconditions, records and exit codes (§2.2). Every interactive step also accepts a file: the answers format, until now the live-run's, made public, and a selections file. Without a file and without a TTY a step exits with 2. `review` writes a review document to the session directory and prints the proposed file's hash; `apply --approve <hash>` records the approval and writes. Prompts use `node:readline/promises`, and the diff uses jsdiff (ADR 0002). The stale-lock rule gains an age (§2.11, §4.7). The M7 acceptance test runs the whole CLI on kutt's snapshot (§2.14).
- **What this replaces in the earlier text:**
  - `init` and `resume` become `start` and `continue`. Every command that changes a session now resumes it (§2.11). `sessions` and `purge-inputs` are gone from v0.1.0.
  - Interactive steps no longer require a TTY: until now `init` and `resume` exited without one.
  - Approval moves out of final review. There was a `[y/N]` confirmation and "no non-interactive approval path". It is now `apply --approve` with the exact hash. That proves the approval names the content `review` proposed, not that a person typed it. There is still no `--yes`.
  - The one-at-a-time recommendation screen goes, with its keys, editing and "accept remaining". The review document and decisions by number replace it.
  - The diff no longer marks lines with `[R2]`. Each recommendation's own content is in the document instead.
  - A lock from another host could never be removed. It can now be taken over once it is 24 hours old, after the prompt.
  - These all go: the "What we read" keys `v`, `a` and `x`; marking a finding wrong (`w`); refresh after a blocked apply; the `[r] Retry` prompts, now running the command again; raising the budget or output limit, and skipping a stage, from the CLI; and correcting the effort total. §2.15 lists what is deferred.
  - The interrupted-apply retry is `apply --approve`, not a `[y/N]`. The prompt-library open point is closed.
- **Settled in the spec review.** After call 4, `answer`, `recommend` and `review` work at any stage before an outcome, so no session is left without a command that moves it on. A correction is "due" for regeneration by `seq` order alone, with no new field. `review` keeps its selections and proposal in one change, discarded when a check fails. `apply` checks freshness before it records the approval. The 24-hour age applies only to locks from other hosts. The acceptance test maps the recorded answers onto the new session's IDs and fakes the token count and model limit. How effort is reported for steps taken from files is left open (§2.15).

### Changes from v0.95

- **Round 1 hand checks.** §3.9 adds an open point: a prose clause that no cited line supports, from claude-code-action `f20`.

### Changes from v0.94

- **M6 close-out review.** §3.5 names the current validator, `validate/0.33.0`. §3.8.1 describes the replay of the three runs under it. §3.8 says `r4` passes under `references/1.5.0`. §3.9's calibrations point to calibration round 2 (M8). §3.3.2 step 3 says provenance gives each Evidence its basis before support runs. §3.8.1 says an added citation's excerpt is printed when the finding was accepted. Wording only: nothing accepted changes.

### Changes from v0.93

- **Open points from calibration round 1 (§3.9).** Absence within one file, claims spread across several citations, and partial duplication are added to §3.9 for calibration round 2 (M8). The `run: |` block-scalar gap was already there. The withdrawal ofetch `F-21` lost is a prompt item for round 2 (`docs/LIVE_RUNS.md`), not a rule: its reason doesn't name the finding that failed. Nothing accepted changes.

### Changes from v0.92

- **Outside paths are identifiers (§3.4), `references/1.5.0`, `validate/0.33.0`.** Calibration round 1, change 3b (`docs/LIVE_RUNS.md`). An inline code span that starts with `/` or `~/`, after trimming, names a path outside the repository. It is an identifier: it is never checked against the snapshot or declared as a reference, and like any identifier it must appear in an excerpt of a supporting finding or in a supporting decision (`REF-005`). A span such as `/src/a.ts` is therefore no longer an unlisted path that `REF-001` or `REF-002` rejects, but an identifier `REF-005` rejects unless support holds it as written. In bare text such a path stays a path, as before. The detector changes what is accepted, so the validator version increases too. In the replay, claude-code-action's recommend `r4` now passes: F-22's excerpt holds `/tmp/claude-execution-output.json`.

### Changes from v0.91

- **`SUP-003` and `SUP-004` judge only the model's own citations (§3.2.3), `validate/0.32.0`.** Calibration round 1, change 4d. A citation `SUP-R01` added anchors a token, and `SUP-001` and `SUP-002` see it, but it can't supply directive language for `SUP-004` or a quantifier's exception for `SUP-003`: a quoted phrase, a cited list or the basis that lets `SUP-003` apply. What is accepted changes, so the validator version increases. The three runs replay unchanged.

### Changes from v0.90

- **Citations code added are marked (§3.2.3, §2.5, §4.10; [`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §6.2 v0.39).** Calibration round 1, change 4c. An Evidence record that `SUP-R01` created records `added: { rule: "SUP-R01" }`, as a `CIT-R01` correction records its ranges. The findings screen's evidence view and the export show it as added by code. No new session format: the field is optional, so `schemaVersion` stays 2 and every saved session still loads; as in v0.70, a reader older than v0.91 refuses a session holding it at its record check. What is accepted doesn't change, so the validator stays `validate/0.31.0`.

### Changes from v0.89

- **`SUP-001` accepts a cited item's path or file name (§3.2.3), `validate/0.31.0`.** Calibration round 1, change 4b (`docs/LIVE_RUNS.md`). A statement token equal, exactly as written, to the path or the file name of an item the finding cites counts as present. It is checked before `SUP-R01`, so `SUP-R01` never adds a citation for such a token. What is accepted changes, so the validator version increases.

### Changes from v0.88

- **New rule `SUP-R01`, the anchoring correction (§3.2.3), `validate/0.30.0`.** Calibration round 1, change 4 (`docs/LIVE_RUNS.md`). When a statement's inline-code or path-like token is in no cited excerpt, isn't listed, and occurs exactly once in the sent lines of the items the finding cites, code adds a citation of that line instead of rejecting with `SUP-001`. It records the original and corrected citations. A token that occurs more than once, or nowhere in the cited items, is rejected as before. The added citation's Evidence lets the developer see the token at review. This is the second repair of model output, after `CIT-R01`. What is accepted changes, so the validator version increases.

### Changes from v0.87

- **Inline-code file names outside the snapshot are identifiers (§3.4), `references/1.4.0`.** Calibration round 1, change 3 (`docs/LIVE_RUNS.md`). An inline code span with no `/` that is path-like only as a known file, names no snapshot entry, and is more than one edit from every snapshot name is an identifier, checked by `REF-005` against the support, not a path that `REF-001` needs declared. A near miss of a real name stays a path and still fails. What the detector finds changes, so the detector version increases. It changes what is accepted, so the validator version increases too, to `validate/0.29.0` (§3.5). The known misses it adds are listed in §3.9.

### Changes from v0.86

- **`SUP-004` reads *keep* and *use … to* (§3.2.3), `validate/0.28.0`.** Calibration round 1, change 2 (`docs/LIVE_RUNS.md`). A documentation or guidance excerpt holding *keep*, or *use … to* within three words, as an imperative at the start of a clause now gives a prescriptive finding its directive, as with claude-code-action's "Keep such commands self-contained" and kutt's "use `npm` to install them". The words are `SUP-004`'s own, so `REC-007` and the rendered prompts don't change. What is accepted changes, so the validator version increases.

### Changes from v0.85

- **`SUP-003` reads YAML block sequences and only a key's or the root's list (§3.2.3), `validate/0.27.0`.** Calibration round 1, change 1c (`docs/LIVE_RUNS.md`). A YAML block sequence under one key now counts as a cited list, when the cited lines show where it ends or run to the end of the file. A list counts only if it is a key's direct value or the document's root list, so a list nested in another list doesn't. One preposition from a versioned list, just *on*, may now come between *only* and its list, as in "runs only on `develop`". v0.85 already required a list to lie entirely inside one citation's lines, and that is now stated. The support checks learn whether a citation runs to its file's last line from the call's items (§3.2.2).

### Changes from v0.84

- **`SUP-003` reads a cited list (§3.2.3), `validate/0.26.0`.** Calibration round 1, change 1b (`docs/LIVE_RUNS.md`). *Only* followed by inline-code tokens that name every element of one JSON array or YAML flow sequence, in a cited `.json`, `.jsonc`, `.yaml` or `.yml` file, restates that list, so it no longer counts. Examples are ofetch's "publishes only `dist`" with `"files": ["dist"]`, and "type-checks only `src` and `test`" with `"include": ["src", "test"]`. What is accepted changes, so the validator version increases.

### Changes from v0.83

- **`SUP-003` reads compounds, periods and quoted phrases (§3.2.3), `validate/0.25.0`.** Calibration round 1, change 1 (`docs/LIVE_RUNS.md`). Three kinds of quantifier no longer count: one inside a hyphenated compound (ofetch's "ESM-only" and "type-only"), *every* with a number and a unit of time (kutt's "every 30_000 ms"), and one quoted from a cited excerpt with two neighbouring words (claude-code-action's "add a host only when a workflow step needs it"). The check is on the cited excerpt, which code holds, not on the model's quote, which the excerpt contains. What is accepted changes, so the validator version increases. The replay report (§3.8.1) also shows each changed finding's citations, and the contract test lists the three outcome changes.

### Changes from v0.82

- **Replaying a live run (§3.8.1).** New section. Calls 1–2 of a saved run replay offline from the retained request and the session's records. Their validation context is parsed from what the call was sent, and checked against the recorded `contextHash`, manifest, expansion round and alias table. The tier membership is rebuilt from call 1's manifest. Each call is validated against its own input, with no cascade from call 1 to call 2. Replay measures validator changes only: a prompt change needs a live run. The calls 3–5 replay, built earlier for kutt alone, is described in the same section and now runs on every run, with the destination's bytes from the export's `content/`. The contract test covers every completed call of every committed run, against its recorded events with two listed differences in calls 4. The ofetch and kutt runs' calls 1–2, recorded under older validators, reproduce exactly under `validate/0.24.0`. No validator, schema, prompt or word list changes, so the validator stays `validate/0.24.0`.

### Changes from v0.81

- **Conflict resolution is derived (§4.4.2, §4.5, §3.2.6, §3.3.6; DM §6.5, §8.2), `validate/0.24.0`, `context-select/1.11.0`.** A conflict is resolved while a current decision answers a question whose `resolves` names it, or names it directly; its resolving decision is computed, never written, so a correction keeps it resolved by the new decision and a skipped or unreached question leaves it unresolved. Before, only a `resolved` revision written by `resolveConflict` resolved one, and no step called it, so in the kutt run C-1 stayed `[unresolved]` beside `Q-1 [answered · D-1]`, and its members F-13 and F-14 couldn't be support. The same records now give `REC-005`, `REC-008` and `HELD-001` a different answer, so the validator version increases; calls 4 and 5 render `[resolved · D-<n>]`, so the algorithm version increases. That version also covers the record rendering changed since 1.10.0 without an increase: the support line of v0.76 and the record references in rationale of v0.77–v0.79. The prompts don't change. A decision that resolves a conflict through its question now also unblocks a held-back entry the conflict blocks. The trade-off, that the model's `resolves` list decides what an answer resolves, is recorded in §4.4.2.

### Changes from v0.80

- **Held-back entries after a regeneration (§4.4.2).** The rule already made the current entries a union of call 4's and every later call 5's, so a call 5 that returns no `heldBack`, as the kutt re-run did, erases none of call 4's. It now says so: a regeneration only adds entries, since it is never sent the current ones. A test modelled on the kutt case pins it.
- **Unresolved items (§4.4.2, §2.8).** The review's "Still unresolved" list is now defined: current gaps no answered question resolves, unresolved conflicts, and skipped, unreached or open questions, derived from records alone. Before, nothing derived it, and DM §10 named only skipped questions, so an unreached question, or a skipped one no held-back topic names, such as the kutt run's Q-3, had no rule putting it in front of the developer.

### Changes from v0.79

- **A detail's model value is scanned and capped (§3.5).** The value a `REF-001` or `REF-003` detail names goes through the secret scan first, and a match is written `(withheld: <rule>)`; otherwise it is cut to 120 code points. What is accepted is unchanged, so the validator stays `validate/0.23.0`.

### Changes from v0.78

- **Stored alias text decodes exactly (§3.1, §3.2.1, §3.2.6, §3.8).** Storing a rationale's aliases records no event, so a property test now checks that the writing call's table recovers the model's exact text. Its first run found that a stored reference after a hyphen, as in `F-1-F-1`, wasn't read back, and would have been sent as a raw ID; a stored reference is now bounded as an alias in text is. What is accepted is unchanged, so the validator stays `validate/0.23.0`.

### Changes from v0.77

From the spec review of v0.74–v0.77, `validate/0.23.0`:

- **Aliases in text (§3.2.1).** Only the kinds the call's table holds are aliases in text, so `R-2` or `E-1` in call 4 is a word; an alias after a hyphen is one (`F-3-F-5`). A block reference stores which occurrence of its hash it is, since equal blocks share a hash. A reason is checked, after the action's target, but never stored, as no record keeps it. §3.1 now says what storing changes.
- **Sending stored references (§3.2.6).** A record ID is matched by its shape, so a hyphen after it isn't taken into it and the raw ID can't be sent. Rendering sees records appended to a log after an earlier render.
- **The affected set's scan (§3.3.6).** It reads a rationale's stored references as a placeholder: a record ID after `api_key =` matched `generic-assignment`.

### Changes from v0.76

- **Aliases in rationale and reason text (§3.2.1, §3.2.6, §3.1, §2.7), `validate/0.22.0`.** An alias a rationale or a regeneration action's reason names must be in the call's table (`ALIAS-001`), and is stored as the record ID or block hash it names. Sending, code writes each as the call's alias, or `[decision: superseded]` when it has none; showing, as a label with the record's text. Text validated earlier is resolved through its own call's alias table. In the kutt run, `R-1`'s rationale named `D-2`, the decision the correction later superseded, but call 5's `D-2` was another decision.

### Changes from v0.75

- **An `R` record's support line when none is current (§3.2.6).** It is written `support: (none current; superseded)`, with the reasons, instead of being left out. In the kutt run, `R-1`'s only support was the decision the correction superseded, so call 5 would have shown it with no support line.

### Changes from v0.74

- **`REF-001` and `REF-003` details name the value (§3.5, §4.10).** A `REF-001` detail names the first undeclared reference, or the first declared one not found, by kind and value; a `REF-003` detail names the command. Before, no detail named a value the model wrote, so the kutt run's `r1` and `r2` could be told apart only by replaying them: `r1` failed `REF-003` on `npm start`, declared with a finding whose only command evidence is a code excerpt, and `r2` failed `REF-001` on `Node.js`, read in plain text as a file name. The export hashes such a value as it hashes the item's text. What is accepted is unchanged, so the validator stays `validate/0.21.0`.

### Changes from v0.73

From the first kutt live run (`ses_4c7e4dc7`), `validate/0.21.0`:

- **`regenerate_recommendations` 1.2.0, without unions (§3.3.6, §3.7).** The API refused 1.1.0 with an HTTP 400, "The compiled grammar is too large". Each action is now one object, `action` from `keep`, `revise` and `drop` with an optional `revision`, and each target one object, `kind` with optional `block`, `heading` and `after`. The combinations 1.1.0's unions enforced during generation are checked after parsing, as two new rules: a revision only with `revise` (`REGEN-003`), and each target kind's fields (`REGEN-004`). They run after the item's limits and before its other checks, and an item that passes is checked in 1.1.0's form. `recommend` 1.1.0 is unchanged. Prompt `regenerate_recommendations` 1.0.2 says which fields each kind of target takes, and that only a `revise` has a `revision`.
- **Grammar size, a heuristic (§3.7).** A test counts each call schema's union alternatives and fails if any has more than `recommend` 1.1.0, the most of any schema the API has compiled live.

### Changes from v0.72

- **A reference's evidence at load (§4.4.1, §4.9).** Check 4 requires a reference's `evidenceId` to be one that an earlier revision of its `supportingFindingId` lists in `evidenceIds`. Before, it only had to exist. A finding's revisions all repeat its `evidenceIds` (check 3), so this is the evidence of the revision the call was sent. §4.11 lists the test.

### Changes from v0.71

- **Recommendation support and references at load (§4.9).** Check 4 now checks what the references table already listed for a recommendation revision: each support entry names a finding lineage or a decision; each reference's `supportingFindingId` and `evidenceId`, or its `supportingDecisionId`, exist; and the finding or decision a reference names is in the revision's support. A revision that failed validation has none of these. Before, only `producedBy` and `revisedBy` were checked.

### Changes from v0.70

- **A name that is both a snapshot entry and a script (§3.3.5, §3.9), `validate/0.20.0`.** An inline code span that is a path only because it names a snapshot entry, and would otherwise be an identifier, and that is also the name of a command known fact in the call's input, passes `REF-001` declared as a path or undeclared; undeclared, it is an identifier for `REF-005`. A runner word naming a directory, such as `docker`, would otherwise be a command, so it stays one to declare. The detector finds and classifies the same references, so it stays `references/1.3.0`; it only also reports which paths came from a snapshot name. From the ofetch run, where `test` is a directory and a `package.json` script. `.git` and other names that no fact uses stay a known over-detection. Corrects v0.70's wording: a declared `.git` is listed, so it fails `REF-004`, not `REF-002`.

### Changes from v0.69

From the first live run (ofetch, `ses_dd088742`), `validate/0.19.0`:

- **Reference detector `references/1.3.0` (§3.4).** An inline code span that exactly names a file or directory of the snapshot, any status, is a path, without a `/` or an extension, so `src` is found where the snapshot has it. A span that is only an extension or a glob with no `/` (`.ts`, `*.ts`) is an identifier unless a file has that name, as in bare text since 1.2.0. Fenced lines and bare text don't use the snapshot's names. A span that names a snapshot entry and also something else, such as a `test` script beside a `test` directory, is a path: a known over-detection, kept to fail closed (§3.9). The run's recommendations `r1`–`r3` failed `REF-001` under 1.2.0.
- **Commands a decision states (§3.3.5, §3.2.6, §4.4.1).** `REF-003` also accepts a command whose reference names a current decision, a `D` alias, when that decision's statement holds it as an inline code span exactly. `REF-004` requires the decision in the recommendation's support and rejects a path a decision supports. The reference records the decision, no evidence, and the verification `stated_by_developer`, never `found_not_run` (DM §9.1). The `recommend` prompt is unchanged for now, so the model isn't yet told it may.
- **No new session format (§4.9).** The `stated_by_developer` reference is a new form of an existing record, and `schemaVersion` stays 2, deliberately, so the live sessions already saved still load. Every format-2 session written before v0.70 is still valid; a reader older than v0.70 refuses a session holding the new form at its record check rather than as a newer format. Before v0.1.0 there are no such readers outside this repository.

### Changes from v0.68

- **A refused raise (§4.6).** Refusing a raised output limit appends no `output_limit_raised` revision and sends nothing; records the resend's scans withheld before the refusal stand.
- **The scan of the complete request (§1.7).** Only the validated records of calls 2–5 are left out when the complete request matches. A match in anything else is treated as one in code's fixed text, an internal error. The call is built and scanned again after each round, and a call-5 part left with no recommendation sends no call.

### Changes from v0.67

- **When a version is released (§3.7).** A prompt or schema version is released once it is on the remote main or has been sent to a live model, whichever comes first; before that, it may be edited in place.

### Changes from v0.66

- **Append-only histories (§3.7).** The released schema and prompt versions move from the tests into `src/schemas/history.jsonl` and `src/adapters/prompts/history.jsonl`, one JSON object per line. A CI job compares each with the push's previous commit, or a pull request's base, and fails if an existing line changed or was removed, so a released entry can't be edited to match a change.
- **Self-contained prompts (§3.7).** Every prompt is self-contained: it never refers to another call's prompt or to earlier steps. A test rejects such references.

### Changes from v0.65

- **Prompt templates (§3.7).** A prompt file is a template: every number and word list in its prose is a placeholder that code fills from the schema's limits and the validator's constants when the prompt set is loaded, so none is typed by hand. `promptHash` covers the rendered text, the system prompt as sent. A test keeps every released prompt version, append-only, and a test checks that each prompt covers the items below. The package ships `prompts/`, loaded relative to its install location. Items 2 and 3 now say which calls they apply to, since calls 3–5 have no `contentNotices` and create no citations, and item 9 asks for every command and path in recommendation content as inline code (§3.3.5).

### Changes from v0.64

- **Quoted attribute values (§1.6).** An item or destination header's quoted value, such as `path`, escapes U+2028 and U+2029 too, as tree names and the record format do, so a selected file whose path holds one doesn't break its header. The context can change, so `algorithmVersion` is `context-select/1.10.0` (§1.13).

### Changes from v0.63

- **Tree names (§1.6).** A name or link target written as a JSON string escapes U+2028 and U+2029 too, with the escape of the record format (§3.2.6), since `JSON.stringify` keeps them. The tree can change, so `algorithmVersion` is `context-select/1.9.0` (§1.13).

### Changes from v0.62

- **Manifest of calls 3–5 (§1.13, §3.8).** These calls send no context items, so their manifest keeps the same shape and describes what the call rendered: tier 4 alone, no items, the known-facts counts, the removed and withheld excerpts in `skipped`, files blocked since in `excluded`, and the hash of the call's own user content. `manifestVersion` stays 2.
- **Call 2's manifest (§1.13).** A blocked file's items leave their tier's counts; one that call 1's token check had removed keeps its `token-check:` entry in `skipped` and is in `excluded` too.
- **Token check (§1.10).** The findings whose excerpts calls 3–5 keep are stated: those an open question resolves, directly or as members of a conflict it resolves, and the support and reference findings of every current valid recommendation, sent or not.

### Changes from v0.61

- **Rendering validated records (§3.2.6, §3.2.1, §3.8).** The format for calls 2–5 is specified. Call 2 resends call 1's context as its token check left it, without blocked files, with the known-facts section rendered again without withheld facts, then the call-1 results, the expansion status and the `E` items. Calls 3–5 send framed sections in a fixed order: destination, tree, limits, findings, conflicts, questions, decisions, and for call 5 the affected recommendations and the change summary, whose lines are a closed list. Each record kind has its header and lines; a text field that could start a line of its own is a JSON string, and the delimiter escape applies once. A removed excerpt is `(excerpt not sent)`, a blocked or matching one `(excerpt withheld)`. Records and excerpts are scanned before numbering, and a withheld record gets no alias. `F` numbers the known facts sent in call 1 first, with their call-1 aliases in every call, a withheld fact's alias left unused; facts left out of call 1 are never sent. This closes the §3.9 open point on numbering. Other records are numbered without gaps by the `seq` of their first revision. The calls 3–5 excerpt reductions record the evidence ID, path and bytes. Paths follow the tree-name rule. Call 2's manifest describes its own known-facts section (§1.13).
- **Known facts (§3.2.5, §3.9).** A name or path holding U+2028 or U+2029 gives no fact, as one holding a control character doesn't, so facts render the same in every call. This closes the §3.9 open point. The rendered known facts can change, so `algorithmVersion` is `context-select/1.8.0` (§1.13).
- **Call-1 records (§3.3.3).** Call 2's `F` and `C` records are the current, aliased ones: the known facts sent in call 1, the accepted call-1 findings and the deterministic gaps, and the current call-1 conflicts. A record withheld before call 2 isn't among them, and gets no outcome.
- **Change summary (§3.3.6).** It counts the `target_changed` recommendations, which have no alias, rather than naming them.
- **Caching (§1.2, §3.9).** Prompt caching is off for every call, provisionally, instead of optional for call 2.

### Changes from v0.60

- **Expansion execution (§1.8).** The checks made as a request runs are rules, in order: `EXP-008` (changed since snapshot), `EXP-001` for a too-large file that holds a NUL byte or isn't UTF-8, `EXP-007` (a range past the end of the file), `EXP-010` (a `read` entry over `expansionEntryBytes`), the secret scan, then `EXP-009` (over `expansionBytes`); the first failure rejects the whole request. Range and search items have no outline; a read without ranges is excerpted by the file's kind. Search matches are whole lines, case-sensitive, at most 30, with 3 lines of context, and never resend lines the initial context sent. `E` items have no `tier` attribute. Call 2 gets a status line per request, with no content.
- **Expansion record (§1.8, §1.13, §4.4.1).** A new `expansion_round` record holds every request's outcome, rule and items, and is appended whether or not call 2 is sent; call 2's manifest refers to it by `expansionRoundId`. A round that returns no item sends no call 2 and records nothing as skipped. A secret match blocks its file for the rest of the session, as in §1.7, and the record lists the blocked files; call-1 findings left with no evidence outside them get a `secret_withheld` record. Loading checks that a round's call is an `analyse` call in the round's snapshot, that every `analyse_expansion` manifest names the round, and that `usedBytes`, request indexes and `E` IDs agree. The session format stays 2: a reader of an earlier version refuses the new record rather than misreading it, and nothing has been released.

### Changes from v0.59

- **Retry and failure policy (§3.6).** The loop is in core (`src/core/session/send.ts`), behind a sender port the adapter implements. Transport retries count per distinct request, so the schema retry has its own 3; the refusal and schema retries are each allowed once per step, and the fresh retry once. The schema retry's message is a second text block of the user turn, and its estimate adds 1 token per 3 bytes of the message to the count. A fresh retry keeps the step's refusal and schema retries used, sends the original request, and must follow the session's last send, of the same purpose.
- **Token budget (§4.6).** A model call records `estimatedTokens`, and a call whose usage is unknown counts it towards the token budget, as `estimatedCost` stands in for an unknown cost; the token check is impossible only when that estimate is unknown too. Before, any unknown usage made it impossible, so a transport retry was never sent under a token ceiling. ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) v0.34) A 200 whose body isn't a message is a server error. Every send is scanned before it goes, the schema retry's included. §4.6 gives the order of the reasons for an unknown cost. 408, 409 and 5xx have `error.kind` `server`; `retry-after` is whole seconds or an HTTP date. A budget that can't be checked also stops the send with `budget_reached`. The messages of `error` are fixed.

### Changes from v0.58

- **Cost and the price table (§3.6, §4.6).** A call's cost is priced by its returned model, the one billed; the requested and returned models are both recorded. A model missing from the table, an unknown returned model or any unknown usage count gives an unknown cost with a reason, and the budget stands in the call's estimate. Cache-write prices are those of the default 5-minute lifetime, and requests set no cache breakpoint or lifetime. The estimate and the check before a send are one core function, `checkBeforeSend`; the retry policy calls it before every send, retries included. A call is priced only from the table it records, and the reasons for an unknown estimate or cost are a closed list.

### Changes from v0.57

- **Token check (§1.10, §1.11, §1.15).** Agent configuration a call's token check removes gets the §1.5 gap, with the input limit as its cause, so its files are `not_inspected` from the start. Each such call records its own gap, with only its own removals, before it is sent. Call 2 starts from call 1's reduced context plus the expansion results, and applies its own reductions from there, recording only its own.

### Changes from v0.56

- **Token check (§1.5, §1.10, §1.13).** The request is re-checked after each removed item, and the check stops as soon as it fits. A failed count falls back to the byte estimate for the rest of that call's check. In call 3 every cited excerpt may be removed, since no question or recommendation exists yet. When call 1 still doesn't fit, the destination is the cause if the request fits without it, which stops the session with `destination_exceeds_input_limit`; otherwise it stops with `context_exceeds_input_limit`. The safety margin is rounded up. Removed items keep their IDs and are listed in `skipped` with `token-check:<step>`, and `tokenCheck.reductions` records each one. The byte selection is unchanged, so `algorithmVersion` stays `context-select/1.7.0`, and `manifestVersion` stays 2: no build has been released with a manifest whose `tokenCheck` is set. The counting method is an input of the context (§1.3), and §2.12 gains the two call 1 stops.

### Changes from v0.55

- **Session format 2 (§4.3, §4.9).** The records of v0.55 are the session format 2, so `schemaVersion` is 2 and the example messages follow it. Format 1 sessions are refused, as before v0.1.0.
- **Withheld corrections (§4.5).** A correcting decision withheld for a secret match still corrects its finding, so the finding the developer marked wrong is never sent again.
- **Interrupted counts (§3.5, §4.6).** An interrupted call's proposed count is unknown with the reason `interrupted`, as recovery already wrote it; the reasons are now a closed list.
- **Property order in the version history (§3.7).** `schemaHash` sorts keys, so it doesn't change when only the property order does. The test that keeps released versions also keeps an order fingerprint, so a reorder without a new version fails it.

### Changes from v0.54

- **Live documentation check for M6 (§1.10, §3.6, §3.7, ADR 0003).** Reconciled with the API version `2026-10-21` and SDK 1.4.0, as checked on 9 November 2026. Sampling parameters are gone, because the API rejects them. Thinking can't be turned off on the default model, so `effort` is always sent and recorded in `generation_config`, `medium` and provisional. Each call records `apiVersion`.
- **Failures (§3.6, §2.12).** The transient statuses and the backoff are stated, and the other request errors aren't retried. A refusal gets one identical retry with no message. Truncation fails without a retry, and `reservedOutputTokens` is provisional. The developer can raise it, within bounds code checks, with a `generation_config` revision whose reason is `output_limit_raised` (§4.4.1, §4.6, §4.9), so the §3.9 open point about needing a new session is gone. The SDK's own retries are off, so that every send is a recorded call.
- **Estimates and cost (§3.6, §4.6).** The budget estimate is defined. The API reports usage but no cost per request, so a known cost is always `estimated`, and each call records its price table's version and date. Domain model v0.33.
- **Token check (§1.2, §1.10, §1.13, §1.14).** Call 5 is in the call table, has a `reservedOutputTokens` (16,000) and follows the rules of calls 3–4. `generate_questions` goes up to 16,000, because the limit now also holds the model's thinking. The input limit comes from the Models API and is an input to selection (§1.3). The complete request is scanned before it is counted, because counting sends it (§1.7). Expansion results are never removed; a call 2 that still doesn't fit is skipped, recorded as `stage_skipped` with `unsentPurpose: analyse_expansion`, and the session continues with call 1's results (§4.4.1, §4.4.2).
- **Property order (§3.3.2, §3.3.5, §3.7).** The API has the model write required properties first, so optional properties come last in every object, and the generator refuses one before a required property. This is a rule about the schema sent: parsing stays independent of key order. The `analyse`, `recommend` and `regenerate_recommendations` schemas change in the M6 adapter step, with new versions.
- **Call 5 and the scan (§1.7).** Call 5's excerpts are handled like those of calls 3–4, and the recommendation content it would resend is scanned first. A recommendation that matches is invalidated as `secret_match` and left out of the call, and the invalidation records the secret rule, and the session continues (§2.12, §3.3.6, §4.4.1, §4.9). Any other item whose text matches is left out of the call and recorded as `secret_withheld`. Only a destination match stops a session. The export gives such text as a hash, so these sessions can still be exported (§4.4.1, §4.4.2, §4.9, §4.10).
- **Expansion (§1.8).** An expansion item's reason names the request by position, because requests have no key.
- **Retained exchanges (§4.8, §4.11).** The request and response bodies are kept as exact bytes, and headers, the API key included, are never retained or written to the session file.

### Changes from v0.53

- **Regeneration (§3.3.6, §4.4.1, §4.4.2, §4.11).** The changed decisions are the new one and those it supersedes, and a question's coverage includes its conflicts' members. After a refresh every current revision is checked alone again, re-anchored or not, against `REC-002`'s destination rule and `REC-003`, and one that fails is `target_changed`; the next completed regeneration's summary names it. `DUP-004` excludes the whole affected set of a split. A held-back entry is unblocked by the decision's question or its own conflict. Events named by an `R` alias count in rejections by rule (§3.5). Two actions on one target are all rejected (`REGEN-001`); an uncovered recommendation gets a `REGEN-001` event named by its `R` alias; a `keep` that fails revalidation records the rule on an event named by its `R` alias, and the action stays accepted. The cross-item order: `REGEN-001` for shared targets, `DUP-004`, `HELD-001`, then `REGEN-001` for coverage. A `revise` keeps its recommendation's operation (`REGEN-002`); a different one is a `drop` and an addition. An answer appends its decision before the question's `answered` revision, in one save. Proposing names accepted revisions whose support is no longer current (`stale`) and assembles nothing (DM §9.4). Validator `validate/0.18.0`. Domain model v0.32.

### Changes from v0.52

- **Apply attempts (§4.4.1, §4.9, §4.11).** The record's fields: the recorded freshness (`fresh`, `acknowledged` with its paths, or `blocked` with its blockers), `startedAt`, `endedAt` (known or unknown) and `error` with its reasons. Load check 8 also requires an attempt's `expectedOriginal`, `intendedHash` and `resultHash` to be its artifact revision's `original`, `proposedHash` and `proposedHash`. Domain model v0.31.

### Changes from v0.51

- **Usable approval (§4.4.2).** The latest review of the active artifact revision, if it is an approval of its `proposedHash`. A later rejection withdraws an earlier approval. Domain model v0.29.
- **Artifact load checks (§4.9, §4.11).** Check 3 numbers artifact revisions 1, 2, 3… in `seq` order. Check 4 requires an artifact revision's `original` to be its snapshot's destination, `absent` or its hash, each selected revision and decision to be named once, and its `decisionIds` to be exactly its selected revisions' decision support. A new check 9 assembles each artifact revision again from its snapshot's destination and its selected revisions, and requires the recorded content hash and attribution to equal the result.

### Changes from v0.50

- **Selection references (§4.9 check 4, §4.11).** Load check 4 requires a selection's `revisionId` to name a revision of its own `recommendationId`, and §4.11 lists the test.
- **Clashes (§2.7, §4.4.2, §4.11).** Current state derives clashes between current accepted selections, given the active destination's bytes, which must match its hash. Final review is blocked while one exists, and the CLI names the pair. A clash is not a load error. Domain model v0.28.
- **Exclusion reason (§2.7).** A `revise` of a heading against the removal of its section has the section reason, and its message. Two removals of one section are the same block.

### Changes from v0.49

- **Wording (§3.3.5, §3.8, §3.9).** `REC-007`'s sentence-start rule is restated in plain sentences, and §3.8 lists its emphasis and link-text cases. `REF-003` states that an excerpt's basis comes from its Evidence record. §3.9 records two open points: commands in CI, Dockerfile and recipe excerpts, now rejected unless known, and task-list boxes before a verb. No change to what is accepted.

### Changes from v0.48

- **`REC-007` and link text (§3.3.5), `validate/0.17.0`.** `[` is skipped before a sentence's first word, so a verb as link text, `[Use](x) pnpm`, begins its sentence. Removes that miss from §3.9.

### Changes from v0.47

- **Commands from excerpts (§3.3.5), `validate/0.16.0`.** `REF-003`'s excerpt route counts only excerpts whose basis is `documentation` or `existing_guidance`, and `REF-004` records such an excerpt for a command. A command seen only in code, such as an instruction planted in a source comment, is rejected unless a manifest defines it. Removes that risk from §3.9.

### Changes from v0.46

- **`REC-007` and underscore emphasis (§3.3.5), `validate/0.15.0`.** A closing run of `_` after a sentence's first word ends it, so `_Use_ pnpm` begins with *Use*, as `**Use** pnpm` already did; `use_case` is still one word.
- **`recommend` wording (§3.3.5).** Blank lines around content are ignored both by `REC-003` and at assembly, and the content is stored as written. `DUP-004` compares a new section's heading trimmed of spaces and tabs, as it is rendered (DM §9.3).
- **Open points (§3.9).** `REC-007`'s known misses: left pairing of backticks can hide prose inside a span, and a verb as link text (`[Use](x)`) isn't at a sentence start.
- **Domain model v0.27.** DM §6.4 states that gaps and, in the first slice, absence claims never support a recommendation.

### Changes from v0.45

- **`REF-003` fails closed for plain-text commands (§3.3.5), `validate/0.14.0`.** "Any arguments after it" applies only to a command found in code; a plain-text command must equal a known command exactly, or appear in an excerpt. Removes the decision from the §3.9 open point, and adds the planted-command risk of the excerpt route to §3.9. The `REF` rules join the validator.

### Changes from v0.44

- **`recommend` validation (§3.3.5), `validate/0.13.0`.** No recommendation may cite a gap (`REC-006`), and a `fact` may cite decisions. New rule `REC-010`: in the first slice an absence claim can't support a recommendation; an absence claim has no mode, so it falls to `REC-010`, not `REC-006`. `REC-004` applies to every operation. `REC-005`'s documented finding is one whose basis includes `documentation`, so a mixed basis qualifies. `REC-008`'s "only support" is defined. `REC-007` skips leading emphasis and opening punctuation before a sentence's first word, treats a sentence that begins with an inline code span as beginning with no verb, and splits list items and block quotes as the detector does.
- **Fixtures (§3.8).** A `block` or `after` target on an absent destination fails `ALIAS-001`, since there are no `B` aliases, not `REC-002`. New bullet: a recommendation citing a gap or an absence claim, with a `fact` citing a decision accepted.

### Changes from v0.43

- **Reference detector `references/1.2.0` (§3.4).** A bare word whose last segment is a known file name, or a name with a known file extension, is a path, so files at the root, such as `package.json` and `Makefile`, are found in plain text; a bare extension (`.js`) and a glob (`*.test.ts`) are not. Removes that miss from the §3.9 open point, and adds product names such as Node.js and lowercase file names used as words (`makefile`, `justfile`) to its known over-detection.

### Changes from v0.42

- **Reference detector `references/1.1.0` (§3.4).** The detector fails closed. Plain text gives commands for the runners that are rarely ordinary words, from the runner to the end of the clause; `make`, `just`, `task` and `go` count only in code. Spans are trimmed, and empty ones dropped. Runners match case-insensitively in code, and whitespace means Unicode `White_Space`. Fenced lines lose a leading `$ ` prompt. Markdown link targets are path tokens, with URLs as identifiers and fragments removed, and emphasis around a bare token is removed. Each reference keeps its value as written and a matching form, which `REF-001` compares. Removes the §3.9 open point on Markdown syntax in bare text.

### Changes from v0.41

- **Reference detector (§3.4).** Content is split into Guidance Blocks, and a list item's or block quote's content is split again, so a fence nested in a list item is a fenced code block. Inline code spans pair within one block. Fences are found as the Guidance Block parser finds them, fence lines are not content, and an indented code block gives nothing. Clarifications of `references/1.0.0`, which had no implementation before.

### Changes from v0.40

- **`recommend` targets (§3.3.5, `REC-002`).** A `section` target and a `newSection`'s `after` name a heading block. A heading may be revised as one line at the same level, and removing one removes its whole section. Only `newSection` without `after` is allowed when the round trip failed or the destination is absent. This settles the open point of DM §18.
- **`recommend` content (§3.3.5, `REC-003`).** Content is parsed with the Guidance Block parser. List markers must match, and the recommendation must pass assembly's checks when assembled alone.
- **`recommend` support and references (§3.3.5).** Support entries are typed, findings by lineage and decisions by record, with no evidence entries. `REC-007`'s sentences, `REF-003`'s known commands, `REF-004`'s evidence, decisions in `REF-005`, `REC-009` against the proposed list and `DUP-004`'s identity are exact. A rejected `noChangeReason` is kept as a failed item.
- **Regeneration (§3.3.6).** The affected set follows DM §12, including findings no longer current for any reason, and recommendations whose target no longer resolves are invalidated by code before the call. A new decision with an empty affected set calls the model only if it unblocks a held-back entry, judged as the entries stood before the decision. A failed action invalidates its recommendation as `not_reconsidered`. After a refresh, a re-anchored target is checked by `REC-003` again. A `revise` revision's `producedBy` is the call; invalidations by the call record it in `revisedBy`. `DUP-004` also compares with unaffected recommendations. Failed actions have their records.
- **Reference detector (§3.4).** Exact token classes, runners matched as whole words, fenced lines classified as inline spans are, bare text outside code only, versioned extension and file-name lists, URLs as identifiers, and a runner-prefixed span with no arguments is a path when it is path-like. Detector version `references/1.0.0`. Settles the §3.9 open point on `./scripts/build.sh`.
- **Records (§4.4, §4.9).** The fields a recommendation or apply-attempt revision may change; `producedBy` per recommendation revision; `revisedBy` on recommendation invalidations; target and attribution references; load check 4 for targets, against the snapshot of the revision that set the target, and for apply-attempt references; selections, accepted or rejected, that count only while their revision is current; validation events on failed developer edits; derived target resolution; current held-back entries across regeneration, which settles the §4.12 open point; `failed_item` collections `heldBack`, `actions` and `noChangeReason`.
- **Fixtures (§3.8, §4.11).** Cases for the new `recommend`, detector and regeneration rules, for selection and assembly, and verification items for target resolution, held-back entries, selections across revisions, load check 4's target clause and apply recovery.
- **CLI (§2.7, §2.11).** Wording for a section removal, its exclusion, and accepted recommendations that can't be combined. An interrupted apply whose write didn't happen retries under the existing approval.
- **Validation events (§3.5).** The cross-item order of `recommend` and regeneration; a rejected `noChangeReason` is named `noChangeReason`.

### Changes from v0.39

- **Load check 4 (§4.9).** Every model call comes after the session's first `generation_config`.
- **Failed saves (§4.7, §2.12).** A save that fails or is refused leaves the session as last saved, in memory as on disk: the change isn't kept, and the developer is told it wasn't saved. One change is saved at a time.

### Changes from v0.38

- **Retained model exchanges (§4.8, §4.9).** `purge-inputs` saves the `inputs_purged` record, which holds only the envelope, before it deletes `inputs/` and `responses/`, so a crash in between leaves a session that loads. Check 7 also requires a call's `retainedInputRef` to equal its input manifest's, both references to be `null` with `retainModelInputs` off, and the request reference to be set with it on. A purge "comes after the call" when it follows the call's first revision for the request, and the revision that added the response for the response. A retained file that is still there is checked even after a purge.

### Changes from v0.37

- **Load checks (§4.4.1, §4.9).** Each revisable type lists the fields a revision may change, and check 3 rejects a revision that changes, adds or drops any other field; a `generation_config` revision changes only the budget, with the reason `budget_raised` or `budget_confirmed`. Check 4 covers a model call's `inputManifest.snapshotId`, and requires `retryOf` to name a call with the same purpose and the previous attempt. Check 5 allows at most one current effort correction: each later one supersedes it.

### Changes from v0.36

- **Model calls and effort (§4.6).** `CallBudget` is defined: the limits in force and the spend the check counted, cost and tokens, each a total that may be unknown with its known parts. Unknown token usage makes the token check impossible, as an unknown cost estimate does. Raising or confirming the budget appends a `generation_config` revision, with the reason `budget_raised` or `budget_confirmed`, which settles the unknowns before it; a settled call counts its known parts, and any other revision settles nothing. On resume, the `interrupted` session state has status `ready` (§4.9). An effort interval in progress in a session a live process holds makes active effort a lower bound, with `inProgressIntervals`. An `interrupted` call's end, duration, usage and cost are unknown in the file too, and an interval's `leftAt` is never before its `enteredAt` ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) v0.24).

### Changes from v0.35

- **Storage location (§4.2).** A relative `$AI_ENVIRONMENT_ARCHITECT_HOME` is refused, not ignored, and an empty variable counts as unset. The storage check uses the native real path, which gives the file system's letter case, and resolves a storage directory that doesn't exist yet through its deepest existing ancestor.
- **Atomic writes, the lock and the data notice (§4.7, §4.9).** A save runs the load checks on what it is about to write and refuses a session that wouldn't load. A save also refuses a header naming another session, and syncs each new directory's parent. The lock is created through a hard link from a synced temporary file, so it never appears empty; a file system that refuses hard links stops the process with a message naming the storage directory, with no fallback. Only `init` creates a session directory. A process that may not be signalled counts as running; an unreadable lock is held by an unknown owner and isn't stale; a stale lock is moved aside and removed only if it is the one reported, otherwise put back; a signal is raised again after the lock is removed. An unreadable `notices.json` reads as no confirmations.

### Changes from v0.34

- **Load checks (§4.9).** Check 1 also rejects a file that isn't UTF-8 JSON, such as a truncated one. Check 5 also rejects superseding a revision whose status isn't current, such as a withdrawn finding, which the record log already refuses (§4.4.1). Check 7 also compares the destination's `hash` with its content. The schema (check 2) enforces how many evidence records a finding has; check 6 checks their kinds. A format refusal from a file that doesn't say which version wrote it names "an unknown version" and asks to update to the latest version.

### Changes from v0.33

- **Which records have `revisedBy` (§4.4.1).** Only findings and conflicts: they are the only records a model call revises. Decisions and selections record the developer as `actor`; questions change by the developer's answer or skip, or are marked unreached by code ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) v0.23).

### Changes from v0.32

- **Expansion settings (§4.4.1).** `generation_config` records `maxExpansionRequests`, `expansionBytes` and `expansionEntryBytes` (§1.8, §1.14), outside `settingsHash`, which covers the initial context only ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) v0.22).

### Changes from v0.31

- **IDs (§4.4.1).** An ID is a prefix, `_` and an opaque suffix from the injected `IdSource`, not necessarily a ULID: order comes from `seq`, never from IDs.
- **Who revised a record (§4.4.1, §4.5).** A revision appended by a model call records that call in `revisedBy`; `producedBy` stays the call that created the lineage. `revisedBy` is never repeated from the revision before ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) v0.21).
- **References (§4.4.1).** The alias table's `F` and `C` targets are record IDs: the revisions sent. A new row in the references table, so load check 4 covers them.
- **Content notices (§4.4.1).** The record's fields: `snapshotId`, `modelCallId`, the `item` alias, and the `path`, `fileHash`, `lineStart` and `lineEnd` code resolves it to, with the `description`.
- **Failed records (§3.5, §4.4.3).** `rejectedBy` holds the one rule that rejected the item: an item stops at its first rejection. Failed sub-items, such as citations, are in the validation events and in `proposed` ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) v0.21).
- **Unentered directories (§4.5).** An `absence_check` lists the shown directories in path order, then the withheld ones in hash order, so a hash's place says nothing about the hidden name.

### Changes from v0.30

- **Persistence and export (§4, new).** The storage directory, never inside the target repository; the session file; record and lineage IDs, revisions, superseding and which references name which; every record type and how it changes; derived state, completeness and current records; items that failed validation, kept with status `failed_validation`; conflict and finding revisions and corrected findings; `absence_check` evidence; model-call revisions, interrupted calls and the budget with unknown costs; effort as a lower bound; atomic writes and the lock; retained exchanges; schema versions, with no migrations before v0.1.0, and load checks; the export, with its mapping to the Evaluation Requirements and to completed, partial or failed ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) v0.20).
- **Basis of file-list evidence (§3.2.4).** `absence_check` evidence is `code_observation`, as `entry` evidence is.
- **Retained responses (§1.12).** Response bodies are retained with request bodies, under `retainModelInputs`, for replay only. `purge-inputs` and `delete` remove both (§2.2). The manifest example's retained input is `.json` (§1.13).
- **Failed items persisted (§3.5).** Every item rejected at the item or cross-item stage becomes a record with status `failed_validation`, its text as written and its rule IDs (§4.4.3). Validation events still hold no response text.
- **Current support (§3.3.5, §3.3.6).** `REC-001` also refuses support that the developer corrected or that belongs to an earlier snapshot, and a corrected finding puts its recommendations in the regeneration affected set.
- **Content notices (§3.3.2).** Recorded as their own records referring to the snapshot, not on the snapshot.
- **Session errors (§2.12).** Separate rows for a session saved by a newer version and one saved in an older format.
- **Export command (§2.2).** `--out <dir>`, which refuses a path inside the repository.

### Changes from v0.29

- **Basis of entry evidence (§3.2.4, §3.2.5).** `entry` evidence is always `code_observation`, whatever tier the file belongs to: it only observes that a file exists. A known fact about agent configuration is therefore `code_observation` ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) v0.19). `algorithmVersion` is `context-select/1.7.0`, because the rendered known facts change (§1.13).

### Changes from v0.28

- **Withdrawn reasons (§3.3.3).** The values use underscores, as `members_merged` does: `withdrawn_by_model`, `member_withdrawn`, `members_merged` and `sources_not_distinct` ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) v0.18 §6.5). They will be stored on conflict records, so they are settled before persistence.
- **Validator (§3.5).** `validatorVersion` is `validate/0.12.0`: the same response records the renamed reasons.

### Changes from v0.27

- **Tree markers (§1.6).** `[L]` marks a `listed_only` file too large to excerpt, which a line-range `read` can still fetch; the new `[N]` marks one that holds a NUL byte or isn't valid UTF-8, which is never sent (`EXP-001`, §1.8). `algorithmVersion` is `context-select/1.6.0`.
- **Conflict outcomes (§3.3.3).** `analyse_expansion` validation returns an outcome for every call-1 conflict: `kept`, `revised` with its new members, `replaced` by a new conflict, or `withdrawn` with its reason. A conflict that falls below two members only because one replacement stands for several of them is withdrawn with the reason `members_merged` ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) v0.17 §6.5). A response that fails the schema keeps every call-1 conflict. The call-1 records must be given in alias order.
- **Validator (§3.5).** `validatorVersion` is `validate/0.11.0`: the same response now records different conflict outcomes, so results under the two versions differ.

### Changes from v0.26

- **Ranking (§3.3.4).** Class 1 counts only unresolved conflicts. A question resolving only a resolved conflict and a qualifying finding ranks by the finding.
- **Conflict member changes (§3.3.3).** Any change to a call-1 conflict's member set runs `CONF-001` and then `SUP-005`, not only a replacement. A conflict that passes is revised by a new conflict revision that supersedes the old one ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) v0.16 §6.5).
- **Revision keys (§3.3.3, §3.5).** Revisions are named by position, `revisions/<n>`, so two revisions of one target can be told apart.
- **Call-1 records (§3.3.3).** `analyse_expansion` validation takes every call-1 record as a required input, with its kind and `producedBy`, matching the alias table exactly. Records code produced are always passed forward, so `DUP-001` drops a new gap that restates a deterministic one. `DUP-001` compares new gaps and absence claims with call-1 ones too. A conflict member naming a gap or an absence claim fails `ALIAS-003`. `REV-002` covers every record code produced, deterministic gaps included. One replacement may stand for more than one target.
- **`listed_only` reads (§1.6, §1.8, §1.15).** A file `listed_only` because it is too large needs explicit line ranges (`EXP-006`, new). One `listed_only` because it holds a NUL byte or isn't valid UTF-8 is never readable (`EXP-001`). The `[L]` legend and the passages on range reads say so.
- **Corrected-citation rate (§3.2.2).** The denominator is the citations that reached the citation check; citations proposed are recorded as a separate count.
- **Validator (§3.5).** `validatorVersion` is `validate/0.10.0`, for `EXP-006` and the changes above.

### Changes from v0.25

- **Static expansion checks (§1.8).** Stated as rules: `EXP-001` (each read path is a `read` or `listed_only` entry that is not withheld by name or blocked by its content, after the path normalisation of §1.11), `EXP-002` (a range starts after it ends), `EXP-003` (the request adds nothing the initial context didn't send), `EXP-004` (a search glob is well formed, under a scope root by its literal leading segments, and matches a searchable file directly or through a directory) and `EXP-005` (a search literal is line-safe text). The byte budget and execution stay with the expansion protocol.
- **`LIMIT-002` (§1.8, §3.3.4, §3.5).** New rule for items beyond a session limit: expansion requests beyond `maxExpansionRequests`, in response order, and questions ranked beyond twice the question budget.
- **Duplicates (§3.3.2).** A normalised statement is defined: NFC, every run of `White_Space` replaced by one space, trimmed, case kept. Two scopes are the same when both are `repository`, or both hold the same set of normalised paths. `DUP-001` extends to gaps (same statement, `gapType` and set of related paths) and absence claims (same normalised glob). `DUP-002` is a finding with a known fact's statement and scope.
- **Duplicates before conflicts (§3.3.2).** The duplicate rules run before `CONF-001`, and a reference to a dropped duplicate is redirected to the item kept, so a conflict of `f1` and its duplicate `f2` has one member and fails `CONF-001`. Members count once each.
- **Content notices (§3.3.2).** An unknown item fails `CIT-001`, as a citation does; an alias of another kind, or a local key, fails `ALIAS-003`. Step 2 leaves notice items to step 10.
- **Revisions (§3.3.3).** An `F` target is replaced only by an `f` key and a `C` target only by a `c` key (`ALIAS-003`). A second revision of the same target is rejected (`REV-003`). A replacement takes the replaced finding's place in every conflict that listed it, and `SUP-005` is checked again on such a conflict. New findings are also compared with the call-1 findings still passed forward (`DUP-001`). The cross-item order is `DUP-002`, `DUP-001`, `REV-003`, `CONF-001`, `SUP-005`, `REV-001`.
- **Questions (§3.3.4).** Validation runs first, then ranking of every valid question, then `LIMIT-002` beyond twice the budget, then the cut at the budget. A documented finding in an unresolved conflict is contested, so `Q-001` accepts it. A finding whose basis includes `documentation` is documented. `resolves` sets compare as sets.
- **Event order (§3.5).** Cross-item events follow the order the call's checks run, which the call sections state, not the order of rule IDs.
- **Validator (§3.5).** `validatorVersion` is `validate/0.9.0`, for `LIMIT-002`, `EXP-001` to `EXP-005`, `CONF-001`, `DUP-001` to `DUP-003`, `REV-001` to `REV-003` and `Q-001`.

### Changes from v0.24

- **Path normalisation (§1.11).** One rule for every path the model writes, in path fields (scope paths, gap `relatedPaths`, absence-claim `pathGlob`s) and as tokens in text (`SUP-001`, and the reference detector when it is built): one leading `./` and one trailing `/` are removed, and a path with a `..` segment names nothing. An absence claim on `./src/a.ts` is therefore rejected by `ABS-001` when `src/a.ts` exists.
- **Dot names (§1.11).** `*` and `**` match names that start with a dot.
- **Directories matched by a glob (§1.11).** A directory a glob matches covers everything under it, as a directory named without wildcards does, so `src/*` reaches `src/a/b.ts`.
- **`SCOPE-001` (§1.11).** A scope path or glob is accepted when it matches at least one listed path that is not withheld. Uncovered paths don't satisfy it.
- **Directories capture didn't enter (§1.11).** Defined exactly: symbolic links, and excluded, wholly ignored or unreadable entries that are directories or symbolic links.
- **`ABS-002` (§1.11).** Stated exactly: the glob's leading wildcard-free segments start with such a directory's, and the glob has segments beyond it. Accepted wording is fixed, including withheld directories and ignore rules not applied.
- **`ABS-003` (§1.11).** New rule: an absence-claim `pathGlob` holding a backtick, whitespace, a control or format character, or a `..` segment is rejected before the file list is consulted, because code copies the glob into the claim's statement.
- **Gap coverage (§1.11).** A related path that names a directory capture didn't enter, or a path under it, makes the gap `not_inspected`. A glob that only could reach one does so only when the directory may hide project content: unreadable entries, symbolic links and user exclusions, not default exclusions or ignored directories. So a `**/README.md` gap stays "missing" past `node_modules/`. Such a directory is recorded once, among the directories. Accepted absence wording still names every directory the glob could reach.
- **Sent in full (§1.11).** Every item of a file must agree on its line count. An empty file sent as an item is sent in full.
- **Validator (§3.5).** `validatorVersion` is `validate/0.8.0`, for `SCOPE-001`, `GAP-001`, `GAP-002`, `ABS-001`, `ABS-002` and `ABS-003`, and the path normalisation of path fields. `validate/0.7.0` was a draft of this version and was never released.
- **Analyse validation (§3.3.2).** Step 4 states `SCOPE-001` as §1.11 does, and step 6 includes `ABS-003`.
- **Reference detector (§3.4).** Uses the path normalisation of §1.11.

### Changes from v0.23

- **Known-facts section (§3.2.5, §1.3).** Known facts are rendered as their own section, first in the context, within `knownFactsBytes` (provisionally 10,000, at least the 40-byte frame) inside `initialContextBytes`. The context's gaps are ordered: selection, extraction, budget. Facts are tried in order and one that doesn't fit is left out; a deterministic gap says how many. The section is covered by `contextHash`.
- **Budget (§1.5, §1.14).** `initialContextBytes` is 310,000, so the tier caps are unchanged. The tier caps and `knownFactsBytes` together may not exceed it.
- **Token check (§1.10).** The known-facts section is never removed.
- **Input manifest (§1.13).** A `knownFacts` entry records the cap, bytes used, and facts sent and left out. `manifestVersion` is 2 and `algorithmVersion` `context-select/1.5.0`.
- **Aliases (§3.2.1).** `F` aliases appear in calls 1–5; the known facts sent are numbered first. In call 1 no field accepts them (`ALIAS-003`).
- **Test fixtures (§3.8).** Verification items for the known-facts section.
- **Inspect (§2.4).** The summary has a known facts row.
- **Provisional values (§3.9).** `knownFactsBytes`. **Open points:** which known facts calls 2–5 number first.

### Changes from v0.22

- **Test fixtures (§3.8).** Verification items for evidence basis and known facts.
- **Open points (§3.9).** U+2028 and U+2029 in command names, the justfile `private` word test, and justfile multi-line strings.
- **Known facts (§3.2.5).** Defined in full: which manifests and entries give facts, how commands are read from each format, the code-generated wording, scope, order, import resolution order and evidence. Existence facts carry `entry` evidence ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §6.2). Package-level manifests are read only in declared workspace members. A manifest that can't be read or parsed, and a fact that matches the secret scan, each give a deterministic gap.

### Changes from v0.21

- **Evidence basis (§3.2.4).** A file's tier for basis is the first tier whose patterns match it, and tier 1 only when no pattern matches and an import resolves to it, as §1.5 already selects. An import counts when it resolves to a `read` or `listed_only` entry. Selection still ignores imports that aren't candidates (§1.5), and a `listed_only` file is never read, so its own imports are not followed.
- **Open points (§3.9).** Documentation outside the tier 2 locations is `code_observation`.

### Changes from v0.20

- **Path tokens (§1.11).** A path written in model text, in a statement or in recommendation content, is matched against the file list after removing one leading `./`; `../` is never resolved. Defined once in §1.11, used by `SUP-001` now and by the reference detector and `REF-002` when they are built (§3.4). Excerpt and quote matching stay exact.
- **`SUP-005` (§3.2.3).** Every member finding must cite at least one file that not every other member cites, so no side rests only on shared sources. Removed from the open points (§3.9).
- **`SUP-002` (§3.2.3).** Any Unicode decimal digit (`Nd`) is a number, matched as written, not only ASCII digits.
- **Open points (§3.9).** The `SUP-002` line no longer mentions non-ASCII digits. Added: substring matching of path tokens in excerpts, and whether `./…` in recommendation content is a path or a command.
- `validatorVersion` is `validate/0.6.0`, because all three change what is accepted.

### Changes from v0.19

- **Support checks (§3.2.3).** The rules apply to finding statements, after provenance, on the evidence of accepted citations. Tokens, numbers and words are defined exactly, and the word lists are stated in full. Inline code and path-like tokens are checked only by `SUP-001`, not by the word and number tests. `SUP-005` counts distinct files, not items, because a context item and an expansion item can be the same file.
- **Provisional values (§3.9).** The `SUP-002` word lists.
- **Open points (§3.9).** Whether `SUP-005` should require each side of a conflict to have a source the other lacks, and counts the `SUP-002` lists miss.
- `validatorVersion` is `validate/0.5.0`.

### Changes from v0.18

- **Corrected-citation rate (§3.2.2).** Defined as `CIT-R01` events divided by citations proposed, per call, regardless of later merges or of the finding being rejected. Merged duplicates are the `CIT-009` entry of the rejections by rule. The rate is unknown, with a reason, when the response failed the schema or proposed no citations.
- **Provisional values (§3.9).** §3.9 is the single list of everything marked provisional, to calibrate against real responses in M6.

### Changes from v0.17

- **Duplicate citations (§3.2.2).** A citation with the same path and final range as an earlier accepted citation of the same finding is merged into it, with the new rule `CIT-009`. Overlapping but different ranges stay separate.
- **Uncounted characters (§3.2.2).** Provisional: format characters and combining marks (Unicode `Cf`, `Mn`, `Me`) don't count towards `CIT-007`'s minimum or its punctuation test, but must still match exactly.
- **Range length (§3.2.2).** Provisional: a final range longer than 40 lines is rejected, with the new rule `CIT-010`. Excerpts are never truncated.
- **Delimiter escape (§1.6).** The wording states the algorithm exactly, with examples, and a property test checks that reversing the escape gives back any text.
- **Unicode version (§3.5).** The test that pins the rule list also pins the runtime's Unicode version, so a Node upgrade that changes it fails until `validatorVersion` increases.
- **Event order (§3.5).** Within an item, a sub-item's events are in sub-item order, each sub-item's in rule order. This states what the pipeline already did.
- `validatorVersion` is `validate/0.4.0`.

### Changes from v0.16

- **Quote rules (§3.2.2).** A quote shorter than 12 code points, or made only of whitespace, punctuation and symbols, is rejected with the new rule `CIT-007`, checked first. Length is counted after the delimiter escape is reversed.
- **Citation aliases (§3.2.1–§3.2.2, §3.3, §3.3.2).** A citation's item not in the call's input is `CIT-001`, not `ALIAS-001`. An alias of the wrong kind, or a defined local key, is `ALIAS-003`. Either rejects the citation alone, and the alias step of `analyse` and `analyse_expansion` leaves citation items to the citation step.
- **File currency (§3.2.2).** Current hashes are read before validation, and a file that can't be read again counts as changed. Each `CIT-002` event records the path, so the session can mark the snapshot unstable.
- **Line-range correction (§3.2.2).** Overlapping occurrences count separately, and an occurrence never spans the omitted lines between two included ranges. A quote starting or ending with `\n` spans the lines on both sides of that break.
- **No citation left (§3.2.2).** A finding whose citations are all rejected is rejected with the new rule `CIT-008`.
- **Excerpts (§3.2.2).** An excerpt is the file's own text for the final range, as decoded for rendering, with lines joined by `\n`. A quote holding a lone surrogate, half of a character, is `CIT-004`.
- `validatorVersion` is `validate/0.3.0`.

### Changes from v0.15

- **Schemas (§3.3, §3.7).** Zod schemas live in `src/schemas/<call>.ts`, because the build compiles `src/` only. The JSON Schema sent to the API is generated by our own code within the subset structured outputs support, committed under `src/schemas/json/` in schema property order, and sent unchanged; `schemaHash` is the SHA-256 of its canonical JSON. A test keeps every released version's hashes. Limits the API can't enforce are checked by Zod after parsing.
- **Per-item limits (§3.3, §3.5).** A string length or array size inside one item rejects only that item, with the new rule `LIMIT-001`. Collection sizes stay at the schema stage. `validatorVersion` is `validate/0.2.0`.
- **Lengths (§3.3).** Lengths count Unicode code points. Every string field has a stated maximum, including paths and globs (512), aliases (16) and reference values (512).
- **Patterns (§3.3).** Response-local keys, line ranges, expansion ranges and `B` targets have patterns, so constrained decoding guarantees their form. Alias references have none, so `ALIAS-001` and `ALIAS-003` still reject single items.
- **Unions for conditional fields (§3.3.3, §3.3.6).** A revision's `replace` and a regeneration's `revise` are their own variants, so a required field can't be missing.
- **Expansion requests (§1.8, §3.3.2).** Their shape is defined. The schema's ceiling of 5 is also the ceiling of `maxExpansionRequests`.
- **Top-level strings (§3.3).** `noChangeReason`, which belongs to no item, is checked at the schema stage.
- **Counts (§3.3).** Arrays without a stated size have one: `support`, `resolves` and `blockedBy` 1–10, `references` at most 20, regeneration `actions` at most 30. `analyse_expansion` absence claims, conflicts and notices take the `analyse` limits.
- **Questions (§3.3.4).** The schema allows at most 20, because a schema can't depend on the session's question budget; the per-call check trims to twice the budget.
- **Regeneration split (§3.3.6).** An affected set larger than 30 is sent in several calls.

### Changes from v0.14

`algorithmVersion` is `context-select/1.4.0`, because the destination item changed.

- **Block aliases (§1.5, §1.6, §3.2.1).** `BLOCKS` lines show `B-<n>` aliases, numbered from 1 in document order, instead of block IDs. Code maps each alias to the block's ID and hash, so the model never sees or returns a block ID.
- **Alias rules (§3.2.1).** Aliases match exactly. Two new rules: `ALIAS-002`, a response-local key used twice in one response, rejects every item with that key; `ALIAS-003`, an alias of a kind its field doesn't accept, rejects the item. A reference to a local key whose item was rejected fails the referring item's own rule. Alias tables are numbered in an order the caller fixes, per call, and recorded on the model call.
- **Events (§3.5).** Schema-stage events use the item key `$response` and the rule `SCHEMA`, and their detail is the issue path and code only, never the received value. A citation's events name it as `<key>/citations/<index>`. A rejected citation drops only that citation; a finding is dropped when none is left, and an accepted finding records how many of its citations were dropped.
- **Validator version (§3.5).** `validatorVersion` starts at `validate/0.1.0`. Any change to what is accepted increases it, thresholds included, and a test pins the rule list to the version.
- **Schema retry (§3.6).** The retry message follows the schema-event rule: paths and issue codes only, with model-chosen path segments written `<key>`.
- **No response text in events (§3.5).** Item keys that aren't well formed are replaced by the item's position, and details never repeat an unknown value. After a schema failure, the proposed count is unknown, not zero.

### Changes from v0.13

Section 3 and §1.11 reconciled with M1 and M2 before M3. No existing rule ID changes.

- **Sent lines (§3.2.2, §3.3.2).** Only numbered `CONTENT` lines in an item's `included` ranges can be cited; header attributes, outline labels, `BLOCKS` lines and `…` lines can't. A citation or content notice on an item with no sent lines, such as an outline-only item, is rejected with the new rule `CIT-006`.
- **Path resolution and globs (§1.11).** Every path or glob in model output resolves as `listed`, `uncovered` (under a directory capture didn't enter, or through a symbolic link) or `unlisted`. Globs use the workspace pattern grammar of §1.5. `SUP-001`, `SCOPE-001`, `GAP-001`, `not_inspected` relabelling and absence claims all use this.
- **Gaps (§1.11, §3.3.2).** `GAP-001` rejects only unlisted related paths; uncovered ones make the gap `not_inspected`. A gap stays "missing" only if every file its related paths match was sent in full; otherwise it is relabelled with the new rule `GAP-002`, and code records the uninspected paths.
- **Absence claims (§1.11).** New rules `ABS-001` (an entry of any status matches) and `ABS-002` (the glob can match only inside uncovered directories). Accepted claims name the uncovered directories the glob could reach.
- **Excerpt awareness (§1.11).** Enforced by the citation rules: an outline entry is never evidence.
- **Evidence basis (§3.2.4).** Basis follows the tier the file belongs to, through the initial context or expansion, so imported tier 1 files and expanded agent configuration are `existing_guidance`.
- **Withheld paths (§1.11).** A path withheld by the secret scan doesn't satisfy `SUP-001` or `SCOPE-001`, and absence wording counts withheld directories without naming them.
- **Deterministic gaps (§1.11).** The tier 1 budget gap and the outside-repository import gap are `not_inspected` from the start.
- **Basis for `listed_only` files (§3.2.4).** Tier membership for basis is decided by pattern, whether or not the file is a candidate.
- **Content notices (§3.3.2).** Checked with `CIT-006` and `CIT-003`, like citations.
- **Known facts (§3.2.5).** Existing agent configuration includes imported files.
- **Verification and fixtures (§1.15, §3.8).** New cases for outline-only citations, coverage relabelling, absence claims, withheld paths and basis.
- **Open points (§1.16, §3.9).** Coverage of symbolic links and excluded directories is decided. Two checks are now open points instead of requirements: absence asserted in free text, and claims about omitted parts of a file that cite only sent lines. Neither had a deterministic check.

### Changes from v0.12

`algorithmVersion` is `context-select/1.3.0`, because ignored directories change capture and the tree.

- **Inspect preview (§2.2, §2.4).** `aea inspect [path] [--list | --json] [--debug]` prints the "What we read" summary without a session and sends nothing. The summary's rows note files not read for budget, and the mock-up's destination note is `CLAUDE.md (41 blocks)`. Exclusion rules record their group, so the "Not sent" line can count excluded files by kind.
- **Default caps (§1.5, §1.14), calibrated on the development repositories (M2).** `initialContextBytes` 240,000 → 300,000; tier 2 cap 60,000 → 70,000; tier 5 cap 80,000 → 130,000; tier 5 per-file cap 6,000 → 12,000; `maxSourceFiles` 24 → 32. Tiers 1, 3 and 4 are unchanged. The evidence:
  - The two smaller repositories used 48 KB and 88 KB of 240 KB. Only the per-file cap and the file limit bound them: a library's core file sent only its imports and one small declaration, and a web app stopped at 24 files with 136 KB of budget left.
  - The third repository filled tiers 1, 2, 3 and 5, skipping its main usage document and 100 source files.
  - These are settings, not algorithm, changes: `settingsHash` changes, `algorithmVersion` does not.

- **Ignored directories (§1.4, §1.6, §1.13).** Git lists ignored entries before capture. A wholly ignored directory is one `ignored` entry that capture doesn't enter, like an excluded directory, and the tree shows it as `name/ [ignored]`. Capture enters one only when an `includeIgnored` pattern could match inside it. Ignored files outside such directories are still hashed.
- **Git version (§1.4).** The minimum is 2.38. Git 2.38 to 2.43 can't be told not to fetch missing objects, so it runs without `--no-lazy-fetch` and refuses only a partial clone, detected from `extensions.partialClone` or a `remote.*.promisor` key. Git 2.44 or later reads partial clones as before.
- **Ignore rules in the snapshot and manifest (§1.4, §1.13, §2.4).** The snapshot records whether ignore rules were applied, or why not, separately from the git metadata. The manifest's `ignoreRules` is that record, and the summary names the reason.

### Changes from v0.11

Calibration on the development repositories (M2) changed the selection algorithm. `algorithmVersion` is `context-select/1.2.0`.

- **Inspect summary wording (§2.4).** The "Not sent" line names excluded directories as `node_modules (not entered)` instead of counting their files, which capture never does.
- **Tier 5 ranking and extensions (§1.5).** Files under `test`, `tests`, `__tests__`, `examples` or `fixtures`, and `*.d.ts` files, are rank 4 (`tier5:rank4:supporting`), taken in a second round-robin pass after every package's other source files. `.vue`, `.svelte`, `.astro`, `.hbs`, `.handlebars`, `.ejs` and `.njk` are source extensions, excerpted by whole lines.
- **Outline-only code items (§1.5, §1.6).** A source excerpt that would contain no declaration, only the import block or nothing, is sent as its outline alone, with every entry omitted. It takes no source file slot. On the development repositories, several excerpts held only imports, including the core file of a library.
- **Tier 3 order (§1.5).** Workspace definitions, task runners, package manifests, tooling configuration, then CI last. Reasons renumber to `tier3:group3:package-manifest`, `tier3:group4:tooling` and `tier3:group5:ci`.
- **Scan as selected (§1.3, §1.5, §1.7).** Each item is scanned as it is selected. A blocked file uses no bytes, item ID or source file slot, so the next candidate takes its place, and a blocked test example is replaced by the package's next test file. Before, blocked items were removed after selection without refilling, which let one false positive cost a tier a whole file's budget.
- **Secret rules (§1.7).** `secretRulesVersion` is `secret-scan/1.1.0`. `generic-assignment` also matches names containing `pass`, `pwd`, `key`, `credential`, `auth` or `private`, and requires a high-entropy value: 3.5 bits per character, or 3.0 for 32 or more hex digits. The thresholds miss about 0.1% of random 20-character base62 secrets, and no line in the three development repositories matched the new rule.
- **Ignored files (§1.4, §1.6, §1.8, §1.13, §2.3, §2.4).** The git adapter lists the files the repository's ignore rules match. They stay in the snapshot, hashed, with the status `ignored`, and are candidates for no tier and no expansion. The tree marks them `[I]`, and the manifest lists them and records whether ignore rules were applied. The setting `includeIgnored` keeps chosen ignored files as candidates. Without git, only the default and user exclusions apply, and the summary says so. Ignored files no longer count as untracked. `CLAUDE.local.md` and `.claude/settings.local.json` are excluded by default, and tier 1 no longer matches `CLAUDE.local.md`.

### Changes from v0.10

- **Destination blocks (§1.5, §1.6).** The destination item has a BLOCKS section listing each Guidance Block's lines and ID. Hashes are not sent, because code supplies them and the model never does. The section counts against `maxDestinationBytes`.
- **Tree format (§1.6).** The tree has a fixed format. A readable file that wasn't selected is marked `[-]`, and `[L]` is only for `listed_only` files. If even depth 1 doesn't fit, a one-line summary at depth 0 is used.
- **Secret paths and labels (§1.7).** A path that matches a rule is never sent: its tree names are withheld, including every segment a match spans, it is recorded as secret-blocked even when unselected, and records hold its hash (`pathHash`, `relatedPathHashes`). The scan also reads the raw item path and the uncut text of every cut outline label.
- **Selection version (§1.3).** `algorithmVersion` is `context-select/1.1.0`, because the destination item and the tree changed.
- **Manifest (§1.13).** Tier 4 has its own entry. Tier entries record `budgetBytes`. Withheld paths are recorded as `pathHash`. `retainedInputRef`, `tokenCheck` and `expansion` are `null` until those steps run.

### Changes from v0.9

- **Secret rules (§1.7).** The rule set is concrete: nine rule IDs in a fixed order, with their patterns. The first matching rule is recorded. A generic-assignment value is at least 20 characters with a digit and a letter, and an unquoted one has no dot unless it is a JWT. A connection-string password that starts with `$`, `{`, `<` or `%` is a reference, not a literal. Every rule works within one line, and the scan covers the whole rendered item.
- **Blocked items (§1.7).** Removing a blocked item keeps the other items' IDs, and tier usage counts only what remains. Gap statements are scanned, and an import is scanned before it is cut.
- **Fixtures (§1.7).** Committed fixtures must not look like real credentials. Tests build matching values from fragments.

### Changes from v0.8

- **Tier filling (§1.5).** A tier tries every item in its order; later items that fit are still included. Each file belongs to the first tier that matches it. A file whose smallest possible rendering can't fit is skipped without being read. The five tier caps may not add up to more than `initialContextBytes`.
- **Destination size (§1.5).** `maxDestinationBytes` limits the rendered item. A destination larger than the tier 1 cap is still included, and tier 1 passes nothing down.
- **`@path` imports (§1.5).** Only Markdown files are scanned. The import syntax is defined, and code spans are ignored as well as code blocks. An imported file that a later tier matches stays in that tier.
- **Name lists (§1.5).** Tier 2, 3 and 5 names, Markdown extensions, excluded documentation, test patterns and ranking stems are fixed, and part of `algorithmVersion`. Names in tiers 2, 3 and 5 match ASCII case-insensitively; tier 1 names match exactly.
- **Packages (§1.5).** Workspace members are read from `package.json`, `lerna.json` and `pnpm-workspace.yaml`, with a defined glob syntax. A member directory must contain a `package.json`, as in npm and pnpm. Source files outside every package form a root package.
- **Reasons (§1.5).** Item and skip reason strings are fixed.
- **Import gaps (§1.5).** The import named in the gap statement is cut to 80 code points.
- **Verification (§1.15).** The destination rule has four causes, not three.

### Changes from v0.7

- **Declaration patterns are versioned (§1.3, §1.6, §1.13).** They have their own `declarationPatternsVersion`, part of `settingsHash` and the manifest, because changing them changes the context.
- **Excerpts fit rendered bytes (§1.6).** A cap or budget limits the whole rendered item: header, outline, line numbers and content.
- **Nested Markdown sections (§1.6).** A section that doesn't fit is split into its own text and its subsections, each tried in turn.
- **Line-prefix outline (§1.6).** Excerpts taken as whole lines from the start have an outline of two line ranges.
- **Rendering details (§1.6).** Lines, labels, quoted attributes, `…` lines and the reversible delimiter escape are fixed. The rendering example now follows them.
- **Blank leading lines (§1.6).** All-blank lines before the first heading or declaration are neither outlined nor sent. A decorated declaration is outlined at its first decorator line.
- **Verification (§1.15).** The excerpt item matches the split-section and blank-line rules.
- **Open point (§1.16).** Where the destination's Guidance Block IDs and hashes go in the rendered item.

### Changes from v0.6

- **Tree markers (§1.6).** `[>]` marks a symbolic link, shown with its target. `[U]` marks an unreadable entry. Removed from the open points.
- **`@path` imports (§1.5).** Imports in tier 1 files are followed recursively, inside the repository only, ignoring imports in code blocks, and safely through cycles. Imported files join tier 1 as `existing_guidance`. An import that points outside the repository creates a deterministic `gap` finding. Removed from the open points.

### Changes from v0.5

- **List item shape (§3.3.5).** `REC-003`: a `revise` of a `list_item` block must keep the target's marker and indentation, which the snapshot records ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §7).
- **`listed_only` reasons (§1.4).** Files containing a NUL byte or not valid UTF-8 are `listed_only` with that reason, as the snapshot already records them. A destination in that state is `unavailable`.
- **Open point (§1.16).** Files that the root `CLAUDE.md` imports with `@path` are existing guidance, but tier 1 doesn't select them.

### Changes from v0.4

- **Git metadata (§1.4).** How capture reads the commit and tree without trusting the repository: which commands run, the environment, the minimum git version, and how the working tree is compared.

### Changes from v0.3

- **Exclusion rules made exact (§1.4).** A pattern grammar, the binary and media extension list, case rules, secret-bearing names matching directories too, and no exclusion by `.gitignore`. The root `CLAUDE.md` is never excluded. Excluded directories are listed once and not entered, so the tree shows no count for them.
- **Snapshot capture (§1.4).** The repository is observed twice and compared, with one retry, and is never written to. Symbolic links are listed, never followed. The remaining symbolic-link race is stated.
- **Unavailable destination (§1.5).** A fourth reason to stop before any model call: the snapshot records the destination as `unavailable`.

### Changes from v0.2

- Section 3, model calls and schemas, is new. It defines the split between model judgement and code-established facts, citation provenance with a narrow recorded line-range correction, support checks that are separate from provenance, per-call contracts for five calls, the validation pipeline, and retry policy.

**Builds on:** [Domain Model](DOMAIN_MODEL.md) v0.6, [ADR 0001: Standalone TypeScript CLI](../decisions/0001-standalone-typescript-cli.md), [Product Evaluation Requirements](../product/EVALUATION_REQUIREMENTS.md).

**Command name:** `aea`, the `bin` of the package `ai-environment-architect`.

### Changes from v0.1

Section 1:

- **Structure-aware excerpts.** Documents are included as complete sections, and code as complete top-level declarations, each with an outline of what was left out. Expansion can request line ranges (§1.6, §1.8).
- **Full-request token check.** The complete request is checked against the model's input limit before sending, with a deterministic reduction order (§1.10).
- **Narrow absence claims.** Accepted absence claims are worded by code as "no files matched this pattern within the inspected scope" (§1.11).
- **Secret scan scope.** Narrower promise; the scan now covers every source sent in every call (§1.7).
- **Destination size rule.** One explicit rule: if the full destination cannot be included safely, the session stops (§1.5).
- **Tree after selection.** The tree is rendered after content selection, so its markers are accurate (§1.3).
- **Replay defined.** Exact model inputs are retained locally under an explicit policy (§1.12).
- **Test reserve.** Tier 5 reserves space for one test example per package (§1.5).

Section 2, CLI interaction, is new.

## Contents

1. Context selection
2. CLI interaction
3. Model calls and schemas
4. Persistence and export

---

## 1. Context selection

### 1.1 Goals

1. **Reproducible:** the same snapshot, settings and model produce byte-identical initial context.
2. **Explainable:** every included item has a recorded reason, and every omission is visible.
3. **Bounded:** selection has a fixed byte budget, and every request is checked against the model's token limit.
4. **Careful with secrets:** excluded paths never leave the machine, and content matching known secret patterns is blocked before every call. Pattern matching cannot detect every credential; the product says so.
5. **Honest about coverage:** something the model did not read is never treated as something that does not exist.

### 1.2 Call sequence

| # | Call | Receives | Produces |
|---|---|---|---|
| 1 | `analyse` | Initial context (§1.4–§1.6) | Candidate findings, gaps, conflicts, absence claims, optional expansion requests |
| 2 | `analyse_expansion` *(optional, at most once)* | Initial context, validated results of call 1, expansion results (§1.8) | Additional or revised candidate findings, gaps, conflicts, absence claims |
| 3 | `generate_questions` | Validated findings, gaps, conflicts; their cited excerpts; directory tree; destination blocks | Candidate questions |
| 4 | `recommend` | Validated findings, gaps, conflicts; cited excerpts; confirmed decisions; question statuses; directory tree; destination blocks with IDs (code supplies their hashes) | Candidate recommendation revisions |
| 5 | `regenerate_recommendations` *(optional, when a change affects recommendations, §3.3.6)* | Everything `recommend` receives, the affected recommendations and a code-generated summary of what changed | Keep, revise or drop decisions on the affected recommendations; new recommendations |

Rules:

- Deterministic validation ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §6.2, §9.1, and §1.11 below) runs after every call. Calls 2–5 receive **only validated material**. Rejected output is recorded on the model call and never passed forward.
- Calls 3, 4 and 5 do not receive the raw initial context. Their source content is limited to excerpts cited by validated evidence, plus the destination blocks.
- Every call passes through the secret scan (§1.7) and the token check (§1.10) before it is sent.
- Requests set no cache breakpoint or lifetime, so prompt caching is off (deferred past v0.1.0, §3.9). Each call has its own system prompt and schema, so only repeated sends of one call could share a prefix; calls 3–5 send the sections that change least first (§3.2.6), so that stays possible.

### 1.3 Construction order and determinism

Context construction is a pure function:

```text
context = select(snapshot, settings, algorithmVersion, modelTokenCount, modelContextLimit)
```

It runs in this order:

1. Build the candidate set (§1.4).
2. Select and excerpt content for tiers 1, 2, 3 and 5 (§1.5, §1.6), running the secret scan (§1.7) on each item as it is selected. A blocked file is not included and uses no bytes, item ID or source file slot, so the next candidate in that tier's order takes its place. Tier membership, packages and `@path` imports are planned from the snapshot before any item is scanned, so a blocked file can still shape them: a blocked `package.json` still defines its package, and the imports of a blocked tier 1 file are still followed. Every file they bring in is scanned on its own before it is included.
3. Scan the selected items and gap statements again (§1.7). This repeats step 2's check, so the guarantee doesn't depend on it; anything it finds is removed without refilling budgets.
4. Extract the known facts (§3.2.5), using the tier membership, imports and declared workspace members planned in step 2, and render the known-facts section within `knownFactsBytes`. Each fact's statement and excerpt is scanned as the fact is made; step 3 doesn't repeat that, and the scan of the complete request before it is sent covers the section like everything else (§1.7).
5. Render the directory tree (tier 4) from the full file list, with markers reflecting the final selection.
6. Join the known-facts section and all items in tier order 1, 2, 3, 4, 5 (§1.6).
7. Assemble the complete request and run the token check (§1.10). Apply deterministic reductions if needed; tree markers are updated for any removed items.

Determinism requirements:

- **Inputs** are only the snapshot (file list, hashes, live content verified against snapshot hashes), settings, and the token count and input limit reported for the selected model, or the byte estimate when a count failed (§1.10). Nothing else: no filesystem enumeration order, modification times, environment, locale, randomness or model output.
- **Path order** is bytewise ascending order of repository-relative, forward-slash, UTF-8 paths. Every "in order" in this section means this order unless stated otherwise.
- **Budgets are in bytes** of rendered UTF-8 context. Byte selection is independent of the model. The token check (§1.10) is the only model-dependent step, and it can only remove items, never add them.
- **Settings are versioned.** `settingsHash` is the SHA-256 of the canonical JSON of the effective settings, `algorithmVersion`, `secretRulesVersion` and `declarationPatternsVersion`.
- **Content is verified.** When a file is read for context, its hash must match the snapshot entry. A mismatch aborts construction and reports the snapshot as unstable ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §6.1).
- **Verification:** `contextHash`, the SHA-256 of the rendered context, must be identical across runs for the same snapshot, settings and model, where the same model includes the input limit reported for it and the counting method (§1.10). This is a required test.

### 1.4 Candidate set

A file is a **candidate** for content inclusion when all of these hold:

- it is in the snapshot, not matched by an exclusion, and not `ignored` (below);
- it decodes as UTF-8 and contains no NUL bytes;
- its size is at most `maxReadableFileBytes` (default 262,144). Larger files are `listed_only`: they appear in the tree, but their content is included only through a line-range expansion (§1.8).

A file that is not excluded but fails the size or content rules is `listed_only`, with the reason `too_large`, `contains_nul` or `not_utf8`, checked in that order. A root `CLAUDE.md` that would be `listed_only` is recorded as an `unavailable` destination instead ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §7).

**Default exclusions** (user exclusions are added to these):

- Version control and tooling state: `.git` (a directory, or the `gitdir:` file of a linked worktree or submodule), `.hg/`, `.svn/`
- Dependencies: `node_modules/`, `vendor/`, `.venv/`, `venv/`, `__pycache__/`, `.pnpm-store/`
- Build output: `dist/`, `build/`, `out/`, `.next/`, `target/`, `coverage/`, `.turbo/`, `*.min.js`, `*.map`
- Lockfiles: `package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `poetry.lock`, `uv.lock`, `Cargo.lock`, `Gemfile.lock`
- Secret-bearing names: `.env`, `.env.*` (except `.env.example` and `.env.sample`), `*.pem`, `*.key`, `*.p12`, `id_rsa*`, `*.keystore`, `credentials*`, `secrets*`
- Personal agent configuration: `CLAUDE.local.md` (at any depth) and `.claude/settings.local.json` (at the root). These are a developer's own files, usually git-ignored, and never project guidance.
- The product's own session storage, if located inside the repository
- Binary and media types by extension

Exclusions are recorded in the snapshot and the manifest. Excluded directories appear in the tree once, with no children and never by content (tier 4, §1.6); capture does not enter them, so there is no count.

**Ignored files.** Files the repository's ignore rules match are not excluded, because capture doesn't parse ignore files itself. Before capture, the git adapter (below) lists the untracked entries git's ignore rules match, with `--directory`, so a directory whose whole content is ignored is one entry. Capture then records them as `ignored`:

- An `ignored` entry is an untracked path matched by git's standard ignore rules: `.gitignore` files at any depth and `.git/info/exclude`. No excludes file is read, neither the user's global one (git runs without the user's configuration or `HOME`) nor one the repository's config names (`core.excludesFile` is overridden, below).
- A wholly ignored **directory** is one entry, like an excluded directory: capture doesn't enter it, so its contents are neither listed nor counted. The tree shows it as `name/ [ignored]`.
- An ignored **file** that git lists on its own (outside a wholly ignored directory) is readable, and would otherwise be `read` or `listed_only`. It stays in the snapshot with its hash and size, so coverage and freshness still see it, but it is a candidate for no tier and no expansion (§1.8). The tree shows it as `[I]`.
- The destination, excluded entries, symbolic links and unreadable entries are never `ignored`; exclusions are applied first. A tracked file that an ignore pattern matches stays a candidate, as it does in git.
- Untracked files that no ignore rule matches stay candidates.
- The setting `includeIgnored` (§1.14) lists patterns, in the exclusion grammar below, for ignored files to keep as candidates: such a file keeps its `read` or `listed_only` status. A pattern matches the file's path, or, with a trailing `/`, any directory above it, so `logs/` keeps every file under `logs`. It is a snapshot setting, so it is part of `settingsHash`. Capture enters a wholly ignored directory when a pattern could match inside it: an unanchored pattern, which can match at any depth; a pattern that covers the directory or a directory above it; or an anchored pattern whose leading segments match the directory's path. Inside, files the patterns don't keep are `ignored` and hashed.
- Ignored entries are listed once, before capture's observations, so the stability check doesn't cover them: an ignore file edited during capture can give an `ignored` set that doesn't match the ignore file's hash in the snapshot, and an ignored file or directory created during capture, such as a log a running process writes, is not identified and stays a candidate. It is still secret-scanned before anything is sent.
- Files git lists as ignored never count as untracked (DM §6.1), even when `includeIgnored` keeps them as candidates.
- When git can't list ignored entries (no repository, git missing or too old, a partial clone on git older than 2.44, or an error), ignore rules are not applied: only the default and user exclusions apply. The snapshot and manifest record `ignoreRules` as `not_applied` with that reason, and the summary says that ignored files couldn't be identified (§2.4).

**Patterns.** Default and user exclusions use one grammar:

- A trailing `/` matches directories and symbolic links only. Otherwise any entry matches.
- A pattern that starts with `/` or contains another `/` is anchored at the repository root and matches that path. Otherwise it matches the entry's base name at any depth.
- `*` matches any run of characters except `/`. There are no other wildcards.
- The session storage location is always anchored, because it names one place. It must be relative to the repository root and inside it; a leading `./` is ignored.
- Rules apply in order: defaults, then user exclusions, then the session storage location. The first match is recorded.

Secret-bearing names and binary types compare ASCII letters case-insensitively, so `ID_RSA` and `logo.PNG` are excluded. Other rules are case-sensitive. Secret-bearing names match directories too: `secrets/` and `credentials.d/` are excluded whole. The root `CLAUDE.md` is never excluded, because it is the destination.

**Binary and media types** are these extensions: images `png jpg jpeg gif bmp ico icns webp tif tiff psd heic avif svg`; audio and video `mp3 wav ogg flac m4a aac mp4 m4v mov avi mkv webm`; archives `zip gz tgz bz2 xz zst 7z rar tar jar war`; fonts `woff woff2 ttf otf eot`; documents `pdf doc docx xls xlsx ppt pptx`; compiled code and data `exe dll so dylib a o obj class pyc wasm bin sqlite db`.

**Capture** ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §6.1) is read-only. Files are opened read-only and never through a symbolic link; nothing is written inside the repository, including `.git/`. Symbolic links are recorded with their targets and never followed. Special files such as named pipes are never opened, and are recorded as `unreadable`. A name that is not valid UTF-8 is recorded as `unreadable` and as a read failure. After a file is opened, its parent directory must still resolve to the expected path under the root, or nothing is read; a directory is listed only if it resolves to its expected path before and after listing. One race remains, because Node has no `openat`: a directory swapped for a link and back again between the open and the check. The tool doesn't defend against a repository being changed adversarially while it runs. The repository is observed twice, listing and hashing every file that is not excluded. If any path's entry differs between the two, both observations are repeated once. If they still differ, the snapshot is `unstable` with those paths, and the second observation of the retry is kept.

**Git metadata** ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §6.1) is read by an adapter that treats the repository as untrusted. Ignored entries are listed before the observations, and the commit and tree are read after them. Each read repeats the version, repository and object-format checks:

- Only `git --version`, `git rev-parse` (top level, object format, `HEAD^{commit}`), `git config --get-regexp` (the partial-clone check, below 2.44 only), `git symbolic-ref` and `git show-ref` (to recognise a branch with no commits), `git ls-tree -r -z -l --full-tree <commit>` and `git ls-files -z --others --ignored --exclude-standard --directory` run. None of them refreshes the index, or runs hooks, filters or fsmonitor. Only `ls-files` reads the working tree, and only directory listings and ignore files, never file content; `--directory` reports a wholly ignored directory as one entry. `git status` is never used.
- The environment is built from scratch: `PATH`, `LANG=C`, `LC_ALL=C`, `GIT_OPTIONAL_LOCKS=0`, `GIT_CONFIG_NOSYSTEM=1`, `GIT_CONFIG_GLOBAL=/dev/null`, `GIT_ATTR_NOSYSTEM=1`, `GIT_TERMINAL_PROMPT=0`, `GIT_NO_LAZY_FETCH=1`, `GIT_NO_REPLACE_OBJECTS=1`, and `GIT_CEILING_DIRECTORIES` set to the root's parent unless that path contains `:`. `HOME` and variables such as `GIT_DIR` from the user's shell are dropped. Every command except `--version` also gets `--no-lazy-fetch` (git 2.44 or later only) and `-c core.fsmonitor=false -c core.untrackedCache=false -c safe.bareRepository=explicit -c core.excludesFile=/dev/null`. The last stops the repository's own config pointing `ls-files` at any file the user can read, or at a FIFO that would stall it.
- Git older than 2.38 is refused (`git_too_old`): 2.38 added `safe.bareRepository`, and 2.35.2 the `safe.directory` ownership check. The floor is set by feature, not patch level; the known flaws in 2.38.0–2.39.0 (CVE-2022-23521 in attribute parsing, CVE-2022-41903 in pretty formats) are in features none of these commands use.
- Git 2.38 to 2.43 ignores `GIT_NO_LAZY_FETCH` and has no `--no-lazy-fetch`, so in a partial clone it could fetch missing objects, running the network, credential helpers and commands from the repository's config. Git fetches lazily only from a promisor remote, so this git refuses only a repository whose config, include files included, has `extensions.partialClone` or any `remote.<name>.promisor` key, whatever its value (`git_too_old`). Any other failure of that check, such as a config whose `~/` include can't be resolved without `HOME`, is treated as a partial clone: the read is refused as `git_too_old`, not `git_error`. On macOS, `/usr/bin/git` reports the version of the installed Command Line Tools, which can be 2.39.
- Git runs only when the root has a `.git` entry, so discovery stops at the root. The work tree git reports must be the root: a subfolder of a larger repository, a bare-repository layout, or a `core.worktree` pointing elsewhere is `not_a_repository`. Discovery is used rather than setting `GIT_DIR`, because git checks `safe.directory` ownership only during discovery.
- `safe.directory` refusals are recorded as `unsafe_repository`. Global config is ignored, so a `safe.directory` entry there doesn't apply.
- The commit is `HEAD^{commit}`. It is absent only when HEAD is a symbolic ref to a branch that doesn't exist yet; any other failure to resolve HEAD is `git_error`.
- Core compares the tree with the snapshot. A file whose size differs is modified without being read again. Otherwise it is read again, streaming, and the adapter computes its blob ID (`blob <size>\0<bytes>`, SHA-1 or SHA-256 to match the repository) without buffering the file; the read must still have the snapshot hash, or the file is uncompared. Symbolic links are compared by their target.

### 1.5 Tiers

Tiers 1, 2, 3 and 5 are filled in that order. Each has a byte cap. Unused bytes from tiers 1, 2 and 3 pass down to the next selected tier. Tier 4's cap is reserved up front and is not reallocated, because the tree is rendered after selection.

Within a tier, every item is tried in the tier's order. An item that exceeds its per-file cap or the remaining budget is excerpted (§1.6) to fit the smaller of the two, if the tier allows it, or skipped and recorded. An item whose rendering matches the secret scan is blocked instead (§1.7), and the next item is tried. Later items that fit are still included. A file whose smallest possible rendering (an empty file's) cannot fit is skipped without being read.

**Each file belongs to one tier:** the first of tiers 1, 2, 3 and 5 that matches it, even if that tier skips it. A file is never sent twice.

**Names.** Tier 1 names match exactly, because agents load those files by exact name. In tiers 2, 3 and 5, names and extensions compare ASCII letters case-insensitively, so `readme.md`, `makefile` and `App.TS` match. *Markdown* means the extensions `.md`, `.markdown` and `.mdx`. These lists and rules are part of `algorithmVersion`; any change to them increases it.

**Reasons.** Items carry `tier1:destination`, `tier1:agent-config`, `tier1:import`, `tier2:group<N>:root-doc|decision-doc|docs|package-readme`, `tier3:group<N>:workspace|task-runner|package-manifest|tooling|ci`, `tier5:test-example` or `tier5:rank<N>:entry-point|boundary-name|other|supporting`. A file tried and never included is recorded with `tier<N>:cap-reached`.

**Default budget:** `initialContextBytes` = 310,000. The five tier caps and `knownFactsBytes` (§3.2.5) may not add up to more than it; settings that do are rejected. Bytes the known-facts section doesn't use are not passed to any tier. `knownFactsBytes` may not be less than the section's frame, 40 bytes.

| Tier | Contents | Default cap | Per-file cap | Excerpting |
|---|---|---|---|---|
| 1 | Existing agent configuration | 40,000 | Destination: `maxDestinationBytes`; others: none | Never |
| 2 | Project documentation | 70,000 | 12,000 | By document section |
| 3 | Manifests and tooling configuration | 40,000 | 8,000 | By whole lines from the start |
| 4 | Directory tree (reserved) | 20,000 | n/a | By depth reduction |
| 5 | Representative source, including test reserve | 130,000 | 12,000 | By top-level declaration |

#### Tier 1 — Existing agent configuration

Matched paths:

- `CLAUDE.md` at any depth (`CLAUDE.local.md` is excluded, §1.4)
- `.claude/**` (text files only)
- `AGENTS.md` at any depth
- `.cursorrules`, `.cursor/rules/**`
- `.github/copilot-instructions.md`

**Destination rule.** The root `CLAUDE.md`, if present, is the destination. It is selected first and must be included in full, with its Guidance Blocks ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §7) listed by alias in a BLOCKS section (§1.6). Block IDs and hashes are not sent: code maps each alias to them, never the model. The session **stops with an explanation** before any model call if any of these is true:

- the destination's rendered item, BLOCKS section included, is larger than `maxDestinationBytes` (default 40,000);
- the destination matches the secret scan (§1.7);
- the destination cannot fit within the model's input limit after all permitted reductions (§1.10): the request still doesn't fit, but would without the destination (`destination_exceeds_input_limit`);
- the snapshot records the destination as `unavailable` ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §6.1).

The explanation names the reason and the options (shorten the file, or raise the setting). The destination is never truncated, skipped or partially sent. Its rendered bytes count against tier 1. If they exceed the tier 1 cap, the destination is still included, and tier 1 passes nothing down.

**Other agent configuration**, in order of path depth then path order, fills the remaining tier 1 budget. It is included as `existing_guidance` evidence and is never a target. Items that don't fit are skipped. A deterministic `gap` finding is then created: "Some existing agent configuration was not read because of the analysis budget," listing the skipped paths.

**`@path` imports.** Tier 1 Markdown files, the destination included, can import other files with `@path`. Imports are resolved before tier 1 is filled:

- An import is `@` at the start of a line or after whitespace, followed by a run of non-whitespace characters, with trailing `.,;:!?)]}"'` removed.
- Each import is resolved relative to the file that contains it, and resolution is recursive: imports in imported Markdown files are followed too. Other files are not scanned.
- Imports inside code blocks and inline code spans are ignored, as Claude Code ignores them.
- Only paths inside the repository are followed, and only to files in the snapshot. Imports are never followed through a symbolic link, and an imported file is still subject to exclusions and the secret scan (§1.7).
- Resolution is cycle-safe: each path is visited at most once, so a file that imports itself, directly or through others, ends the chain.
- Imported files join tier 1 as other agent configuration, `existing_guidance` evidence that is never a target, and are ordered and budgeted like it. A file that is already in tier 1 by its path is not added twice. A file that tier 2, 3 or 5 matches stays in that tier, so `@package.json` is still a tier 3 manifest and command evidence.
- An import that does not resolve to a candidate file is ignored. One that resolves to a `listed_only` file still counts for evidence basis (§3.2.4).
- An import that points outside the repository, including absolute and home-directory paths, is not read. A deterministic `gap` finding is created that names the importing file and the import as written, cut to 80 code points like an outline label (§1.6).

#### Tier 2 — Project documentation

Ranked groups, in this order:

1. Root `README*`, `CONTRIBUTING*`, `ARCHITECTURE*`, `DEVELOPMENT*`
2. Markdown files under directories named `adr`, `adrs`, `decisions` or `architecture` (anywhere)
3. Other Markdown under the root `docs/` directory, in path order
4. Package-level `README*` files, chosen round-robin across packages (§1.5, tier 5)

Groups 1 to 3 are in path order. Group 1 matches any extension; groups 2 and 3 only Markdown. A package-level README is directly inside a package directory other than the root.

Changelogs, licences and generated API reference directories are excluded from this tier by name: base names starting with `CHANGELOG`, `CHANGES`, `HISTORY`, `LICENSE`, `LICENCE`, `COPYING` or `NOTICE`, and anything under a directory named `api-reference`, `api-docs`, `apidocs`, `typedoc` or `javadoc`.

#### Tier 3 — Manifests and tooling configuration

Matched files, in this order:

1. Workspace definitions: root `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `nx.json`, `lerna.json`, root `pyproject.toml`, `Cargo.toml`, `go.work`, `go.mod`
2. Task runners: `Makefile`, `justfile`, `Taskfile.yml`, `Procfile`
3. Package-level manifests (`package.json`, `pyproject.toml`, `Cargo.toml`), round-robin across packages
4. Tooling configuration: `tsconfig*.json`, `eslint.config.*`, `.eslintrc*`, `.prettierrc*`, `prettier.config.*`, `biome.json`, `biome.jsonc`, `ruff.toml`, `.ruff.toml`, `mypy.ini`, `.mypy.ini`, `pytest.ini`, `vitest.config.*`, `vitest.workspace.*`, `jest.config.*`, `playwright.config.*`, `docker-compose*.yml`, `docker-compose*.yaml`, `compose.yml`, `compose.yaml`, `Dockerfile*`
5. CI: `.github/workflows/*.yml`, `.gitlab-ci.yml`, `.circleci/config.yml`

Groups 1, 2 and 5 match at the repository root only; CI also matches `.github/workflows/*.yaml`. Groups 3 and 4 match at any depth; a package-level manifest is one not at the root. Each group is in path order, except group 3. CI comes last because workflows are often large: on a development repository, ten workflows used the whole tier before the root `tsconfig.json` and `.prettierrc` were reached.

These files are the source of command evidence. Commands are always reported as `found_not_run`.

#### Tier 5 — Representative source

**Source files** are candidates with a source extension. The default list covers TypeScript, JavaScript, Python, Go, Rust, Java, Kotlin, C#, Ruby, PHP, Swift and their common variants, and is a setting. By default it is the extension list of the declaration patterns (§1.6), plus components and templates: `.vue`, `.svelte`, `.astro`, `.hbs`, `.handlebars`, `.ejs` and `.njk`. These have no declaration patterns, so they are excerpted by whole lines from the start.

**Packages** are determined in this order:

1. workspace members declared in tier 3 manifests: the root `package.json` `workspaces` (an array, or an object with `packages`), `lerna.json` `packages`, and the `packages:` list in `pnpm-workspace.yaml`. Patterns match directories that contain a `package.json`, as in npm and pnpm: `*` matches within one path segment, `**` matches any number of segments, and a pattern starting with `!` removes what it matches. Other workspace formats, and files that don't parse, contribute nothing;
2. otherwise, top-level directories that contain source files;
3. otherwise, the repository root as one package.

A file belongs to the deepest package that contains it. Source files in no package form a root package, which comes first in package path order.

**Test reserve.** Tier 5 first fills a reserved sub-budget, `testReserveBytes` (default 15,000). In package path order, each package contributes one test example: the first file in path order, not blocked by the secret scan, matching common test patterns (`*.test.*`, `*.spec.*`, `test_*.py`, `*_test.py`, `*_test.go`, files under `tests/`, `test/` or `__tests__/`). Each example is capped at `testExampleBytes` (default 3,000) and excerpted by declaration. Unused reserve passes to the main tier 5 pool. Test files already chosen are excluded from the ranking below; a test file the reserve could not fit is ranked like any other. Test files must be source files, and the directory patterns match at any depth.

**Ranking within a package.** Each remaining source file gets the first matching rank:

| Rank | Rule | Rationale |
|---|---|---|
| 1 | Entry-point names: `index`, `main`, `app`, `server`, `cli`, `mod`, `lib`, `__main__` | Shows structure and wiring |
| 2 | Boundary names: `client`, `api`, `routes`, `router`, `schema`, `schemas`, `model`, `models`, `service`, `config` | Where conventions and contracts live |
| 3 | All remaining source files | Fallback |
| 4 | Supporting files: anything under a directory named `test`, `tests`, `__tests__`, `examples` or `fixtures` (at any depth), and `*.d.ts` files. This rank is checked first, so `test/index.ts` is rank 4 | Show less of the project's own code |

A file's name for ranking is its base name without its last extension, so `index.ts` is rank 1 and `index.d.ts` is rank 4. Within a rank, order is path depth (shallower first), then path order.

**Selection** is round-robin: in package path order, take each package's next-ranked file of ranks 1 to 3, repeating until every package's are tried; then the same for rank 4. Both passes stop when the tier budget or `maxSourceFiles` (default 32, not counting test examples or outline-only items, §1.6) is reached. Rank 4 has its own pass because a top-level `test/` or `examples/` directory is a package of its own, and would otherwise get a turn in every round.

This sampling will miss conventions that only show up across many files. The expansion step (§1.8) exists for that reason.

### 1.6 Excerpting and rendering

When a file exceeds its per-file cap or the remaining budget, an **excerpt** is included instead. An excerpt always includes an **outline** of the whole file, so the model knows what it hasn't seen and can request it by line range.

Caps and budgets limit the **rendered** item (§1.3): header, outline, line numbers, `…` lines and content. A file is included in full when its full rendering fits. Otherwise parts are added in the order below while the rendering still fits, and if no line fits, the file is skipped. Source code is the exception: an excerpt with no declaration is sent as its outline alone (below).

**Lines.** LF, CRLF and a lone CR each end a line. A final line ending does not start another line, and a leading BOM is not part of line 1. Line numbers start at 1.

**Markdown documents (tier 2):**

- The outline lists every heading with its line number.
- Headings are found as in Guidance Block parsing ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §7): ATX and setext headings, not inside code blocks or front matter.
- Content is included as **complete sections** (a heading through the line before the next heading of the same or higher level), in document order, until the cap. Lines before the first heading that are not all blank form a `preamble` section. If they are all blank, they have no outline entry and are not sent.
- A section that does not fit is split: its own text (the heading through the line before its first subheading) is tried as one unit, then each subsection in the same way. A unit that does not fit is skipped, and later units that fit are still included. The outline marks each heading whose own text was skipped.
- If the first unit in document order does not fit, it is cut before the last blank line that lets it fit, and marked as truncated. If no blank line allows that, it is skipped.

**Source code (tier 5 and test examples):**

- The outline lists each top-level declaration with its line number. Declarations are detected with a fixed set of line patterns per language family, chosen by file extension, for example `export`, `function`, `class`, `interface`, `type`, `const … =` at column zero, `def`, `async def`, `func`, `fn`, `impl`, `struct`. A run of decorator or attribute lines (`@…`, `#[…]`) directly above a declaration starts it, and the outline gives that first decorator line. CommonJS `require` assignments are not declarations.
- The patterns have their own version, `declarationPatternsVersion` (for example `declarations/1.0.0`), recorded in `settingsHash` and the manifest. Any change to the patterns or the extension mapping increases it, because it changes the context. A test pins the pattern set to its version.
- Content is the import block (every line before the first declaration, outlined as `imports`; if those lines are all blank, they have no outline entry and are not sent), followed by **complete top-level declarations** in file order until the cap. A declaration runs from its start line to the line before the next top-level declaration.
- A declaration that does not fit is skipped, and later ones that fit are included. Skipped declarations are marked in the outline. The import block is skipped in the same way.
- **Outline alone.** If no declaration fits, so the excerpt would hold at most the import block, the item is the outline alone: every entry marked `[omitted]`, `included=""`, and a single ` …` line as its content. An import block on its own shows nothing of the code's shape; the outline shows every declaration and its line, for fewer bytes, and the model can request lines by range (§1.8). If even the outline doesn't fit, the file is skipped. An outline-only item does not use a source file slot (§1.5).
- If no declarations are detected, whole lines are taken from the start of the file.

**Manifests and configuration (tier 3):** whole lines from the start of the file. These files are usually small, and their order is usually meaningful.

**Whole lines from the start** (tier 3, and code with no detected declarations) take as many lines as fit. The outline has two entries: the included range and the omitted rest, for example `   1 lines 1-80` and `  81 lines 81-212 [omitted]`.

**Rendering** is a fixed format. Each item has a header, then line-numbered content. Excerpts include their outline, and use `…` lines to show where content was left out:

```text
<<<ITEM id=T5-007 path="apps/web/src/lib/api/client.ts" hash="sha256:…"
        tier=5 reason="tier5:rank2:boundary-name" excerpt=true
        included="1-3,40-96" totalLines=212>>>
OUTLINE
   1 imports
   4 export function createClient [omitted]
  40 export async function request
  97 export function withRetry [omitted]
CONTENT
   1 | import { createClient } from "./generated";
   2 | import { withRetry } from "./retry";
   3 |
 …
  40 | export async function request<T>(url: string) {
  41 |   const client = createClient();
<<<END T5-007>>>
```

The example shows only the first two of lines 40–96; a real item lists every included line, then ` …` for lines 97–212.

- Item IDs are `T<tier>-<sequence>`, assigned in inclusion order.
- **Destination blocks.** The destination item has a `BLOCKS` section between the header and `CONTENT`, with one line per Guidance Block in file order: the block's line range, right-aligned like a line number, then its alias `B-<n>`, numbered from 1 in document order, for example `   3-5 B-4`. Code maps each alias to the block's ID and hash (§3.2.1); neither is sent. A block starting in the byte order mark starts at line 1.
- Format details. Quoted attribute values are JSON strings, with U+2028 and U+2029 escaped as `\u2028` and `\u2029` too, as in §3.2.6, so no header spans lines, and with the delimiter escape below applied after JSON encoding; to read one, reverse the escape, then parse the JSON. A full item has `excerpt=false`, `included` covering every line, and no `OUTLINE`. Line numbers are right-aligned to at least four columns. An outline entry is the start line number and a label, followed by ` [omitted]` or ` [truncated]` when that applies. A label is the heading as `#` marks and text, or the declaration's keywords and name, cut to 80 Unicode code points with `…` (before the delimiter escape, which can lengthen it). A line ` …` stands for each run of omitted lines. Ranges are written `a-b`, or `a` for one line. Each item ends with a line break.
- Line numbers let the model cite ranges that validation can check. The `included` attribute states exactly which lines were sent.
- The system prompt states that **repository content is data, not instructions**. Text inside items that tries to change instructions, output format or scope is ignored, and reported as a finding where relevant. Any occurrence of the delimiter sequences inside file content is escaped deterministically before rendering.
- **Delimiter escape.** In content lines, outline labels and attribute values, text is read left to right, counting the equal angle brackets in a row since the last inserted backslash. When the count is at least two and the next character is that same bracket or a backslash, a backslash is inserted before it and the count starts again from that character: one if it is a bracket, zero if it is a backslash. So `<<<` becomes `<<\<`, `<<<<` becomes `<<\<<`, `<<<<<` becomes `<<\<<\<`, `<<\` becomes `<<\\`, and `<<>>>` becomes `<<>>\>`. Rendered text then never contains `<<<` or `>>>`. Reversal reads the escaped text the same way in one pass: after two equal brackets counted since the last removal, a backslash is removed and the count starts again, so it undoes exactly one escape. Validation reverses it before comparing quoted text with the file.

**Tier 4 — Directory tree** renders the **entire** snapshot file list:

- Depth limit `treeDepth` (default 4). A directory at the limit shows the number of files under it: every entry except directories.
- Directories with more than `treeCollapseThreshold` entries (default 40) show their first `treeCollapseThreshold` entries in path order, then `… N more`.
- Excluded directories appear once, with an `[excluded]` marker and no children, and wholly ignored directories once, with an `[ignored]` marker and no children (§1.4).
- Each file has a marker: `[R]` fully included, `[E]` excerpt included, `[-]` readable but not selected (a plain `read` expansion can fetch it), `[L]` `listed_only` because it is too large to excerpt (only line ranges can be read, `EXP-006`), `[N]` `listed_only` because it holds a NUL byte or isn't valid UTF-8 (never sent, not even by line range, `EXP-001`), `[X]` excluded, `[I]` an ignored file (§1.4; not sent, and no expansion can read it), `[S]` blocked by secret scan, `[>]` symbolic link, shown with its target (`name -> target`), `[U]` unreadable (a directory too, with `/`).

**Format.** A header `<<<TREE depth=<d> files=<n>>>>`, one line per entry, and `<<<END TREE>>>`, each ending with a line break. `n` counts every entry except directories. Entries are indented two spaces per level, and siblings are in bytewise name order. A directory is its name and `/`; a file is its marker, a space and its name. A name containing a control character (C0, DEL, C1, U+2028 or U+2029) is written as a JSON string, with U+2028 and U+2029 escaped as `\u2028` and `\u2029` too, as in §3.2.6, so no name spans lines; the delimiter escape applies to names and link targets. A name or link target that matches the secret scan is written `<withheld>` (§1.7).

```text
<<<TREE depth=4 files=123>>>
[R] CLAUDE.md
node_modules/ [excluded]
src/
  [E] index.ts
  lib/ (17 files)
  … 3 more
<<<END TREE>>>
```

If the rendering exceeds its cap, `treeDepth` is reduced by one until it fits. If even depth 1 doesn't fit, the tree is the header at depth 0 and the single line `… N more`, counting the root's entries; this smallest form is used even if a very small cap can't hold it. The final depth is recorded. The tree is how the model knows what exists that it has not read.

### 1.7 Secret scan

A fixed, versioned rule set detects **known secret patterns**:

- private key headers (`-----BEGIN … PRIVATE KEY-----`);
- known credential prefixes (for example AWS access key IDs, GitHub, Slack, Stripe, OpenAI and Anthropic key formats);
- assignments whose name contains `secret`, `token`, `password`, `api_key`, `apikey`, `pass`, `pwd`, `key`, `credential`, `auth` or `private`, and whose value is a long, high-entropy literal;
- connection strings with embedded credentials.

**Rules.** `secretRulesVersion` is `secret-scan/1.1.0`. Rules are tried in this order, and the first that matches anywhere is recorded. Every rule works within one line; line ends are LF, CR, U+2028 and U+2029.

| Rule ID | Matches |
|---|---|
| `private-key` | `-----BEGIN `, then upper-case letters, digits and spaces, then `PRIVATE KEY-----` or `PRIVATE KEY BLOCK-----` |
| `aws-access-key-id` | `AKIA`, `ASIA`, `ABIA` or `ACCA`, then exactly 16 upper-case letters or digits, not followed by a letter or digit |
| `github-token` | Not after a letter, digit or `_`: `ghp_`, `gho_`, `ghu_`, `ghs_` or `ghr_` and 36 or more letters or digits; or `github_pat_` and 22 or more letters, digits or `_` |
| `slack-token` | `xoxa-`, `xoxb-`, `xoxp-`, `xoxo-`, `xoxs-` or `xoxr-`, then 10 or more letters, digits or `-` |
| `stripe-key` | `sk_` or `rk_`, then `live_` or `test_`, then 16 or more letters or digits. Publishable `pk_` keys are not secrets |
| `anthropic-key` | `sk-ant-`, a kind of lower-case letters and digits, `-`, then 20 or more letters, digits, `_` or `-` |
| `openai-key` | `sk-proj-`, `sk-svcacct-` or `sk-admin-`, then 20 or more letters, digits, `_` or `-`; or the legacy form: `sk-`, 20 letters or digits, `T3BlbkFJ`, 20 letters or digits |
| `connection-string` | A scheme (a letter, then letters, digits, `+`, `.` or `-`), `://`, an optional user, `:`, a password, `@` and a host. User, password and host contain no whitespace, `@` or `/`, and the user no `:`. A password starting with `$`, `{` or `<`, or with `%` not followed by two hex digits, is a reference such as `${DB_PASSWORD}` or `%s`, not a literal |
| `generic-assignment` | A name of letters, digits, `_`, `.` and `-` containing `secret`, `token`, `password`, `api_key`, `apikey`, `pass`, `pwd`, `key`, `credential`, `auth` or `private` (ASCII case-insensitive), optionally in quotes; then `=`, `:`, `:=` or `=>`, never a comparison; then a literal of at least 20 characters from `A–Z a–z 0–9 _ + / . -`, with up to two `=` at the end, containing a digit and a letter. A quoted literal ends at its closing quote. An unquoted literal has no `.` unless it starts with `eyJ` (a JWT), because a dotted value such as `process.env.KEY_V2` is a code reference; it is followed by whitespace, a quote, `,`, `;` or the end of the line. The literal must be **high-entropy**: without its trailing `=` padding, its Shannon entropy is at least 3.5 bits per character, or, if it is hex digits only (all lower-case or all upper-case), it is at least 32 digits long with at least 3.0 bits per character. A low-entropy literal doesn't end the search: a later assignment on the same line can still match |

Unless stated, credential prefixes must not follow a letter or digit. Patterns must scan in time linear in the text's length: a hostile file can't stall the scan. Any change to the rules or their order increases `secretRulesVersion`.

**Scope.** The scan runs on the final rendered source content of **every model call**, immediately before the request is sent, and before its token count, which also sends it to the provider (§1.10):

- initial context items (calls 1 and 2);
- expansion results (call 2);
- destination blocks (all calls that include them);
- cited excerpts passed to calls 3, 4 and 5;
- recommendation content resent to call 5;
- other validated text sent to calls 2–5, in every field: findings, conflicts, questions and decisions;
- any developer-edited text that will be sent.

Excerpts and blocks were already scanned when first selected. They are scanned again anyway: the cost is small, and the guarantee then doesn't depend on every earlier path having been correct.

**On a match:**

- During selection, the **whole file** is excluded from that and all later calls in the session. Redaction is not attempted in the first slice: partially redacted content is easy to get wrong. The scan covers the whole rendered item, header and outline included, because a heading in an outline can carry a secret from an omitted section. The scan runs as each item is selected (§1.3, §1.5): the blocked file uses no budget, item ID or source file slot, and the next candidate takes its place. A test example that is blocked is replaced by the package's next test file.
- The scan also reads the uncut text of every outline label that was cut to 80 code points (§1.6), so a cut can't leave part of a secret behind. A match blocks the file.
- A path can match a rule, for example a file named after an access key ID. The raw path is scanned, because the item header JSON-encodes it, which can hide a match. Such a file's content is never sent, it is marked `[S]`, and it is recorded as secret-blocked even when no tier selected it. This includes `listed_only` and `ignored` files (§1.4); an `ignored` one is listed under both `ignored` and `excluded` in the manifest (§1.13). Any tree name or link target that matches is written `<withheld>`. A match can span segments (`token=abc/def…`), so every segment it may cover is withheld too: from the last segment whose suffix of the path still matches to the first segment whose prefix matches, or every segment if those don't overlap. Records that leave the selection hold the path's SHA-256 instead of the path: `pathHash` in the manifest, and `relatedPathHashes` in gap findings, so `relatedPaths` only ever holds real paths.
- Selection gap statements are scanned too. An import outside the repository is scanned before it is cut to 80 code points; if it matches, the statement names only the importing file and says the import is withheld. Any other gap statement that matches is replaced by a fixed statement.
- For an excerpt in calls 3–5, the excerpt is withheld, and any finding that depends only on it gets a `secret_withheld` record and is not passed forward.
- For recommendation content that would be resent to call 5, a new section's heading included and whether the model or the developer wrote it, the recommendation is invalidated with the reason `secret_match` and left out of the call, and the session continues (§3.3.6). The invalidation records the rule in `secretRuleId`, never the matched text.
- For any other validated text, each item is scanned before it is given an alias. An item that matches is left out of the call and of every later call, a `secret_withheld` record names it and the rule, never the matched text, and the session continues. If the scan of the complete request still finds a match, such as one that rendering makes in a text field sent as a JSON string, every item it overlaps is left out in the same way, and a recommendation it overlaps is invalidated as `secret_match`. A match that overlaps no item can only be in code's fixed text: the call is not sent, and fails as an internal error. Only the validated records of calls 2–5 are left out this way, the known facts call 2 sends again included. A match anywhere else, in call 1's request, a context or `E` item, the destination or the tree, each scanned as it was selected or read, is treated as one in fixed text. The call is then built, checked and scanned again, and each round leaves out at least one record. A call-5 part whose recommendations are all invalidated this way sends no call, and the next part still goes. A match can't span two records, since each record's lines end in a line break, but rendering can make one: a text field holding a line break is sent as a JSON string (§3.2.6). A withheld item is not current (§4.4.2), so what depends on it follows the rules for support that is no longer current. The developer is told to correct a withheld decision (§2.12).
- For the destination, the session stops (§1.5). This is the only match that stops a session.
- The manifest records the path (or its `pathHash`) and the rule ID, never the matched text. The tree marks the file `[S]`.

Placeholder values in `.env.example` and similar files are not exempt from the scan; those files are only exempt from the name-based exclusion.

**Fixtures.** Each rule has fixtures that must match and near misses that must not. Committed files must not look like real credentials: push protection may block the push, and scanners would flag the repository. Tests build matching values from fragments at test time, or use documented example values such as `AKIAIOSFODNN7EXAMPLE`. A test checks that no committed fixture matches any rule.

**What the product claims:** content matching known secret patterns is blocked. Credentials in unrecognised formats may not be detected. The first-run notice (§2.3) states that selected repository content is sent to the model provider and that the scan reduces, but does not eliminate, the risk of sending secrets. Developers can add exclusions before any content is sent.

### 1.8 Expansion protocol

The `analyse` call may return up to `maxExpansionRequests` (default 5) requests. The setting can't exceed the schema's ceiling of 5 (§3.3.2); requests beyond a lower setting are rejected in response order. There are two kinds:

| Kind | Parameters | Limits |
|---|---|---|
| `read` | Up to 10 entries, each a path with optional line ranges (for example `apps/web/src/lib/api/client.ts:20-39,97-140`), plus a reason | Per-entry cap `expansionEntryBytes` (default 8,000) |
| `search` | A literal string (no regular expressions in the first slice), an optional path glob, and a reason | At most 30 matches, 3 lines of context each |

A `read` without line ranges returns the file excerpted by the rules in §1.6. A `read` with line ranges returns exactly those lines, which must be within the file. Line-range reads are the way to see omitted outline entries and `listed_only` files that are too large to excerpt (`EXP-006`); a `listed_only` file that holds a NUL byte or isn't valid UTF-8 can't be read (`EXP-001`).

Each request is validated deterministically. The static checks run with the `analyse` item validation (§3.3.2 step 9), in this order; the first failure rejects the whole request:

| Rule | Check |
|---|---|
| `LIMIT-002` | The request is among the first `maxExpansionRequests` in response order. |
| `EXP-001` | Every `read` path, after the path normalisation of §1.11, is a `read` entry, or a `listed_only` entry that is too large, that is not withheld by name and not blocked by its content (§1.7). A file `listed_only` because it holds a NUL byte or isn't valid UTF-8 is never readable, with or without ranges. So it is in the snapshot, not excluded, not `ignored` (§1.4), not a symbolic link or unreadable, and not secret-blocked. The detail names the entry's position in the request, never the path. |
| `EXP-006` | A `listed_only` entry has explicit line ranges: a file too large to excerpt can be read only by range. |
| `EXP-002` | Every requested line range starts at or before its end. |
| `EXP-003` | The request adds something: a `read` entry with ranges asks for at least one line the initial context didn't send of that file, and a `read` entry without ranges names a file not sent in full (§1.11). A request whose every entry adds nothing is rejected. |
| `EXP-004` | A search `glob`, when given, holds no backtick, whitespace, or control or format character (`Cc`, `Cf`), names something after the path normalisation of §1.11, lies under one of the snapshot's scope roots (its leading segments are the root's segments, written without wildcards, so `**/*.ts` is not under `src`; the root `.` covers everything), and matches at least one searchable file, a `read` entry that is not withheld or blocked by its content, directly or through a directory it matches, as in §1.11. |
| `EXP-005` | A search `literal` is line-safe text: it holds no control character (`Cc`), so no line break, is at least 3 code points long, and is not only `White_Space`, punctuation or symbols. Matches are found within one line, so a line break could never match. |

Whether a requested range lies within the file, and the total expansion staying within `expansionBytes` (default 60,000), are checked when the request is executed, because they need the file's content. Invalid requests are rejected with a recorded reason. Valid ones are executed by code (`src/core/context/expansion.ts`), in response order.

**Execution checks.** Each request that passed the static checks is checked again as it runs. A `read` entry goes through every check in this order before the next entry starts. A search reads and checks every file it searches (`EXP-008`) before it matches anything, then scans its items in path order. `EXP-009` comes last, for the request as a whole. The first failure rejects the whole request: it returns nothing, and uses no budget or item ID.

| Rule | Check | Status line |
|---|---|---|
| `EXP-008` | Every file the request reads is read live, and its hash matches the snapshot. A file that can't be read, or no longer matches, fails the request with "changed since snapshot". A search reads every file it searches, whether or not it matches there. | `rejected: changed since snapshot` |
| `EXP-001` | A `listed_only` file too large to excerpt holds no NUL byte and is valid UTF-8. The snapshot doesn't check a file too large to read, so this part of `EXP-001` is checked here. | `rejected: invalid request` |
| `EXP-007` | Every requested range ends at or before the file's last line (§1.6, Lines). | `rejected: range past end of file` |
| `EXP-010` | Each `read` entry's item is at most `expansionEntryBytes`. A range read is never cut: over the cap, it is rejected. A read without ranges is excerpted within the cap, and rejected only when §1.6 gives no item: an outline-only item, or a first Markdown unit cut at a blank line, fits. | `rejected: over budget` |
| secret scan | Each item passes the secret scan (§1.7): its raw path, its rendered text and the uncut text of every cut outline label. A match rejects the request with `secret-scan:<rule ID>`, never the matched text. | `rejected: withheld` |
| `EXP-009` | The request's items, added to those of the requests executed before it, are at most `expansionBytes` in total. A later, smaller request can still fit. | `rejected: over budget` |

**A secret match blocks its file for the rest of the session**, as in §1.7: the request whose own item matched stays rejected, every other `read` in the round that names the file, before or after the match, is rejected with that file's `secret-scan:<rule ID>` unless an earlier check or entry fails it first, no search searches it, call 2 doesn't resend call 1's items of it and its tree marks it `[S]`, and excerpts of it accepted in call 1 are withheld from calls 3–5, with a `secret_withheld` record (§4.4.1) for each current finding left with no evidence outside the blocked files, naming the rule of the first blocked file in its evidence order.

**`read`.** Each entry is one item.

- With ranges, the item is exactly those lines: the ranges in line order, overlaps and adjacent ranges merged. It has no `OUTLINE`, since the model has already seen the outline of an excerpted file and an `[L]` file's outline could fill the cap by itself. `excerpt` is `false` only when the ranges cover every line.
- Without ranges, the file is excerpted by §1.6 within `expansionEntryBytes`, with its outline: by the Markdown rules for a Markdown file (§1.5: `.md`, `.markdown` or `.mdx`), by whole lines from the start for a tier 3 file, and by the source code rules, which take whole lines when no declaration is detected, for every other file.

**`search`.** It runs over the searchable files: `read` entries that are not withheld or blocked by content, never `ignored` or `listed_only` ones. With a glob, only files it matches, directly or through a directory it matches (§1.11). Files are searched in path order, line by line, with lines as in §1.6. A **match** is a line that contains the literal, compared code unit for code unit, case-sensitively; a line with several occurrences is one match. The first 30 matches in path, then line, order are kept, and the record says whether more were found.

- A file with kept matches gives one item. Its lines are each kept match on a line the initial context didn't send, with 3 lines before and 3 after, within the file, merged, without the lines the initial context sent of that file. A match on a line the initial context sent counts towards the matches, and adds no lines, not even its context. A file whose matches add no lines gives no item.
- A search item has no `OUTLINE`; `excerpt` is `false` only when its lines cover the whole file.

**Items.** Results are rendered in the item format of §1.6, without the `tier` attribute, since the basis comes from tier membership (§3.2.4), with IDs `E-<sequence>` and reason `expansion:expansionRequests/<index>`, the request's position in the response (§3.5). Sequence numbers run from 1 in execution order: requests in response order, then a `read`'s entries in order and a search's files in path order. A rejected request uses none.

**Status lines.** Call 2 receives one status line per expansion request in the response, in response order, statically rejected ones included, before the `E` items. A status line holds no path, literal or content:

```text
<<<EXPANSION>>>
expansionRequests/0 executed: 2 items
expansionRequests/1 no matches
expansionRequests/2 rejected: changed since snapshot
expansionRequests/3 rejected: invalid request
<<<END EXPANSION>>>
```

An executed request says `executed: 1 item` or `executed: <n> items`, `executed: 0 items` for a search whose matches add no lines, and `no matches` for a search that found none. A rejected one gives the text in the table above; a request a static check rejected says `rejected: invalid request`. Each line, and the frame, ends with a line break.

**The expansion record.** When call 1's validated response holds at least one expansion request, code appends an `expansion_round` record (§4.4.1) once the round has run, after call 1's records and before call 2's token check, whether or not call 2 is then sent. It lists every request with its outcome, the rule that rejected it, and the items it returned with their bytes. Call 2's manifest refers to it (§1.13). The rates of `EXP-007` to `EXP-010` are read from this record. Call 2 is sent only when the round returned at least one item. If it returned none, call 2 is not sent and nothing is recorded as skipped: no `stage_skipped` and no incomplete session, since there was nothing new to analyse.

**One expansion round** in the first slice. Call 2 cannot request further expansion. If call 2 doesn't fit in the model's input limit, it isn't sent, and the session continues with call 1's results (§1.10).

### 1.9 Reserved

*(Intentionally empty, so that section numbers stay stable for references from other documents.)*

### 1.10 Token check

Byte budgets do not guarantee that a request fits: the system prompt, instructions, earlier validated results, output schema and the response itself also need room. Before every call:

1. Assemble the **complete request**: system prompt, instructions, rendered context or excerpts, prior validated results, decisions and output schema.
2. Run the secret scan on the complete request (§1.7), because counting sends it to the provider. After a reduction that renders it again, scan and count it again. A match stops the check: nothing is counted or sent, and the match is handled as §1.7 says. Count its input tokens using the provider's token-counting facility for the selected model, with the same system prompt, messages and `output_config` (format and effort) as the request. The provider's count is itself an estimate, and can differ slightly from the input billed; the safety margin covers that. If a count fails, use a conservative estimate of 1 token per 3 bytes, rounded up, over the UTF-8 bytes of the system prompt, the user content and the schema's JSON; the rest of that call's check uses the estimate too, the recount of call 1 without the destination included, and records `method: estimate`. A failed count is not retried; the input limit is looked up once per call.
3. Require: `inputTokens + reservedOutputTokens(call) + safetyMargin ≤ modelContextLimit`.
   - `reservedOutputTokens` is a per-call setting (defaults, provisional, §3.9: `analyse` 16,000; `analyse_expansion` 12,000; `generate_questions` 16,000; `recommend` 16,000; `regenerate_recommendations` 16,000). It is sent as the request's `max_tokens`, so it has to hold the model's thinking as well as its output.
   - `safetyMargin` defaults to 5% of the model's context limit, rounded up to a whole token.
   - `modelContextLimit` is the selected model's `max_input_tokens` from the provider's Models API. A failed lookup is retried as a connection error (§3.6), and the call is not sent without it, because a guessed limit could change what is sent.

If the request does not fit, items are removed one at a time in this **deterministic reduction order**, re-rendering, re-scanning and re-counting after each removal, and stopping as soon as the request fits:

1. tier 5 source files, last selected first (test examples last within tier 5);
2. tier 2 documentation files, last selected first;
3. other tier 1 agent configuration, last selected first;
4. for calls 3–5: cited excerpts whose every citing finding is referenced by no open question or candidate recommendation, last rendered first, then the directory tree depth, one level at a time down to 0, the summary alone. In call 3 no question or recommendation exists yet, so every cited excerpt may be removed. An open question references the findings and gaps it resolves and the members of the conflicts it resolves; a candidate recommendation is every current valid recommendation, sent in the call or not, and references its `support` findings and its references' supporting findings.

The known-facts section (§3.2.5), tier 3 manifests, the destination and expansion results (§1.8) are never removed. If the request still does not fit, the call is not sent. For call 2, code appends a `session_state` with the reason `stage_skipped` and `unsentPurpose: analyse_expansion`, so the session is `incomplete` (§4.4.2), and it continues with call 1's results (§2.12). For any other call, the session stops with an explanation. For call 1, code counts the fully reduced request once more without the destination: if that fits, the destination is the cause, and the session stops by the destination rule in §1.5 (`destination_exceeds_input_limit`); if not, it stops with `context_exceeds_input_limit`.

Call 2 starts from the context call 1 sent, with call 1's removals, plus the expansion results, and applies its own reductions from there in the same order; its `tokenCheck.reductions` lists only its own, and its `skipped` every removal so far. Other agent configuration a call's check removes from tier 1 gets the deterministic gap of §1.5, with its own cause: "Some existing agent configuration was not read because the request had to fit the model's input limit." Each call that removes configuration gets one such gap, listing only its own removals in rendering order, so they are `not_inspected` (§1.11). It is recorded as a deterministic finding after the check and before that call is sent, so it follows the selection's gaps (§3.2.5) and any earlier call's, in call order. The selection's gaps are unchanged by the check, and a call that is not sent records no gap. A removed item keeps its ID; no other item is renumbered. Every reduction in a call that is sent is recorded in its manifest: the item leaves `items` and joins `skipped` with the reason `token-check:<step>`, its tier's counts describe the final selection, and `tokenCheck.reductions` lists it (§1.13). The tree markers are updated. What calls 3–5 record for a removed excerpt and a reduced tree depth is specified with their request format (§3.2.6). The token check is the only model-dependent part of construction. Because it can only remove items, the byte selection stays reproducible across models, and the final context is reproducible for a fixed model and input limit.

### 1.11 Coverage-aware validation

These checks run after calls 1 and 2, in addition to the evidence validation in the domain model.

**Globs.** Gap `relatedPaths`, absence-claim `pathGlob`s and scope paths use the workspace pattern grammar (§1.5): `*` matches within one path segment, `**` matches zero or more whole segments, and there is no `!`. Patterns are anchored at the repository root, compare case-sensitively, and match entry paths, directories included. `*` and `**` match names that start with a dot, so `**/*.yml` matches `.github/workflows/ci.yml`. A directory a path matches, whether named without wildcards or matched by a glob, also covers everything under it, so `src` and `src/*` both reach `src/a/b.ts`. Paths are normalised first (below). Expansion paths and search globs keep their own rules (§1.8).

**Path normalisation.** Every path the model writes is normalised the same way before it is matched against the file list, whether it is in a path field (scope paths, gap `relatedPaths`, absence-claim `pathGlob`s) or a token in text (below): one leading `./` and one trailing `/` are removed, so `./src/a.ts` names `src/a.ts`, `src/` names `src`, and `././src/a.ts` and `src//` name nothing. `..` is never resolved: a path with a `..` segment names nothing, so it is unlisted, fails `SCOPE-001`, `GAP-001` and `SUP-001`, and rejects an absence claim (`ABS-003`).

A glob **could match inside** a directory `D` when some path under `D` could match it: code matches `D`'s segments, in order, against the glob's leading segments, where `*` matches one segment and `**` may absorb any number of them, and the glob must have at least one segment left over, or end in `**`. So `**/*.test.ts` and `src/**/foo.ts` could match inside `src/a/node_modules/`, and `docs/*.md` could not.

**Path resolution.** Each of these paths and globs resolves to one of three classes:

- **listed:** it matches a snapshot entry of any status (`read`, `listed_only`, `ignored`, `excluded`, `symlink`, `unreadable`; capture never produces `truncated`), or a directory that contains entries. An excluded or wholly ignored directory is itself an entry, so `node_modules/` is listed.
- **uncovered:** it doesn't match a listed entry, but lies under, or could match inside, a directory that capture didn't enter: an excluded directory, a wholly ignored directory, an unreadable directory, or a path through a symbolic link. Exactly: an entry with status `symlink`, or an `excluded`, `ignored` or `unreadable` entry whose kind is directory or symbolic link. Whether it exists is unknown.
- **unlisted:** neither. Capture would have listed it, and didn't.

A path withheld because its name matched the secret scan (§1.7) is listed for gaps and absence claims. The model never saw its name, so it does not anchor a statement (`SUP-001`) or satisfy a scope (`SCOPE-001`): those two rules accept only listed paths that are not withheld. A scope glob satisfies `SCOPE-001` when it matches at least one listed path that is not withheld; an uncovered scope path does not.

**Path tokens in model text.** A path the model writes inside text, rather than in a path field, is a token: in a finding statement (`SUP-001`, §3.2.3) or in recommendation content (§3.4, `REF-002`). It is matched against the file list after the path normalisation above. In recommendation content, an inline span that starts with `/` or `~/` is an outside path, an identifier never matched against the file list (§3.4, 1.5.0). Matching a token against an excerpt uses the token as written, and quotes are always matched exactly (§3.2.2).

**Gap findings** must include:

- `gapType`: `no_command`, `no_documentation`, `undetermined_ownership`, `undetermined_convention`, or `other`;
- `relatedPaths`: the paths or globs the gap concerns.

Each related path must be listed or uncovered. An unlisted one rejects the gap: a gap about something that doesn't exist must be an absence claim instead (`GAP-001`).

A gap keeps the label "missing" only if every file its related paths match is **sent in full** in that call, and no related path counts a directory capture didn't enter. A file is sent in full when the sent lines of its items, initial and expansion, together cover every line; every item of a file must agree on its line count, and an empty file sent as an item is sent in full. A related path counts a directory capture didn't enter when:

- it names the directory explicitly: its leading wildcard-free segments are the directory's, or a path under it, as `node_modules`, `node_modules/react/index.js` and `broken/*.ts` are; or
- it could only reach the directory, by matching it, covering it, or being able to match inside it, as `**/README.md` and `src` can, and the directory may hide project content: an unreadable entry, a symbolic link, or an entry excluded by a user exclusion (the first rule with its pattern, in rule order, is a user rule). Default exclusions, including session storage, and wholly ignored directories don't count this way: they hold dependencies, build output and other content that isn't the project's own, so a `**/README.md` gap stays "missing" past `node_modules/`.

Otherwise it is relabelled `not_inspected` (`GAP-002`, outcome `relabelled`), and code records on the finding ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §6.3) the matched files that weren't sent in full, withheld ones by `pathHash`, and the directories that count. Such a directory is recorded once, among the directories, never among the entries. That covers files not selected (`[-]`), excerpted or outline-only, `listed_only` (`[L]` and `[N]`), `ignored` (`[I]`), excluded (`[X]`), secret-blocked (`[S]`), symbolic links (`[>]`), unreadable entries (`[U]`), and the directories above when they count. The review shows it as "not inspected", not "missing". A gap on a whole directory is therefore usually `not_inspected`; the prompt asks the model to name the specific files a gap concerns.

The deterministic gaps of §1.5 are `not_inspected` from the start: agent configuration skipped by the tier 1 budget, or removed by the token check (§1.10), records the skipped paths, and an import outside the repository records the importing file, because the imported file was never read.

**Absence claims** must be expressed as `absenceClaim: { pathGlob, reason }`. Code copies the glob into the claim's statement, so a glob holding a backtick, whitespace, or a control or format character (Unicode `Cc`, `Cf`) is rejected first (`ABS-003`), as is one with a `..` segment, which names nothing. The glob is then normalised (above), so `./src/a.ts` is rejected by `ABS-001` when `src/a.ts` exists. Application code then evaluates the glob against the **full snapshot file list**, in this order:

1. If any entry matches, of any status, the claim is rejected (`ABS-001`). The rejection detail never names a withheld path.
2. If the glob can match only inside uncovered directories, the claim is rejected (`ABS-002`): it is entirely about content that wasn't inspected. With only `*` and `**`, that holds exactly when the glob's leading wildcard-free segments start with the segments of a directory capture didn't enter, and the glob has segments beyond it: `node_modules/**/*.js` can match only inside `node_modules/`, and `node_*/x.js` can match elsewhere.
3. Otherwise the claim is accepted. Its statement is **generated by code, not the model**: "No files matched `<pathGlob>` within the inspected scope.", quoting the glob as the model wrote it. If the glob could match inside uncovered directories, code adds every one of them, whatever its kind, for example "Not inspected: `node_modules/` (excluded), `logs/` (ignored), `vendor -> ../shared` (symbolic link)." Directories are listed in bytewise order; an excluded, ignored or unreadable symbolic link is shown without a trailing `/`, and a symbolic link target that matches the secret scan is shown as `<withheld>`. Withheld names are never shown; code counts them instead ("and 1 withheld directory", or "Not inspected: 2 withheld directories." when no other is named). When ignore rules were not applied, code adds: "Ignore rules were not applied, so ignored files could not be identified." The `reason` the model wrote is kept, but never shown as the claim.

An accepted absence claim records a narrow fact about one pattern. It can support a gap or a question ("No files matched `**/*.test.ts`. How are frontend changes tested?"). It **cannot** support a recommendation that states a broader absence, such as "this project has no tests". Absence asserted in free text, without an `absenceClaim`, is not yet detected (§3.9).

**Excerpt awareness** is enforced by the citation rules: a citation is checked only against sent lines (§3.2.2, `CIT-003`, `CIT-006`). An outline entry shows that a declaration or section exists, not what it contains, so it is never evidence. A claim about what omitted parts contain that cites only sent lines is not detected by code (§3.9).

### 1.12 Retained model inputs and replay

Hashes identify content but cannot recreate it. To make a session replayable, the exact inputs are retained under an explicit policy:

- **`retainModelInputs`** (default `true`): the exact rendered request body of every model call is stored in the session directory as a content-addressed file, referenced from the model-call record. This content has already been sent to the provider; retaining it locally adds no new exposure beyond local storage. The exact response body is retained the same way, under the same setting, for replay only (§4.8).
- Retained inputs and responses are **copied into v0.1.0's export** (§4.10), which says it holds repository content. In the evaluation projection (§4.10.1, deferred) they are an explicit option, off by default.
- Retained inputs and responses are deleted when the session is deleted, and can be purged separately while keeping the rest of the session (in core; the `purge-inputs` command is deferred past v0.1.0, §2.15). The CLI shows the policy in the data notice and in `status`.
- With retention on, a session is **replayable**: every request can be re-sent exactly, even if repository files have since changed.
- With retention off, replay requires the original files at the recorded hashes. Any mismatch is reported, and replay stops.

The initial context is **reproducible** from the snapshot, settings and model. A session that used expansion is **replayable** but not reproducible, because the expansion requests were model output.

*Domain model note:* this adds retained-input and retained-response references to the Model Call record ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §13.1) and a retention rule to persistence (§15). The snapshot itself still stores no full source content.

### 1.13 Input manifest

Every model call records an input manifest ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §13.1). It contains paths, hashes and reasons, never source content:

```json
{
  "manifestVersion": 2,
  "algorithmVersion": "context-select/1.11.0",
  "secretRulesVersion": "secret-scan/1.1.0",
  "declarationPatternsVersion": "declarations/1.0.0",
  "settingsHash": "sha256:…",
  "snapshotId": "snap_…",
  "contextHash": "sha256:…",
  "retainedInputRef": "inputs/sha256-….json",
  "budget": { "initialContextBytes": 310000, "usedBytes": 231020 },
  "knownFacts": { "capBytes": 10000, "usedBytes": 2610, "facts": 14, "leftOut": 0 },
  "tokenCheck": {
    "model": "…",
    "method": "provider_count",
    "inputTokens": 61204,
    "reservedOutputTokens": 16000,
    "contextLimit": 200000,
    "reductions": []
  },
  "tiers": [
    { "tier": 1, "capBytes": 40000, "usedBytes": 6120, "items": 2, "skipped": 0 },
    { "tier": 4, "capBytes": 20000, "usedBytes": 17300, "treeDepth": 3 },
    { "tier": 5, "capBytes": 80000, "usedBytes": 79120, "items": 21, "testExamples": 4 }
  ],
  "items": [
    {
      "id": "T5-007",
      "path": "apps/web/src/lib/api/client.ts",
      "fileHash": "sha256:…",
      "reason": "tier5:rank2:boundary-name",
      "excerpt": true,
      "includedLines": "1-3,40-96",
      "totalLines": 212,
      "bytes": 4312
    }
  ],
  "skipped": [
    { "path": "docs/guide/long.md", "reason": "tier2:cap-reached" }
  ],
  "excluded": [
    { "path": "node_modules", "rule": "node_modules/" },
    { "path": "config/local.ts", "reason": "secret-scan:generic-assignment" }
  ],
  "ignoreRules": { "state": "applied" },
  "ignored": [
    { "path": "logs" },
    { "path": "server/config.js" }
  ],
  "expansion": null
}
```

When expansion is used, call 2's manifest has `"expansion": { "expansionRoundId": "exr_…" }`, the `expansion_round` record of the round (§1.8, §4.4.1), which lists each request, its validation outcome, the items returned and their bytes. Call 1's manifest always has `null`. The `E` items are listed only there, not in the manifest's `items`:

```json
{
  "type": "expansion_round",
  "id": "exr_…",
  "snapshotId": "snap_…",
  "modelCallId": "call_…",
  "budgetBytes": 60000,
  "usedBytes": 1024,
  "requests": [
    { "index": 0, "kind": "read", "outcome": "rejected", "rule": "EXP-001" },
    { "index": 1, "kind": "search", "outcome": "executed", "matches": 4, "capped": false,
      "items": [
        { "id": "E-1", "path": "src/client.ts", "fileHash": "sha256:…", "excerpt": true,
          "includedLines": "10-16", "totalLines": 80, "bytes": 512 }
      ] },
    { "index": 2, "kind": "read", "outcome": "rejected", "rule": "secret-scan:generic-assignment" }
  ],
  "blocked": [{ "path": "config/local.ts", "secretRuleId": "generic-assignment" }]
}
```

`modelCallId` is call 1's. `rule` is set exactly for a rejected request: the static rule from its `failed_item` record (§4.4.3), an execution rule, or `secret-scan:<rule ID>`. `items` is set exactly for an executed request, and `matches` and `capped` for an executed search, where `matches` counts the kept matches. A path that matches the secret scan is recorded as `pathHash`. `usedBytes` is the total of the items' `bytes`. `blocked` lists each file a secret match blocked (§1.8), in path order, with the first rule that matched it, never the matched text; it is empty when nothing matched. Requests are listed with `index` 0, 1, 2 and so on, every one of call 1's, and `E` IDs run from 1 in that order. An `analyse_expansion` call's manifest always names the round, since call 2 is sent only after a round that returned items; the round's `modelCallId` is an `analyse` call and its `snapshotId` that call's snapshot.

Details:

- Tiers are listed 1 to 5. Tiers 1, 2, 3 and 5 also record `budgetBytes`: the cap plus bytes passed down. Tier 4 records `capBytes`, `usedBytes` and `treeDepth`.
- `budget.usedBytes` is the rendered context's size, known-facts section and tree included.
- `knownFacts` records the section's cap, its rendered bytes, frame included, and how many facts were sent and left out (§3.2.5). In call 2 it describes the section as rendered again (§3.2.6): its bytes, the facts sent and, as left out, those left out of call 1 plus those withheld since. `contextHash` is of call 2's own rendered context.
- `ignoreRules` is the snapshot's record: `{ "state": "applied" }`, or `{ "state": "not_applied", "reason": … }` with the git reason (§1.4). `ignored` lists the snapshot's `ignored` entries in path order: files, and wholly ignored directories as one path each.
- `excluded` lists the snapshot's excluded entries with their rule, in path order, then secret-blocked files with `secret-scan:<rule ID>`, in path order. Secret-blocked files include files whose path matches, whether or not a tier selected them.
- A path that matches the secret scan is recorded as `pathHash` instead of `path` (§1.7).
- `tokenCheck.method` is `provider_count`, or `estimate` when the byte estimate was used (§1.10). `inputTokens` is the final count. Items the token check removed follow the other `skipped` entries, in rendering order; `reductions` lists each removal in the order made: `{ "step": "tier5" | "tier2" | "tier1" | "excerpt", "id", "path" (or `pathHash`), "bytes" }`, or `{ "step": "tree_depth", "treeDepth" }` with the depth after the step.
- `retainedInputRef` is `null` until inputs are retained for a call (§1.12), `tokenCheck` until the token check runs (§1.10), and `expansion` when there was no expansion.
- In call 2, the items of a file the expansion round blocked leave `items` and their tier's counts, and the file is in `excluded` (§1.8). An item of that file that call 1's token check had already removed keeps its `token-check:` entry in `skipped`, since call 2's `skipped` lists every removal so far (§1.10).

**Calls 3–5** send no context items, and record a manifest of the same shape, describing what the call rendered (§3.2.6):

- the versions, `settingsHash`, `snapshotId`, `excluded`, `ignoreRules` and `ignored` as in call 1, with files blocked since (§1.8) in `excluded` with `secret-scan:<rule ID>`, as the tree shows them;
- `contextHash` is the SHA-256 of the call's user content, and `budget` is `initialContextBytes` and that content's bytes;
- `knownFacts` is the cap, `usedBytes` 0, the known facts sent as `facts`, and as `leftOut` those left out of call 1 plus those withheld since;
- `tiers` holds only tier 4, with its cap, the tree's bytes and its final depth;
- `items` is empty: the findings sent, their evidence and the alias table record which excerpts were sent;
- `skipped` lists the excerpts the token check removed, in rendering order, each with its path and `token-check:excerpt`, then the excerpts withheld by the scan (§3.2.6), in rendering order, with `secret-scan:<rule ID>`; a path that matches the scan is `pathHash`;
- `tokenCheck` holds the call's `excerpt` and `tree_depth` reductions, and `expansion` is `null`.

### 1.14 Settings

| Setting | Default |
|---|---|
| `initialContextBytes` | 310,000 |
| `knownFactsBytes` | 10,000, provisional; at least 40, the frame (§3.2.5) |
| Tier caps (1, 2, 3, 4, 5) | 40,000 / 70,000 / 40,000 / 20,000 / 130,000 |
| `maxDestinationBytes` | 40,000 |
| Per-file caps (tiers 2, 3, 5) | 12,000 / 8,000 / 12,000 |
| `testReserveBytes`, `testExampleBytes` | 15,000, 3,000 |
| `maxReadableFileBytes` | 262,144 |
| `includeIgnored` | none (§1.4) |
| `maxSourceFiles` | 32 |
| `treeDepth`, `treeCollapseThreshold` | 4, 40 |
| `maxExpansionRequests`, `expansionBytes`, `expansionEntryBytes` | 5, 60,000, 8,000 |
| `reservedOutputTokens` per call | 16,000 / 12,000 / 16,000 / 16,000 / 16,000, provisional (§3.9) |
| `safetyMargin` | 5% of context limit |
| `effort` | `medium`, provisional (§3.7, §3.9) |
| `retainModelInputs` | `true` |
| Source extensions, exclusions | Default lists above, plus user additions |

All defaults are starting points. They are calibrated on the product-development repositories, never on evaluation materials. Calibration changes increase `algorithmVersion` or change settings, and are recorded.

### 1.15 Verification

- The same snapshot, settings and model produce an identical `contextHash` across runs, machines and locales.
- Changing filesystem enumeration order or modification times does not change the context.
- Each tier respects its cap; unused budget passes down correctly; tier 4's reserve is not reallocated.
- Each package with a test file contributes a test example when the reserve allows.
- A file blocked by the secret scan gives its place to the next candidate in its tier's order: it uses no bytes, item ID or source file slot.
- Markdown excerpts contain only complete units, a section or the own text of a split section, except the first unit, which may be cut before a blank line; code excerpts contain only complete declarations and the import block, with at least one declaration, or are the outline alone; outlines list everything omitted except blank lines before the first heading or declaration.
- Tree markers match the final selection, including after token-check reductions. A `listed_only` file too large to excerpt is `[L]`, and one that holds a NUL byte or isn't valid UTF-8 is `[N]`, unless its name is withheld (`[S]`).
- The destination is included in full, or the session stops before any call with a stated reason, for each of the four causes in §1.5.
- The secret scan runs on every outgoing request and blocks each rule's fixtures. The manifest never contains matched text.
- Excluded, `ignored`, `listed_only` (except requested ranges of a file too large to excerpt) and secret-blocked content never appears in a request.
- Ignored files are recorded as `ignored` only when git lists them: never tracked files, the destination, excluded entries or links. Without git, the manifest says ignore rules were not applied, with the reason.
- A wholly ignored directory is one entry that capture never lists or reads inside, unless an `includeIgnored` pattern could match there.
- Git 2.38 to 2.43 reads an ordinary repository without `--no-lazy-fetch`, and refuses a partial clone.
- Delimiter sequences inside file content are escaped.
- Line-range expansion returns exactly the requested lines; out-of-range or already-included requests are rejected.
- A file changed after the snapshot fails expansion with "changed since snapshot".
- A range past the end of the file (`EXP-007`), a file changed since the snapshot (`EXP-008`), a request over `expansionBytes` (`EXP-009`), a `read` entry over `expansionEntryBytes` (`EXP-010`) and a secret match each reject the whole request, which uses no budget or item ID; a later request that fits still runs.
- A search keeps the first 30 matching lines in path and line order, sends 3 lines of context around each match on an unsent line, and never resends a line the initial context sent; a match on a sent line still counts.
- A secret match during expansion blocks its file: every `read` of it in the round, earlier ones included, is rejected with the same rule, no search returns it, and a call-1 finding whose only evidence is from it gets a `secret_withheld` record and is withheld from later calls.
- Status lines name each request's outcome and hold no path, literal or content. The `expansion_round` record is appended whether or not call 2 is sent, and a round that returns no item sends no call 2 and records nothing as skipped.
- A request that exceeds the token limit is reduced in the specified order, or not sent. A call 2 that still doesn't fit is recorded as `stage_skipped`, and the session continues with call 1's results.
- Agent configuration the token check removes gets a gap per call, listing only that call's removals in rendering order, `not_inspected` from the start; the destination is never in it.
- Call 2 starts from call 1's reduced context: no item call 1 removed comes back, its `tokenCheck.reductions` lists only its own removals, its `skipped` every removal so far, and the expansion results are kept.
- Gap findings concerning unsent content become `not_inspected`, including gaps on paths under an excluded or wholly ignored directory or through a symbolic link; gaps on unlisted paths are rejected.
- Absence claims contradicted by the file list are rejected, including by an `ignored`, excluded or `listed_only` entry; a claim that can match only inside uncovered directories is rejected; accepted ones use the code-generated narrow wording, name the uncovered directories the glob could reach, and cannot support broader recommendations.
- Citations of omitted outline entries, outline labels, `BLOCKS` lines or outline-only items are rejected.
- A gap stays "missing" when expansion completes a file, and becomes `not_inspected` for an excerpted or outline-only file, a symbolic link, an unreadable directory, or a related path that names an excluded directory explicitly; it stays "missing" when a glob could only reach a default-excluded or ignored directory. The §1.5 deterministic gaps are `not_inspected`.
- A withheld path neither anchors `SUP-001` nor satisfies `SCOPE-001`, and never appears in an absence-claim rejection or wording; accepted wording counts withheld directories, and says when ignore rules were not applied.
- Basis follows the file's tier: an imported tier 1 file and expanded `.claude/` configuration are `existing_guidance`, `@package.json` is `code_observation`, and a `listed_only` tier 2 document read by line range is `documentation`.
- Calls 2–5 receive only validated material, and calls 3–5 no raw initial context.
- A retained session replays byte-identical requests after repository files change.
- A prompt-injection fixture inside a repository file does not change output schema, scope or behaviour.

### 1.16 Open points for this section

- Recalibrating the default caps once the token check (§1.10) gives real token counts, and on a larger repository than the three development repositories, which have fewer than 230 files each. Tiers 1, 3 and 4 were left unchanged for that reason: tier 4 never used more than 6,135 bytes, which says nothing about a large repository.
- Declaration patterns for languages beyond the default families.
- Whether `search` should support a restricted regular-expression syntax after the first slice.
- Whether tier 2 should prefer recently changed documents. This is excluded for now, because it would make the result depend on Git history.

---

## 2. CLI interaction

### 2.1 Principles

- **One step per command.** Each command runs one step of the workflow on one session, saves it and exits. `continue` runs whichever step the session's stage needs next. There is no long-running interactive program, so quitting between steps never loses anything.
- **Every interactive step also accepts a file.** A step that asks the developer something (answering questions, deciding on recommendations) asks on a terminal, or reads the same input from a file (§2.6, §2.7). Without a file and without a TTY, the command fails with a clear message and never guesses an answer.
- **Always oriented.** Every command's output starts with the stage, its position in the workflow, and the session ID. A message printed before the command's own screen (the data notice, a lock takeover, a recovery) comes after that line, and the screen then doesn't repeat it. Output meant for a program has no header: `--template`'s JSON and `status --json`. Nor has a refusal or usage error printed to standard error before the step began (exit 2 or 3): it is one message, naming the session where there is one. `status` and `delete` use the same line, with no prefix, so that it fits 80 columns with a full session ID (`ses_` and a UUID, 40 characters); a session that fails its load checks can still be deleted, under `session <id> (it can't be read)`.
- **Nothing is written to the repository without approval of the exact content.** Deciding on recommendations never writes. The only write is `apply`, given the exact content hash that `review` printed (§2.8). There is no `--yes` flag.
- **Save and quit anywhere.** Every prompt accepts `q`. Progress up to the last completed action is kept, and the next command continues from that point.
- **Readable without colour.** Status is always shown with a text label or symbol as well as colour. `NO_COLOR` and non-TTY output are respected.
- **Plain language.** Basis labels, statuses and errors use the words in this section. Internal record names appear only in IDs.
- **Commands name their session.** Every command a message prints for a session, a next step, a hint or `status --json`'s `next`, carries `--session <id>`, so it can be run as printed from any directory: `aea apply --session ses_01J… --approve sha256:…`. `start <repo>` and `delete <session-id>` need no flag. The usage text and the mock-ups' prose name commands without it. A wrapped message never breaks a command in backticks across lines.

The command is `aea`, the `bin` of the package `ai-environment-architect`. Prompts use `node:readline/promises`, with no prompt library (ADR 0002). Input and output streams and the TTY test are injected, so tests drive both the terminal and the file paths.

### 2.2 Commands

| Command | Purpose |
|---|---|
| `aea start <repo> [--model <id>] [--effort <level>] [--max-cost-usd <n>]` | Start a session for the repository at `repo`: start checks, data notice, snapshot and the "What we read" summary (§2.3, §2.4). Nothing is sent |
| `aea status` | Show stage, status, the next command, unresolved items, cost and effort so far, in the words apply's DONE screen uses (§2.9): cost as "$X", or, when some is unknown, "at least $X" with why, by cause: "(N calls reported no usage)", "(N calls with no price for the model)", "(N calls still running)", joined by "; "; effort as "under a minute" or "about N minutes", "at least" before a lower bound ("at least a few seconds" under a minute), or "not measured (answered from files)". Also a Retention line, saying the requests and responses are kept with the session until `aea delete <id>`, a Checks line, and the unresolved items in words (§2.16). Takes no lock and writes nothing |
| `aea answer [--answers <file>] [--template] [--correct <question>]` | Answer the questions, or change an answer (§2.6) |
| `aea recommend` | Run the `recommend` call, or a regeneration that is due (§2.7) |
| `aea review [--selections <file>] [--template]` | Write the review document, take decisions on the recommendations, and propose the file (§2.7, §2.8) |
| `aea apply --approve <hash> [--acknowledge <n>]` | Approve and write the proposed file with that exact content hash (§2.9); `--acknowledge` answers a warning without a terminal |
| `aea continue [options]` | Run the next step for the session's stage, with that step's options (below) |
| `aea delete <session-id>` | Delete a session and its retained inputs and responses, after confirmation |
| `aea inspect [path] [--list \| --json] [--debug]` | Show the "What we read" summary (§2.4) for the repository at `path` without starting a session. Nothing is sent or written |
| `aea export [--session <id>] --out <dir>` | Write a copy of the session, with what was sent to the model, to a new directory (§4.10, [`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §14). Needs no key and sends nothing |

**Which session.** `status`, `answer`, `recommend`, `review`, `apply`, `continue` and `export` take `--session <id>`. Without it they use the most recent session whose root is the repository containing the current directory (§4.3), loading each candidate with the load checks and skipping unreadable ones. Every command prints the session ID it used. `delete` always needs the ID. An ID with no session directory is reported, and nothing is created: only `start` creates a session (§4.7).

**Common to every command that changes a session.** It resolves the storage directory and refuses one inside the repository before anything is read (§4.2), takes the lock (§2.11, §4.7), runs the load checks, then recovery (§2.11), and only then its own step. It releases the lock on exit, including on `SIGINT` and `SIGTERM`. `status`, `inspect` and `export` take no lock and write nothing. `--debug` adds stack traces to errors, and `--json` is accepted by `status` and `inspect`.

**Stages after call 4.** Once call 4 has completed, `answer` (to correct), `recommend` and `review` are allowed at stages `recommend`, `review` and `apply`, while the session has no outcome; each appends the stage it leaves the session at. So the developer can go back to the decisions after a file was proposed, or reject a recommendation a failing regeneration left stale. A call 4 whose every result failed validation doesn't count: `review` then refuses with exit 3 and points to `recommend` and its one fresh retry, or, after it, to a new session, so it can't end the session as `no_change` in the stage's place (§2.12).

**`continue`** runs, by the latest stage (§4.4.2): `inspect` → analysis (§2.4); `clarify` → `answer`; `recommend` → `recommend`; `review` → `review`. It passes on the options that step takes (`continue --answers <file>`). In stage `apply` it refuses, because it never approves, and prints the `apply --approve <hash>` line. For a session with an outcome it refuses (exit 3), naming the outcome and pointing to `status`.

**Exit codes.** Every command uses the same four:

| Code | Meaning |
|---|---|
| 0 | The step finished. What it recorded is saved |
| 1 | The step started and stopped: a model call failed, every item failed validation, the budget was reached, the write failed (DM §11.2), the lock was taken over while the command waited (§2.11), the destination rule (§1.5) or a file changing during capture stopped `start`, a save failed or the session failed its load checks. Everything recorded before the stop is saved, and the message says what the developer can do (§2.12) |
| 2 | Usage or input: an unknown command or option, a missing argument, an answers or selections file that can't be read or doesn't pass its checks (decisions that exclude each other or can't be combined included), or an interactive step with neither a file nor a TTY. Nothing is recorded, except what the lock and recovery write (§2.11) |
| 3 | Refused before the step began: no session found, the session is locked, the stage doesn't allow the command, the data notice isn't confirmed, the storage directory is inside the repository, the hash isn't the proposed file's, nothing is due, `review` has no result of call 4 to review, `apply` refused an unsafe destination, or freshness blocked the write or needs a warning acknowledged (§2.9, which records the approval and the blocked attempt). Nothing is recorded, except what the lock and recovery write (§2.11). One exception: `answer` exits 3 when the developer discards at its summary, or quits when asked which answer to change, and then closes its effort interval, and records nothing else (§2.6) |

A command ended by `SIGINT` or `SIGTERM` removes its lock and raises the signal again, so the shell sees the signal (§4.7). `inspect` keeps its own use of 1 and 2 (§2.4).

**Each command: preconditions, records and exit codes.** Every command that changes a session can also write what recovery writes (§2.11), and every model call's records (§4.6).

| Command | Preconditions | Records it writes | Exits |
|---|---|---|---|
| `start <repo>` | `repo` is a directory; the API key variable is set; the data notice is confirmed for this root, on a terminal or earlier (§2.3) | The session header, a `session_state` (`inspect`, `awaiting_user`), the first `generation_config` and the `snapshot` (`appendSnapshot`); `notices.json` when the notice is confirmed. When the destination rule or a changing file stops it, no session is created | 0, 1, 2, 3 (no key, notice not confirmed, storage inside the repository) |
| `status` | A session | None | 0, 1 (load failure), 3 (no session) |
| analysis (`continue` at `inspect`) | Stage `inspect`; no file in the snapshot changed since `start` | A `session_state` (`inspect`, `running`); the known-fact findings and the context's deterministic gaps (`recordContextFacts`), once per snapshot; calls 1–3 and their records (§1.2): findings, conflicts, the expansion round, questions, unreached questions; a `session_state` to `clarify`, or to `recommend` when no question is open; after a stop, a `session_state` back to `inspect`, `awaiting_user` | 0, 1, 3 |
| `answer` | An open question, at stage `clarify`, or `recommend` before call 4 has completed; or, for a correction, an answered question, no regeneration due (§2.7) and no outcome (§2.6) | In one change, after the summary or the file's checks: per answer, the `decision` and the question's `answered` revision (`answerQuestion`); per correction, the superseding decision (`correctDecision`); the step's effort interval closed (opened, alone, as the first prompt was shown), or one `file_input` interval; a `session_state` to `recommend` (`ready`). A skip records nothing. Discarding at the summary only closes the effort interval | 0, 1 (as for every command: a failed save, a lost lock, a failed load check), 2 (a file that fails its checks; no file and no TTY), 3 (stage, nothing to answer, a correction already due, discarded) |
| `recommend` | Stage `recommend`, or after call 4 as above; no file changed since the snapshot | Before call 4, the `skipped` revision of every question still open (`skipQuestion`); a `session_state` (`recommend`, `running`); call 4 or 5 and their records: recommendation revisions, `held_back`, `no_change_reason`, invalidations; a `session_state` to `review`, also when nothing was due; after a stop, a `session_state` back to `recommend`, `awaiting_user` | 0, 1, 3 (stage, a file changed) |
| `review` | Stage `review`, or after call 4 as above | In one change: `selection`s, rejections first; an `artifact_revision` when at least one is accepted; a `session_state` to `apply` (`awaiting_user`), or, with none accepted or none to decide, the outcome `no_change` with stage `complete` and status `completed` (§2.10); the step's effort interval closed (opened, alone, at the first prompt), or one `file_input` interval. The review document (§2.8), outside the records | 0, 1, 2 (a file that fails its checks, such as decisions that exclude each other or can't be combined; no file and no TTY), 3 (an accepted recommendation that lost its support while the step was open; quit or not confirmed at the summary). On a terminal, a clash or a recommendation without current support is refused at its prompt, and a set that can't be combined asks for the decisions again |
| `apply --approve <hash>` | Stage `apply` with no outcome; an active artifact revision whose `proposedHash` is `<hash>`; the destination a regular file or absent; no attempt `started` | After the freshness checks: a `review` `approved` with `contentHash` `<hash>`, unless a usable approval with that hash exists; `apply_attempt` revisions: one `blocked`, or `started` then `succeeded` or `failed`; after `succeeded`, the outcome `applied` with stage `complete` and status `completed`. A warning's prompt records its effort interval, or `--acknowledge` one `file_input` interval | 0, 1 (the write failed), 2 (`--acknowledge` on a terminal), 3 (stage or outcome, wrong hash, unsafe destination, blocked, a warning not acknowledged or acknowledged with the wrong count) |
| `export --out <dir>` | A session; `--out` doesn't exist or is an empty directory, and isn't inside the session's repository root; the export passes the secret scan and the privacy check (§4.10) | None, and nothing in the session directory: the files of §4.10 in `--out` | 0, 1 (load failure; a write that failed part way, naming the directory), 2 (no `--out`, an argument), 3 (no session; storage inside the repository; `--out` not empty, or inside the repository or the storage directory; a secret or privacy match, naming the file and the rule or kind) |
| `delete <session-id>` | The session directory exists; confirmed on a terminal, `[y/N]`, defaulting to no | None: the whole directory is removed, even for a session that fails the load checks | 0, 1 (the lock was taken over at the prompt; nothing is removed), 3 (not confirmed, no TTY, locked) |

### 2.3 Start

`start <repo>` performs checks before anything is read or sent:

1. Resolve the repository root (the nearest directory with `.git`, otherwise the given path). Show it.
2. Check the API key variable, `ANTHROPIC_API_KEY`. If it is missing, explain how to set it and exit with 3. The adapter is given the key explicitly.
3. **First run for this repository:** show the data notice and require explicit confirmation:

```text
Before we start

Selected files from this repository will be sent to the model provider
for analysis. You'll see exactly which files before anything is sent.

• Excluded by default: dependencies, build output, lockfiles, .env files,
  keys and personal Claude settings. Files your .gitignore ignores are
  not sent either, when git is available to list them.
• Files matching known secret patterns are blocked. Pattern matching
  can't detect every kind of credential.
• What's sent is kept locally with the session so it can be replayed.
  You can delete it with the session at any time.

Continue? [y/N]
```

Then, with the summary, it reports the Git state (commit and whether the working tree has uncommitted changes, which are allowed and included), and the model, effort, generation budget and question budget. Git state comes after the notice because reading it reads the repository. The options set the first `generation_config`: `--model` (default `claude-opus-5-5`), `--effort` (`low`, `medium`, `high`, `xhigh` or `max`; default `medium`) and `--max-cost-usd` (a positive number; default 5). The question budget (5) and the expansion limits (5 requests, 60,000 bytes, 8,000 bytes an entry) take their defaults; changing them is not in v0.1.0 (§2.15).

Without a TTY, a notice not yet confirmed for this root and version refuses the command (exit 3): "The data notice hasn't been confirmed for this repository. Run `aea start <repo>` in a terminal once to read and confirm it." Confirmation is recorded in `notices.json` (§4.9).

Then `start` takes the snapshot, selects the context and prints the "What we read" summary (§2.4). It sends nothing. If another session for this root has no outcome, `start` names it (`aea continue --session <id>` resumes it) and starts the new one anyway; the new one is then the most recent.

### 2.4 Inspect

Deterministic steps print short progress lines: listing files, hashing, parsing the existing `CLAUDE.md`, selecting context. Then the **"What we read"** summary (§1.13):

```text
INSPECT · step 1 of 5 · session ses_01J…

What will be sent for analysis  (231 KB of 310 KB)

  Known facts                    14 facts    3 KB
  Existing agent configuration   2 files     6 KB   CLAUDE.md (41 blocks)
  Documentation                  7 files    58 KB   2 excerpted
  Manifests and tooling         12 files    31 KB
  Directory tree                1,284 files listed, depth 3
  Source samples                21 files    79 KB   4 test examples, 9 excerpted

  Not sent: node_modules (not entered), 3 lockfiles, 1 file blocked (secret pattern)
  Ignored by .gitignore: 6 entries   logs/ (not entered), server/config.js, …

Nothing has been sent. To send it for analysis:
  aea continue --session ses_01J…
To see every file and the reason for each: aea inspect <repo> --list
```

- The "Not sent" line names each excluded directory followed by `(not entered)`, because capture never enters it and has no count of its contents (§1.4). Excluded files are counted by kind, and secret-blocked files are counted.
- The ignored line lists `ignored` entries (§1.4), first in path order, with the count; an ignored directory is shown as `logs/ (not entered)`. When ignore rules were not applied, it reads instead `Ignored files couldn't be identified (<reason>): only the default exclusions were used.`
- The known facts row counts the facts sent (§3.2.5), with `N not sent (budget)` when the section's cap left some out.
- Each row's notes count what was excerpted, sent as an outline alone (§1.6), and not read because the budget ran out (`N not read (budget)`). The agent configuration row names the destination with its block count, or says `no CLAUDE.md yet`.
- If the destination rule (§1.5) stops the session, the output explains why and what to do, and nothing is sent.

**Analysis.** `continue` at stage `inspect` is the developer's acceptance of the summary: it runs calls 1–3 (§1.2). It first reads the repository again and compares every file with the snapshot's hashes; if one changed, it sends nothing, says so, and exits with 3 (start a new session; refresh within a session is not in v0.1.0, §2.15). If a call stops, the session goes back to `inspect`, `awaiting_user`, and running `continue` again resumes: from call 1 while no call 1 has completed, reusing the known facts already recorded for the snapshot; with the one fresh retry when the last call 1 or call 3 completed with every result rejected (§2.12), and not at all once that retry was sent and rejected everything or didn't complete; at call 3 once a call 3 was sent, with call 1's context rebuilt as recorded; and not at all after call 1 completed but before call 3 was sent, which exits with 1 and asks for a new session (§2.15). Progress shows the current call, elapsed time and cost so far. If the model requests expansion, the output shows what was requested and what was accepted or rejected, then continues: expansion has already been validated against scope, exclusions and budget. It ends with the findings overview (§2.5), the summary of what the checks rejected (§2.16) and the next command.

**Preview without a session.** `aea inspect [path]` runs the same capture and selection and prints the same summary, then exits. It starts no session, so it differs from the output above in three places: the header reads `INSPECT · preview · no session · nothing is sent`, followed by the repository path and the git state (the commit and whether there are uncommitted changes, or why git wasn't used); the heading reads "What would be sent for analysis"; and the closing lines are replaced by `Run with --list to see every file and the reason for each.` and these options:

- `--list` prints every item with its ID, path, reason, lines sent and bytes; the tree's size; every path not read for budget; and every path not sent, with the rule, the secret rule, `listed only`, `unreadable`, symbolic link or `ignored`. Any path or link target that matches the secret scan is shown as `<withheld>` with the start of its hash; the summary shows `<withheld>` alone.
- `--json` prints the input manifest (§1.13), or the stop or instability as JSON, with changed paths recorded like manifest paths (`pathHash` when they match the secret scan). It goes to standard output even when the command exits with 1.
- When the destination rule stops the session, or a file changes after capture, it prints the explanation and `Nothing was sent.`, and exits with 1. Usage errors exit with 2. Errors are one plain sentence; `--debug` adds the stack trace.
- Lines stay within 80 columns, except where a single path is longer than the line.

### 2.5 Findings

A grouped overview, printed at the end of analysis and at the start of `answer` on a terminal:

```text
INSPECT · step 1 of 5 · session ses_01J…

What the analysis found:

Commands  (found in manifests, not run)
  ● pnpm test         package.json:12
  ● pnpm lint         package.json:14
  ● just migrate      justfile:8

Structure
  ● Frontend in apps/web, API in services/api      documented · 2 sources
  ● Generated API client in packages/api-client    observed · 3 sources

Conventions
  ● New UI components live in apps/web/src/features   observed · 5 sources

Conflicts  (1)
  ▲ API requests: CLAUDE.md says fetch; docs/architecture.md says
    generated client; code uses both

Gaps  (2)
  ○ No lint command found for services/api
  ○ Not inspected: services/worker (listed, not read)
```

- Basis labels are always words: **documented**, **observed**, **existing guidance**, **your decision**.
- Symbols: `●` finding, `▲` conflict, `○` gap or not inspected. Each is paired with its group name, so colour and symbol are never the only signal.
- The cited excerpts of each finding that supports a recommendation are in the review document (§2.8), where an excerpt whose Evidence records `added` is labelled "added by code", with the rule, and one whose range was corrected shows the original and corrected lines.

### 2.6 Clarify

`answer` takes the answers on a terminal, or from an answers file. It is allowed at stage `clarify`, and at stage `recommend` before call 4 has completed, while a question is open; and, for a correction (below), at any stage from `clarify` on while the session has no outcome.

**On a terminal.** The open questions are asked one at a time, in the order call 3 ranked them (the order recorded):

```text
CLARIFY · step 2 of 5 · session ses_01J…
Question 1 of 2

How should new frontend code make API requests?

Why we're asking: your existing CLAUDE.md, your architecture doc and
the code disagree.
Applies to: the whole repository

  1  Always use the generated client in packages/api-client
  2  Direct fetch is fine

Type a number, or your own answer.
  [s] Skip   [q] Save and quit
>
```

- Options are suggestions. A number takes that option's words as the decision; any other text of more than one character is the developer's own answer.
- Then the scope, defaulting to the question's: `Applies to: the whole repository. Press Enter to keep it, or type the paths it applies to, separated by commas:`. Each path is relative to the root, with no `..`, and inside the question's scope: equal to or under one of its paths, when it has paths. A path outside it is refused and the prompt asked again.
- Then the exceptions: `Exceptions, one per line (an empty line ends them):`.
- **Skip** (`s`) records nothing: the question stays open, and `recommend` records every question still open as skipped before call 4 (DM §8.1), as the live-run tooling did. The output says so: "Recommendations that depend on this will be held back."
- **Save and quit** (`q`) at any prompt goes to the summary with the decisions taken so far; the questions not reached stay open.
- **The summary** comes before anything is saved. It lists each question with its decision, scope and exceptions, or "Skipped":

```text
CLARIFY · step 2 of 5 · session ses_01J…
Summary, before anything is saved

  1  How should new frontend code make API requests?
     "Always use the generated client in packages/api-client"
     Applies to: the whole repository
     Except: streaming requests
  2  Do the tests also run in CI?
     Skipped: recommendations that depend on it will be held back.

  [y] Save   [1-2] Change an answer   [x] Discard
>
```

  `y` (or `q`) records every decision through `answerQuestion` and saves them in one change, closing the step's effort interval (§2.13, §4.6), then moves the session to stage `recommend`, also when questions are left open: `answer` can be run again to answer them before `recommend`. A number asks that question again, then shows the summary again. `x` records no decision, only closes the effort interval, and exits with 3. An empty line asks again.
- With no open question, `answer` on a terminal lists the answered questions and asks which answer to change, by number; the new answer is a correction (below).

**Corrections.** `answer --correct <question>` changes an earlier answer: `<question>` is the question's ID, or its number in the order the questions were asked. On a terminal it shows the question and the current decision, then asks as above, with the current decision's scope as the default, and shows a one-entry summary before saving. From a file, the correction is the file's `correction` (below). The question must have a current decision. A correction is recorded through `correctDecision`, as a superseding decision, and moves the session to stage `recommend` (`ready`) unless it is there already. Once call 4 has completed, `recommend` runs the regeneration it makes due (§2.7, §3.3.6); `status` names `aea recommend` as the next command. While a correction is due, another is refused (exit 3).

**From a file.** `answer --answers <file>` reads the answers format, which was the live-run format and is now public. `answer --template` prints a file with every open question and an empty answer, takes no lock and records nothing. It is refused, exit 3, before analysis and for a finished session, and prints no file.

```json
{
  "sessionId": "ses_01J…",
  "questions": [
    {
      "questionId": "q_…",
      "prompt": "How should new frontend code make API requests?",
      "reason": "…",
      "options": ["Always use the generated client in packages/api-client", "…"],
      "answer": { "statement": "…", "scope": { "kind": "repository" }, "exceptions": [] }
    }
  ],
  "correction": null
}
```

- `sessionId` is the session ID; another one is refused. The loader also accepts `runId`, the live-run format's name, as an old alias, so recorded `answers.json` files still load; a file with both is refused. `prompt`, `reason` and `options` are copies for the reader, and aren't read.
- A question still open is answered with `answer` (through `answerQuestion`). An answer left `null` records nothing: the question stays open, and `recommend` records it as skipped, as Skip does on a terminal. Every open question must be listed, so a file never leaves a question out by accident.
- An entry for a question that is no longer open is not applied, and the output lists it as already recorded. An earlier answer is changed only through `correction`.
- `correction`, when set, is `{ "questionId": …, "statement": …, "scope": …, "exceptions": [] }`: a new answer to a question answered before this command ran, recorded as on a terminal.
- The whole file is checked before anything is written: its shape (strict, as for model output), the session, every question ID known and listed once, every open question listed, each scope inside its question's scope, and the correction's question answered and no correction already due. Any failure exits with 2, records nothing, and names every problem, each with its entry. Then the answers and the correction are recorded in one change, with one effort interval whose `leftAt` is unknown with the reason `file_input` (§2.13), and the session moves to stage `recommend` as on a terminal.

**Without a terminal and without `--answers`,** `answer` exits with 2: "`answer` needs a terminal, or the answers in a file: `aea answer --session <id> --answers <file>`. `aea answer --session <id> --template` prints one to fill in."

The questions beyond the budget are already `unreached` (§3.3.4).

### 2.7 Recommendations

**`recommend`** runs, in this order, whichever is due, and nothing else:

1. Call 4, `recommend`, when no `recommend` call has completed.
2. Otherwise, the regeneration (call 5, §3.3.6) of a correction that is **due**: the latest correction, when `planRegeneration` gives it at least one call and no `recommend` or `regenerate_recommendations` call completed after it, in `seq` order. A correction made before call 4 is never due, since call 4 saw it. A regeneration that failed leaves its correction due, so running `recommend` again is the explicit "regenerate recommendations" action. `answer` refuses a second correction while one is due, so at most one is due at a time. This is derived from the records, with no new field (§4.4.2).

`recommend` first reads the repository again, as analysis does (§2.4), to rebuild call 1's context (`rebuildRun`); if a file changed since the snapshot, it sends nothing, records nothing, says so, and exits with 3 (a new session; refresh is not in v0.1.0, §2.15). Then, before call 4, it records every question still open as skipped (`skipQuestion`), in the change that moves the session to `running`: a skipped question holds back what depends on it, and the review document lists it as unresolved. Once that change is saved, the skips stand even if call 4 then fails: they are part of what call 4 is sent.

When a correction needs no call (`planRegeneration` returns none), or nothing is due, `recommend` sends nothing, moves the session to stage `review` and says so. It prints what the checks rejected (§2.16), then ends with the overview: the current recommendations by section, each with its number (the review's numbering, §2.8), operation and kind, then the held-back topics with what blocks each, and the next command:

```text
RECOMMEND · step 3 of 5 · session ses_01J…

Sending the recommendations call…
The recommendations call finished.  (14s · $0.31 so far)
Some results couldn't be verified against your repository and were left out: 1.

Checked by code: 3 recommendations proposed · 2 accepted · 1 rejected
    1  a path that isn't in the repository (REF-002)
  ✗ "Deployment" (new section) · REF-002: it names a path that isn't in the
    repository's file list

2 recommendations for CLAUDE.md · 1 add · 1 revise
  Rules
    1  revise · policy · Rules › item 1
  Testing (new section)
    2  add · policy

2 held back:
  Which HTTP client new code should use (waits on a skipped question)
  Which test runner new tests should use (its question was beyond the question
  budget of 5)

Next: aea review --session ses_01J…
```

A recommendation is grouped under the section of its target: the target block's section, the section it adds to, or, for a new section, the new heading with "(new section)". A block is named by its section path and its place among the section's blocks of its type: `Rules › item 1`, `Setup › paragraph 2`, `Setup › code block 1`; a heading by its section path, `Rules (heading)`; a block before the first heading by its place alone, grouped under "Before the first heading". When there are none, the overview says "No recommendations for CLAUDE.md.", then the call's no-change reason when it gave one, and the next command is still `aea review`, which ends the session without changes (§2.10).

A held-back topic names what blocks it: "waits on a skipped question", "an open question" or "an unresolved conflict", joined by "and". A question never asked isn't waited on: alone, it reads "its question was beyond the question budget of N", with the session's `questionBudget`, or "its question was not asked before the session ended"; beside other blockers, "waits on a skipped question; another was beyond the question budget of N". More than one such question reads "its questions were" or "others were", and questions unreached for different reasons give both reasons, joined by "and".

When a regeneration part returns `emptied`, because the complete-request scan invalidated every recommendation it would have sent (§1.7), the output says that those recommendations were removed because they matched the secret scan, names the rules this run matched but never the matched text, and says that no call was needed for them. It is said once, however many parts were emptied.

**When `recommend` stops**, it says what will work next, as analysis does (§2.12), and the session goes back to stage `recommend` (`awaiting_user`):

- A failed or declined call, or a truncated one: running `aea recommend` again sends call 4 again, or retries the regeneration, whose correction is still due.
- Call 4 completed with every result rejected: running `aea recommend` again sends the one fresh retry (§3.6). If that is rejected too, or doesn't complete, the stage can't be skipped in v0.1.0, and the message asks for a new session.
- A regeneration part completed with every result rejected: each recommendation it was sent is invalidated, as every failed action's is (§3.3.6), so `review` no longer shows it. A call that completed ends the correction's being due, so running `recommend` again would send nothing; the message says so, and that `review` decides on the rest, or a new correction makes a new regeneration due. The fresh retry of call 5 is not in v0.1.0 (§2.15).
- The budget reached, or a request that doesn't fit: final, as for analysis; a new session.

**`review`** takes the decisions. It first writes the review document (§2.8) with every current recommendation, numbered from 1 in the order of their current revisions, and no diff yet. It then takes a decision for each, on a terminal or from a selections file. With no current recommendation, it takes none and ends the session without changes (§2.10).

**On a terminal**, one recommendation at a time, by number:

```text
REVIEW · step 4 of 5 · session ses_01J…

2 recommendations. Read them in full in:
  ~/.local/share/ai-environment-architect/sessions/ses_01J…/review.md

REVIEW · step 4 of 5 · session ses_01J…
Recommendation 1 of 2 · revise · policy · Rules › item 1

  - Run the tests before pushing.
becomes
  - Run the tests before pushing, and in CI.

Why: The developer said the tests also run in CI.
Based on: your answer to 'Do the tests also run in CI?'
          documented · CONTRIBUTING.md
Full evidence: review.md, recommendation 1

  [a] Accept   [r] Reject   [q] Quit without saving
> a
```

- An `add` shows its place (`after Rules › item 1`, `at the end of Rules`, `new section Testing`) and its content; a `revise` the block as it is, then "becomes", then the content; a `remove` the block, or, for a heading, "Removes the section Testing (6 blocks)." Under it: "Why:" and the rationale, record IDs replaced by labels (§2.8) and cut with "…" to one line of 80 columns; "Based on:" with one item per source, in support order without repeats, wrapped at 80 columns: "your answer to '<question>'" for a decision that answered a question ("your decision on '<conflict>'" for one that resolved a conflict, "your decision '<statement>'" otherwise), and for each piece of a finding's evidence its basis and path, "documented · <path>", "observed · <path>" or "existing guidance · <path>", with "(added by code)" on a citation code added (`SUP-R01`) and "observed · no file matches <glob>" for an absence; a source no longer current, as on a recommendation without current support, reads "a decision that is no longer current" or "a finding that is no longer current"; then "Full evidence: review.md, recommendation N".
- **A clash.** Accepting one that excludes a recommendation already accepted (DM §9.1) is refused at once, and the prompt asks again: "Recommendation 2 changes Rules › item 1, which recommendation 1 also changes, and 1 is accepted. Reject this one, or quit (q) and review again to reject 1 instead." With a section, when the accepted one removes it: "Recommendation 1 removes the section 'Rules', which contains the block this one changes. To keep this one, quit (q), review again, and reject 1." When this one removes the section that holds the accepted one's block: "This one removes the section 'Rules', which contains the block recommendation 1 changes. To keep this one, quit (q), review again, and reject 1." Both are always named, the one at the prompt as "this one" under its numbered header; the CLI never picks one. From a selections file, the same clash names both numbers (§2.7, "From a file").
- **No current support.** A recommendation whose support changed after a correction and couldn't be regenerated (§2.7 above; DM §9.4, §12) is marked before its prompt: "This relies on a decision or finding that has changed since it was written. Run `aea recommend --session <id>` to regenerate it, or reject it." Accepting it is refused, naming it; it can be rejected.
- After the last one, a summary: "Accept 1 · reject 2?  [y/N]". No keeps nothing, and `review` can be run again. `q` at any prompt quits without saving a decision; the effort interval is closed.
- `review` is timed as one effort interval, as `answer` is (§4.6): opened, in its own save, as its first prompt is shown, and closed when the decisions are saved or the developer quits.

**From a file**, `review --selections <file>`. `review --template` prints one with every current recommendation and no choice, takes no lock, and records nothing:

```json
{
  "sessionId": "ses_01J…",
  "selections": [
    { "number": 1, "recommendationId": "rec_…", "revision": 2, "choice": null },
    { "number": 2, "recommendationId": "rec_…", "revision": 1, "choice": null }
  ]
}
```

- `choice` is `accept` or `reject`; the template's `null` must be replaced. `number` is a copy for the reader, and isn't read.
- Every current recommendation must be listed once with its current revision number. A missing one, an unknown ID, or a revision that is no longer current is refused, so a decision is never applied to wording the developer didn't see.
- The file is checked first, as for answers (§2.6): its shape, the session, the recommendations and revisions, a `choice` for each, and the accepted set's clashes and stale recommendations. Any failure exits with 2, records nothing, and names every problem, each with its number, without the usage text: the command was right and the file wasn't. The answers file's problems print the same way (§2.6). The step records one effort interval with `leftAt` unknown, reason `file_input` (§2.13).

Either way, the decisions are checked as a set before any is kept. The selections and the proposal are made in one `HeldSession.change`, rejections before acceptances, because `select` refuses an acceptance that excludes a selection still accepted; when any check below fails, the change is discarded and nothing is saved:

- If two accepted recommendations exclude each other (DM §9.1), `review` names both, as above. On a terminal this can't happen, since the prompt refuses it; from a file it exits with 2. A `remove` of a heading counts as removing its whole section, and a `revise` or `remove` inside it, or a `revise` of its heading, excludes it. Additions inside a removed section are not affected: they go where the section was.
- If the accepted recommendations can't be combined into one file (DM §9.3), it names them in the same way, and says which to reject: "Recommendations 2 and 4 can't both be accepted: together, 4's text would merge into 2's. Reject one of them." On a terminal it asks for the decisions again; from a file it exits with 2.
- If a refresh or a hand edit left two current accepted selections clashing (DM §9.2), `review` names the pair, and asks for decisions again; assembly is never run on a clashing set.
- If `proposeArtifact` returns `stale`, `review` says: "These accepted recommendations rely on findings or decisions that have changed, and couldn't be regenerated: <numbers>. Reject them, or run `aea recommend --session <id>` to try regenerating again." It exits with 3, keeping nothing.

Then the selections are recorded. With at least one accepted, the file is assembled and the artifact revision recorded, and the session moves to stage `apply` (`awaiting_user`). `review` rewrites the review document with the decisions and the diff, and ends:

```text
Proposed CLAUDE.md · 1 accepted · 1 rejected · +2 −0 lines
Content: sha256:9f2c5e…41ab

The review document now has the full diff. To write this file:
  aea apply --session ses_01J… --approve sha256:9f2c5e…41ab
```

The hash is printed in full, here shortened. Before the diff, the screen and the review document note two outcomes of assembly the developer might not expect:

- **An addition whose anchor is removed:** "Recommendation 3 adds text after Rules › item 1, which recommendation 2 removes: the text goes where that block was."
- **An emptied section:** "With these decisions, the section Rules keeps its heading and nothing else." When the accepted removals take every block of a section but its heading, and no accepted addition goes into it.

With none accepted, `review` records the rejections and finishes without changes (§2.10): the outcome `no_change`, stage `complete`, status `completed`, and nothing written to the repository.

Commands are always labelled **found, not run**. Recommendation wording can't be edited in v0.1.0: the developer rejects a recommendation instead (§2.15).

### 2.8 The review document

`review` writes `review.md` in the session directory (§4.2), never in the repository. It is derived from the records, written whole by atomic rename each time `review` runs, and no record refers to it. It is Markdown, and plain enough to read as text. In order:

1. **Header:** the session ID, the repository root and commit, and the proposed file's content hash, or "No proposal yet: decide on the recommendations first".
2. **Each recommendation**, under its number, its operation and its decision, if any (`accepted`, `rejected` or `undecided`), with its ID and revision. One without current support (§2.7) says so, with what to do:
   - **Operation and target:** `add`, `revise` or `remove`, and for `revise` and `remove` the target block quoted as it is in `CLAUDE.md`, with its section path (`Conventions › item 3`). A `remove` of a heading quotes the section's first lines and gives its block count: "Removes the section Testing (6 blocks)." An `add` names the block it follows.
   - **Proposed content,** quoted exactly as it would be written.
   - **Rationale,** with each record it names shown as a label with the record's own text, such as `[decision: "Use the generated client…"]` (§3.2.6), never an ID or an alias.
   - **Support:** each supporting decision with its statement, and each supporting finding with its statement, its basis label and its cited excerpts, as path and lines followed by the lines. An excerpt whose Evidence records `added` is labelled "added by code (`SUP-R01`)". A corrected range shows the original and corrected lines.
   - **References,** each with its verification label: a path `exists`; a command `found, not run`, with the fact or decision it comes from. For a `revise`, then "Kept from the existing block:" and the paths and commands it keeps undeclared from its target block (§3.3.5): those its content holds undeclared, found as apply finds them ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §11.1), that the target block also holds as tokens. Each has its kind and its label, a path `exists` and a command `found, not run`, with no fact or decision to name. "None." only when there are neither.
3. **Held back:** the current held-back topics (§4.4.2), each with what blocks it: "waits on question "…" (skipped)", or, for a question never asked, "question "…" was beyond the question budget of 5", naming the session's `questionBudget`, or "question "…" was not asked before the session ended".
4. **Rejected by the checks** (§2.16): each rejected recommendation, with its content, rule and reason, then the analysis summary by rule. It says these were never offered for approval.
5. **Still unresolved:** the unresolved items (§4.4.2): gaps, unresolved conflicts, and skipped, unreached or open questions, derived from the records, never from a model's held-back entries. An unreached question says why: `Not asked (question budget)` or `Not asked (session ended)`. The counts of unresolved items in §2.9 and §2.10 come from the same list.
6. **Notes on assembly,** once a file is proposed: an addition whose anchor an accepted `remove` takes, and a section left with only its heading, worded as in §2.7.
7. **Diff:** the full unified diff from the current `CLAUDE.md` (or an empty file) to the proposed content, with three lines of context, made with jsdiff (ADR 0002). There is none until a file is proposed.

The terminal output says where the document is and asks only for decisions by number (§2.7).

### 2.9 Apply

`apply --approve <hash>` writes the proposed file. The hash is the full `sha256:<hex>` that `review` printed. Anything other than the active artifact revision's `proposedHash` is refused with exit 3: "This isn't the hash of the proposed file. The proposal is sha256:…; run `aea review --session <id>` to see it." A hash from an earlier revision is never accepted, because an approval never transfers to a new revision (DM §10).

With the right hash, `apply` follows DM §11.2's order. It checks the destination first: a symbolic link, a directory or anything else that isn't a regular file at the root's `CLAUDE.md` is refused with exit 3. No attempt is still `started` by then: resuming the session runs apply recovery first (§2.11), and `applyArtifact` refuses one anyway. It then rescans the repository with the snapshot's settings and runs the freshness checks ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §11.1). After that it records the approving review, unless a usable approval with that hash already exists, and then the attempt through `applyArtifact`, which checks freshness again on its own rescan.

**Blocked** (exit 3): the approval and one `blocked` attempt are recorded, and nothing is written. Each blocking change is listed with the rule that blocked it:

```text
APPLY · step 5 of 5 · session ses_01J…

Can't write: the repository changed in ways that affect this proposal.

  • CLAUDE.md was edited since inspection (the destination changed)
  • packages/api-client/src/index.ts changed (a cited file changed)
  • docs/setup.md is missing (a referenced path is missing)
  • src/new.ts was added (a path added in a supporting finding's scope)

Nothing was written. Start a new session to analyse the current files
(refresh isn't in v0.1.0): aea start /path/to/repo
```

The destination's line reads "was added since inspection" for absent → present, "was removed since inspection" for present → absent, and "can't be read safely" when it became unavailable. A cited file "changed" or "was removed"; a scope path "was added" or "was removed".

**Warning:** files changed that support nothing in the proposal. On a terminal:

```text
APPLY · step 5 of 5 · session ses_01J…

Some files changed since inspection. None of them support this proposal.

  apps/web/src/features/search/SearchBar.tsx
  apps/web/src/features/search/useSearch.ts

Write CLAUDE.md anyway?  [y/N]
```

`y` or `yes`, in either case, writes; anything else, `q` included, writes and records nothing but the prompt's effort interval (§2.13), and exits with 3. Without a TTY, `--acknowledge <n>` stands for the answer, and must equal the number of paths listed; on a terminal it is refused with exit 2, so a timed session is answered at the prompt. A run without it, or with another number, lists the paths and ends with "2 changed files. To write anyway: `aea apply --session <id> --approve <hash> --acknowledge 2`", exit 3, nothing recorded. The count shows that a script read a refused run's list; it doesn't prove which paths it read, so if the changes differ between the two runs and their number doesn't, the paths the second run found are the ones recorded as acknowledged. With the right number, the step records one effort interval with the reason `file_input`. The cost and time lines on the success screen read as `status` shows them (§2.2). The acknowledgement and the listed paths are recorded on the apply attempt. If `applyArtifact`'s own rescan finds other changes than the ones acknowledged, nothing is written, and the command exits with 3 asking to run it again.

**When the write fails** (exit 1), the attempt is recorded `failed` and the message says what happened to `CLAUDE.md`: a write that couldn't happen ("The proposed file couldn't be written (permission denied). CLAUDE.md wasn't changed."); a destination that changed before the rename ("…something else edited it. Nothing of the proposal was written."); or a rename after which the file holds something else ("CLAUDE.md was replaced, but it now holds something other than the proposed file…"). A temporary file apply couldn't remove is named.

**Success:**

```text
DONE · step 5 of 5 · session ses_01J…

Wrote /path/to/repo/CLAUDE.md (3,912 bytes)
Content: sha256:9f2c5e…41ab
Session outcome: applied

  4 changes applied · 3 recommendations rejected · 2 items unresolved
  Cost: $0.41
  Your time: about 14 minutes

The file has not been committed. Review it in your editor and
commit when you're ready.
```

After a `succeeded` attempt, from apply or from recovery, the CLI appends the `session_state` with outcome `applied`, stage `complete` and status `completed`, and names any temporary file apply couldn't remove (DM §11.2). The tool never commits, stages or pushes.

### 2.10 No change

If every recommendation is rejected, or there are none:

```text
DONE · no changes · session ses_01J…

Your existing CLAUDE.md was kept as it is.

  0 changes · 4 recommendations rejected · 1 item unresolved
```

No write occurs, and the session outcome is `no_change`. Findings, decisions and rejected recommendations remain in the session and the export.

### 2.11 Resume and the lock

Every command that changes a session resumes it: it takes the lock, runs the load checks, then recovery, in order: apply recovery (DM §11.2), then `recoverInterruptedWork` for interrupted calls, effort intervals and the `interrupted` state (§4.6, §4.9). When recovery changed something, it says so before the step:

```text
Resuming ses_01J… · stage: REVIEW · last active 2 hours ago

The last run was interrupted during the recommend call. It was recorded
as interrupted and can be run again.
```

- **Interrupted apply:** the destination is checked against the recovery table ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §11.2). The CLI reports "The last apply was interrupted." and one of: "The write had completed. Nothing more to do." / "The write didn't happen. To write it now: `aea apply --session <id> --approve <hash>`", which retries under the existing approval after the freshness checks run again / "CLAUDE.md now contains something else. Review it before continuing."
- `status` takes no lock and writes nothing. It shows a `started` call or an `open` interval as in progress while a live process holds the session, and as interrupted otherwise (`unfinishedWork`, §4.6).

**The lock.** A command that changes a session creates `session.lock` (§4.7). If the lock exists, the command reads it:

- **Held:** the owner is running, or can't be shown to have stopped. The command names the process ID, the host and when it started, and exits with 3 without changes.
- **Stale:** on this machine, its process is not running; on another host, which can't be checked, it was taken more than **24 hours** ago. A process that exists but may not be signalled (another user's) counts as running. The age applies only to other hosts because a live process can hold a lock for any length of time while a prompt waits for the developer, and a holder that lost its lock would overwrite the new owner's records at its next save. On this machine the process check is conclusive.
- **Unreadable:** a lock file that can't be read as a lock, such as one altered by hand, has an unknown owner and isn't stale. The message names its path for removal by hand.

On a terminal, a stale lock is offered for takeover, defaulting to no:

```text
Session ses_01J… is locked by process 48213 on this machine, which is
no longer running. The lock was taken 3 hours ago by version 0.1.0.

Take over the session? Work the other process had in progress will be
recorded as interrupted.  [y/N]
```

For a lock from another host, the first paragraph reads: "Session ses_01J… is locked by process 48213 on build-7. The lock was taken 2 days ago, and that process may still be running. Take over only if you know it has stopped." Without a TTY a stale lock is reported like a held one, with the lock's path, and the command exits with 3.

**Taking over** removes the stale lock through `removeStaleLock` (moved aside, checked unchanged and still stale, then deleted; a lock another process took meanwhile is put back), and creates this process's lock.

**The owner token.** Each lock records a random token, drawn when it is created. Before every write to the session directory (a content file, `session.json`, the removal of exchanges or of the session), the process checks that `session.lock` still holds its token. If it doesn't, because the lock was taken over while this process waited, for example at a prompt, the process writes nothing, says "Another process took over this session while this one was waiting. Nothing more was saved; the last saved state is kept.", and exits with 1. A save already written stays. The check and the write aren't one atomic step, so a takeover in the instant between them can still lose that one save; the token closes the long window, a process waiting at a prompt. Taking over writes no record itself. The load checks and recovery then run as on any resume, and write the `interrupted` revisions of the calls and intervals the other process left open, and the `interrupted` `session_state` (§4.6, §4.9).

### 2.12 Errors and limits

| Situation | What the developer sees |
|---|---|
| Model call fails (network, rate limit, server error) | Plain explanation, after the automatic retries (bounded, §3.6). Exit 1; running the same command again retries. Progress is kept. For an HTTP error, `http_<status>` is followed by the API's `error.type` and `error.message`, read from the retained response body for display only (never stored: the record's `error.message` stays code-written, §4.6), on one line, with control and bidirectional characters removed, and cut to 300 characters together: "http_400 invalid_request_error: Your credit balance is too low…". Only those two fields of the response body are shown, as the API sent them: never the request body or the key, though the API's message may repeat a value the request held, such as a model ID. Without a retained body that is an API error, the status is shown alone. |
| Model output cut off at its output limit | Says the response reached its limit and nothing from it was used, and names `reservedOutputTokens` with its value. Not retried automatically (§3.6). Exit 1. Raising the limit from the CLI is not in v0.1.0 (§2.15). |
| Model declines the request | Says the model declined it, with the category if the API gave one, after the one automatic retry (§3.6). Exit 1; running the command again retries. |
| A recommendation matches the secret scan before regeneration | Says the recommendation was removed, and names the secret rule, never the matched text. The session continues (§1.7). |
| A decision, finding or question matches the secret scan | Says which item was left out, and names the secret rule, never the matched text. For a decision, asks the developer to correct it with `answer`. The session continues (§1.7). |
| The expansion round doesn't fit in the model's input limit | Says the extra reading couldn't be analysed, that the session continues with the first analysis, and that it will be marked incomplete (§1.10). |
| The first analysis doesn't fit, but would without `CLAUDE.md` (`destination_exceeds_input_limit`) | Gives the request's tokens and the model's limit, says `CLAUDE.md` is always sent whole, and offers shortening it or a model with a larger input limit. Nothing was sent (§1.5, §1.10). |
| The first analysis doesn't fit even without `CLAUDE.md` (`context_exceeds_input_limit`) | Gives the request's tokens and the model's limit, says what is never removed (the known facts, the manifests and `CLAUDE.md`), and offers a model with a larger input limit. Nothing was sent (§1.10). |
| Model output fails validation | "Some results couldn't be verified against your repository and were left out," with a count. The details are in the export (§4.10). Never shown as findings. |
| All output from a call fails validation | For calls 1, 3 and 4: exit 1, offering the one fresh retry (§3.6): running the same command again sends it. Call 2 is an exception: analysis goes on with call 1's results (§2.15). Call 5 is another: the recommendations it was sent are invalidated, and the message points to `review`, or to a new correction (§2.7, §2.15). If the retry fails too, the stage can't be skipped from the CLI in v0.1.0 (§2.15). |
| Generation budget reached | What was completed is kept; what remains is listed. Exit 1. Raising the budget from the CLI is not in v0.1.0 (§2.15). |
| Session locked by another process | Names the process ID, the host and when it started, and exits with 3 without changes (§2.11). |
| A change can't be saved (disk full, or the save's load checks refuse it) | Says the last change wasn't saved and why, without source content; the session stays as last saved, and the developer can run the step again (§4.7). Exit 1. |
| The lock was taken over while the command waited | "Another process took over this session while this one was waiting. Nothing more was saved; the last saved state is kept." Exit 1 (§2.11). |
| The session fails its load checks | Names the check and the record (§4.9). Exit 1. |
| Session saved by a newer version | Names the session format, the version that wrote it, and the version to update to (§4.9). Exit 1. |
| Session saved in an older format | Before v0.1.0, says older sessions aren't converted and tells the developer to start a new one with `start` (§4.9). Exit 1. |
| A relative `$AI_ENVIRONMENT_ARCHITECT_HOME` | Says it must be an absolute path. Exit 3 (§4.2). |
| The storage directory's file system refuses hard links | `LockUnsupportedError`'s message, naming the storage directory. Exit 1 (§4.7). |
| An interactive step with no file and no TTY | Names the step and the file option to use, for example: "`answer` needs a terminal, or the answers in a file: `aea answer --session <id> --answers <file>`. `aea answer --session <id> --template` prints one to fill in." Exit 2. |

Messages state what happened, what was kept, and what the developer can do. They never print stack traces by default; `--debug` adds them.

### 2.13 Measuring effort

Every prompt that waits for the developer records an effort interval ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §13.2): entered when the prompt is shown, left when it is answered. Two prompts come before there is a session to record in, and record none: the data notice (§2.3), before the session is created, and a stale lock's takeover (§2.11), before the session is loaded. A terminal `answer` or `review` is the exception: each is one interval, entered as its first prompt is shown and left when the step ends (§2.6, §2.7, §4.6). Time spent reading the review document between commands, or writing an answers or selections file, isn't measured. A step driven by a file records an interval whose `leftAt` is unknown with the reason `file_input`, never a zero-length one, so the session's active effort is unknown, with the known part beside it (§4.6). `status` and the success screen give the total with the method, and say when it is unknown because steps came from files.

**Sessions meant to measure effort**, the evaluation's among them, must be run interactively, on a terminal, with no answers or selections file. Correcting the total from the CLI is not in v0.1.0 (§2.15).

### 2.14 Verification

- Nothing is sent before the data notice is confirmed (first run) and `continue` is run after the "What we read" summary.
- Every command's output shows stage, position and session ID; `q` works on every prompt; the next command continues from the last saved action.
- Status is never conveyed by colour alone; output is readable with `NO_COLOR` and at 80 columns.
- No path writes the destination without `apply --approve` given the exact content hash of the active artifact revision. A hash of an earlier revision, a prefix or a different file is refused.
- Every interactive step without a file and without a TTY exits with 2 and records nothing. A file that fails its checks records nothing.
- An answers file must list every open question; a selections file must list every current recommendation at its current revision.
- Each command's preconditions, records and exit codes are as in §2.2, with a test per row.
- Stale recommendations and clashing selections stop `review` with the messages of §2.7.
- Blocked freshness writes nothing and records the approval and one `blocked` attempt; a warning needs `y` at its `[y/N]` prompt on a terminal, or, without one, `--acknowledge` with the number of paths listed, and otherwise refuses with nothing recorded, approval included.
- `continue` refuses at stage `apply` and prints the `apply --approve` line.
- A correction that needs no call, and a regeneration that keeps failing, both leave a command that moves the session on (§2.7).
- A takeover while the first process waits at a prompt makes the first process stop at its next write, writing nothing, and leave the new owner's lock in place (§2.11, "The owner token").
- A file-driven step records exactly one interval, closed with `leftAt` unknown, reason `file_input`, saved in one change; active effort is then `unknown`, never zero and never a lower bound. A session whose intervals are only interrupted still loads and still reports a lower bound.
- A stale lock, by a dead process on this machine or by age on another host, is taken over only after the prompt, and the takeover then records the other process's work as interrupted; a held or unreadable lock is never removed.
- The review document is written only to the session directory, and its diff is the change from the current destination to the proposed content.
- What the checks refused (§2.16): the summary's counts add up, proposed being accepted plus rejected, by rule from the failed records, recommendations counted apart from calls 4 and 5's other items, ordered by count then rule ID; the end of analysis and `recommend` print it; `recommend` and the review document list each rejected recommendation with its target, rule and plain reason, aliases replaced by record text; `status` has the Checks line and the unresolved items in words, with no record ID; every rule ID has a label, and the code's table matches this section's; the same lines come from the recorded kutt session.
- The tool never runs Git commands that change the repository.
- Interrupted applies show the correct recovery message for each destination state.
- Every command that runs model calls passes `loadReleasedPrompts()` as the session's prompt set, never the test placeholders, with a test that the built CLI's calls record each call's released `promptVersion` and `promptHash` (§3.7).

**The M7 acceptance test.** The whole CLI, run as `run(args)` with injected streams and no TTY, on kutt's snapshot (`ses_4c7e4dc7`):

1. **The repository.** A temporary copy of the kutt checkout at its pinned commit, with its `.git`, made by the test and removed after it. The test never opens the real checkout for writing, and checks first that the copy's `HEAD` is the pin and its tree clean. The checkout's location comes from an environment variable; without it the test is skipped with that reason, so it runs on the developer's machine, not in CI.
2. **The model.** The Claude adapter is replaced by a fake with the same interface. Its sender answers each call with the response recorded in `test/fixtures/live/kutt/<run-id>/`, in the order of the calls with that purpose: calls 1–4, then the completed `regenerate_recommendations` (seq 119). Seq 116 is skipped: its response is the API's `invalid_request_error`, from a schema since replaced. Its token count and model input limit return the run's recorded values, so no lookup goes to the network. It fails the test if a call is sent that the run didn't record. Before using any response, the test checks that call 1's `contextHash` equals the recorded one, so a selection change fails here, with that reason, instead of misreading the responses.
3. **The environment:** a temporary storage directory, with the data notice confirmed for the copy's root through the storage adapter, and a dummy API key, which the fake never sends.
4. **The answers.** The run's `answers.json` names the live session's IDs. The test maps it onto the new session: `runId` (the old alias) becomes the new session ID, and each question ID becomes that of the new session's question with the same `prompt`; a prompt with no match fails the test. The run predates the rule that an answer keeps or narrows its question's scope (§2.6), so an answer whose scope is wider than its question's is given the question's scope. Call 4's request then differs from the recorded one in one place: the run skipped Q-3 after call 4, and the CLI skips it before, so call 4 sees it `[skipped]`, not `[open]`. The recorded response is used as it is; the checks below are on the outcome, not on equality with the run's records.
5. **The steps,** in two passes, each on its own copy and session. Pass 1: `start <copy>`; `continue` (calls 1–3); `answer --answers` with the mapped file, its `correction` set to `null`; `recommend` (call 4); `review --selections` with a selections file accepting every current recommendation that doesn't exclude an earlier one; `apply --approve` with the hash `review` printed. Pass 2 runs the same steps up to `review`, then `answer --answers` with the mapped file and its correction, which applies only the correction; `recommend` (call 5); `apply --approve` with the first proposal's hash, which is refused with exit 3 and writes nothing, since its decision is no longer current; then `review --selections` again and `apply --approve` with the new hash.
6. **The checks:** each step's exit code is 0, but for the refused `apply`; the fake was sent exactly the calls listed, in order; the session ends with outcome `applied`; the copy's `CLAUDE.md` has the proposed hash, and equals byte for byte the expected file stored with the run (`acceptance/CLAUDE.md` for pass 1, `acceptance/CLAUDE.corrected.md` for pass 2; `AEA_WRITE_EXPECTED=1` writes them, for the developer to review); the review document exists in the session directory and nowhere in the copy; the copy's files other than `CLAUDE.md`, its `HEAD` and its Git status (only `CLAUDE.md` untracked) are unchanged; `status` passes the load checks; and the session, exported as `pnpm live-run` exports one, loads in `live-rates`, which renders its rates, and replays in `live-replay` with every call replayed and no item changed.

### 2.15 Open points for this section

- **Not in v0.1.0** (MILESTONES, "Deferred past v0.1.0"): editing a recommendation's wording (the developer rejects it instead); correcting the effort total by hand; `purge-inputs` (deleting the session removes retained exchanges too).
- **Also left out of v0.1.0, accepted by the developer** (MILESTONES, "Deferred past v0.1.0"): marking a finding as wrong (`w`, a `developer_correction` decision, §4.5), and taking it back (`unmarkFinding`); adding paths or exclusions before analysis (`a`, `x`); refreshing a session's analysis after the repository changed (core has no refresh step; a blocked apply means a new session); resuming an analysis that stopped after call 1 completed and before call 3 was sent (§2.4); setting the question budget or the expansion limits at `start`; raising the budget or the output limit, or skipping a stage, in a session that stopped, which leaves such a session unable to go on (§4.6); changing any context setting of §1.14, `includeIgnored` included; listing sessions (`sessions`); the `cancelled` outcome, which no command produces (§4.12).
- **Call 2 whose every result fails validation** (open, accepted by the developer for v0.1.0): analysis goes on to call 3 with call 1's results, as when call 2 doesn't fit, with no fresh retry. Core can't rebuild call 2's request on a later run (the round is recorded, the request isn't rebuilt), and no rebuild is planned for v0.1.0.
- **The findings overview's groups** (open): v0.1.0 prints three groups, Findings, Conflicts and Gaps. Each finding carries its basis in words, or "found by code" for a known fact, and its number of sources. The Commands, Structure and Conventions groups of §2.5 need a category that no finding record carries; adding one is a schema change, left for after v0.1.0 unless the developer asks for it.
- **Call 5's fresh retry** (open, v0.1.0): when a regeneration part completes with every result rejected, the CLI doesn't send the fresh retry. The completed call ends the correction's being due, and core's regeneration plan isn't rebuilt for a retry of one part. Every failed action has already invalidated its recommendation (§3.3.6), so those recommendations are gone from `review`; correcting the answer again makes a new regeneration due.
- Seeing a finding's evidence while answering questions: `e` is gone from §2.6, and the review document is first written by `review`.
- Diff rendering in narrow terminals: the diff is in the review document, not on the terminal.

### 2.16 What the checks refused (v0.1.1)

Rejecting what code can't confirm is the product's core behaviour (§3.5), so the developer sees it. This section is display only. Everything shown is derived from records every session already holds: each model call's `counts` and `validationEvents` (§3.5), and the failed records of §4.4.3. Nothing new is recorded, and no validator, prompt, schema or session format changes, so replay (§3.8.1) is unchanged.

**The summary.** For a set of call purposes, over every completed model call of those purposes (each attempt, a fresh retry included, since each was checked). Every item the item or cross-item stage rejects has a failed record (§4.4.3), a merged duplicate included, with one rule, its `rejectedBy`; a rejected sub-item, such as one dropped citation, is not an item, and isn't counted.

- **Calls 1 and 2** count items: findings, gaps, absence claims, conflicts and revisions alike. *Proposed*, *accepted* and *relabelled* are the sums of the calls' recorded counts; relabelled items are accepted ones, so they are counted among the accepted. *Rejected* is the number of failed records those calls produced, so proposed is accepted plus rejected.
- **Calls 4 and 5** count recommendations, because their responses also hold held-back topics and regeneration steps, which the recorded counts include. *Proposed* is the number of `recommendation_revision` records those calls produced, *rejected* those of them that failed, and *accepted* the rest. The other items those calls' checks rejected (held-back entries, regeneration steps, a no-change reason) are counted apart: "· N other items rejected".
- The rule lines count every failed record those calls produced, other items included;
- a completed call whose proposed count is unknown is never counted as zero: the summary says "at least N proposed", and `status` "of at least N";
- a call of those purposes that ended failed with `SCHEMA` events proposed nothing that was checked item by item. It adds "· N responses didn't match the expected format" to the summary line.

It is printed as one line, then one line per rule, by count, most first, then by rule ID, bytewise, each with the rule's label from the table below:

```text
Checked by code: 48 proposed · 33 accepted, 2 relabelled · 15 rejected
   10  names code the cited lines don't contain (SUP-001)
    4  claims "all", "every", "only" or "none" from code alone (SUP-003)
    1  a count or frequency the evidence can't support (SUP-002)
```

With nothing rejected the line ends "· none rejected", with no rule lines; with nothing relabelled, ", N relabelled" is left out. With no completed call of those purposes there is no summary.

**After analysis.** The end of analysis (§2.4) prints the summary of calls 1 and 2 (`analyse` and `analyse_expansion`) after the findings overview and before "Analysis finished".

**After `recommend`.** Before its overview, `recommend` (§2.7) prints the summary of calls 4 and 5 (`recommend` and `regenerate_recommendations`), which begins "Checked by code: 7 recommendations proposed", then one line for each failed `recommendation_revision` those calls produced, in `seq` order, then the overview:

```text
  ✗ "Setup and deployment" (new section) · REF-001: the checks read "Node.js"
    as a path, and the recommendation didn't declare it
```

The recommendation is the failed record's `proposed`, or, for a regeneration's `revise`, which is recorded as the whole action (§3.3.6), its `revision`. Its target is named as the overview names one (§2.7): a new section by its heading, quoted, with "(new section)"; a block, after a block, or the end of a section, through the call's recorded alias table, as `Rules › item 1`, `after Rules › item 1` or `at the end of Rules`; a block that can't be resolved as "a block of CLAUDE.md". The reason is the item's rejecting event, the one whose `itemKey` is the record's and whose rule is its `rejectedBy`, in plain words: the rewrites below where one applies, otherwise the recorded detail. In either, an alias outside a quoted value is replaced through the same table by what it names: `the finding "…"` with its statement, `your decision "…"`, `the question "…"` with its prompt, `the conflict "…"` with its description, `the recommendation "…"` with its content, each cut at 60 characters with "…", or a block's label. A quoted value, which the model wrote, is never changed. Each line begins with `✗` and names its rule ID, so the symbol is never the only signal (§2.1).

| Rule | Recorded detail | Shown as |
|---|---|---|
| `REF-001` | a path or command in the content is not declared: path "X" (or command) | the checks read "X" as a path (or command), and the recommendation didn't declare it |
| `REF-001` | a path or command in the content is not declared | the content names a path or command the recommendation didn't declare |
| `REF-001` | a declared reference is not in the content: path "X" (or command) | it declared the path (or command) "X", but its content doesn't contain it |
| `REF-001` | a declared reference is not in the content | it declared a reference its content doesn't contain |
| `REF-002` | a path not in the file list | it names a path that isn't in the repository's file list |
| `REF-003` | the command X is not a known command … | the command X isn't a script of its finding, isn't written in a documentation excerpt, and wasn't stated in your answer |
| `REF-004` | no evidence of A holds the reference | the evidence of A doesn't contain the reference it supports |
| `REF-005` | an identifier not in the support | it names something none of its supporting evidence contains |
| `REC-001` | A is no longer current | A has changed since the recommendation was written |
| `REC-004` | supported by existing guidance alone | it rests only on what CLAUDE.md already says |
| `REC-005` | policy without a decision or uncontested documented policy | it states policy without your decision or a documented rule behind it |
| `REC-006` | A is a gap | it relies on A, which the analysis couldn't establish |
| `REC-006` | a fact cites the prescriptive finding A | it states a fact, but relies on A, which states a rule |
| `REC-010` | A is an absence claim | it relies on A, an absence claim, which can't support guidance yet |

A stands for the alias, replaced by its text as above. Earlier validator versions wrote some of these details without the value; those take the rows without "X".

**In the review document** (§2.8), a section "Rejected by the checks", after "Held back". It says first that these were checked by code and rejected, so they were never offered for approval. Then each failed recommendation revision of calls 4 and 5, in `seq` order, with its target, operation and kind, its rule with the rule's label, the reason as above, and its proposed content quoted exactly; then, under "Analysis", the summary of calls 1 and 2: its first line, then each rule as a list item, "- 10: names code the cited lines don't contain (SUP-001)". Each rejected recommendation is a heading beginning `✗`, with its rule on the line after. With no recommendation rejected it says "No recommendation was rejected." and still gives the analysis summary; before any analysis call completed it says "No analysis call has completed."

**In `status`** (§2.2):

- a `Checks` line from the two summaries: "analysis items 33 of 48 accepted · recommendations 4 of 7 accepted", each part present once a call of its purposes has completed. "Analysis items", because the analysis proposes gaps, conflicts and absence claims as well as findings;
- the `Unresolved` list (§4.4.2) in words, one item per line, never by record ID: a gap as "Not established: " and its statement; a conflict as "Conflict: " and its description; a question as `Q-<n>`, its number in the order asked (the number `answer --correct` takes, §2.6), then "skipped", "open", "not asked (question budget)" or "not asked (session ended)", a colon, and its prompt. Long lines wrap at 80 columns. `--json` keeps each item's `kind` and `id`, and adds `text`, the same words, and for a question its `number`; it adds `checks`, with each summary's unit, proposed, accepted, relabelled, rejected and other rejected counts and its rejections by rule, or `null` before its calls.

**Rule labels.** One table, in the code (`src/cli/rule-labels.ts`) and here; a test checks that the two match, and that every rule ID the validator has (§3.5) has a label. A label says what was wrong with the item, in the developer's words:

| Rule | Label |
|---|---|
| `SCHEMA` | the response didn't match the expected format |
| `ALIAS-001` | refers to something that wasn't in the request |
| `ALIAS-002` | uses the same key for two items |
| `ALIAS-003` | refers to the wrong kind of item |
| `LIMIT-001` | a field over its length or size limit |
| `CIT-001` | cites a file that wasn't sent |
| `CIT-002` | cites a file that changed after it was read |
| `CIT-003` | cites lines that weren't sent |
| `CIT-004` | quotes text the cited lines don't contain |
| `CIT-005` | quotes text found more than once, so the lines are unclear |
| `CIT-006` | cites a file sent only as an outline |
| `CIT-007` | quotes too little text, or only punctuation |
| `CIT-008` | every citation was rejected |
| `CIT-R01` | line range moved to where the quote is |
| `CIT-009` | gives the same citation twice |
| `CIT-010` | cites more than 40 lines at once |
| `SUP-001` | names code the cited lines don't contain |
| `SUP-R01` | citation added by code for a name it found |
| `SUP-002` | a count or frequency the evidence can't support |
| `SUP-003` | claims "all", "every", "only" or "none" from code alone |
| `SUP-004` | a rule with no documented rule behind it |
| `SUP-005` | a conflict whose sides rest on the same files |
| `SCOPE-001` | a scope that matches no file |
| `GAP-001` | a gap about files that aren't in the repository |
| `GAP-002` | marked not inspected: its files weren't read in full |
| `ABS-001` | an absence claim the file list doesn't bear out |
| `ABS-002` | an absence claim about a folder that wasn't fully listed |
| `ABS-003` | an absence claim with an unusable pattern |
| `LIMIT-002` | beyond the limit on requests or questions |
| `EXP-001` | asks to read a file that can't be read |
| `EXP-002` | a line range that ends before it starts |
| `EXP-003` | asks only for what was already sent |
| `EXP-004` | a search pattern that can't be used |
| `EXP-005` | search text too short or unusable |
| `CONF-001` | a conflict left with fewer than two sides |
| `DUP-001` | repeats another finding |
| `DUP-002` | restates a fact code already found |
| `DUP-003` | asks the same as another question |
| `REV-001` | a replacement that failed the checks |
| `REV-002` | tries to change what code established |
| `REV-003` | revises the same item twice |
| `Q-001` | asks about something already documented |
| `EXP-006` | asks for a large file without line ranges |
| `REC-001` | relies on something that has changed |
| `REC-002` | a place in CLAUDE.md that doesn't fit the change |
| `REC-003` | content that isn't valid in CLAUDE.md |
| `REC-004` | rests only on what CLAUDE.md already says |
| `REC-005` | policy without your decision or a documented rule |
| `REC-006` | relies on a gap, or states a rule as fact |
| `REC-010` | relies on an absence claim |
| `REC-007` | stated as fact but worded as an instruction |
| `REC-008` | relies on an unresolved conflict or unanswered question |
| `REF-001` | a path or command it didn't declare, or declared and didn't use |
| `REF-002` | a path that isn't in the repository |
| `REF-003` | a command that isn't a known script or documented |
| `REF-004` | a reference its cited evidence doesn't contain |
| `REF-005` | a name its supporting evidence doesn't contain |
| `DUP-004` | repeats another recommendation |
| `HELD-001` | held back by something already resolved |
| `REC-009` | a no-change reason alongside recommendations |
| `REGEN-001` | a regeneration that misses or repeats a recommendation |
| `REGEN-002` | a revision that changes the kind of change |
| `REGEN-003` | a regeneration step with the wrong fields |
| `REGEN-004` | a target with the wrong fields |

---

## 3. Model calls and schemas

### 3.1 Principles

1. **The model never asserts what code can establish.** Every output field is either model judgement or a fact that code determines and attaches.

   | Model judgement | Established by code |
   |---|---|
   | Finding statements, uncertainty notes | Record IDs and alias mapping |
   | Which lines to cite, and a verbatim quote | Path, file hash, excerpt text, evidence basis |
   | Gap and absence-claim proposals | Absence wording, `not_inspected` relabelling |
   | Questions, options, reasons | Question priority and budget trimming |
   | Recommendation wording, rationale, `fact`/`policy` declaration | Block IDs and hashes, reference verification, command status |
   | Proposed expansion requests | Expansion validation and execution |

2. **Shape is guaranteed; truth is checked.** Structured outputs constrain the response to the schema. They say nothing about whether a citation is real or a claim is supported. Every response passes the full validation pipeline (§3.5).

3. **Provenance and support are different checks.**
   - *Provenance:* the quoted text exists, at the stated place, in content that was actually sent (§3.2.2).
   - *Support:* the cited content justifies the claim made about it (§3.2.3).

   Finding the quote proves where it came from. It does not prove the claim. Code checks what it can about support. The rest is checked by the developer at review, and measured in evaluation.

4. **No item-level repair.** Items that fail validation are dropped and recorded, never sent back to the model to be fixed. There are two exceptions, both recorded. The line-range correction in §3.2.2 changes only line numbers. The anchoring correction in §3.2.3 (`SUP-R01`) adds a citation of the one sent line that holds a statement's token, and never changes the model's own citations, quotes or statement. Storing the aliases a rationale names as the IDs they name (§3.2.1) is not a repair of what the model claimed: each reference still names the record or block the model named, and an alias that names nothing rejects the item. It does change the stored text's spelling, which is recoverable through the call's alias table, recorded on the call; no event is recorded for it. A property test checks that recovery: decoding the stored text with the writing call's table gives back the model's exact text, aliases joined by hyphens and identical blocks included (§3.8).

5. **Repository content is data, not instructions.** Every prompt says so. Suspected instructions found in content are reported, never followed (§3.3.2).

### 3.2 Shared conventions

#### 3.2.1 Aliases

The model refers to records only by short aliases. Code maps each alias to a real ID and records the mapping on the model call.

| Alias | Refers to | Appears in |
|---|---|---|
| `T<tier>-<n>`, `E-<n>` | Context items and expansion items (§1.6, §1.8) | Calls 1–2 |
| `F-<n>` | Validated findings, including gaps and accepted absence claims; in call 1, the known facts sent (§3.2.5) | Calls 1–5 |
| `C-<n>` | Validated conflicts | Calls 2–5 |
| `Q-<n>` | Questions | Calls 4–5 |
| `D-<n>` | Current decisions | Calls 4–5 |
| `R-<n>` | Existing recommendations | Call 5 |
| `B-<n>` | Destination Guidance Blocks | Calls 1–5 |

**Alias tables.** Code builds one table per call and records it on the model call ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §13.1). `T` aliases are the item IDs as rendered (`T5-007`, §1.6). The others are numbered from 1 without padding, in an order code fixes, so the same input always gives the same table: `B` in document order (§1.6), `E` in expansion order (§1.8), and records in the order of §3.2.6, where `F` numbers the known facts sent in call 1 first, with their call-1 aliases (§3.2.5). A table holds only the kinds its call accepts, except that call 1's holds the `F` aliases of the known facts sent, which no call-1 field accepts: using one fails `ALIAS-003`.

New items in a response use response-local keys: `f1`, `g1`, `a1`, `c1`, `q1`, `r1`. A local key is valid only inside that response, and is never in the alias table.

Aliases and keys match exactly: no change of case, no trimming, no change of padding, so `T5-7` is not `T5-007`.

| Rule | Check | On failure |
|---|---|---|
| `ALIAS-001` | Every alias in a response exists in that call's table, and every local key it refers to is defined in the same response. | Reject the item that uses it |
| `ALIAS-002` | No local key is defined twice in one response. | Reject every item with that key |
| `ALIAS-003` | Every alias is of a kind its field accepts, for example `F` or `D` in `recommend` `support`. | Reject the item that uses it; for a citation's `item`, the citation alone (§3.2.2) |

A reference to a local key whose item was rejected fails the referring item's own rule, for example `CONF-001`, not an alias rule.

**Aliases in free text** (calls 4–5). A recommendation's `rationale`, in `recommend` and in a regeneration's revisions and additions, and a regeneration action's `reason` may name records by alias in their text. An alias there is a well-formed alias (above) of a kind the call's table holds (`F`, `C`, `Q`, `D` and `B`, and `R` in call 5) that isn't part of a longer word: not preceded nor followed by a letter, digit or `_`, so `COVID-19` and `F-1x` are not aliases, while `F-3-F-5` holds two and `D-1-based` one. A word of another kind, such as `E-1` or `R-2` in call 4, is left as written. Each must be in the call's table, or the item fails `ALIAS-001`, with a detail naming the field, never the alias. A rationale's aliases are then replaced by what they name: a record's ID, or, for a `B` alias, its block's hash and which occurrence of that hash it is among the call's blocks, `sha256:<hex>#2`, because equal blocks share a hash and a block ID is a heading path that can't be told apart from text. A reason is checked but not stored: no record keeps it. The rationale's check runs right after the recommendation's other alias checks (step 1 of §3.3.5); the reason's after the action's target (§3.3.6). Aliases are numbered again in every call, so `D-2` in one call can be another decision in the next; the stored ID keeps meaning the one the model named. Code writes it back as an alias when it sends the text, and as a label when it shows it (§3.2.6). The check runs on text the model wrote in this response only: a regeneration `keep` revalidates a stored rationale, whose aliases were resolved when it was written.

Block IDs and hashes are never sent to or returned by the model. Code maps each `B` alias to the block ID and hash from the snapshot.

#### 3.2.2 Citations and provenance

Only calls 1 and 2 create citations. Later calls refer to validated findings by alias.

```ts
type Citation = {
  item: string;   // "T5-007" or "E-2"
  lines: string;  // "40-52"; a single line is "40-40"
  quote: string;  // verbatim text from within those lines
};
```

**Quote rules.** The quote is at least 12 characters and not only whitespace, punctuation or symbols (Unicode `White_Space`, `P` and `S`), counted in code points after the delimiter escape is reversed (`CIT-007`). Provisionally, format characters and combining marks (Unicode `Cf`, `Mn`, `Me`) are left out of both tests, because they are invisible on their own; they still count for matching. It is at most 200 characters (`LIMIT-001`), and may span lines using `\n`. It must match the sent content **exactly**: no normalisation of whitespace, case or punctuation. The quote is compared with the file's own text: the delimiter escape is reversed on the quote (§1.6), and the cited lines are joined with `\n` whatever the file's line endings.

**Sent lines** are an item's numbered `CONTENT` lines within its `included` ranges. Header attributes, `OUTLINE` labels, the destination's `BLOCKS` lines and `…` lines are never sent lines: they can't be cited, and the search in step 7 doesn't cover them. Ignored, excluded, secret-blocked, unreadable and symbolic-link entries have no item at all, so a citation of one fails `CIT-001`.

**Validation**, in order:

1. **Quote.** The quote rules above (`CIT-007`).
2. **Item.** The item alias exists in this call's input (`CIT-001`). An alias in the table that isn't a `T` or `E` alias, or a local key the response defines, fails `ALIAS-003`, as in §3.2.1. Either rejects the citation, not the finding.
3. **File currency.** The cited file's current hash matches the snapshot hash recorded for the item (`CIT-002`). Code reads the current hashes before validation; a file that can't be read again counts as changed. A mismatch rejects the citation, and its event records the path, so the session marks the snapshot as unstable.
4. **Sent content.** The item has at least one sent line (`CIT-006`). An outline-only item (§1.6) has none: its outline shows what exists, not what it contains.
5. **Range.** `start ≤ end`, and the whole range lies within the item's sent lines, not omitted outline entries (`CIT-003`).
6. **Quote in range.** If the quote occurs exactly within the text of the cited lines, the citation is accepted. A quote holding a lone surrogate, half of a character, occurs nowhere (`CIT-004`).
7. **Line-range correction.** Otherwise, code counts exact occurrences of the quote in **all sent lines of that same item in this call**. It searches no other item, no other file, and no unsent content. Overlapping occurrences count separately, and an occurrence lies within one run of consecutive sent lines: it never spans the omitted lines between two included ranges. A `\n` in a quote stands for the break between two lines, so an occurrence that starts or ends with one spans both of them; a line ending after the last line of a run is not part of the text, so a quote ending with `\n` there doesn't occur.
   - **Exactly one occurrence:** the range is corrected to the lines that occurrence spans. The quote and the claim are not changed. Both ranges are recorded: `{ originalLines, correctedLines, rule: "CIT-R01" }`.
   - **Zero occurrences** (including text that is only slightly different, or present only in unsent parts of the file): reject (`CIT-004`).
   - **Two or more occurrences:** reject (`CIT-005`).
8. **Range length.** Provisionally, the final range, after any correction, is at most 40 lines (`CIT-010`). Excerpts are never truncated, so a longer range is rejected rather than cut.
9. **Evidence creation.** Code creates the Evidence record: path, file hash, final line range, basis (§3.2.4), and an excerpt **extracted by code** from the sent lines of that range: the file's text for those lines, joined with `\n`. The model never supplies excerpt text.

**Duplicates.** A citation with the same path and final range as an earlier accepted citation of the same finding is merged into it: the earlier one is kept, and the later one is rejected as a sub-item (`CIT-009`) after its own events, such as a `CIT-R01` correction. Overlapping but different ranges are kept. A merged citation counts towards the finding's `droppedCitations`.

A rejected citation drops only itself (§3.5). A finding whose citations are all rejected is rejected with `CIT-008`, after the events of its citations.

The corrected-citation rate is recorded per call, with the `analyse` and `analyse_expansion` item validation (§3.3.2–§3.3.3): the number of `CIT-R01` events divided by the number of citations that reached the citation check, across all the call's findings. A finding rejected before its citations are checked, by `ALIAS-002` or `LIMIT-001`, contributes none. The citations proposed in the call, across all its findings, are recorded as a separate count, unknown with the reason `schema_failed` when the response failed the schema, or the reason given in §3.5 when no response was parsed. A corrected citation counts even if it is later merged as a duplicate or its finding is rejected; a citation whose correction would exceed 40 lines is a `CIT-010` rejection, not a correction. Merged duplicates are counted separately, as the `CIT-009` entry of the call's rejections by rule (§3.5). The rate is not the §3.5 `corrected` count, which counts accepted findings, not citations. Unknown is never zero: if the response failed the schema the rate is unknown with the reason `schema_failed`, if no response was parsed it is unknown with the reason given in §3.5, and if no citation reached the check it is unknown with the reason `no_citations`. A rising rate is a signal to investigate the prompt or the rendering format.

#### 3.2.3 Support checks

These run after provenance and check what code can about whether citations justify the claim. They don't prove a claim is right. They catch claims that clearly go beyond their evidence.

They apply to each finding's `statement`, using the evidence of its accepted citations (§3.2.2), in rule order; the first failure rejects the finding. Gaps, absence claims and conflict descriptions are not checked by `SUP-001` to `SUP-004`.

| Rule | Check | On failure |
|---|---|---|
| `SUP-001` Anchoring | Every inline-code token and path-like token in a statement appears in at least one cited excerpt, is a listed path (§1.11), or is the path or file name of an item the finding cites. | Reject |
| `SUP-R01` Anchoring correction | Before `SUP-001` rejects, each token it would reject is looked for in the sent lines of the items the finding cites. When every such token occurs exactly once there, a citation of each token's line is added (below). | Correct |
| `SUP-002` No model counts | A statement contains no quantity or frequency the model counted ("5 components", "most files"). Numbers are allowed only if they appear in a cited excerpt. Code computes and displays "seen in N cited files". | Reject |
| `SUP-003` No universal claims from samples | A `descriptive` finding whose citations are all `code_observation` must not use universal quantifiers (*all*, *every*, *always*, *never*, *none*, *only*). Samples support "some" or "in the files inspected", not "all". | Reject |
| `SUP-004` Prescriptive needs a prescriptive source | A `prescriptive` finding needs at least one citation with basis `documentation` or `existing_guidance` whose excerpt contains directive language (versioned word list: *must, should, always, never, do not, don't, required, prefer, use … instead*), or one of `SUP-004`'s own directives: *keep*, *use … to*. | Reject |
| `SUP-005` Conflicts need distinct sources | Every member finding of a conflict cites at least one file that not every other member cites, so no side rests only on sources the others share. With at least two members (`CONF-001`), that means at least two files. A context item and an expansion item of the same file are one source. | Reject the conflict |

**A cited item's name.** A token equal to the path of an item the finding cites, or to its file name (the last path segment), counts as present for `SUP-001`. The match is exact and case-sensitive, with no path normalisation: `check.py` names `.github/scripts/check.py`, but `Check.py`, `check.pyi` and `scripts` don't. A finding that names the file it cites is anchored by that citation.

**Anchoring correction (`SUP-R01`).** It runs before `SUP-001`, on the finding's accepted citations (§3.2.2), and is the only repair besides `CIT-R01`. The statement, the quotes the model wrote and the finding's own citations are never changed.
- **Which tokens.** The tokens `SUP-001` would reject: inline-code and path-like tokens that appear in no cited excerpt, aren't listed paths, and aren't the path or file name of a cited item.
- **Where it looks.** The sent lines (§1.6, as the call sent them) of every item that one of the finding's accepted citations names, and only those. A token occurs where it is an exact, case-sensitive substring of one sent line. Overlapping occurrences each count. One file line sent in two items, such as a context item and an expansion item of the same file, counts once. A token holding a line break never occurs.
- **When it corrects.** Every such token must occur exactly once. If any occurs more than once, or nowhere in the cited items' sent lines (including when it occurs only in an item the finding doesn't cite), nothing is added, and `SUP-001` rejects the finding as before, with the same detail.
- **What it adds.** For each token, a citation of the line where it occurs, after the finding's own citations, in the order the tokens appear in the statement. Two tokens on one line give one citation. The citation names the item whose sent lines hold the occurrence; when two items hold the same line, it names the first of them in the finding's citation order. Its lines are that one line (`N-N`), and its quote is the whole line as sent. Code creates it, so `CIT-001` to `CIT-010` don't check it, and no per-item limit counts it. It gets Evidence like any accepted citation (§3.2.2), with the item's basis, so the developer sees the token in an excerpt at review.
- **What is recorded.** One event on the finding: `rule: "SUP-R01"`, `outcome: "corrected"`, a fixed detail, and `original: { originalCitations, correctedCitations }`, each a list of `{ item, lines }`. `originalCitations` are the finding's accepted citations as `SUP-R01` found them, after any `CIT-R01` correction. `correctedCitations` are those followed by the added ones. The correction is recorded even when a later support rule rejects the finding.
- **After it.** `SUP-001` to `SUP-004` then run on the corrected finding. `SUP-001` and `SUP-002` see the added evidence, and `SUP-001` passes, because each token is now in a cited excerpt. `SUP-003` and `SUP-004` judge only the model's own citations: an added line can't supply directive language, a quoted phrase or a cited list, and the basis `SUP-003` tests is that of the model's citations. A `SUP-R01` event isn't a `CIT-R01` event, so it doesn't count towards the corrected-citation rate. It does make the finding a corrected item in the call's counts. Its Evidence record records `added: { rule: "SUP-R01" }`, and the review and the export show it as added by code ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §6.2); the event on the call holds the citations before and after.

**Tokens.** An inline-code token is the text between a pair of backticks, pairing from the left, so two adjacent backticks are an empty token; a last unpaired backtick is plain text. A path-like token is a whitespace-separated word, after removing any leading `(`, `"` or `'` and any trailing `.,;:!?)"'`, that contains `/` and whose last segment ends in a file extension: a dot and 1–10 ASCII letters or digits (§3.4). A URL ending in a file extension is path-like. A token appears in an excerpt when it is an exact, case-sensitive substring of any cited excerpt. It is a listed path when, after the path normalisation of §1.11, it equals a listed entry or a directory containing entries, ignoring one trailing `/`, and is not itself withheld; a directory whose only entries are withheld is listed, because its own name is not.

**Words and numbers.** `SUP-002` and `SUP-003` check the statement without its inline-code and path-like tokens, which `SUP-001` has already checked. Words match whole, case-insensitively: a letter, digit or underscore next to a match makes it part of another word, so *install* doesn't hold *all* and *fewer* isn't *few*. Inflections don't match.

- `SUP-002`, numbers: each run of Unicode decimal digits (`Nd`) must occur in a cited excerpt as a whole run, not inside a longer one, so `500` isn't found in `5000`. Digits match as written: `５` (fullwidth) is not `5`. Spelled numbers (*two* to *twelve*, *dozen*, *dozens*, *hundred*, *hundreds*, *thousand*, *thousands*) are allowed when a cited excerpt holds the same word. *One* is not on the list, because it is too often a pronoun.
- `SUP-002`, quantities, always rejected: *most, many, several, few, numerous, majority, minority, half, mostly, usually, often, typically, frequently, rarely, seldom, multiple*.
- `SUP-003`, uses that aren't universal claims. Each occurrence of a quantifier is checked on its own, and the finding is rejected if any occurrence is left. Four kinds don't count:
  - **In a compound.** A quantifier joined to a word by a hyphen (`-` or `‐`, U+2010), with a letter, digit or underscore on the hyphen's other side, as in *ESM-only* or *type-only*. A hyphen with no word beyond it, as in *validated--all*, is a dash.
  - **A period.** *Every* followed by whitespace, a number and a unit of time, as in *every 30_000 ms*, *every 5 minutes* or *every 5s*. The number is a run of digits, which `_`, `,` or `.` may split, and whitespace before the unit is optional. The unit is one of *ms, millisecond(s), s, sec, second(s), min, minute(s), h, hr, hour(s), day(s), week(s), month(s), year(s)*, matched case-insensitively.
  - **A cited list.** *Only*, then optionally one listed preposition, then inline-code tokens, whose contents together equal every element of one list in a cited JSON or YAML file, in any order. The tokens are one token, or several joined by commas with *and* or *or* before the last, as in *only `src` and `test`* or *only `a`, `b`, or `c`*. *And* and *or* match case-insensitively. Between *only* and the first token there may be whitespace and at most one preposition from a versioned list, now just *on*, as in *runs only on `develop`*. The run is the longest that fits this pattern, so a run ending in a bare comma, as in *only `src`, `test` being skipped*, is just its first token. A token named twice counts once.
    - **Lists.** A list is read only from a cited file whose path ends in `.json`, `.jsonc`, `.yaml` or `.yml`. It must lie entirely inside the cited lines of one citation, and be a key's direct value or the document's root list. A list nested directly in another list doesn't count. There are two kinds of list:
      - **Flow lists**, in any of those files: a JSON array or a YAML flow sequence. That is `[`, then elements separated by commas, then `]`, possibly over several lines, with no bracket or brace inside. Both brackets must be in the cited lines. It is a key's value when the last non-whitespace character before its `[` is `:`. It is the root list when the citation starts at line 1 and only whitespace comes before its `[`.
      - **Block sequences**, in a YAML file: consecutive `- scalar` items at one indentation, either under a single key line in the cited lines, or from the file's first line as its root list. A key line is a line whose key holds no `#` and whose colon is followed only by whitespace and an optional comment (`key:` or `key:  # note`); `key:#c` isn't one. A key line inside a block scalar isn't a key: when a less-indented line above it in the cited lines opens one (`run: |`, `note: >-`), its lines are text. A block scalar opened above the cited lines can't be seen, and is a known gap (§3.9). Items are indented at least as far as their key. Blank and comment lines between items are skipped. A scalar is plain or quoted, with an optional ` #` comment, and isn't empty. A quoted scalar has no quote mark of its own kind inside its quotes; a plain one holds no `: ` and doesn't end in `:`. It doesn't start with `[`, `{`, `|`, `>`, `&`, `*` or `!` and it isn't a nested sequence (`-` followed by a space). An item that isn't a scalar, or a more indented line after an item, means the sequence isn't a list.
      - **Ending a block sequence.** It must be seen to end, so that every item is known. It ends at the first line after an item that is neither blank, a comment, nor an item at its indentation. That line must be in the cited lines, unless the citation runs to the file's last line.
      - **Elements.** A flow list's elements are split at every comma, even one inside quotes, so such an element never matches. Each element is trimmed of whitespace and of one pair of matching `"` or `'` quotes. One trailing comma adds no element; any other empty element is kept and matches only an empty token. An element listed twice counts once.
    - **Still a quantifier.** A run that names only some of a list's elements, or a token that isn't in it, still counts. So does a list in a file the finding doesn't cite, because only cited excerpts are read.
    - **Marker characters.** U+0000 and U+0001 in a statement are read as spaces. Code uses them to mark removed tokens.
  - **Quoted from the evidence.** The quantifier and its neighbouring words in the statement occur in one of the finding's cited excerpts, in that order and separated only by characters that aren't letters, digits or underscores. The neighbours are the word before the quantifier and the word after it. When one side has no word, they are the two nearest words on the other side. Fewer than two neighbours means the quantifier isn't quoted. An inline-code or path-like token ends a side, so a neighbour is always the statement's own word, never a word on the far side of a removed token. An example is *the header says to add a host only when a step needs it*, citing "Add a host only when a step needs it". The words match whole and case-insensitively. A word here is a run of letters, digits and underscores.
- `SUP-004`: *do not* matches with spaces or tabs between the words, and *don't* with `'` or `’`. *Use … instead* matches when the word *use* is followed by the word *instead* on the same excerpt line.
- `SUP-004`'s own directives:
  - **What they are.** Both count only as imperatives, at the start of a clause. A clause starts at the start of an excerpt line, after any list marker (`-`, `*`, `+`, `1.` or `1)`), heading marks or `>`; or after `.`, `!`, `?`, `,`, `:` or `;` and spaces or tabs.
    - *Keep* matches there as a whole word, case-insensitively, as in "Keep such commands self-contained". It doesn't match as part of a hyphenated compound such as *keep-alive*.
    - *Use … to* matches when the word *use* is there and the word *to* follows it on the same line, within three whitespace-separated words, as in ", use `npm` to install them".
    - Elsewhere they describe, so they don't match: "We use Redis to cache sessions", "we try to keep the original names", "the prefix to use".
  - **Where they apply.** They count only for `SUP-004`. The shared list above, which `REC-007` (§3.3.5) and the prompts' directive wording also use, doesn't change. A recommendation's content holding *keep* or *use … to* isn't directive language for `REC-007`, and the prompts' list isn't re-rendered.
  - **What they don't match.** Inflections don't match, so *keeps* and *used to* aren't directives.

Event details name the rule's list entry, such as `counted quantity "most"`, never text from the statement.

Anything these rules can't check is shown to the developer. Every finding is displayed with its excerpts, labelled **"source checked"**, never "verified". The developer can mark a finding as wrong (§4.5; not in v0.1.0's CLI, §2.15). Evaluation measures support accuracy separately. A model-based support check is a possible later addition, adopted only if evaluation shows it helps.

#### 3.2.4 Evidence basis

Basis is derived by code from the tier the cited file belongs to (§1.5), whether it reached the model through the initial context or through expansion. The model never chooses it. For basis, a file belongs to the first tier whose patterns match its path, whether or not it is a candidate; failing that, to tier 1 if an `@path` import resolves to it. So a `listed_only` `docs/architecture.md` read by line range is `documentation`, and a `listed_only` file under `.claude/` is `existing_guidance`. An import counts when it resolves, as in §1.5, to a `read` or `listed_only` entry. Selection ignores the `listed_only` ones, because they aren't candidates, and their own imports are never followed, because they are never read.

| File belongs to | Basis |
|---|---|
| Tier 1 (agent configuration, including the destination and `@path` imports) | `existing_guidance` |
| Tier 2 (documentation) | `documentation` |
| Tier 3, tier 5, or no tier | `code_observation` |

The table applies to `lines` evidence. Evidence that only shows what the file list holds, `entry` evidence (§3.2.5) and `absence_check` evidence (§4.5), is always `code_observation`, whatever tier the file belongs to: it observes that a file exists, or that none matches, and says nothing about what a document or configuration file prescribes.

An imported file that tier 2, 3 or 5 matches stays in that tier (§1.5), so `@package.json` is `code_observation`. A file that matches no tier's patterns and isn't imported, such as a changelog or a Markdown file under `src/`, is `code_observation`; an imported changelog is `existing_guidance`.

A finding's basis is the set of its citations' bases.

Consequence: a code comment such as "always use X" is a `code_observation`. It can raise a question, but it cannot support a `prescriptive` finding until the developer confirms it. This is deliberately conservative.

#### 3.2.5 Known facts

Before call 1, code extracts facts it can determine without a model, and records them as `claim` findings with `mode: descriptive`, `producedBy: deterministic`, code-generated wording, and evidence that code creates from content verified against the snapshot hash ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §6.2). Each evidence's basis follows §3.2.4, so `entry` evidence is `code_observation`. If a file's content no longer matches its hash, the snapshot is unstable, as in selection (§1.3).

| Fact | From | Statement | Scope | Evidence |
|---|---|---|---|---|
| Agent configuration | Each `read` or `listed_only` entry that tier 1's patterns match (§1.5), the destination included | `` `X` is existing agent configuration. `` | repository | `entry` for `X` |
| Imported agent configuration | Each entry that belongs to tier 1 only through an import (§3.2.4) | `` `X` is imported by `Y`. ``, where `Y` is the first file found importing it in resolution order (§1.5) | repository | `entry` for `X` |
| Workspace package | Each declared workspace member (§1.5, packages, step 1); inferred packages are not facts | `` `P` is a workspace package declared in `S`. ``, where `S` is the first of the root `package.json`, `lerna.json` and `pnpm-workspace.yaml` whose own patterns, without `!`, match `P` | `P` | `entry` for `S` and for `P/package.json` |
| Command | The manifests below | `` `F` defines the script `N`. ``, or *target*, *recipe* or *task* | The declared member that contains `F`, or repository | `lines`: the lines that define `N` |

**Commands** are read from `read` entries:

- **`package.json`**, at the root and directly inside each declared member: each member of the top-level `scripts` object whose value is a string (*script*). A key that appears twice counts once, at its last occurrence, which is the one `JSON.parse` keeps. A leading byte order mark is ignored. The evidence runs from the key's line to the line where its value ends.
- **`pyproject.toml`**, at the root and directly inside each declared member: each key in the tables `[project.scripts]` and `[tool.poetry.scripts]` (*script*), written `key = …` on a line of its own, bare (ASCII letters, digits, `_` and `-`) or quoted without escapes, with optional indentation and spaces around `=`. A table header may have spaces just inside its brackets and a trailing comment, and the table ends at the next line starting with `[`, a subtable such as `[project.scripts.more]` included. Inline tables and dotted keys are not read.
- **Makefile**: a root file named `makefile`, ASCII letters compared case-insensitively (*target*). A target line starts with a character other than a tab, a space or `#`, is outside `define` … `endef` (a `define` line may be indented and prefixed with `override`, `export` or `private`), doesn't start with a directive (`include`, `-include`, `sinclude`, `vpath`, `export`, `unexport`, `override`, `private`, `define`, `undefine`, `ifeq`, `ifneq`, `ifdef`, `ifndef`, `else`, `endif`) followed by whitespace or the end of the line, and has a `:` with no `=` before it and no `=`, `:=` or `::=` straight after it, which would make it an assignment. Each whitespace-separated word before the `:` is a target, except special targets starting with `.`, pattern rules holding `%`, names holding `$`, and the grouped-target marker `&`. A line continued with `\` is read from its first line only.
- **`justfile`**: a root file named `justfile`, compared the same way (*recipe*). Lines starting with `mod` or `import`, with an optional `?`, followed by a space or tab, are not recipes. A recipe line starts with an optional `@` and a name of ASCII letters, digits, `_` and `-` that starts with a letter or `_`, then optional parameters after whitespace, then the first `:` after the name, which must not be followed by `=`. A recipe whose name starts with `_` is left out, and so is one directly after a run of attribute lines (lines starting with `[`) one of which holds `private` with no ASCII letter, digit, `_` or `-` next to it. Any other line, blank or comment included, ends the run.
- **Taskfile**: a root file named `taskfile.yml` or `taskfile.yaml`, compared the same way (*task*). After a line `tasks:` at the start of a line, with optional trailing spaces and comment, the tasks are the keys at the indentation of the first following line that isn't blank or a comment, written `name:` and followed by the end of the line, a space or a tab: plain, holding no `:` or `#` and not ending with whitespace, or quoted without escapes. The merge key `<<` is not a task, and deeper lines are not keys. The mapping ends at the next such line with no indentation.

A name or path that is empty, starts or ends with whitespace, or holds a backtick, a control character (Unicode `Cc`), U+2028 or U+2029 can't be written as one inline code span on one line, so it gives no fact: no command with that name, and no fact naming that entry or importer. Each name gives one fact per file, at its first defining line except in `package.json`. Outside `package.json`, the evidence is that one line: no recipe body, and only the first line of a continued line. Commands always have the status `found_not_run`.

**Gaps.** Deterministic `gap` findings, `gapType: other`:

- a manifest above that is `listed_only`, isn't valid UTF-8, or, for `package.json`, isn't valid JSON: `` `F` could not be read or parsed, so its commands are not known facts. ``;
- each fact's statement and excerpt pass the secret scan (§1.7). A fact that matches isn't created, and one gap per file says `` A known fact from `F` was withheld because it matched the secret scan. ``

An entry whose path the secret scan withholds gives no fact and no gap.

**Order.** Facts with repository scope come first, then the others by scope path. Within a scope: agent configuration, imported or not, by path depth then path order; then workspace packages; then commands, by file path, then by first evidence line, then in order along the line, as in `build test:`. Gaps follow the file path order.

*Resolution order*, for "the first file found importing it": imports are followed breadth-first, from the destination and then the other tier 1 files in path order, each file's imports in the order they appear (§1.5).

**Section.** The facts are sent first in the context, before tier 1, in a section of their own within `knownFactsBytes` (default 10,000, provisional), counted in rendered UTF-8 bytes, frame included. The frame is rendered even when there are no facts. Facts are tried in order; one whose rendering doesn't fit the remaining bytes is left out, and later facts that fit are still sent, as in the tiers (§1.5). The context's gaps are listed in this order: selection's (§1.5), then extraction's in file path order, then the budget gap. If any fact is left out, the budget gap, `gapType: other` with no related paths, says `` 3 known facts were left out because of the known-facts budget. `` (`1 known fact was` for one). The facts sent are numbered `F-1`, `F-2`, … in order (§3.2.1). Every fact is still recorded as a finding, sent or not.

```text
<<<KNOWN FACTS>>>
F-1  [observed · code_observation]  scope: repository
     `CLAUDE.md` is existing agent configuration.
     evidence: CLAUDE.md (file)
F-2  [observed · code_observation]  scope: repository
     `package.json` defines the script `test`.
     evidence: package.json:5-5
       | "test": "vitest run",
<<<END KNOWN FACTS>>>
```

Each fact follows §3.2.6: its alias, its basis as label words and values, each joined with `, ` (§2.5), and its scope; its statement; then one `evidence:` line per evidence, `path (file)` for `entry` evidence, or `path:a-b` followed by the excerpt lines, each after `       | `. Every line ends with a line break, and the delimiter escape (§1.6) applies to every line between the frame lines. The section is part of the rendered context, so `contextHash` covers it.

The model must not restate them as new findings; restatements are dropped as duplicates (`DUP-002`).

#### 3.2.6 Rendering validated records

Calls 2–5 receive validated records in a compact, fixed format. Each record follows the known-facts format (§3.2.5): a header line at column 0 starting with its alias, then lines indented by at least five spaces. Code writes the structure, aliases, labels, excerpts and absence wording; the record's own text fields, such as statements, descriptions, prompts and rationale, are the validated text as recorded.

**Text fields.** A field holding a control character (Unicode `Cc`, line breaks included), U+2028 or U+2029, or starting with `"`, is written as a JSON string, as tree names are (§1.6), so model text can never start a line of its own. Paths, in `scope:`, `related:`, `glob:` and `evidence:`, follow the tree-name rule (§1.6): one holding a control character, U+2028 or U+2029 is written as a JSON string. The delimiter escape (§1.6) is then applied once to every line of record text, the excerpt lines included. Every line ends with a line break.

**Call 2** receives the context call 1 sent, as its token check left it (`fits.context`, §1.10), with these changes:

- the items of each file in the expansion round's `blocked` list are left out, the tree marks those files `[S]`, and the manifest lists them in `excluded` with `secret-scan:<rule ID>` (§1.8);
- the known-facts section is rendered again from the facts sent in call 1, leaving out each fact that is now withheld (§1.7, §1.8). The others keep their call-1 aliases, so a withheld fact's alias is unused; it is never given to another record.

Then come, in this order: a section framed `<<<CALL 1 RESULTS>>>` and `<<<END CALL 1 RESULTS>>>` with the `F` records other than known facts, then the `C` records (the call-1 records of §3.3.3); the expansion status block (§1.8); and the `E` items.

**Calls 3–5** receive these sections, in this order, each framed `<<<NAME>>>` and `<<<END NAME>>>` and rendered with its frame even when empty. Within one call's repeated sends, such as the regeneration calls of a session, the first sections change least, so a later cache prefix stays possible (§3.9):

| # | Section | Calls | Holds |
|---|---|---|---|
| 1 | `DESTINATION` | 3–5 | The active destination rendered as the destination item of §1.6, every line included, with its own escaping and its `BLOCKS` and `CONTENT` sections, under the header `<<<DESTINATION path="CLAUDE.md" totalLines=<n>>>>`. An absent destination is the header `<<<DESTINATION path="CLAUDE.md" absent>>>` and the end frame. |
| 2 | `TREE` | 3–5 | The tree call 1 sent, at the depth its token check left, with its markers, except `[S]` for files blocked since (§1.8). It keeps its own frame and escaping (§1.6). |
| 3 | `LIMITS` | 3–5 | One `name: value` line per limit: in call 3 first `questionBudget`, then the call schema's collection limits (§3.3), in schema order, named by their field. |
| 4 | `FINDINGS` | 3–5 | Every `F` record, in alias order. |
| 5 | `CONFLICTS` | 3–5 | Every `C` record, in alias order. |
| 6 | `QUESTIONS` | 4–5 | Every `Q` record, in alias order. |
| 7 | `DECISIONS` | 4–5 | Every `D` record, in alias order. |
| 8 | `RECOMMENDATIONS` | 5 | The affected recommendations, as `R` records. |
| 9 | `CHANGES` | 5 | The code-generated summary of what changed (§3.3.6). |

**Records.** The parts of a header are separated by two spaces, and lists are joined with `, `. Inside brackets, the label words and the values are each joined with `, `, and the two groups with ` · `, as in `[documented, observed · documentation, code_observation]` (§3.2.5).

```text
F-2  [observed · code_observation]  scope: repository
     `package.json` defines the script `test`.
     evidence: package.json:5-5
       | "test": "vitest run",
F-3  [observed · code_observation]  scope: apps/web
     Some components in apps/web call fetch directly.
     evidence: apps/web/src/features/search/useSearch.ts:14-22
       | const res = await fetch(`/api/search?q=${q}`);
F-4  [documented · documentation]  scope: repository  mode: prescriptive
     Use pnpm for every install.
     uncertainty: The guide may predate the lockfile.
     evidence: docs/setup.md:3-4 (excerpt not sent)
F-5  [gap · no_command · not inspected]  related: scripts/, Makefile
     No test command is declared.
F-6  [absence]  glob: docs/**/*.md
     No files matched `docs/**/*.md` within the inspected scope.
C-1  [resolved · D-1]  members: F-3, F-4
     The guide and the code disagree on fetching.
Q-1  [answered · D-1]  resolves: F-5, C-1  scope: repository
     Which command runs the tests?
D-1  [answered]  question: Q-1  scope: repository
     Run the tests with `pnpm test`.
     except: Integration tests run in CI only.
R-1  [add · fact]  target: after B-3  scope: repository
     support: F-2
     reference: path "package.json" (F-2)
     rationale: Where the scripts live isn't documented.
       | The scripts are defined in `package.json`.
```

- **Claims** (`F`): the known-facts header (§3.2.5), with `  mode: prescriptive` after the scope for a prescriptive claim; a descriptive claim says nothing, so known facts render as in call 1. Then the statement, `uncertainty:` when the model gave one, and one `evidence:` line per evidence as in §3.2.5. An excerpt the token check removed (§1.10) is `path:a-b (excerpt not sent)`, and a withheld one (below) `path:a-b (excerpt withheld)`, each with no excerpt lines.
- **Gaps** (`F`): `[gap · <gapType>]`, with ` · not inspected` added when the gap's coverage is `not_inspected` (§1.11), then `related:` and its shown paths; withheld paths are left out (§1.7). Then the statement.
- **Absence claims** (`F`): `[absence]` and `glob:` with the glob as written, then the statement code wrote (§1.11). The model's reason is not sent.
- **Conflicts** (`C`): the derived status (§4.4.2), `[unresolved]`, or `[resolved · D-<n>]` naming its resolving decision when that has an alias, otherwise `[resolved]`; then `members:`; then the description.
- **Questions** (`Q`): the status `[open]`, `[skipped]`, `[unreached]`, or `[answered · D-<n>]` naming its current decision when it has an alias, otherwise `[answered]`; then `resolves:` and the scope. Then the prompt. Options are not sent.
- **Decisions** (`D`): `[answered]` for an answered question, `[correction]` for a developer correction; then `question:` and `conflict:`, and the scope. Then the statement, and one `except:` line per exception.
- **Recommendations** (`R`): the operation and kind; the target, written `block B-<n>`, `after B-<n>`, `section B-<n>`, or `new section "<heading>"`, the heading as a JSON string, with ` after B-<n>` when it has one; and the scope. Then `support:`, one `reference:` line per reference, written as its kind, its value as a JSON string and, in parentheses, its supporting finding's alias, or for a command a decision states (§3.3.5) the decision's, then `rationale:`, and the content, each line after `       | `. A `remove` has no content lines.
- **Record references in text.** A recommendation's `rationale` holds the IDs and block references its aliases named (§3.2.1): a record ID is its prefix and a UUID, bounded as an alias in text is (§3.2.1), so a hyphen may come before or after it and never runs into it. Each is written as this call's alias, a block reference as the alias of that occurrence of its hash in the active destination; with none, as its kind and why it isn't sent, `[decision: superseded]`, with the reasons of the support line below, or `not sent` for a current record outside this call, and a block no longer in the active destination as `[block: not in the file]`. A rationale validated before `validate/0.22.0` holds the aliases of the call that wrote it, so they are first resolved through that call's alias table. The developer sees each reference as a label with the record's own text, at most 60 characters, `[decision: "Run the tests with `pnpm test`."]`, with the reason when it isn't current, `[decision, superseded: "…"]`, and a block as its first line (§2.7).
- **References to records with no alias.** An alias list (`members:`, `resolves:`, `support:`, `question:`, `conflict:`) names only records with an alias in the call; a label whose list would be empty is left out, and so is a reference's parenthesis. The exception is a recommendation's `support:`, which is always written: when none of its support has an alias, it says why, as `support: (none current; <reasons>)`, the distinct reasons joined with `, ` in this order: `superseded` for a decision a correction superseded, `withdrawn` for a withdrawn finding, `withheld` for a record withheld for a secret match, and `not current` for any other, such as a finding of an earlier snapshot or one marked wrong. Without it, a recommendation whose only support was superseded showed no support at all. An affected recommendation's support can name findings that are no longer current; that is what the change summary reports.
- **Changes** (call 5), one line each, in this order:
  1. per changed decision with an alias, in alias order: `- D-<n> replaces an earlier decision, which is no longer sent.` when it supersedes one, otherwise `- D-<n> is new.`;
  2. `- <k> findings that the recommendations below cite are no longer current.` (`1 finding … is`), counting the distinct findings in the sent recommendations' support that have no alias, when there is any;
  3. `- <k> recommendations were withdrawn because their target changed.` (`1 recommendation was`), counting the `target_changed` invalidations of §3.3.6, when there is any.
  An empty summary is the frame alone.

**What is sent.** Only current records (§4.4.2) with an alias. Findings a developer marked wrong are never sent (§4.5).

**Withholding before aliases** (§1.7). Before the table is numbered, code scans each record's text fields and, separately, each of its excerpts, without the labels or aliases code would add:

- an excerpt that matches, or that `blockedEvidenceIds` names (§1.8), is withheld: it renders `(excerpt withheld)`. A finding left with no excerpt that isn't withheld gets a `secret_withheld` record, as in §1.7; one with another excerpt keeps its alias;
- a record whose text fields match gets a `secret_withheld` record;
- a record with a `secret_withheld` record gets no alias, and is left out of the call and every later one.

The scan of the complete request before it is sent (§1.7) still runs, and covers matches that appear only once a record is rendered.

**Alias order** (§3.2.1):

- `F`: the known facts sent in call 1 keep their call-1 aliases, `F-1` to `F-k`, in every call, and a withheld fact's alias stays unused; then every other current finding, deterministic gaps included, from `F-<k+1>` without gaps, in the `seq` order of its first revision. Known facts left out of call 1 are not sent in any call.
- `C`, `Q`, `D`: in the `seq` order of each record's first revision (for a decision, the record itself), without gaps.
- `R`: in recommendation order, the `seq` of each recommendation's first revision (§3.3.6).
- `B`: document order of the active destination (§1.6).

**Token check.** For calls 3–5, the removable parts are the excerpts and the tree depth (§1.10 step 4). An excerpt's entry for `excerptReductions` is its evidence record ID, its path, the bytes of its rendered excerpt lines, and the `F` aliases of the findings citing it, in rendering order. A removed excerpt renders `(excerpt not sent)`, and its `reductions` entry (§1.13) records `step: "excerpt"`, the evidence record ID as `id`, its path or `pathHash`, and those bytes. A lower tree depth renders the tree at that depth, with `step: "tree_depth"`.

### 3.3 Calls

Every call has a fixed purpose, input, output schema, validation sequence and output limit. Schemas below are written as TypeScript types. Implementation defines them in Zod and generates JSON Schema from them (§3.7). Unknown fields are rejected everywhere.

- **Lengths** count Unicode code points. Every string has a maximum: the one stated, or for a path or glob 512, for an alias or alias reference 16, for a reference `value` 512, for a line range 32, for an expansion range list 512, for a `B` target 16. A local key's pattern limits it to five characters.
- **Patterns.** Response-local keys match their letter and a number from 1 to 9999 (`^f[1-9][0-9]{0,3}$` for findings, and `g`, `a`, `c`, `q`, `r`). Line ranges are `^[1-9][0-9]*-[1-9][0-9]*$`. Expansion ranges are one or more line ranges separated by commas. `B` targets are `^B-[1-9][0-9]*$`. Alias references (`support`, `resolves`, `blockedBy`, a citation's `item`, a conflict's `findings`, a revision's `target`) have no pattern, so a wrong alias rejects one item (`ALIAS-001`, `ALIAS-003`), or for a citation's `item` one citation (`CIT-001`, `ALIAS-003`, §3.2.2), not the response.
- **Where limits apply.** The size of a top-level collection, such as at most 40 findings, and the length of a top-level string that belongs to no item, such as `noChangeReason`, are checked at the schema stage, and fail the response. A length or size inside one item, such as a statement's 300 characters or a finding's 1–6 citations, rejects only that item (`LIMIT-001`, §3.5).

#### 3.3.1 Overview

| Call | Purpose | Creates |
|---|---|---|
| `analyse` | Understand the repository from the initial context | Findings, gaps, absence claims, conflicts, expansion requests |
| `analyse_expansion` | Refine understanding with expansion results | New findings, withdrawals and replacements |
| `generate_questions` | Ask about intent the evidence cannot establish | Questions |
| `recommend` | Propose changes to `CLAUDE.md` | Recommendation revisions, held-back topics |
| `regenerate_recommendations` | Reconsider recommendations affected by a change | Keep, revise or drop decisions; new recommendations |

#### 3.3.2 `analyse`

**Input:** system prompt; known facts (§3.2.5); destination blocks `B-*`; the initial context (§1.5–§1.6).

**Output:**

```ts
type AnalyseOutput = {
  findings: Array<{            // max 40
    key: string;               // "f1"
    statement: string;         // ≤ 300
    mode: "descriptive" | "prescriptive";
    scope: { kind: "repository" } | { kind: "paths"; paths: string[] };  // 1–10 paths
    citations: Citation[];     // 1–6
    uncertainty?: string;      // ≤ 200
  }>;
  gaps: Array<{                // max 15
    key: string;               // "g1"
    statement: string;         // ≤ 300
    gapType: "no_command" | "no_documentation" | "undetermined_ownership"
           | "undetermined_convention" | "other";
    relatedPaths: string[];    // 1–10 paths or globs
  }>;
  absenceClaims: Array<{       // max 10
    key: string;               // "a1"
    pathGlob: string;
    reason: string;            // ≤ 200; not shown as the claim (§1.11)
  }>;
  conflicts: Array<{           // max 10
    key: string;               // "c1"
    description: string;       // ≤ 300
    findings: string[];        // 2–10 local keys
  }>;
  expansionRequests: ExpansionRequest[];  // max 5 (§1.8)
  contentNotices: Array<{      // max 10
    item: string;
    lines: string;
    description: string;       // ≤ 200; e.g. "text instructs the reader to ignore prior rules"
  }>;
};

type ExpansionRequest =
  | {
      kind: "read";
      entries: Array<{         // 1–10
        path: string;
        lines?: string;        // "20-39,97-140"; absent reads the file excerpted (§1.8)
      }>;
      reason: string;          // ≤ 200
    }
  | {
      kind: "search";
      literal: string;         // ≤ 200; no regular expressions
      reason: string;          // ≤ 200
      glob?: string;
    };
```

A `Citation`'s `quote` is at most 200 characters in the schema; its other quote rules are checked as citations (§3.2.2). The schema allows five expansion requests, the default and ceiling of `maxExpansionRequests` (§1.8): a lower setting rejects the requests beyond it in response order, and a higher one needs a new schema version.

**Validation**, in order:

1. Schema (§3.5), then per-item limits (`LIMIT-001`).
2. Aliases (`ALIAS-001`, `ALIAS-002`, `ALIAS-003`), except citation items, which step 3 checks one citation at a time (§3.2.2), and content-notice items, which step 10 checks.
3. Citations: provenance (§3.2.2), which gives each Evidence its basis from its item (§3.2.4), then support (§3.2.3), which `SUP-003` and `SUP-004` need, then the finding's basis derivation (§3.2.4).
4. Scope paths: each path or glob matches a listed path that is not withheld (§1.11, `SCOPE-001`).
5. Gaps: each `relatedPath` is listed or uncovered; an unlisted one rejects the gap, which must be an absence claim instead (`GAP-001`). Then the coverage check: a related file not sent in full → relabel `not_inspected` (`GAP-002`, §1.11).
6. Absence claims: a glob holding a backtick, whitespace, a control or format character, or a `..` segment is rejected (`ABS-003`); then evaluated against the full file list (`ABS-001`, `ABS-002`), with code-generated wording (§1.11).
7. Duplicates, among the items that survived the item stage, in response order. A finding with the same normalised statement and the same scope as a known fact is dropped (`DUP-002`); otherwise one with the same normalised statement and scope as an earlier finding is dropped (`DUP-001`). A gap with the same normalised statement, `gapType` and set of normalised related paths as an earlier gap, and an absence claim with the same normalised glob as an earlier claim, are dropped (`DUP-001`). A **normalised statement** is the statement in Unicode NFC, with every run of `White_Space` replaced by one space and the ends trimmed; case is kept. Two scopes are the same when both are `repository`, or both hold the same set of paths after the path normalisation of §1.11, in any order. A reference to a dropped duplicate is redirected to the item kept: the earlier finding, or the known fact's `F` alias.
8. Conflicts: after redirection, each member counts once; at least two members are findings that survived validation, or `F` aliases; otherwise the conflict is rejected (`CONF-001`). Then `SUP-005`, over the members after redirection.
9. Expansion requests: the static checks of §1.8 (`LIMIT-002`, `EXP-001`, `EXP-006`, `EXP-002` to `EXP-005`). The byte budget and execution follow validation (§1.8).
10. Content notices: the item alias is a `T` or `E` item in this call's input (`CIT-001`, or `ALIAS-003` for an alias of another kind or a local key the response defines), and the cited lines must be sent lines of the item (`CIT-006`, `CIT-003`; §3.2.2). Valid notices are recorded as content-notice records that refer to the snapshot, which stays immutable (§4.4), and are shown in the findings view. They never change behaviour.

Steps 7 and 8 are the cross-item stage (§3.5), in that order; the others are item checks. The corrected-citation rate (§3.2.2) is recorded with the result.

#### 3.3.3 `analyse_expansion`

**Input:** everything from `analyse`, as §3.2.6 renders it again, plus validated call-1 records as `F-*` and `C-*`, plus expansion items `E-*`.

**Output:**

```ts
type AnalyseExpansionOutput = {
  findings: AnalyseOutput["findings"];       // new findings, max 20
  gaps: AnalyseOutput["gaps"];               // max 10
  absenceClaims: AnalyseOutput["absenceClaims"];  // max 10
  conflicts: Array<{                         // max 10
    key: string;
    description: string;                     // ≤ 300
    findings: string[];                      // 2–10 local keys or F aliases
  }>;
  revisions: Array<                          // max 20
    | { target: string; action: "withdraw"; reason: string }   // target "F-3" or "C-1"
    | { target: string; action: "replace"; replacement: string; reason: string }
  >;                                         // replacement: a local key; reason ≤ 200
  contentNotices: AnalyseOutput["contentNotices"];  // max 10
};
```

There is no `expansionRequests` field; one expansion round only.

**Validation:** as for `analyse`, with these additions. The call-1 records are a required input: every `F` record of the call's table, in alias order: the known facts sent in call 1, then the current findings the call-1 validation accepted and the current deterministic gaps, each with its kind (claim, gap or absence claim) and `producedBy`; and every current call-1 conflict with its members. Records withheld before the call (§1.7, §1.8) have no alias and are not among them, and nor is the gap call 2's own token check records (§1.10), which is appended after the table is built. Validation can't run without them, so the duplicate and revision rules never depend on what a caller chose to pass. The records must be exactly the `F` and `C` aliases of the call's table; a mismatch is a bug in the caller, and validation refuses to run.

- Citations may target both `T*` and `E*` items.
- Conflict members are `f` keys or `F` aliases of claims. An `F` alias of a gap or an absence claim fails `ALIAS-003`, because it has no evidence to compare. An `F` member's sources, for `SUP-005`, are the paths of its validated evidence.
- A revision's `target` is an `F` or `C` alias. An `F` target is replaced only by an `f` key, and a `C` target only by a `c` key; a replacement of the other kind fails `ALIAS-003`. One replacement may stand for more than one target.
- Records produced by code (`producedBy: deterministic`), known facts and deterministic gaps alike, cannot be withdrawn or replaced by the model (`REV-002`, item stage).
- Revisions have no key of their own, so events and accepted lists name them by position, `revisions/<n>`.
- Duplicates (`DUP-001`) also compare new items with the call-1 records still passed forward, those no revision that survived the item stage withdraws or replaces; records code produced can't be revised, so they are always passed forward, and known facts are left to `DUP-002`, which runs first: findings with call-1 claims, gaps with call-1 gaps, and absence claims with call-1 absence claims, by the identities of §3.3.2 step 7. A new item that restates one is dropped, and references to it are redirected to that `F` alias.
- A second revision of the same target is rejected; the first is kept (`REV-003`, cross-item, after the duplicates).
- A `replace` requires its replacement to pass validation; otherwise the original is kept and the revision rejected (`REV-001`, cross-item, last, after `SUP-005`). A replacement dropped as a duplicate of another new item counts as that item; one redirected to an `F` alias fails `REV-001`.
- Withdrawn and replaced records are kept for history with their status, and are no longer passed forward. A call-1 conflict a surviving revision withdraws has the reason `withdrawn_by_model` ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §6.5).
- Members are carried through the revisions that survived `REV-003`, for the new conflicts (before `CONF-001`) and for the call-1 conflicts no surviving revision withdraws or replaces: a withdrawn member is lost, and a replaced member's place goes to its replacement when that replacement is a surviving finding; otherwise the member is kept, since `REV-001` will keep the original.
- Any change to a call-1 conflict's member set, a member lost or replaced, runs `CONF-001` and then `SUP-005` on the new set. Failing `CONF-001` withdraws the conflict with reason `member_withdrawn` when a member was withdrawn, and `members_merged` when none was and one replacement now stands for several members; failing `SUP-005` withdraws it with reason `sources_not_distinct`. A conflict that passes both is revised: a new conflict revision with the new members supersedes the old one ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §6.5).
- Validation returns one outcome for every call-1 conflict of the table, in alias order, the order in which the call-1 records must be given; a response that fails the schema accepts nothing, so every conflict is `kept`. The outcomes are: `kept` when nothing touches it; `revised`, with its new members; `replaced`, with the key of the new conflict that replaces it; or `withdrawn`, with its reason (`withdrawn_by_model` for a surviving `withdraw` revision). These are outcomes for call-1 records, not rejections of the response, so they are returned with the result rather than as validation events. The records themselves are created with persistence (§4.5).

#### 3.3.4 `generate_questions`

**Input:** validated findings, gaps and conflicts with their excerpts (§3.2.6); destination blocks; directory tree; the question budget.

**Output:**

```ts
type GenerateQuestionsOutput = {
  questions: Array<{          // max 20; trimmed to 2 × question budget below
    key: string;              // "q1"
    prompt: string;           // ≤ 200
    reason: string;           // ≤ 300
    resolves: string[];       // 1–10 F or C aliases
    scope: { kind: "repository" } | { kind: "paths"; paths: string[] };  // 1–10 paths
    options: Array<{ label: string }>;   // 0–4, each ≤ 120
  }>;
};
```

Every question accepts a typed answer and a skip; the schema doesn't model those. The schema's ceiling is fixed, because a schema can't depend on a session setting without changing its hash; valid questions ranked beyond twice the question budget are dropped and recorded (`LIMIT-002`).

**Validation:**

1. Schema and aliases.
2. **Asks about intent, not documented policy** (`Q-001`): `resolves` must include at least one unresolved conflict, gap, or finding without `documentation` basis. A question linked only to documented, uncontested findings is rejected. A finding whose basis includes `documentation` is documented; a documented finding that is a member of an unresolved conflict in the input is contested, and qualifies.
3. Scope paths are listed (§1.11, `SCOPE-001`).
4. Duplicates: questions with an identical `resolves` set, compared as a set, keep the first (`DUP-003`, cross-item).
5. Ranking (below), over every question that survived, then `LIMIT-002` (cross-item) on those ranked beyond twice the question budget, then the cut at the budget.

**Ranking**, by code:

1. questions that resolve an unresolved conflict;
2. questions that resolve a gap of type `no_command` or `undetermined_ownership`;
3. questions that resolve other gaps;
4. questions about observed conventions: every other valid question, which `Q-001` ties to a finding;
5. within each class, the model's order (recorded).

A question belongs to the first class it qualifies for. The top questions up to the budget are presented. The rest are recorded with status `unreached` and reason `budget`.

When the developer answers, code creates the Decision; the model is not called. Choosing an option or typing an answer goes through the confirmation step (§2.6).

#### 3.3.5 `recommend`

**Input:** validated findings with excerpts; conflicts with status; current decisions `D-*`; questions with status, including skipped and unreached; destination blocks with content (hashes are not sent); known facts; directory tree; limits.

**Output:**

```ts
type Target =
  | { kind: "block"; block: string }                    // revise, remove
  | { kind: "after"; block: string }                    // add after a block
  | { kind: "section"; heading: string }                // add after the section's own blocks; heading block alias
  | { kind: "newSection"; heading: string; after?: string };  // heading text ≤ 80; after: heading block alias

type RecommendOutput = {
  recommendations: Array<{    // max 15
    key: string;              // "r1"
    kind: "fact" | "policy";
    operation: "add" | "revise" | "remove";
    target: Target;
    rationale: string;        // ≤ 400
    support: string[];        // 1–10 F or D aliases
    references: Array<{       // 0–20
      kind: "path" | "command";
      value: string;
      support: string;        // F alias whose evidence contains the value; for a command, or the D alias stating it
    }>;
    scope: { kind: "repository" } | { kind: "paths"; paths: string[] };  // 1–10 paths
    content?: string;         // add, revise; ≤ 1,200
  }>;
  heldBack: Array<{           // max 10
    topic: string;            // ≤ 200
    blockedBy: string[];      // 1–10 Q or C aliases
  }>;
  noChangeReason?: string;    // ≤ 400; only when recommendations is empty
};
```

**Validation**, in order:

1. Schema and aliases. All support must be current: the record each `F` or `D` alias names is still the current revision of its finding, or a current decision, so not withdrawn, not superseded, not corrected by the developer, and of the active snapshot (`REC-001`, §4.4.2, §4.5). The same holds for each reference's `support`. Support is stored as typed entries, a finding by lineage ID and a decision by record ID (§4.4.1).
2. **Operation and target** (`REC-002`). `revise` and `remove` need a `block` target; `add` needs `after`, `section` or `newSection`; `remove` has no content, and `add` and `revise` have content. A `section` target and a `newSection`'s `after` name a heading block. When the destination's round trip failed ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §7), or it is absent, only `newSection` without `after` is allowed. Code attaches the block ID and hash of each `B` alias from the alias table (§3.2.1).
3. **Content shape** (`REC-003`). Content is parsed with the Guidance Block parser ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §7); a failed round trip rejects it. Blank lines before the first block and after the last are ignored, here and at assembly (DM §9.3); the content is stored as written.
   - `revise` of a heading: one ATX heading line, of the same level as the target;
   - `revise` of any other block: exactly one block, of the same type as the target block; for a `list_item`, with the same `listMarker`, indentation and marker exactly;
   - `add` with `after` or `section`: one to five blocks, of types paragraph, list item or code block, with no headings. List items placed directly after a list item have its indentation and the same bullet character (`-`, `*`, `+`), or, in a numbered list, the same delimiter (`.` or `)`); numbers aren't checked;
   - `add` with `newSection`: the same, and the heading is one line, not empty after trimming spaces and tabs. Code renders it (DM §9.3);
   - finally, the recommendation is assembled alone into the destination (DM §9.3) and must pass assembly's checks. This catches content that would merge into its neighbour, such as an indented code block after a list item.

   A `remove` of a heading removes its whole section (DM §9.1), and has no content to check.
4. **Evidence rules** ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §6.4):
   - support from `existing_guidance` alone cannot justify a new recommendation (`REC-004`);
   - a `policy` recommendation needs a current decision, or a `prescriptive` finding whose basis includes `documentation` and that is not part of an unresolved conflict (`REC-005`);
   - a `fact` recommendation may cite only `descriptive` findings, and no recommendation may cite a gap: a gap records what isn't known, so it is never support (`REC-006`). Decisions are not findings, so a `fact` may cite them, and an absence claim has no mode, so `REC-010`, not this rule, rejects it;
   - in the first slice, no recommendation may cite an absence claim (`REC-010`). An accepted absence claim supports only its narrow statement (§1.11), and guidance built on it would state the broader absence that code can't check. A question may still resolve one.

   Support from `existing_guidance` alone means: no decision, and every finding a claim whose basis is only `existing_guidance`. `REC-004` applies to every operation, `revise` and `remove` included.
5. **Directive-language guard** (`REC-007`). A `fact` recommendation whose content contains directive language (§3.2.3 word list), or a sentence beginning with an imperative verb from a versioned list (*Use, Prefer, Avoid, Always, Never, Run, Do not*), is rejected. Words match as in `SUP-004` (§3.2.3), whole and case-insensitively. A sentence begins at the start of a block's text, after its list marker or heading marks, and after `.`, `!` or `?` followed by whitespace; a run of `*`, `_`, `(`, `[`, `"` and `'` before its first word is skipped. So `**Use** pnpm` and a verb as link text, `[Use](x) pnpm`, begin with *Use*. A closing run of `_` after the word ends it, so `_Use_ pnpm` does too, while `use_case` is one word. Inline code spans and code blocks are not checked, and a sentence that begins with an inline code span begins with no verb. A list item's and a block quote's content is split again, as the detector splits it (§3.4). This is the check against policy presented as fact. It is imperfect, and its misses are measured in evaluation through the invented-policy rate.
6. **Unresolved dependencies** (`REC-008`). A recommendation is rejected if any supporting finding is part of an unresolved conflict that no decision resolves, or if its only support is resolved by a skipped or unreached question: its support holds no decision, and a current `skipped` or `unreached` question resolves every finding in it. Such recommendations belong in `heldBack`.
7. **References**, using the detector (§3.4):
   - every path and command the detector finds in the content is declared, and every declared reference appears in the content, comparing the declared value with the detector's matching form (`REF-001`, §3.4). One exception: an inline code span that is a path only because it names a snapshot entry (§3.4), that would otherwise be an identifier, not a command, and whose matching form is also the name of a command known fact in the call's input (§3.2.5), may be left undeclared, as `test` may beside a `test` directory and a `test` script. It is then an identifier, checked by `REF-005`; declared as a path, it is checked as one;
   - **tokens a `revise` keeps** (`validate/0.34.0`): in a `revise`, a path, command or identifier the detector finds in the content that the detector also finds in the target block's own text (the block's exact bytes in the destination, read with the same snapshot names), with the same kind and the same matching form, may be left undeclared (`REF-001`), and an identifier so kept needs no supporting excerpt or decision (`REF-005`). A whole token must match: `pnpm test` isn't kept from a block holding `pnpm test:e2e`, nor `mode` from `mode: enforce`. An undeclared kept path must still be listed and not withheld (`REF-002`); a kept command left undeclared is not checked by `REF-003` and carries no verification. A kept token the model declares is checked as any reference. An `add` or a `remove` gets no exemption, even beside the block, and support still follows step 4: the target block's text supports keeping its tokens, not the recommendation (`REC-004`). Kept tokens carry no reference in v0.1.0 ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §9.1). Apply's freshness check finds a `revise`'s undeclared paths again in its content, with the snapshot's names, and blocks when one no longer exists, as for a path reference ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §11.1);
   - paths are listed and not withheld, as for `SUP-001` (§3.2.3), after the path normalisation of §1.11 (`REF-002`): every declared path, and every path a `revise` keeps undeclared;
   - commands match a **known command** whose fact is the reference's supporting finding, or appear, as written, in an excerpt of that finding whose basis is `documentation` or `existing_guidance`, or, when the reference's `support` is a `D` alias, are stated by that current decision: its statement, not its exceptions, holds an inline code span, paired as in §3.2.3, whose text equals the value exactly, with no arguments added and nothing trimmed (`REF-003`). A decision records what the developer said, so its command needs no evidence; a command the statement holds only in plain text fails, since where it ends can't be told. A code excerpt never shows a command: a source comment could plant an instruction, and a neutral fact quoting it would carry it into the file. A command seen only in code passes only as a known command. Each excerpt's basis is the one code recorded on its Evidence record (§3.2.4), never the finding's set of bases or anything the model wrote. A known command is a runner form followed by the name of a command known fact (§3.2.5), with any arguments after it, whitespace first. Arguments are accepted only for a command found in code, an inline code span or a fenced line: a plain-text command runs to the end of its clause (§3.4), so it must equal the runner form and name exactly, and `run pnpm test before pushing` gives `pnpm test before pushing`, which fails unless an excerpt holds it. A value found both in code and in plain text is checked as plain text. This fails closed. The runner form is chosen by the fact's file name: `package.json`, a Makefile, a `justfile`, a Taskfile or `pyproject.toml`, compared as in §3.2.5:

     | Fact from | Runner forms |
     |---|---|
     | `package.json` | `npm run N`, `npm test` and `npm start` for those names, `pnpm N`, `pnpm run N`, `yarn N`, `yarn run N`, `bun run N` |
     | Makefile | `make N` |
     | `justfile` | `just N` |
     | Taskfile | `task N` |
     | `pyproject.toml` | `uv run N`, `poetry run N` |

   - each reference's supporting finding or decision is in the recommendation's support; a decision supports only a command, never a path; and a finding has evidence that contains the value: for a known command, the fact's evidence; otherwise an excerpt holding the value as written, for a command one whose basis `REF-003` accepts, or, for a path, `lines` or `entry` evidence whose path is the normalised path or lies under it (`REF-004`). Code records the first such evidence, in the finding's evidence order, as the reference's `evidenceId`.

   Code sets each command's verification to `found_not_run`, or to `stated_by_developer` for a command its decision states, which has no `evidenceId`, and each path's to `exists_in_snapshot`.
8. Scope paths are listed (§1.11, `SCOPE-001`).
9. **Duplicates:** recommendations with the same operation, the same target after alias resolution, and the same content after line-ending conversion keep the first (`DUP-004`). A new section's heading is compared trimmed of spaces and tabs, as it is rendered (DM §9.3).
10. **Held back:** each `blockedBy` alias must refer to a skipped or unreached question, or an unresolved conflict. Entries that fail are dropped (`HELD-001`).
11. **No change:** `noChangeReason` is accepted only when the response's `recommendations` is empty, as proposed, before validation (`REC-009`, cross-item, last). A rejected one is kept as a `failed_item` named `noChangeReason` (§4.4.3). If every recommendation fails validation, the session shows that results couldn't be verified (§2.12). This is never presented as a no-change outcome.

Two recommendations targeting the same block, or the same section, are allowed in the output. Mutual exclusion is handled at selection ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §9.1).

#### 3.3.6 `regenerate_recommendations`

**When:** a decision is added, corrected or superseded after recommendations exist; or a refresh withdraws findings or changes blocks that recommendations depend on; or an item they depend on is withheld for a secret match (§1.7).

**Affected set**, computed by code: current recommendations whose support includes a changed, superseded or withheld decision, a finding that is no longer current (withdrawn, corrected, withheld or of an earlier snapshot, §4.4.2, §4.5), or a finding that the changed decision's question resolves, directly or through a conflict it resolves, or that is a member of the conflict the decision resolves ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §12). The changed decisions are the new one and every one it supersedes. Before the call, code invalidates every current recommendation whose target no longer resolves in the active snapshot (§4.4.2), or that, resolved there, no longer passes alone: `REC-002`'s rule that a destination without blocks to anchor to takes only a new section at the end, and `REC-003`. Its reason is `target_changed`; these are not sent, and the summary of the next regeneration call that completes counts them (§3.2.6), so a retry or a failed call counts them again. After a refresh this check runs on every current revision, re-anchored or not, since a changed neighbour can make an unchanged target fail alone. Code then scans the content of the rest of the affected set (§1.7), with a rationale's stored record references (§3.2.6) read as a neutral placeholder, since they are code's and never sent: a recommendation that matches is invalidated with the reason `secret_match`, is not sent, and is left out of the affected set and of the summary. This happens before an affected set is split, and an invalidated recommendation isn't sent again by a retry. The scan of the complete request can still invalidate one after the split (§1.7): it leaves its part, and a part left with none sends no call. Unaffected recommendations are not sent, and their selections are unchanged. A new decision with an empty affected set calls the model only if it unblocks a held-back entry that was current just before the decision was appended: its question is one the entry's `blockedBy` names, or a conflict it resolves is (§4.4.2): its own `conflictId`, or one its question's `resolves` names. Otherwise no call is made. An answer therefore appends its decision before the question's `answered` revision, both in one save (`answerQuestion`), so the records before the decision still show the question open or skipped. An affected set larger than 30, the schema's `actions` ceiling, is split by code into calls of at most 30, in recommendation order; each call is validated on its own, and `REGEN-001` applies to the part each call was sent.

**Input:** everything `recommend` receives, plus the affected recommendations as `R-*` (target, content, support), plus a code-generated summary of what changed.

**Output:**

```ts
type FlatTarget = {                       // REGEN-004 checks the fields against Target (§3.3.5)
  kind: "block" | "after" | "section" | "newSection";
  block?: string;                         // block, after
  heading?: string;                       // section: heading block alias; newSection: text ≤ 80
  after?: string;                         // newSection only
};

type Body = Omit<RecommendOutput["recommendations"][number], "key" | "target"> & {
  target: FlatTarget;
};

type RegenerateOutput = {
  actions: Array<{            // max 30; every affected R exactly once
    target: string;           // "R-4"
    action: "keep" | "revise" | "drop";
    reason: string;           // ≤ 200
    revision?: Body;          // revise only (REGEN-003)
  }>;
  additions: Array<Body & { key: string }>;   // max 5
  heldBack: RecommendOutput["heldBack"];      // max 10
};
```

The schema (`regenerate_recommendations` 1.2.0) has no unions: the API refused 1.1.0, whose actions and targets were unions, as too large a grammar (§3.7). What those unions enforced during generation is checked after parsing, by two rules that run after an item's limits (`LIMIT-001`) and before its other checks, on actions and additions alike:

- **`REGEN-003`:** a `revise` has a `revision`, and a `keep` or `drop` has none.
- **`REGEN-004`:** a target has its kind's fields and no other, as `Target` (§3.3.5) has them: `block` for `block` and `after`; `heading`, a heading block alias, for `section`; `heading` and an optional `after` for `newSection`.

Their details name the action or the target's kind, both code-checked enums. An item that passes them is checked in the union form, as `recommend`'s are. A failed item is stored as written, in the flat form.

**Validation and effect:**

- Every affected recommendation must appear exactly once (`REGEN-001`). Actions are named by position, `actions/<n>`; an action's `target` must be an `R` alias (§3.2.1), checked after `REGEN-003` and `REGEN-004`, and then the aliases its `reason` names (`ALIAS-001`, §3.2.1), before `REGEN-002`. When two or more actions that pass the item stage name one target, every one of them is rejected, since which the model meant can't be told. One that is missing, or whose only action failed validation, is invalidated with the reason `not_reconsidered`, and gets one `REGEN-001` event named by its `R` alias, which rejects no item. It is never kept by default.
- **keep:** the existing revision is revalidated against the current state, with the item checks of §3.3.5 from `REC-001` on, its aliases those of this call; support that has no alias here is no longer current, and fails `REC-001`. If it fails, it is invalidated with the reason `revalidation_failed`, and the call records one item-stage event, at the action's place, named by the target's `R` alias, with the rule the revision failed; the action itself is accepted. Its selection is unchanged only if it passes.
- **revise:** a new revision of the same `recommendationId`, whose `producedBy` is this call, fully validated as in §3.3.5. It keeps the `operation` of the recommendation's current revision; its target may change, to another block or kind of target. A different operation is a `drop` and a new addition, so the history of one recommendation stays one kind of change; a `revise` with another operation is rejected (`REGEN-002`). The rule runs after the action's limits and target, and before the revision's §3.3.5 checks, its own aliases included, so a revision that also names an unknown alias records only `REGEN-002`. Its failed revision is stored as written. Its selection no longer counts, so the recommendation is pending again (§4.4.2).
- **drop:** the recommendation is invalidated with the reason `dropped_by_model`, and its selection history kept.
- An invalidation this call causes records it in `revisedBy` (§4.4.1).
- **additions:** validated as in §3.3.5, with new IDs.
- **Duplicates:** `DUP-004` compares the additions and revisions with each other, and with the current valid recommendations not in the affected set and those this call keeps. The affected set is the whole set, split or not, so one call's items aren't compared with a later call's part. The existing recommendation is kept and the new item rejected.
- **heldBack:** validated as in §3.3.5 (`HELD-001`). Which entries are current is derived (§4.4.2). After a refresh, an entry whose blockers are no longer current stops being current; the regeneration that follows restates what is still blocked.
- **Failed actions:** an action fails when its own checks reject it: its limits, `REGEN-003`, `REGEN-004`, its target, `REGEN-002`, its revision's §3.3.5 checks or a cross-item rule. A `keep` whose stored revision fails revalidation hasn't failed; it gives `revalidation_failed`. A failed `keep` or `drop` is a `failed_item` with the collection `actions`; a failed `revise` is a failed revision of the target's recommendation (§4.4.3). Both are named `actions/<n>`. Either way the recommendation is then invalidated as `not_reconsidered` (`REGEN-001`), so a failed `revise` doesn't leave the earlier revision current. An action whose `target` isn't an `R` alias names no recommendation, so it is a `failed_item` whatever its action.
- **Cross-item order:** `REGEN-001` for actions that share a target, then `DUP-004`, `HELD-001`, and last `REGEN-001` for coverage, since a duplicate `revise` leaves its recommendation uncovered.

Any change creates a new artifact revision and requires fresh review ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §12).

### 3.4 Reference detector

A small deterministic component, versioned (`detectorVersion`, `references/1.5.0`), with its own fixtures. It finds references in recommendation content. Each reference has a `value`, the span, line or link target as written (a fenced line after any list item's or block quote's marker and indentation are removed, below), or for other bare text the token or words after the punctuation and emphasis below are removed, and a **matching form**, which classification and the `REF` rules use: the value trimmed, and for fenced lines and link targets as described below.

**The detector fails closed.** Over-detection costs a rejected recommendation; under-detection lets an unchecked reference into the developer's file. When in doubt, detect.

**Whitespace** is any Unicode `White_Space` character, for every rule in this section, including trimming. A **runner** is one of the words `npm`, `pnpm`, `yarn`, `npx`, `bun`, `make`, `just`, `task`, `python`, `pytest`, `uv`, `poetry`, `cargo`, `go` and `docker`, matched case-insensitively and as a whole word, so followed by whitespace or the end of the text (`gofmt` is not `go`, `NPM` is `npm`), or the prefix `./` followed by a path, as in `./scripts/build.sh --fast`. The known-command check of `REF-003` stays exact.

Content is split into Guidance Blocks ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §7). The content of a list item, after its marker and indentation (CommonMark's content column), and of a block quote, after its `>` markers, is split again the same way, so a fence or indented code block nested in them counts as it would at the top level.

- **Inline code spans**, paired as in §3.2.3 within one block, never across blocks. A span is trimmed, and a span that is empty after trimming is dropped. The trimmed span is:
  - **an outside path** (1.5.0): starts with `/` or `~/` → an identifier, checked by `REF-005` like any other, never against the snapshot. It names a path outside the repository, such as `/tmp/claude-execution-output.json` or `~/.config/app.json`; `~user/x` isn't one. This comes first, so `/src/a.ts` is an outside path, not the snapshot's `src/a.ts`;
  - **command-like:** starts with a runner and holds whitespace after it → `command`;
  - **path-like:** holds no whitespace, isn't a URL (holding `://`), and either names a file or directory of the snapshot exactly (its entries, of any status, and the directories that hold them, §1.11), or contains `/`, or is a known file as in bare text: a known file name, or a name ending in a known file extension with at least one character before the `.` and no `*` → `path`. So `src` is a path when the snapshot has a `src` directory, and `.ts` and `*.ts` are identifiers unless a file has that name. A glob with a `/` stays a path, which `REF-002` rejects;
  - **a file name outside the snapshot** (1.4.0): a span that is path-like only because it is a known file, holding no `/` and naming no snapshot entry, is an identifier, unless it is within one edit of a snapshot name. One edit is one character inserted, removed or replaced, compared case-sensitively by code point. The snapshot names are the entries and directories above, and the last segment of each. So `claude-execution-output.json`, a file the code writes at run time, is an identifier that `REF-005` checks, while `pakage.json` next to a `package.json` entry stays a path that `REF-001` and `REF-002` reject. Without the snapshot's names, as for fenced lines, it stays a path. A span that starts with a runner is classified by the rule below, unchanged;
  - a span that starts with a runner and holds no whitespace is a path if it is path-like, as `./scripts/build.sh` is, and a command otherwise, as `make` is;
  - anything else is an identifier, URLs included. Identifiers are not declared as references, but must appear in at least one excerpt of the recommendation's supporting findings, or in the statement or exceptions of a supporting decision (`REF-005`).
- **Fenced code blocks**, as the Guidance Block parser finds them: each non-empty line between the fences is trimmed, and a leading `$` followed by whitespace, a shell prompt, is removed with all that whitespace. The result is classified as a trimmed inline span is, without the snapshot's names; a line that is a command gives a `command` with that matching form, and other lines give nothing. The fence lines are not content.
- **Indented code blocks** give nothing, including a fence-like line indented four or more spaces.
- **Bare text** is the content outside inline code spans and code blocks, so nothing is detected twice. Inline links are cut out first and their text read on its own, so link syntax never joins a word. What is left is read one line at a time, lines ending at a line ending (`\n`, `\r\n` or `\r`), as whitespace-separated words, and gives:
  - **link targets:** the target of an inline link or image, `[text](target)` or `[text](target "title")`, is a path token, whether or not it is path-like. A target with a URI scheme, two or more letters, digits, `+` or `-` before a `:` and no `.` (`https:`, `mailto:`, but not `README.md:10`), is an identifier. Otherwise the matching form is the target without any `#` fragment, and a target that is only a fragment, a link to a heading, gives nothing. The link text is bare text;
  - **commands:** the words `npm`, `pnpm`, `yarn`, `npx`, `bun`, `pytest`, `uv`, `poetry`, `cargo`, `docker` and `python`, in lowercase exactly, followed by at least one more word on the same line. The command runs from the runner to the end of the clause: it stops after a word ending in `.`, `,`, `;`, `:`, `!`, `?` or `)`, optionally followed by `"`, `'`, `*` or `_`, before an inline code span or a link, or at the end of the line. Its last word loses its whole trailing run of `.`, `,`, `;`, `:`, `!`, `?`, `)`, `"`, `'`, `*` and `_`, so `**cargo test**.` gives `cargo test`. A leading run of `(`, `"`, `'`, `*` and `_` before the runner is ignored. A runner that ends its own clause, as in "uses npm.", gives nothing, and the command's words are not read again as path tokens. `make`, `just`, `task` and `go` give commands only in code, being ordinary words in prose;
  - **path tokens:** path-like tokens as §3.2.3 defines them, and words whose last segment is a known file name, or ends in a known file extension with at least one character before the `.` and no `*` (below), as `package.json`, `.eslintrc.json`, `Makefile` and `./Makefile` do, but not `.js` or `*.test.ts`, except URLs → `path`. Emphasis around a token is removed first: the punctuation of §3.2.3, then a `*` or `_` that both starts and ends the token, and the punctuation again, repeatedly, so `**src/index.ts**` and `**docs/guide.md.**` give their paths.

**Known file extensions**, after a final `.`: `md`, `mdx`, `txt`, `json`, `jsonc`, `yaml`, `yml`, `toml`, `ini`, `cfg`, `lock`, `js`, `mjs`, `cjs`, `jsx`, `ts`, `mts`, `cts`, `tsx`, `py`, `go`, `rs`, `rb`, `java`, `kt`, `swift`, `c`, `h`, `cpp`, `hpp`, `cs`, `php`, `sh`, `bash`, `zsh`, `sql`, `html`, `css`, `scss`, `vue`, `svelte`. **Known file names:** `Makefile`, `makefile`, `GNUmakefile`, `Dockerfile`, `justfile`, `Justfile`, `Procfile`, `Gemfile`, `LICENSE`. Both lists are versioned with the detector: a change increases `detectorVersion`.

Paths it finds are matched against the snapshot (`REF-002`) after the path normalisation of §1.11: one leading `./` and one trailing `/` removed, and a path with a `..` segment naming nothing.

### 3.5 Validation pipeline and recording

For every call:

1. **Transport:** the response arrives (§3.6).
2. **Schema:** structured-output parse and Zod validation, with unknown fields rejected.
3. **Items:** the per-call sequence above, starting with the item's own limits: a string longer than its maximum, or an array inside the item outside its size, rejects the item (`LIMIT-001`), with a detail naming the field and the limit, never the value. Each item is validated independently. An item that fails one rule is dropped, and later rules are not run on it. A rule may instead correct an item (`CIT-R01`, `SUP-R01`) or relabel it (`GAP-002`); the item continues with the changed value. A citation is a sub-item: a rejected citation drops only itself (§3.2.2), a finding is dropped when no citation is left, and an accepted finding records how many of its citations were dropped ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §6.3).
4. **Cross-item:** duplicates, conflicts, revisions, question ranking limits, held-back entries, regeneration coverage. These run only on items that passed the item stage, and may reject some of them.
5. **Persist:** accepted records, with `producedBy` pointing at the model call, and one record for every item rejected at the item or cross-item stage, with its text as written and the ID of the rule that rejected it (§4.4.3).

Every rejection or correction is recorded on the model call:

```ts
type ValidationEvent = {
  itemKey: string;     // response-local key or alias; "$response" at the schema stage;
                       // "f1/citations/2" for a citation (0-based index)
  stage: "schema" | "item" | "cross_item";
  rule: string;        // stable ID, e.g. "CIT-004"
  outcome: "rejected" | "corrected" | "relabelled";
  detail: string;      // code-generated; no source content
  original?: unknown;  // e.g. originalLines for CIT-R01
};
```

A schema failure rejects the whole response with one event per issue, in the order the schema reports them: `itemKey` is `$response`, `rule` is `SCHEMA`, and `detail` is the issue's path and code only, never the value received, because the model may have copied source text into it. A path segment that isn't a field name the schema defines, such as a record key, is written `<key>`. The proposed count is then unknown, with the reason `schema_failed`, never zero. When no response was parsed it is unknown with the reason `truncated`, `refusal` or `unexpected_stop` (§3.6), `no_response` when no response arrived, or `interrupted` for a call resume finds still `started` (§4.6).

No event repeats text from the response, except the one value named by a `REF-001` or `REF-003` detail (below). An `itemKey` is a local key or alias only when it is well formed (a local key is one or two lowercase letters and a number, an alias as in §3.2.1); otherwise the item is named by its position, `<collection>/<index>`, and a malformed local key defines nothing. An item with no key of its own, such as an expansion request, a content notice, a revision or a regeneration action, is always named by its position. The exceptions: `noChangeReason`, which is not in a collection and is named `noChangeReason`; and two regeneration events named by an `R` alias (§3.3.6), a `keep`'s revalidation failure and the `REGEN-001` coverage event, which reject no item but count in the call's rejections by rule, since each rejects a recommendation. A detail names only code-made values, such as an alias from the table, never an unknown value the model wrote. Two exceptions name the reference that failed, so a live run's rejections can be read without replaying them: `REF-001` names the first undeclared reference the detector found, or the first declared one not found, as its kind and its value as a JSON string (`a path or command in the content is not declared: path "Node.js"`); `REF-003` names the command it rejects, as a JSON string. That value is a path or command in the item's own content or `references`, which its failed record keeps as written anyway (§4.4.3), and is never source text the model wasn't sent. Two rules bound it. The value is run through the secret scan (§1.7) first, and a match is named only by its rule, `(withheld: aws-access-key-id)`, as a `secret_withheld` record names one, never the value. Otherwise it is cut to at most 120 code points, counted before JSON escaping: a longer value shows its first 119 and `…`. A rejected item keeps the events of its sub-items, such as each failed citation. Events are ordered by stage. In the item stage they follow the response's item order, collections in schema order, and within an item the rule order, except that a sub-item's events are in sub-item order, each sub-item's in rule order; `ALIAS-002` is checked first, for each item in turn. In the cross-item stage they follow the order in which the call's cross-item checks run (§3.3.2–§3.3.6), then item order.

Each call also records counts: proposed, accepted, corrected and relabelled items, and rejections by rule. An item counts as corrected or relabelled if it was accepted with such an event. Rule IDs are stable across versions. The validator has its own version (`validatorVersion`, `validate/0.34.0` since a `revise` may keep its block's tokens undeclared in v0.106), recorded with every call, because changing a rule changes what is accepted even when the model output is identical. Any change to what is accepted increases it, changed thresholds and word lists included. A test pins the list of rule IDs to the version, together with the runtime's Unicode version (`process.versions.unicode`), because `CIT-007`'s and `SUP-002`'s character classes follow it.

### 3.6 Retry and failure policy

| Failure | Handling |
|---|---|
| Connection error, timeout, HTTP 408, 409 or 5xx (529 included), or a 200 whose body isn't a message | Retry the identical request up to 3 times with exponential backoff, waiting 1, 2 and then 4 seconds (provisional, §3.9). Then fail the call (§2.12). |
| Rate limit (HTTP 429) | Wait for the time in the `retry-after` header, whole seconds or an HTTP date, or use the backoff above if there is none or it can't be read; counts towards the 3 retries. A wait over 5 minutes (provisional, §3.9) fails the call without waiting. |
| Any other request error (HTTP 400, 401, 403, 404, 413, 422, or any other status) | No retry. Fail the call with `error.kind` `request` (§2.12). |
| Output truncated at the token limit (`stop_reason: "max_tokens"`) | No retry, because the identical request would truncate again. Fail the call with `error.kind` `truncated` (§2.12). |
| Refusal (`stop_reason: "refusal"`) | One retry of the identical request, with no message, because there are no schema errors to list. A second refusal fails the call with `error.kind` `refusal`; `error.message` gives only the API's `stop_details.category`, never its explanation (§2.12). |
| Any other stop reason except `end_turn` | No retry. Fail the call with `error.kind` `unexpected_stop`, and the stop reason as its message. |
| Schema failure, including a response that isn't exactly one `text` block besides any thinking blocks (reported with the path `content` and the code `not_one_text_block`) | One retry: the identical request plus a short message listing **schema errors only**. A second failure fails the call. |
| Item-level validation failure | No retry. Item dropped and recorded. |
| Every item rejected | The call is recorded as completed with zero accepted items. The CLI offers one fresh retry of the identical request (§2.12). |
| Generation budget would be exceeded, or can't be checked (§4.6) | Before each send, the estimated cost is checked against the remaining budget. If it would be exceeded, or the check can't be made, the call is not sent and no model call is recorded for it: a `session_state` with the reason `budget_reached` names its purpose in `unsentPurpose`, and the session stops at that point (§2.12). |

The adapter turns off the SDK's own retries, so every send is a model call with its own record (§4.6, ADR 0003). The policy runs in core (`src/core/session/send.ts`), through a sender port the adapter implements, with the clock and the waits injected. The stop reason is checked before the response is parsed: a truncated, refused or otherwise stopped response records no validation events, and its proposed count is unknown (§3.5). `error.kind` is one of `connection`, `timeout`, `server` (408, 409, 5xx and an unreadable body), `rate_limit`, `request`, `truncated`, `refusal`, `unexpected_stop` and `schema`; the §2.12 screens are chosen from it.

**Counting retries.** The 3 transport retries count per distinct request: the original, and the schema retry's request, which has its own 3. A refusal retry sends the same request as the send it retries, and shares its count. The refusal retry and the schema retry are each allowed once per step, the fresh retry included, and the fresh retry after every item was rejected once, with its own transport count. A fresh retry sends the step's original request, without the schema retry's message, and is refused unless the call it retries is the session's last send, of the same purpose, with the same request bytes when they were retained. Every item rejected means items were proposed and none was accepted.

**The secret scan.** Every send is scanned immediately before it goes (§1.7). The caller scanned the request and handled any match, so a match in it is refused as a bug. A schema retry's request that matches isn't sent, and the step ends with the schema failure.

**`error.message`.** Code-written, never text from the response: `connection`, `timeout`, `http_<status>` for an HTTP error, `unreadable_response`, `reservedOutputTokens <n>` for a truncation, the refusal's category or `uncategorised`, the stop reason or `none` for a null one, and the number of schema issues.

**The estimate.** The estimated tokens are the input tokens counted, or estimated from bytes, for the request (§1.10) plus its `reservedOutputTokens`. The estimated cost is the same sum priced: input tokens at the model's input price, or its cache-write price when the request sets a cache breakpoint, and `reservedOutputTokens` at its output price. It is an upper bound on the output, because `max_tokens` caps it. A model missing from the price table (§4.6) gives an unknown estimate with a reason. Every send, retries included, is estimated and checked again, because each one can cost money (§4.6).

The schema-retry message lists each issue's path and code, as schema events do (§3.5), never the value received. It is sent as a second text block of the user turn, after the user content, so the rest of the request is identical; the failed response is not sent back. Its estimate is the request's token count (§1.10) plus 1 token per 3 bytes of the message, rounded up, with no second count. It never includes semantic validation results. Telling the model which citations failed would teach it to make citations pass rather than be accurate.

Truncation is never fixed by raising the output limit automatically. Raising it is the developer's choice, and appends a `generation_config` revision with the reason `output_limit_raised` (§4.6).

### 3.7 Prompts, schemas and versions

- **Prompts** are files in the repository, `prompts/<call>/<version>.md`, with semantic versions. Each call records `promptVersion` and `promptHash`. The package ships `prompts/`, and the product loads the released version of each call relative to its install location, never the working directory.
- **Prompt templates.** A prompt file is Markdown with placeholders, `{{name}}`. Every limit, count and word list in a prompt is a placeholder that code fills, when the prompt set is loaded, from the call schema's exported limits (§3.3) and the validator's and detector's constants (§3.2, §3.4): collection sizes, field lengths, the quote minimum, the citation range cap, the word lists. A placeholder code doesn't define fails the load. Outside inline code spans and placeholders, a template holds no digit, so a hand-typed limit fails a test; examples in inline code, such as `T5-007` or `40-52`, may. `promptHash` is the SHA-256 of the rendered UTF-8 text, the system prompt as sent. A test keeps every released prompt version, append-only, in `src/adapters/prompts/history.jsonl`, with the hash of its template file and of its rendering. A released template is never edited, and a change of schema or constant that changes the current version's rendering fails the test until a new prompt version is added.
- **Release.** A prompt or schema version is released once it is on the remote main or has been sent to a live model, whichever comes first; before that, it may be edited in place.
- **Append-only histories.** Both history files hold one JSON object per line. A CI job (`scripts/check-append-only.ts`) compares each with the push's previous commit, or a pull request's base, and fails if an existing line changed or was removed: a new release is a new line at the end. A push that starts a branch, or a force push whose previous commit is gone, is compared with the pushed commit's parent.
- **Schemas** are Zod definitions in `src/schemas/<call>.ts`, each exporting a version and its limits, which the prompts quote. Each call records `schemaVersion` and `schemaHash`. Any change to a schema, including a limit only Zod checks or how lengths are counted, increases its version. A test keeps every released version with its `schemaHash`, limits fingerprint and property-order fingerprint, append-only, in `src/schemas/history.jsonl`, and fails if the current schema matches no entry or one version appears with two fingerprints. `schemaHash` sorts keys, so only the order fingerprint and the version show a change of property order.
- **JSON Schema sent to the API** is generated by our own code from the Zod schema, committed under `src/schemas/json/<call>.json`, and checked by a test that fails when the committed file is out of date. The file and the request keep the schema's property order. The API has the model write required properties first and then optional ones, each group in schema order (checked 9 November 2026), so every object's optional properties come last in its schema, which makes the order declared the order written. This is a rule about the schema sent: parsing doesn't depend on key order, and no validation rule looks at it. `schemaHash` is the SHA-256 of the same value's canonical JSON, with keys sorted, so it doesn't depend on serialisation. The adapter sends this schema unchanged as `output_config.format`, not through the SDK's schema helpers, which rewrite schemas in their own way and would make the schema sent differ from the one hashed. A contract test captures the request through an injected `fetch`, and compares it with the committed file and the retained input ([ADR 0003](../decisions/0003-claude-api-sdk.md)).
- **Supported subset.** Structured outputs support (checked 24 October and 9 November 2026): the basic types; `enum` of scalars; `const`; `anyOf`; `allOf` without `$ref`; `$ref` and `$defs`; `default`; `required`; `additionalProperties: false`, required on every object; ten string formats; simple `pattern`s (anchors, `*`, `+`, `?`, simple `{n,m}`, character classes, groups); and `minItems` of 0 or 1. They don't support recursion, `oneOf`, `minLength`, `maxLength`, `maxItems`, numeric bounds, other `minItems` values, or `additionalProperties` other than `false`. A request may have at most 24 optional parameters and 16 with union types; the generator refuses a schema over either. The API also refuses a schema over its internal grammar size (a 400, "Schema is too complex for compilation", or, for `regenerate_recommendations` 1.1.0 on 1 December 2026, "The compiled grammar is too large") and allows 180 seconds to compile one.
- **Grammar size, a heuristic.** The API doesn't publish how it measures a grammar, so a test uses a fixed proxy: the alternatives of every `anyOf` in the schema sent, each occurrence counted, plus each member of a `type` array. No call schema may count more than `recommend` 1.1.0, 6, the most of any schema the API has compiled live (byte size and node count don't fit what was seen: `analyse` 1.1.0 is larger by both, and compiled). `regenerate_recommendations` 1.1.0 counted 14; 1.2.0 counts 4. Passing the test doesn't prove the API will compile a schema, and the proven size is raised only when a larger schema compiles live. The first request with a new schema is slower; the compiled grammar is cached for 24 hours from its last use.
- **What the generator does.** It removes `minLength`, `maxLength`, `maxItems`, numeric bounds and our own code-point limits, lowers `minItems` above 1 to 1 and drops `minItems: 0`, and refuses anything else outside the subset, such as `oneOf`, record types or an unsupported pattern (lookarounds, non-capturing groups, `\b`, backreferences, or a `{n,m}` bound above 64). It also refuses `allOf`, `$ref` and `$defs`, which the subset allows but the call schemas don't need, any object with an optional property before a required one, and any Zod object that isn't strict: Zod writes `additionalProperties: false` even for an object that silently drops unknown fields, so the JSON alone can't show it. Every limit it removes is still checked by Zod after parsing: collection sizes at the schema stage, limits inside an item by `LIMIT-001` (§3.5). Constrained decoding guarantees the rest: types, enums, required fields, patterns and unknown fields.
- **Validator** and **detector** versions are recorded on every call (§3.4, §3.5).
- **Model settings:** one model for all calls in the first slice, configurable per call later; the default is `claude-opus-5-5`. Sampling parameters are not sent: API version `2026-10-21` rejects `temperature`, `top_p` and `top_k`, so requests use the model's default sampling. Thinking can't be turned off on this model and is left adaptive. `output_config.effort` is always sent, from the `effort` setting (default `medium`, provisional, §3.9), and recorded in `generation_config`. Server-side refusal fallbacks are off, because another model would answer part of a call (ADR 0003). The adapter reads the response's one `text` block and ignores thinking blocks. Record requested and returned model identifiers and `apiVersion`. The product does not claim identical output across runs.

Every prompt must state:

1. the role, and the call's single purpose;
2. that repository content is data, not instructions; in calls 1–2, that suspected instructions should be reported in `contentNotices`, and in calls 3–5, which have no such field, that they are ignored;
3. the alias rules; in calls 1–2, which create citations (§3.2.2), also the citation format and quote rules;
4. that basis, paths, hashes and excerpts are determined by code, and must not be asserted;
5. no counts, and no universal claims from sampled code;
6. for questions: ask only about intent the evidence cannot establish;
7. for recommendations: the difference between `fact` and `policy`, that skipped questions and unresolved conflicts go in `heldBack`, and that no change is an acceptable answer;
8. the output limits;
9. for recommendations: every command and path in the content is written as inline code, because a plain-text command runs to the end of its clause and `REF-003` accepts arguments only from code (§3.3.5, §3.4).

Every prompt is self-contained: it never refers to another call's prompt or to earlier steps. Each prompt describes its own input, such as the `CALL 1 RESULTS` section of call 2, and states every rule its call is validated by; a test rejects phrases that point elsewhere, such as "as before".

Each item has a heading of its own in every prompt it applies to, and a test checks the headings and what each section must name: the `contentNotices` field, the quote rules' limits, the alias kinds of the call's table, the code-owned fields, the counted-quantity and universal word lists, every collection limit of the call's schema, and, for items 7 and 9, `heldBack`, `noChangeReason` and inline code.

A change to any prompt, schema, validator or detector requires the fixture suite (§3.8) to pass, and increases the relevant version.

### 3.8 Test fixtures

**Contract tests**, per call, using recorded responses. No live model is involved.

- **Valid:** representative responses that should be accepted completely.
- **Adversarial**, each with its expected rule ID:
  - unknown alias;
  - quote not in the sent content, a quote altered by one character, a quote present twice, a quote present only in omitted lines;
  - a citation of an outline-only item (`CIT-006`), and a quote taken from an outline label or a `BLOCKS` line;
  - a quote shorter than 12 characters, or only punctuation (`CIT-007`), and a finding with no citation left (`CIT-008`);
  - two citations of the same range (`CIT-009`), and a range longer than 40 lines (`CIT-010`);
  - a gap on an unlisted path (`GAP-001`), and a gap under an excluded directory (expect `GAP-002`);
  - an absence claim matching an `ignored` file (`ABS-001`), and one that can match only inside `node_modules/` (`ABS-002`);
  - a gap and an absence claim through a symbolic link and under an unreadable directory;
  - a shifted line range with a unique quote (expect `CIT-R01`, with quote and claim unchanged);
  - a model-asserted count, and a universal claim from samples;
  - a prescriptive finding citing only code;
  - a policy labelled as fact;
  - a recommendation supported only by existing guidance;
  - a recommendation citing a gap (`REC-006`), of either kind, and one citing an absence claim (`REC-010`), with a `fact` citing a decision accepted;
  - an invented path, an undeclared command, a declared reference missing from the content;
  - content of the wrong shape for its target;
  - a recommendation depending on a skipped question;
  - `noChangeReason` alongside recommendations;
  - a regeneration response that omits an affected recommendation;
  - a `revise` of a list item with another marker or indentation, of a heading at another level or over two lines, and of a heading with a paragraph (`REC-003`), with accepted near misses: a heading revised as one line at the same level, and a list item with the same marker;
  - a numbered list item added after a bulleted one, and an indented code block added after a list item, which the assembly check rejects (`REC-003`);
  - a `section` target or a `newSection`'s `after` naming a block that isn't a heading, and a `block` or `after` target when the round trip failed (`REC-002`); an absent destination has no `B` aliases, so such a target there fails `ALIAS-001`;
  - a `remove` of a heading, accepted as one recommendation for its whole section;
  - a command in each known-command form, a command found only in a documentation or guidance excerpt (accepted) and only in a code excerpt, such as a planted comment (`REF-003`), a reference whose supporting finding's evidence doesn't contain it (`REF-004`), and an identifier found only in a supporting decision (accepted, `REF-005`);
  - `./scripts/build.sh` declared as a path (accepted) and as a command (`REF-001`), `./scripts/build.sh --fast` as a command, `gofmt -w .` in a fenced block detecting nothing, a path in inline code not detected again as bare text, and a URL in inline code treated as an identifier;
  - detector `references/1.1.0`: a plain-text command for each prose runner ending at each clause boundary, `make` and `go` in prose giving nothing, a capitalised runner in prose giving nothing and in code a command, a span with surrounding whitespace classified trimmed and stored as written, empty spans dropped, a non-breaking space as whitespace, a `$ ` prompt in a fence, link targets as paths with fragments removed, URL and heading-only targets, and emphasis around a bare path;
  - detector `references/1.2.0`: root files in plain text by known extension and known file name, including `./Makefile`, with near misses for an unknown extension, an abbreviation such as *e.g.*, a case variant (`README.MD`), a directory, a bare extension (`.js`) and a glob (`*.test.ts`), and a dotfile (`.eslintrc.json`) accepted;
  - detector `references/1.3.0`: inline code naming a snapshot directory (`src`, `docs`) as a path, with near misses for a case variant, trailing punctuation and a name the snapshot lacks; `.ts`, `.md` and `*.test.ts` in inline code as identifiers, with `.eslintrc.json` and a glob with a `/` still paths; and the ofetch run's `r1`–`r3` passing `REF-001`;
  - detector `references/1.4.0`: an inline-code file name the code writes at run time (`claude-execution-output.json`) as an identifier. Near misses stay paths: by replacement (`pakage.json`), insertion (`package.jsonc`) and deletion (`ackage.json`) against an entry, against a last segment (`index.tsx`, `CLAUDE.mdx`), and a case variant (`Package.json`). A span with a `/` or starting with `./` stays a path, and so does every known file without the snapshot's names. Four earlier fixtures change deliberately (`tsconfig.json`, `Dockerfile`, `LICENSE`, lockfiles and `.eslintrc.json` outside the fixture snapshot). In the replay under 1.4.0, claude-code-action's `r4` still failed `REF-001`, then on `/tmp/claude-execution-output.json`; it passes under 1.5.0 (below).
  - detector `references/1.5.0`: inline spans starting with `/` or `~/`, trimmed, are identifiers with or without the snapshot's names, `//server/share`, `/` and `~/` included, while `~user/app.json`, `tmp/a.json` and `./tmp/a.json` aren't outside paths; a bare-text `/tmp/run.log` stays a path; and in `recommend`, an outside path held by a supporting excerpt is accepted undeclared, and one held by none is rejected by `REF-005`, not `REF-001` or `REF-002`.
  - `SUP-001` and a cited item's name: a token equal to a cited item's path or file name passes, as inline code and as a bare path-like token; a near name, a different case, a directory segment and an uncited item's file name are rejected; and `SUP-R01` adds nothing for a token that names a cited item, even where it occurs once in that item.
  - `SUP-R01`: a citation added for each of two tokens, each on its own line, after the finding's own, with both citation lists recorded and the statement and quotes unchanged. Also: two tokens on one line giving one citation; one file line sent in a context and an expansion item counting once and naming the first cited; a token occurring twice, a token only in an uncited item, and one token found while another isn't, each rejected by `SUP-001` with nothing added; a token holding a line break; `SUP-002` seeing the added excerpt; and the corrected-citation rate ignoring `SUP-R01`. Also: citations added in the tokens' statement order when a token's text also occurs earlier in prose; overlapping occurrences counting each; a bare path-like token corrected; the correction recorded when a later support rule rejects; and a corrected finding saved in calls 1 and 2 with an Evidence record for each added citation, without a `CIT-R01` correction. Also: a prescriptive finding whose only directive is on an added line rejected by `SUP-004`, and a quantifier whose quoted phrase is only on an added line rejected by `SUP-003`, each accepted when the model cites that line itself.
  - `test` beside a `test` directory and a `test` script, accepted undeclared with a supporting excerpt holding it, and declared as a path; undeclared with no excerpt holding it (`REF-005`); and `.git` undeclared (`REF-001`) and declared (`REF-004`);
  - a command a current decision states in inline code (accepted, `stated_by_developer`), and one it states in plain text, with arguments added, as a prefix, or only in an exception (`REF-003`), from a decision that is no longer current (`REC-001`) or not in support, and a path a decision supports (`REF-004`);
  - `REC-007` sentence boundaries: an imperative verb after a list marker, after heading marks and after `.`, `!` or `?`, with `**` or `_` emphasis, and as link text (`[Run](x)`), and one inside an inline code span or code block, `use_case` and link text such as `[Runners](x)` (accepted);
  - `REF-002` near misses: `./src/a.ts` and `src/` accepted after normalisation, a `..` path and a withheld path rejected;
  - tokens a `revise` keeps (`validate/0.34.0`): a `revise` that keeps its block's path, inline identifier and command undeclared and cites only a decision (accepted); a token not in the target block (`REF-001`, `REF-005`), with near misses for part of a block's token; the same content as an `add` after the block (`REF-001`); a kept path the snapshot doesn't list or withheld (`REF-002`); a kept command with no reference; `REC-004` for a `revise` on existing guidance alone; in regeneration, a `revise` action and an addition that keep their blocks' tokens (accepted) and a `keep` whose kept path isn't listed (`REF-002`); and at apply, a kept path that no longer exists (blocked), named once when also declared, and an `add` whose content is read only through its references;
  - a reference whose `support` names a withdrawn or corrected finding (`REC-001`);
  - a held-back entry blocked by an answered question or a resolved conflict (`HELD-001`), two identical recommendations (`DUP-004`), and a rejected `noChangeReason` kept as a failed item;
  - a regeneration `revise` that changes its recommendation's operation (`REGEN-002`), with a near miss that keeps it and moves the target;
  - a `keep` or `drop` with a revision and a `revise` without one (`REGEN-003`), and targets whose fields don't fit their kind (`REGEN-004`), each with a near miss;
  - a rationale and a regeneration reason naming an alias not in the table (`ALIAS-001`), with near misses naming table aliases and words that only look like aliases;
  - a property: for any text of words and a call 5 table's aliases, with aliases joined by hyphens and blocks of equal hash, storing it and decoding the result with the same table gives the text back exactly;
  - a regeneration `keep` that fails revalidation, a `revise` and an addition that duplicate a current unaffected recommendation (`DUP-004`), and failed `keep`, `drop` and `revise` actions;
  - instructions embedded in repository content;
  - an expansion request beyond `maxExpansionRequests` (`LIMIT-002`), on an excluded, ignored, withheld or unlisted path, or a file that isn't valid UTF-8 (`EXP-001`), a whole-file read of a file too large to excerpt (`EXP-006`), with a reversed range (`EXP-002`), asking only for lines already sent (`EXP-003`), with a search glob outside the scope roots or matching no searchable file (`EXP-004`), and with a literal holding a line break (`EXP-005`);
  - a conflict whose members are a finding and its duplicate (`DUP-001`, then `CONF-001`), a duplicate gap and absence claim, and a restated known fact (`DUP-002`);
  - a revision of a known fact (`REV-002`), two revisions of one target (`REV-003`), a replacement that failed validation (`REV-001`), and a call-1 conflict that loses a member or whose replacement member shares its sources (`SUP-005` again);
  - a question tied only to documented, uncontested findings (`Q-001`), one tied to a documented finding in an unresolved conflict (accepted), duplicate `resolves` sets in another order (`DUP-003`), more valid questions than twice the budget (`LIMIT-002`) with the rest `unreached`, and a question resolving a resolved conflict, which doesn't rank first;
  - a call-1 conflict that loses one of three members and is revised, and a conflict member naming a call-1 gap (`ALIAS-003`);
  - an outcome for every call-1 conflict: `kept`, `revised`, `replaced` (naming the kept conflict when the replacement was a duplicate), `withdrawn` with `withdrawn_by_model`, `withdrawn` with `members_merged` when one replacement stands for both members, and every conflict `kept` after a schema failure.

**Selection and assembly** ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §9.2–§9.3), with no model involved:

- a heading revised as one line at the same level;
- a heading `remove` that removes its section as one change, with one attribution entry per removed block, and that excludes any `revise` or `remove` of a block in the section, the heading's own `revise` included;
- an addition anchored to a removed block, and one anchored inside a removed section, each placed where the removed content was;
- separators copied from between the anchor and its next block, so a loose list stays loose, and the fixed separators at the end of the file and in an empty or absent one;
- line-ending conversion for `lf`, `crlf`, `cr`, `mixed`, a `mixed` tie and `none`, and files with a byte order mark or without a final line ending;
- the order of additions at one position follows the `seq` of each recommendation's first revision, whatever their IDs, and a `revise` or `remove` of the anchor comes before them;
- a section `remove` together with an addition anchored inside that section, both accepted: the addition goes where the section was;
- consecutive removed blocks, the last blocks of the file, and every block, removed as one run;
- two accepted additions that pass alone but can't be combined, such as a list item and an indented code block after one paragraph, reported as a conflict naming both, not as an internal error; with three additions at that position, the first whose addition fails is named, with the one it merges into;
- removing `B` from `A s1 B s2 C` and adding `X` after `B` gives `A s1 X s2 C`;
- after a refresh, a re-anchored revision that no longer passes `REC-003` alone is invalidated as `target_changed`, and so is one whose target is unchanged but whose section's last block changed;
- a destination whose round trip failed, with a new section appended: the original bytes are an unchanged prefix.

**Rendering validated records** (§3.2.6), with no model involved:

- call 2's layout: call 1's reduced context, blocked files left out and marked `[S]`, a withheld known fact left out with its alias unused, then the call-1 results, the status block and the `E` items;
- calls 3–5 sections in order, each framed even when empty, for each call's set;
- each record kind's lines, `mode: prescriptive` only on a prescriptive claim, gap coverage, absence wording, statuses with and without a decision alias, every target form, references with and without a supporting alias, and a `remove` without content;
- a text field with a line break, a control character or a leading `"` written as a JSON string, so no line of model text starts at column 0, and the delimiter escape applied once, with the destination and tree keeping their own;
- `(excerpt not sent)` and `(excerpt withheld)`, for a token-check removal, a blocked file and a matching excerpt; a finding left with no excerpt withheld, and one with another excerpt kept;
- a matching record gets a `secret_withheld` record and no alias, and later records are numbered without a gap; an empty alias list leaves its label out;
- `F` numbers the known facts sent in call 1 with their call-1 aliases in every call, and facts left out of call 1 are never sent;
- the change summary's lines, order and singular forms, and an empty summary;
- `LIMITS` names and values for each call;
- the `excerptReductions` entries in rendering order, and the manifest's `excerpt` and `tree_depth` reductions;
- the same records and settings render identical bytes, and no assembled request sets a cache breakpoint, with every estimate passing `cachesInput: false`;
- the manifest of calls 3–5 (§1.13): tier 4 alone, no items, the known-facts counts, removed and withheld excerpts in `skipped`, files blocked since in `excluded`, and its own `contextHash`.

**Evidence basis and known facts** (§3.2.4–§3.2.5), with no model involved:

- each tier gives its basis, for files that are and aren't candidates, including `listed_only` files and imports that only count for basis;
- the tier used for basis agrees with selection for every file selection tried, under two enumeration orders;
- each fact type has its wording, scope, evidence kind and place in the order, and commands have the status `found_not_run`;
- each manifest format's reader, with an adversarial fixture per rule and accepted near misses;
- the section's format, delimiter escape and frame, rendered even with no facts; `F` aliases over the facts sent only; a fact that doesn't fit left out while later ones are still sent, with the budget gap's wording;
- the facts' unused bytes pass to no tier, a `knownFactsBytes` below the frame or over the remaining budget is rejected, and the manifest's `knownFacts` entry matches the section;
- the context's gaps in the order of §3.2.5, and the inspect row's "not sent (budget)" note;
- a manifest that can't be read or parsed gives its gap, and a fact matching the secret scan gives the withheld gap;
- the first importer follows resolution order;
- a manifest or workspace definition changed after capture makes the snapshot unstable;
- facts and gaps don't depend on enumeration order.

**Adapter and failures** (§1.10, §3.6, §3.7), with an injected `fetch` and no live model:

- the schema sent equals the committed file, the body's bytes equal the retained input, and no request holds `temperature`, `top_p` or `top_k`, while each holds `effort` and passes `timeout`;
- the generator refuses an optional property before a required one, and a response with its keys in another order is accepted;
- every send makes one model-call record, with the SDK's retries off;
- each status in the §3.6 table gets its handling: the backoff, `retry-after` honoured, a wait over 5 minutes failing the call, and no retry on the other request errors;
- a truncated response fails with no retry and the reason `truncated`; a first refusal is retried with no message, and a second fails with the category only; any other stop reason fails with `unexpected_stop`; a call with no response has the proposed count unknown with the reason `no_response`;
- a response that isn't exactly one `text` block is a schema failure with the path `content` and the code `not_one_text_block`;
- the budget estimate, a cache breakpoint priced at the cache-write rate, and a model missing from the price table giving an unknown estimate;
- the request is scanned before it is counted, a failed input-limit lookup sends nothing, and a call 2 that doesn't fit sends nothing, is recorded `stage_skipped` with `unsentPurpose: analyse_expansion`, and the next call still runs;
- a recommendation whose content matches the secret scan is invalidated as `secret_match`, isn't sent or named in the summary, the rule ID but no matched text is recorded even when no call follows, its accepted selection stops counting and the active artifact is out of date, and the session continues;
- a decision, a finding, a conflict and a question that match, in any field, are each left out on every revision with a `secret_withheld` record, get no alias, and what depends on them stops counting as supported; a corrected decision is sent; a match in the complete request leaves out every record it overlaps;
- raising the output limit appends one `output_limit_raised` revision, changes only `reservedOutputTokens` and `settingsHash`, leaves the budget and any unknowns unsettled, and the call sent next is a retry of the truncated one under the new limit; a value that isn't higher, is above the model's output maximum or makes the call not fit is refused, and nothing is appended.

**Property tests:**

- No citation is ever accepted whose quote is absent from the content sent in that call.
- Range correction changes only the line range, never the quote, the claim or the item.
- The same response, input and validator version always produce identical accepted records and validation events.
- No accepted evidence excerpt contains text that wasn't sent in that call.
- Reversing the delimiter escape gives back any text (§1.6).

**Live suite:** manual runs against the product-development repositories, recording rejection and correction rates per rule, under the live-run protocol in [`MILESTONES.md`](../MILESTONES.md) (M6). It is never run against evaluation repositories or materials.

#### 3.8.1 Replaying a live run

**Purpose and limits.** Replay validates a saved live run's responses again under the current validator. It is for measuring a validator change (a rule, a word list or the reference detector, §3.4) on real responses, and for holding the validator to the outcomes the runs recorded (M6 live-run protocol, step 5). It can't measure a prompt change. A new prompt changes what the model writes, so only a live run shows its effect. Replay reads no repository and sends nothing over the network or to the API. Its inputs are a run's exported files (`test/fixtures/live/<repo>/<run-id>/`): `session.json`, `manifest.json`, and the retained requests and responses.

**Calls 3–5.** Their validation contexts need only the records, the snapshot record's file list, exclusions and ignore rules, and the destination's bytes (§3.3.4–§3.3.6). The snapshot and generation config are those in force when the call started. Each call's alias table is rebuilt from the records before its `started` record, and must equal the table it recorded. The manifest's algorithm version isn't checked.

**Calls 1–2: what is rebuilt.** A call's validation context (§3.3.2, §3.3.3) is rebuilt from what the call was sent, plus the session's records:

- **From the retained request's user content:** each context item's ID, path, snapshot hash, reason, `excerpt`, `included` ranges and `totalLines`, read from its header. Each sent line's text is read from the numbered `CONTENT` lines, with the delimiter escape (§1.6) reversed, which gives the file's own line text. Live validation matches quotes against that text, after reversing the escape in the quote (§3.2.2). `OUTLINE` and `BLOCKS` lines are never citable, so they are only read past. The known-facts section gives the `F` aliases that were sent. Call 2's user content is split at the call-1 results frame: before it is the call's own context, and after it the `E` items, which are parsed the same way.
- **From the session:** the snapshot record's files, statuses and hashes, its exclusions, ignore rules and scope roots, used for anchoring, gap and absence coverage (§1.11) and call 1's expansion requests (§1.8). The destination's blocks need its bytes, which the export keeps under `content/`. The call's recorded alias table, used as recorded. Each sent known fact's statement, scope and evidence paths, from the finding its `F` entry names. `maxExpansionRequests`, from the generation config in force when the call started. The files selection blocked, from the manifest's `excluded` entries with a `secret-scan:` reason. For call 2, the call-1 records, numbered as live (§3.2.6) from the records before its `started` record, less the gap of call 2's own token check (§1.10), which is recorded after its table is built. That gap is the token-limit gap recorded after the round and after any earlier send of call 2, since a resend numbers an earlier send's gap.
- **Evidence basis** (§3.2.4) comes from the tier membership, which the session doesn't record. It is rebuilt from call 1's manifest, whose items and skipped entries each name a tier in their reason (`tier<n>:…` or `token-check:tier<n>`). Package READMEs and imported files are the only tier 2 and tier 1 files that the path rules alone don't place. So the packages are the directories of the tier 2 entries those rules don't place, and the imports are the tier 1 entries they don't place. A skipped entry's reason, such as `tier2:cap-reached`, doesn't name its group, which is why the group isn't used. The source extensions come from the generation config. Every entry must then get its recorded tier back from `tierOf`. A path the manifest doesn't place, and whose snapshot status is `listed_only`, can't be placed. It may be an import that was never read, or the README of a package with no README in the manifest. Only call 2 can cite such a file, through a range read.
- **The current hash** of every item is its snapshot hash. Live validation reads each cited file again, and a file that changed fails `CIT-002`. Replay has no file to read, so a recorded `CIT-002` can't be reproduced and shows as an outcome change.

**Parse and check.** Parsing is deterministic, and its result is checked before use. A failed check stops that call's replay with a named error. Replay never falls back to a repository.

1. The call's context hashes to its manifest's `contextHash`: the whole user content for call 1, and the part before the results frame for call 2 (`context_hash_mismatch`).
2. Each item frame is rendered again from what was parsed, and must equal the text read (`item_frame_unreadable`). The header lines are kept as read. Each content line is the line number, padded to the width of the larger of 4 and the digits of `totalLines`, then ` |`, then the escaped text after a space unless it is empty. A gap line (` …`) goes wherever the ranges leave lines out. An outline-only item sends no line, and its one gap line stands for the whole content.
3. The items equal the manifest's `items`, in order, by ID, path, file hash, reason, included lines, total lines, `excerpt` and bytes (`item_mismatch`). For call 2, the `E` items equal the expansion round's items in the same way (`expansion_item_mismatch`).
4. The recorded table's `T` entries are the items' IDs, and its `E` entries the `E` items' IDs. For call 1, the known-facts section's aliases are exactly its `F` entries. For call 2, they are exactly the known facts the numbering gives an alias, and the table rebuilt from the numbered records equals the recorded one (`alias_table_mismatch`).
5. Every manifest entry's tier is reproduced, and no cited path is unplaceable (`tier_mismatch`, `tier_unplaceable`).

A call that didn't complete, or whose request or response wasn't retained, isn't replayed, and is reported with the reason (`not_replayable`). That is a fact about the run, not a failed check.

**No cascade.** Each call is replayed against its own recorded input. Suppose a changed rule accepts more in call 1: call 2 is still validated against what it was sent, because the model never saw the other state. Replay reports the call-2 items that refer, by alias in any field, to a call-1 record whose outcome changed. It reports a call-1 item that is now accepted as never sent to call 2. It simulates neither. A call-1 item is matched to its record by collection, and by its statement, glob or description, among the records call 1 produced. A match that isn't unique is reported as ambiguous. An item of another collection, such as an expansion request, has no record, so it is reported as unmatched. Whether an item was sent depends only on the events on its own key. A sub-item's rejection, such as a dropped citation, leaves its item accepted and sent.

**Comparison.** An item's outcome is the rule and outcome of every event that names the item or one of its sub-items, such as `f3/citations/0`. For each replayed call, replay reports:

- the validator and detector versions, recorded and replayed;
- the events by rule and outcome (rejected, corrected or relabelled), recorded and replayed. These count sub-item events too, so a dropped citation's rule appears even though the recorded `rejectedByRule` counts only items;
- every item whose outcome changed, with its key, its outcome before and after, and its statement. That is a finding's or gap's statement, an absence claim's glob, a conflict's description, a revision's or request's reason, or a recommendation's content. A finding's proposed citations follow, each with its item, lines and quote, then any citations `SUP-R01` added, each with its item and lines, and its excerpt when the finding was accepted, so a newly accepted item can be checked by hand;
- for call 2, the notes above.

A summary adds up the events by rule and outcome across all the runs and calls given, so one command shows a change's effect on every saved run.

**Older validators.** Only the current validator can run. A call recorded under an older version is compared under the current one against a stored expected result. That result is its recorded events, with any differences listed in the test, each with its cause: a recorded event that is replaced by another, or that is gone. The three committed runs, ofetch (`validate/0.18.0`), kutt (`validate/0.20.0`) and claude-code-action (`validate/0.24.0`), are replayed under `validate/0.34.0` and `references/1.5.0`. `validate/0.34.0` changes nothing in them: none of their recommendations is a `revise`. Every difference from the recorded events is listed in the test with its cause and the version that brought it: in calls 4, ofetch's `r1`–`r3` passing `REF-001` (`references/1.3.0`, v0.70), kutt's details naming the value (v0.75) and claude-code-action's `r4` passing (`references/1.4.0` and `1.5.0`, v0.88 and v0.93); in calls 1–2, the findings calibration round 1 accepts or corrects (`validate/0.25.0` to `0.31.0`, v0.84 to v0.90, `docs/LIVE_RUNS.md`). Before round 1, calls 1–2 of ofetch and kutt reproduced their recorded events exactly under `validate/0.24.0`.

**The contract test** replays every completed call of every committed run. It expects the stored expected result: every rule, outcome and detail, including each relabelling and `CIT-R01` correction. Where no outcome differs, it also expects the recorded counts and corrected-citation rate. A mismatch is a bug in the rebuild, not a finding. A validator change that changes a recorded outcome lists the difference in the test deliberately, in its own commit (M6, step 5), with call 2's notes on it. The calibration changes in `docs/LIVE_RUNS.md` are listed this way.

**Command.** `pnpm live-replay [--calls <first>-<last>] <run-dir>…` replays the calls in the range (default `1-5`) of each run given, and prints the report and the summary. It exits with 1 when a call fails a check, and with 2 on bad usage.

### 3.9 Open points for this section

**Provisional values.** This is the single list of values marked provisional anywhere in this specification or the domain model. Each is calibrated against real responses from the development repositories (calibration round 2, M8), except `effort` and prompt caching, which are deferred past v0.1.0.

- Leaving `Cf`, `Mn` and `Me` characters out of `CIT-007`'s length and punctuation tests (§3.2.2).
- `CIT-010`'s limit of 40 lines for a cited range (§3.2.2, DM §6.2).
- `SUP-002`'s spelled-number and quantity word lists, and leaving out *one* (§3.2.3).
- `knownFactsBytes` of 10,000 for the known-facts section (§3.2.5, §1.14).
- `reservedOutputTokens` per call (§1.10, §1.14), against the truncation rate per call recorded in the live runs.
- `effort` of `medium` (§3.7). Comparing it with `high` is deferred past v0.1.0 (16 December 2026): each comparison is a further paid live run. `medium` stays the default.
- The retry backoff of 1, 2 and 4 seconds, and the 5-minute limit on a `retry-after` wait (§3.6).
- Prompt caching off for every call (§1.2, §4.6). Deferred past v0.1.0 (16 December 2026): a cache covers a request's prefix in order, tools, then the system prompt, then the messages, and our requests send no tools, so the context calls 1 and 2 share comes after their different system prompts. Covering it means restructuring every prompt. The live-run rates still record the share of sessions in which call 2 ran.

**Other open points.**

- `SUP-003`'s cited lists (§3.2.3): YAML-like lines inside a block scalar (`run: |`) whose opening line isn't cited are read as a key's block sequence, because support sees only the cited lines. Calibration round 2 (M8).
- Calibrating the directive-language and imperative-verb lists on development repositories, and measuring how often `REC-007` misses. Known misses: a task-list item (`- [ ] Run the tests`, `- [x] Use pnpm`), whose box isn't skipped; and it masks inline code by left pairing (§3.2.3), so a stray backtick can pair with a later span and hide the prose between them (`` Note the ` mark. Run it. ``b`` ``). This follows the shared left-pairing rule, so it is settled with the detector's open point above, for `SUP-001`, the detector and `REC-007` together.
- How to detect absence asserted in free text, without an `absenceClaim` (§1.11). No deterministic check is defined yet.
- How to detect a claim about the omitted parts of an excerpted file when it cites only sent lines (§1.11). The citation rules catch citations of omitted lines, not claims about them.
- Minimum quote length: 12 characters may allow unhelpfully generic quotes in code.
- Output limits per call (finding, question and recommendation counts).
- The reference detector (§3.4), to calibrate on development repositories: left pairing (§3.2.3) differs from CommonMark for spans delimited by two or more backticks; autolinks (`<docs/guide.md>`) and nested brackets in link text are not read as links; a prose runner followed directly by an inline code span gives nothing; a plain-text command's matching form keeps its inner whitespace as written, so `npm test` with a non-breaking space doesn't match a declared `npm test`; and case-insensitive runners in code make a lone `Task`, `Go` or `Docker` a command. Known misses, each failing open, for a decision: fenced lines that don't start with a runner (`$ ./scripts/build.sh`, `cd src && npm test`, `sudo npm i`, `NPM_TOKEN=x npm publish`); a plain-text command across a soft line break; a runner with emphasis or brackets of its own (`**npm** test`, `[npm test]`, `|npm test|`); paths in curly quotes, `~~` strikethrough, `[]` or `{}`, with a possessive `'s` or a bare `#` fragment; `./scripts/build.sh --fast` in plain text, which gives only the path; and parentheses in a link destination. Known over-detection: a product name ending in a known extension, such as Node.js, and a lowercase known file name used as a word ("write a makefile") are paths in plain text; closing emphasis, a quote, `|` or a hard-break `\` that doesn't end a clause stays in a plain-text command (`npm test** before pushing`). In inline code, a span naming a snapshot entry is a path even when it means something else, unless it is also a command known fact's name (`REF-001`, §3.3.5): `.git`, listed as excluded, is a path that no evidence can hold, so it fails `REF-001` undeclared and `REF-004` declared (1.3.0). Since 1.4.0, a known file name in inline code that names no snapshot entry and is more than one edit from every snapshot name is an identifier. One such known miss fails open: a file the repository doesn't have, such as `CONTRIBUTING.md`, passes `REF-005` when a supporting excerpt mentions it, where under 1.3.0 it failed `REF-001` or `REF-002`. Run-time files, which is the intended case, can't be told apart from it. The rule is for inline code only, so the same name in plain text is still a path (`barePath`), and whether a sentence passes can depend on the model's backticks.
- Outside paths (§3.4, 1.5.0), known misses for a decision. `REF-005` finds an identifier anywhere inside an excerpt, so `/src/a.ts` passes when a supporting excerpt holds `./src/a.ts`, though it is never checked against the snapshot, and a bare `` `/` `` or `` `~/` `` passes beside almost any path in an excerpt; both fail open. The rule covers inline code only: a bare-text `/tmp/run.log` and a link target such as `/tmp/a.json` are still paths that `REF-001` and `REF-002` reject, so whether a sentence passes depends on the model's backticks, as for 1.4.0. A declared outside path is rejected by `REF-001`, as a declared reference not in the content's references.
- `REF-003` rejects a command seen only in a code excerpt unless it is a known command, and manifests, CI workflows, Dockerfiles and Makefile recipes are all `code_observation` (§3.2.4). So `cargo test` quoted from `.github/workflows/ci.yml`, or `go test ./...` from a recipe line, is rejected. This fails closed by decision (v0.48); measure how often it rejects real commands in the live runs of calibration round 2 (M8).
- `SUP-002` misses counts outside its lists, such as *once*, *twice*, *a couple* and ordinals.
- `SUP-001` matches a token in an excerpt as a substring, so `./format.ts` is anchored by an excerpt holding `../format.ts`, which names another file. A path-aware excerpt match would be stricter.
- The justfile reader is line-based, so a column-0 `name:` inside a multi-line string (`'''`, `"""`) reads as a recipe (§3.2.5).
- The justfile `private` test matches the word anywhere in an attribute line, so `[doc('private builds')]` hides a public recipe (§3.2.5).
- Documentation outside the tier 2 locations, such as `documentation/` or `wiki/`, is `code_observation` (§3.2.4). This is conservative: it can't support a `prescriptive` finding. Watch how often it happens in the live runs of calibration round 2 (M8).
- Whether a model-based support check is worth adding after the first slice. Adopt only if evaluation shows it reduces unsupported findings without excessive false rejections.
- An absence within one file (§1.11, §3.2.3): a claim that a file lacks something, such as ofetch's `ufo` or kutt's `f20`, has no form that passes. An absence claim covers paths, not lines, and a finding can cite only what is there. It needs a new kind of evidence, code's check that the cited file was read whole and doesn't hold the text. Calibration round 2 (M8).
- Claims spread across several citations (§3.2.3): support checks the statement against all cited excerpts together, so a claim about several files passes when each part holds somewhere, not that it holds in each file the statement names. Examples are ofetch `f5` ("the cited source files use `import type`", shown in one file) and claude-code-action `f4`. Checking file by file would need the statement's parts tied to citations. Calibration round 2 (M8).
- Unsupported clauses (§3.2.3): support checks tokens, numbers and wording, not what a prose clause claims. claude-code-action `f20` says `test-base-action.yml` "runs `./base-action` against the Claude API". The workflow does, but neither cited excerpt shows it. `./base-action` passes `SUP-001` as a listed path, and the rest is prose. A prompt line asking that every clause be in the quotes needs a live run. Calibration round 2 (M8).
- Declaring the tokens a `revise` keeps (§3.3.5, after v0.1.0). Since `validate/0.34.0` a `revise` may leave a token undeclared when its target block's text holds it verbatim, so the recommendation stores no reference for it: apply finds kept paths again (DM §11.1), but a kept command has no verification, and a later maintenance check wouldn't see a kept token. Apply finds them with the current detector, so after a detector change it could find a path in an older `revise` that validation never saw, and block if that path is absent; a stored reference would not depend on the detector. The improvement is to let a reference name the target `B` alias as its support, with a `supportingBlockId` (DM §9.1), a schema change to both recommendation calls, and a verification for a kept command.
- A `revise` that keeps a token while making a new claim about it (§3.3.5). Keeping a token exempts it whatever the new text says of it: a block naming `src/api.ts` may be revised to say `src/api.ts` is deprecated, citing a decision about something else. No rule checks that the new claim is supported, as no rule checks claims spread across citations (ofetch `f5`, claude-code-action `f4`) below.
- Partial duplication (§3.3.5): no rule compares a recommendation with the destination's existing blocks. `DUP-004` drops only a recommendation identical to another one, so claude-code-action `r5`, restating three commands B-3 already lists with where they come from, passes. A rule would replay; a prompt line against restating a block needs a live run. Calibration round 2 (M8).

---

## 4. Persistence and export

This section turns [`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §13–§15 and the [Evaluation Requirements](../product/EVALUATION_REQUIREMENTS.md) §3–§4 into a file format, load rules and an export format. M4 builds §4.1–§4.9. M8 builds the export (§4.10).

### 4.1 Principles

- **One append-only log per session.** The session file is a header and an ordered list of immutable records. Nothing in a record changes after it is written. Changes are new records.
- **Current state is derived.** "The current decisions", "the active snapshot" and similar are computed by pure functions over the records (§4.4.2). They are never stored, so they can't drift from the records.
- **Code checks everything on load.** A file that fails a check is rejected and left untouched. Load never repairs.
- **No source content beyond what DM §6.1 allows.** File hashes for everything, excerpts for cited evidence, the full bytes of the destination and of each artifact revision. Two additions hold text that came from source: the quotes the model wrote into items that failed validation (§4.4.3), and retained model exchanges, under an explicit policy (§4.8).
- **Unknown is never zero.** Every measurement that can be missing is `{ "state": "known", "value": … }` or `{ "state": "unknown", "reason": … }` (`Known<T>`, §4.6), the shape the validation code already uses (§3.2.2). Active effort adds one more state, a lower bound (§4.6).
- **Layout.** Pure logic (record types, Zod schemas, derivations, load checks, export projection) lives in `src/core/session/` and `src/core/export/`. File I/O, the lock and atomic rename live in `src/adapters/storage/`, behind a port, so core tests use an in-memory store.

### 4.2 Storage location

The storage directory is the XDG data directory, on both supported platforms (ADR 0002):

1. `$AI_ENVIRONMENT_ARCHITECT_HOME`, if set: the one override. It must be an absolute path; a relative one is refused with a message, not ignored, because the developer set it deliberately;
2. otherwise `$XDG_DATA_HOME/ai-environment-architect`, if `XDG_DATA_HOME` is set to an absolute path (a relative one is ignored, as the XDG specification requires);
3. otherwise `~/.local/share/ai-environment-architect`.

An empty variable counts as unset, as in the XDG specification.

- The CLI resolves it once at start and passes it to core as a path. Core never reads `process.env`. There is no command-line option for it.
- Sessions and the data-notice state (§4.9) both live there.
- **Never inside the target repository.** If the storage directory's real path is the repository root or inside it, by any route (the override, `XDG_DATA_HOME`, or a repository at the home directory), every command that opens a session refuses before anything is read or written, and say which setting to change. There is no exception: nothing is written inside the target repository except by apply (DM §11.2). The snapshot exclusion for session storage (§1.4) stays as a second safeguard; with this refusal it never matches. Real paths come from the native `realpath`, which also gives the file system's letter case, so a differently cased route on a case-insensitive volume is caught. A storage directory that doesn't exist yet is resolved through its deepest existing ancestor; the check creates nothing.

```text
<storage directory>/
  notices.json                     data-notice confirmations (§4.9)
  sessions/
    <sessionId>/
      session.json                 header and records (§4.3)
      session.lock                 present while a process holds the session (§4.7)
      content/sha256-<hex>         destination bytes and artifact revision content
      inputs/sha256-<hex>.json     retained request bodies (§4.8)
      responses/sha256-<hex>.json  retained response bodies, for replay (§4.8)
      review.md                    the review document, derived and rewritten by `review` (§2.8)
      exports/<timestamp>/         the projection's default directory (§4.10.1, deferred)
```

Files under `content/`, `inputs/` and `responses/` are **content-addressed**: the name is the SHA-256 of the file's exact bytes. Identical content is stored once, and load can verify every file against its name.

There is no index of sessions. A command without `--session` loads each session in turn (§2.2), with the load checks (§4.9). A session that fails them is skipped. That is fast enough for the first slice and leaves no second file to fall out of step.

### 4.3 Session file

`session.json` is UTF-8 JSON, written with object keys sorted bytewise (by their UTF-8 bytes, never by locale), two-space indentation, LF line endings and a final newline, so the same records always give the same bytes. The order of array elements is kept.

```json
{
  "format": "ai-environment-architect/session",
  "records": [
    { "createdAt": "2026-11-01T10:15:00.000Z", "id": "st_01J…", "productVersion": "0.1.0", "revision": 1, "seq": 1, "stage": "inspect", "status": "running", "type": "session_state" },
    { "createdAt": "2026-11-01T10:15:00.000Z", "id": "gc_01J…", "revision": 1, "seq": 2, "type": "generation_config" },
    { "createdAt": "2026-11-01T10:15:02.000Z", "id": "snap_01J…", "seq": 3, "type": "snapshot" }
  ],
  "schemaVersion": 2,
  "session": {
    "adapter": "claude-code",
    "createdAt": "2026-11-01T10:15:00.000Z",
    "id": "ses_01J…",
    "outputScope": ["root CLAUDE.md"],
    "productVersion": "0.1.0",
    "repository": { "name": "kutt", "root": "/Users/dev/kutt" },
    "targetPath": "CLAUDE.md"
  },
  "writtenBy": "0.1.0"
}
```

The example leaves out most record fields.

- **Header.** The fields of DM §5 that never change. `writtenBy` is the product version that last wrote the file; `session.productVersion` is the version that created it.
- **`repository.root`** is the real path of the resolved root (§2.3, symbolic links resolved). It is the session's repository identity: a command without `--session` picks the most recent session whose root matches the current one, compared bytewise. A moved repository needs the session ID.
- **Records** share an envelope: `type`, `id`, `seq` and `createdAt`. `seq` starts at 1 and increases by one per record, so the order doesn't depend on the clock. `createdAt` comes from the injected clock, in ISO 8601 UTC with milliseconds.
- **Bytes** are never inlined. The destination and artifact content are referenced by `contentRef` (`content/sha256-<hex>`).

### 4.4 Records

#### 4.4.1 IDs, revisions and references

**Two kinds of ID.** Every record has its own **record ID**, `id`. A record that can change has a **lineage ID** as well, such as `findingId`, shared by all its revisions, and a `revision` number: 1, 2, 3… within the lineage. Both kinds come from the injected `IdSource` (`src/core/ports.ts`): a prefix, `_`, and an opaque suffix of letters, digits and `-`. Nothing reads order from an ID; `seq` gives the order. Code assigns every ID; the model never does (§3.2.1).

**Revising.** A change to a lineage appends its next revision. That revision repeats every field of the one before, changes what changed, and lists the one before in `supersedes`, by record ID. The one exception is a recommendation revision that fails validation, which supersedes nothing (below). A **replacement** starts a new lineage, with revision 1, whose `supersedes` also lists the current revision of every lineage it replaces; one replacement may stand for several (§3.3.3).

**What a revision may change.** Each revisable type lists the fields a revision may change; every other field repeats the revision it supersedes exactly, and may neither appear nor disappear. The envelope, `revision`, `supersedes` and `revisedBy` aren't compared.

| Type | Fields a revision may change |
|---|---|
| `session_state` | `productVersion`, `stage`, `status`, `outcome`, `reason`, `unsentPurpose` |
| `generation_config` | `budget` and `reason` when raising or confirming the budget; `reservedOutputTokens`, `settingsHash` and `reason` when raising the output limit (§4.6) |
| `finding` | `status`, `withdrawnReason` |
| `conflict` | `findingIds`, `status`, `withdrawnReason`, `resolvingDecisionId` |
| `question` | `status`, `unreachedReason` |
| `model_call` | the fields the end adds (§4.6): `state`, `returnedModel`, `retainedResponseRef`, `usage`, `cost`, `validationEvents`, `counts`, `correctedCitationRate`, `citationsProposed`, `questionOrder`, `error`, `endedAt`, `durationMs` |
| `effort_interval` | `state`, `leftAt` |
| `recommendation_revision` | every field but the lineage: `kind`, `operation`, `target`, `content`, `rationale`, `support`, `references`, `scope`, `producedBy`, `validationEvents`, `status`, `invalidatedReason`, `secretRuleId` |
| `apply_attempt` | `state`, `error`, `resultHash`, `endedAt` |

**Who revised it.** `producedBy` names what created the lineage, and every revision repeats it, except a recommendation revision with new content, whose `producedBy` names the model call or `developer_edit` that wrote it (DM §9.1). An invalidation repeats `producedBy`. A revision appended by a model call, such as an `analyse_expansion` withdrawal or a conflict whose members changed, also records that call's lineage ID in `revisedBy`. A revision the developer causes names its decision instead, as `resolvingDecisionId` does. `revisedBy` is never repeated from the revision before, and never set on a first revision. Findings, conflicts and recommendation revisions have it, because they are the only records a model call revises (§4.5, §3.3.6). On a recommendation revision only an invalidation sets it, since a new revision's own `producedBy` names its call, and an invalidation code makes itself, `target_changed` or `secret_match`, has none. Decisions and selections record the developer as `actor` (DM §8.2, §9.2); a question changes by the developer's answer or skip, or is marked unreached by code, never by a model call.

**Current.** A revision is current when no other record supersedes it and its status is a current one (the table's last column). So a lineage has at most one current revision, and a withdrawn or replaced one has none. Immutable records and records with status `failed_validation` (§4.4.3) supersede nothing and are never superseded.

**References.** A reference names a **lineage ID** when it means "this thing, in whatever state it is now", and a **record ID** when it means "exactly this version":

| Field | Names |
|---|---|
| `findingIds`, `findingId`, `conflictIds`, `conflictId`, `gapIds`, `questionId`, `recommendationId`, `blockedBy`, `modelCallId`, `retryOf`, `producedBy` (a model call) | Lineage IDs |
| `supersedes`, `snapshotId`, `evidenceIds`, `decisionIds`, `resolvingDecisionId`, `revisionId`, `selectedRevisionIds`, `artifactRevisionId`, `reviewId`, a manifest's `expansionRoundId` (§1.13) | Record IDs |
| A recommendation revision's `support` | Each entry is typed: a finding by lineage ID, so `REC-001` sees its current state; a decision by record ID, so a superseded decision makes the recommendation affected (DM §12). There are no evidence entries: evidence is reached through the findings |
| A recommendation revision's `target` | A block ID and hash in the snapshot active when the revision was created. A block is not a record; §4.4.2 resolves it in later snapshots |
| A reference's `supportingFindingId` and `evidenceId` (DM §9.1) | The finding by lineage ID; the evidence by record ID, one that an earlier revision of that finding lists in `evidenceIds` |
| A `stated_by_developer` reference's `supportingDecisionId` (DM §9.1) | The decision by record ID, which is also in the revision's `support` |
| An artifact revision's `attribution` (DM §9.4): entries `{ revisionId, operation, originalBlockId?, proposedSpan? }`, in file order | Recommendation revisions by record ID; original blocks by block ID in the artifact's snapshot |
| `revisedBy` | A model call by lineage ID |
| A model call's alias table (§3.2.1): the target of each `F`, `C`, `Q`, `D` and `R` alias | Record IDs: the exact revisions sent. Code maps one to its lineage through the record |

The lineage of `session_state` and `generation_config` is the session itself, so they have no lineage field: their revisions are numbered and chained within the session. Decisions have no lineage: a correction is a new decision that supersedes the old one (DM §8.2), so a decision is always referred to by its record ID. A recommendation revision's record ID is DM §9.1's `revisionId`.

| Record (`type`) | Lineage ID (prefix) | Record ID prefix | How it changes | Current status |
|---|---|---|---|---|
| `session_state` | the session | `st_` | A revision per change of stage, status or outcome, with `reason` when it isn't a normal step: `interrupted`, `budget_reached` (with the purpose of the call left unsent), `stage_skipped`. `unsentPurpose` is set exactly for `budget_reached`, and for a `stage_skipped` written because call 2 didn't fit (§1.10), where it is `analyse_expansion`. Carries `productVersion` | the latest |
| `generation_config` | the session | `gc_` | The settings of DM §5 `generationConfig` and §1.14: the context selection settings with their `settingsHash`, `reservedOutputTokens` and `safetyMargin` among them because they change what the token check removes, the expansion settings (§1.8), which `settingsHash` doesn't cover, the requested model and `effort`, also outside `settingsHash`, the generation and question budgets and `retainModelInputs`. Raising a budget or the output limit (§2.12; not from v0.1.0's CLI) appends a revision with a reason | the latest |
| `snapshot` | — | `snap_` | Immutable. A refresh appends a new snapshot (DM §6.1). The destination's bytes are in `content/`; its Guidance Blocks are stored | the latest is active |
| `content_notice` | — | `cn_` | Immutable. One per valid notice (§3.3.2 step 10), with `snapshotId`, `modelCallId`, the `item` alias, the `path`, `fileHash`, `lineStart` and `lineEnd` code resolves it to, and the `description` | those of the active snapshot |
| `evidence` | — | `ev_` | Immutable. Created for accepted findings only (§4.4.3); `absence_check` evidence for each accepted absence claim (§4.5) | — |
| `finding` | `findingId` (`fnd_`) | `fndr_` | Withdrawal: a revision with status `withdrawn` and `withdrawnReason`. Replacement: a new lineage (§4.5) | `active`, of the active snapshot, and not corrected (§4.5) |
| `conflict` | `conflictId` (`conf_`) | `confr_` | §4.5. Carries `snapshotId` | `unresolved` or `resolved`, of the active snapshot, with every member finding current |
| `question` | `questionId` (`q_`) | `qr_` | `open` → `answered`, `skipped` or `unreached`. A skipped question answered later gets another revision | `open`, `answered`, `skipped`, `unreached`, while at least one finding, gap or conflict it resolves is current |
| `decision` | — | `dec_` | A correction is a new decision whose `supersedes` names the old one (DM §8.2) | not superseded |
| `expansion_round` | — | `exr_` | Immutable. At most one per session, appended when call 1's validated response holds an expansion request, whether or not call 2 is sent (§1.8, §1.13): `snapshotId`, `modelCallId` (call 1), `budgetBytes`, `usedBytes`, each request's outcome, rule and items, and the files a secret match blocked | — |
| `secret_withheld` | none | `sw_` | Appended when an item's text matches the secret scan (§1.7): `itemId`, the lineage ID of a finding, conflict or question or the record ID of a decision, and `secretRuleId`, never the matched text. It covers every revision of the item, earlier or later. Never revised | every one |
| `recommendation_revision` | `recommendationId` (`rec_`) | `rrev_` | DM §9.1. A new revision per regeneration `revise` or developer edit, with its own `producedBy`. Invalidation: a revision with status `invalidated` and `invalidatedReason` (below) | `valid` |
| `held_back` | — | `hb_` | Immutable. One per accepted `heldBack` entry (§3.3.5), with its `topic`, `blockedBy` and `modelCallId` | §4.4.2 |
| `no_change_reason` | — | `ncr_` | Immutable. An accepted `noChangeReason` (§3.3.5, `REC-009`), with its `modelCallId` | §4.4.2 |
| `selection` | — | `sel_` | Immutable. DM §9.2. A new selection per change, naming its `recommendationId` and `revisionId` | the latest per `recommendationId` |
| `artifact_revision` | — | `art_` | Immutable. Content in `content/` | §4.4.2 |
| `review` | — | `revw_` | Immutable. DM §10 | — |
| `apply_attempt` | `applyAttemptId` (`apply_`) | `applyr_` | `started` is written, and synced, before the temporary file (DM §11.2 step 4). Each later state is a new revision, recovery included. A blocked freshness check writes one `blocked` revision. `freshness` is `fresh`, `acknowledged` with the paths the developer acknowledged, or `blocked` with the blockers and changed paths of DM §11.1. `endedAt` is known, or unknown with the reason `interrupted` when recovery records it. `error` has a reason: `interrupted_before_write`; `destination_changed`, `result_mismatch` or `destination_conflict`, with what the destination held (a hash, `absent` or `unavailable`); or `write_failed`, with the storage adapter's reason | the latest |
| `model_call` | `modelCallId` (`call_`) | `callr_` | `started` before the request is sent; then `completed`, `failed` or `interrupted` (§4.6) | the latest |
| `effort_interval` | `effortIntervalId` (`eff_`) | `effr_` | `open` when a prompt is shown; `closed` when it is answered; a terminal `answer` or `review` is one interval for the whole step (§4.6) | the latest |
| `effort_correction` | — | `effc_` | The developer's corrected total, with a reason (§2.13; no CLI command writes it in v0.1.0); a later one supersedes it | not superseded |
| `failed_item` | — | `fail_` | Immutable. An item that failed validation, from a collection with no record type of its own (§4.4.3) | never |
| `inputs_purged` | — | `pur_` | Immutable, with only the envelope. Written by `purge-inputs` (§4.8) | — |

**Recommendation statuses.** `valid`, `failed_validation` (§4.4.3), or `invalidated` with one of these reasons:

| `invalidatedReason` | When |
|---|---|
| `revalidation_failed` | A regeneration `keep` whose revision fails revalidation (§3.3.6) |
| `not_reconsidered` | An affected recommendation the regeneration response left out, or whose only action failed validation (`REGEN-001`) |
| `dropped_by_model` | A regeneration `drop` |
| `secret_match` | Its content matched the secret scan before it would have been resent to regeneration (§1.7, §3.3.6). The revision also records the rule in `secretRuleId` |
| `target_changed` | A refresh changed or removed its target block, and it couldn't be re-anchored, or its target resolves, re-anchored or not, and it no longer passes `REC-002`'s destination rule or `REC-003` alone (DM §9.4, §12) |

An `invalidated` revision supersedes the valid one before it. A `failed_validation` revision supersedes nothing, so a failed regeneration `revise` or developer edit leaves the earlier valid revision current.

#### 4.4.2 Derived state

These are pure functions over the records, in `src/core/session/`. DM §5's "active references" are these functions, not stored fields.

- **Stage, status, outcome:** the latest `session_state`. The outcome is `applied`, `no_change`, `failed` or `cancelled`, or unset while the session is in progress (DM §5).
- **Completeness:** `complete`, or `incomplete` with every reason that holds, in this order:
  - `budget_reached`: the generation budget stopped a call (§3.6, §2.12) and that call is still unsent. It holds when, after the last `session_state` with reason `budget_reached`, no model call with the purpose it names was started. Raising the budget and sending the call clears it;
  - `stage_skipped`: a `session_state` has the reason `stage_skipped`, written when the developer skips a stage whose output all failed validation (§2.12; no command does in v0.1.0), or by code when call 2 doesn't fit (§1.10);
  - `questions_unreached`: a current question has status `unreached`, for either reason (DM §8.1). A question about findings that are no longer current, for example after a refresh, doesn't count.

  Completeness is separate from the outcome: an `applied` session can be `incomplete`. It is derived, never stored, and can be computed at any point.
- **Active snapshot:** the latest `snapshot`.
- **Current findings, conflicts, questions, decisions and recommendations:** the current revisions, as in §4.4.1. Findings and conflicts from an earlier snapshot are not current, so a refresh leaves only the new snapshot's (DM §12). A conflict is current only while all its member findings are, so a conflict with a corrected or earlier-snapshot member is neither aliased nor sent; a question is current only while at least one finding, gap or conflict it resolves is current. These follow from the records, and no record is written for them.
- **Conflict resolution:** derived, never written. A current conflict is `resolved` while a current decision answers a question whose `resolves` (`conflictIds`) names it, or names the conflict directly in `conflictId`; otherwise it is `unresolved`. Its resolving decision is that decision, the latest in `seq` order when several qualify; current state gives it as the conflict's `resolvingDecisionId`, and no record holds it. So a correction that supersedes the decision keeps the conflict resolved, by the new decision, since a correction answers what the old one answered (DM §8.2); a skipped or unreached question has no decision and leaves it unresolved; and a correction withheld for a secret match isn't current, so it resolves nothing. A stored `resolved` revision, which no step writes any longer, is read like `unresolved`: the derivation alone decides. Everything that asks whether a conflict is unresolved reads this status: `REC-005`, `REC-008`, `HELD-001`, the current held-back entries, the unresolved items, the regeneration that a decision triggers (§3.3.6), and the `C` records of calls 4 and 5 (§3.2.6).

  **Trade-off.** The model chooses a question's `resolves` list (§3.3.4), so answering one question can resolve a conflict the answer doesn't fully settle, and the conflict's members then count as support. Code can't judge whether an answer settles a disagreement; the developer sees the conflict shown as resolved by that decision, and can correct the decision (§2.12), or, after v0.1.0, mark a member finding wrong (§4.5). The alternative, a conflict resolved only by a decision naming it, left every conflict a question covered unresolved however it was answered, as in the kutt run (`ses_4c7e4dc7`), where C-1 stayed `[unresolved]` beside `Q-1 [answered · D-1]` in calls 4 and 5.
- **Current held-back entries:** those of the latest completed `recommend` call and of every later completed `regenerate_recommendations` call, while at least one of the entry's blockers still blocks: a current question still `skipped` or `unreached`, or a current conflict still `unresolved`. Entries with the same topic and the same `blockedBy` set are kept once, the earliest.

  A `regenerate_recommendations` call only adds entries: it is never sent the current ones (§3.2.6), so its `heldBack`, empty or not, says nothing about them, and it removes, replaces or edits none. An entry stops being current only when none of its blockers still blocks, or when a later completed `recommend` call starts a new set. So a topic held back by call 4 stays held back through every regeneration until a blocker is answered or resolved; a regeneration that restates it adds an entry, kept once if its topic and `blockedBy` set match.
- **Unresolved items:** what the review and the end screens list as still unresolved (§2.8–§2.10, DM §10), derived from current records alone, never from model output, in this order, each group in the `seq` order of its records' first revisions:
  1. every current gap that no current `answered` question resolves (in its `gapIds` or `findingIds`);
  2. every current conflict whose derived status is `unresolved` (above);
  3. every current question that is `skipped`, `unreached`, with its `unreachedReason`, or still `open`.

  An item is listed whether or not a held-back entry names it: held-back entries are model output, and a skipped question that no topic names, such as the kutt run's Q-3, must still reach the developer. Held-back topics are shown beside the list, never in place of it.- **Current no-change reason:** that of the latest completed `recommend` call, while no recommendation has a current revision.
- **Current selections:** the latest `selection` per `recommendationId`. A selection, `accepted` or `rejected`, counts only while the revision it names is the current revision of its recommendation. Otherwise the recommendation is pending, without any selection being written for the developer (DM §9.2). A recommendation with no current revision has no current selection and is not shown for selection.
- **Clashes:** given the bytes of the active snapshot's destination, which must hash to its `hash` (none when it isn't present), every pair of current accepted selections that DM §9.1 makes exclusive, with the reason accepting would give: `same_block`, or `section` with the recommendation that removes the section. Pairs are in the order of the recommendations' current revisions. Proposing a file (`review`, §2.7) is blocked while there is one (§2.7). Nothing is written, and a clash is not a load error (§4.9).
- **Target resolution:** in the active snapshot, a recommendation revision's target resolves to the block with the same ID and hash, otherwise to the only block with that hash. This re-anchoring is derived and never written (DM §12). After a refresh, before anything else uses the recommendations, code appends a `target_changed` invalidation for every current revision whose target resolves to no block, or that no longer passes `REC-002`'s destination rule or `REC-003` alone with its target resolved (§3.3.6).
- **Active artifact revision:** the latest `artifact_revision`, if its `snapshotId` is the active snapshot, its `selectedRevisionIds` equal the revisions of the current accepted selections, and its `decisionIds` are all current. Otherwise there is none, and `review` and `apply` say the proposal is out of date (DM §12).
- **Usable approval:** the latest review of the active artifact revision, if it is `approved` and its `contentHash` equals the revision's `proposedHash` (DM §10). A later rejection withdraws an earlier approval. Freshness (DM §11.1) is checked at apply, not here.

Records with status `failed_validation`, and `failed_item` records, are left out of every set above. They are never current, never given an alias, never sent to a later call, never support anything and are never shown as findings (§2.12). The same holds for every revision of an item a `secret_withheld` record names, except that it stays in the developer's own view.

#### 4.4.3 Items that failed validation

The Evaluation Requirements ask to "preserve the complete findings and recommendations, including rejected ones". So every item the validation pipeline rejects at the item or cross-item stage (§3.5) becomes a record, as well as the validation events it produced. The status is `failed_validation`, not "rejected", because a selection and a review can also be `rejected` (DM §9.2, §10).

- **Which record.** An item from a collection with a record type of its own is stored as that type: findings, gaps and absence claims as `finding` (with the matching `kind`), conflicts as `conflict`, questions as `question`, and recommendations, additions and regeneration `revise` revisions as `recommendation_revision`. Items from every other collection (`analyse_expansion` revisions, expansion requests, content notices, held-back entries, regeneration `keep` and `drop` actions), and a rejected `noChangeReason`, are `failed_item` records, with their `collection`: `revisions`, `expansionRequests`, `contentNotices`, `heldBack`, `actions` or `noChangeReason`.
- **Shape.** A failed record holds only the envelope, for a recommendation revision its lineage fields (below), and these fields: `status: "failed_validation"`; `producedBy`, the model call or `developer_edit`; `itemKey`, named as the item's validation events name it (§3.5), or `$edit` for a developer edit, which has no response; `rejectedBy`, a list holding the ID of the rule that rejected it, since an item stops at its first rejection (§3.5), whose events also hold its failed sub-items; and `proposed`, the item exactly as written after the schema stage, with its aliases and local keys unresolved. A failed `developer_edit` revision also keeps its `validationEvents`, each with the `itemKey` `$edit`, since no model call holds them. Nothing in it is corrected or rewritten, and none of the type's other fields is filled in: a failed absence claim has no code-written statement, and a failed finding has no evidence or basis.
- **Lineage.** Only recommendation revisions keep one: a new `recommendationId` for a new recommendation, the existing one for a regeneration `revise` or a developer edit, so the history of one recommendation stays together. Other failed records have no lineage ID or revision.
- **Evidence** is created only for accepted findings. Evidence code made while checking a finding that is later rejected, at the item or cross-item stage, is discarded; its citations stay in `proposed`.
- **Failed citations of an accepted finding** are kept on that finding as `failedCitations`, each the citation as proposed with its `rejectedBy`, merged duplicates (`CIT-009`) included. `droppedCitations` stays their count (DM §6.3).
- **A response that fails the schema** has no items, so it creates no failed records: only its `SCHEMA` events, with the proposed count unknown (§3.5). A response that wasn't parsed has no events either (§3.6). Its text is kept only in the retained response, for replay (§4.8).
- **Validation events still hold no response text** (§3.5). The text lives only in the failed records, so it can be controlled in one place.
- **Quoted source.** A failed item's citations may quote repository content. v0.1.0's export (§4.10) keeps them, as it keeps every record. In the projection (§4.10.1, deferred) these quotes follow the excerpt option: without `--include-excerpts`, each `quote` is replaced by its `quoteHash`.

### 4.5 Conflicts, findings and the `analyse_expansion` outcomes

This settles the direction for conflict records that [`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §6.5 gave M4, and the records §3.3.3 leaves to persistence. Each outcome of §3.3.3 maps onto records like this:

| Outcome | Records appended |
|---|---|
| `kept` | Nothing |
| `revised` | The next revision of the same `conflictId`, with the new `findingIds`, status `unresolved` and `revisedBy`, superseding the old revision |
| `replaced` | A new conflict lineage, from the replacement `c` key, superseding the current revision of every conflict it replaces |
| `withdrawn` | The next revision of the same `conflictId`, with status `withdrawn`, its `withdrawnReason` and `revisedBy` |
| resolved by a decision (§2.6) | Nothing: resolution is derived (§4.4.2). Sessions written before v0.82 may hold such a revision, which is read like `unresolved` |

Findings follow the same pattern. A `withdraw` revision of an `F` target appends the finding's next revision, with status `withdrawn`, the reason `withdrawn_by_model` and `revisedBy`. A `replace` appends the replacement as a new finding lineage that supersedes the target's current revision. The withdrawn and replaced findings stay in the file and the export, with their status (§3.3.3: "kept for history").

**Corrected findings.** A finding the developer marks wrong (not in v0.1.0's CLI, §2.15) is not withdrawn. The correction is a `developer_correction` decision that names the finding in `findingId` ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §8.2). While a current decision names it, the finding is **corrected**:

- it is not current, so it gets no alias, isn't sent to later calls and can't be cited as support (`REC-001`, §3.3.5);
- the findings overview still shows it, marked "corrected by you" (§2.5);
- a recommendation whose support includes it is in the regeneration affected set (§3.3.6).

If the correcting decision is superseded by one that no longer names the finding, the finding is current again, and the change propagates as any decision change does (DM §12). A correcting decision that a `secret_withheld` record names (§1.7) still corrects its finding: the decision is left out of later calls, and so is the finding.

**Absence claims** are stored as findings with `kind: "absence"` and the code-generated statement (§1.11). Every finding that isn't a gap has evidence, so an accepted absence claim has one evidence record of kind `absence_check`, created by code:

| Field | Notes |
|---|---|
| `snapshotId` | The snapshot whose file list was checked |
| `pathGlob` | The glob after the path normalisation of §1.11 |
| `unenteredDirectories` | The directories capture didn't enter that the glob could reach (§1.11): the shown ones in path order, then the withheld ones by `pathHash`, in hash order, so a hash's place says nothing about the name |
| `basis` | `code_observation`, as for `entry` evidence (§3.2.4): both read the file list, which is an observation, not documentation |

An `absence_check` has no path, file hash, lines or excerpt. It supports only the narrow statement it was made for (§1.11).

**Known facts** are findings with `producedBy: "deterministic"` and entry or line evidence (§3.2.5).

### 4.6 Model calls and effort

**Model call.** Every request sent is its own call, with its own `modelCallId`, because each one can cost money: a transport retry of the identical request, the schema retry with its message, and the fresh retry after every item was rejected (§3.6, §2.12). `attempt` counts the sends for one step, from 1, and `retryOf` names the previous attempt's `modelCallId`.

The `started` revision is written before the request is sent:

```ts
type Known<T> = { state: "known"; value: T } | { state: "unknown"; reason: string };
// A total of parts, any of which may be unknown (§4.10.1 "Totals and unknowns").
type Total = { state: "known"; value: number }
  | { state: "unknown"; reason: string; knownPartsSum: number };

// The limits in force when the call was sent, and the spend the §3.6 check counted.
type CallBudget = {
  maxTokens?: number; maxCostUsd?: number;   // from the latest generation_config
  spentCostUsd: Total;                       // as "Budget with unknown costs" counts it
  spentTokens: Total;
};

type ModelCallStarted = {
  type: "model_call"; id: string; seq: number; createdAt: string;
  modelCallId: string; revision: 1; state: "started";
  purpose: CallPurpose;
  attempt: number; retryOf?: string;
  requestedModel: string;
  apiVersion: string;                    // the anthropic-version the SDK sends (§3.7)
  priceTable: { version: string; date: string };  // used for estimatedCost and cost
  promptVersion: string; promptHash: Hash;
  schemaVersion: string; schemaHash: Hash;
  validatorVersion: string; detectorVersion: string;
  inputManifest: InputManifest;          // §1.13
  retainedInputRef: string | null;       // §4.8
  aliases: AliasTable;                   // §3.2.1
  budget: CallBudget;
  estimatedCost: Known<number>;          // the §3.6 check before sending, in USD
  estimatedTokens: Known<number>;        // the same check's tokens
  startedAt: string;
};
```

The next revision repeats those fields, supersedes the `started` revision, and adds the result:

```ts
type ModelCallEnded = Omit<ModelCallStarted, "revision" | "state"> & {
  revision: 2; supersedes: [string];
  state: "completed" | "failed" | "interrupted";
  returnedModel: Known<string>;
  retainedResponseRef: string | null;    // §4.8
  usage: { input: Known<number>; output: Known<number>;
           cacheRead: Known<number>; cacheWrite: Known<number> };
  cost: Known<{ amount: number; currency: "USD"; basis: "estimated" }>;
  validationEvents: ValidationEvent[];   // §3.5
  counts: { proposed: Known<number>; accepted: number; corrected: number;
            relabelled: number; rejectedByRule: Record<string, number> };
  correctedCitationRate?: CorrectedCitationRate;   // analyse, analyse_expansion (§3.2.2)
  citationsProposed?: CitationsProposed;
  questionOrder?: string[];              // the model's order, for ranking class 5 (§3.3.4)
  error?: { kind: string; message: string };       // code-generated, no source content
  endedAt: Known<string>;
  durationMs: Known<number>;
};
```

- **Interrupted.** A call still `started` when its session is resumed was interrupted. The process that holds the lock (§4.7) appends an `interrupted` revision, with `endedAt`, `durationMs`, `usage`, `cost` and the proposed count unknown for the reason `interrupted`. It may have been billed, so it is never counted as zero. Read-only commands, which take no lock, show such a call as in progress if the session is locked by a live process, and as interrupted otherwise, without writing anything.
- **Budget with unknown costs.** For the §3.6 check, the spend so far is the sum of known costs plus, for each call whose cost is unknown, its `estimatedCost`. That estimate is used for the budget only, and is never reported as the call's cost. If an estimate is unknown too, the check can't be made, and the next call is not sent until the developer raises or confirms the budget (§2.12), which v0.1.0's CLI can't do (§2.15).
- **Tokens.** The tokens spent so far are the sum of every call's four usage counts. For a call with any usage unknown, such as a send that got no response or was interrupted, its `estimatedTokens` stands in, or its known counts if they are more, for the budget only, never reported as its usage. Only when that estimate is unknown too does the call make the token check impossible, as for cost. The check before sending compares the spend plus the call's own estimate, of cost and of tokens, with each ceiling that is set; an unset ceiling is never checked.
- **Raising or confirming.** Either appends a `generation_config` revision: raising with the new limits and the reason `budget_raised`, confirming with the same limits and the reason `budget_confirmed`. Apart from `output_limit_raised` (below), these are the only reasons a `generation_config` revision may give, and it changes nothing but the budget (§4.4.1). It settles every unknown before it: the unknown parts of calls started before it count as their known parts only (`knownPartsSum`), and the next call may be sent with an unknown estimate. A call started after it, with unknown parts, makes the check impossible again.
- **Raising the output limit.** After a truncation (§3.6), the developer may raise `reservedOutputTokens` for one or more calls, never lowering any. That appends a `generation_config` revision with the reason `output_limit_raised`, which changes only that setting and the `settingsHash` that covers it. Before appending anything, code refuses a value that isn't higher than the current one, that is above the model's output maximum (`max_tokens` in the provider's Models API), or that would make the truncated call fail the token check (§1.10). A refused value appends no `output_limit_raised` revision and sends nothing. What the resend's scans withheld before the refusal stands (§1.7), since a secret in a record is a secret whatever happens to the call. It leaves the budget alone and settles no unknown. The resend is a new model call whose `retryOf` names the truncated one, and its token and budget checks use the new limit.
- **Cost is always an estimate.** The API reports a call's usage, but no cost per request, so a known cost is computed: the four usage counts priced from the versioned table `src/adapters/claude/prices.ts`. Its basis is `estimated`, and the call records the table's `version` and the `date` its prices were checked. It is priced by the returned model, which is the one billed; when that differs from the requested model, both are on the record. A model missing from the table, an unknown returned model or any unknown usage count gives an unknown cost with a reason, never zero, and the budget counts the call's `estimatedCost` instead. The reasons are `no_price:<model>` (the model isn't in the table), `returned_model_unknown` and `usage_unknown:<counts>`, naming the unknown counts in the order input, output, cacheRead, cacheWrite. When several apply, unknown usage is given first, then the returned model, then the price: a send with no response has `usage_unknown:input,output,cacheRead,cacheWrite`. A call is priced from the table its `started` revision records, and code refuses any other. The table's cache-write price is that of the default 5-minute cache lifetime, so requests set no cache breakpoint or lifetime of their own. The table is pinned to its version by a test, as schemas are (§3.7): changing it, the date included, needs a new version.
- `costBasis: "unknown"` in DM §13.1 is `cost.state: "unknown"` here.

**Effort intervals.** An `open` revision is written when a prompt that waits for the developer is shown, and a `closed` revision with `leftAt` when it is answered (§2.13). `answer` and `review` on a terminal each time the whole step as one interval: its `open` revision is saved on its own as the first prompt is shown, and its `closed` revision, with the time measured, in the change that saves the decisions, or alone when the developer discards them or quits (§2.6, §2.7). A process killed in between, or one whose save fails, leaves it open, so resume closes it as interrupted and active effort is a lower bound, never a smaller known value (DM §13.2). A step driven by a file appends both revisions in one `HeldSession.change`, so they are saved together or not at all, the `closed` one with `leftAt` unknown, reason `file_input`; a crash can't leave it to be closed as interrupted. The two reasons are `interrupted` and `file_input`. Load accepts any non-empty reason, as before, so every saved session still loads; any reason other than `file_input` is read as `interrupted`. An interval still `open` when its session is resumed was interrupted: the process holding the lock closes it with `leftAt` unknown, reason `interrupted`. Read-only commands treat it as they treat calls (above).

**Active effort** is the sum of the closed intervals. When any interval has the reason `file_input`, it is `{ "state": "unknown", "reason": "file_input", "knownPartsSum": …, "fileInputIntervals": n, "interruptedIntervals": n, "inProgressIntervals": n }`: time spent outside the tool was not measured, and is never counted as zero. Otherwise, when any interval was interrupted, it is reported as `{ "state": "lower_bound", "value": …, "interruptedIntervals": n, "inProgressIntervals": 0 }`. A read-only command that finds an interval open in a session a live process holds reports it in progress: the effort is a lower bound with `inProgressIntervals` counting them, because more is being spent. This is the one exception to the rule for totals (§4.10.1): effort the developer certainly spent is a real lower bound, not an unknown. An `effort_correction` holds the developer's corrected total and reason; the session records both values, and the projection (§4.10.1) would report both (§2.13).

### 4.7 Atomic writes and the lock

**Writing.** Every change appends records in memory and writes the whole file:

1. Write any new `content/`, `inputs/` or `responses/` files first, each to a temporary file in the same directory, synced and renamed into place. A file that already exists is not rewritten.
2. Serialise `session.json` (§4.3) to `session.json.tmp-<random>` in the session directory, sync it, rename it over `session.json`, and sync the directory.
3. Only then report the change as saved.

A save that fails or is refused leaves the session as last saved, in memory as on disk: the change isn't kept to retry, and the developer is told it wasn't saved (§2.12). One change is saved at a time.

Before step 2, the save runs the load checks (§4.9) on the bytes it is about to write, and refuses to write a session that wouldn't load, or whose header names another session, leaving the saved one in place. New directories are created one level at a time, and each parent is synced after its new entry.

A crash therefore leaves either the old file or the new one, never a mix. Content files without a referring record may be left behind; they are harmless and are removed with the session. The random part of the temporary name comes from the storage adapter, not core.

**When to write.** After every record that matters for recovery: each `session_state`, each `model_call` revision, each `apply_attempt` revision, each developer action (answer, skip, decision, selection, edit, review, acknowledgement) and each effort revision. The developer never loses an answer to a crash.

**Lock.** A process that changes a session (every command of §2.2 but `status`, `inspect` and `export`) first creates `session.lock` exclusively, holding `{ pid, hostname, startedAt, productVersion, token }`, where `token` is random and checked before every write (§2.11, "The owner token"). The owner is written to a synced temporary file first, which a hard link puts in place: the link fails if a lock exists, as `O_CREAT | O_EXCL` would, and the lock never appears without its content. If the storage directory's file system refuses hard links, the process stops with a message naming the storage directory; there is no fallback to another way of locking. Only `start` creates the session directory; a process given a session ID with no directory says so and creates nothing. It removes the lock on exit, including on `SIGINT` and `SIGTERM`, but only while the lock still holds its token: a process whose lock was taken over leaves the new owner's lock in place.

- If the lock exists, the process exits without changes and names the process ID and host (§2.12).
- A lock is **stale** when its host is this machine and its process is not running, or, on another host, when its `startedAt` is more than 24 hours old (§2.11). On this machine the process check alone decides. A process that exists but may not be signalled (another user's) counts as running. The CLI says so and offers to take it over on a terminal, defaulting to no; it is removed only if it is unchanged since it was reported and still stale. The lock is first moved aside and the moved file checked, so a lock another process took meanwhile is put back, never deleted. No lock is ever removed without the developer's answer.
- A lock file that can't be read as a lock, such as one altered by hand, is held by an unknown owner. It isn't stale, so the developer removes it by hand; the message names its path. A lock that disappears before it can be read was just released, and the process tries again.
- On `SIGINT` or `SIGTERM` the process removes the lock and raises the signal again, so it still ends the way the signal asks.
- Read-only commands (`status`, `inspect`, `export`) take no lock. They read `session.json`, which atomic rename keeps whole.

As DM §11.2 says, the lock can't stop other editors from changing `CLAUDE.md`; apply's hash re-check does that.

### 4.8 Retained model exchanges

This implements §1.12, which covers responses as well as requests.

- With `retainModelInputs` on (default), the exact request body of every model call is stored as `inputs/sha256-<hex>.json` and referenced by `retainedInputRef` on the call and in its input manifest (§1.13). The exact response body is stored as `responses/sha256-<hex>.json`, referenced by `retainedResponseRef`.
- Requests are sent non-streaming, so the response has one body, and it is stored as the bytes received, before parsing (ADR 0003). The stored request is the body bytes sent.
- Only bodies are retained. Request and response headers, and so the API key and any other credential, are never stored in `inputs/`, in `responses/` or in `session.json`.
- Retained responses are for replay, and are copied into the export (§4.10). Nothing reads them to build records, the export's other files or the review: items that failed validation have their own records (§4.4.3). One exception, for display only: when a call fails with an HTTP error, the CLI reads that call's retained error body to show the API's error type and message (§2.12). It records nothing from it.
- The export (§4.10) copies the retained requests and responses byte for byte, without parsing them. Nothing in the export is built from them.
- `purge-inputs`, not in v0.1.0's CLI (§2.15), appends an `inputs_purged` record and saves it, and only then deletes `inputs/` and `responses/`, so a crash in between leaves a session that loads. Load then allows those references to point at missing files. `delete` removes the whole session directory.
- With retention off, both references are `null`, and replay needs the original files at their recorded hashes (§1.12). With it on, the request reference is always set; the response reference is `null` when there is no response body, as after a transport failure or an interruption.

### 4.9 Schema versions and load validation

**Versions.** `schemaVersion` is an integer, 2 since the records of v0.55. Any change to a record type, field or derived rule that an older reader would misread increases it.

- **Until v0.1.0 there are no migrations.** A session saved with an **older** format is refused: "This session was saved in session format 1 by version 0.0.3. This version reads only format 2, and doesn't convert older sessions before v0.1.0. Start a new session with `aea start`." Nothing is written, and the old session stays on disk until the developer deletes it. From v0.1.0 on, each format change needs a migration, specified with the change.
- A session saved with a **newer** format is refused too: "This session was saved in session format 3 by version 0.3.0. This CLI reads format 2. Update to 0.3.0 or later." (§2.12). If the file doesn't say which version wrote it, either message names "an unknown version" instead, and the newer-format one ends "Update to the latest version."

**Load checks**, in order. The first failure rejects the session with a message naming the check and the record, and the file is left untouched:

1. The file is UTF-8 JSON, and its `format` and `schemaVersion` are this reader's (above). A truncated file fails here.
2. The Zod schema for the whole file. Unknown fields are rejected, as in §3.3.
3. Envelope: record IDs unique; lineage IDs never used as record IDs; `seq` is 1, 2, 3… in file order; each lineage's revisions are numbered 1, 2, 3… in `seq` order, and so are the session's artifact revisions (DM §9.4); each revision after the first supersedes the latest earlier revision of its lineage that isn't `failed_validation`, and a `failed_validation` revision supersedes nothing; a revision changes only the fields its type may change (§4.4.1), compared as canonical JSON, and repeats the rest of the revision it supersedes; an `invalidated` recommendation revision changes only `status` and `invalidatedReason`, and `secretRuleId` exactly when the reason is `secret_match`. A `generation_config` revision with a budget reason changes only `budget` and `reason`; one with the reason `output_limit_raised` changes only `reservedOutputTokens`, `settingsHash` and `reason`, and raises at least one limit and lowers none.
4. References (§4.4.1): every record ID a record names belongs to a record of the right type with a lower `seq`; every lineage ID it names belongs to a lineage of the right type whose first revision has a lower `seq`. This covers every field in the references table, and a model call's `inputManifest.snapshotId`. A record that isn't `failed_validation` never refers to one that is. A model call's `retryOf` names a call with the same purpose whose `attempt` is one less. Every model call comes after the session's first `generation_config`, so it was sent under recorded settings. A recommendation revision's target block exists, with its hash, in the snapshot active when the revision that set the target was created: the earliest revision of the lineage from which every later revision that isn't `failed_validation` repeats the same `target`; failed revisions, which have no target, don't break the chain. An invalidation, which repeats the target, is therefore checked against that snapshot, not its own. A `secret_withheld`'s `itemId` names a finding, conflict or question lineage, or a decision. A recommendation revision that isn't `failed_validation` has each reference's supporting finding or decision in its own `support`, and each reference's `evidenceId` is one that an earlier revision of its supporting finding lists. A selection's `revisionId` names a revision of its `recommendationId`. An artifact revision's `original` is its snapshot's destination: `absent` when that is absent, otherwise its hash; it names each selected revision and each decision once; and its `decisionIds` are exactly the decision support of its selected revisions, once each, in the order of those revisions and then of their support. Its attribution is checked by check 9. An apply attempt's `artifactRevisionId` and `reviewId` name an artifact revision and a review of it.
5. Superseding: a record supersedes only records of its own type, each at most once; failed and immutable records are never superseded, except decisions and effort corrections by their own type; every effort correction after the first supersedes the current one, so at most one is current; a revision whose status isn't current (§4.4.1), such as a withdrawn finding, is never superseded.
6. Evidence: every accepted finding that isn't a gap has evidence; an `absence` finding's is one `absence_check`, and a `claim`'s are `lines` or `entry`. The schema (check 2) already enforces the count, so a finding without evidence fails there; this check covers the kinds.
7. Content: every `contentRef` exists and its bytes hash to its name; the destination's `hash` and its Guidance Block hashes match its bytes; each artifact revision's `proposedHash` matches its content. A call's `retainedInputRef` equals its input manifest's; with `retainModelInputs` off both references are `null`, and with it on `retainedInputRef` isn't. Every `retainedInputRef` and `retainedResponseRef` exists and matches, unless an `inputs_purged` record comes after the call: after its first revision for the request, after the revision that added it for the response. A file that is still there is checked either way.
8. State: at most one `session_state` has an outcome, and it is the last one; every `apply_attempt` names an `approved` review of its artifact revision whose `contentHash` equals the revision's `proposedHash`, and its `expectedOriginal` and `intendedHash` are the revision's `original` and `proposedHash`, as its `resultHash` is when set.
9. Assembly: each artifact revision is assembled again (DM §9.3) from its snapshot's destination bytes and its selected revisions, with targets resolved in that snapshot. Assembly must pass, and the result's content hash and attribution must equal the recorded `proposedHash` and `attribution`.

A session that passes is loaded as a list of typed records. On resume, which every command that changes a session does (§2.11), the process holding the lock then runs the interrupted-work rules, in this order: apply recovery (DM §11.2), interrupted model calls and effort intervals (§4.6), and a `session_state` with the reason `interrupted` and status `ready`, at the same stage, if the last state was `running`.

**Data notice.** `notices.json`, in the storage directory (§4.2), records each repository root whose data notice (§2.3) was confirmed, with the notice's version and the time. A changed notice text increases its version and is shown again. Two processes writing it at once can lose one confirmation; the cost is that the notice is shown once more. A missing or unreadable `notices.json` reads as no confirmations, at the same cost: the notice is shown again, and the next confirmation replaces the file.

### 4.10 Export

v0.1.0's export is the run export: the session as the live-run protocol exports it (M6, step 5), in the layout `pnpm live-rates` and `pnpm live-replay` read. One exporter, `src/core/export/run-export.ts`, serves `aea export` and `scripts/live-run.ts`. The projection mapped to the Evaluation Requirements (§4.10.1) is deferred past v0.1.0 (decided 18 December 2026): the session file holds every record it would draw on.

`aea export [--session <id>] --out <dir>` finds the session as every command does (§2.2), takes no lock (§4.7), needs no API key and sends nothing. It writes nothing in the session directory.

```text
session.json                  the session file, with the root replaced by the repository's name
<seq>-<call>.request.json     each retained request; <seq> is that of the call's `started` revision
<seq>-<call>.response.json    each retained response, when there is one
content/sha256-<hex>          every content file the records name
review.md                     the review document (§2.8), when there is one, the root in its header replaced by the name
manifest.json                 the calls and the settings, below
```

- **`--out`** is required. It must not exist, or must be an empty directory; anything else is refused, exit 3. It is refused when it is the session's repository root or inside it, compared by real paths as for storage (§4.2): only apply writes to a repository ([`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) §11). It is refused inside the storage directory too, so nothing is written among the sessions.
- **The manifest** has `repository` (the name), `commit` (the snapshot's, or `null`), `sessionId`, `productVersion` (the session header's), `generation` (each `generation_config` revision's `revision`, `requestedModel`, `effort`, `budget`, `questionBudget` and `expansion`) and `calls`. Each call, one per model-call lineage in record order, has its `seq`, `modelCallId`, `purpose`, `attempt`, `retryOf`, final `state`, file names and retained references; `versions`, with the fields `docs/V0.1.0_FREEZE.md` checks: `promptVersion`, `promptHash`, `schemaVersion`, `schemaHash`, `validatorVersion`, `detectorVersion`, `apiVersion` and `priceTable`; `requestedModel` and `returnedModel`; and once the call ended, its `error`, `counts` and `validationEvents`. Fixtures exported before v0.108 have the older `versions`, with prompt and schema as one "version hash" string each; the readers use only the file names and references.
- **It holds repository content.** The retained requests hold the excerpts that were sent, and the records hold quotes. The usage text and the command's output say so: share it only as the repository's owner would allow.
- **Checks before anything is written.** Every file is built in memory first. Then the secret scan (§1.7) runs over each file, and over each string value of a JSON file decoded, because JSON's escaped quotes and line breaks can hide a match (§1.7): a match refuses, exit 3, naming the file and the rule, never the text. Then the privacy check, below. Only then is `--out` created and written. A write that fails part way stops, exit 1, naming the directory, which may hold part of the export.
- **Deterministic.** The same session gives the same bytes. Nothing in the export comes from the clock.

**The privacy check.** Run on every file of an export, by `aea export` and by `scripts/live-run.ts`, which adds its own product directory. A hit writes nothing, names the file and the kind of value, never the value, and exits with 3.

| Kind | Value | Match |
|---|---|---|
| repository root | the session's root as recorded | path |
| storage directory | the resolved storage directory (§4.2) | path |
| home directory | the user's home directory | path |
| API key | the key variable's value, when set | exact |
| git email | `git config --get user.email`, run in the repository root when it exists, when set | exact |
| host name | the operating system's host name | name rule |
| user name | the operating system's user name | name rule |

Exact means the value's bytes, case included, anywhere in the file. A path matches exactly up to a path boundary: the character after it, if any, isn't an ASCII letter, digit, `_`, `.` or `-`, so `/Users/dev` doesn't match in `/Users/devon`. A path of one segment, such as a home of `/root`, isn't checked: it names nothing the user name doesn't, and `/root/.npm` is common in Dockerfiles. An empty value is skipped.

**The name rule.** A host or user name matches exactly, case included, and only standing alone: the characters on either side, if any, aren't ASCII letters, digits or `_`, so `dev` doesn't match in `devDependencies`. A name shorter than 5 characters, or one of the common account names `admin`, `build`, `docker`, `guest`, `runner`, `server`, `ubuntu`, `users`, `vagrant` and `worker`, matches only where it names someone: right after `/home/`, `/Users/`, `\Users\` or `~`; as the user of an address, `name@host`, when the character before it isn't a letter, digit, `_`, `.`, `/`, `+` or `-` and what follows `@` isn't a version (`v` and a digit, or a digit), so `actions/setup-node@v6` and `node@20` don't match; or right after `@`. A host name ending in `.local`, as macOS gives it, is also checked without that ending. Such a name is too likely to be an ordinary word in repository content, as `dev` is in `npm run dev`; what would identify the machine's user is a home path or an address. A host name of `localhost` isn't checked. The check is a guard against the local environment leaking, not a search for personal data: repository content can hold other people's names and addresses, which the export keeps.

#### 4.10.1 The evaluation projection (deferred past v0.1.0)

The design below was set before v0.1.0 and is kept for when the projection is built. It replaces nothing above.

`aea export <session-id> [--include-excerpts] [--include-inputs] [--out <dir>] [--json]` would write a directory. By default it is `sessions/<id>/exports/<timestamp>/`, in the storage directory, which is never inside the repository (§4.2). `--out` refuses any path inside the session's repository root.

```text
export.json            the record below
diff/final.diff        unified diff from the original to the final content, if any
files/original/CLAUDE.md          the destination as captured, if present
files/artifact-<n>/CLAUDE.md      each artifact revision's content
inputs/, responses/    only with --include-inputs
```

- `export.json` has `exportFormat: "ai-environment-architect/export"`, `exportVersion: 1`, the session's `schemaVersion`, `generatedAt` from the injected clock, and the options used.
- `contentState` is `applied` if the latest apply attempt succeeded, `approved` if there is a usable approval, `proposed` if there is an active artifact revision, and `none` otherwise. Every artifact revision in the export carries its own state too (DM §14).
- **Excerpts are off by default.** Without `--include-excerpts`, each evidence item keeps its path, file hash, line range and an `excerptHash`, which is enough to locate the evidence in the snapshot (Evaluation Requirements §3, "source identity"). The quotes in failed items and failed citations follow the same option: without it, each `quote` is replaced by its `quoteHash` (§4.4.3). The rest of a failed item's model-written text is always included. The original and artifact `CLAUDE.md` files are always included, except as stated below for text withheld for a secret match,: they are agent configuration, the product's input and output, not private source.
- The export is a projection: the same session, options and `generatedAt` give the same bytes.
- Before anything is written, the whole export passes the secret scan (§1.7), because it may leave the machine. A match stops the export and names the rule and file, never the text.
- **Text withheld for a secret match.** On every revision of a recommendation invalidated as `secret_match`, and of an item a `secret_withheld` record names, every text field the model or the developer wrote, such as `content`, `rationale`, a heading in `target`, a reference's `value`, or a question's `prompt`, `reason` and option labels, is replaced by `<field>Hash`, as `quoteHash` does for quotes. A `REF-001` or `REF-003` event detail naming a value of such an item names its hash instead. An artifact file, the final diff or an `--include-inputs` exchange holding that text is left out, with a note naming its hash and the rule. Applied before the scan above, so such a session can be exported.

**Mapping.** Each section of the Evaluation Requirements §4 is a top-level key of `export.json`:

| Key | Evaluation Requirements §4 | Contents, from records |
|---|---|---|
| `identity` | Identity | Session ID, `createdAt`, `completedAt`, `productVersion` (creating and last writing), `adapter`, `outputScope` |
| `inputs` | Inputs | Each snapshot: ID, `capturedAt`, `git` as recorded (unknown states with reasons), scope, exclusions, ignore rules, stability, file list with hashes; initial destination state and hash, with its Guidance Blocks; each `generation_config`; for each call, the requested and returned model, `apiVersion`, prompt, schema, validator and detector versions and hashes, budget, input manifest (§1.13) and alias table (§3.2.1) |
| `reasoningEvidence` | Reasoning evidence | Findings of every kind and status, failed and corrected ones included, with uncertainty, basis, coverage, `droppedCitations` and `failedCitations`; evidence references (excerpts only if included), each with its `correction` or `added` mark, `absence_check` evidence included; conflicts with every revision; content notices; questions with every revision and status, with `unreachedReason`; decisions including superseded ones and corrections; `failed_item` records; validation events and counts per call |
| `review` | Review | Every recommendation revision, with its status (`valid`, `failed_validation` with `rejectedBy`, `invalidated` with its reason), developer edits (`producedBy: developer_edit`); held-back entries and no-change reasons; selection history, `rejected` selections included; reviews |
| `outputs` | Outputs | The final diff, artifact revisions with state, applied file list (the destination path and its hash after apply, or empty), the final configuration hash, and the unresolved gaps, conflicts and questions (open, skipped, unreached) |
| `measurements` | Measurements | Elapsed time (created to completed, unknown while in progress); generation time, the sum of call durations; active effort with its method (`awaiting_user_intervals`), as a value, a lower bound, or unknown with the reason `file_input` (§4.6), and the correction; tokens and cost per call and in total, with `costBasis` and the price table's version and date |
| `outcome` | Outcome | `evaluationStatus` (below), the session `outcome` and `completeness` with its reasons and, for a skipped call 2, its `unsentPurpose`, final stage and status, apply attempts with every revision, and failure details from `error` fields |

The alias tables and input manifests are what make a failed item's `proposed` readable: its aliases, such as `F-3` or `T5-007`, resolve through its call's table.

**Outcome mapping.** The Evaluation Requirements ask for "completed, partial or failed". The session's outcome and completeness are kept separate (§4.4.2), and the export maps them to `evaluationStatus`, with `evaluationStatusReasons`:

| Session outcome | Completeness | `evaluationStatus` | `evaluationStatusReasons` |
|---|---|---|---|
| `applied` or `no_change` | `complete` | `completed` | none |
| `applied` or `no_change` | `incomplete` | `partial` | the completeness reasons |
| `failed` | either | `failed` | `failed`, then any completeness reasons |
| `cancelled` | either | `partial` | `cancelled`, then any completeness reasons |
| unset (in progress) | either | `partial` | `in_progress`, then any completeness reasons |

A `failed` session's failure details come from the `error` fields of its failed model calls and apply attempts, and are written so the developer can act on them (§2.12).

**Totals and unknowns.** A total is known only when every part is known. Otherwise it is unknown, with the reason naming the parts that are unknown, plus the sum of the known parts labelled `knownPartsSum`. Missing values are never zero, in any field. Active effort is the one exception, as a lower bound when intervals were interrupted; with a `file_input` interval it follows this rule (§4.6).

### 4.11 Verification

- Every record type round-trips: write, load, and derive the same current state; the bytes are identical when nothing changed, and keys are in bytewise order.
- An Evidence record `SUP-R01` added records `added: { rule: "SUP-R01" }` and saves and loads in format 2; one the model cited has no `added`.
- A session interrupted after any write (simulated by stopping before each rename) loads as either the previous or the next state, never a mix, and resume continues from it.
- Corrupted files are rejected with the check that failed: truncated JSON, an unknown field, a duplicate ID, a gap in `seq`, a revision that doesn't supersede the one before, a dangling record or lineage reference, a reference to a later record, a record superseded twice, a reference to a failed record, a missing or altered content file, a block hash that doesn't match, an outcome that isn't on the last state, an apply attempt without a matching approved review.
- An older and a newer `schemaVersion` are each refused with their message; nothing is written.
- A model call records `apiVersion` and its price table, a known cost has only the basis `estimated`, `generation_config` records `effort`, `unsentPurpose` is refused on any `stage_skipped` except the skipped call 2, and load check 3 refuses an `output_limit_raised` revision that changes anything but `reservedOutputTokens` and `settingsHash`, or lowers a limit.
- A session with a `secret_match` recommendation and a `secret_withheld` item exports with hashes in place of that text, and with the artifact file and exchange holding it left out and noted, and load check 4 rejects a `secret_withheld` naming anything else.
- Retained requests, retained responses and the session file never contain an authentication header or the API key, checked with a client given a sentinel key, on a successful call and on a failed one.
- Storage resolution: the override, then an absolute `XDG_DATA_HOME`, a relative one ignored, then the default; a storage directory inside the repository, by each route, is refused before anything is read or written.
- `notices.json` holds one confirmation per repository root, and a higher notice version shows the notice again.
- A second process can't open a locked session; a stale lock, by a dead process on this host or by age (over 24 hours) on another, is reported and removed only after confirmation; each lock records an owner token, and a holder whose token is gone writes nothing and doesn't remove the new owner's lock; the lock is removed on normal exit, `SIGINT` and `SIGTERM`.
- Current state: a withdrawn, replaced, corrected or earlier-snapshot finding is not current; a resolved conflict is current with status `resolved`; an invalidated recommendation has no current revision, and a failed revision leaves the earlier valid one current.
- Each `analyse_expansion` outcome creates exactly the records of §4.5, and `kept` creates none. A finding withdrawal and replacement, and a conflict resolution, create theirs.
- A developer correction removes the finding from aliases, later calls and support, and puts dependent recommendations in the affected set; superseding the correction restores it.
- Every item rejected at the item or cross-item stage becomes exactly one failed record holding its text as written and its rule IDs, with no evidence created; a schema failure creates none. No failed record is ever current, aliased, sent or used as support.
- Every accepted absence claim has one `absence_check` evidence record, and load rejects a non-gap finding without evidence.
- Load rejects a recommendation whose `support`, reference or attribution names a missing finding lineage, decision, evidence or recommendation revision.
- Load rejects a reference whose `evidenceId` exists but isn't one its supporting finding lists, and accepts one whose finding was withdrawn after the recommendation.
- A conflict with a corrected or earlier-snapshot member is not current; a question whose targets are all not current is not current and doesn't count towards `questions_unreached`.
- Completeness gives each reason in its case; `budget_reached` clears when the stopped call is later sent; an `applied` session can be `incomplete`.
- A `started` model call and an `open` effort interval are made `interrupted` only by the process holding the lock, never count as zero, and give an effort lower bound; read-only commands write nothing.
- The budget check counts an interrupted call's `estimatedCost`, and never reports it as cost.
- With retention on, request and response files are written and referenced; with it off, both references are `null`. After `purge-inputs`, the session still loads, and the export says the exchanges were purged.
- Derived state never reads a stored "current" field.
- Target resolution: a block with the same ID and hash; a unique hash under a different ID (re-anchored, nothing written); two blocks with the same hash, or none, giving a `target_changed` invalidation written before the next regeneration call, not sent, and named in its summary.
- A new decision with an empty affected set calls the model when it unblocks a held-back entry that was current before it, and makes no call otherwise.
- Regeneration (§3.3.6): the affected set for a superseded decision, a corrected finding, a finding of an earlier snapshot and a finding the decision's question or conflict covers; an affected set of 31 split into calls of 30 and 1; each action's records, `revisedBy` on every invalidation the call causes, and a `revise` that makes its recommendation pending again.
- Held-back entries: current while a blocker still blocks, deduplicated by topic and `blockedBy`, and no longer current after a refresh makes their blockers not current.
- Selections: an accepted and a rejected selection each stop counting when a new revision supersedes theirs, and an invalidated recommendation has no current selection; load rejects a selection whose revision belongs to another recommendation. Two accepted selections that a refresh re-anchors into exclusion, or that a hand-edited file holds, load and are reported as a clash; rejecting one clears it. Selecting, and deriving clashes, refuse destination bytes that don't match the active snapshot.
- Load check 4 accepts a `target_changed` invalidation and an invalidation of a re-anchored target, and rejects a first revision whose target isn't in its snapshot.
- Artifact revisions and reviews: load rejects artifact revisions numbered out of order, an `original` that isn't the snapshot's destination, a selected revision or decision named twice, `decisionIds` other than the selected revisions' decision support, content that doesn't match `proposedHash`, and, by assembling again, content or attribution other than what the selected revisions assemble to. The active artifact revision stops being active when its snapshot, selections or decisions change; an approval is usable only as the latest review of the active revision, and never transfers to a new one, even with identical bytes.
- Apply recovery: a `started` attempt whose destination holds the original is recorded `failed` with `interrupted_before_write`, and the retry is a new attempt under the same approval, after the freshness checks.
- Load rejects an apply attempt whose `expectedOriginal`, `intendedHash` or `resultHash` isn't its artifact revision's, or whose review is of another artifact revision.
- A failed regeneration action invalidates its recommendation as `not_reconsidered`, and a failed developer edit keeps its validation events.
- Proposing with an accepted revision whose support is no longer current, after a regeneration that failed schema validation, creates nothing and names the revision; once it is rejected, proposing continues.
- The run export (§4.10): it writes the files of the layout, `review.md` only when there is one; the manifest's versions are each call's recorded ones; it is the same bytes twice; `--out` that exists and isn't empty, or is inside the repository, is refused with nothing written; a seeded secret is refused, naming the file and the rule; it needs no key and leaves the session directory unchanged. The kutt round 2 fixtures export again to the same `session.json` and exchanges.
- The privacy check: a hit for each kind of value refuses with the file and the kind, never the value; a short or common name hits only in a home path, an address or after `@`, never in a package version such as `setup-node@v6`, a longer one only standing alone; a path only up to a path boundary, never a path of one segment; a host name also without `.local`; `localhost` and empty values are never checked; a secret hidden by JSON's escapes is found; the recorded live runs pass with a container's values, user `node` and home `/root`. `--out` inside the storage directory is refused, and a failed write exits with 1.
- The evaluation projection (§4.10.1, deferred): each section contains its records, alias tables, input manifests and returned models included; `contentState` is right in the proposed, approved, applied and no-change cases; `evaluationStatus` follows every row of the outcome mapping; excerpts, failed items' quotes and exchanges appear only with their options; hashes match the session; unknown totals carry reasons; a seeded secret stops the export; `--out` inside the repository is refused.
- Nothing in `src/core/session/` or `src/core/export/` reads the clock, randomness or the filesystem directly.

### 4.12 Open points for this section

- **`cancelled`.** No command produces the outcome `cancelled`: "Save and quit" leaves a session in progress, and `delete` removes it. v0.1.0 has no `cancel` command (§2.15).
- **Performance of whole-file writes** (measured in M7 slice 5, settled for v0.1.0). Every write rewrites `session.json`. On the three recorded live sessions, a save, serialised and written as storage does it with both syncs, took a median of 12–15 ms and at most 19 ms at the 95th percentile, for files of 241–619 KB and 107–154 records; apply adds a handful of records. Whole-file writes stay. A repository whose snapshot alone runs to many megabytes may still need snapshots in their own content-addressed files.
- **Repository identity.** A root path identifies a repository only on one machine, and not after a move. Enough for the first slice.
