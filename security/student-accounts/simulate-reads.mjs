// Read units a day under Firestore Enterprise. A model, not a bill.
//   node security/student-accounts/simulate-reads.mjs
//
// Billing rule (official pricing and examples): read units of 4 KiB, at least 1
// per operation. Without an index a query scans the whole collection and the bytes
// are summed. Through an index the entries are summed, but each document found is
// read on its own, at least 1 unit each. So an index only pays off when the query
// returns a small part of the collection.
// Observed in emulator and browser, with fictional data: the requests a student
// session sends, the lookups of the rules and the groups of plans.
// Assumed: 500 bytes per document, how much history exists and how often the
// app is opened. The real size is only in the console.
// Not modelled: the trainer, live updates of documents and reconnections.

const BYTES = 500;
// Collection name, document name, indexed value and 48 bytes, rounded up.
const ENTRY = 150;
export const scanUnits = (documents, bytes = BYTES) => Math.max(1, Math.ceil((documents * bytes) / 4096));
export const indexedUnits = (found, bytes = BYTES, entry = ENTRY) =>
  Math.max(1, Math.ceil((found * entry) / 4096) + found * Math.ceil(bytes / 4096));

const OPENING_REQUESTS = 11;
const OTHER_TAB_REQUESTS = 4;
const ITEMS_PER_PLAN = 8;
// grant: 1 lookup. Own record: 1 read plus the 2 lookups of its rule.
const SESSION_CHECK = 1 + 1 + 2;

/** What an individual account adds to one student's day. */
export function extraForAccounts({ students, openings, tabVisits, liveUpdates, plans, indexed }) {
  const groups = Math.ceil(plans / 8);
  const groupsToday = Math.ceil(plans / 30);
  const opening = OPENING_REQUESTS + SESSION_CHECK; // one lookup more per request
  // Each extra group of plans is one more query: it scans every plan item of the
  // studio without an index, and only that group's items with one.
  const scan = indexed
    ? indexedUnits(Math.min(plans, 8) * ITEMS_PER_PLAN)
    : scanUnits(students * plans * ITEMS_PER_PLAN);
  const tabs = OTHER_TAB_REQUESTS + (2 * groups + plans - groupsToday) + (groups - groupsToday) * scan;
  return openings * opening + tabVisits * tabs + liveUpdates;
}

/**
 * One opening of the student area today, after `weeks` of use:
 * [collection scanned, documents returned to this student, index worth creating].
 */
export function openingToday({ students, plans, weeks, indexed }) {
  const queries = [
    [1, 1, false], [1, 1, false], // studio settings and own record (read by name)
    [weeks, 2, false], // weeks
    [weeks * 6, 12, false], // classes: depends on the real history, not assumed
    [students * weeks * 2, weeks * 2, true], // bookings
    [students * weeks, weeks, true], // week answers
    [weeks, 4, false], [20, 2, false], // waiting list, notices
    [students * weeks, weeks, true], // notices read
  ];
  return queries.reduce(
    (sum, [all, own, index]) => sum + (indexed && index ? indexedUnits(own) : scanUnits(all)),
    0
  );
}

export const LEVELS = {
  baixa: { openings: 1, tabVisits: 0, liveUpdates: 0 },
  média: { openings: 3, tabVisits: 1, liveUpdates: 3 },
  alta: { openings: 8, tabVisits: 3, liveUpdates: 10 },
};
export const SIZES = [50, 100, 200, 500];

if (import.meta.url === `file://${process.argv[1]}`) {
  const n = (v) => v.toLocaleString('pt-PT', { useGrouping: 'always' });
  for (const plans of [3, 12]) {
    // Up to 8 plans there is no extra query, so indexes make no difference.
    for (const indexed of plans > 8 ? [false, true] : [false]) {
      const which = plans > 8 ? `, ${indexed ? 'COM' : 'SEM'} índices` : '';
      console.log(`\nUnidades a mais por dia com contas individuais, ${plans} planos por aluno${which} (% de 50 000)\n`);
      console.log(`| Alunos | ${Object.keys(LEVELS).map((l) => `Utilização ${l}`).join(' | ')} |`);
      console.log(`|---|${'---|'.repeat(Object.keys(LEVELS).length)}`);
      for (const students of SIZES) {
        const cells = Object.values(LEVELS).map((level) => {
          const total = students * extraForAccounts({ ...level, students, plans, indexed });
          return `${n(total)} (${Math.round(total / 500)}%)`;
        });
        console.log(`| ${students} | ${cells.join(' | ')} |`);
      }
    }
  }
  console.log('\nCenário ilustrativo: uma abertura da área do aluno hoje, com 26 semanas de histórico\n');
  console.log('| Alunos | Sem índices | Com índices |\n|---|---|---|');
  for (const students of SIZES) {
    const cell = (indexed) => n(openingToday({ students, plans: 3, weeks: 26, indexed }));
    console.log(`| ${students} | ${cell(false)} | ${cell(true)} |`);
  }
}
