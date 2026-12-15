// The Vite middleware has emulator-only privileges. Do not ship it to clients.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const assets = new URL('../dist/assets/',import.meta.url);
const files = readdirSync(assets).filter(name=>name.endsWith('.js'));
const forbidden = ['withSecurityRulesDisabled','nsAgendaReader','nsWeekWriter','student-week-emulator.mjs','student_attempts',
  'student_registrations','emulator-only','initializeTestEnvironment','student-access-emulator.cjs'];
let client = false;
for (const name of files) {
  const bundle = readFileSync(new URL(name,assets),'utf8');
  assert.ok(!forbidden.some(marker=>bundle.includes(marker)),'Privileged emulator marker in browser assets');
  client ||= bundle.includes('/__ns/student');
}
assert.ok(client,'Student portal client missing from web build');
console.log('PASS: checked '+files.length+' browser assets for emulator service markers');
