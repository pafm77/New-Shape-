const { requireSyntheticTestTarget } = require("./scripts/firestore-test-target.cjs");
const { projectId: PROJECT_ID, host: emulatorHost, port: emulatorPort } = requireSyntheticTestTarget();
const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");
const assert = require("node:assert/strict");

let testEnv;
const ALICE_UID = "alice_pt_123";
const ADMIN_EMAIL = "admin@example.invalid";
const BOB_UID = "bob_pt_456";
const BOB_EMAIL = "trainer@example.invalid";


before(async () => {
  // Alias the privileged test claim in memory only. Fail if the policy
  // no longer has exactly one such comparison. Never log the source value.
  const source = fs.readFileSync("./firestore.rules", "utf8");
  const claims = [...source.matchAll(/request\.auth\.token\.email\.lower\(\) == '([^'\s]+@[^'\s]+)'/g)];
  if (claims.length !== 1) throw Error("Review synthetic admin fixture");
  const rules = source.replaceAll(claims[0][1], ADMIN_EMAIL);
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

test("Unauthenticated user cannot read or write any New Shape collection", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const past = new Date(Date.now() - 2000);

  await assertFails(unauthDb.collection(`users/${ALICE_UID}/clients`).get());
  await assertFails(
    unauthDb.collection(`users/${ALICE_UID}/clients`).doc("c1").set({
      userId: ALICE_UID,
      name: "Ana Ribeiro",
      phone: "912345678",
      notes: "",
      active: true,
      newClient: false,
      createdAt: past,
      updatedAt: past,
    })
  );
  await assertFails(unauthDb.collection(`users/${ALICE_UID}/payments`).get());
});

test("Owner (Super-Admin) can create and partially update Client, Week, Session, Booking, Payment, Fidelizacao, Exercise, Plan, Template, Settings", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: ADMIN_EMAIL }).firestore();
  const created = new Date(Date.now() - 10000);
  const updated = new Date(Date.now() - 1000);

  // 1. Client create + update (including monthlyFeeEur & fidelizacaoMonths)
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/clients`).doc("c1").set({
      userId: ALICE_UID,
      name: "Ana Ribeiro",
      phone: "912345678",
      notes: "Objetivo recomposição",
      active: true,
      newClient: false,
      monthlyFeeEur: 120.0,
      fidelizacaoMonths: 12,
      fidelizacaoStartMillis: 1790000000000,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/clients`).doc("c1").update({
      name: "Ana Ribeiro Silva",
      monthlyFeeEur: 135.0,
      fidelizacaoMonths: 6,
      newClient: false,
      updatedAt: updated,
    })
  );

  // 2. Week + Session + Booking
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/weeks`).doc("2026-W47").set({
      userId: ALICE_UID,
      weekKey: "2026-W47",
      label: "16–22 Nov",
      startDateMillis: 1794873600000,
      published: true,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/sessions`).doc("s1").set({
      userId: ALICE_UID,
      weekKey: "2026-W47",
      dayOfWeek: 1,
      dateLabel: "Segunda, 16 Nov",
      timeLabel: "18:00",
      durationMinutes: 60,
      capacity: 6,
      note: "",
      startMillis: 1794938400000,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/bookings`).doc("b1").set({
      userId: ALICE_UID,
      sessionId: "s1",
      weekKey: "2026-W47",
      clientId: "c1",
      status: "PENDING",
      requestedAtMillis: 1794900000000,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/bookings`).doc("b1").update({
      status: "CONFIRMED",
      updatedAt: updated,
    })
  );

  // 3. Payment & Fidelizacao
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/payments`).doc("p1").set({
      userId: ALICE_UID,
      clientId: "c1",
      monthYear: "2026-11",
      monthLabel: "Nov 2026",
      amountEur: 120.0,
      paid: true,
      paidAtMillis: 1794900000000,
      note: "MB Way",
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/fidelizacoes`).doc("f1").set({
      userId: ALICE_UID,
      clientId: "c1",
      durationMonths: 12,
      startDateMillis: 1790000000000,
      endDateMillis: 1821536000000,
      notes: "Anual",
      createdAt: created,
      updatedAt: created,
    })
  );

  // 4. Exercise, Workout Plan & Item
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/exercises`).doc("ex1").set({
      userId: ALICE_UID,
      name: "Supino Plano com Barra",
      muscleGroup: "Peito",
      equipment: "Barra",
      instructions: "Controlar descida",
      custom: false,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/workout_plans`).doc("wp1").set({
      userId: ALICE_UID,
      clientId: "c1",
      title: "Hipertrofia",
      splitLabel: "Treino A",
      createdAtMillis: 1794900000000,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/workout_plan_items`).doc("wpi1").set({
      userId: ALICE_UID,
      planId: "wp1",
      exerciseId: "ex1",
      exerciseName: "Supino Plano com Barra",
      muscleGroup: "Peito",
      sets: 4,
      reps: "8-10",
      loadKg: "60 kg",
      restSeconds: 90,
      notes: "",
      orderIndex: 0,
      createdAt: created,
      updatedAt: created,
    })
  );

  // 5. Template & Settings
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/templates`).doc("CONVITE").set({
      userId: ALICE_UID,
      templateKey: "CONVITE",
      title: "Convite",
      description: "Convite semanal",
      body: "Olá {semana} {link}",
      defaultBody: "Olá {semana} {link}",
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/settings`).doc("studio").set({
      userId: ALICE_UID,
      clientsCanEdit: true,
      cutoffHours: 0,
      cutoffMinutes: 15,
      reminderLeadMinutes: 60,
      whatsappWebMode: false,
      siteBaseUrl: "https://newshape.vercel.app",
      seeded: true,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/settings`).doc("studio").update({
      cutoffMinutes: 30,
      cutoffHours: 0,
      reminderLeadMinutes: 45,
      ptWhatsappPhone: "912345678",
      updatedAt: updated,
    })
  );
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/settings`).doc("studio").update({
      reminderLeadMinutes: 2,
      updatedAt: updated,
    })
  );
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/settings`).doc("studio").update({
      reminderLeadMinutes: 2000,
      updatedAt: updated,
    })
  );

  // 7. Physical Assessment create + update + list
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/physical_assessments`).doc("pa1").set({
      userId: ALICE_UID,
      clientId: "c1",
      dateMillis: 1794900000000,
      weightKg: 64.5,
      ageYears: 29,
      heightCm: 168.0,
      sex: "F",
      bodyFatPct: 22.4,
      muscleMassKg: 27.8,
      visceralFat: 4.0,
      bmi: 22.85,
      bmrKcal: 1389.0,
      notes: "Boa evolução",
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/physical_assessments`).doc("pa1").update({
      weightKg: 63.8,
      bmi: 22.6,
      updatedAt: updated,
    })
  );

  // List queries succeed on owner collections
  await assertSucceeds(aliceDb.collection(`users/${ALICE_UID}/clients`).get());
  await assertSucceeds(aliceDb.collection(`users/${ALICE_UID}/payments`).get());
  await assertSucceeds(aliceDb.collection(`users/${ALICE_UID}/physical_assessments`).get());
});

