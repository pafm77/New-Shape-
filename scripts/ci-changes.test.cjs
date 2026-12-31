'use strict';
// The filter must only skip a job when every change since the last tested commit
// is in files that job never reads.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SCRIPT = path.join(__dirname, 'ci-changes.sh');

function repository(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-ci-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir }).toString().trim();
  git('init', '-q');
  const commit = (...files) => {
    for (const file of files) {
      fs.mkdirSync(path.join(dir, path.dirname(file)), { recursive: true });
      fs.appendFileSync(path.join(dir, file), 'x\n');
    }
    git('add', '-A');
    git('commit', '-q', '--allow-empty', '-m', 'c');
    return git('rev-parse', 'HEAD');
  };
  const decide = (base, head, full = 'false') => Object.fromEntries(
    execFileSync('bash', [SCRIPT], { cwd: dir, env: { ...process.env, BASE: base, HEAD: head, FULL_CI: full } })
      .toString().trim().split('\n').map((line) => line.split('=')));
  return { git, commit, decide, dir };
}
const run = (web, data, android, full = 'false') => ({ web, data, android, full });
const ALL = run('true', 'true', 'true');

test('without a known tested commit everything runs', (t) => {
  const { commit, decide } = repository(t);
  const head = commit('docs/a.md');
  assert.deepEqual(decide('', head), ALL);
  assert.deepEqual(decide('0'.repeat(40), head), ALL);
});

test('each kind of change runs the jobs that read it', (t) => {
  const { commit, decide } = repository(t);
  const cases = [
    [['docs/a.md', 'README.md', 'web/README.md'], run('false', 'false', 'false')],
    [['web/src/components/A.tsx'], run('true', 'false', 'false')],
    [['web/src/services/a.ts'], run('true', 'true', 'false')],
    [['app/src/main/A.kt', 'gradle/libs.versions.toml'], run('false', 'false', 'true')],
    [['firestore.rules'], run('true', 'true', 'false')],
    [['security/a.test.cjs'], run('true', 'true', 'false')],
    [['scripts/android-emulator-smoke.sh'], run('false', 'false', 'true')],
    [['.github/workflows/x.yml'], ALL],
    [['some-new-file.json'], ALL],
    [['.env.example'], ALL],
  ];
  let base = commit('start');
  for (const [files, expected] of cases) {
    const head = commit(...files);
    assert.deepEqual(decide(base, head), expected, files.join(' '));
    base = head;
  }
});

test('changes from a cancelled run are still tested by the next one', (t) => {
  const { commit, decide } = repository(t);
  const tested = commit('start');
  commit('app/src/main/A.kt'); // its run was cancelled by the next push
  const head = commit('docs/a.md');
  assert.deepEqual(decide(tested, head), run('false', 'false', 'true'));
});

test('a file moved out of a folder still counts for that folder', (t) => {
  const { git, commit, decide } = repository(t);
  const base = commit('app/src/main/A.kt');
  git('mv', 'app/src/main/A.kt', 'A.md');
  git('commit', '-q', '-m', 'move');
  assert.equal(decide(base, git('rev-parse', 'HEAD')).android, 'true');
});

test('a full run runs everything, even with no changes', (t) => {
  const { commit, decide } = repository(t);
  const head = commit('start');
  assert.deepEqual(decide(head, head, 'true'), run('true', 'true', 'true', 'true'));
});
