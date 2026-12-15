const {test} = require('node:test');
const assert = require('node:assert/strict');
const {mkdtempSync,writeFileSync,readFileSync,rmSync} = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {spawnSync} = require('node:child_process');

const limited = 'Received status code 429 from server';
const missing = 'Plugin [id: synthetic] was not found in any of the following sources:';
const compilation = '> Task :app:compileDebugKotlin FAILED';

for (const [name,failures,attempts,exit] of [
  ['first build succeeds',[],1,0],
  ['ordinary build failure',[compilation],1,1],
  ['compiler failure after rate limit',[limited,compilation],2,1],
  ['rate limit clears',[limited,limited],3,0],
  ['rate limit persists',[limited,limited,limited],3,1],
  ['plugin lookup recovers',[missing,missing],3,0],
  ['plugin lookup fails three times',[missing,missing,missing],3,1],
]) test(name, t=>{
  const dir = mkdtempSync(join(tmpdir(),'ns-build-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  // A local stand-in records the command line, never invokes Gradle or waits.
  writeFileSync(join(dir,'sleep'),'#!/bin/sh\necho "$1" >> delays\n',{mode:0o700});
  writeFileSync(join(dir,'gradlew'),[
    'echo "$*" >> attempts',
    'n=$(wc -l <attempts)',
    'if test "$n" -gt "$(wc -l <failures)"; then exit 0; fi',
    'sed -n "${n}p" failures',
    'exit 1'
  ].join('\n'));
  writeFileSync(join(dir,'failures'),failures.map(s=>s+'\n').join(''));
  const {status,stdout} = spawnSync('bash',[join(__dirname,'check-android-build.sh'),'unit'],{
    cwd:dir,env:{RUNNER_TEMP:dir,PATH:dir+':'+process.env.PATH},encoding:'utf8',timeout:10000
  });
  const commands = readFileSync(join(dir,'attempts'),'utf8').trim().split('\n');
  assert.equal(commands.length,attempts);
  assert.equal(status,exit);
  for (const command of commands) assert.match(command,/^:app:assembleDebug :app:testDebugUnitTest /);
  if (attempts>1) {
    assert.match(commands[1],/--max-workers=2$/);
    assert.equal(readFileSync(join(dir,'delays'),'utf8'),attempts===2?'20\n':'20\n75\n');
  }
  if (attempts===3) assert.match(commands[2],/--max-workers=1$/);
  if (exit && failures.at(-1)===missing) assert.match(stdout,/::error::Plugin resolution/);
});
