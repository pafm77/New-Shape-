'use strict';
// NS-AG-006 synthetic emulator benchmark: compares full-bundle re-fetches after
// single mutations ("before") against server-confirmed targeted local patches ("after").
// Measures emulator query counts, returned documents, and writes ONLY — NOT billed
// production Firestore operations (excludes auth, rules reads, listeners, retries).
const { requireSyntheticTestTarget } = require('./firestore-test-target.cjs');
const { projectId, host, port } = requireSyntheticTestTarget();
const assert = require('node:assert/strict');
assert.equal(process.env.GCP_PROJECT, projectId);
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, host + ':' + port);
const { initializeTestEnvironment, assertSucceeds } = require('@firebase/rules-unit-testing');
const { test, before, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const STUDIO = 'synthetic-ag006-pt';
const TARGET_CLIENT = 'synthetic-client-4';
const CLIENT_COUNT = 12;
const CUSTOM_EXERCISES = 6;
const PLANS_PER_CLIENT = 3;
const ITEMS_PER_PLAN = 6;
const LOGS_PER_CLIENT = 15;
const FEEDBACK_PER_CLIENT = 4;
const ASSESSMENTS_PER_CLIENT = 3;
const SEED_TS = new Date('2026-12-22T12:00:00Z');
const writeTs = () => new Date(Date.now() - 500);

let env;
const col = (db, name) => db.collection(`users/${STUDIO}/${name}`);

async function seedStudio() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const writes = [];
    for (let e = 0; e < CUSTOM_EXERCISES; e++) {
      writes.push([
        col(db, 'exercises').doc(`custom-ex-${e}`),
        { userId: STUDIO, name: `Custom Ex ${e}`, muscleGroup: 'Peito', equipment: 'Barra', instructions: '', custom: true, createdAt: SEED_TS, updatedAt: SEED_TS },
      ]);
    }
    for (let c = 0; c < CLIENT_COUNT; c++) {
      const clientId = `synthetic-client-${c}`;
      for (let p = 0; p < PLANS_PER_CLIENT; p++) {
        const planId = `${clientId}-plan-${p}`;
        writes.push([
          col(db, 'workout_plans').doc(planId),
          {
            userId: STUDIO,
            clientId,
            title: `Plano ${p}`,
            splitLabel: `Split ${p}`,
            availableFromDate: '',
            activeUntilDate: '',
            sourcePlanId: '',
            createdAtMillis: 1000 + p,
            createdAt: SEED_TS,
            updatedAt: SEED_TS,
          },
        ]);
        for (let k = 0; k < ITEMS_PER_PLAN; k++) {
          writes.push([
            col(db, 'workout_plan_items').doc(`${planId}-item-${k}`),
            {
              userId: STUDIO,
              planId,
              exerciseId: `ex-${k}`,
              exerciseName: `Exercicio ${k}`,
              muscleGroup: 'Peito',
              sets: 3,
              reps: '10-12',
              loadKg: '40 kg',
              lastLoadKg: '35 kg',
              lastRepsDone: '10',
              lastLoggedAtMillis: 2000 + k,
              restSeconds: 90,
              notes: '',
              orderIndex: k,
              supersetGroup: '',
              createdAt: SEED_TS,
              updatedAt: SEED_TS,
            },
          ]);
        }
      }
      for (let l = 0; l < LOGS_PER_CLIENT; l++) {
        writes.push([
          col(db, 'workout_load_logs').doc(`${clientId}-log-${l}`),
          {
            userId: STUDIO,
            clientId,
            planId: `${clientId}-plan-0`,
            planItemId: `${clientId}-plan-0-item-${l % ITEMS_PER_PLAN}`,
            exerciseId: `ex-${l % ITEMS_PER_PLAN}`,
            exerciseName: `Exercicio ${l % ITEMS_PER_PLAN}`,
            loadKg: `${30 + l} kg`,
            repsDone: '10',
            numericKg: 30 + l,
            loggedAtMillis: 3000 + c * 100 + l,
            createdAt: SEED_TS,
            updatedAt: SEED_TS,
          },
        ]);
      }
      for (let f = 0; f < FEEDBACK_PER_CLIENT; f++) {
        writes.push([
          col(db, 'workout_feedback').doc(`${clientId}-fb-${f}`),
          {
            userId: STUDIO,
            clientId,
            clientName: `Aluno ${c}`,
            planId: `${clientId}-plan-0`,
            planTitle: 'Plano 0',
            rpe: 7,
            feeling: 'IDEAL',
            note: 'Bom treino',
            timestampMillis: 4000 + c * 100 + f,
            createdAt: SEED_TS,
            updatedAt: SEED_TS,
          },
        ]);
      }
      for (let a = 0; a < ASSESSMENTS_PER_CLIENT; a++) {
        writes.push([
          col(db, 'physical_assessments').doc(`${clientId}-ass-${a}`),
          {
            userId: STUDIO,
            clientId,
            dateMillis: 5000 + c * 100 + a,
            weightKg: 75 - a,
            ageYears: 30,
            heightCm: 175,
            sex: 'M',
            bodyFatPct: 18 - a,
            muscleMassKg: 35 + a,
            visceralFat: 6,
            bmi: 24.5,
            bmrKcal: 1720,
            notes: '',
            createdAt: SEED_TS,
            updatedAt: SEED_TS,
          },
        ]);
      }
    }
    for (let i = 0; i < writes.length; i += 400) {
      const batch = db.batch();
      for (const [ref, data] of writes.slice(i, i + 400)) batch.set(ref, data);
      await batch.commit();
    }
  });
}

