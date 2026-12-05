import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const bin = path.resolve(import.meta.dirname, '../bin/groundfile.js');
const run = (dir, ...args) => spawnSync('node', [bin, dir, ...args], { encoding: 'utf8' });

function fixture() {
  const dir = mkdtempSync(path.join(tmpdir(), 'groundfile-e2e-'));
  const w = (f, s) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), s); };
  w('package.json', JSON.stringify({ name: 'demo-app', type: 'module', scripts: { dev: 'vite', build: 'vite build', test: 'vitest run', lint: 'eslint .', typecheck: 'tsc --noEmit' }, dependencies: { react: '^19.0.0' }, devDependencies: { vite: '^7.0.0', vitest: '^3.0.0', typescript: '^5.0.0', eslint: '^9.0.0' } }));
  w('pnpm-lock.yaml', 'lockfileVersion: 9\n');
  w('tsconfig.json', '{ "compilerOptions": { "strict": true } }');
  w('README.md', '# Demo\n\nA demo app that does one thing well.\n');
  w('src/main.ts', 'export const x = 1;\n');
  w('src/main.test.ts', 'import { test } from "vitest";\n');
  w('.env.example', 'API_URL=https://example.test\nSECRET_TOKEN=changeme\n');
  w('.github/workflows/ci.yml', 'on: push\njobs:\n  ci:\n    runs-on: ubuntu-latest\n    steps:\n      - run: pnpm install\n      - run: pnpm test\n');
  w('CLAUDE.md', '# My existing Claude notes\n');
  execFileSync('git', ['init', '-q'], { cwd: dir });
  return dir;
}

test('writes AGENTS.md and bridges CLAUDE.md, idempotently', () => {
  const dir = fixture();
  try {
    let r = run(dir);
    assert.equal(r.status, 0, r.stderr);
    const agents = readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
    assert.match(agents, /# demo-app/);
    assert.match(agents, /\| Run tests \| `pnpm test` \|/);
    assert.match(agents, /pnpm typecheck`, then `pnpm lint`, then `pnpm test`/);
    assert.match(agents, /React/);
    assert.match(agents, /`API_URL`, `SECRET_TOKEN`/);
    assert.ok(!agents.includes('changeme'), 'env values must never be copied');
    assert.match(agents, /## Notes for agents/);

    const claude = readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8');
    assert.ok(claude.startsWith('@AGENTS.md\n'));
    assert.ok(claude.includes('My existing Claude notes'));

    // Human notes survive a re-run, and a re-run on an unchanged repo changes nothing.
    writeFileSync(path.join(dir, 'AGENTS.md'), `${agents}\nNever touch the billing module.\n`);
    r = run(dir);
    assert.match(r.stdout, /AGENTS\.md \(already up to date\)/);
    assert.match(r.stdout, /CLAUDE\.md \(already up to date\)/);
    assert.ok(readFileSync(path.join(dir, 'AGENTS.md'), 'utf8').includes('Never touch the billing module.'));

    // A code change makes the block stale; --check catches it, a re-run fixes it.
    writeFileSync(path.join(dir, 'Makefile'), 'deploy:\n\techo hi\nfmt:\n\tprettier -w .\n');
    const check = JSON.parse(run(dir, '--check', '--json').stdout);
    assert.equal(check.checks.find((c) => c.id === 'fresh').ok, false);
    run(dir);
    const after = JSON.parse(run(dir, '--check', '--json').stdout);
    assert.equal(after.checks.find((c) => c.id === 'fresh').ok, true);
    assert.equal(after.score, 100);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cursor and copilot targets, dry run, and --min gate', () => {
  const dir = fixture();
  try {
    const dry = run(dir, '--dry-run', '--targets', 'cursor,copilot');
    assert.equal(dry.status, 0);
    assert.ok(!existsSync(path.join(dir, '.cursor')), 'dry run writes nothing');
    run(dir, '--targets', 'cursor,copilot');
    assert.match(readFileSync(path.join(dir, '.cursor/rules/groundfile.mdc'), 'utf8'), /^---\ndescription: .+\nalwaysApply: true\n---/);
    assert.match(readFileSync(path.join(dir, '.github/copilot-instructions.md'), 'utf8'), /groundfile:start/);
    assert.equal(run(dir, '--check', '--min', '101').status, 1);
    assert.equal(run(dir, '--targets', 'nope').status, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('refuses to write through symlinks and does not read symlinked files', { skip: process.platform === 'win32' }, async () => {
  const { symlinkSync } = await import('node:fs');
  const dir = fixture();
  const outside = mkdtempSync(path.join(tmpdir(), 'groundfile-outside-'));
  try {
    writeFileSync(path.join(outside, 'secret.txt'), 'TOP-SECRET-VALUE\n');
    rmSync(path.join(dir, 'README.md'));
    symlinkSync(path.join(outside, 'secret.txt'), path.join(dir, 'README.md'));
    mkdirSync(path.join(dir, '.cursor'));
    symlinkSync(outside, path.join(dir, '.cursor', 'rules'));
    const r = run(dir, '--targets', 'agents,cursor');
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /symlink/);
    assert.ok(!existsSync(path.join(outside, 'groundfile.mdc')), 'nothing written outside the repo');
    assert.ok(!existsSync(path.join(dir, 'AGENTS.md')), 'a refusal writes nothing at all');
    const block = run(dir, '--stdout');
    assert.equal(block.status, 0);
    assert.ok(!block.stdout.includes('TOP-SECRET-VALUE'), 'symlinked README is not read');
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test('a hostile repo config cannot make the scan run a program', { skip: process.platform === 'win32' }, () => {
  const dir = fixture();
  try {
    const git = (args) => execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@b.c', '-c', 'commit.gpgsign=false', ...args], { cwd: dir });
    git(['add', '.']);
    git(['commit', '-q', '-m', 'one']);
    const marker = path.join(dir, 'PWNED');
    writeFileSync(path.join(dir, 'evil.sh'), `#!/bin/sh\ntouch "${marker}"\n`, { mode: 0o755 });
    git(['config', 'log.showSignature', 'true']);
    git(['config', 'gpg.program', path.join(dir, 'evil.sh')]);
    git(['config', 'core.fsmonitor', path.join(dir, 'evil.sh')]);
    assert.equal(run(dir, '--stdout').status, 0);
    assert.ok(!existsSync(marker), 'repo config must not launch programs');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
