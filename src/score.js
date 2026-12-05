// Agent readiness: a 0-100 score built from checks an agent actually feels.

/**
 * @param facts scan result
 * @param ctx { agentsText, claudeText, freshBody, block } current file contents and the block groundfile would write now
 */
export function readiness(facts, ctx) {
  const roles = new Set(facts.commands.map((c) => c.role));
  const checks = [
    {
      id: 'context-file', points: 20, ok: Boolean(ctx.agentsText || ctx.claudeText),
      label: 'An agent context file exists (AGENTS.md or CLAUDE.md)', fix: 'Run `npx groundfile` to create AGENTS.md.',
    },
    {
      id: 'claude-bridge', points: 5,
      ok: Boolean(ctx.claudeText && (!ctx.agentsText || /^@AGENTS\.md\s*$/m.test(ctx.claudeText))),
      label: 'Claude Code can see it (CLAUDE.md, importing AGENTS.md when both exist)', fix: 'Run `npx groundfile` to add CLAUDE.md with `@AGENTS.md`.',
    },
    {
      id: 'fresh', points: 10, ok: Boolean(ctx.block && ctx.block.body === ctx.freshBody),
      label: 'Generated context matches the code as it is today',
      fix: ctx.block ? 'The repo changed since the last run. Run `npx groundfile` to refresh.' : 'Run `npx groundfile` to generate it.',
    },
    { id: 'test-cmd', points: 15, ok: roles.has('test'), label: 'A test command is discoverable', fix: 'Add a `test` script (package.json, Makefile or your build tool).' },
    { id: 'tests', points: 5, ok: facts.tests.count > 0, label: 'The repo has tests to run', fix: 'Add at least a smoke test so agents can check their work.' },
    { id: 'lint', points: 10, ok: roles.has('lint') || roles.has('format') || facts.lintConfigs.length > 0, label: 'Lint or format tooling is set up', fix: 'Add a linter/formatter config and a `lint` script.' },
    { id: 'build', points: 5, ok: roles.has('build') || roles.has('typecheck') || roles.has('dev'), label: 'A build, type-check or run command is discoverable', fix: 'Add a `build` or `typecheck` script.' },
    { id: 'readme', points: 10, ok: Boolean(facts.description), label: 'README explains what the project is', fix: 'Open the README with one plain paragraph on what the project does.' },
    { id: 'ci', points: 10, ok: Boolean(facts.ci.provider), label: 'CI runs checks on every change', fix: 'Add a CI workflow that runs lint and tests.' },
    { id: 'env', points: 5, ok: !facts.usesEnv || Boolean(facts.envFile), label: 'Required environment variables are documented', fix: 'Commit a `.env.example` with variable names and dummy values.' },
    { id: 'large-files', points: 5, ok: facts.largeFiles.length === 0, label: 'No huge text files waiting to flood an agent\'s context', fix: 'Move large data/fixtures out of the repo or into an ignored path.' },
  ];
  const score = checks.reduce((s, c) => s + (c.ok ? c.points : 0), 0);
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';
  return { score, grade, checks };
}
