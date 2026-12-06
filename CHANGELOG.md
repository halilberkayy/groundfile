# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org).

## [Unreleased]

### Added

- Claude Code plugin with a context skill for the Groundfile CLI in `plugins/groundfile/`.

## [0.1.0] - 2026-12-05

### Added

- `groundfile [dir]` writes `AGENTS.md` and a `CLAUDE.md` that imports it, from facts found in the repository.
- Optional targets: Cursor (`.cursor/rules/groundfile.mdc`) and GitHub Copilot (`.github/copilot-instructions.md`).
- Detects Node.js, Python, Go, Rust, Dart/Flutter, PHP, Ruby, JVM, .NET and Swift projects, Makefiles, CI workflows, env var names, generated files and lockfiles.
- Marker blocks with a content hash: re-runs are idempotent and text outside the markers is never touched.
- `--check` agent readiness score with `--min` for CI, plus `--dry-run`, `--stdout`, `--json`.
- Never follows symlinks out of the repository and never runs programs from repo git config.

[Unreleased]: https://github.com/halilberkayy/groundfile/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/halilberkayy/groundfile/releases/tag/v0.1.0