test("Cross-user isolation: Bob cannot read or write Alice's studio data", async () => {
  const past = new Date(Date.now() - 10000);
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection(`users/${ALICE_UID}/clients`).doc("c1").set({
      userId: ALICE_UID,
      name: "Ana Ribeiro",
      phone: "912345678",
      notes: "",
      active: true,
      newClient: false,
      createdAt: past,
      updatedAt: past,
    });
  });

  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  await assertFails(bobDb.collection(`users/${ALICE_UID}/clients`).doc("c1").get());
  await assertFails(bobDb.collection(`users/${ALICE_UID}/clients`).get());
  await assertFails(
    bobDb.collection(`users/${ALICE_UID}/clients`).doc("c1").update({
      name: "Hijacked",
      updatedAt: new Date(Date.now() - 1000),
    })
  );
});

test("Security bounds: reject ghost fields, extra @DocumentId id, immutable createdAt mutation, invalid durationMonths, and future timestamps", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const created = new Date(Date.now() - 10000);
  const future = new Date(Date.now() + 120000);

  // Reject extra `id` field (@DocumentId parity)
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/clients`).doc("c_bad_id").set({
      id: "c_bad_id",
      userId: ALICE_UID,
      name: "Teste",
      phone: "912345678",
      notes: "",
      active: true,
      newClient: false,
      createdAt: created,
      updatedAt: created,
    })
  );

  // Reject ghost field
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/clients`).doc("c_ghost").set({
      userId: ALICE_UID,
      name: "Teste",
      phone: "912345678",
      notes: "",
      active: true,
      newClient: false,
      isAdmin: true,
      createdAt: created,
      updatedAt: created,
    })
  );

  // Reject invalid fidelizacao duration (must be 6 or 12)
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/fidelizacoes`).doc("f_bad").set({
      userId: ALICE_UID,
      clientId: "c1",
      durationMonths: 3,
      startDateMillis: 1790000000000,
      endDateMillis: 1800000000000,
      notes: "",
      createdAt: created,
      updatedAt: created,
    })
  );

  // Reject future timestamp
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/clients`).doc("c_future").set({
      userId: ALICE_UID,
      name: "Teste",
      phone: "912345678",
      notes: "",
      active: true,
      newClient: false,
      createdAt: future,
      updatedAt: future,
    })
  );

  // Reject mutating createdAt on update
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/clients`).doc("c_ok").set({
      userId: ALICE_UID,
      name: "Original",
      phone: "912345678",
      notes: "",
      active: true,
      newClient: false,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/clients`).doc("c_ok").update({
      createdAt: new Date(Date.now() - 500),
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Reject invalid physical assessment (weight <= 0 or invalid sex)
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/physical_assessments`).doc("pa_bad").set({
      userId: ALICE_UID,
      clientId: "c1",
      dateMillis: 1794900000000,
      weightKg: -5.0,
      ageYears: 29,
      heightCm: 168.0,
      sex: "X",
      bodyFatPct: 20.0,
      muscleMassKg: 25.0,
      visceralFat: 4.0,
      bmi: 20.0,
      bmrKcal: 1300.0,
      notes: "",
      createdAt: created,
      updatedAt: created,
    })
  );
});

test("Student portal link access: requires valid studentPortalCode and enforces student permissions", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const studentDb = testEnv.authenticatedContext("student_portal_789").firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const created = new Date(Date.now() - 10000);

  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/settings`).doc("studio").set({
      userId: ALICE_UID,
      clientsCanEdit: true,
      cutoffHours: 12,
      whatsappWebMode: false,
      siteBaseUrl: "https://newshape.vercel.app",
      studentPortalCode: "ns_invite_2026_abc",
      seeded: true,
      createdAt: created,
      updatedAt: created,
    })
  );

  // Wrong invite code fails
  await assertFails(
    bobDb.collection(`users/${ALICE_UID}/portal_members`).doc(BOB_UID).set({
      userId: ALICE_UID,
      memberUid: BOB_UID,
      inviteCode: "wrong_code_123",
      createdAt: created,
      updatedAt: created,
    })
  );

  // Valid invite code succeeds
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/portal_members`).doc("student_portal_789").set({
      userId: ALICE_UID,
      memberUid: "student_portal_789",
      inviteCode: "ns_invite_2026_abc",
      createdAt: created,
      updatedAt: created,
    })
  );

  // Student can register self (minimal 8-field payload and full 13-field Web/Android payload), book as PENDING, and log assessment
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/clients`).doc("c_student").set({
      userId: ALICE_UID,
      name: "Beatriz Silva",
      phone: "919111222",
      notes: "RGPD aceite",
      active: true,
      newClient: true,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/clients`).doc("c_student_full").set({
      userId: ALICE_UID,
      name: "Rita Gonçalves",
      phone: "964190778",
      notes: "RGPD aceite em 22/11/2026 às 11:10",
      active: true,
      newClient: true,
      monthlyFeeEur: 0,
      fidelizacaoMonths: 0,
      fidelizacaoStartMillis: 0,
      trainingType: "GRUPO",
      weeklySessionLimit: 0,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/bookings`).doc("bk_stu_1").set({
      userId: ALICE_UID,
      sessionId: "ses_1",
      weekKey: "2026-W47",
      clientId: "c_student",
      status: "PENDING",
      requestedAtMillis: 1794900000000,
      createdAt: created,
      updatedAt: created,
    })
  );

  // Student CANNOT self-confirm a booking
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/bookings`).doc("bk_stu_bad").set({
      userId: ALICE_UID,
      sessionId: "ses_1",
      weekKey: "2026-W47",
      clientId: "c_student",
      status: "CONFIRMED",
      requestedAtMillis: 1794900000000,
      createdAt: created,
      updatedAt: created,
    })
  );

  // Student CANNOT create payments or sessions
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/payments`).doc("pay_bad").set({
      userId: ALICE_UID,
      clientId: "c_student",
      monthYear: "2026-11",
      monthLabel: "Nov 2026",
      amountEur: 0,
      paid: true,
      paidAtMillis: 1794900000000,
      note: "MbWay",
      createdAt: created,
      updatedAt: created,
    })
  );

  // PT creates client with trainingType, confirms booking + marks attendance, and creates workout plan item
  const updated = new Date(Date.now() - 1000);
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/clients`).doc("c_student").update({
      trainingType: "PERSONALIZADO",
      updatedAt: updated,
    })
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/clients`).doc("c_student").update({
      trainingType: "OUTROS",
      updatedAt: new Date(Date.now() - 800),
    })
  );
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/clients`).doc("c_student").update({
      trainingType: "INVALIDO",
      updatedAt: updated,
    })
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/bookings`).doc("bk_stu_1").update({
      status: "CONFIRMED",
      attendanceStatus: "PRESENT",
      updatedAt: updated,
    })
  );
  // Student CANNOT change attendanceStatus on a booking
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/bookings`).doc("bk_stu_1").update({
      status: "ALTERED",
      attendanceStatus: "ABSENT",
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // PT creates workout plan item; student CAN update ONLY loadKg, NOT sets/reps
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/workout_plan_items`).doc("wpi_stu").set({
      userId: ALICE_UID,
      planId: "wp1",
      exerciseId: "ex1",
      exerciseName: "Supino",
      muscleGroup: "Peito",
      sets: 4,
      reps: "10",
      loadKg: "40 kg",
      restSeconds: 90,
      notes: "",
      orderIndex: 0,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/workout_plan_items`).doc("wpi_stu").update({
      loadKg: "45 kg",
      lastLoadKg: "40 kg",
      lastLoggedAtMillis: 1794910000000,
      updatedAt: updated,
    })
  );
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/workout_plan_items`).doc("wpi_stu").update({
      sets: 10,
      loadKg: "50 kg",
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Student CAN create pt_notifications (read: false), CANNOT read or mark as read
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/pt_notifications`).doc("notif_1").set({
      userId: ALICE_UID,
      clientId: "c_student",
      clientName: "Beatriz Silva",
      type: "CANCELLED",
      summary: "Beatriz Silva cancelou o treino de Segunda 18:00.",
      weekKey: "2026-W47",
      read: false,
      timestampMillis: 1794920000000,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/pt_notifications`).doc("notif_1").update({
      read: true,
      updatedAt: updated,
    })
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/pt_notifications`).doc("notif_1").update({
      read: true,
      updatedAt: updated,
    })
  );
});

test("Synthetic Super-Admin PT manages PT approvals and is the only PT with billing access", async () => {
  const adminDb = testEnv.authenticatedContext(ALICE_UID, { email: ADMIN_EMAIL }).firestore();
  const otherPtDb = testEnv.authenticatedContext(BOB_UID, { email: BOB_EMAIL }).firestore();
  const created = new Date(Date.now() - 10000);
  const updated = new Date(Date.now() - 1000);

  // Non-admin PT cannot self-approve or claim isAdmin
  await assertFails(
    otherPtDb.collection("pt_accounts").doc(BOB_UID).set({
      uid: BOB_UID,
      email: BOB_EMAIL,
      displayName: "Outro PT",
      status: "APPROVED",
      isAdmin: false,
      requestedAtMillis: 1794900000000,
      reviewedAtMillis: 0,
      createdAt: created,
      updatedAt: created,
    })
  );

  // Non-admin PT can register with status PENDING, isAdmin false
  await assertSucceeds(
    otherPtDb.collection("pt_accounts").doc(BOB_UID).set({
      uid: BOB_UID,
      email: BOB_EMAIL,
      displayName: "Outro PT",
      status: "PENDING",
      isAdmin: false,
      requestedAtMillis: 1794900000000,
      reviewedAtMillis: 0,
      createdAt: created,
      updatedAt: created,
    })
  );

  // Non-admin PT cannot list all pt_accounts or approve themselves
  await assertFails(otherPtDb.collection("pt_accounts").get());
  await assertFails(
    otherPtDb.collection("pt_accounts").doc(BOB_UID).update({
      status: "APPROVED",
      reviewedAtMillis: 1794910000000,
      updatedAt: updated,
    })
  );

  // Super-Admin can list and approve non-admin PT
  await assertSucceeds(adminDb.collection("pt_accounts").get());
  await assertSucceeds(
    adminDb.collection("pt_accounts").doc(BOB_UID).update({
      status: "APPROVED",
      reviewedAtMillis: 1794910000000,
      updatedAt: updated,
    })
  );

  // Non-admin PT CANNOT read or create payments even under their own userId
  await assertFails(otherPtDb.collection(`users/${BOB_UID}/payments`).get());
  await assertFails(
    otherPtDb.collection(`users/${BOB_UID}/payments`).doc("pay_bob").set({
      userId: BOB_UID,
      clientId: "c1",
      monthYear: "2026-11",
      monthLabel: "Nov 2026",
      amountEur: 100.0,
      paid: true,
      paidAtMillis: 1794900000000,
      note: "MbWay",
      createdAt: created,
      updatedAt: created,
    })
  );

  // Super-Admin CAN read and create payments
  await assertSucceeds(
    adminDb.collection(`users/${ALICE_UID}/payments`).doc("pay_admin").set({
      userId: ALICE_UID,
      clientId: "c1",
      monthYear: "2026-11",
      monthLabel: "Nov 2026",
      amountEur: 120.0,
      paid: true,
      paidAtMillis: 1794900000000,
      note: "MbWay",
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(adminDb.collection(`users/${ALICE_UID}/payments`).get());
});

test("Workout load logs, waitlist entries, and weeklySessionLimit enforce bounds and isolation", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: ADMIN_EMAIL }).firestore();
  const studentDb = testEnv.authenticatedContext("student_portal_789").firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const created = new Date(Date.now() - 10000);
  const updated = new Date(Date.now() - 1000);

  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/settings`).doc("studio").set({
      userId: ALICE_UID,
      clientsCanEdit: true,
      cutoffHours: 12,
      whatsappWebMode: false,
      siteBaseUrl: "https://newshape.vercel.app",
      studentPortalCode: "ns_invite_2026_abc",
      seeded: true,
      createdAt: created,
      updatedAt: created,
    })
  );

  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/portal_members`).doc("student_portal_789").set({
      userId: ALICE_UID,
      memberUid: "student_portal_789",
      inviteCode: "ns_invite_2026_abc",
      createdAt: created,
      updatedAt: created,
    })
  );

  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/clients`).doc("c_lim").set({
      userId: ALICE_UID,
      name: "Diogo Mendes",
      phone: "913334445",
      notes: "",
      active: true,
      newClient: false,
      trainingType: "GRUPO",
      weeklySessionLimit: 3,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/clients`).doc("c_lim").update({
      weeklySessionLimit: 30,
      updatedAt: updated,
    })
  );

  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/workout_load_logs`).doc("log_1").set({
      userId: ALICE_UID,
      clientId: "c_lim",
      planId: "wp1",
      planItemId: "wpi1",
      exerciseId: "ex1",
      exerciseName: "Supino Plano",
      loadKg: "65 kg",
      numericKg: 65.0,
      loggedAtMillis: 1794950000000,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(aliceDb.collection(`users/${ALICE_UID}/workout_load_logs`).get());
  await assertFails(bobDb.collection(`users/${ALICE_UID}/workout_load_logs`).get());
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/workout_load_logs`).doc("log_1").update({
      numericKg: 99.0,
      updatedAt: updated,
    })
  );
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/workout_load_logs`).doc("log_bad").set({
      userId: ALICE_UID,
      clientId: "c_lim",
      planId: "wp1",
      planItemId: "wpi1",
      exerciseId: "ex1",
      exerciseName: "Supino Plano",
      loadKg: "-10 kg",
      numericKg: -10.0,
      loggedAtMillis: 1794950000000,
      createdAt: created,
      updatedAt: created,
    })
  );

  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/waitlist_entries`).doc("wl_1").set({
      userId: ALICE_UID,
      sessionId: "ses_1",
      weekKey: "2026-W47",
      clientId: "c_lim",
      createdAtMillis: 1794960000000,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(aliceDb.collection(`users/${ALICE_UID}/waitlist_entries`).get());
  await assertFails(bobDb.collection(`users/${ALICE_UID}/waitlist_entries`).get());
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/waitlist_entries`).doc("wl_1").delete()
  );

  // Student submits a physical assessment -> notifies PT with type ASSESSMENT
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/pt_notifications`).doc("notif_assess_1").set({
      userId: ALICE_UID,
      clientId: "c_lim",
      clientName: "Diogo Mendes",
      type: "ASSESSMENT",
      summary: "Registou uma nova avaliação física: 74.5 kg · 16.0% MG (IMC 24.3)",
      weekKey: "",
      read: false,
      timestampMillis: 1794965000000,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(aliceDb.collection(`users/${ALICE_UID}/pt_notifications`).get());
  await assertFails(bobDb.collection(`users/${ALICE_UID}/pt_notifications`).get());
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/pt_notifications`).doc("notif_assess_1").update({
      read: true,
      updatedAt: updated,
    })
  );
});

