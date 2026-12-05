import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readmeSummary, makeTargets, workflowRuns } from '../src/scan.js';
import { upsert, readBlock, wrap } from '../src/blocks.js';

test('readmeSummary skips badges, headings and code and cleans markdown', () => {
  const md = '# Title\n\n[![ci](x)](y)\n\n<p align="center">logo</p>\n\nA **tiny** [router](https://x) for _fast_ apps.\nSecond line.\n\n## Install\n';
  assert.equal(readmeSummary(md), 'A tiny router for fast apps. Second line.');
  assert.equal(readmeSummary(null), null);
});

test('readmeSummary cuts a long paragraph at a sentence, never mid-word', () => {
  const first = 'Groundfile writes AGENTS.md and CLAUDE.md from the commands, layout and conventions it finds in your repository today.';
  const long = `${first} ${'It also scores how ready the repo is for coding agents and checks that in CI. '.repeat(4)}See the site at example.org/some/long/path for more.`;
  const out = readmeSummary(long);
  assert.ok(out.length <= 280 && /[.!?]$/.test(out), out);
  const words = readmeSummary('word '.repeat(80));
  assert.ok(words.endsWith('word...') && words.length <= 280, words);
});

test('makeTargets and workflowRuns', () => {
  assert.deepEqual(makeTargets('.PHONY: test\nbuild: deps\n\tgo build\ntest:\n\tgo test\nVAR := 1\n'), ['build', 'test']);
  const wf = 'jobs:\n  t:\n    defaults:\n      run:\n        shell: bash\n    steps:\n      - run: pnpm test\n      - run: |\n          multi\n      - run: gh release create ${{ github.ref }}\n      - run: npm publish\n';
  assert.deepEqual(workflowRuns(wf), ['pnpm test']);
});

test('upsert replaces only its own block and keeps human text', () => {
  const first = upsert(null, 'one');
  assert.equal(readBlock(first).body, 'one');
  const human = `${first}\n## Notes\nkeep me\n`;
  const second = upsert(human, 'two');
  assert.ok(second.includes('keep me'));
  assert.equal(readBlock(second).body, 'two');
  assert.equal((second.match(/groundfile:start/g) || []).length, 1);
  assert.ok(upsert('# Mine\n', 'x').startsWith(wrap('x')));
  assert.ok(upsert('# Mine\n', 'x', { position: 'bottom' }).startsWith('# Mine'));
});

test('readBlock notices hand edits inside the markers', () => {
  const edited = wrap('generated').replace('generated', 'changed by hand');
  assert.equal(readBlock(edited).edited, true);
  assert.equal(readBlock(wrap('generated')).edited, false);
});
