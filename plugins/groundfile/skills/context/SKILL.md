---
name: context
description: Check a repository's agent readiness or generate and refresh its agent context files using the Groundfile CLI.
---

Run Groundfile from the root of the repository the user wants to inspect. Use the installed `groundfile` executable. In a checkout of Groundfile itself, use `node bin/groundfile.js` instead. If the CLI is unavailable, direct the user to the [Groundfile setup instructions](https://github.com/halilberkayy/groundfile#readme).

- To assess readiness, run `groundfile --check` and summarize the score and failed checks.
- To preview generated context, run `groundfile --stdout`. To list planned file changes, use `groundfile --dry-run`.
- When asked to generate or refresh context, run `groundfile` for the default AGENTS.md and CLAUDE.md targets. Use `--targets` with a comma-separated list when the user requests specific targets (agents, claude, cursor, copilot). Report the files changed and any warnings printed by the CLI.
