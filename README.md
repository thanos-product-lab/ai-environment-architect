# AI Environment Architect

A command-line tool that reads a repository and proposes changes to its root `CLAUDE.md`, the file Claude Code reads for a project's instructions. Each proposal shows the lines it came from or the answer you gave. Nothing is written until you approve the exact file, by its hash.

**Status: v0.1.0, December 2026.** The first version works end to end on one repository at a time. It was released before its evaluation ran, so there is no evidence yet that it makes a coding agent need fewer corrections. That is what the evaluation will test. What it gets wrong is listed below and in [Known limitations](docs/KNOWN_LIMITATIONS.md).

**See it run:** [a recorded v0.1.1 session on kutt](docs/demo/README.md), from start to the applied `CLAUDE.md`, with its export. About 4 minutes of developer time, $1.16.

## Why it exists

I use coding agents every day, and I kept explaining the same things to them: which command runs the tests, where new code should go, which of the three patterns in the codebase is the one we actually want. Most of that knowledge already exists somewhere in the repository. The rest is in my head.

Writing it down in a `CLAUDE.md` helps, but it's surprisingly hard to do well. You have to decide what's worth saying, what the agent can figure out on its own, and which "conventions" are really just old code nobody has cleaned up. And once the file exists, it slowly drifts away from the code.

So I wanted a tool that does the reading for me, tells me what it found and where, asks me about the things it can't know, and then proposes changes I can check line by line.

## A session, step by step

1. **Inspect.** The tool picks a limited set of files from the repository and shows you exactly what it's about to send before anything leaves your machine. The model then reports what it found, and every finding points to the lines it came from.
2. **Clarify.** Where the evidence is mixed or missing, it asks you a few questions. If you skip one, it stays open. The tool never answers for you.
3. **Recommend.** It proposes specific additions, edits and removals to your `CLAUDE.md`, each with the reason and the evidence behind it.
4. **Review.** You accept or reject each one, then look at the final file and its diff.
5. **Apply.** It checks that nothing relevant changed since it looked, and writes exactly what you approved. It never commits.

A session can also end with no changes. If your current `CLAUDE.md` is already accurate, hearing that is a good result.

### A real example

