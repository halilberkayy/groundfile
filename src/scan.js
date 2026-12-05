// Reads a repository and returns plain facts. Nothing here guesses beyond what files say.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, readdir, stat, lstat } from 'node:fs/promises';
import path from 'node:path';

const exec = promisify(execFile);
// Repo-level git config can name programs to run (core.fsmonitor, pagers). Switch those off.
const SAFE_GIT = ['-c', 'core.fsmonitor=false', '-c', 'log.showSignature=false', '-c', 'gpg.program=false', '-c', 'gpg.ssh.program=false', '-c', 'gpg.x509.program=false', '--no-pager'];
const run = (cmd, args, opts) => exec(cmd, cmd === 'git' ? [...SAFE_GIT, ...args] : args, opts);

const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit', '.turbo', 'coverage',
  'target', 'vendor', '.venv', 'venv', '__pycache__', '.dart_tool', 'Pods', '.gradle', '.idea', '.vscode', 'obj', '.cache']);

const EXT_LANG = {
  ts: 'TypeScript', tsx: 'TypeScript', mts: 'TypeScript', cts: 'TypeScript', js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript',
  py: 'Python', go: 'Go', rs: 'Rust', java: 'Java', kt: 'Kotlin', swift: 'Swift', dart: 'Dart', rb: 'Ruby', php: 'PHP', cs: 'C#',
  c: 'C', h: 'C', cpp: 'C++', cc: 'C++', hpp: 'C++', scala: 'Scala', ex: 'Elixir', exs: 'Elixir', vue: 'Vue', svelte: 'Svelte', astro: 'Astro',
  lua: 'Lua', zig: 'Zig', sql: 'SQL', sh: 'Shell',
};

const KNOWN_DIRS = {
  src: 'source code', app: 'application code / routes', lib: 'library code', pkg: 'Go packages', cmd: 'Go entry points', internal: 'private Go packages',
  components: 'UI components', pages: 'page routes', routes: 'route handlers', api: 'API layer', server: 'server code', client: 'client code',
  public: 'static assets served as-is', static: 'static assets', assets: 'images, fonts and other assets', styles: 'stylesheets',
  test: 'tests', tests: 'tests', __tests__: 'tests', spec: 'tests', e2e: 'end-to-end tests', docs: 'documentation', scripts: 'dev and build scripts',
  packages: 'workspace packages', apps: 'workspace apps', services: 'services', config: 'configuration', migrations: 'database migrations',
  prisma: 'Prisma schema and migrations', db: 'database code', hooks: 'hooks', utils: 'shared helpers', types: 'shared types',
  android: 'Android host project', ios: 'iOS host project', web: 'web target', infra: 'infrastructure as code', deploy: 'deployment config',
  '.github': 'CI workflows and GitHub config', examples: 'usage examples', fixtures: 'test fixtures', tools: 'internal tooling',
};

const FRAMEWORKS = [
  ['next', 'Next.js'], ['nuxt', 'Nuxt'], ['@remix-run/react', 'Remix'], ['react-router', 'React Router'], ['astro', 'Astro'],
  ['@sveltejs/kit', 'SvelteKit'], ['svelte', 'Svelte'], ['vue', 'Vue'], ['@angular/core', 'Angular'], ['solid-js', 'Solid'], ['react', 'React'],
  ['expo', 'Expo'], ['react-native', 'React Native'], ['electron', 'Electron'], ['@tauri-apps/api', 'Tauri'],
  ['hono', 'Hono'], ['fastify', 'Fastify'], ['@nestjs/core', 'NestJS'], ['express', 'Express'], ['koa', 'Koa'],
  ['prisma', 'Prisma'], ['@prisma/client', 'Prisma'], ['drizzle-orm', 'Drizzle'], ['typeorm', 'TypeORM'], ['mongoose', 'Mongoose'],
  ['tailwindcss', 'Tailwind CSS'], ['vite', 'Vite'], ['webpack', 'webpack'], ['vitest', 'Vitest'], ['jest', 'Jest'],
  ['@playwright/test', 'Playwright'], ['cypress', 'Cypress'], ['mocha', 'Mocha'], ['eslint', 'ESLint'], ['@biomejs/biome', 'Biome'],
  ['prettier', 'Prettier'], ['typescript', 'TypeScript'], ['zod', 'Zod'], ['@trpc/server', 'tRPC'], ['graphql', 'GraphQL'],
];

