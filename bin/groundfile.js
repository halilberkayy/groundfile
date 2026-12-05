#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readFile, writeFile, mkdir, lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { scan } from '../src/scan.js';
import { renderBody, NOTES_STUB, claudeStub, cursorRule } from '../src/render.js';
import { upsert, readBlock } from '../src/blocks.js';
import { readiness } from '../src/score.js';

const HELP = `groundfile: ground AI coding agents in your codebase.

Scans the repo and writes the context files Claude Code, Codex, Cursor, Copilot and
other agents read, using only facts found in the code. Re-run any time; text you
write outside the groundfile markers is never touched.

Usage
  npx groundfile [dir] [options]

Options
  --targets <list>  comma list of: agents, claude, cursor, copilot (default: agents,claude)
  --check           score agent readiness instead of writing files
  --min <n>         with --check: exit 1 when the score is below n (for CI)
  --dry-run         print what would be written, change nothing
  --stdout          print the generated AGENTS.md block and exit
  --json            print the scan facts (or the --check result) as JSON
  -h, --help        show this help
  -v, --version     show the version

Files
  agents   AGENTS.md                         read by Codex, Cursor, Copilot, Gemini CLI, Zed, ...
  claude   CLAUDE.md                         imports AGENTS.md with an @AGENTS.md line
  cursor   .cursor/rules/groundfile.mdc      always-on Cursor project rule
  copilot  .github/copilot-instructions.md   GitHub Copilot repository instructions
`;

const TARGETS = ['agents', 'claude', 'cursor', 'copilot'];
const read = async (f) => {
  try {
    if ((await lstat(f)).isSymbolicLink()) throw new Error(`${f} is a symlink; groundfile does not follow symlinks.`);
    return await readFile(f, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
};

/** Refuses any output path that is, or sits under, a symlink, so a hostile repo can't redirect writes. */
async function assertSafeTarget(root, file) {
  const realRoot = await realpath(root);
  let dir = path.dirname(file);
  while (path.relative(root, dir) && !path.relative(root, dir).startsWith('..')) {
    const st = await lstat(dir).catch(() => null);
    if (st?.isSymbolicLink()) throw new Error(`${path.relative(root, dir)} is a symlink; refusing to write through it.`);
    dir = path.dirname(dir);
  }
  const st = await lstat(file).catch(() => null);
  if (st?.isSymbolicLink()) throw new Error(`${path.relative(root, file)} is a symlink; refusing to overwrite it.`);
  const parent = await realpath(path.dirname(file)).catch(() => null);
  if (parent && path.relative(realRoot, parent).startsWith('..')) throw new Error(`${path.relative(root, file)} resolves outside the repository.`);
}

async function main() {
  const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      targets: { type: 'string', default: 'agents,claude' }, check: { type: 'boolean' }, min: { type: 'string' },
      'dry-run': { type: 'boolean' }, stdout: { type: 'boolean' }, json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
    },
  });
  if (v.help) return void process.stdout.write(HELP);
  if (v.version) return void console.log(JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version);

  const root = path.resolve(positionals[0] || '.');
  const facts = await scan(root);
  const body = renderBody(facts);

  if (v.stdout) return void process.stdout.write(`${body}\n`);
  if (v.json && !v.check) return void process.stdout.write(`${JSON.stringify(facts, null, 2)}\n`);

  const agentsPath = path.join(root, 'AGENTS.md');
  const claudePath = path.join(root, 'CLAUDE.md');
  const agentsText = await read(agentsPath);
  const claudeText = await read(claudePath);

  if (v.check) {
    const block = agentsText ? readBlock(agentsText) : null;
    const result = readiness(facts, { agentsText, claudeText, freshBody: body, block });
    if (v.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    else {
      console.log(`\n  Agent readiness for ${facts.name}: ${result.score}/100 (${result.grade})\n`);
      for (const c of result.checks) console.log(`  ${c.ok ? '✓' : '✗'} ${c.label}${c.ok ? '' : `\n      → ${c.fix}`}`);
      if (block?.edited) console.log('\n  Note: the generated block in AGENTS.md was edited by hand. Move those edits below the markers or they will be replaced.');
      console.log('');
    }
    if (v.min && result.score < Number(v.min)) process.exitCode = 1;
    return;
  }

  const targets = v.targets.split(',').map((t) => t.trim()).filter(Boolean);
  const unknown = targets.filter((t) => !TARGETS.includes(t));
  if (unknown.length) throw new Error(`Unknown target(s): ${unknown.join(', ')}. Use: ${TARGETS.join(', ')}`);
  if (targets.includes('claude') && !targets.includes('agents')) targets.push('agents');

  const writes = [];
  if (targets.includes('agents')) {
    const block = agentsText ? readBlock(agentsText) : null;
    if (block?.edited) console.error('groundfile: the generated block in AGENTS.md was edited by hand; those edits will be replaced. Keep notes outside the markers.');
    const next = agentsText == null ? `${upsert(null, body)}\n${NOTES_STUB}` : upsert(agentsText, body);
    writes.push({ file: agentsPath, before: agentsText, after: next });
  }
  if (targets.includes('claude')) {
    let next = claudeText;
    if (claudeText == null) next = claudeStub();
    else if (!/^@AGENTS\.md\s*$/m.test(claudeText)) next = `@AGENTS.md\n\n${claudeText}`;
    writes.push({ file: claudePath, before: claudeText, after: next });
  }
  if (targets.includes('cursor')) {
    const file = path.join(root, '.cursor', 'rules', 'groundfile.mdc');
    writes.push({ file, before: await read(file), after: cursorRule(body) });
  }
  if (targets.includes('copilot')) {
    const file = path.join(root, '.github', 'copilot-instructions.md');
    const before = await read(file);
    writes.push({ file, before, after: upsert(before, body, { position: 'bottom' }) });
  }

  // Validate every target before writing anything, so a refusal leaves the repo untouched.
  if (!v['dry-run']) for (const w of writes) await assertSafeTarget(root, w.file);

  for (const w of writes) {
    const rel = path.relative(root, w.file);
    const state = w.before == null ? 'create' : w.before === w.after ? 'unchanged' : 'update';
    if (v['dry-run']) {
      console.log(`\n--- ${rel} (${state}) ---\n${w.after}`);
      continue;
    }
    if (state === 'unchanged') {
      console.log(`  = ${rel} (already up to date)`);
      continue;
    }
    await mkdir(path.dirname(w.file), { recursive: true });
    await writeFile(w.file, w.after, { flag: 'w' });
    console.log(`  ${state === 'create' ? '+' : '~'} ${rel}`);
  }
  if (!v['dry-run']) {
    const result = readiness(facts, { agentsText: await read(agentsPath), claudeText: await read(claudePath), freshBody: body, block: readBlock((await read(agentsPath)) || '') });
    console.log(`\n  Agent readiness: ${result.score}/100 (${result.grade}). Run \`npx groundfile --check\` for the details.`);
  }
}

main().catch((e) => {
  console.error(`groundfile: ${e.message}`);
  process.exit(1);
});