function createMeteredFetcher(db) {
  const stats = { queries: 0, docsReturned: 0, writes: 0 };
  const getQuery = async (q) => {
    stats.queries += 1;
    const snap = await assertSucceeds(q.get({ source: 'server' }));
    stats.docsReturned += snap.size;
    return snap;
  };
  return {
    stats,
    async fetchTraining(scopedClientId) {
      const plansSnap = await getQuery(
        scopedClientId
          ? col(db, 'workout_plans').where('clientId', '==', scopedClientId)
          : col(db, 'workout_plans')
      );
      const plans = plansSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      let exercises = [];
      let items = [];
      if (!scopedClientId) {
        const [exSnap, itemSnap] = await Promise.all([
          getQuery(col(db, 'exercises').where('custom', '==', true)),
          getQuery(col(db, 'workout_plan_items')),
        ]);
        exercises = exSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        items = itemSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      } else if (plans.length > 0) {
        const ids = plans.map((p) => p.id);
        for (let i = 0; i < ids.length; i += 5) {
          const itemSnap = await getQuery(col(db, 'workout_plan_items').where('planId', 'in', ids.slice(i, i + 5)));
          items.push(...itemSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        }
      }
      return { exercises, plans, items };
    },
    async fetchLogs(scopedClientId) {
      const snap = await getQuery(
        scopedClientId
          ? col(db, 'workout_load_logs').where('clientId', '==', scopedClientId)
          : col(db, 'workout_load_logs').orderBy('loggedAtMillis', 'desc').limit(300)
      );
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    async fetchFeedback(scopedClientId) {
      const snap = await getQuery(
        scopedClientId
          ? col(db, 'workout_feedback').where('clientId', '==', scopedClientId)
          : col(db, 'workout_feedback').orderBy('timestampMillis', 'desc').limit(120)
      );
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    async fetchAssessments(scopedClientId) {
      const snap = await getQuery(
        scopedClientId
          ? col(db, 'physical_assessments').where('clientId', '==', scopedClientId)
          : col(db, 'physical_assessments')
      );
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
  };
}

const byId = (list) => [...list].sort((a, b) => a.id.localeCompare(b.id));
const stripTs = (obj) => {
  const { createdAt, updatedAt, ...rest } = obj;
  return rest;
};

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: {
      host,
      port,
      rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8'),
    },
  });
  await env.clearFirestore();
  await seedStudio();
});

after(async () => {
  if (env) await env.cleanup();
});

async function runScenario(name, fn) {
  const beforeRes = await fn('before');
  await env.clearFirestore();
  await seedStudio();
  const afterRes = await fn('after');
  await env.clearFirestore();
  await seedStudio();
  const reductionPct = beforeRes.docsReturned > 0
    ? Number((((beforeRes.docsReturned - afterRes.docsReturned) / beforeRes.docsReturned) * 100).toFixed(1))
    : 0;
  console.log(
    'NS_AG_006_BENCHMARK ' +
      JSON.stringify({
        scenario: name,
        before: beforeRes,
        after: afterRes,
        docsReturnedReductionPct: reductionPct,
      })
  );
  assert.ok(afterRes.docsReturned < beforeRes.docsReturned, `${name}: expected fewer docs returned`);
  assert.equal(afterRes.writes, beforeRes.writes, `${name}: writes must be preserved`);
}

