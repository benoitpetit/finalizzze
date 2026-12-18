import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, lstatSync, realpathSync, existsSync, readFileSync, writeFileSync, copyFileSync, symlinkSync, readlinkSync, cpSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = join(ROOT, 'scripts/install.sh');
const SKILLS = readdirSync(join(ROOT, 'skills'));

const CLIENTS = {
  agents: '.agents/skills',
  hermes: '.hermes/skills',
  opencode: '.config/opencode/skills',
  pi: '.pi/agent/skills',
  codex: '.codex/skills',
  claude: '.claude/skills',
  cursor: '.cursor/skills',
  copilot: '.copilot/skills',
  gemini: '.gemini/skills',
  goose: '.config/agents/skills',
  amp: '.config/agents/skills',
  roo: '.roo/skills',
  kiro: '.kiro/skills',
  factory: '.factory/skills',
  junie: '.junie/skills',
  letta: '.letta/skills',
  mistral: '.vibe/skills',
  tabnine: '.tabnine/agent/skills',
  openhands: '.agents/skills',
  openclaw: '.openclaw/skills',
};
const UNIQUE_DIRS = [...new Set(Object.values(CLIENTS))];

const ALIASES = {
  'opencode-desktop': 'opencode',
  'codex-desktop': 'codex',
  chatgpt: 'codex',
  'claude-code': 'claude',
  'hermes-desktop': 'hermes',
  vscode: 'copilot',
  vibe: 'mistral',
  universal: 'agents',
};

const dest = () => mkdtempSync(join(tmpdir(), 'finalizzze-install-'));
const homeEnv = (home) => ({
  HOME: home,
  HERMES_HOME: join(home, '.hermes'),
  CODEX_HOME: join(home, '.codex'),
  PI_CODING_AGENT_DIR: join(home, '.pi/agent'),
});
const install = (args, options = {}) => {
  const env = { ...process.env, ...options.env };
  if (options.env && options.env.HOME) {
    env.HERMES_HOME = options.env.HERMES_HOME ?? join(options.env.HOME, '.hermes');
    env.CODEX_HOME = options.env.CODEX_HOME ?? join(options.env.HOME, '.codex');
    env.PI_CODING_AGENT_DIR = options.env.PI_CODING_AGENT_DIR ?? join(options.env.HOME, '.pi/agent');
  }
  return spawnSync('bash', [SCRIPT, ...args], { encoding: 'utf8', env });
};

test('symlinks every skill into the destination', () => {
  const d = dest();
  const r = install(['--dest', d]);
  assert.equal(r.status, 0, r.stderr);
  for (const s of SKILLS) {
    const p = join(d, s);
    assert.ok(lstatSync(p).isSymbolicLink(), `${s} should be a symlink`);
    assert.equal(realpathSync(p), realpathSync(join(ROOT, 'skills', s)));
  }
});
test('is idempotent', () => {
  const d = dest();
  assert.equal(install(['--dest', d]).status, 0);
  assert.equal(install(['--dest', d]).status, 0);
});
test('--copy copies real directories', () => {
  const d = dest();
  const r = install(['--dest', d, '--copy']);
  assert.equal(r.status, 0, r.stderr);
  for (const s of SKILLS) assert.ok(lstatSync(join(d, s)).isDirectory(), `${s} should be a real dir`);
});
test('refuses to overwrite a real directory without --force', () => {
  const d = dest();
  mkdirSync(join(d, 'finalizzze'));
  const r = install(['--dest', d]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /finalizzze/);
  const f = install(['--dest', d, '--force']);
  assert.equal(f.status, 0, f.stderr);
});

test('a regular file at a skill target is a conflict, with no partial install', () => {
  const d = dest();
  writeFileSync(join(d, 'finalizzze-audit'), 'occupied');
  const r = install(['--dest', d]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /conflict:.*finalizzze-audit/);
  assert.ok(!existsSync(join(d, 'finalizzze')), 'no skill may be installed before the conflict');

  const f = install(['--dest', d, '--force']);
  assert.equal(f.status, 0, f.stderr);
  assert.ok(lstatSync(join(d, 'finalizzze-audit')).isSymbolicLink(), '--force replaces the file');
});

