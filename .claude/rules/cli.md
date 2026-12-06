---
paths:
  - "src/cli/**"
---

# CLI rules

Screens follow IMPL §2. Check the matching mock-up before changing a screen.

- Every screen starts with the stage, the position in the workflow and the session ID.
- `q` (save and quit) works on every prompt.
- Status is never shown by colour alone. Respect `NO_COLOR`, and keep output readable at 80 columns.
- The only way to write `CLAUDE.md` is `apply --approve <hash>`, with the exact content hash of the proposed file. There is no `--yes`, and no other approval path. Every `[y/N]` defaults to No.
- Bulk acceptance never includes `revise` or `remove` recommendations.
- Every interactive step also takes a file (`answer --answers <file>`, `review --selections <file>`). With neither a file nor a TTY, the command fails clearly (exit 2), names the file option, and records nothing. Never guess an answer or a decision.
- No stack traces unless `--debug` is set.
- The CLI never runs git commands that change a repository.