test('student 6-exercise workout: targeted patch eliminates full reloads with identical state', async () => {
  await runScenario('student_6_exercise_workout', async (mode) => {
    const db = env.authenticatedContext(STUDIO).firestore();
    const m = createMeteredFetcher(db);
    let training = await m.fetchTraining(TARGET_CLIENT);
    let logs = await m.fetchLogs(TARGET_CLIENT);

    const plan = training.plans.find((p) => p.id === `${TARGET_CLIENT}-plan-0`);
    for (let k = 0; k < 6; k++) {
      const itemId = `${plan.id}-item-${k}`;
      const prev = training.items.find((i) => i.id === itemId);
      const now = 9000 + k;
      const newLoad = `${42 + k} kg`;
      const newReps = `12, 11, ${10 + (k % 2)}`;
      const logRef = col(db, 'workout_load_logs').doc();
      const batch = db.batch();
      const ts = writeTs();
      batch.update(col(db, 'workout_plan_items').doc(itemId), {
        loadKg: newLoad,
        lastLoadKg: prev.loadKg,
        lastRepsDone: newReps,
        lastLoggedAtMillis: now,
        updatedAt: ts,
      });
      const logData = {
        userId: STUDIO,
        clientId: TARGET_CLIENT,
        planId: plan.id,
        planItemId: itemId,
        exerciseId: prev.exerciseId,
        exerciseName: prev.exerciseName,
        loadKg: newLoad,
        repsDone: newReps,
        numericKg: 42 + k,
        loggedAtMillis: now,
        createdAt: ts,
        updatedAt: ts,
      };
      batch.set(logRef, logData);
      await assertSucceeds(batch.commit());
      m.stats.writes += 2;

      if (mode === 'before') {
        training = await m.fetchTraining(TARGET_CLIENT);
        logs = await m.fetchLogs(TARGET_CLIENT);
      } else {
        training = {
          ...training,
          items: training.items.map((i) =>
            i.id === itemId
              ? { ...i, loadKg: newLoad, lastLoadKg: prev.loadKg, lastRepsDone: newReps, lastLoggedAtMillis: now }
              : i
          ),
        };
        logs = [...logs, { id: logRef.id, ...logData }];
      }
    }

    // Verify local state matches authoritative server state identically (unmetered check)
    const verify = createMeteredFetcher(db);
    const serverTraining = await verify.fetchTraining(TARGET_CLIENT);
    const serverLogs = await verify.fetchLogs(TARGET_CLIENT);
    assert.deepEqual(byId(training.items).map(stripTs), byId(serverTraining.items).map(stripTs));
    assert.deepEqual(byId(logs).map(stripTs), byId(serverLogs).map(stripTs));
    return { ...m.stats };
  });
});

test('PT 6-exercise session logging: targeted patch eliminates full studio reloads', async () => {
  await runScenario('pt_6_exercise_logging', async (mode) => {
    const db = env.authenticatedContext(STUDIO).firestore();
    const m = createMeteredFetcher(db);
    let training = await m.fetchTraining(null);
    let logs = await m.fetchLogs(null);

    const planId = `${TARGET_CLIENT}-plan-0`;
    for (let k = 0; k < 6; k++) {
      const itemId = `${planId}-item-${k}`;
      const prev = training.items.find((i) => i.id === itemId);
      const now = 9500 + k;
      const newLoad = `${50 + k} kg`;
      const logRef = col(db, 'workout_load_logs').doc();
      const batch = db.batch();
      const ts = writeTs();
      batch.update(col(db, 'workout_plan_items').doc(itemId), {
        loadKg: newLoad,
        lastLoadKg: prev.loadKg,
        lastRepsDone: '10',
        lastLoggedAtMillis: now,
        updatedAt: ts,
      });
      const logData = {
        userId: STUDIO,
        clientId: TARGET_CLIENT,
        planId,
        planItemId: itemId,
        exerciseId: prev.exerciseId,
        exerciseName: prev.exerciseName,
        loadKg: newLoad,
        repsDone: '10',
        numericKg: 50 + k,
        loggedAtMillis: now,
        createdAt: ts,
        updatedAt: ts,
      };
      batch.set(logRef, logData);
      await assertSucceeds(batch.commit());
      m.stats.writes += 2;

      if (mode === 'before') {
        training = await m.fetchTraining(null);
        logs = await m.fetchLogs(null);
      } else {
        training = {
          ...training,
          items: training.items.map((i) =>
            i.id === itemId
              ? { ...i, loadKg: newLoad, lastLoadKg: prev.loadKg, lastRepsDone: '10', lastLoggedAtMillis: now }
              : i
          ),
        };
        logs = [...logs, { id: logRef.id, ...logData }];
      }
    }

    const verify = createMeteredFetcher(db);
    const serverTraining = await verify.fetchTraining(null);
    const serverLogs = await verify.fetchLogs(null);
    assert.deepEqual(byId(training.items).map(stripTs), byId(serverTraining.items).map(stripTs));
    assert.deepEqual(byId(logs).map(stripTs), byId(serverLogs).map(stripTs));
    return { ...m.stats };
  });
});

