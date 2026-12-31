// How many reads individual accounts add per day. A model, not a bill.
//   node security/student-accounts/simulate-reads.mjs
//
// Observed in emulator and browser, with fictional data:
//   - an opening sends 11 listeners/queries, plus 2 direct reads for accounts
//     (the grant and the own record);
//   - today's rules read 1 document per request, the new ones 2 for an account
//     (see rule-reads.test.cjs);
//   - visiting the other tabs adds 4 requests plus the exercises, in groups of
//     up to 8 plans, each group costing 2 + plans in it.
// Assumed: how often students open the app, and how many live updates arrive.
// The documents returned by the queries are the same as today and are left out.

const OPENING_REQUESTS = 11;
const OTHER_TAB_REQUESTS = 4;

// grant: 1 read. Own record: 1 read plus the 2 lookups of its rule.
const SESSION_CHECK = 1 + 1 + 2;

export function extraReadsPerStudent({ openings, tabVisits, liveUpdates, plans, lookups = 2 }) {
  const groups = Math.ceil(plans / 8);
  const perRequest = lookups - 1; // today's rules already read 1
  const opening = OPENING_REQUESTS * perRequest + SESSION_CHECK;
  // Today each group costs 1 lookup; an account pays `lookups` plus one per plan.
  const tabs = OTHER_TAB_REQUESTS * perRequest + groups * perRequest + plans;
  return openings * opening + tabVisits * tabs + liveUpdates * perRequest;
}

export const LEVELS = {
  baixa: { openings: 1, tabVisits: 0, liveUpdates: 0 },
  média: { openings: 3, tabVisits: 1, liveUpdates: 3 },
  alta: { openings: 8, tabVisits: 3, liveUpdates: 10 },
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const FREE = 50_000;
  for (const plans of [3, 12]) {
    console.log(`\nLeituras a mais por dia, ${plans} planos por aluno (entre parênteses: % de 50 000)\n`);
    console.log(`| Alunos | ${Object.keys(LEVELS).map((l) => `Utilização ${l}`).join(' | ')} |`);
    console.log(`|---|${'---|'.repeat(Object.keys(LEVELS).length)}`);
    for (const students of [50, 100, 200, 500]) {
      const cells = Object.values(LEVELS).map((level) => {
        const reads = students * extraReadsPerStudent({ ...level, plans });
        return `${reads.toLocaleString('pt-PT')} (${Math.round((100 * reads) / FREE)}%)`;
      });
      console.log(`| ${students} | ${cells.join(' | ')} |`);
    }
  }
  console.log('\nPor aluno e por abertura: ' + extraReadsPerStudent({ openings: 1, tabVisits: 0, liveUpdates: 0, plans: 3 }));
}