test("Studio announcements, read receipts, birthDate/weeklyGoalSessions, and post-workout feedback enforce permissions and validation", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: ADMIN_EMAIL }).firestore();
  const studentDb = testEnv.authenticatedContext("student_portal_789").firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const created = new Date(Date.now() - 10000);
  const updated = new Date(Date.now() - 1000);
  const nowMs = Date.now();

  // Unauthenticated denied on new collections
  await assertFails(unauthDb.collection(`users/${ALICE_UID}/studio_announcements`).get());
  await assertFails(unauthDb.collection(`users/${ALICE_UID}/announcement_reads`).get());
  await assertFails(unauthDb.collection(`users/${ALICE_UID}/workout_feedback`).get());

  // Owner configures settings with birthDateReminderUntilMillis and studentPortalCode
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/settings`).doc("studio").set({
      userId: ALICE_UID,
      clientsCanEdit: true,
      cutoffHours: 12,
      whatsappWebMode: false,
      siteBaseUrl: "https://newshape.vercel.app",
      studentPortalCode: "ns_invite_2026_abc",
      birthDateReminderUntilMillis: nowMs + 30 * 86400000,
      seeded: true,
      createdAt: created,
      updatedAt: created,
    })
  );

  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/portal_members`).doc("student_portal_789").set({
      userId: ALICE_UID,
      memberUid: "student_portal_789",
      inviteCode: "ns_invite_2026_abc",
      createdAt: created,
      updatedAt: created,
    })
  );

  // Owner creates client with weeklyGoalSessions and empty birthDate
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/clients`).doc("c_bday").set({
      userId: ALICE_UID,
      name: "Sofia Costa",
      phone: "914445556",
      notes: "",
      active: true,
      newClient: false,
      birthDate: "",
      weeklyGoalSessions: 3,
      createdAt: created,
      updatedAt: created,
    })
  );

  // Student can save their birthDate (valid YYYY-MM-DD), cannot set invalid format or alter weeklyGoalSessions
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/clients`).doc("c_bday").update({
      birthDate: "1995-05-14",
      updatedAt: updated,
    })
  );
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/clients`).doc("c_bday").update({
      birthDate: "14/05/1995",
      updatedAt: new Date(Date.now() - 500),
    })
  );
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/clients`).doc("c_bday").update({
      weeklyGoalSessions: 5,
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Owner creates announcement; student CANNOT create or delete announcements
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/studio_announcements`).doc("ann_1").set({
      userId: ALICE_UID,
      title: "Feriado 1 de Dezembro",
      message: "O estúdio estará aberto das 08:00 às 13:00.",
      durationDays: 7,
      createdAtMillis: nowMs,
      expiresAtMillis: nowMs + 7 * 86400000,
      active: true,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/studio_announcements`).doc("ann_bad").set({
      userId: ALICE_UID,
      title: "Fake",
      message: "Student cannot publish",
      durationDays: 3,
      createdAtMillis: nowMs,
      expiresAtMillis: nowMs + 3 * 86400000,
      active: true,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/studio_announcements`).doc("ann_1").delete()
  );

  // Student CAN read announcements and mark as read ("Lido")
  await assertSucceeds(studentDb.collection(`users/${ALICE_UID}/studio_announcements`).get());
  await assertFails(bobDb.collection(`users/${ALICE_UID}/studio_announcements`).get());

  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/announcement_reads`).doc("ann_1_c_bday").set({
      userId: ALICE_UID,
      announcementId: "ann_1",
      clientId: "c_bday",
      clientName: "Sofia Costa",
      readAtMillis: nowMs,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(aliceDb.collection(`users/${ALICE_UID}/announcement_reads`).get());
  await assertFails(bobDb.collection(`users/${ALICE_UID}/announcement_reads`).get());

  // Owner can close announcement
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/studio_announcements`).doc("ann_1").update({
      active: false,
      updatedAt: updated,
    })
  );

  // Student submits post-workout feedback + FEEDBACK pt_notification
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/workout_feedback`).doc("fb_1").set({
      userId: ALICE_UID,
      clientId: "c_bday",
      clientName: "Sofia Costa",
      planId: "wp_1",
      planTitle: "Treino A — Glúteo & Pernas",
      rpe: 8,
      feeling: "IDEAL",
      note: "Senti muito bem o agachamento!",
      timestampMillis: nowMs,
      createdAt: created,
      updatedAt: created,
    })
  );
  // Invalid RPE or feeling rejected
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/workout_feedback`).doc("fb_bad").set({
      userId: ALICE_UID,
      clientId: "c_bday",
      clientName: "Sofia Costa",
      planId: "wp_1",
      planTitle: "Treino A",
      rpe: 12,
      feeling: "IDEAL",
      note: "",
      timestampMillis: nowMs,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/pt_notifications`).doc("notif_fb_1").set({
      userId: ALICE_UID,
      clientId: "c_bday",
      clientName: "Sofia Costa",
      type: "FEEDBACK",
      summary: "Feedback pós-treino (Ideal · RPE 8/10) em Treino A — Glúteo & Pernas",
      weekKey: "",
      read: false,
      timestampMillis: nowMs,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(aliceDb.collection(`users/${ALICE_UID}/workout_feedback`).get());
  await assertFails(bobDb.collection(`users/${ALICE_UID}/workout_feedback`).get());
});

test("Unassigned workout plan drafts (clientId '') and scheduled availableFromDate rules", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: ADMIN_EMAIL }).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID, { email: BOB_EMAIL }).firestore();
  const created = new Date(Date.now() - 10000);
  const updated = new Date(Date.now() - 1000);
  const nowMs = Date.now() - 5000;

  // Owner creates unassigned draft/template workout plan (clientId == "")
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/workout_plans`).doc("wp_draft_1").set({
      userId: ALICE_UID,
      clientId: "",
      title: "Modelo Full Body",
      splitLabel: "Treino A · Base",
      availableFromDate: "",
      createdAtMillis: nowMs,
      createdAt: created,
      updatedAt: created,
    })
  );

  // Owner creates scheduled assigned workout plan for a future date
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/workout_plans`).doc("wp_sched_1").set({
      userId: ALICE_UID,
      clientId: "c1",
      title: "Hipertrofia Dezembro",
      splitLabel: "Treino B",
      availableFromDate: "2026-12-01",
      createdAtMillis: nowMs,
      createdAt: created,
      updatedAt: created,
    })
  );

  // Owner updates availableFromDate (reschedule and release immediately)
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/workout_plans`).doc("wp_sched_1").update({
      availableFromDate: "2026-12-10",
      updatedAt: updated,
    })
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/workout_plans`).doc("wp_sched_1").update({
      availableFromDate: "",
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Invalid date format rejected
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/workout_plans`).doc("wp_bad_date").set({
      userId: ALICE_UID,
      clientId: "c1",
      title: "Plano Inválido",
      splitLabel: "Treino C",
      availableFromDate: "01/12/2026",
      createdAtMillis: nowMs,
      createdAt: created,
      updatedAt: created,
    })
  );

  // Non-owner cannot create or modify workout plans
  await assertFails(
    bobDb.collection(`users/${ALICE_UID}/workout_plans`).doc("wp_bob").set({
      userId: ALICE_UID,
      clientId: "",
      title: "Injected",
      splitLabel: "",
      availableFromDate: "",
      createdAtMillis: nowMs,
      createdAt: created,
      updatedAt: created,
    })
  );
});

test("Workout plan item supersetGroup (bi-set/agrupamento) creation, update, and validation", async () => {
  const STUDENT_UID = "student_test_789";
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: ADMIN_EMAIL }).firestore();
  const studentDb = testEnv.authenticatedContext(STUDENT_UID, { email: "student@example.invalid" }).firestore();
  const created = new Date(Date.now() - 10000);
  const updated = new Date(Date.now() - 1000);

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection(`users/${ALICE_UID}/studio_members`).doc(STUDENT_UID).set({
      userId: ALICE_UID,
      memberUid: STUDENT_UID,
      inviteCode: "NS2026",
      clientId: "c1",
      createdAt: created,
      updatedAt: created,
    });
  });

  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/workout_plan_items`).doc("wpi_ss_1").set({
      userId: ALICE_UID,
      planId: "wp1",
      exerciseId: "ex1",
      exerciseName: "Supino Reto",
      muscleGroup: "Peito",
      sets: 3,
      reps: "10-12",
      loadKg: "40 kg",
      restSeconds: 0,
      notes: "",
      orderIndex: 0,
      supersetGroup: "sg_1",
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/workout_plan_items`).doc("wpi_ss_2").set({
      userId: ALICE_UID,
      planId: "wp1",
      exerciseId: "ex2",
      exerciseName: "Remada Curvada",
      muscleGroup: "Costas",
      sets: 3,
      reps: "10-12",
      loadKg: "35 kg",
      restSeconds: 90,
      notes: "",
      orderIndex: 1,
      supersetGroup: "sg_1",
      createdAt: created,
      updatedAt: created,
    })
  );

  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/workout_plan_items`).doc("wpi_ss_1").update({
      supersetGroup: "",
      restSeconds: 60,
      updatedAt: updated,
    })
  );

  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/workout_plan_items`).doc("wpi_ss_1").update({
      supersetGroup: "g".repeat(45),
      updatedAt: new Date(Date.now() - 500),
    })
  );

  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/workout_plan_items`).doc("wpi_ss_2").update({
      supersetGroup: "",
      updatedAt: new Date(Date.now() - 400),
    })
  );
});