test('PT plan editing (7 mutations): targeted patch eliminates 7 full training reloads', async () => {
  await runScenario('pt_plan_editing_7_mutations', async (mode) => {
    const db = env.authenticatedContext(STUDIO).firestore();
    const m = createMeteredFetcher(db);
    let training = await m.fetchTraining(null);
    const planId = `${TARGET_CLIENT}-plan-0`;

    // 1. Add custom exercise
    const exRef = col(db, 'exercises').doc();
    const ts1 = writeTs();
    const exData = { userId: STUDIO, name: 'Supino Inclinado', muscleGroup: 'Peito', equipment: 'Halteres', instructions: '', custom: true, createdAt: ts1, updatedAt: ts1 };
    await assertSucceeds(exRef.set(exData));
    m.stats.writes += 1;
    if (mode === 'before') training = await m.fetchTraining(null);
    else training = { ...training, exercises: [...training.exercises, { id: exRef.id, ...exData }] };

    // 2. Add exercise to plan
    const newItemRef = col(db, 'workout_plan_items').doc();
    const ts2 = writeTs();
    const newItemData = {
      userId: STUDIO, planId, exerciseId: exRef.id, exerciseName: exData.name, muscleGroup: exData.muscleGroup,
      sets: 4, reps: '8-10', loadKg: '20 kg', restSeconds: 90, notes: '', orderIndex: 6, supersetGroup: '',
      createdAt: ts2, updatedAt: ts2,
    };
    await assertSucceeds(newItemRef.set(newItemData));
    m.stats.writes += 1;
    if (mode === 'before') training = await m.fetchTraining(null);
    else training = { ...training, items: [...training.items, { id: newItemRef.id, ...newItemData }] };

    // 3. Link superset with previous
    const prevId = `${planId}-item-5`;
    const groupKey = 'sg_12345';
    const ts3 = writeTs();
    const linkBatch = db.batch();
    linkBatch.update(col(db, 'workout_plan_items').doc(prevId), { supersetGroup: groupKey, restSeconds: 0, updatedAt: ts3 });
    linkBatch.update(col(db, 'workout_plan_items').doc(newItemRef.id), { supersetGroup: groupKey, restSeconds: 90, updatedAt: ts3 });
    await assertSucceeds(linkBatch.commit());
    m.stats.writes += 2;
    if (mode === 'before') training = await m.fetchTraining(null);
    else training = {
      ...training,
      items: training.items.map((i) =>
        i.id === prevId ? { ...i, supersetGroup: groupKey, restSeconds: 0 }
          : i.id === newItemRef.id ? { ...i, supersetGroup: groupKey, restSeconds: 90 }
          : i
      ),
    };

    // 4. Ungroup superset
    const ts4 = writeTs();
    const ungroupBatch = db.batch();
    ungroupBatch.update(col(db, 'workout_plan_items').doc(prevId), { supersetGroup: '', restSeconds: 90, updatedAt: ts4 });
    ungroupBatch.update(col(db, 'workout_plan_items').doc(newItemRef.id), { supersetGroup: '', restSeconds: 90, updatedAt: ts4 });
    await assertSucceeds(ungroupBatch.commit());
    m.stats.writes += 2;
    if (mode === 'before') training = await m.fetchTraining(null);
    else training = {
      ...training,
      items: training.items.map((i) =>
        i.id === prevId || i.id === newItemRef.id ? { ...i, supersetGroup: '', restSeconds: 90 } : i
      ),
    };

    // 5. Update plan schedule
    await assertSucceeds(col(db, 'workout_plans').doc(planId).update({
      availableFromDate: '2026-12-23', activeUntilDate: '2027-01-31', updatedAt: writeTs(),
    }));
    m.stats.writes += 1;
    if (mode === 'before') training = await m.fetchTraining(null);
    else training = {
      ...training,
      plans: training.plans.map((p) =>
        p.id === planId ? { ...p, availableFromDate: '2026-12-23', activeUntilDate: '2027-01-31' } : p
      ),
    };

    // 6. Remove added item
    await assertSucceeds(col(db, 'workout_plan_items').doc(newItemRef.id).delete());
    m.stats.writes += 1;
    if (mode === 'before') training = await m.fetchTraining(null);
    else training = { ...training, items: training.items.filter((i) => i.id !== newItemRef.id) };

    // 7. Delete custom exercise
    await assertSucceeds(col(db, 'exercises').doc(exRef.id).delete());
    m.stats.writes += 1;
    if (mode === 'before') training = await m.fetchTraining(null);
    else training = { ...training, exercises: training.exercises.filter((e) => e.id !== exRef.id) };

    const verify = createMeteredFetcher(db);
    const serverTraining = await verify.fetchTraining(null);
    assert.deepEqual(byId(training.exercises).map(stripTs), byId(serverTraining.exercises).map(stripTs));
    assert.deepEqual(byId(training.plans).map(stripTs), byId(serverTraining.plans).map(stripTs));
    assert.deepEqual(byId(training.items).map(stripTs), byId(serverTraining.items).map(stripTs));
    return { ...m.stats };
  });
});

