import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDuplicatePlanTitle,
  buildWorkoutPlanPrintHtml,
  formatWorkoutPlanWhatsAppText,
  openWorkoutPlanPdfReport,
} from '../src/services/workoutPlanShare.ts';

test('buildDuplicatePlanTitle appends (Cópia), respects max 120 chars, and avoids doubling', () => {
  assert.equal(buildDuplicatePlanTitle('Treino A'), 'Treino A (Cópia)');
  assert.equal(buildDuplicatePlanTitle('Treino A (Cópia)'), 'Treino A (Cópia)');
  assert.equal(buildDuplicatePlanTitle('   '), 'Plano de treino (Cópia)');
  const longTitle = 'X'.repeat(130);
  const res = buildDuplicatePlanTitle(longTitle);
  assert.equal(res.length, 120);
  assert.ok(res.endsWith(' (Cópia)'));
});

test('formatWorkoutPlanWhatsAppText formats single and grouped superset exercises cleanly', () => {
  const plan = {
    title: 'Treino A — Upper',
    splitLabel: 'Peito / Costas',
    availableFromDate: '2026-12-23',
    activeUntilDate: '2027-01-23',
  };
  const items = [
    {
      id: 'i1',
      planId: 'p1',
      exerciseId: 'e1',
      exerciseName: 'Supino reto',
      muscleGroup: 'Peito',
      sets: 4,
      reps: '8-10',
      loadKg: '60 kg',
      restSeconds: 90,
      notes: 'Descer controlado',
      orderIndex: 0,
      supersetGroup: '',
    },
    {
      id: 'i2',
      planId: 'p1',
      exerciseId: 'e2',
      exerciseName: 'Remada curvada',
      muscleGroup: 'Costas',
      sets: 3,
      reps: '12',
      loadKg: '40 kg',
      restSeconds: 60,
      notes: '',
      orderIndex: 1,
      supersetGroup: 'grp1',
    },
    {
      id: 'i3',
      planId: 'p1',
      exerciseId: 'e3',
      exerciseName: 'Bíceps martelo',
      muscleGroup: 'Braços',
      sets: 3,
      reps: '12',
      loadKg: '12 kg',
      restSeconds: 90,
      notes: '',
      orderIndex: 2,
      supersetGroup: 'grp1',
    },
  ];

  const text = formatWorkoutPlanWhatsAppText(plan, items, 'Ana');
  assert.ok(text.includes('Olá Ana!'));
  assert.ok(text.includes('*Treino A — Upper*'));
  assert.ok(text.includes('_Peito / Costas_'));
  assert.ok(text.includes('Início: 23/12/2026 · Até: 23/01/2027'));
  assert.ok(text.includes('*1.* Supino reto'));
  assert.ok(text.includes('4×8-10 · 60 kg · descanso 90s'));
  assert.ok(text.includes('_Nota: Descer controlado_'));
  assert.ok(text.includes('Bi-set · Sem descanso entre eles'));
  assert.ok(text.includes('*2A.* Remada curvada'));
  assert.ok(text.includes('sem descanso'));
  assert.ok(text.includes('*2B.* Bíceps martelo'));
  assert.ok(text.includes('descanso 90s após bloco'));
});

test('formatWorkoutPlanWhatsAppText handles empty plans cleanly', () => {
  const text = formatWorkoutPlanWhatsAppText(
    { title: 'Modelo base', splitLabel: '', availableFromDate: '', activeUntilDate: '' },
    []
  );
  assert.ok(text.includes('*Modelo base*'));
  assert.ok(text.includes('Ainda sem exercícios neste plano.'));
});

test('buildWorkoutPlanPrintHtml escapes untrusted HTML and renders branded table', () => {
  const html = buildWorkoutPlanPrintHtml({
    plan: {
      id: 'p1',
      userId: 'u1',
      clientId: 'c1',
      title: 'Plano <script>alert(1)</script>',
      splitLabel: 'Full Body',
      availableFromDate: '',
      activeUntilDate: '',
      createdAtMillis: 0,
    },
    items: [
      {
        id: 'i1',
        planId: 'p1',
        exerciseId: 'e1',
        exerciseName: 'Agachamento <b>livre</b>',
        muscleGroup: 'Pernas',
        sets: 4,
        reps: '10',
        loadKg: '50 kg',
        restSeconds: 90,
        notes: 'Atenção à postura',
        orderIndex: 0,
      },
    ],
    client: {
      id: 'c1',
      userId: 'u1',
      name: 'Bruno & Co',
      phone: '900000001',
      active: true,
    },
    generatedDate: '22/12/2026',
  });

  assert.ok(html.includes('NEW SHAPE'));
  assert.ok(html.includes('Ficha Oficial de Plano de Treino'));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('Bruno &amp; Co'));
  assert.ok(html.includes('Agachamento &lt;b&gt;livre&lt;/b&gt;'));
  assert.ok(html.includes('22/12/2026'));
  assert.ok(html.includes('window.print()'));
});

test('openWorkoutPlanPdfReport severs window.opener before writing print HTML', () => {
  const originalWindow = globalThis.window;
  let capturedHtml = '';
  let opened = false;
  let closed = false;
  const fakeWin = {
    opener: { secret: true },
    document: {
      open() { opened = true; },
      write(html) {
        assert.equal(fakeWin.opener, null, 'opener must be cleared before document.write');
        capturedHtml = html;
      },
      close() { closed = true; },
    },
  };
  globalThis.window = { open: () => fakeWin };
  try {
    const ok = openWorkoutPlanPdfReport({
      plan: {
        id: 'p1',
        userId: 'u1',
        clientId: 'c1',
        title: 'Plano Seguro',
        splitLabel: '',
        availableFromDate: '',
        activeUntilDate: '',
        createdAtMillis: 0,
      },
      items: [],
      client: null,
      generatedDate: '23/12/2026',
    });
    assert.equal(ok, true);
    assert.equal(opened, true);
    assert.equal(closed, true);
    assert.equal(fakeWin.opener, null);
    assert.ok(capturedHtml.includes('Plano Seguro'));
  } finally {
    globalThis.window = originalWindow;
  }
});

test('openWorkoutPlanPdfReport returns false when popup is blocked', () => {
  const originalWindow = globalThis.window;
  globalThis.window = { open: () => null };
  try {
    const ok = openWorkoutPlanPdfReport({
      plan: {
        id: 'p1',
        userId: 'u1',
        clientId: 'c1',
        title: 'Plano Bloqueado',
        splitLabel: '',
        availableFromDate: '',
        activeUntilDate: '',
        createdAtMillis: 0,
      },
      items: [],
      client: null,
    });
    assert.equal(ok, false);
  } finally {
    globalThis.window = originalWindow;
  }
});