test('a foreign symlink at a skill target is a conflict without --force', () => {
  const d = dest();
  const elsewhere = mkdtempSync(join(tmpdir(), 'finalizzze-elsewhere-'));
  symlinkSync(elsewhere, join(d, 'finalizzze-git'));
  const r = install(['--dest', d]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /conflict:.*finalizzze-git/);
  assert.equal(readlinkSync(join(d, 'finalizzze-git')), elsewhere, 'foreign link untouched');

  const f = install(['--dest', d, '--force']);
  assert.equal(f.status, 0, f.stderr);
  assert.equal(readlinkSync(join(d, 'finalizzze-git')), join(ROOT, 'skills/finalizzze-git'));
});

test('--help lists the installer options', () => {
  const r = install(['--help']);
  assert.equal(r.status, 0);
  for (const flag of ['--dest', '--copy', '--force', '--dry-run', '--agents', '--all', '--bundle', '--list']) {
    assert.match(r.stdout, new RegExp(flag));
  }
});

test('--list shows supported clients and detection', () => {
  const home = mkdtempSync(join(tmpdir(), 'finalizzze-home-'));
  mkdirSync(join(home, '.config/opencode'), { recursive: true });
  mkdirSync(join(home, '.codex'), { recursive: true });
  const r = install(['--list'], { env: homeEnv(home) });
  assert.equal(r.status, 0, r.stderr);
  for (const client of Object.keys(CLIENTS)) {
    assert.match(r.stdout, new RegExp(`^\\s*${client}\\s`, 'm'), `${client} missing from --list`);
  }
  assert.match(r.stdout, /claude-desktop/);
  assert.match(r.stdout, /opencode.*detected/);
  assert.match(r.stdout, /hermes.*-\s*$/m);
});

test('--dry-run writes nothing', () => {
  const parent = mkdtempSync(join(tmpdir(), 'finalizzze-dry-'));
  const d = join(parent, 'dest');
  const r = install(['--dest', d, '--dry-run']);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!existsSync(d));
  assert.match(r.stdout, /DRY RUN/);
  assert.match(r.stdout, /link\s+finalizzze/);
});

test('refuses an incomplete skill set before creating the destination', () => {
  const root = mkdtempSync(join(tmpdir(), 'finalizzze-bad-'));
  mkdirSync(join(root, 'skills', 'good'), { recursive: true });
  mkdirSync(join(root, 'skills', 'broken'), { recursive: true });
  mkdirSync(join(root, 'scripts'), { recursive: true });
  writeFileSync(join(root, 'skills', 'good', 'SKILL.md'), '# good\n');
  copyFileSync(SCRIPT, join(root, 'scripts', 'install.sh'));

  const r = spawnSync('bash', [join(root, 'scripts', 'install.sh'), '--dest', join(root, 'dest')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /skill 'broken' has no SKILL\.md/);
  assert.ok(!existsSync(join(root, 'dest')));
});

test('checks every destination before changing anything', () => {
  const d = dest();
  mkdirSync(join(d, 'finalizzze'));
  writeFileSync(join(d, 'finalizzze', 'keep.txt'), 'important');

  const r = install(['--dest', d]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /conflict:.*finalizzze/);
  assert.equal(readFileSync(join(d, 'finalizzze', 'keep.txt'), 'utf8'), 'important');
  assert.ok(!existsSync(join(d, 'finalizzze-audit')));
});

test('leaves every destination untouched when one target conflicts', () => {
  const home = mkdtempSync(join(tmpdir(), 'finalizzze-home-'));
  mkdirSync(join(home, '.config/opencode/skills/finalizzze'), { recursive: true });
  writeFileSync(join(home, '.config/opencode/skills/finalizzze/keep.txt'), 'important');
  mkdirSync(join(home, '.claude/skills'), { recursive: true });

  const r = install([], { env: homeEnv(home) });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /conflict:.*opencode/);
  assert.equal(readFileSync(join(home, '.config/opencode/skills/finalizzze/keep.txt'), 'utf8'), 'important');
  assert.ok(!existsSync(join(home, '.claude/skills/finalizzze')));
});

test('--dry-run reports a conflict without touching it', () => {
  const d = dest();
  mkdirSync(join(d, 'finalizzze'));
  writeFileSync(join(d, 'finalizzze', 'keep.txt'), 'important');

  const r = install(['--dest', d, '--dry-run']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /conflict/);
  assert.equal(readFileSync(join(d, 'finalizzze', 'keep.txt'), 'utf8'), 'important');
});

test('reports an already complete install without changing it', () => {
  const d = dest();
  assert.equal(install(['--dest', d]).status, 0);
  const r = install(['--dest', d]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /already up to date/);
  assert.match(r.stdout, /Nothing to do/);
});