test('student feedback + assessment save: targeted patch eliminates full scoped reloads', async () => {
  await runScenario('student_feedback_and_assessment', async (mode) => {
    const db = env.authenticatedContext(STUDIO).firestore();
    const m = createMeteredFetcher(db);
    let feedback = await m.fetchFeedback(TARGET_CLIENT);
    let assessments = await m.fetchAssessments(TARGET_CLIENT);

    const fbRef = col(db, 'workout_feedback').doc();
    const tsFb = writeTs();
    const fbData = {
      userId: STUDIO, clientId: TARGET_CLIENT, clientName: 'Aluno 4',
      planId: `${TARGET_CLIENT}-plan-0`, planTitle: 'Plano 0', rpe: 8, feeling: 'IDEAL', note: 'Top', timestampMillis: 9999,
      createdAt: tsFb, updatedAt: tsFb,
    };
    await assertSucceeds(fbRef.set(fbData));
    m.stats.writes += 1;
    if (mode === 'before') feedback = await m.fetchFeedback(TARGET_CLIENT);
    else feedback = [{ id: fbRef.id, ...fbData }, ...feedback];

    const assRef = col(db, 'physical_assessments').doc();
    const tsAss = writeTs();
    const assData = {
      userId: STUDIO, clientId: TARGET_CLIENT, dateMillis: 9999, weightKg: 71.5, ageYears: 30,
      heightCm: 175, sex: 'M', bodyFatPct: 14.2, muscleMassKg: 38.5, visceralFat: 5, bmi: 23.3, bmrKcal: 1680, notes: 'OK',
      createdAt: tsAss, updatedAt: tsAss,
    };
    await assertSucceeds(assRef.set(assData));
    m.stats.writes += 1;
    if (mode === 'before') assessments = await m.fetchAssessments(TARGET_CLIENT);
    else assessments = [...assessments, { id: assRef.id, ...assData }];

    const verify = createMeteredFetcher(db);
    assert.deepEqual(byId(feedback).map(stripTs), byId(await verify.fetchFeedback(TARGET_CLIENT)).map(stripTs));
    assert.deepEqual(byId(assessments).map(stripTs), byId(await verify.fetchAssessments(TARGET_CLIENT)).map(stripTs));
    return { ...m.stats };
  });
});
