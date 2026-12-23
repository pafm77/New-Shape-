import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_TEMPLATES,
  buildMessageFromTemplate,
  buildWaitlistPromotedMessage,
  mergeMessageTemplates,
} from '../src/data/seedCatalog.ts';

test('DEFAULT_TEMPLATES includes all 16 editable PT WhatsApp templates within Firestore limits', () => {
  assert.equal(DEFAULT_TEMPLATES.length, 16);
  const keys = new Set(DEFAULT_TEMPLATES.map((t) => t.templateKey));
  assert.equal(keys.size, 16);
  for (const tpl of DEFAULT_TEMPLATES) {
    assert.ok(tpl.templateKey.length >= 1 && tpl.templateKey.length <= 40);
    assert.ok(tpl.title.length >= 1 && tpl.title.length <= 80);
    assert.ok(tpl.description.length <= 200);
    assert.ok(tpl.body.length >= 1 && tpl.body.length <= 1500);
    assert.ok(tpl.defaultBody.length >= 1 && tpl.defaultBody.length <= 1500);
  }
});

test('mergeMessageTemplates preserves custom saved bodies and adds missing new defaults', () => {
  const remote = [
    {
      id: 'CONFIRMACAO',
      userId: 'pt-1',
      templateKey: 'CONFIRMACAO',
      title: 'Confirmação',
      description: 'desc',
      body: 'Confirmado personalizado para {nome}!',
      defaultBody: 'old',
    },
  ];
  const merged = mergeMessageTemplates(remote, 'pt-1');
  assert.equal(merged.length, 16);
  const conf = merged.find((t) => t.templateKey === 'CONFIRMACAO');
  assert.equal(conf?.body, 'Confirmado personalizado para {nome}!');
  const mPay = merged.find((t) => t.templateKey === 'MENSALIDADE_PENDENTE');
  assert.ok(mPay && mPay.body.includes('{mes}') && mPay.body.includes('{valor}'));
});

test('buildMessageFromTemplate replaces all extended placeholders cleanly', () => {
  const msg = buildMessageFromTemplate(
    [
      {
        id: 'FIDELIZACAO_RENOVACAO',
        userId: 'pt-1',
        templateKey: 'FIDELIZACAO_RENOVACAO',
        title: 'Fidelização',
        description: '',
        body: 'Olá {nome}! {duracao} até {data} ({dias}d) · {mes}{valor} · {idade} anos',
        defaultBody: 'default',
      },
    ],
    'FIDELIZACAO_RENOVACAO',
    'http://127.0.0.1:5173',
    {
      clientName: 'Inês Carvalho',
      durationLabel: '6 meses',
      dateLabel: '15/01/2027',
      daysCount: 12,
      monthLabel: 'Dez 2026',
      amountText: ' (€65)',
      ageYears: 32,
    }
  );
  assert.equal(msg, 'Olá Inês! 6 meses até 15/01/2027 (12d) · Dez 2026 (€65) · 32 anos');
});

test('buildWaitlistPromotedMessage uses custom LISTA_ESPERA template when provided', () => {
  const custom = [
    {
      id: 'LISTA_ESPERA',
      userId: 'pt-1',
      templateKey: 'LISTA_ESPERA',
      title: 'Lista de espera',
      description: '',
      body: 'Vaga aberta {nome}!\n{treinos}',
      defaultBody: 'default',
    },
  ];
  const msg = buildWaitlistPromotedMessage(
    'Tiago Mendes',
    {
      id: 's1',
      userId: 'pt-1',
      weekKey: '2026-W52',
      dayOfWeek: 1,
      dateLabel: 'Segunda, 21 Dez',
      timeLabel: '18:00',
      durationMinutes: 45,
      capacity: 6,
      note: '',
      startMillis: 0,
    },
    custom
  );
  assert.equal(msg, 'Vaga aberta Tiago!\n• Segunda, 21 Dez – 18h00');
});
