# Groundfile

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

## Requirements

Node.js 22 or newer. No dependencies. Works without git (it walks the folder), but with git it respects `.gitignore` and reads commit conventions.

## Development

```sh
git clone https://github.com/halilberkayy/groundfile && cd groundfile
npm test
node bin/groundfile.js . --dry-run
```

## License

MIT
