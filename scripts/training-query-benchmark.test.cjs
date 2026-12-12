'use strict';
// Comparison of query result sizes for the same selected student's plans.
// This is an emulator benchmark, not an estimate of billed Firestore operations.
const { requireSyntheticTestTarget } = require('../scripts/firestore-test-target.cjs');
const { projectId, host, port } = requireSyntheticTestTarget();
const assert = require('node:assert/strict');
assert.equal(process.env.GCP_PROJECT, projectId);
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, host + ':' + port);
const { initializeTestEnvironment, assertSucceeds } = require('@firebase/rules-unit-testing');
const { test, before, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const studio = 'synthetic-benchmark-pt';
const clientCount = 12;
const plansPerClient = 3;
const itemsPerPlan = 6;
let env;
const col = (db, kind) => db.collection('users/' + studio + '/' + kind);
const sorted = docs => docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>a.id.localeCompare(b.id));
before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: {
    host, port, rules: fs.readFileSync(path.join(__dirname,'..','security','student-read-policy.rules'),'utf8')
  }});
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const batch = db.batch();
    for(let i=0;i<clientCount;i++){
      const clientId = 'synthetic-client-' + i;
      for(let j=0;j<plansPerClient;j++){
        const planId = clientId + '-plan-' + j;
        batch.set(col(db,'workout_plans').doc(planId),{clientId,title:'Synthetic plan '+j,createdAtMillis:j});
        for(let k=0;k<itemsPerPlan;k++){
          batch.set(col(db,'workout_plan_items').doc(planId+'-item-'+k),{planId,orderIndex:k,exerciseName:'Synthetic exercise '+k,reps:'10'});
        }
      }
    }
    await batch.commit();
  });
});
after(async()=>{if(env) await env.cleanup();});
async function compare(selected) {
  const db = env.authenticatedContext(studio).firestore();
  const plans = col(db,'workout_plans');
  const items = col(db,'workout_plan_items');
  const baseline = await Promise.all([
    assertSucceeds(plans.get({source:'server'})),
    assertSucceeds(items.get({source:'server'}))
  ]);
  const expectedPlans = baseline[0].docs.filter(d=>d.data().clientId===selected);
  const expectedIds = new Set(expectedPlans.map(d=>d.id));
  const expectedItems = baseline[1].docs.filter(d=>expectedIds.has(d.data().planId));
  const scopedPlans = await assertSucceeds(plans.where('clientId','==',selected).get({source:'server'}));
  const ids = scopedPlans.docs.map(d=>d.id);
  const scopedItems = ids.length ? await assertSucceeds(items.where('planId','in',ids).get({source:'server'})) : null;
  assert.deepEqual(sorted(scopedPlans.docs),sorted(expectedPlans));
  assert.deepEqual(sorted(scopedItems?.docs??[]),sorted(expectedItems));
  return {baselineDocs:baseline[0].size+baseline[1].size,scopedDocs:scopedPlans.size+(scopedItems?.size??0),baselineQueries:2,scopedQueries:ids.length?2:1};
}
test('selected student retains identical plans and items with fewer returned documents',async()=>{
  const counts=await compare('synthetic-client-4');
  assert.deepEqual(counts,{baselineDocs:252,scopedDocs:21,baselineQueries:2,scopedQueries:2});
  console.log('SYNTHETIC_QUERY_BENCHMARK '+JSON.stringify(counts));
});
test('student without plans returns identical empty result without an item query',async()=>{
  const counts=await compare('synthetic-client-empty');
  assert.deepEqual(counts,{baselineDocs:252,scopedDocs:0,baselineQueries:2,scopedQueries:1});
  console.log('SYNTHETIC_EMPTY_BENCHMARK '+JSON.stringify(counts));
});
