# Groundfile

[![Groundfile: your codebase, written down for AI agents](docs/social-preview.png)](https://halilberkayy.github.io/groundfile/)

[![CI](https://github.com/halilberkayy/groundfile/actions/workflows/ci.yml/badge.svg)](https://github.com/halilberkayy/groundfile/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) ![Node.js 22+](https://img.shields.io/badge/node-%3E%3D22-339933.svg)

**AGENTS.md and CLAUDE.md generator for AI coding agents.** Groundfile scans your repo and writes context files for Claude Code, OpenAI Codex, Cursor and GitHub Copilot from your real commands, layout and conventions, then scores how ready the repo is for agents. Website: [halilberkayy.github.io/groundfile](https://halilberkayy.github.io/groundfile/).

Coding agents waste their first ten minutes in your repo guessing. Which package manager? Is it `npm test` or `make check`? Which folder is generated? Groundfile reads the repo once and writes the answers down where Claude Code, Codex, Cursor, Copilot and the rest look for them.

```sh
npx github:halilberkayy/groundfile
```

```
  + AGENTS.md
  ~ CLAUDE.md

  Agent readiness: 85/100 (B). Run `npx groundfile --check` for the details.
```

Every line it writes comes from a file in your repo: `package.json` scripts, lockfiles, `pyproject.toml`, `go.mod`, `Cargo.toml`, `pubspec.yaml`, `composer.json`, `Gemfile`, Gradle/Maven, `.csproj`, `Makefile` targets, CI workflows, `.editorconfig`, lint configs, `.env.example` and your git history. If it can't find something, it says so instead of making it up.

## What you get

Run against [honojs/hono](https://github.com/honojs/hono), the generated `AGENTS.md` starts like this:

```md
# hono

Hono - means flame🔥 in Japanese - is a small, simple, and ultrafast web framework built on Web Standards. ...

## Stack

- Languages: TypeScript (99%)
- Runtime and frameworks: Node.js, Vitest, TypeScript, Zod
- Package manager: pnpm. Use it for every install; do not mix package managers.
- Monorepo workspaces: `.`, `adapters/*`

## Commands

| Task | Command |
| --- | --- |
| Install dependencies | `pnpm install` |
| Build | `pnpm build` |
| Run tests | `pnpm test` |
| Lint | `pnpm lint` |
| Type-check | `pnpm check` |

Before you call a change done, run `pnpm check`, then `pnpm lint`, then `pnpm test` and make sure they all pass.
```

It goes on with project layout, conventions (strict mode, indent style, Conventional Commits), where tests live, environment variable names (never values), what CI runs, the default branch, and what not to edit by hand: lockfiles, generated code, applied migrations, and huge files that would flood an agent's context.

## The files

| Target | File | Who reads it |
| --- | --- | --- |
| `agents` (default) | `AGENTS.md` | Codex, Cursor, Copilot and the other tools that follow the [AGENTS.md](https://agents.md) convention |
| `claude` (default) | `CLAUDE.md` | Claude Code. Groundfile adds an `@AGENTS.md` import line so both share one source |
| `cursor` | `.cursor/rules/groundfile.mdc` | Cursor, as an always-on project rule |
| `copilot` | `.github/copilot-instructions.md` | GitHub Copilot repository instructions |

```sh
npx github:halilberkayy/groundfile --targets agents,claude,cursor,copilot
```

## Your notes stay yours

Groundfile only owns the text between its markers:

```md
<!-- groundfile:start hash=3f9c0a1b2c4d -->
...generated...
<!-- groundfile:end -->

## Notes for agents
Never touch the billing module without pinging Ayşe.   <- yours, kept forever
```

Re-run it whenever you like. An unchanged repo produces a byte-identical block, so the file only changes when the code did. If someone edits inside the markers, Groundfile notices (the hash stops matching) and warns before replacing it. An existing `CLAUDE.md` keeps everything it had; Groundfile only puts `@AGENTS.md` on top.

## Readiness check for CI

```sh
npx github:halilberkayy/groundfile --check
```

```
  Agent readiness for groundfile: 85/100 (B)

  ✓ An agent context file exists (AGENTS.md or CLAUDE.md)
  ✓ Claude Code can see it (CLAUDE.md, importing AGENTS.md when both exist)
  ✓ Generated context matches the code as it is today
  ✓ A test command is discoverable
  ✓ The repo has tests to run
  ✗ Lint or format tooling is set up
      → Add a linter/formatter config and a `lint` script.
  ✗ A build, type-check or run command is discoverable
      → Add a `build` or `typecheck` script.
  ✓ README explains what the project is
  ✓ CI runs checks on every change
  ✓ Required environment variables are documented
  ✓ No huge text files waiting to flood an agent's context
```

That is Groundfile scoring its own repo (it has no linter, and says so). Eleven checks, 100 points: a context file exists and is fresh, test/lint/build commands are discoverable, tests exist, the README says what the project is, CI exists, env vars are documented, no giant text files. Add `--min 80` to fail the build when the score drops, so `AGENTS.md` can't quietly go stale.

## Options

```
npx github:halilberkayy/groundfile [dir] [options]

  --targets <list>  agents, claude, cursor, copilot (default: agents,claude)
  --check           score agent readiness instead of writing
  --min <n>         with --check: exit 1 below this score
  --dry-run         show what would be written, change nothing
  --stdout          print the generated block and exit
  --json            print the scan facts (or the --check result) as JSON
```

## FAQ

**What is AGENTS.md?**
A Markdown file at the root of a repository that tells AI coding agents how the project works: how to install, build, test and lint it, how it is laid out, and what not to touch. Codex, Cursor, GitHub Copilot and other tools read it.

**Does Claude Code read AGENTS.md?**
Claude Code reads `CLAUDE.md`. Groundfile writes a `CLAUDE.md` whose first line is `@AGENTS.md`, an import, so Claude Code loads the same context and you keep one source of truth.

**Will it overwrite my existing CLAUDE.md or AGENTS.md?**
No. It only owns the block between its `groundfile:start` and `groundfile:end` markers and adds the import line to an existing `CLAUDE.md`. Try `--dry-run` first.

**How is this different from `/init` or asking the agent to write the file?**
Those ask a model to summarize the repo. Groundfile is deterministic: no model, no network, the same output for the same repo, cheap enough to re-run on every commit and check in CI. Use both: Groundfile owns the facts, you write the judgement calls under the markers.

**Can I generate Cursor rules or Copilot instructions too?**
Yes: `--targets cursor` writes `.cursor/rules/groundfile.mdc` and `--targets copilot` writes `.github/copilot-instructions.md`.

## Requirements

Node.js 22 or newer. No dependencies. Works without git (it walks the folder), but with git it respects `.gitignore` and reads commit conventions.

## Development

```sh
git clone https://github.com/halilberkayy/groundfile && cd groundfile
npm test
node bin/groundfile.js . --dry-run
```

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md), and report security problems privately as described in [SECURITY.md](SECURITY.md).

## Privacy

The Groundfile CLI scans repository files locally and writes its output on your machine. It sends no repository contents or usage telemetry to TheCodeVolt. When you use the Claude Code skill, command output can enter your Claude session under your Claude settings.

## Support

Report bugs in [GitHub Issues](https://github.com/halilberkayy/groundfile/issues). For private questions about Groundfile or its privacy practices, email [info@thecodevolt.com](mailto:info@thecodevolt.com).

## License

MIT
