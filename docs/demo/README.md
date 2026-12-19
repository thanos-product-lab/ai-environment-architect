# Demo: a v0.1.1 session on kutt

A recording of one real session, from `aea start` to the applied `CLAUDE.md`, and that session's export.

- **Repository:** [kutt](https://github.com/thedevs-network/kutt), a URL shortener, at commit `279b491b53bbd01fbae70f603222526962772061`, the pin in [`DEVELOPMENT_REPOSITORIES.md`](../DEVELOPMENT_REPOSITORIES.md). kutt has no `CLAUDE.md`. The session ran on a scratch copy, not on a clone anyone works in.
- **Product:** v0.1.1, with the settings frozen in [`V0.1.0_FREEZE.md`](../V0.1.0_FREEZE.md), on 19 December 2026.
- **Session:** `ses_93aa35d7-e735-4b2a-afb8-eecbd6d769da`.
- **Cost:** $1.16 (Claude Console), for four model calls.
- **Developer time:** about 4 minutes, answering the questions and reviewing the recommendations, as the session recorded it.

## What the recording shows

[`kutt-demo.cast`](kutt-demo.cast) is the terminal, typed as it happened. Pauses are cut to 2 seconds, so it plays in about a minute and a half.

1. **`aea start`** shows what will be sent, and **`aea continue`** runs the analysis: the model reads the selected files, asks for a few more, and reports findings, each tied to the lines it came from. The checks reject what the cited lines don't support, and say so by rule.
2. **`aea answer`.** One question comes from a conflict the analysis found: the README names the OIDC prompt variable `OIDC_POMPT`, the code reads `OIDC_PROMPT`. The answer, that the README is a typo, becomes a decision.
3. **`aea recommend`** proposes sections for a new `CLAUDE.md`, and lists the two the checks rejected, with the reason for each.
4. **`aea review`** accepts six recommendations and shows the file and its hash.
5. **`aea apply --approve sha256:…`** writes exactly that file, then **`aea status`** shows the completed session.

[`kutt-export/`](kutt-export/) is that session's `aea export`: its records (`session.json`), each request sent and response received, the proposed file under `content/`, the full review in [`review.md`](kutt-export/review.md), and `manifest.json`, the versions of each call.

The rates of this run, and what it showed, are in [LIVE_RUNS.md](../LIVE_RUNS.md), as "demo run (v0.1.1)".

## Play it

You need [asciinema](https://asciinema.org) 3 or later (the file is asciicast v3). From the repository's root:

```sh
asciinema play docs/demo/kutt-demo.cast
```

Space pauses, `.` steps while paused, and `-s 2` plays it twice as fast.

## Check the export against the freeze

Run the check in [How to check a build](../V0.1.0_FREEZE.md#how-to-check-a-build), step 4, on this export's manifest. It needs no key and sends nothing:

```sh
node -e '
const m = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
console.log(JSON.stringify({ productVersion: m.productVersion, generation: m.generation }));
const seen = new Set();
for (const c of m.calls)
  seen.add(JSON.stringify({ purpose: c.purpose, requestedModel: c.requestedModel, ...c.versions }));
for (const line of seen) console.log(line);
' docs/demo/kutt-export/manifest.json
```

It prints `productVersion` `0.1.1`, the default generation settings, and one line for each of the four calls. Each value matches the freeze's tables: model, prompt and schema versions and hashes, `validate/0.34.0`, `references/1.5.0`, API version `2026-10-21` and `prices/1.0.0`. The context settings are in the `generation_config` record in `session.json`.

## Notes

- **The recording was edited once.** Ten invisible terminal sequences, in which the shell reported its working directory to the terminal, held this machine's host name. They were removed, and their timing moved to the next event, so playback is unchanged. Nothing visible was edited.
- **One reason in `review.md` doubles a word**: "the prescriptive finding the finding …". That is how v0.1.1 rendered `REC-006`'s second reason. The export is kept as v0.1.1 wrote it; the wording is fixed in the code after it.
- **Licences.** The export holds excerpts of kutt, which remain under kutt's MIT licence. See [`test/fixtures/live/THIRD_PARTY_NOTICES.md`](../../test/fixtures/live/THIRD_PARTY_NOTICES.md), which covers this directory too.