test("Training week optional showDayWorkoutTypes and dayWorkoutTypes validation & isolation", async () => {
  const STUDENT_UID = "student_daytype_123";
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: ADMIN_EMAIL }).firestore();
  const studentDb = testEnv.authenticatedContext(STUDENT_UID, { email: "student@example.invalid" }).firestore();
  const created = new Date(Date.now() - 10000);
  const updated = new Date(Date.now() - 1000);

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection(`users/${ALICE_UID}/studio_members`).doc(STUDENT_UID).set({
      userId: ALICE_UID,
      memberUid: STUDENT_UID,
      inviteCode: "NS2026",
      clientId: "c1",
      createdAt: created,
      updatedAt: created,
    });
  });

  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/weeks`).doc("2026-W48").set({
      userId: ALICE_UID,
      weekKey: "2026-W48",
      label: "23 Nov - 29 Nov",
      startDateMillis: 1763856000000,
      published: true,
      showDayWorkoutTypes: true,
      dayWorkoutTypes: { "1": "Membros Inferiores", "3": "Full Body" },
      createdAt: created,
      updatedAt: created,
    })
  );

  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/weeks`).doc("2026-W48").update({
      showDayWorkoutTypes: false,
      dayWorkoutTypes: { "1": "Pernas & Glúteos", "5": "HIIT / Metabólico" },
      updatedAt: updated,
    })
  );

  // Reject invalid day key '8'
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/weeks`).doc("2026-W48").update({
      dayWorkoutTypes: { "8": "Dia Inválido" },
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Reject oversized label (>60 chars)
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/weeks`).doc("2026-W48").update({
      dayWorkoutTypes: { "1": "x".repeat(65) },
      updatedAt: new Date(Date.now() - 400),
    })
  );

  // Student cannot edit week dayWorkoutTypes
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/weeks`).doc("2026-W48").update({
      showDayWorkoutTypes: true,
      updatedAt: new Date(Date.now() - 300),
    })
  );
});

test("Booking makeup flag and makeup_credits validation, permissions & 30-day expiry", async () => {
  const STUDENT_UID = "student_makeup_123";
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: ADMIN_EMAIL }).firestore();
  const studentDb = testEnv.authenticatedContext(STUDENT_UID, { email: "student@example.invalid" }).firestore();
  const outsiderDb = testEnv.authenticatedContext(BOB_UID, { email: BOB_EMAIL }).firestore();
  const created = new Date(Date.now() - 10000);
  const updated = new Date(Date.now() - 1000);
  const nowMillis = Date.now();
  const thirtyDaysMillis = 30 * 24 * 60 * 60 * 1000;

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection(`users/${ALICE_UID}/portal_members`).doc(STUDENT_UID).set({
      userId: ALICE_UID,
      memberUid: STUDENT_UID,
      inviteCode: "NS202600",
      clientId: "c1",
      createdAt: created,
      updatedAt: created,
    });
  });

  // Student can create a PENDING booking with makeup: true
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/bookings`).doc("b_makeup_1").set({
      userId: ALICE_UID,
      sessionId: "s1",
      weekKey: "2026-W48",
      clientId: "c1",
      status: "PENDING",
      makeup: true,
      requestedAtMillis: nowMillis,
      createdAt: created,
      updatedAt: created,
    })
  );

  // Reject non-boolean makeup field on booking
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/bookings`).doc("b_makeup_bad").set({
      userId: ALICE_UID,
      sessionId: "s1",
      weekKey: "2026-W48",
      clientId: "c1",
      status: "PENDING",
      makeup: "yes",
      requestedAtMillis: nowMillis,
      createdAt: created,
      updatedAt: created,
    })
  );

  // makeup_credits collection was removed — all access is default-denied
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/makeup_credits`).doc("mc_1").set({
      userId: ALICE_UID,
      clientId: "c1",
      reason: "MANUAL",
      weekKey: "2026-W48",
      sourceLabel: "Compensação manual",
      occurredAtMillis: nowMillis,
      expiresAtMillis: nowMillis + thirtyDaysMillis,
      dismissed: false,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertFails(studentDb.collection(`users/${ALICE_UID}/makeup_credits`).get());
  await assertFails(outsiderDb.collection(`users/${ALICE_UID}/makeup_credits`).get());
});

