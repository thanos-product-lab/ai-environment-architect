# Live runs

This is the log of every real run of the tool on a public repository, and what I changed after each one. It's for anyone who wants to see how well the tool works today, with the numbers behind it. There have been five runs: ofetch, kutt and claude-code-action, then kutt twice more, once to test new prompts and once for the demo. The main reason findings get rejected is that they name code their cited lines don't contain (`SUP-001`): on kutt that went from 26% to 21%, against a target of 10%, and I stopped tuning there by a rule I set before the last round. For the results, start with [Round 2 result](#round-2-result) and the [demo run](#ses_93aa35d7-e735-4b2a-afb8-eecbd6d769da--2026-12-19--kutt--demo-run-v011).

The rates of each manual live run (M6 live-run protocol in `docs/MILESTONES.md`), appended by
`pnpm live-rates` from the run's saved session. The numbers are never edited by hand: fill in
only the Console fields.

## ses_dd088742-387c-4d19-9a1b-a905eff40db9 · 2026-11-27 · ofetch

- Commit: `1dbc37fd1ceab832fc7c90cad81b1091c95ba563`
- Model: `claude-opus-5-5`, effort `medium`
- Call 2: sent
- Budget: not reached
- Expansion round: 3 requests, 3 executed

### Sends

| Seq | Call | Attempt | State | Error | Proposed | Accepted | Corrected | Relabelled | Rejected | Input | Output | Cache read | Cache write | Cost |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 18 | analyse | 1 | completed |  | 33 | 21 | 0 | 3 | 12 | 32375 | 6234 | 0 | 0 | $0.2542 |
| 73 | analyse_expansion | 1 | completed |  | 4 | 2 | 0 | 0 | 2 | 39094 | 1644 | 0 | 0 | $0.1893 |
| 82 | generate_questions | 1 | completed |  | 7 | 7 | 0 | 0 | 0 | 6789 | 1310 | 0 | 0 | $0.0534 |
| 99 | recommend | 1 | completed |  | 7 | 4 | 0 | 0 | 3 | 9566 | 4459 | 0 | 0 | $0.1274 |

### By call

| Call | Sends | Retries | Schema failures | Refusals | Truncated | Truncation rate | Corrected citations |
|---|---|---|---|---|---|---|---|
| analyse | 1 | 0 | 0 | 0 | 0 | 0.0% | 0 of 42 |
| analyse_expansion | 1 | 0 | 0 | 0 | 0 | 0.0% | 0 of 8 |
| generate_questions | 1 | 0 | 0 | 0 | 0 | 0.0% |  |
| recommend | 1 | 0 | 0 | 0 | 0 | 0.0% |  |

### Rejections and corrections by rule

| Call | Rule | Rejected | Corrected | Relabelled |
|---|---|---|---|---|
| analyse | CONF-001 | 1 | 0 | 0 |
| analyse | GAP-002 | 0 | 0 | 3 |
| analyse | SUP-001 | 8 | 0 | 0 |
| analyse | SUP-003 | 3 | 0 | 0 |
| analyse_expansion | SUP-001 | 2 | 0 | 0 |
| recommend | REF-001 | 3 | 0 | 0 |

### Cost

- Estimated before each send, summed: $1.5513
- Priced from reported usage, summed: $0.6242
- Tokens reported, summed: 101471
- Console spend limit: 20 USD, set on 27 Nov 2026
- Console spend for this run: 0.62 USD

### Across saved runs

- Call 2 ran in 1 of 1 saved sessions where it is known whether it was needed.

### Observations

Changed after this run (IMPL v0.70, `validate/0.19.0`): the detector, `references/1.3.0`, finds an inline code span naming a snapshot file or directory as a path, and `.ts` or `*.ts` as an identifier, so `r1`–`r3` now pass `REF-001`; and `REF-003` accepts a command a current decision states in inline code, as `stated_by_developer`.

Calibration candidates, to weigh once all three development repositories have run. No prompt or word list is changed for them yet.

- **`SUP-001`, tokens beyond the cited lines (prompt).** All 10 `SUP-001` rejections in calls 1–2 are findings whose statement names inline code that no cited excerpt holds. Most of it is in a cited file, outside the cited lines: for example `f9`'s `pnpm lint` and `pnpm build`, cited only for the matrix and the `vitest` line, and `f15`'s `src/types.ts` and `createFetch` beyond its three citations. The fix is probably in the prompt: cite every line a code token comes from, or leave the token out.
- **`SUP-003`, "only" in single-file facts.** `f1` ("ESM-only", "publishes only `dist`"), `f5` ("type-only imports") and `f6` ("type-checks only `src` and `test`") were rejected as universal claims from code. `f1` and `f6` state what one cited file says, which a single excerpt can establish; `f5`'s only match, and one of `f1`'s, is a hyphenated compound, not a quantifier. Candidates: exempting a claim scoped to the one file it cites, and not matching "only" inside a hyphenated compound.
- **The lost `ufo` conflict (absence within a file).** `c1`, README's `ufo` against the local URL helpers, failed `CONF-001` because its member `f18` failed `SUP-001`: "`ufo` is not listed in `package.json`" names a token that, being absent, no excerpt can hold. An absence within one file has no form that passes today; an absence claim covers only whole paths (IMPL §1.11). The README/code mismatch never reached a question.
- **A withdrawal kept when its replacement failed.** Call 2 withdrew `F-21`, the gap that `.editorconfig` wasn't read, with the reason that a new finding records its settings; that finding, call 2's `f1`, failed `SUP-001`. The withdrawal stood alone, so the session lost the gap and gained nothing. The model used `withdraw`, not `replace`, so the revision rules couldn't tie the two together. Candidates: a prompt line to use `replace` when a new finding takes a withdrawn one's place, or a rule that refuses a withdrawal whose reason names a rejected item.
- **Snapshot names that are also other names (`references/1.3.0`).** Kept failing closed on purpose: a span naming a snapshot entry is a path even when it means something else. `.git`, listed as excluded, fails `REF-001` undeclared and `REF-004` declared. Count how often this rejects real recommendations. Since IMPL v0.71, a name that is also a command known fact's, such as ofetch's `test` directory and `test` script, passes either way.
- **The decision route isn't in the prompt yet.** D-3, "Run `pnpm tsc --noEmit`", now qualifies under `REF-003`, but `recommend` 1.0.0 still says a reference's `support` is an `F` alias, and this run made no recommendation from D-3. D-2 states `pnpm automd` in plain text, so it wouldn't qualify.

## Prompt versions for the next runs

`recommend` 1.0.1 adds one thing to 1.0.0: a command reference may name a `D` alias when that decision's statement contains the command in inline code (`REF-003`, IMPL v0.70). `recommend` 1.0.2 adds to 1.0.1 that the command must be in the decision's statement, not its exceptions; 1.0.1 was released but never sent. `regenerate_recommendations` 1.0.1 adds the same route to 1.0.0, worded as in `recommend` 1.0.2. Those runs used the analyse and question prompts at 1.0.0. The ofetch run above used `recommend` 1.0.0 and `regenerate_recommendations` 1.0.0; the kutt and claude-code-action runs use `recommend` 1.0.2 and `regenerate_recommendations` 1.0.1, so their recommendation rates aren't directly comparable with ofetch's on that point.

Caveat for those runs:

- Neither prompt says the decision must be current. Only current decisions are sent with a `D` alias, so this shouldn't arise; count a `REF-003` or alias rejection on the decision route if it does.

## ses_4c7e4dc7-0c9d-4e7e-addd-0a67d94bad8a · 2026-12-01 · kutt

- Commit: `279b491b53bbd01fbae70f603222526962772061`
- Model: `claude-opus-5-5`, effort `medium`
- Call 2: sent
- Budget: not reached
- Expansion round: 2 requests, 2 executed

### Sends

| Seq | Call | Attempt | State | Error | Proposed | Accepted | Corrected | Relabelled | Rejected | Input | Output | Cache read | Cache write | Cost |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 14 | analyse | 1 | completed |  | 33 | 19 | 0 | 2 | 14 | 79200 | 7606 | 0 | 0 | $0.4689 |
| 68 | analyse_expansion | 1 | completed |  | 9 | 7 | 0 | 0 | 2 | 91382 | 3868 | 0 | 0 | $0.4429 |
| 85 | generate_questions | 1 | completed |  | 8 | 8 | 0 | 0 | 0 | 8978 | 1587 | 0 | 0 | $0.0677 |
| 103 | recommend | 1 | completed |  | 10 | 7 | 0 | 0 | 3 | 12095 | 4773 | 0 | 0 | $0.1438 |
| 116 | regenerate_recommendations | 1 | failed | request: http_400 | unknown (no_response) | 0 | 0 | 0 | unknown (no_response) | unknown (no_response) | unknown (no_response) | unknown (no_response) | unknown (no_response) | unknown (usage_unknown:input,output,cacheRead,cacheWrite) |
| 119 | regenerate_recommendations | 1 | completed |  | 1 | 1 | 0 | 0 | 0 | 13582 | 692 | 0 | 0 | $0.0682 |

### By call

| Call | Sends | Retries | Schema failures | Refusals | Truncated | Truncation rate | Corrected citations |
|---|---|---|---|---|---|---|---|
| analyse | 1 | 0 | 0 | 0 | 0 | 0.0% | 1 of 48 |
| analyse_expansion | 1 | 0 | 0 | 0 | 0 | 0.0% | 0 of 10 |
| generate_questions | 1 | 0 | 0 | 0 | 0 | 0.0% |  |
| recommend | 1 | 0 | 0 | 0 | 0 | 0.0% |  |
| regenerate_recommendations | 2 | 0 | 0 | 0 | 0 | 0.0% |  |

### Rejections and corrections by rule

| Call | Rule | Rejected | Corrected | Relabelled |
|---|---|---|---|---|
| analyse | CIT-R01 | 0 | 1 | 0 |
| analyse | GAP-002 | 0 | 0 | 2 |
| analyse | SUP-001 | 12 | 0 | 0 |
| analyse | SUP-003 | 1 | 0 | 0 |
| analyse | SUP-004 | 1 | 0 | 0 |
| analyse_expansion | SUP-001 | 2 | 0 | 0 |
| recommend | REC-006 | 1 | 0 | 0 |
| recommend | REF-001 | 1 | 0 | 0 |
| recommend | REF-003 | 1 | 0 | 0 |

### Cost

- Estimated before each send, summed: $2.7184
- Priced from reported usage, summed: $1.1915 + 1 unknown
- Tokens reported, summed: 223763 + 4 unknown
- Console spend limit: 20 USD, set on 01 Dec 2026
- Console spend for this run: 1.19 USD

### Across saved runs

- Call 2 ran in 2 of 2 saved sessions where it is known whether it was needed.

### Observations

Changed after this run:

- **Call 5 never reached the model.** The API refused `regenerate_recommendations` 1.1.0 with an HTTP 400, "The compiled grammar is too large". Schema 1.2.0 has no unions: each action and each target is one object, and `REGEN-003` and `REGEN-004` check the combinations after parsing (IMPL v0.74, `validate/0.21.0`). Prompt `regenerate_recommendations` 1.0.2 says which fields each target takes. A test now holds every call schema to `recommend` 1.1.0's 6 union alternatives, a heuristic: 1.1.0 counted 14, 1.2.0 counts 4.
- **Aliases in rationale.** `R-1`'s rationale named `D-2`, the decision the correction superseded, but call 5's `D-2` was another decision. Aliases in rationale and reason text are now stored as the IDs they name and sent as each call's aliases; this run's `R-1` would be sent as `[decision: superseded] sets how changes are verified` (IMPL v0.77–v0.78, `validate/0.23.0`).
- **Support line.** `R-1`'s only support was the superseded decision, so its `support:` line was left out. It is now `support: (none current; superseded)` (IMPL v0.76).
- **Q-3 was left open.** Its answer was `null`, which left it open, so call 4 saw it as `[open]` and it couldn't block a held-back topic. A `null` answer is now a skip; the regenerate phase also skips a question still open with a `null` answer, so a second call 5 on this session sees Q-3 as `[skipped]`.
- **Rejection details.** Replayed with named details (IMPL v0.75): `r1` failed `REF-003` on `npm start`, declared with `F-10`, the README and Dockerfile finding, whose only command evidence is a Dockerfile excerpt, so code. `npm start` is a runner form of `F-2`, the `start` script fact, but `F-2` isn't in `r1`'s support. `r2` failed `REF-001` on `Node.js`, which bare text reads as a file name with a known extension.

Observations, for calibration once all three repositories have run. No calibration item is changed for them yet.

- **The decision route worked.** `r7` was accepted with both commands marked `stated_by_developer`.
- **`SUP-001`.** It rejected 14 of 42 findings across calls 1–2 (ofetch: 10 of 37), the same pattern each time.
- **`SUP-003`.** `f11`'s "every 30_000 ms" is a period, not a quantifier. All 4 `SUP-003` rejections across both runs look false.
- **`SUP-004`.** `f13` cites README text that says "use `npm` to install them", but no directive language was found, so it looks like a gap in the word list.
- **Absence within a file, second case.** `f20`, "`users.handler.js` throws `CustomError` but doesn't import it", failed `SUP-001`. It may be a real bug in kutt.
- **`CIT-R01` then `SUP-001`.** `CIT-R01` corrected `f3`'s range, but `SUP-001` rejected `f3` anyway.
- **Withdraw, not replace.** Expansion withdrew `F-16` and added a new gap rather than using `replace`, the same pattern as ofetch. This time both survived.
- **Caching.** Analyse sent 79k input tokens and expansion 91k, mostly the same prefix. Estimates ran about 2.1 times the actual cost.
- **`REF-001` on plain-text `Node.js`.** `r2` was rejected because bare text read `Node.js` as a path: a word ending in a known extension. Candidate: a plain-text token is a path only if it contains `/` or exactly names a snapshot entry.
- **A command cited with the wrong finding.** `r1` cited `F-10` for `npm start` instead of `F-2`, the `start` script fact. Rejecting it was correct; count how often this recurs.
- **Q-3's status.** Q-3 was `[open]` for recommend, and will be `[skipped]` for the regenerate re-run, since a `null` answer now records a skip.
- **C-1 was never resolved.** Calls 4 and 5 were sent `C-1 [unresolved]` although D-1 answered Q-1, whose `resolves` named it, because nothing ever resolved a conflict in a real run: `resolveConflict` was only called in tests. F-13 and F-14, C-1's members, were therefore unusable as support. Fixed in IMPL v0.82, where resolution is derived from the decisions; this run's recommend rates reflect the old behaviour.

## ses_fa6c4629-466a-4829-af36-65c6ee074510 · 2026-12-05 · claude-code-action

- Commit: `1d6de8cb0c237e7c15e9e1bdf973826ebae490cc`
- Model: `claude-opus-5-5`, effort `medium`
- Call 2: sent
- Budget: not reached
- Expansion round: 2 requests, 2 executed

### Sends

| Seq | Call | Attempt | State | Error | Proposed | Accepted | Corrected | Relabelled | Rejected | Input | Output | Cache read | Cache write | Cost |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 39 | analyse | 1 | completed |  | 37 | 23 | 0 | 4 | 14 | 131008 | 11013 | 0 | 0 | $0.7443 |
| 100 | analyse_expansion | 1 | completed |  | 8 | 6 | 0 | 0 | 2 | 140622 | 2901 | 0 | 0 | $0.6205 |
| 120 | generate_questions | 1 | completed |  | 8 | 8 | 0 | 0 | 0 | 14110 | 2114 | 0 | 0 | $0.0987 |
| 139 | recommend | 1 | completed |  | 10 | 9 | 0 | 0 | 1 | 17322 | 5827 | 0 | 0 | $0.1858 |
| 152 | regenerate_recommendations | 1 | completed |  | 1 | 1 | 0 | 0 | 0 | 18787 | 248 | 0 | 0 | $0.0801 |

### By call

| Call | Sends | Retries | Schema failures | Refusals | Truncated | Truncation rate | Corrected citations |
|---|---|---|---|---|---|---|---|
| analyse | 1 | 0 | 0 | 0 | 0 | 0.0% | 0 of 44 |
| analyse_expansion | 1 | 0 | 0 | 0 | 0 | 0.0% | 0 of 15 |
| generate_questions | 1 | 0 | 0 | 0 | 0 | 0.0% |  |
| recommend | 1 | 0 | 0 | 0 | 0 | 0.0% |  |
| regenerate_recommendations | 1 | 0 | 0 | 0 | 0 | 0.0% |  |

### Rejections and corrections by rule

| Call | Rule | Rejected | Corrected | Relabelled |
|---|---|---|---|---|
| analyse | CONF-001 | 1 | 0 | 0 |
| analyse | GAP-002 | 0 | 0 | 4 |
| analyse | SUP-001 | 12 | 0 | 0 |
| analyse | SUP-004 | 1 | 0 | 0 |
| analyse_expansion | REV-001 | 1 | 0 | 0 |
| analyse_expansion | SUP-003 | 1 | 0 | 0 |
| recommend | REF-001 | 1 | 0 | 0 |

### Cost

- Estimated before each send, summed: $2.8074
- Priced from reported usage, summed: $1.7295
- Tokens reported, summed: 343952
- Console spend limit: 20 USD, set on 01 Dec 2026
- Console spend for this run: 1.75 USD

### Across saved runs

- Call 2 ran in 3 of 3 saved sessions where it is known whether it was needed.

### Observations

Worked as intended:

- **Derived conflict resolution, live.** Call 4 was sent `C-1 [resolved · D-1]` next to `Q-1 [answered · D-1]` (IMPL v0.82).
- **A "no" decision.** D-4, which made pinning `ANTHROPIC_MODEL` a local choice rather than a rule, produced no guidance. The topics blocked by the skipped Q-3 and the unreached Q-6, Q-7 and Q-8 were held back, one each.
- **Regenerate.** Correcting D-3 (`type` over `interface`) to "preference only" sent only `r1` for reconsideration, as `R-1`, and call 5 returned `drop`. Call 5 numbers the decisions afresh, so there the correcting decision is D-4 and Q-5's is D-3. All four held-back topics are still current after it.
- **`REV-001` kept the egress gap.** The expansion's `replace` of the gap that `.github/egress-firewall.yaml`'s header wasn't read was refused because its replacement, `f2`, failed `SUP-003`, so the gap was kept. On ofetch, a `withdraw` lost a gap in the same situation.

Calibration candidates, now that all three development repositories have run. No calibration item is changed for them yet. They are split by how a change to them can be measured (IMPL §3.8.1). A validator change (a rule, a word list or the reference detector) can be replayed offline on all three runs with `pnpm live-replay`. A prompt change alters what the model writes, so only a live run can measure it.

Validator (replayable):

- **`SUP-003` on a quoted "only".** Expansion `f2` was rejected for "only" as a universal claim from code, but "only" is inside its own cited quote from `.github/egress-firewall.yaml` ("Add a host only when a workflow step needs it…"). A clear false positive. It also kept the egress gap, so Q-2 asked about a header the tool had already read. With ofetch's three and kutt's one, all five `SUP-003` rejections across the three runs look false.
- **`SUP-004`, "keep".** `f3` cites "Keep such commands self-contained…" from `docs/security.md`, but "keep" isn't recognised as directive. Second case, after kutt's "use".
- **`REF-001` on `claude-execution-output.json`.** An inline-code file name with an extension, no `/`, and not a snapshot entry, so it was taken as an undeclared path. This cost `r4`, the only recommendation from the resolved conflict. Same family as kutt's `Node.js`, but in inline code rather than plain text. Any fix has to keep a mistyped real path failing. Call 4 replays through the calls 3–5 replay.
- **Partial duplication.** `r5` repeats the three check commands B-3 already lists, adding where they come from in `CONTRIBUTING.md` and CI. No rule compares a recommendation with the destination's existing blocks: `DUP-004` drops only a recommendation identical to another one. A new rule would replay. A prompt line against restating a block would need a live run.
- **From the earlier runs.** An absence within one file has no form that passes (ofetch's `ufo`, kutt's `f20`). A rule refusing a withdrawal whose reason names a rejected item would have kept ofetch's `.editorconfig` gap.

Prompt (needs a live run):

- **`SUP-001`.** It rejected 12 of the 45 items proposed in calls 1–2, all of them call 1 findings. Across the three repositories: 10 of 37, 14 of 42 and 12 of 45, 36 of 124, about 29%. These counts, like the earlier entries', are of every proposed item (findings, gaps, absence claims, conflicts, expansion requests and revisions), not of findings alone. The pattern is the one ofetch's entry describes: inline code that the cited lines don't hold. The fix is probably in the prompt. Relaxing the rule would replay, but it would accept claims the cited lines don't support.
- **`SUP-001` cost a conflict again.** `c2`, the root `CLAUDE.md` saying integration tests live in another repository against `base-action/CLAUDE.md` and CI running them here, failed `CONF-001` because its member `f20` failed `SUP-001`. `f20` names `ci-all.yml` and `./base-action`, which no quote holds. That contradiction with existing guidance was the natural target for a `revise`. Second lost conflict, after ofetch's `ufo`. That one was an absence within a file, so it is in the validator list.
- **Additions instead of revisions.** On an existing `CLAUDE.md`, all five accepted recommendations are additions; so was the rejected `r4`. `r2` states the egress rules in a new paragraph after B-31, although its rationale says B-28's "Follow that file's header" is what's lacking. Prompt candidate: prefer `revise` when new guidance elaborates or corrects an existing block.
- **From the earlier runs.** `withdraw` used instead of `replace` (ofetch and kutt). A command cited with the wrong finding (kutt's `r1`).

Other:

- **Cost.** Analyse (131k input tokens) and expansion (141k) were $1.36 of the $1.73 priced. The case for caching is strongest here. Caching is a setting whose effect only a live run shows. Estimates ran about 1.6 times the actual cost.
- **Console spend.** The Console showed 1.82 USD, 0.09 above the priced $1.7295. Its per-day view shows that this includes the kutt regenerate re-run's 0.07, so this run's spend is recorded as 1.75.

## Calibration round 1 · validator only

Validator changes only, each measured by replaying the three runs above (`pnpm live-replay`, IMPL §3.8.1). No prompt or schema changes. The targets were fixed before anything was measured.

### Targets

1. **`SUP-001` rejects under 10% of the items proposed in calls 1–2 across the three runs.** That means at most 12 of 124. It is now 36 of 124, about 29%: ofetch 10 of 37, kutt 14 of 42, claude-code-action 12 of 45.
2. **No `SUP-003` or `SUP-004` false positives remain in the fixtures.** Every current rejection by either rule looks false:
   - `SUP-003`: ofetch `f1` ("ESM-only", "publishes only `dist`"), `f5` ("type-only") and `f6` ("type-checks only `src` and `test`"); kutt `f11` ("every 30_000 ms"); claude-code-action expansion `f2` ("only" inside its quote).
   - `SUP-004`: kutt `f13` ("use `npm` to install them"); claude-code-action `f3` ("Keep such commands self-contained").
3. **No item that was correctly rejected becomes accepted.** Every item a change newly accepts is listed with its statement and cited lines, and is checked by hand before the next change.

### Changes

One change at a time, each in its own commit with its own validator version, and with its replay report over all three runs.

#### Change 1 · `SUP-003` compounds, periods and quoted phrases (`validate/0.25.0`)

IMPL §3.2.3 (v0.84). A quantifier no longer counts when it is inside a hyphenated compound, when it is *every* followed by a number and a unit of time, or when it is quoted from a cited excerpt together with its neighbouring words.

Replay of calls 1–5 of the three runs: `SUP-003` rejections went from 5 to 2, and `REV-001` from 1 to 0. Nothing else changed. Newly accepted items, to check by hand:

- **claude-code-action, call 2, `f2`:** "The header of `.github/egress-firewall.yaml` says to add a host only when a workflow step needs it, to name it in full with no `*`, and to say what uses it. The file sets `mode: enforce`." It cites `E-2` lines 1–4 ("Add a host only when a workflow step needs it, name it in full (no '*'), and say what uses it.") and `E-2` line 4 ("mode: enforce").
- **claude-code-action, call 2, `revisions/2`:** "The header of .github/egress-firewall.yaml was read." This replaces `F-34` with `f2`, and it was rejected only because `f2` was.
- **kutt, call 1, `f11`:** "Cron jobs in `server/cron.js` (deleting expired links every 30_000 ms) are loaded when `NODE_APP_INSTANCE` is 0, to avoid running them in each cluster instance." It cites `T5-003` lines 20–25 ("if (env.NODE_APP_INSTANCE === 0) {") and `T5-017` lines 4–7 ("query.link.batchRemove(…)"). It wasn't sent to call 2, and replay doesn't simulate that.
- **ofetch, call 1, `f5`:** "`tsconfig.json` enables `strict`, `verbatimModuleSyntax` and `isolatedDeclarations`; the cited source files use `import type` for type-only imports and annotate exported functions and constants with explicit types." It cites `T3-004` lines 10–15, `T5-002` lines 13–15, `T5-007` line 13 and `T5-005` lines 11–19. It wasn't sent to call 2.

Still rejected, outside this change: ofetch `f1` ("publishes only `dist`") and `f6` ("type-checks only `src` and `test`"). In both, *only* is a free word, and the config excerpt it restates (`"files"` and `"include"`) states the restriction. They count against target 2.

Checked by hand: items 1–4 accepted. `f5` was accepted although its claim about `import type` holds for only one of its cited files (see the observation under change 1b). It had been rejected for the compound "type-only", not for its support.

#### Change 1b · `SUP-003` reads a cited list (`validate/0.26.0`)

IMPL §3.2.3 (v0.85). *Only* no longer counts when it is directly followed by inline-code tokens, joined by commas, *and* or *or*, that name every element of one JSON array or YAML flow sequence in a cited excerpt, in any order.

Replay of calls 1–5 of the three runs: `SUP-003` rejections went from 2 to 0. Nothing else changed. Newly accepted items, to check by hand:

- **ofetch, call 1, `f1`:** "The package is an ESM-only library (`"type": "module"`) that publishes only `dist`, with `exports`, `main` and `types` pointing at `./dist/index.mjs` and `./dist/index.d.mts`." It cites `T3-001` lines 7–14 of `package.json`, which hold `"files": [ "dist" ],`. It wasn't sent to call 2.
- **ofetch, call 1, `f6`:** "`tsconfig.json` type-checks only `src` and `test` with `noEmit`; `examples` is outside it, and `examples/type-safety.ts` uses `// @ts-ignore` on its `ofetch` import." It cites `T3-004` lines 18–20 (`"noEmit": true`, `"include": ["src", "test"]`) and `T5-017` lines 1–2 (`// @ts-ignore`, `import { ofetch } from "ofetch";`). It wasn't sent to call 2.

The spec review tightened the rule before measuring, and the replay result didn't change:
- lists are read only from cited `.json`, `.jsonc`, `.yaml` and `.yml` files, so `config[key]` and Markdown link text don't count;
- a run of two or more tokens needs *and* or *or* before its last token;
- a marker character written in the statement is read as a space, so it can't shift which token is compared.

Target 2 for `SUP-003`: no rejection is left.

Checked by hand: `f1` and `f6` accepted.

#### Change 1c · `SUP-003` block sequences, and only a key's or the root's list (`validate/0.27.0`)

IMPL §3.2.3 (v0.86).
- 1b already required a flow list to lie inside one citation's lines, both brackets included, because each citation's excerpt is exactly its own lines. 1c states this and tests it with a multi-line array cited by its first line only.
- A YAML block sequence of scalars under one key, or at the file's root, now counts. Its end has to be visible, so that every item is known: either a line ending it is cited, or the citation runs to the file's last line.
- A list counts only if it is a key's direct value or the document's root list, so a list nested in another list doesn't.
- So that "runs only on `develop`" passes, *on* may come between *only* and its list. The list holds only *on*. The spec review showed that *to* would let "pushes only to `main`" pass on a `pull_request` branch list.
- The spec review also tightened the rule:
  - a key line's colon has nothing after it but a comment;
  - a quoted item with its own quote mark inside isn't a scalar;
  - a key line inside a block scalar whose opening line is cited isn't a key.
- **Known gap (IMPL §3.9):** a block scalar opened above the cited lines can't be seen, so YAML-like lines inside it may be read as a list.

Replay of calls 1–5 of the three runs: no outcome changed.

**Observation (support, not `SUP-003`).** ofetch `f5` says "the cited source files use `import type`", but only `src/fetch.ts` shows it. `src/index.ts` and `src/utils.ts` show the explicit annotations. A claim spread across several citations is checked against all of them together, never file by file. No rule checks that each cited file supports the part of the claim it is cited for.

#### Change 2 · `SUP-004` reads *keep* and *use … to* (`validate/0.28.0`)

IMPL §3.2.3 (v0.87). A documentation or guidance excerpt now gives a prescriptive finding its directive when it holds *keep*, or *use* with *to* within three words, as an imperative at the start of a clause.
- A clause starts at a line's start (after any list marker, heading mark or quote mark), or after `.`, `!`, `?`, `,`, `:` or `;`.
- The spec review counted descriptive lines in the three repositories that any *use … to* on a line would have matched: roughly double the directive lines in ofetch and kutt, and 47 more in claude-code-action. Examples are "We use Redis to cache sessions" and "Please use [kutt.to](…)". The rule was narrowed before measuring. Both target lines still match. These are `SUP-004`'s own words. The shared directive list is unchanged, because it is also rendered into the prompts and used by `REC-007`, and this round changes no prompt.

Replay of calls 1–5 of the three runs: `SUP-004` rejections went from 2 to 0. Nothing else changed, the recommend calls' `REC-007` events included. Newly accepted items, to check by hand:

- **claude-code-action, call 1, `f3`** (prescriptive): "Commands in base-branch `.claude/settings.json` hooks should be self-contained: invoke the tool directly with a pinned version and pass configuration on the command line, rather than `bun run format`, because package scripts resolve through PR-supplied files." It cites `T2-009` line 58: "Keep such commands self-contained: invoke the tool directly with a pinned version and pass its configuration on the command line". It wasn't sent to call 2.
- **kutt, call 1, `f13`** (prescriptive): "`pg-native` and `sqlite3` DB clients are not installed by default and must be installed with `npm` before use; the default client is `better-sqlite3`." It cites `T2-001` line 112: "are not installed by default, use `npm` to install them before use". It wasn't sent to call 2.

Target 2: no `SUP-003` or `SUP-004` rejection is left in the three runs.

Checked by hand: `f3` and `f13` accepted. `f3`'s reason ("package scripts resolve through PR-supplied files") is on its cited line 58 of `docs/security.md`. `f13`'s "the default client is `better-sqlite3`" is on its cited line 112, in the Default column of the `DB_CLIENT` row.

#### Change 3 · inline-code file names outside the snapshot (`references/1.4.0`, `validate/0.29.0`)

IMPL §3.4 (v0.88). An inline code span with no `/`, path-like only as a known file, is an identifier when it names no snapshot entry and is more than one edit from every snapshot name and every name's last segment. `REF-005` then checks it against the support, instead of `REF-001` requiring it to be declared. A near miss stays a path and still fails. For example, `pakage.json` next to `package.json`, or `execution-file.js` next to `base-action/src/execution-file.ts`. It changes what is accepted, so the validator version increases too.

Replay of calls 1–5 of the three runs: no outcome changed. Expected: claude-code-action recommend `r4` newly accepted. Actual: `r4` is still rejected by `REF-001`, with a different detail.
- Under 1.3.0 the undeclared path was `claude-execution-output.json`. Under 1.4.0 that span is an identifier, so the detail names the next undeclared path, `/tmp/claude-execution-output.json`, from "The `/tmp/claude-execution-output.json` location stated in `base-action/CLAUDE.md` is out of date."
- That span holds a `/`, so it is a path under every detector version. The 1.3.0 detail named only the first undeclared path.
- Accepting `r4` would need another rule, such as an absolute path outside the repository being an identifier. It isn't part of this change.

Four detector fixtures changed deliberately: `tsconfig.json`, `pytest.ini`, `GNUmakefile`, `Dockerfile`, `LICENSE`, the lockfiles and `.eslintrc.json` are identifiers where the fixture snapshot lacks them. A recommendation that names such a file in inline code now needs it in a supporting excerpt (`REF-005`), not a declared path that `REF-002` would reject as unlisted.

Known misses, recorded in IMPL §3.9:
- A file the repository doesn't have, such as `CONTRIBUTING.md`, passes when a supporting excerpt mentions it. The detector can't tell it from a run-time file.
- The rule is for inline code only. The same name in plain text is still a path.

#### Change 4 · `SUP-R01`, the anchoring correction (`validate/0.30.0`)

IMPL §3.2.3 (v0.89), DM §6.2 (v0.38). New rule `SUP-R01`, recorded like `CIT-R01`. Before `SUP-001` rejects, each token it would reject is looked for in the sent lines of the items the finding cites. When every such token occurs there exactly once, code adds a citation of each token's line and records the citations before and after. A token that occurs more than once, or nowhere in the cited items, is rejected by `SUP-001` as before. The added citation's Evidence shows the token to the developer at review. The corrected-citation rate still counts `CIT-R01` only.

Replay of calls 1–5 of the three runs: `SUP-001` rejections went from 36 to 32, and 4 findings are corrected. Nothing else changed. Corrected findings, to check item by item. For each: the statement, the token that was missing, and the line `SUP-R01` added.

1. **claude-code-action, call 1, `f15`:** "`check_workflow_hardening.py` is meant to run from the repository root and needs PyYAML or the `yq` command to parse YAML."
   - Cites `T5-003` lines 2–4 ("Run from the repository root.") and lines 38–51 ("Add a step that runs 'pip install pyyaml' before this check.").
   - Missing token: `check_workflow_hardening.py`.
   - Adds `T5-003` line 137: `"EXEMPT_FROM_AUTO_MODE (.github/scripts/check_workflow_hardening.py), and a job listed "`, a message string inside the script that names its own path.
2. **kutt, call 1, `f3`:** "HTML responses in the cited handlers set htmx headers such as `HX-Trigger` (e.g. `reloadMainTable`), `HX-Reswap` and `HX-Redirect`; `static/scripts/main.js` listens for these custom events on the client."
   - Cites `T5-025` lines 362–363 (corrected by `CIT-R01` from 360–362), `T5-004` line 239 and `T5-025` lines 576–578.
   - Missing token: `HX-Reswap`.
   - Adds `T5-025` line 361: `res.setHeader("HX-Reswap", "outerHTML");`.
3. **kutt, call 1, `f23`:** "Authentication uses passport strategies in `server/passport.js`: JWT from the `token` cookie, local email/password (unless `DISALLOW_LOGIN_FORM`), API key via `x-api-key` header, and optional OIDC."
   - Cites `T5-020` lines 11–14 and 58–61, and `T5-022` lines 84–90.
   - Missing token: `DISALLOW_LOGIN_FORM`.
   - Adds `T5-020` line 33: `if (!env.DISALLOW_LOGIN_FORM) {`.
4. **ofetch, call 1, `f16`:** "The `params` fetch option is marked `@deprecated use query instead.` in `src/types.ts`, and `resolveFetchOptions` merges `params` and `query` together."
   - Cites `T5-006` lines 31–34 and `T5-007` lines 101–110.
   - Missing token: `resolveFetchOptions`.
   - Adds `T5-007` line 85: `export function resolveFetchOptions<`.

None of the four was sent to call 2.

**What is left of `SUP-001`.** 32 rejections remain, so target 1 isn't met. Grouped by why the correction didn't apply (an approximate count over inline-code tokens):
- in 22, a token occurs nowhere in the items the finding cites;
- in 8, a token occurs more than once there;
- in 2, both.

A rule that only adds citations can't reach these. The model names things it didn't cite, which is the prompt candidate listed above.

### Round 1 totals against the targets, as of change 4

These are superseded by the totals at the end of the round.

Replay of calls 1–5 of the three runs under `validate/0.30.0` and `references/1.4.0`.

| Target | Before | After | Met |
|---|---|---|---|
| 1. `SUP-001` rejects under 10% of the 124 items proposed in calls 1–2 | 36 (29%) | 32 (26%) | No |
| 2. No `SUP-003` or `SUP-004` false positive left | 5 and 2 | 0 and 0 | Yes |
| 3. No correctly rejected item accepted | — | 8 newly accepted, plus 4 corrected, each checked by hand | To be confirmed by the check of change 4 |

The 8 newly accepted items are these.
- **Change 1:** claude-code-action `f2` and `revisions/2`, kutt `f11`, ofetch `f5`.
- **Change 1b:** ofetch `f1` and `f6`.
- **Change 2:** claude-code-action `f3`, kutt `f13`.

Change 3 accepted nothing. Its expected item, claude-code-action recommend `r4`, is still rejected by `REF-001`, now on `/tmp/claude-execution-output.json`.

#### Change 4 review

You accepted kutt `f3`, kutt `f23` and ofetch `f16`. You didn't accept claude-code-action `f15`'s correction: its added line was a message string that only happens to contain the script's path. Change 4b replaces that correction.

#### Change 4b · `SUP-001` accepts a cited item's name (`validate/0.31.0`)

IMPL §3.2.3 (v0.90). A statement token equal to the path or file name of an item the finding cites counts as present. The match is exact, with no normalisation. It runs before `SUP-R01`.

Expected replay: `f15` passes with no added citation, and nothing else changes.

Actual replay: `SUP-001` rejections went from 32 to 29 and `CONF-001` from 2 to 1, and `SUP-R01` corrections from 4 to 3 (`f15` no longer needs one). Four more items than expected are accepted. In each, every token that was missing is the file name of an item the finding cites, so the rule applies as written. Newly accepted items, to check by hand:

1. **claude-code-action, call 1, `f15`:** "`check_workflow_hardening.py` is meant to run from the repository root and needs PyYAML or the `yq` command to parse YAML."
   - Cites `T5-003` (`.github/scripts/check_workflow_hardening.py`) lines 2–4 ("Run from the repository root.") and lines 38–51 ("Add a step that runs 'pip install pyyaml' before this check.").
   - Now anchored by the cited file's own name. No citation is added.
2. **claude-code-action, call 1, `f4`** (not expected): "The cited Claude-calling workflows (`claude-review.yml`, `issue-triage.yml`, `test-base-action.yml`) run on `ubuntu-24.04-firewall` and pass `--permission-mode auto` in `claude_args`."
   - Cites `T3-010` (`.github/workflows/claude-review.yml`) lines 11–13 ("runs-on: ubuntu-24.04-firewall"), `T3-012` (`.github/workflows/issue-triage.yml`) line 41 ("'--model claude-opus-5 --permission-mode auto") and `T3-016` (`.github/workflows/test-base-action.yml`) lines 33–41 ("name: Test with inline prompt").
   - All three workflow names are cited files.
   - Note: the claim is spread across the citations. Each quote shows only part of it, the same kind of issue as `f5`'s, which support doesn't check file by file.
3. **claude-code-action, call 1, `f20`** (not expected): "`base-action/CLAUDE.md` lists integration tests and full workflow tests in `.github/workflows/test-base-action.yml`, which runs `./base-action` against the Claude API and is called from `ci-all.yml`."
   - Cites `T1-003` (`base-action/CLAUDE.md`) lines 50–52 ("Full workflow tests in `.github/workflows/test-base-action.yml`") and `T3-008` (`.github/workflows/ci-all.yml`) lines 22–23 ("uses: ./.github/workflows/test-base-action.yml").
   - `ci-all.yml` was the only missing token, and it is the cited `T3-008`'s file name.
4. **claude-code-action, call 1, `c2`** (not expected, follows from `f20`): "Root `CLAUDE.md` says integration testing happens elsewhere and this repo has unit tests, while `base-action/CLAUDE.md` and CI describe integration/workflow tests run from this repo."
   - Its members are `f19` and `f20`. It was rejected only because `f20` had failed (`CONF-001`).
5. **kutt, call 1, `f2`** (not expected): "In the cited handlers, a single handler serves both htmx HTML and JSON API clients: `req.isHTML` (set from the Accept header in `locals.handler.js`) selects `res.render` of a partial, otherwise a JSON response is sent."
   - Cites `T5-026` (`server/handlers/locals.handler.js`) lines 5–9 ("req.isHTML = accepts === \"html\";"), `T5-023` lines 18–27 ("res.render(\"partials/settings/domain/table\", {") and `T5-004` lines 4–7.
   - `locals.handler.js` was the only missing token.

None of the five was sent to call 2.

#### Change 4b and 3b review

You accepted claude-code-action `f15`, `c2` and recommend `r4`, and kutt `f2`.

You accepted `f4`, which is logged with ofetch `f5` as a claim spread across several citations (IMPL §3.9).

`f20` has an unsupported clause. Its cited lines are these.
- `base-action/CLAUDE.md` lines 50–52: "Unit tests for configuration logic", "Integration tests for prompt preparation", "Full workflow tests in `.github/workflows/test-base-action.yml`".
- `.github/workflows/ci-all.yml` lines 22–23: "test-base-action:", "uses: ./.github/workflows/test-base-action.yml".

Neither shows that `test-base-action.yml` runs `./base-action` against the Claude API. That is true of the workflow, but it wasn't cited. `./base-action` passed `SUP-001` as a listed path (the `base-action` directory), and "against the Claude API" is prose, which support doesn't check. `c2` stays accepted: the clause plays no part in its contradiction. Logged as an open point (IMPL §3.9) and in round 2's list.

#### Change 4c · added citations are marked

DM §6.2 (v0.39), IMPL v0.91. An Evidence record that `SUP-R01` created records `added: { rule: "SUP-R01" }`. It is always one line and never has a `correction`. The field is optional, so the session format stays 2, as in v0.70: every saved session still loads, and only a reader older than v0.91 refuses a session holding the field. The review and the export aren't built yet, so showing "added by code" is in the spec (IMPL §2.5 `e`, §4.10) for when they are. The validator is unchanged, so the replay is unchanged.

#### Change 4d · `SUP-003` and `SUP-004` judge only the model's citations (`validate/0.32.0`)

IMPL §3.2.3 (v0.92). An added citation still anchors a token for `SUP-001` and holds numbers for `SUP-002`. It can't supply directive language for `SUP-004`, or a quoted phrase, a cited list or a basis for `SUP-003`. Replay of the three runs: unchanged. None of the three corrected findings depended on its added line for `SUP-003` or `SUP-004`.

#### Change 3b · outside paths are identifiers (`references/1.5.0`, `validate/0.33.0`)

IMPL §3.4 (v0.93). An inline code span starting with `/` or `~/`, after trimming, is an outside path. It is an identifier, never checked against the snapshot, and `REF-005` accepts it only where a supporting excerpt or decision holds it as written. In bare text such a path stays a path.

Expected replay: claude-code-action recommend `r4` accepted. Actual replay: as expected. `REF-001` rejections in the recommend calls went from 2 to 1, and nothing else changed. Newly accepted, to check by hand:

1. **claude-code-action, recommend (seq 139), `r4`:** "The base action writes its execution log, `claude-execution-output.json`, under `RUNNER_TEMP` (see `base-action/src/execution-file.ts`), and returns no path when `RUNNER_TEMP` is unset. The `/tmp/claude-execution-output.json` location stated in `base-action/CLAUDE.md` is out of date."
   - `claude-execution-output.json` has been an identifier since 1.4.0.
   - `/tmp/claude-execution-output.json` is now an outside path. `REF-005` finds it in F-22's excerpt.

One synthetic fixture changed meaning. `/src/a.ts` used to be an unlisted path that `REF-001`/`REF-002` rejected. It is now an outside path that `REF-005` rejects unless support holds `/src/a.ts` as written. It still fails closed.

#### Change 5 · not made

The plan was for revisions to refuse a withdrawal whose replacement failed (ofetch `F-21`). It was skipped. Call 2's withdrawal reason for `F-21` names `E-2`, not `f1`, the finding that failed. A `withdraw` also has no replacement field, so nothing in the response ties the two together. Tying them by the gap's paths would be a guess. A rule refusing a withdrawal whose reason names a failed item wouldn't change this one case. `F-21` moves to round 2 as a prompt item.

### Round 1 final totals against the targets

Replay of calls 1–5 of the three runs under `validate/0.33.0` and `references/1.5.0`.

| Target | Before | After | Met |
|---|---|---|---|
| 1. `SUP-001` rejects under 10% of the 124 items proposed in calls 1–2 (at most 12) | 36 (29%) | 29 (23%) | No |
| 2. No `SUP-003` or `SUP-004` false positives | 5 and 2 | 0 and 0 | Yes |
| 3. No correctly rejected item becomes accepted | — | 17 items now accepted, each listed for a hand check | Met: all 17 checked. `f20` has an unsupported clause, logged for round 2 |

The 17 items now accepted:
- **Change 1:** claude-code-action `f2` and `revisions/2`, kutt `f11`, ofetch `f5`. All checked.
- **Change 1b:** ofetch `f1` and `f6`. Checked.
- **Change 2:** claude-code-action `f3`, kutt `f13`. Checked.
- **Change 4 (`SUP-R01`):** kutt `f3` and `f23`, ofetch `f16`, each with one added citation. Checked.
- **Change 4b:** claude-code-action `f15` (expected), `f4`, `f20` and `c2`, and kutt `f2`. Checked; `f4` is a spread claim and `f20` has an unsupported clause.
- **Change 3b:** claude-code-action recommend `r4` (expected). Checked.

The 29 `SUP-001` rejections left, by why `SUP-R01` didn't apply (approximate, inline-code tokens only):
- in 19, a token appears nowhere in the cited items;
- in 9, a token appears more than once there;
- in 1, both.

The model names things it didn't cite. That is round 2's first item.

## Round 2 · prompts only

Round 2 makes new prompt versions, then does one live re-run of each of the three repositories through the CLI. Target 1 carries over: `SUP-001` rejects at most 10% of proposed items. Targets 2 and 3 still hold.

**Stopping rule, set before the runs (16 December 2026).** There is one round. If `SUP-001` still rejects more than 10% of the items proposed in calls 1–2 across the three re-runs, the rate and its causes are recorded as a known limitation in the README, and the prompts are not revised again before v0.1.0.

Prompt items:
1. **`SUP-001` tokens beyond the cited lines.** A statement names only what its quotes hold, or the cited file's own path or name. Otherwise it must cite the line that holds the token. This covers 29 of 124 items, mainly call 1 findings.
2. **`replace` rather than `withdraw`.** Use `replace` when a new finding takes a withdrawn record's place, so `REV-001` keeps the original if the new one fails. This affects ofetch `F-21` (the `.editorconfig` gap was lost while `f1` failed) and kutt.
3. **Prefer `revise`.** When new guidance elaborates or corrects an existing block, revise it rather than add a new paragraph. In claude-code-action, all five accepted recommendations were additions, and `r2` added the egress rules after B-31 though its rationale names B-28.
4. **Cite the script fact for a command.** A command's reference names the known fact for that script, not a finding that mentions it. kutt `r1` cited `F-10` for `npm start` instead of `F-2`.

Released for items 1 and 2: `analyse` 1.0.1 and `analyse_expansion` 1.0.1 (IMPL v0.106): statement tokens in the cited lines unless they are paths in the tree, a file named by citing it, and `replace` rather than `withdraw` in call 2. Released for items 3 and 4: `recommend` 1.0.3 and `regenerate_recommendations` 1.0.3 (IMPL v0.106): `revise` a block that new guidance elaborates or corrects, keeping what still holds; a command's reference supported by its known command fact; and, under `validate/0.34.0`, a `revise` may keep its block's tokens out of `references`. Round 2's runs use these and `analyse` 1.0.1 and `analyse_expansion` 1.0.1; `generate_questions` stays at 1.0.0.

When reading round 2's rates: `REV-002` rejections may come from `analyse_expansion` 1.0.1's `replace` example, "a gap the new content fills". Call 2's input doesn't show which gaps code produced, and `REV-002` refuses to revise those. The new finding still stands.

Caching, deferred past v0.1.0: analyse and expansion send mostly the same context: 79k and 91k input tokens in kutt, 131k and 141k in claude-code-action. But a cache covers a request's prefix in order, tools, then the system prompt, then the messages, and our requests send no tools, so that context comes after the two calls' different system prompts. Covering it means restructuring every prompt (IMPL §3.9). Estimates ran 1.6 to 2.1 times the actual cost.

The `effort` comparison is deferred past v0.1.0 too; `medium` stays the default.

Console: the claude-code-action discrepancy is resolved. The Console showed 1.82 USD against a priced 1.73. Its per-day view showed that this included the kutt regenerate re-run's 0.07, so the run is recorded as 1.75 USD (see that run's observations).

### Round 2 result

Decided on 17 December 2026: round 2 stops after kutt. claude-code-action and ofetch are not re-run.

- **It ran on kutt only** (`ses_9cb95aa2`). `SUP-001` rejected 10 of the 48 items proposed in calls 1–2 (21%). The round 1 kutt run had 14 of 42 as recorded, and 11 of 42 (26%) under the round 1 validator changes.
- **The stopping rule applied early.** To meet the 10% target across three runs, the other two would together need about 3 rejections or fewer in about 80 items. In round 1, under the validator changes (replay of calls 1–2 under `validate/0.34.0`), they had 18 of 82: ofetch 9 of 37 and claude-code-action 9 of 45. That needs a sixfold drop, where round 2's prompts took kutt from 26% to 21%, so no re-run could change the outcome.
- **Target 1 not met.** 21% on kutt, against at most 10%.
- **Target 2 not met on new statements.** kutt analyse `f6` and `f21`, and expansion `f6`, look like false `SUP-003` rejections (see the run's observations).
- **Target 3 unaffected.** Round 2 changed no validator.
- **Items 2 and 4 worked on kutt.** Item 3 is untested, because kutt has no `CLAUDE.md`. Item 1 lowered the rate but didn't meet the target.
- **No further prompt or validator changes before v0.1.0.** The `SUP-001` rate and its causes, and the `SUP-003` false positives, go to the README as known limitations.

## Round 2 runbook

One repository per run, kutt in the examples. For ofetch or claude-code-action, change `REPO` and `PIN` to their row in [`DEVELOPMENT_REPOSITORIES.md`](DEVELOPMENT_REPOSITORIES.md). Type every block in the same terminal, which starts in the product repository. Before the first run, set the live-run workspace's spend limit in the Claude Console and note the amount and date here (M6 protocol, step 2).

### 1. Build the product, and copy the repository at its pin

```sh
cd ~/dev/ai-environment-architect
git status --short                       # prints nothing
corepack pnpm install --frozen-lockfile
corepack pnpm build
grep -A5 RELEASED_PROMPTS src/core/run/prompt-template.ts   # round 2's versions: analyse 1.0.1, recommend 1.0.3

REPO=kutt
PIN=279b491b53bbd01fbae70f603222526962772061
RUN=~/aea-scratch/$REPO-round2
test ! -e "$RUN" && mkdir -p ~/aea-scratch && cp -R ~/dev/dev-repos/$REPO "$RUN"
git -C "$RUN" checkout --quiet --detach $PIN
git -C "$RUN" rev-parse HEAD             # prints $PIN
git -C "$RUN" status --porcelain         # prints nothing
```

`cp -R` copies the checkout and its `.git` folder, so git commands in `$RUN` touch only the copy; the real checkout and its `.git` are only read. If `test ! -e` fails, an earlier copy is still there: remove it with `rm -rf "$RUN"` first.

### 2. The key, for this terminal only

```sh
read -rs ANTHROPIC_API_KEY && export ANTHROPIC_API_KEY   # paste the key, then Enter; nothing echoes
```

`read -s` keeps the key out of the screen and the shell history. When the session's last model call is done (after step 3), remove it:

```sh
unset ANTHROPIC_API_KEY
```

### 3. The session, with `aea` run from the product repository

```sh
aea() { node ~/dev/ai-environment-architect/dist/cli/main.js "$@"; }

aea start "$RUN" --max-cost-usd 5        # confirm the data notice; note the session ID it prints
SES=ses_…                                # that ID

aea continue --session $SES              # analysis: calls 1–3
aea answer --session $SES                # the questions, on the terminal
aea recommend --session $SES             # call 4
aea review --session $SES                # a or r for each; prints the proposed file's hash

# To run call 5 as well: correct an answer, regenerate, and review again.
aea answer --session $SES --correct 1
aea recommend --session $SES             # call 5
aea review --session $SES

aea apply --session $SES --approve sha256:…   # the hash the last review printed
aea status --session $SES                # cost and effort, at any point
```

The product repository isn't inside `$RUN`, so every command names the session with `--session`. Answer on the terminal, not from a file: a file-driven step records its effort as unknown (IMPL §2.13). `apply` writes `CLAUDE.md` into `$RUN` only. Then `unset ANTHROPIC_API_KEY`.

### 4. Export, rates and replay

The session lives in `~/.local/share/ai-environment-architect/sessions/$SES/` (or under `$XDG_DATA_HOME` or `$AI_ENVIRONMENT_ARCHITECT_HOME` when set): `session.json`, the retained requests and responses, the content files and the review document. Export it into the live-run layout, which needs no key and sends nothing:

```sh
corepack pnpm live-run export --repo $REPO --root "$RUN" --run $SES
corepack pnpm live-rates test/fixtures/live/$REPO/$SES
corepack pnpm live-replay test/fixtures/live/$REPO/$SES
```

The export goes to `test/fixtures/live/$REPO/$SES/`. A CLI session has no `setup.json`: each call records its own versions and settings. The export writes an empty `answers.json`, which a CLI run doesn't use. `live-replay` should print `outcome changes: none` for every call, since the run was recorded under the current validator.

### 5. Into this file

`pnpm live-rates` appends the run's section at the end of this file, after this runbook, under its ID, date and repository, with the Console fields empty. Then:

1. Fill in the Console spend for the live-run workspace and compare it with the estimate (M6 protocol, step 7).
2. Under Observations, for each round 2 item: the `SUP-001` rate of the items proposed in calls 1–2, whether call 2 used `replace` where a finding took a record's place (and any `REV-002`), whether a recommendation revised a block where it elaborated one, and each command reference's support.
3. Commit the run, then remove the copy:

```sh
git add test/fixtures/live/$REPO/$SES docs/LIVE_RUNS.md
git commit -m "add the round 2 $REPO run (M8)"
rm -rf "$RUN"
```

After all three runs, total `SUP-001` across them against target 1 and the stopping rule above. Adding the runs to the replay contract test (`test/live-replay.test.ts`) is a separate change.

## ses_9cb95aa2-b69c-423d-a846-20b7a535208b · 2026-12-17 · kutt-round2

- Commit: `279b491b53bbd01fbae70f603222526962772061`
- Model: `claude-opus-5-5`, effort `medium`
- Call 2: sent
- Budget: not reached
- Expansion round: 3 requests, 3 executed

### Sends

| Seq | Call | Attempt | State | Error | Proposed | Accepted | Corrected | Relabelled | Rejected | Input | Output | Cache read | Cache write | Cost |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 15 | analyse | 1 | completed |  | 37 | 25 | 0 | 2 | 12 | 79241 | 8106 | 0 | 0 | $0.4791 |
| 79 | analyse_expansion | 1 | completed |  | 11 | 8 | 0 | 0 | 3 | 92786 | 3351 | 0 | 0 | $0.4382 |
| 94 | generate_questions | 1 | completed |  | 7 | 7 | 0 | 0 | 0 | 10071 | 1268 | 0 | 0 | $0.0656 |
| 117 | recommend | 1 | failed | request: http_400 | unknown (no_response) | 0 | 0 | 0 | unknown (no_response) | unknown (no_response) | unknown (no_response) | unknown (no_response) | unknown (no_response) | unknown (usage_unknown:input,output,cacheRead,cacheWrite) |
| 121 | recommend | 1 | completed |  | 10 | 7 | 0 | 0 | 3 | 13233 | 4963 | 0 | 0 | $0.1522 |

### By call

| Call | Sends | Retries | Schema failures | Refusals | Truncated | Truncation rate | Corrected citations |
|---|---|---|---|---|---|---|---|
| analyse | 1 | 0 | 0 | 0 | 0 | 0.0% | 0 of 48 |
| analyse_expansion | 1 | 0 | 0 | 0 | 0 | 0.0% | 0 of 7 |
| generate_questions | 1 | 0 | 0 | 0 | 0 | 0.0% |  |
| recommend | 2 | 0 | 0 | 0 | 0 | 0.0% |  |

### Rejections and corrections by rule

| Call | Rule | Rejected | Corrected | Relabelled |
|---|---|---|---|---|
| analyse | GAP-002 | 0 | 0 | 2 |
| analyse | SUP-001 | 8 | 0 | 0 |
| analyse | SUP-002 | 1 | 0 | 0 |
| analyse | SUP-003 | 3 | 0 | 0 |
| analyse_expansion | SUP-001 | 2 | 0 | 0 |
| analyse_expansion | SUP-003 | 1 | 0 | 0 |
| recommend | REF-001 | 1 | 0 | 0 |
| recommend | REF-004 | 1 | 0 | 0 |
| recommend | REF-005 | 1 | 0 | 0 |

### Cost

- Estimated before each send, summed: $2.3441
- Priced from reported usage, summed: $1.1351 + 1 unknown
- Tokens reported, summed: 213019 + 4 unknown
- Console spend limit: 20 USD, set on 01 Dec 2026
- Console spend for this run: 1.14 USD

### Across saved runs

- Call 2 ran in 4 of 4 saved sessions where it is known whether it was needed.

### Observations

Round 2 items:

- **Item 1, `SUP-001`: 10 of 48 items proposed in calls 1–2 (21%)**, against 14 of 42 (33%) in round 1. The cause has shifted. Checked against the sent excerpts:
  - 3 name a token beyond the cited lines of a cited file. `f17`'s `ban` is on line 105, and it cites 116–118. `f24`'s `parseQuery` is outside 78–83. `f25`'s `express-validator` is on line 2, and it cites 20–23.
  - 7 write inline code that no file holds as written: placeholders, globs or paths the model put together. These are call 1 `f3` `<KEY>_FILE`, `f11` `Accept: text/html`, `f13` `redis.remove.*`, `f19` `docs/api/static` and `f23` `@types/*`, and call 2 `f3` `custom/views` and `f4` `custom/css` and `custom/images`. In the README, under `/custom`, they are bold **css**, **images** and **views**, and the tree has only `custom/.gitkeep`.
  Rejecting the second group is correct: inline code should be literal. Prompt candidate: never write a paraphrase, placeholder or glob as inline code.
- **Item 2, `replace`: worked.** Call 2 replaced `F-22`, the gap that the Contributing section wasn't sent, with `f1`, the Contributing finding. It also replaced `C-1` with `c1`, adding `.example.env` as a third member. Both were accepted. No `REV-002`.
- **Item 3, `revise`: not applicable.** kutt has no `CLAUDE.md`.
- **Item 4, command support: worked.** Each of `r1`'s five commands names its own script fact (`F-1` to `F-5`). `r2`'s `npm run dev` names `F-1`, and its `npx knex migrate:latest` names `D-2` (the decision route). Round 1's `r1` had cited `F-10` for `npm start`.

Other:

- **`SUP-003`: 4 rejections, 3 of them apparently false.** Round 1's changes cleared every case in the old runs, but these are new statements.
  - Call 1 `f6`: "for migrations only" restates the comment "this configuration is for migrations only". The quoted-phrase rule needs a word on each side, and *only* ends the comment.
  - Call 1 `f21`: "`JWT_SECRET` has only a `devDefault`" restates one cited line that holds the whole definition.
  - Call 2 `f6`: "when none is given" uses *none* as a pronoun, not a quantifier.
  - Call 1 `f14`: "run only when `NODE_APP_INSTANCE === 0`". One `if` doesn't show that nothing else starts the jobs, so this rejection looks correct. Round 1's version said "are loaded when", without *only*.
  Target 2 is not met on new statements. Decide after all three runs: one more validator change, or a known limitation.
- **`SUP-002`, correct.** `f10` says "often", a word the prompt forbids.
- **The unimported `CustomError` in `users.handler.js`, third time.** `f17` is supported apart from `ban`. Lines 1–6 are the whole import block (the whole file was sent) with no `CustomError`, and line 117 throws one. It is probably a real bug in kutt: banning a user that doesn't exist would throw a `ReferenceError`. Cites the imports and the use, so an absence within a file nearly passes now.
- **Recommend lost 3 of 10:**
  - `r5`, `REF-005`, correct. Its content names `OIDC_POMPT`, which only `F-8` holds, and `F-8` isn't in its support.
  - `r6`, `REF-004`, correct under the rule. `server/views` is in `F-11`'s statement and in the tree, but not in its evidence, which holds `__dirname, "views"`. The rules don't match: analyse 1.0.1 lets a statement name a tree path its excerpt doesn't hold, but a reference needs the path in the evidence. Validator candidate: a tree path in the supporting finding's accepted statement satisfies `REF-004`.
  - `r7`, `REF-001`, false: plain-text "Node.js" read as a path. This is the second time on kutt (round 1's `r2`). The candidate from round 1 still applies: a plain-text token is a path only if it contains `/` or exactly names a snapshot entry.
- **Applied.** Four sections, 908 bytes, in the scratch copy. Q-4 was skipped and Q-6 and Q-7 were unreached, so each blocked topic was held back.
- **Cost.** $1.14 priced, against a $2.34 estimate (2.1×). The first call 4 send failed on "credit balance too low". The CLI showed only `http_400` (CLI bug list).

## ses_93aa35d7-e735-4b2a-afb8-eecbd6d769da · 2026-12-19 · kutt · demo run (v0.1.1)

- Commit: `279b491b53bbd01fbae70f603222526962772061`
- Model: `claude-opus-5-5`, effort `medium`
- Call 2: sent
- Budget: not reached
- Expansion round: 2 requests, 2 executed

### Sends

| Seq | Call | Attempt | State | Error | Proposed | Accepted | Corrected | Relabelled | Rejected | Input | Output | Cache read | Cache write | Cost |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 15 | analyse | 1 | completed |  | 35 | 26 | 1 | 2 | 9 | 79241 | 7692 | 0 | 0 | $0.4708 |
| 85 | analyse_expansion | 1 | completed |  | 8 | 5 | 0 | 0 | 3 | 92959 | 3007 | 0 | 0 | $0.4320 |
| 98 | generate_questions | 1 | completed |  | 8 | 8 | 0 | 0 | 0 | 10703 | 1448 | 0 | 0 | $0.0718 |
| 122 | recommend | 1 | completed |  | 12 | 10 | 0 | 0 | 2 | 13921 | 6419 | 0 | 0 | $0.1841 |

### By call

| Call | Sends | Retries | Schema failures | Refusals | Truncated | Truncation rate | Corrected citations |
|---|---|---|---|---|---|---|---|
| analyse | 1 | 0 | 0 | 0 | 0 | 0.0% | 0 of 50 |
| analyse_expansion | 1 | 0 | 0 | 0 | 0 | 0.0% | 0 of 10 |
| generate_questions | 1 | 0 | 0 | 0 | 0 | 0.0% |  |
| recommend | 1 | 0 | 0 | 0 | 0 | 0.0% |  |

### Rejections and corrections by rule

| Call | Rule | Rejected | Corrected | Relabelled |
|---|---|---|---|---|
| analyse | CIT-004 | 1 | 0 | 0 |
| analyse | GAP-002 | 0 | 0 | 2 |
| analyse | SUP-001 | 9 | 0 | 0 |
| analyse | SUP-R01 | 0 | 1 | 0 |
| analyse_expansion | REV-001 | 1 | 0 | 0 |
| analyse_expansion | SUP-003 | 2 | 0 | 0 |
| recommend | REC-006 | 1 | 0 | 0 |
| recommend | REF-001 | 1 | 0 | 0 |

### Cost

- Estimated before each send, summed: $1.9873
- Priced from reported usage, summed: $1.1586
- Tokens reported, summed: 215390
- Console spend limit: not recorded for this run
- Console spend for this run: 1.16 USD

### Across saved runs

- Call 2 ran in 4 of 4 saved sessions where it is known whether it was needed.

### Observations

The demo run of v0.1.1, recorded for [`docs/demo/`](demo/README.md), with the settings in [`V0.1.0_FREEZE.md`](V0.1.0_FREEZE.md). Its export is in `docs/demo/kutt-export/`, not under `test/fixtures/live/`, so it isn't counted in "Across saved runs" above and isn't replayed.

- **`SUP-001`: 9 of 43 items proposed in calls 1–2 (21%)**, the same rate as round 2 (10 of 48).
- **`REF-001` on plain-text "Node.js", the third time on kutt.** `r1`, the Commands section, was rejected for "The README lists Node.js 20 or above". Round 1's `r2` and round 2's `r7` failed the same way.
- **The OIDC conflict was found, asked and resolved again.** README's `OIDC_POMPT` against the code's `OIDC_PROMPT`: the answer, that the README is a typo, became a decision, and a recommendation from it was applied.
- **Cost.** $1.16 priced and in the Console, against a $1.99 estimate (1.7×).
