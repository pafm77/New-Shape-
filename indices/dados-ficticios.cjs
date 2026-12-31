'use strict';
// A fictional studio in the shape of a backup copy, for the tests.
const NOW = Date.UTC(2027, 0, 13, 12); // a Wednesday
const DAY = 24 * 60 * 60 * 1000;
const STUDIO = 'estudio-ficticio';

const value = (v) => (typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? { integerValue: String(v) }
    : { stringValue: v });

function fictionalStudio() {
  const documents = [];
  const add = (collection, id, fields) => documents.push({
    path: `users/${STUDIO}/${collection}/${id}`,
    fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, value(v)])),
  });
  const pad = 'x'.repeat(200);
  add('settings', 'studio', { userId: STUDIO });
  for (let c = 0; c < 40; c += 1) {
    const clientId = `aluno-ficticio-${c}`;
    add('clients', clientId, { name: `Nome Fictício ${c}`, phone: `91000000${c}`, pad });
    for (let i = 0; i < 40; i += 1) {
      add('bookings', `b-${c}-${i}`, { clientId, requestedAtMillis: NOW - i * 7 * DAY, pad });
      add('workout_load_logs', `l-${c}-${i}`, { clientId, loggedAtMillis: NOW - i * DAY, pad });
    }
    add('week_responses', `w-${c}`, { clientId, weekKey: '2027-W02' });
    add('workout_plans', `p-${c}`, { clientId, pad });
    for (let i = 0; i < 8; i += 1) add('workout_plan_items', `i-${c}-${i}`, { planId: `p-${c}`, pad });
  }
  // Classes: almost all of them are recent, so a time window returns most.
  for (let s = 0; s < 300; s += 1) add('sessions', `s-${s}`, { startMillis: NOW + (s % 20) * DAY, pad });
  add('payments', 'pay-1', { clientId: 'aluno-ficticio-1' });
  documents.sort((a, b) => (a.path < b.path ? -1 : 1));
  return { prefix: 'projects/demo/databases/ensaio/documents', documents };
}

module.exports = { fictionalStudio, NOW, STUDIO };