test("Personalized PT-only sessions are hidden and unbookable for students", async () => {
  const STUDENT_UID = "student_personal_guard_123";
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: ADMIN_EMAIL }).firestore();
  const studentDb = testEnv.authenticatedContext(STUDENT_UID, { email: "student@example.invalid" }).firestore();
  const created = new Date(Date.now() - 10000);
  const updated = new Date(Date.now() - 1000);
  const nowMillis = Date.now();

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection(`users/${ALICE_UID}/portal_members`).doc(STUDENT_UID).set({
      userId: ALICE_UID,
      memberUid: STUDENT_UID,
      inviteCode: "NS202600",
      clientId: "c1",
      createdAt: created,
      updatedAt: created,
    });
  });

  // PT creates: (1) explicit ptPrivatePersonal session, (2) legacy 1-spot session without flag,
  // (3) session with "Personalizado" note, and (4) normal group session
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/sessions`).doc("ses_pt_private").set({
      userId: ALICE_UID,
      weekKey: "2026-W49",
      dayOfWeek: 1,
      dateLabel: "07/12",
      timeLabel: "09:00",
      durationMinutes: 45,
      capacity: 1,
      note: "Horário Fixo · Personalizado",
      startMillis: nowMillis + 86400000,
      ptPrivatePersonal: true,
      bookedCount: 0,
      createdAt: created,
      updatedAt: created,
    })
  );

  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/sessions`).doc("ses_legacy_1on1").set({
      userId: ALICE_UID,
      weekKey: "2026-W49",
      dayOfWeek: 2,
      dateLabel: "08/12",
      timeLabel: "10:00",
      durationMinutes: 45,
      capacity: 1,
      note: "Horário Fixo",
      startMillis: nowMillis + 172800000,
      bookedCount: 0,
      createdAt: created,
      updatedAt: created,
    })
  );

  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/sessions`).doc("ses_note_personal").set({
      userId: ALICE_UID,
      weekKey: "2026-W49",
      dayOfWeek: 3,
      dateLabel: "09/12",
      timeLabel: "11:00",
      durationMinutes: 45,
      capacity: 2,
      note: "Treino Personalizado dupla",
      startMillis: nowMillis + 259200000,
      bookedCount: 0,
      createdAt: created,
      updatedAt: created,
    })
  );

  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/sessions`).doc("ses_group_public").set({
      userId: ALICE_UID,
      weekKey: "2026-W49",
      dayOfWeek: 4,
      dateLabel: "10/12",
      timeLabel: "18:00",
      durationMinutes: 45,
      capacity: 6,
      note: "Grupo funcional\nSala principal",
      startMillis: nowMillis + 345600000,
      bookedCount: 0,
      createdAt: created,
      updatedAt: created,
    })
  );

  // Student CANNOT get any personalized session
  await assertFails(studentDb.collection(`users/${ALICE_UID}/sessions`).doc("ses_pt_private").get());
  await assertFails(studentDb.collection(`users/${ALICE_UID}/sessions`).doc("ses_legacy_1on1").get());
  await assertFails(studentDb.collection(`users/${ALICE_UID}/sessions`).doc("ses_note_personal").get());

  // Student CANNOT update bookedCount on personalized sessions
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/sessions`).doc("ses_pt_private").update({
      bookedCount: 1,
      updatedAt: updated,
    })
  );
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/sessions`).doc("ses_legacy_1on1").update({
      bookedCount: 1,
      updatedAt: updated,
    })
  );

  // Student CANNOT create bookings or join waitlist on personalized sessions
  for (const sid of ["ses_pt_private", "ses_legacy_1on1", "ses_note_personal"]) {
    await assertFails(
      studentDb.collection(`users/${ALICE_UID}/bookings`).doc(`b_deny_${sid}`).set({
        userId: ALICE_UID,
        sessionId: sid,
        weekKey: "2026-W49",
        clientId: "c1",
        status: "PENDING",
        requestedAtMillis: nowMillis,
        createdAt: created,
        updatedAt: created,
      })
    );
    await assertFails(
      studentDb.collection(`users/${ALICE_UID}/waitlist_entries`).doc(`w_deny_${sid}`).set({
        userId: ALICE_UID,
        sessionId: sid,
        weekKey: "2026-W49",
        clientId: "c1",
        createdAtMillis: nowMillis,
        createdAt: created,
        updatedAt: created,
      })
    );
  }

  // Student CAN still get, book, update bookedCount, and waitlist on normal group session (even legacy without ptPrivatePersonal)
  await assertSucceeds(studentDb.collection(`users/${ALICE_UID}/sessions`).doc("ses_group_public").get());
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/sessions`).doc("ses_group_public").update({
      bookedCount: 1,
      updatedAt: updated,
    })
  );
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/bookings`).doc("b_allow_group").set({
      userId: ALICE_UID,
      sessionId: "ses_group_public",
      weekKey: "2026-W49",
      clientId: "c1",
      status: "PENDING",
      requestedAtMillis: nowMillis,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/waitlist_entries`).doc("w_allow_group").set({
      userId: ALICE_UID,
      sessionId: "ses_group_public",
      weekKey: "2026-W49",
      clientId: "c1",
      createdAtMillis: nowMillis,
      createdAt: created,
      updatedAt: created,
    })
  );

  // Student CANNOT swap an existing group booking into a personalized session
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/bookings`).doc("b_allow_group").update({
      sessionId: "ses_pt_private",
      status: "ALTERED",
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // PT CAN still read and confirm bookings on personalized sessions
  await assertSucceeds(aliceDb.collection(`users/${ALICE_UID}/sessions`).doc("ses_pt_private").get());
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/bookings`).doc("b_pt_personal").set({
      userId: ALICE_UID,
      sessionId: "ses_pt_private",
      weekKey: "2026-W49",
      clientId: "c1",
      status: "CONFIRMED",
      requestedAtMillis: nowMillis,
      createdAt: created,
      updatedAt: created,
    })
  );
});

test("Google Sheets admin_integrations is strictly Super-Admin only and enforces Apps Script URL allowlist", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: ADMIN_EMAIL }).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID, { email: BOB_EMAIL }).firestore();
  const studentUid = "student_portal_sheets_01";
  const studentDb = testEnv.authenticatedContext(studentUid, { email: "student@example.invalid" }).firestore();
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const created = new Date(Date.now() - 5000);
  const updated = new Date(Date.now() - 1000);

  // Seed studio portal member for student
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection(`users/${ALICE_UID}/portal_members`).doc(studentUid).set({
      userId: ALICE_UID,
      memberUid: studentUid,
      inviteCode: "ns_test_code_1234",
      clientId: "c1",
      createdAt: created,
      updatedAt: created,
    });
  });

  const validPayload = {
    userId: ALICE_UID,
    provider: "GOOGLE_SHEETS",
    connectionMode: "GOOGLE_OAUTH",
    spreadsheetId: "1uOUM9KD4FTjncGzYSUQ8sTVhxdTgPefr9jYtXDWb1K4",
    scriptUrl: "",
    sheetName: "",
    autoSyncOnOpen: true,
    columnMapping: {
      name: "Nome",
      phone: "Telemóvel",
      amount: "Valor Pago",
      status: "Estado",
      date: "Data",
    },
    importedFingerprints: ["row_2|c1|2026-12|55.00"],
    lastSyncedAtMillis: Date.now() - 2000,
    lastSyncSummary: "5 linhas lidas",
    createdAt: created,
    updatedAt: created,
  };

  // Non-admin PT, student, and unauthenticated users CANNOT create
  await assertFails(bobDb.collection(`users/${BOB_UID}/admin_integrations`).doc("google_sheets").set({ ...validPayload, userId: BOB_UID }));
  await assertFails(bobDb.collection(`users/${ALICE_UID}/admin_integrations`).doc("google_sheets").set(validPayload));
  await assertFails(studentDb.collection(`users/${ALICE_UID}/admin_integrations`).doc("google_sheets").set(validPayload));
  await assertFails(unauthDb.collection(`users/${ALICE_UID}/admin_integrations`).doc("google_sheets").set(validPayload));

  // Super-Admin CANNOT store arbitrary/non-Apps-Script URLs or invalid spreadsheetId (anti-SSRF / injection)
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/admin_integrations`).doc("google_sheets").set({
      ...validPayload,
      scriptUrl: "https://evil.example.com/steal",
    })
  );
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/admin_integrations`).doc("google_sheets").set({
      ...validPayload,
      scriptUrl: "http://127.0.0.1:8080/internal",
    })
  );
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/admin_integrations`).doc("google_sheets").set({
      ...validPayload,
      spreadsheetId: "../etc/passwd",
    })
  );

  // Super-Admin CAN create, read, list, and update valid config (OAuth + Apps Script modes)
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/admin_integrations`).doc("google_sheets").set(validPayload)
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/admin_integrations`).doc("google_sheets").get()
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/admin_integrations`).get()
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/admin_integrations`).doc("google_sheets").update({
      connectionMode: "APPS_SCRIPT",
      scriptUrl: "https://script.google.com/macros/s/AKfycbx1234567890_ValidToken/exec",
      syncToken: "test-secret-value",
      lastSyncedAtMillis: Date.now(),
      lastSyncSummary: "6 linhas sincronizadas",
      importedFingerprints: ["row_2|c1|2026-12|55.00", "row_3|c2|2026-12|60.00"],
      updatedAt: updated,
    })
  );

  // Student, regular PT, and unauthenticated users CANNOT read or list admin_integrations
  await assertFails(studentDb.collection(`users/${ALICE_UID}/admin_integrations`).doc("google_sheets").get());
  await assertFails(studentDb.collection(`users/${ALICE_UID}/admin_integrations`).get());
  await assertFails(bobDb.collection(`users/${ALICE_UID}/admin_integrations`).doc("google_sheets").get());
  await assertFails(bobDb.collection(`users/${ALICE_UID}/admin_integrations`).get());
  await assertFails(unauthDb.collection(`users/${ALICE_UID}/admin_integrations`).doc("google_sheets").get());

  // Super-Admin CAN delete
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/admin_integrations`).doc("google_sheets").delete()
  );
});

test("WorkoutPlan supports activeUntilDate and sourcePlanId with strict date validation", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: ADMIN_EMAIL }).firestore();
  const created = new Date(Date.now() - 5000);
  const updated = new Date(Date.now() - 1000);

  // Valid create with activeUntilDate + sourcePlanId
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/workout_plans`).doc("wp_active_1").set({
      userId: ALICE_UID,
      clientId: "c1",
      title: "Hipertrofia 4 Semanas",
      splitLabel: "Treino A",
      availableFromDate: "2026-12-10",
      activeUntilDate: "2027-01-07",
      sourcePlanId: "wp_template_root",
      createdAtMillis: Date.now(),
      createdAt: created,
      updatedAt: created,
    })
  );

  // Valid update of activeUntilDate (extending or clearing limit)
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/workout_plans`).doc("wp_active_1").update({
      availableFromDate: "",
      activeUntilDate: "2027-02-01",
      updatedAt: updated,
    })
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/workout_plans`).doc("wp_active_1").update({
      activeUntilDate: "",
      updatedAt: updated,
    })
  );

  // Invalid activeUntilDate format MUST fail
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/workout_plans`).doc("wp_active_1").update({
      activeUntilDate: "07/01/2027",
      updatedAt: updated,
    })
  );

  // Mutating immutable sourcePlanId on update MUST fail
  await assertFails(
    aliceDb.collection(`users/${ALICE_UID}/workout_plans`).doc("wp_active_1").update({
      sourcePlanId: "other_root",
      updatedAt: updated,
    })
  );

  // Owner can delete plan
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/workout_plans`).doc("wp_active_1").delete()
  );
});