const PY_FRAMEWORKS = [['django', 'Django'], ['fastapi', 'FastAPI'], ['flask', 'Flask'], ['pytest', 'pytest'], ['ruff', 'Ruff'],
  ['black', 'Black'], ['mypy', 'mypy'], ['sqlalchemy', 'SQLAlchemy'], ['pydantic', 'Pydantic'], ['celery', 'Celery']];

const SCRIPT_ROLES = [
  ['dev', /^(dev|develop|serve|start:dev)$/], ['start', /^start$/], ['build', /^build$/], ['test', /^test$/],
  ['watch', /^test:watch$/], ['e2e', /^(e2e|test:e2e)$/], ['test', /^test:(unit|integration|all)$/], ['lint', /^lint$/],
  ['fix', /^lint:fix$/], ['format', /^(format|fmt|prettier)$/], ['typecheck', /^(typecheck|type-check|check-types|tsc|check)$/],
];

// A cloned repo is untrusted input: never follow a symlink out of it.
async function readText(file) {
  try {
    if ((await lstat(file)).isSymbolicLink()) return null;
    return await readFile(file, 'utf8');
  } catch {
    return null;
  }
}

async function readJson(file) {
  const t = await readText(file);
  if (t == null) return null;
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

async function listFiles(root) {
  try {
    const { stdout } = await run('git', ['-C', root, 'ls-files', '--cached', '--others', '--exclude-standard'], { maxBuffer: 256 * 1024 * 1024 });
    return { files: stdout.split('\n').filter(Boolean), git: true };
  } catch {
    const files = [];
    const walk = async (dir) => {
      if (files.length > 50000) return;
      for (const ent of await readdir(path.join(root, dir), { withFileTypes: true }).catch(() => [])) {
        const rel = dir ? `${dir}/${ent.name}` : ent.name;
        if (ent.isDirectory()) {
          if (!IGNORED_DIRS.has(ent.name)) await walk(rel);
        } else if (ent.isFile()) files.push(rel);
      }
    };
    await walk('');
    return { files, git: false };
  }
}

async function gitInfo(root) {
  try {
    const { stdout } = await run('git', ['-C', root, 'log', '-n', '200', '--no-merges', '--no-show-signature', '--pretty=%s']);
    const subjects = stdout.split('\n').filter(Boolean);
    const conventional = subjects.filter((s) => /^\w+(\([^)]*\))?!?: /.test(s)).length;
    let branch = null;
    try {
      branch = (await run('git', ['-C', root, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])).stdout.trim().replace(/^origin\//, '');
    } catch {
      branch = (await run('git', ['-C', root, 'branch', '--show-current']).catch(() => ({ stdout: '' }))).stdout.trim() || null;
    }
    return { commits: subjects.length, conventionalShare: subjects.length ? conventional / subjects.length : 0, defaultBranch: branch };
  } catch {
    return null;
  }
}

export function readmeSummary(text) {
  if (!text) return null;
  const lines = text.replace(/<!--[\s\S]*?-->/g, '').split('\n');
  const para = [];
  let inCode = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('```')) inCode = !inCode;
    if (inCode || line.startsWith('```')) continue;
    if (!line) {
      if (para.length) break;
      continue;
    }
    if (/^(#|!\[|\[!\[|<|\||---|===|>?\s*\[!)/.test(line) || /^\[.*\]\(.*\)$/.test(line)) {
      if (para.length) break;
      continue;
    }
    para.push(line.replace(/^>\s*/, ''));
  }
  const s = para.join(' ').replace(/\*\*|__|`/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\](?!\()/g, '$1').replace(/(^|[\s(])_([^_]+)_(?=$|[\s.,;:!?)])/g, '$1$2').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  if (s.length <= 280) return s;
  // Too long: end on the last full sentence, or at least on a word boundary.
  const cut = s.slice(0, 280);
  const sentence = cut.match(/^[\s\S]*[.!?](?=\s|$)/);
  if (sentence && sentence[0].length >= 80) return sentence[0];
  return `${cut.slice(0, 277).replace(/\s+\S*$/, '')}...`;
}

export function makeTargets(text) {
  const targets = new Set();
  for (const m of text.matchAll(/^([A-Za-z0-9][\w.-]*)\s*:(?!=)/gm)) targets.add(m[1]);
  return [...targets].filter((t) => !t.startsWith('.') && !/\.(o|c|h|js|ts)$/.test(t));
}

export function workflowRuns(text) {
  const runs = [];
  for (const m of text.matchAll(/^[ \t]*-?[ \t]*run:[ \t]*(.+)$/gm)) {
    const cmd = m[1].trim().replace(/^["']|["']$/g, '');
    if (cmd && !/^[|>][-+]?$/.test(cmd) && !/^(echo|gh|curl|git|docker push)\b|\$\{\{|\$\{?GITHUB_|publish|upload/.test(cmd)) runs.push(cmd);
  }
  return runs;
}

function pmRunner(pm) {
  return { pnpm: (s) => (s === 'test' ? 'pnpm test' : `pnpm ${s}`), yarn: (s) => `yarn ${s}`, bun: (s) => `bun run ${s}`, npm: (s) => (s === 'test' || s === 'start' ? `npm ${s}` : `npm run ${s}`) }[pm];
}

/** Scans a repository root. */
export async function scan(root) {
  root = path.resolve(root);
  const listed = await listFiles(root);
  // Groundfile's own outputs must not change the scan, or a re-run would always look stale.
  const OWN = new Set(['AGENTS.md', 'CLAUDE.md', '.cursor/rules/groundfile.mdc', '.github/copilot-instructions.md']);
  const files = listed.files.filter((f) => !OWN.has(f));
  const { git } = listed;
  const has = (f) => files.includes(f);
  const fileSet = new Set(files);
  const facts = {
    root,
    name: path.basename(root),
    description: null,
    git,
    languages: [],
    stacks: [],
    frameworks: [],
    packageManager: null,
    commands: [],
    workspaces: [],
    layout: [],
    tests: { count: 0, patterns: [] },
    conventions: [],
    env: [],
    ci: { provider: null, runs: [] },
    doNotEdit: [],
    largeFiles: [],
    agentFiles: [],
    history: null,
    typed: false,
    usesEnv: false,
  };
  const cmd = (role, command, source) => {
    if (!facts.commands.some((c) => c.command === command)) facts.commands.push({ role, command, source });
  };

  // Languages by file count.
  const langCount = new Map();
  for (const f of files) {
    const ext = f.includes('.') ? f.split('.').pop().toLowerCase() : '';
    const lang = EXT_LANG[ext];
    if (lang && !/(^|\/)(vendor|dist|build|node_modules)\//.test(f)) langCount.set(lang, (langCount.get(lang) || 0) + 1);
  }
  const totalLang = [...langCount.values()].reduce((a, b) => a + b, 0) || 1;
  facts.languages = [...langCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([name, count]) => ({ name, files: count, share: Math.round((count / totalLang) * 100) }))
    .filter((l, i) => i === 0 || l.share >= 1);

  // README.
  const readme = files.find((f) => /^readme(\.md|\.mdx|\.rst|\.txt)?$/i.test(f));
  facts.readme = readme || null;
  facts.description = readmeSummary(readme ? await readText(path.join(root, readme)) : null);

  // JavaScript / TypeScript.
  const pkg = await readJson(path.join(root, 'package.json'));
  if (pkg) {
    facts.stacks.push('Node.js');
    if (pkg.name) facts.name = pkg.name;
    if (pkg.description && !facts.description) facts.description = pkg.description;
    const declared = typeof pkg.packageManager === 'string' ? pkg.packageManager.split('@')[0] : null;
    facts.packageManager = declared || (has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : has('bun.lockb') || has('bun.lock') ? 'bun' : 'npm');
    if (!pmRunner(facts.packageManager)) facts.packageManager = 'npm';
    const runScript = pmRunner(facts.packageManager);
    cmd('install', facts.packageManager === 'npm' ? 'npm install' : `${facts.packageManager} install`, 'package.json');
    for (const [name] of Object.entries(pkg.scripts || {})) {
      const role = SCRIPT_ROLES.find(([, re]) => re.test(name));
      if (role) cmd(role[0], runScript(name), 'package.json scripts');
    }
    const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
    for (const [dep, label] of FRAMEWORKS) {
      if (deps[dep] && !facts.frameworks.includes(label)) facts.frameworks.push(`${label}`);
    }
    facts.frameworkVersions = Object.fromEntries(FRAMEWORKS.filter(([d]) => deps[d]).map(([d, l]) => [l, String(deps[d]).replace(/^[\^~]/, '')]));
    if (deps.dotenv || deps['@t3-oss/env-nextjs'] || deps['@t3-oss/env-core']) facts.usesEnv = true;
    if (pkg.type === 'module') facts.conventions.push('ES modules (`"type": "module"`)');
    if (pkg.engines?.node) facts.conventions.push(`Node.js ${pkg.engines.node}`);
    const ws = Array.isArray(pkg.workspaces) ? pkg.workspaces : pkg.workspaces?.packages;
    if (ws) facts.workspaces.push(...ws);
  }
  const pnpmWs = await readText(path.join(root, 'pnpm-workspace.yaml'));
  if (pnpmWs) {
    for (const m of pnpmWs.matchAll(/^\s*-\s*['"]?([^'"\n#]+?)['"]?\s*$/gm)) if (!facts.workspaces.includes(m[1])) facts.workspaces.push(m[1]);
  }
  if (has('turbo.json')) facts.conventions.push('Turborepo task pipeline (`turbo.json`)');
  if (has('nx.json')) facts.conventions.push('Nx workspace (`nx.json`)');
  const tsconfig = await readText(path.join(root, 'tsconfig.json'));
  if (tsconfig) {
    facts.typed = true;
    if (/"strict"\s*:\s*true/.test(tsconfig)) facts.conventions.push('TypeScript strict mode is on');
  }

  // Python.
  const pyproject = await readText(path.join(root, 'pyproject.toml'));
  const requirements = await readText(path.join(root, 'requirements.txt'));
  if (pyproject || requirements || has('setup.py')) {
    facts.stacks.push('Python');
    const text = `${pyproject || ''}\n${requirements || ''}\n${(await readText(path.join(root, 'requirements-dev.txt'))) || ''}`.toLowerCase();
    const prefix = has('uv.lock') ? 'uv run ' : has('poetry.lock') ? 'poetry run ' : '';
    facts.packageManager ||= has('uv.lock') ? 'uv' : has('poetry.lock') ? 'poetry' : 'pip';
    cmd('install', has('uv.lock') ? 'uv sync' : has('poetry.lock') ? 'poetry install' : requirements ? 'pip install -r requirements.txt' : 'pip install -e .', 'Python project files');
    for (const [dep, label] of PY_FRAMEWORKS) if (new RegExp(`(^|[\\s"'\\[])${dep}\\b`).test(text)) facts.frameworks.push(label);
    if (facts.frameworks.includes('pytest') || files.some((f) => /(^|\/)test_[^/]+\.py$|_test\.py$/.test(f))) cmd('test', `${prefix}pytest`, 'pytest detected');
    if (facts.frameworks.includes('Ruff')) cmd('lint', `${prefix}ruff check .`, 'Ruff detected');
    if (facts.frameworks.includes('Ruff') && /\[tool\.ruff\.format\]|ruff format/.test(text)) cmd('format', `${prefix}ruff format .`, 'Ruff detected');
    if (facts.frameworks.includes('mypy')) {
      cmd('typecheck', `${prefix}mypy .`, 'mypy detected');
      facts.typed = true;
    }
    if (facts.frameworks.includes('Django') && has('manage.py')) cmd('dev', `${prefix}python manage.py runserver`, 'manage.py');
    if (text.includes('python-dotenv')) facts.usesEnv = true;
  }

  // Go.
  const gomod = await readText(path.join(root, 'go.mod'));
  if (gomod) {
    facts.stacks.push('Go');
    facts.typed = true;
    const mod = gomod.match(/^module\s+(\S+)/m);
    const ver = gomod.match(/^go\s+(\S+)/m);
    if (mod) facts.conventions.push(`Go module \`${mod[1]}\`${ver ? `, Go ${ver[1]}` : ''}`);
    cmd('build', 'go build ./...', 'go.mod');
    cmd('test', 'go test ./...', 'go.mod');
    cmd('lint', files.some((f) => /^\.golangci\.ya?ml$/.test(f)) ? 'golangci-lint run' : 'go vet ./...', 'go.mod');
    cmd('format', 'gofmt -w .', 'go.mod');
  }

  // Rust.
  if (has('Cargo.toml')) {
    facts.stacks.push('Rust');
    facts.typed = true;
    cmd('build', 'cargo build', 'Cargo.toml');
    cmd('test', 'cargo test', 'Cargo.toml');
    cmd('lint', 'cargo clippy --all-targets -- -D warnings', 'Cargo.toml');
    cmd('format', 'cargo fmt', 'Cargo.toml');
  }

  // Dart / Flutter.
  const pubspec = await readText(path.join(root, 'pubspec.yaml'));
  if (pubspec) {
    const flutter = /^\s+flutter:\s*$/m.test(pubspec) || /sdk:\s*flutter/.test(pubspec);
    facts.stacks.push(flutter ? 'Flutter' : 'Dart');
    facts.typed = true;
    const tool = flutter ? 'flutter' : 'dart';
    cmd('install', `${tool} pub get`, 'pubspec.yaml');
    cmd('test', `${tool} test`, 'pubspec.yaml');
    cmd('lint', `${tool} analyze`, 'pubspec.yaml');
    cmd('format', 'dart format .', 'pubspec.yaml');
    if (/build_runner/.test(pubspec)) {
      cmd('codegen', 'dart run build_runner build --delete-conflicting-outputs', 'build_runner in pubspec.yaml');
      facts.doNotEdit.push('`*.g.dart` and `*.freezed.dart` (generated by build_runner)');
    }
  }

  // PHP.
  const composer = await readJson(path.join(root, 'composer.json'));
  if (composer) {
    facts.stacks.push('PHP');
    cmd('install', 'composer install', 'composer.json');
    if (composer.require?.['laravel/framework']) {
      facts.frameworks.push('Laravel');
      cmd('test', 'php artisan test', 'Laravel');
      cmd('dev', 'php artisan serve', 'Laravel');
    }
    for (const name of Object.keys(composer.scripts || {})) {
      const role = SCRIPT_ROLES.find(([, re]) => re.test(name));
      if (role) cmd(role[0], `composer ${name}`, 'composer.json scripts');
    }
  }

  // Ruby.
  const gemfile = await readText(path.join(root, 'Gemfile'));
  if (gemfile) {
    facts.stacks.push('Ruby');
    cmd('install', 'bundle install', 'Gemfile');
    if (/gem ['"]rails['"]/.test(gemfile)) {
      facts.frameworks.push('Rails');
      cmd('dev', 'bin/rails server', 'Rails');
    }
    cmd('test', /rspec/.test(gemfile) ? 'bundle exec rspec' : 'bin/rails test', 'Gemfile');
    if (/rubocop/.test(gemfile)) cmd('lint', 'bundle exec rubocop', 'Gemfile');
  }

  // JVM.
  if (has('gradlew') || has('build.gradle') || has('build.gradle.kts')) {
    facts.stacks.push('JVM (Gradle)');
    facts.typed = true;
    const g = has('gradlew') ? './gradlew' : 'gradle';
    cmd('build', `${g} build`, 'Gradle');
    cmd('test', `${g} test`, 'Gradle');
  } else if (has('pom.xml')) {
    facts.stacks.push('JVM (Maven)');
    facts.typed = true;
    cmd('build', has('mvnw') ? './mvnw package' : 'mvn package', 'pom.xml');
    cmd('test', has('mvnw') ? './mvnw test' : 'mvn test', 'pom.xml');
  }

  // .NET.
  if (files.some((f) => /\.(csproj|fsproj|sln)$/.test(f))) {
    facts.stacks.push('.NET');
    facts.typed = true;
    cmd('build', 'dotnet build', '.csproj/.sln');
    cmd('test', 'dotnet test', '.csproj/.sln');
    cmd('format', 'dotnet format', '.csproj/.sln');
  }

  // Makefile.
  const makefile = await readText(path.join(root, 'Makefile'));
  if (makefile) {
    for (const t of makeTargets(makefile)) {
      const role = { build: 'build', test: 'test', check: 'test', lint: 'lint', fmt: 'format', format: 'format', run: 'dev', dev: 'dev', install: 'install', setup: 'install' }[t];
      if (role) cmd(role, `make ${t}`, 'Makefile');
    }
  }

  // Docker.
  if (files.some((f) => /(^|\/)Dockerfile$/.test(f))) facts.conventions.push('Container build via `Dockerfile`');
  const compose = files.find((f) => /^(docker-)?compose\.ya?ml$/.test(f));
  if (compose) cmd('services', `docker compose up -d`, compose);

  // Swift (no other manifest).
  if (has('Package.swift')) {
    facts.stacks.push('Swift');
    facts.typed = true;
    cmd('build', 'swift build', 'Package.swift');
    cmd('test', 'swift test', 'Package.swift');
  }

  // CI.
  const workflows = files.filter((f) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(f));
  if (workflows.length) {
    facts.ci.provider = 'GitHub Actions';
    facts.ci.files = workflows;
    for (const wf of workflows) for (const r of workflowRuns((await readText(path.join(root, wf))) || '')) if (!facts.ci.runs.includes(r)) facts.ci.runs.push(r);
    facts.ci.runs = facts.ci.runs.slice(0, 12);
  } else if (has('.gitlab-ci.yml')) facts.ci.provider = 'GitLab CI';
  else if (has('.circleci/config.yml')) facts.ci.provider = 'CircleCI';
  else if (has('azure-pipelines.yml')) facts.ci.provider = 'Azure Pipelines';
  else if (has('bitbucket-pipelines.yml')) facts.ci.provider = 'Bitbucket Pipelines';

  // Env vars: names only, values never leave the file.
  const envExample = files.find((f) => /^\.env\.(example|sample|template|dist)$/.test(f) || f === 'example.env');
  if (envExample) {
    facts.envFile = envExample;
    const text = (await readText(path.join(root, envExample))) || '';
    for (const m of text.matchAll(/^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=/gm)) facts.env.push(m[1]);
  }
  if (!facts.usesEnv) facts.usesEnv = files.some((f) => /^\.env(\.|$)/.test(f)) || facts.env.length > 0;

  // Formatting and lint config.
  const editorconfig = await readText(path.join(root, '.editorconfig'));
  if (editorconfig) {
    const style = editorconfig.match(/indent_style\s*=\s*(\w+)/);
    const size = editorconfig.match(/indent_size\s*=\s*(\d+)/);
    if (style) facts.conventions.push(`Indent with ${style[1] === 'tab' ? 'tabs' : 'spaces'}${size ? ` (${size[1]})` : ''} per \`.editorconfig\``);
  }
  const lintConfigs = files.filter((f) => /^(\.?eslint\.config\.[mc]?[jt]s|\.eslintrc(\.\w+)?|biome\.jsonc?|\.prettierrc(\.\w+)?|prettier\.config\.[mc]?js|ruff\.toml|\.ruff\.toml|\.golangci\.ya?ml|rustfmt\.toml|analysis_options\.yaml|\.rubocop\.yml|\.swiftlint\.yml|\.stylelintrc(\.\w+)?)$/.test(f));
  if (lintConfigs.length) facts.conventions.push(`Lint/format config: ${lintConfigs.map((f) => `\`${f}\``).join(', ')}`);
  facts.lintConfigs = lintConfigs;

  // Tests.
  const testRe = /(^|\/)(__tests__|tests?|spec|e2e)\/|\.(test|spec)\.[a-z]+$|_test\.(go|py|dart|exs)$|(^|\/)test_[^/]+\.py$|Tests?\.(cs|java|kt|swift)$/;
  const testFiles = files.filter((f) => testRe.test(f) && !/(^|\/)(node_modules|vendor|fixtures?)\//.test(f));
  facts.tests.count = testFiles.length;
  const patterns = new Map();
  for (const f of testFiles) {
    const p = f.match(/\.(test|spec)\.[a-z]+$/)?.[0] ? `*${f.match(/\.(test|spec)\.[a-z]+$/)[0]}` :
      f.match(/_test\.\w+$/) ? `*${f.match(/_test\.\w+$/)[0]}` : `${f.split('/').slice(0, f.split('/').findIndex((s) => /^(__tests__|tests?|spec|e2e)$/.test(s)) + 1).join('/')}/`;
    patterns.set(p, (patterns.get(p) || 0) + 1);
  }
  facts.tests.patterns = [...patterns.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([p]) => p).filter((p) => p !== '/');

  // Layout: top-level directories with file counts.
  const dirs = new Map();
  for (const f of files) {
    if (!f.includes('/')) continue;
    const top = f.split('/')[0];
    if (top.startsWith('.') && top !== '.github') continue;
    dirs.set(top, (dirs.get(top) || 0) + 1);
  }
  facts.layout = [...dirs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14)
    .map(([dir, count]) => ({ dir, files: count, purpose: KNOWN_DIRS[dir] || null }))
    .sort((a, b) => a.dir.localeCompare(b.dir));
  for (const base of ['apps', 'packages', 'services']) {
    if (!dirs.has(base)) continue;
    const subs = [...new Set(files.filter((f) => f.startsWith(`${base}/`) && f.split('/').length > 2).map((f) => f.split('/')[1]))];
    const entry = facts.layout.find((l) => l.dir === base);
    if (entry) entry.children = subs.slice(0, 12);
  }

  // Things agents should not hand-edit.
  const lockfiles = ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb', 'poetry.lock', 'uv.lock', 'Cargo.lock', 'go.sum', 'composer.lock', 'Gemfile.lock', 'pubspec.lock'].filter(has);
  if (lockfiles.length) facts.doNotEdit.push(`Lockfiles (${lockfiles.map((l) => `\`${l}\``).join(', ')}): change them through the package manager`);
  const generated = files.filter((f) => /(^|\/)(__generated__|generated|gen)\/|\.gen\.[a-z]+$|\.generated\.[a-z]+$|\.pb\.go$|_pb2\.py$/.test(f));
  if (generated.length) facts.doNotEdit.push(`Generated code (${[...new Set(generated.map((f) => f.replace(/[^/]+$/, '')))].slice(0, 3).map((d) => `\`${d || './'}\``).join(', ')}): regenerate instead`);
  const migrations = [...new Set(files.filter((f) => /(^|\/)migrations\//.test(f)).map((f) => f.slice(0, f.indexOf('migrations/') + 10)))];
  if (migrations.length) facts.doNotEdit.push(`Existing migrations in ${migrations.slice(0, 3).map((m) => `\`${m}/\``).join(', ')}: add a new migration instead of editing applied ones`);
  if (has('CHANGELOG.md')) facts.conventions.push('Keep `CHANGELOG.md` updated for user-facing changes');

  // Large tracked files that waste an agent's context.
  if (files.length <= 20000) {
    const sizes = await Promise.all(files.map(async (f) => ({ f, size: (await lstat(path.join(root, f)).catch(() => ({ size: 0 }))).size })));
    facts.largeFiles = sizes.filter((s) => s.size > 1024 * 1024 && !/\.(png|jpe?g|gif|webp|mp4|mov|zip|pdf|woff2?|ttf|ico)$/i.test(s.f))
      .sort((a, b) => b.size - a.size).slice(0, 5).map((s) => ({ path: s.f, mb: Math.round((s.size / 1048576) * 10) / 10 }));
  }

  // Existing agent context files.
  for (const f of ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', '.cursorrules', '.windsurfrules', '.github/copilot-instructions.md']) if (listed.files.includes(f)) facts.agentFiles.push(f);
  if (files.some((f) => f.startsWith('.cursor/rules/'))) facts.agentFiles.push('.cursor/rules/');

  facts.history = await gitInfo(root);
  if (facts.history?.conventionalShare >= 0.6) facts.conventions.push('Commit messages follow Conventional Commits (`feat:`, `fix:`, ...)');
  facts.fileCount = files.length;
  facts.frameworks = [...new Set(facts.frameworks)];
  return facts;
}