This is a real run on [kutt](https://github.com/thedevs-network/kutt), a URL shortener, at commit `279b491b53bbd01fbae70f603222526962772061`, on 17 December 2026. Its records are in `test/fixtures/live/kutt/ses_9cb95aa2-b69c-423d-a846-20b7a535208b/`. kutt had no `CLAUDE.md`, and its README was its only documentation.

The model proposed four recommendations, and I accepted all four. This is the review screen for the last one. It was rebuilt from the session's records with the CLI's own rendering code, because the run itself was answered on a terminal and its screens weren't saved:

```
REVIEW · step 4 of 5 · session ses_9cb95aa2-b69c-423d-a846-20b7a535208b
Recommendation 4 of 4 · add · policy · new section Database compatibility

  Database code must stay compatible with SQLite, Postgres and MySQL/MariaDB. `server/knex.js` exposes `isPostgres`, `isSQLite`, `isMySQL` and `compatibleILIKE` on the db instance for dialect differences, and `dateToUTC` in `server/utils/utils.js` formats dates for each database.

Why: You decided all three dialects must be supported; the helpers in server/kn…
Based on: your answer to 'Must database code stay compatible with SQLite,
          Postgres and MySQL/MariaDB, using helpers like `isSQLite` and
          `compatibleILIKE`?'
          observed · server/knex.js
          observed · server/utils/utils.js
Full evidence: review.md, recommendation 4

  [a] Accept   [r] Reject   [q] Quit without saving
```

It is labelled **policy** because it states a rule for the project. The code only showed that the helpers exist, and that doesn't make supporting all three databases a rule. The rule rests on my answer to a question. A recommendation that only describes what the files show is labelled **fact**. "Why" is cut to one line on screen. The full rationale and every quoted line are in `review.md`.

This is the `CLAUDE.md` it wrote, put together by code from the four accepted recommendations (908 bytes, approved as `sha256:9541af7766b7d280c42ae35aae4320ea276a1cac72fac85c568b0dac9eae7535`):

```markdown
## Commands

- `npm run dev`: starts the server from `server/server.js` and restarts it on file changes.
- `npm run start`: starts the server in production mode.
- `npm run migrate`: applies the latest Knex migrations.
- `npm run migrate:make`: creates a new Knex migration.
- `npm run docs:build`: generates the API docs.

## Verifying changes

Verify a change by running `npm run dev` and checking the change manually. For database changes, also run `npx knex migrate:latest` against both SQLite and Postgres.

## Code style

No linter or formatter is used. Match the style of the surrounding code.

## Database compatibility

Database code must stay compatible with SQLite, Postgres and MySQL/MariaDB. `server/knex.js` exposes `isPostgres`, `isSQLite`, `isMySQL` and `compatibleILIKE` on the db instance for dialect differences, and `dateToUTC` in `server/utils/utils.js` formats dates for each database.
```

The run was a test on a scratch copy of kutt, not a contribution to it.

## Quick start

You need Node 24 (the exact version is in `.node-version`), pnpm through Corepack, and an Anthropic API key. There is no npm package; install from a clone:

```sh
git clone https://github.com/thanos-product-lab/ai-environment-architect.git
cd ai-environment-architect
corepack pnpm install --frozen-lockfile
corepack pnpm build
alias aea="node $PWD/dist/cli/main.js"
```

**On macOS, check which `aea` runs.** macOS ships its own `/usr/bin/aea` (Apple Encrypted Archive), which is on the `PATH` already. The alias above takes its place in the terminal where you set it, but not in a new terminal. To keep it, put a shell function in your `~/.zshrc`, with the path to your clone:

```sh
aea() { node /path/to/ai-environment-architect/dist/cli/main.js "$@"; }
```

`type aea` should then say `aea is a shell function` (or `an alias`), not `/usr/bin/aea`. A script doesn't read `~/.zshrc`, so in a script, or without either, run the tool by its full path: `node /path/to/ai-environment-architect/dist/cli/main.js inspect path/to/repo`. `aea --version` prints this tool's version.

To see what would be sent for a repository, without a key and without sending anything:

```sh
aea inspect path/to/repo          # the "What we read" summary
aea inspect path/to/repo --list   # every file, and why it was or wasn't sent
```

Set the key for this terminal only. `read -rs` reads it without showing it or saving it to your shell history:

```sh
read -rs ANTHROPIC_API_KEY && export ANTHROPIC_API_KEY
```

Then run a session. Each command prints the next one, with the session's ID:

```sh
aea start path/to/repo --max-cost-usd 5   # the data notice, then what will be sent
aea continue --session <id>               # analysis: calls 1 and 2, then the questions
aea answer --session <id>                 # answer on the terminal, or --answers <file>
aea recommend --session <id>              # the recommendations
aea review --session <id>                 # accept or reject each, then the file and its hash
aea apply --session <id> --approve sha256:<hash>
aea status --session <id>                 # stage, cost and effort at any point
aea export --session <id> --out <dir>     # a copy of the session, for review or evaluation
```

When you're done, remove the key from the terminal:

```sh
unset ANTHROPIC_API_KEY
```

`aea export` needs no key and sends nothing. It writes the session's records, the requests and responses sent to the model, the proposed files, `review.md` and a manifest of each call's versions into a new directory. That copy holds repository content, so share it only as the repository's owner would allow. Nothing is written if any file matches the secret scan, or holds this machine's paths, user or host name, git email or API key.

You can stop at any prompt with `q` and pick up later with `aea continue`. `aea delete <id>` removes a session and everything kept with it. Sessions are stored outside the repository, in `~/.local/share/ai-environment-architect/sessions/` (or under `$XDG_DATA_HOME`, or `$AI_ENVIRONMENT_ARCHITECT_HOME` when set).

**What is sent to Anthropic:** the files `aea start` lists, as excerpts with line numbers, the repository's file tree, and later your answers and the validated findings. That goes to the Claude API, under your key. Dependencies, build output, lockfiles, `.env` files, keys, personal Claude settings and files your `.gitignore` ignores (when git is available to list them) are left out. Files matching known secret patterns are blocked, but pattern matching can't catch every credential. What was sent is kept with the session on your machine.

**What it never does:** run the repository's code, scripts, tests or builds. Commands in the guidance are found in manifests and documentation, never executed. It writes nowhere in the repository except the root `CLAUDE.md`, only through `apply --approve` with the hash of the exact file you reviewed, and never commits, stages or pushes.

`corepack pnpm check` runs the typecheck, lint, tests and build.

## What code checks

- **The model proposes; code decides what stands.** Findings, questions and recommendations come back as structured output, and code checks each item against what was actually sent. There are 64 rejection rules in 16 families: citations, support, references to paths and commands, duplicates, limits and more. A rejected item is dropped and the rule ID is recorded. It isn't silently fixed.
- **Code repairs model output in exactly two ways.** `CIT-R01` moves a citation's line range when its quote occurs exactly once, at other lines, in what was sent of that file. `SUP-R01` adds citations when every code token the finding names but doesn't cite occurs exactly once in what was sent of the files it cites; if any token doesn't, the finding is rejected. Both record the original. Apart from those, code only relabels: `GAP-002` marks a gap about a file that wasn't read as not inspected. Quotes, statements and claims are never changed.
- **The model never supplies what code can establish.** Paths, hashes, excerpts, the evidence basis (documented, observed or existing guidance) and record IDs are all set by code.
- **An observed pattern never becomes policy on its own.** It needs documentation behind it, or your decision.
- **Unknowns stay unknown.** Unanswered questions stay open, and missing cost or effort is recorded as unknown, with a reason, never as zero.
- **You approve exact text.** Accepting a recommendation writes nothing. Code assembles the file from what you accepted, and `apply` needs that file's hash. If anything it depends on changes, the approval no longer applies.

## Cost and time

From the kutt run above, the one complete run with v0.1.0's settings:

- **Cost: $1.14,** from the tokens the API reported. One call was rejected by the API (HTTP 400) and reported no usage, so the tool shows this as "at least $1.14". The Anthropic Console showed the same 1.14 USD. Before each call the tool shows an upper estimate, from the input size and the most output the call is allowed. Its total for this run was $2.34, about twice the cost.
- **Your time: about 4 minutes,** measured by the tool while I answered the questions and reviewed the recommendations. It doesn't count reading the findings between steps. That is one run, by the person who built the tool, on one repository. It isn't a measure of how long a session takes in general. Effort is only measured on a terminal: a step answered from a file (`--answers`, `--selections`) records it as unknown.

Waiting for the model isn't included. In this run each completed call took between 14 and 65 seconds.

## How well it works so far

Before release it ran four times against three public development repositories: [ofetch](https://github.com/unjs/ofetch), [kutt](https://github.com/thedevs-network/kutt) and [claude-code-action](https://github.com/anthropics/claude-code-action). The first round found validation rules that rejected correct findings, and the validator was changed to fix them. The second round changed the prompts and re-ran kutt. The rule for when to stop was set before that round, and it stopped after kutt, because no re-run of the other two could have met the target. The details are in [the live-run log](docs/LIVE_RUNS.md).

The validator fails closed: when it can't confirm something, it rejects it. That costs true findings. On kutt, `SUP-001`, the rule that every code token in a finding must appear in the lines it cites, rejected 26% of the items proposed in the first two calls in round 1 (11 of 42, counted under the validator as changed after that round), and 21% (10 of 48) in round 2, against a target of 10%. Most of the round 2 rejections were right: the model wrote a placeholder or a made-up path as if it were code.

It has not yet been compared with a simpler setup, such as writing `CLAUDE.md` by hand or asking a model to write one directly. Until it is, there's no evidence that the extra checking pays for itself.

## Known limitations

The eight that matter most when you use it:

1. **It drops some true findings.** See above: on kutt, `SUP-001` rejected 21% of the items proposed in the first two calls.
2. **Some correct statements are rejected.** `SUP-003` rejected three apparently correct statements in the kutt run, and `REF-001` reads a name like "Node.js" in a recommendation as a file path.
3. **Selected files leave your machine.** The secret scan blocks known patterns only.
4. **Commands are never run,** so a command in the proposed file is checked against manifests and documentation, not by running it.
5. **You can't edit a recommendation's wording.** You accept or reject it as written.
6. **A session can't follow changes to the repository.** If the repository changes, apply refuses or warns, and you start a new session.
7. **Some settings are fixed in v0.1.0:** 5 questions and 5 expansion requests at most. A session that stops between the first analysis call and the questions can't be resumed.
8. **It is tested narrowly:** four live runs on three repositories, with one model and one effort setting. Revising or removing an existing block hasn't been tried live: the one run on a repository with a `CLAUDE.md` (claude-code-action) proposed only additions.

The full list, with where each is recorded: [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md).

## What v0.1.0 covers

- One local repository at a time.
- One output: the root `CLAUDE.md`, for Claude Code.
- A standalone TypeScript CLI that uses the Claude API.
- Read-only inspection. It never runs the repository's scripts.

**Not yet:** an export mapped section by section to the evaluation's requirements (`aea export` writes the session itself); editing a recommendation's wording; correcting the effort total by hand; `purge-inputs`, to delete what was sent while keeping the session; marking a finding wrong; adding paths or exclusions, or changing other context settings; refreshing a session after the repository changes; raising the budget or output limit, or skipping a stage, in a stopped session; listing sessions; a `cancel` command; prompt caching; comparing effort settings; declaring and checking what a `revise` keeps from its block. Beyond that: multiple repositories, scoped rule files, skills and commands, other coding agents, checks for guidance that has gone stale, and a review UI. The list is in [Milestones](docs/MILESTONES.md#deferred-past-v010).

## How it will be evaluated

The real question is whether this setup means fewer corrections when you work with a coding agent. That will be tested in a separate evaluation, planned in advance. Its materials were frozen before I started building and live outside this repository, so I can't tune the tool to pass it. What the product has to record for it is in [Evaluation Requirements](docs/product/EVALUATION_REQUIREMENTS.md), and the settings v0.1.0 freezes for it are in [docs/V0.1.0_FREEZE.md](docs/V0.1.0_FREEZE.md).

## Further reading

- [Product Thesis](docs/product/PRODUCT_THESIS.md): the problem, who it's for, and what still needs validating
- [Domain Model](docs/architecture/DOMAIN_MODEL.md): records, evidence rules, review, approval and apply
- [Implementation Specification](docs/architecture/IMPLEMENTATION_SPEC.md): context selection, the CLI, model calls and validation, persistence
- [Evaluation Requirements](docs/product/EVALUATION_REQUIREMENTS.md): what each session must record
- [ADR 0001](docs/decisions/0001-standalone-typescript-cli.md): why a standalone CLI and not a Claude Code plugin
- [ADR 0002](docs/decisions/0002-toolchain.md): the toolchain
- [ADR 0003](docs/decisions/0003-claude-api-sdk.md): calling the Claude API through the official SDK
- [Live runs](docs/LIVE_RUNS.md): every live run, the calibration rounds and their results
- [Known limitations](docs/KNOWN_LIMITATIONS.md) and [the v0.1.0 freeze](docs/V0.1.0_FREEZE.md)
- [Milestones](docs/MILESTONES.md): the build order and what was deferred

## Part of Thanos Product Lab

This is the second project in [Thanos Product Lab](https://github.com/thanos-product-lab), after [Citizenship Workspace](https://github.com/thanos-product-lab/citizenship-workspace). Both are about the same question: how to use AI in software where being wrong matters, without letting its output quietly become the truth.