test("Revoked membership denies further studio document and collection reads", async () => {
  const memberUid = "synthetic_revoked_member";
  const studio = "users/" + ALICE_UID;
  const otherStudio = "users/" + BOB_UID;
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await db.doc(studio + "/portal_members/" + memberUid).set({ memberUid });
    await db.doc(otherStudio + "/portal_members/" + memberUid).set({ memberUid });
    for (const collection of ["clients", "physical_assessments", "workout_plans"]) {
      await db.doc(studio + "/" + collection + "/synthetic_record").set({ synthetic: true });
    }
    await db.doc(otherStudio + "/clients/synthetic_record").set({ synthetic: true });
  });
  const member = testEnv.authenticatedContext(memberUid).firestore();
  const owner = testEnv.authenticatedContext(ALICE_UID).firestore();
  for (const collection of ["clients", "physical_assessments", "workout_plans"]) {
    await assertSucceeds(member.doc(studio + "/" + collection + "/synthetic_record").get());
    await assertSucceeds(member.collection(studio + "/" + collection).get());
  }
  await assertSucceeds(owner.doc(studio + "/portal_members/" + memberUid).delete());
  for (const collection of ["clients", "physical_assessments", "workout_plans"]) {
    await assertFails(member.doc(studio + "/" + collection + "/synthetic_record").get());
    await assertFails(member.collection(studio + "/" + collection).get());
  }
  await assertSucceeds(member.doc(otherStudio + "/clients/synthetic_record").get());
  await assertSucceeds(owner.doc(studio + "/clients/synthetic_record").get());
});

