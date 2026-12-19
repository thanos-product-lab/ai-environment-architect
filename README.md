# AI Environment Architect

I use coding agents every day, and I kept telling them the same things: which command runs the tests, where new code goes, which of the three patterns in this codebase is the one we actually want.

The usual answer is a `CLAUDE.md`, the file Claude Code reads before it starts work. But a good one is harder to write than it looks. Ask a model to write it for you, and you get something that sounds confident and is only partly true.

So I built a tool that does the reading for me. It looks through a repository, tells me what it found and where, asks me about the things the code can't answer, and suggests changes I can check line by line. Nothing is written until I approve the exact file.

**Status:** v0.1.1, December 2026. It works end to end on one repository at a time. It hasn't been properly evaluated yet, and it still gets things wrong. Both are explained below.

**Watch it run:** [a 4-minute narrated session on kutt](https://www.loom.com/share/4e8ccf46355d46ecb7af1a6f53ee382f), or [the recording and its full export](docs/demo/README.md).

## How a session works

1. **Look.** It picks a limited set of files and shows you exactly what will be sent before anything leaves your machine.
2. **Analyse.** The model reports what it found. Every finding has to point at the lines it came from, and my code checks that it does.
3. **Ask.** Where the code can't settle something, it asks you. If you skip a question, anything that depends on it waits. It never answers for you.
4. **Suggest.** It proposes changes to your `CLAUDE.md`, each with its reason and what it's based on.
5. **Approve.** You accept or reject each suggestion, look at the final file, and approve it by its hash. Only then is it written.

Sometimes the right answer is "no changes". If your `CLAUDE.md` is already accurate, that's a good result.

## An example

This is a real run on [kutt](https://github.com/thedevs-network/kutt), an open-source URL shortener, at commit `279b491`. kutt has no `CLAUDE.md`.

Early on, the model noticed that the README documents a setting called `OIDC_POMPT`, while the code reads `OIDC_PROMPT`. The tool didn't pick one. It asked me. I said the README had a typo, and that became one of the suggestions:

```
Recommendation 4 of 6 · add · fact · new section Known documentation errors

  The OIDC prompt variable is `OIDC_PROMPT`, as the code reads it; the README entry `OIDC_POMPT` is a typo.

Why: The developer confirmed the code's OIDC_PROMPT is correct and the README's…
Based on: your answer to 'README lists `OIDC_POMPT` but the code reads
          `OIDC_PROMPT`. Is `OIDC_PROMPT` the intended name, with the README
          entry a typo?'
          documented · README.md
          observed · server/env.js
          observed · server/passport.js
```

"Based on" is the point. You can see where every suggestion came from: here, my answer, the README, and the two code files on the other side of the disagreement.

The part I care about most is what it throws away. After the analysis, it showed me this:

```
Checked by code: 43 proposed · 31 accepted, 2 relabelled · 12 rejected
    9  names code the cited lines don't contain (SUP-001)
    2  claims "all", "every", "only" or "none" from code alone (SUP-003)
    1  a replacement that failed the checks (REV-001)
```

And after the suggestions:

```
Checked by code: 8 recommendations proposed · 6 accepted · 2 rejected
    1  relies on a gap, or states a rule as fact (REC-006)
    1  a path or command it didn't declare, or declared and didn't use (REF-001)
  ✗ "Commands" (new section) · REF-001: the checks read "Node.js" as a path, and
    the recommendation didn't declare it
  ✗ "Architecture" (new section) · REC-006: …
```

One of those two rejections was right: the "Architecture" suggestion stated a rule as if it were a plain fact. The other was wrong. The checks read "Node.js" as a file name and threw away the Commands section. I'd rather the checks drop something true than let something unchecked through, but it does cost real content, and I've listed it as a known problem.

The whole session cost $1.16 and about four minutes of my time. The file it wrote and every record of the session are in [docs/demo](docs/demo/README.md).

## Try it

You need Node 24 (the exact version is in `.node-version`), pnpm through Corepack, and an Anthropic API key. There's no npm package yet, so install from a clone:

```sh
git clone https://github.com/thanos-product-lab/ai-environment-architect.git
cd ai-environment-architect
corepack pnpm install --frozen-lockfile
corepack pnpm build
alias aea="node $PWD/dist/cli/main.js"
```

**On a Mac, check which `aea` you're running.** macOS has its own built-in `aea` command (Apple Encrypted Archive). The alias above wins, but only in the terminal where you set it. To keep it, add a function to your `~/.zshrc`:

```sh
aea() { node /path/to/ai-environment-architect/dist/cli/main.js "$@"; }
```

`type aea` should say it's a shell function or an alias, not `/usr/bin/aea`. In a script, use the full `node …/dist/cli/main.js` path.

First, see what it would send, without a key and without sending anything:

```sh
aea inspect path/to/repo          # a summary of what would be sent
aea inspect path/to/repo --list   # every file, and why it was or wasn't included
```

Then set your key for this terminal only. `read -rs` keeps it off the screen and out of your shell history:

```sh
read -rs ANTHROPIC_API_KEY && export ANTHROPIC_API_KEY
```

Run a session. Each command tells you the next one:

```sh
aea start path/to/repo --max-cost-usd 5   # shows what will be sent; nothing is sent yet
aea continue --session <id>               # the analysis, then the questions
aea answer --session <id>                 # answer the questions
aea recommend --session <id>              # the suggestions
aea review --session <id>                 # accept or reject each, then see the file and its hash
aea apply --session <id> --approve sha256:<hash>
aea status --session <id>                 # where you are, what it cost, what it checked
```

When you're done:

```sh
unset ANTHROPIC_API_KEY
```

You can stop at any prompt with `q` and come back later with `aea continue`. `aea delete <id>` removes a session and everything kept with it. Sessions live outside the repository, in `~/.local/share/ai-environment-architect/sessions/` (or under `$XDG_DATA_HOME`, or `$AI_ENVIRONMENT_ARCHITECT_HOME` if you set it).

`aea export --session <id> --out <dir>` copies a whole session into a new folder, for review or evaluation. It needs no key and sends nothing. The copy includes repository content, so only share it the way the repository's owner would. It refuses to write anything if a file matches the secret scan, or contains your paths, user name, host name, git email or API key.

`corepack pnpm check` runs the typecheck, lint, tests and build.

## What it sends, and what it never does

**What's sent to Anthropic:** the files `aea start` lists (as numbered excerpts), the repository's file tree, and later your answers. It goes to the Claude API under your key. Dependencies, build output, lockfiles, `.env` files, keys, personal Claude settings and anything your `.gitignore` ignores are left out. Files that match known secret patterns are blocked, but no pattern list catches every secret. A copy of what was sent stays with the session on your machine.

**What it never does:** run the repository's code, scripts, tests or builds. Commands in the suggestions are found in manifests and documentation, never executed. It writes nothing in the repository except the root `CLAUDE.md`, and only after you approve that exact file. It never commits, stages or pushes.

## How the checking works

- **The model suggests, and code decides what stands.** Every finding, question and suggestion is checked against what was actually sent. There are 64 checks: whether a quote really appears at the lines it points to, whether a claim says more than its evidence shows, whether a path exists, and so on. Anything that fails is dropped, and you can see why.
- **Code doesn't quietly fix the model's mistakes.** There are two small exceptions, both about pointing at the right lines. If a quote is at different lines than the model said, and appears only once, the line numbers are corrected. If a finding names something it didn't cite, and that thing appears exactly once in the files it did cite, the citation is added. Both are recorded. The model's words are never changed.
- **The model doesn't get to supply facts code can check itself.** File paths, quoted text, where evidence came from and record IDs are all filled in by code.
- **Something seen in the code doesn't become a rule on its own.** It needs documentation behind it, or your answer.
- **What isn't known stays unknown.** A skipped question stays open. A missing cost is shown as unknown, not zero.
- **You approve the exact file.** Accepting suggestions writes nothing. Code builds the file from what you accepted, and `apply` needs that file's hash. If anything changes in between, the approval no longer counts.

## Cost and time

On the kutt demo run:

- **Cost: $1.16.** Before each call, the tool shows an upper estimate. For this run the estimates added up to $1.99, so they run high on purpose.
- **Your time: about 4 minutes,** answering questions and reviewing. That's one run, by the person who built the tool, so treat it as an example, not a promise.
- **Waiting for the model:** about three minutes in total, across four calls.

## How well it works so far

Before release, I ran it on three public repositories: [ofetch](https://github.com/unjs/ofetch), [kutt](https://github.com/thedevs-network/kutt) and [claude-code-action](https://github.com/anthropics/claude-code-action). Then I ran kutt twice more, once to test new prompts and once for the demo.

Those runs showed that some of my checks were rejecting true things. "Every 30,000 ms" was read as a sweeping claim. "Type-only imports" tripped the check for the word "only". I fixed these one at a time, re-tested each fix against every saved run, and checked every newly accepted item by hand.

The biggest remaining problem is how often findings get rejected for naming code their cited lines don't contain. On kutt, that went from 26% of suggestions to 21%, against my target of 10%. Before the last round, I wrote down when I would stop tuning: if it stayed above 10%, I'd record it as a limitation instead of tuning until the number looked good. So that's what I did. Most of those rejections are right (the model wrote a placeholder or a made-up path as if it were real code), but some are true findings lost.

It hasn't been compared with a simpler setup yet, such as writing `CLAUDE.md` by hand, or asking a model to write one directly. Until it is, there's no evidence that all this checking is worth it. The full history is in [the live-run log](docs/LIVE_RUNS.md).

## What it still gets wrong

1. **It drops some true findings.** About one in five suggestions in the analysis is rejected.
2. **Some correct sentences are rejected.** For example, "Node.js" in plain text is read as a file name.
3. **It can't say "this file uses X but never imports it".** kutt has a file like that, probably a real bug. The tool has noticed it in more than one run, and rejected it every time.
4. **Your files leave your machine.** The secret scan only catches known patterns.
5. **Commands are never run,** so a command in the file is checked against manifests and docs, not by trying it.
6. **You can't edit a suggestion's wording.** You accept or reject it as written.
7. **It's tested narrowly:** five real runs on three repositories, one model, one setting. Editing an existing `CLAUDE.md` line has never been tried in a real run.

The full list, with where each problem was first recorded: [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md).

## What it covers, and what's not built yet

v0.1 works on one local repository at a time, writes one file (the root `CLAUDE.md`, for Claude Code), and never runs the repository's code. v0.1.1 only changes what's shown on screen. The settings frozen at v0.1.0 are the same, and they're listed in [docs/V0.1.0_FREEZE.md](docs/V0.1.0_FREEZE.md).

Not built yet: editing a suggestion's wording, refreshing a session when the repository changes, listing sessions, prompt caching, and an npm package. Further out: several repositories at once, rule files for parts of a repository, skills and commands, other coding agents, and a review screen outside the terminal. The full list is in [Milestones](docs/MILESTONES.md#deferred-past-v010).

## How it will be evaluated

The real question is whether this means fewer corrections when you work with a coding agent. That will be tested separately, in an evaluation planned before I started building. Its materials live outside this repository, so I can't tune the tool to pass it. What each session has to record for it is in [Evaluation Requirements](docs/product/EVALUATION_REQUIREMENTS.md).

## More reading

- [Product Thesis](docs/product/PRODUCT_THESIS.md): the problem, who it's for, and what still needs proving
- [Domain Model](docs/architecture/DOMAIN_MODEL.md): the records, the evidence rules, review and approval
- [Implementation Specification](docs/architecture/IMPLEMENTATION_SPEC.md): how files are chosen, the CLI, the model calls and the checks
- [ADR 0001](docs/decisions/0001-standalone-typescript-cli.md): why a standalone CLI, not a Claude Code plugin
- [ADR 0002](docs/decisions/0002-toolchain.md) and [ADR 0003](docs/decisions/0003-claude-api-sdk.md): the toolchain and the Claude API
- [Live runs](docs/LIVE_RUNS.md): every real run, and what changed after each
- [Known limitations](docs/KNOWN_LIMITATIONS.md) and [Milestones](docs/MILESTONES.md)

## Part of Thanos Product Lab

This is the second project in [Thanos Product Lab](https://github.com/thanos-product-lab), after [Citizenship Workspace](https://github.com/thanos-product-lab/citizenship-workspace). Both come back to the same question: how do you use AI in software where being wrong matters, without letting its answers quietly become the truth?