test('auto-detects every installed client', () => {
  const home = mkdtempSync(join(tmpdir(), 'finalizzze-home-'));
  const markers = ['.config/opencode', '.claude', '.codex', '.cursor', '.pi/agent', '.hermes', '.copilot', '.gemini', '.config/goose', '.roo', '.kiro', '.factory', '.junie', '.letta', '.vibe', '.tabnine', '.openhands', '.openclaw'];
  for (const dir of markers) mkdirSync(join(home, dir), { recursive: true });

  const r = install([], { env: homeEnv(home) });
  assert.equal(r.status, 0, r.stderr);
  for (const rel of UNIQUE_DIRS) {
    assert.ok(lstatSync(join(home, rel, 'finalizzze')).isSymbolicLink(), `${rel} should get finalizzze`);
  }
});

test('auto-detects desktop-only installs', () => {
  const home = mkdtempSync(join(tmpdir(), 'finalizzze-home-'));
  mkdirSync(join(home, '.config/ai.opencode.desktop'), { recursive: true });
  mkdirSync(join(home, '.config/Codex'), { recursive: true });

  const r = install([], { env: homeEnv(home) });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(lstatSync(join(home, '.config/opencode/skills/finalizzze')).isSymbolicLink());
  assert.ok(lstatSync(join(home, '.codex/skills/finalizzze')).isSymbolicLink());
});

test('auto defaults to the shared ~/.agents/skills when no client is detected', () => {
  const home = mkdtempSync(join(tmpdir(), 'finalizzze-home-'));
  const r = install([], { env: homeEnv(home) });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(lstatSync(join(home, '.agents/skills/finalizzze')).isSymbolicLink());
  assert.ok(!existsSync(join(home, '.config/opencode/skills/finalizzze')));
  assert.ok(!existsSync(join(home, '.claude/skills/finalizzze')));
  assert.ok(!existsSync(join(home, '.codex/skills/finalizzze')));
});

test('--agents all installs into every supported client', () => {
  const home = mkdtempSync(join(tmpdir(), 'finalizzze-home-'));
  const r = install(['--agents', 'all'], { env: homeEnv(home) });
  assert.equal(r.status, 0, r.stderr);
  for (const rel of UNIQUE_DIRS) {
    assert.ok(lstatSync(join(home, rel, 'finalizzze')).isSymbolicLink(), `${rel} should get finalizzze`);
  }
});

test('--all is the same as --agents all', () => {
  const home = mkdtempSync(join(tmpdir(), 'finalizzze-home-'));
  const r = install(['--all'], { env: homeEnv(home) });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(lstatSync(join(home, '.claude/skills/finalizzze')).isSymbolicLink());
  assert.ok(lstatSync(join(home, '.hermes/skills/finalizzze')).isSymbolicLink());
});

for (const [client, rel] of Object.entries(CLIENTS)) {
  test(`--agents ${client} installs into ${rel}`, () => {
    const home = mkdtempSync(join(tmpdir(), 'finalizzze-home-'));
    const r = install(['--agents', client], { env: homeEnv(home) });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(lstatSync(join(home, rel, 'finalizzze')).isSymbolicLink(), `${client} should install into ${rel}`);
  });
}

for (const [alias, client] of Object.entries(ALIASES)) {
  test(`alias ${alias} maps to ${client}`, () => {
    const home = mkdtempSync(join(tmpdir(), 'finalizzze-home-'));
    const r = install(['--agents', alias], { env: homeEnv(home) });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(lstatSync(join(home, CLIENTS[client], 'finalizzze')).isSymbolicLink());
  });
}

test('--agents claude-desktop points to --bundle', () => {
  const home = mkdtempSync(join(tmpdir(), 'finalizzze-home-'));
  const r = install(['--agents', 'claude-desktop'], { env: homeEnv(home) });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--bundle/);
});

test('--agents selects a subset', () => {
  const home = mkdtempSync(join(tmpdir(), 'finalizzze-home-'));
  const r = install(['--agents', 'opencode,claude'], { env: homeEnv(home) });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(lstatSync(join(home, '.config/opencode/skills/finalizzze')).isSymbolicLink());
  assert.ok(lstatSync(join(home, '.claude/skills/finalizzze')).isSymbolicLink());
  assert.ok(!existsSync(join(home, '.codex/skills/finalizzze')));
});

test('--dest and --agents are mutually exclusive', () => {
  const d = dest();
  const r = install(['--dest', d, '--agents', 'opencode']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /mutually exclusive/);
});