test("Unrecognized paths remain denied even to authenticated owners", async () => {
  const path = "users/" + ALICE_UID + "/synthetic_unknown_collection/record";
  await testEnv.withSecurityRulesDisabled(async context => {
    await context.firestore().doc(path).set({ synthetic: true });
  });
  for (const db of [testEnv.unauthenticatedContext().firestore(), testEnv.authenticatedContext(ALICE_UID).firestore()]) {
    await assertFails(db.doc(path).get());
    await assertFails(db.doc(path).set({ synthetic: false }));
    await assertFails(db.doc(path).delete());
  }
});

test("WorkoutPlanItem lastRepsDone and WorkoutLoadLog repsDone allow student logging with or without load and preserve omitted fields", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: ADMIN_EMAIL }).firestore();
  const studentDb = testEnv.authenticatedContext("student_reps_1").firestore();
  const created = new Date(Date.now() - 10000);
  const updated = new Date(Date.now() - 1000);

  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/settings`).doc("studio").set({
      userId: ALICE_UID,
      clientsCanEdit: true,
      cutoffHours: 12,
      whatsappWebMode: false,
      siteBaseUrl: "https://newshape.vercel.app",
      studentPortalCode: "ns_invite_reps_2026",
      seeded: true,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/portal_members`).doc("student_reps_1").set({
      userId: ALICE_UID,
      memberUid: "student_reps_1",
      inviteCode: "ns_invite_reps_2026",
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    aliceDb.collection(`users/${ALICE_UID}/workout_plan_items`).doc("wpi_reps_1").set({
      userId: ALICE_UID,
      planId: "wp1",
      exerciseId: "ex1",
      exerciseName: "Elevações na Barra",
      muscleGroup: "Costas",
      sets: 3,
      reps: "10-12",
      loadKg: "",
      restSeconds: 90,
      notes: "",
      orderIndex: 0,
      createdAt: created,
      updatedAt: created,
    })
  );

  // Student can update lastRepsDone along with empty loadKg (bodyweight)
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/workout_plan_items`).doc("wpi_reps_1").update({
      loadKg: "",
      lastRepsDone: "12, 11, 10",
      lastLoggedAtMillis: Date.now(),
      updatedAt: updated,
    })
  );

  // Partial update omitting lastRepsDone must preserve the existing lastRepsDone
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/workout_plan_items`).doc("wpi_reps_1").update({
      loadKg: "10 kg",
      lastLoadKg: "",
      lastLoggedAtMillis: Date.now(),
      updatedAt: updated,
    })
  );
  const afterPartial = await aliceDb
    .collection(`users/${ALICE_UID}/workout_plan_items`)
    .doc("wpi_reps_1")
    .get();
  assert.equal(afterPartial.data().lastRepsDone, "12, 11, 10");
  assert.equal(afterPartial.data().loadKg, "10 kg");

  // Student cannot alter PT prescribed reps target
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/workout_plan_items`).doc("wpi_reps_1").update({
      reps: "20",
      updatedAt: updated,
    })
  );
  // Student cannot exceed 40 chars on lastRepsDone
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/workout_plan_items`).doc("wpi_reps_1").update({
      lastRepsDone: "1".repeat(45),
      updatedAt: updated,
    })
  );

  // Student can log load + repsDone
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/workout_load_logs`).doc("log_reps_both").set({
      userId: ALICE_UID,
      clientId: "c1",
      planId: "wp1",
      planItemId: "wpi_reps_1",
      exerciseId: "ex1",
      exerciseName: "Supino Plano",
      loadKg: "60 kg",
      repsDone: "12",
      numericKg: 60.0,
      loggedAtMillis: Date.now(),
      createdAt: created,
      updatedAt: created,
    })
  );
  // Student can log reps-only (bodyweight exercise with empty loadKg)
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/workout_load_logs`).doc("log_reps_only").set({
      userId: ALICE_UID,
      clientId: "c1",
      planId: "wp1",
      planItemId: "wpi_reps_1",
      exerciseId: "ex1",
      exerciseName: "Elevações na Barra",
      loadKg: "",
      repsDone: "12, 11, 10",
      numericKg: 0.0,
      loggedAtMillis: Date.now(),
      createdAt: created,
      updatedAt: created,
    })
  );
  // Legacy load-only log (repsDone omitted) remains allowed
  await assertSucceeds(
    studentDb.collection(`users/${ALICE_UID}/workout_load_logs`).doc("log_load_only").set({
      userId: ALICE_UID,
      clientId: "c1",
      planId: "wp1",
      planItemId: "wpi_reps_1",
      exerciseId: "ex1",
      exerciseName: "Agachamento",
      loadKg: "80 kg",
      numericKg: 80.0,
      loggedAtMillis: Date.now(),
      createdAt: created,
      updatedAt: created,
    })
  );
  // Empty loadKg AND empty repsDone MUST fail
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/workout_load_logs`).doc("log_reps_empty").set({
      userId: ALICE_UID,
      clientId: "c1",
      planId: "wp1",
      planItemId: "wpi_reps_1",
      exerciseId: "ex1",
      exerciseName: "Elevações na Barra",
      loadKg: "",
      repsDone: "",
      numericKg: 0.0,
      loggedAtMillis: Date.now(),
      createdAt: created,
      updatedAt: created,
    })
  );
  // Empty loadKg with omitted repsDone MUST fail
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/workout_load_logs`).doc("log_both_missing").set({
      userId: ALICE_UID,
      clientId: "c1",
      planId: "wp1",
      planItemId: "wpi_reps_1",
      exerciseId: "ex1",
      exerciseName: "Elevações na Barra",
      loadKg: "",
      numericKg: 0.0,
      loggedAtMillis: Date.now(),
      createdAt: created,
      updatedAt: created,
    })
  );
  // Non-string repsDone MUST fail
  await assertFails(
    studentDb.collection(`users/${ALICE_UID}/workout_load_logs`).doc("log_reps_bad_type").set({
      userId: ALICE_UID,
      clientId: "c1",
      planId: "wp1",
      planItemId: "wpi_reps_1",
      exerciseId: "ex1",
      exerciseName: "Elevações na Barra",
      loadKg: "",
      repsDone: 12,
      numericKg: 0.0,
      loggedAtMillis: Date.now(),
      createdAt: created,
      updatedAt: created,
    })
  );
});

