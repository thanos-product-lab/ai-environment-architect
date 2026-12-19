# AI Environment Architect v0.1.0

## What it does

`aea` reads one local repository and proposes changes to its root `CLAUDE.md`, the file Claude Code reads for a project's instructions. Each proposal shows the lines it came from or the answer you gave, and code checks every claim the model makes against the files that were actually sent. Nothing is written until you approve the exact file by its hash, and the tool never runs the repository's code.

## A session

1. **Inspect:** it picks a limited set of files, shows you what will be sent, and the model reports findings with their source lines.
2. **Clarify:** it asks you about what the code can't establish; skipped questions stay open.
3. **Recommend:** it proposes additions, revisions and removals, each with its reason and evidence.
4. **Review:** you accept or reject each one, then see the assembled file and its hash.
5. **Apply:** it checks that nothing it depends on changed, then writes exactly the approved file; it never commits.

## Requirements and install

- Node 24 (the exact version is in `.node-version`), pnpm through Corepack, and an Anthropic API key. Git is used, read-only, to list ignored files when it is available.
- There is no npm package. Install from a clone:

  ```sh
  git clone https://github.com/thanos-product-lab/ai-environment-architect.git
  cd ai-environment-architect
  git checkout v0.1.0
  corepack pnpm install --frozen-lockfile
  corepack pnpm build
  node dist/cli/main.js --version   # 0.1.0
  ```

- Set the key for one terminal only with `read -rs ANTHROPIC_API_KEY && export ANTHROPIC_API_KEY`, and `unset ANTHROPIC_API_KEY` when you're done. The README's quick start has the full sequence of commands.
- Selected files are sent to the Claude API under your key. `aea export` writes a copy of a session, which holds repository content; share it only as the repository's owner would allow.

## How well it works so far

Before release it ran live four times on three public development repositories: once each on ofetch, kutt and claude-code-action, then again on kutt in calibration round 2. The validator rejects what it can't confirm, which costs some true findings. On kutt, the rule that every code token in a finding must appear in the lines it cites (`SUP-001`) rejected 26% of the items proposed in the first two calls in round 1 and 21% in round 2, counted under the same validator, against a target of 10%. The stopping rule for the rounds was set before round 2, and round 2 stopped after kutt. That kutt run, the one complete session with v0.1.0's settings, cost $1.14 and took about 4 minutes of the developer's time: one run, by the person who built the tool.

It has not been evaluated against a simpler setup, such as writing `CLAUDE.md` by hand or asking a model to write it directly. A separate evaluation, planned in advance, will test that.

## Top limitations

- It drops some true findings: 21% of the items proposed in the first two calls on kutt were rejected by `SUP-001`.
- Some correct statements are rejected, by `SUP-003`, and `REF-001` can read a product name such as "Node.js" as a path.
- Selected files leave your machine; the secret scan blocks known patterns only.
- Commands are never run, only checked against manifests and documentation.
- You can't edit a recommendation's wording, and a session can't follow changes to the repository.
- It is tested on four live runs, with one model and one effort setting. Revising an existing `CLAUDE.md` block hasn't been tried live.

The full list: [docs/KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## Frozen settings

v0.1.0 fixes the model (`claude-opus-5-5`) and effort (`medium`), the API version (`2026-10-21`), the released prompts and output schemas with their hashes, the validator (`validate/0.34.0`), the reference detector (`references/1.5.0`), context selection (`context-select/1.11.0`), the price table (`prices/1.0.0`) and the default limits. Each session records them, and `aea export` writes them per call in its manifest. The values, and how to check a build or a session against them: [docs/V0.1.0_FREEZE.md](V0.1.0_FREEZE.md).

## Changes in v0.1.1

A display-only release: it shows what the checks refused, which v0.1.0 recorded but didn't show.

- The end of analysis and `aea recommend` print what code checked: how many items were proposed, accepted and rejected, and how many each rule rejected, with a plain-language label for each rule.
- `aea recommend` and the review document list each rejected recommendation with its rule and the reason in plain words. The review document says these were never offered for approval.
- `aea status` gains a Checks line, and lists unresolved items in words, such as "Q-4 skipped: Should pull requests target `develop` or `main`?", instead of record IDs.

The frozen settings are unchanged: the same model, effort, prompts, schemas, validator, detector, context selection and price table as v0.1.0, so a session makes the same calls and is checked the same way. Only `productVersion` reads `0.1.1`.