test('refuses a destination inside the skills source', () => {
  const r = install(['--dest', join(ROOT, 'skills')]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /refusing/);
});

test('copy mode replaces symlink targets with real directories', () => {
  const d = dest();
  assert.equal(install(['--dest', d]).status, 0);
  const r = install(['--dest', d, '--copy']);
  assert.equal(r.status, 0, r.stderr);
  for (const s of SKILLS) assert.ok(lstatSync(join(d, s)).isDirectory(), `${s} should be a real directory`);
});

test('copy mode is idempotent', () => {
  const d = dest();
  assert.equal(install(['--dest', d, '--copy']).status, 0);
  const r = install(['--dest', d, '--copy']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /already up to date/);
  assert.match(r.stdout, /Nothing to do/);
});

test('--bundle writes Claude Desktop and claude.ai upload ZIPs', () => {
  const parent = mkdtempSync(join(tmpdir(), 'finalizzze-bundle-'));
  const out = join(parent, 'out');
  const r = install(['--bundle', out]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(out, 'README.txt')));
  assert.ok(existsSync(join(out, 'finalizzze-plugin.zip')));
  for (const s of SKILLS) assert.ok(existsSync(join(out, `${s}.zip`)), `${s}.zip missing`);

  const plugin = spawnSync('unzip', ['-Z1', join(out, 'finalizzze-plugin.zip')], { encoding: 'utf8' });
  assert.equal(plugin.status, 0, plugin.stderr);
  assert.match(plugin.stdout, /\.claude-plugin\/plugin\.json/);
  assert.match(plugin.stdout, /skills\/finalizzze\/SKILL\.md/);
  assert.match(plugin.stdout, /README\.md/);

  const one = spawnSync('unzip', ['-Z1', join(out, 'finalizzze.zip')], { encoding: 'utf8' });
  assert.equal(one.status, 0, one.stderr);
  assert.match(one.stdout, /^finalizzze\/SKILL\.md$/m);
});

test('--bundle cannot be combined with install options', () => {
  const parent = mkdtempSync(join(tmpdir(), 'finalizzze-bundle-'));
  const r = install(['--bundle', join(parent, 'out'), '--copy']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /cannot be combined/);
});

test('--version matches package.json and the Claude plugin bundle', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.version, 'package.json must carry the version');

  const r = install(['--version']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, new RegExp(pkg.version.replace(/\./g, '\\.')));

  const out = join(mkdtempSync(join(tmpdir(), 'finalizzze-bundle-')), 'out');
  assert.equal(install(['--bundle', out]).status, 0);
  const plugin = spawnSync('unzip', ['-p', join(out, 'finalizzze-plugin.zip'), '.claude-plugin/plugin.json'], { encoding: 'utf8' });
  assert.equal(JSON.parse(plugin.stdout).version, pkg.version);
});

test('--bundle is reproducible with SOURCE_DATE_EPOCH', () => {
  const clone = mkdtempSync(join(tmpdir(), 'finalizzze-clone-'));
  cpSync(join(ROOT, 'skills'), join(clone, 'skills'), { recursive: true });
  cpSync(join(ROOT, 'scripts'), join(clone, 'scripts'), { recursive: true });
  cpSync(join(ROOT, 'package.json'), join(clone, 'package.json'));

  const env = { ...process.env, SOURCE_DATE_EPOCH: '1700000000' };
  const bundle = (out) => {
    const r = spawnSync('bash', [join(clone, 'scripts/install.sh'), '--bundle', out], { encoding: 'utf8', env });
    assert.equal(r.status, 0, r.stderr);
  };
  const outs = [0, 1].map(() => join(mkdtempSync(join(tmpdir(), 'finalizzze-bundle-')), 'out'));
  bundle(outs[0]);
  // A different mtime must not change the archive when SOURCE_DATE_EPOCH is set.
  const file = join(clone, 'skills/finalizzze/SKILL.md');
  utimesSync(file, new Date('2020-01-01'), new Date('2020-01-01'));
  bundle(outs[1]);

  const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
  for (const f of ['finalizzze-plugin.zip', 'finalizzze.zip']) {
    assert.equal(sha(join(outs[0], f)), sha(join(outs[1], f)), `${f} differs between two runs`);
  }
});

test('runs from any working directory', () => {
  const d = dest();
  const cwd = mkdtempSync(join(tmpdir(), 'finalizzze-cwd-'));
  const r = spawnSync('bash', [SCRIPT, '--dest', d], { encoding: 'utf8', cwd });
  assert.equal(r.status, 0, r.stderr);
});
