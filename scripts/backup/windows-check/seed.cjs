'use strict';
// A few fictitious documents for the rehearsal.
const tool = require('../firestore-backup.cjs');
const s = (v) => ({ stringValue: v });
tool.writeDocuments(tool.emulatorTarget('127.0.0.1:8085', 'demo-new-shape', 'ensaio'), [
  { path: 'users/pt/clients/c1', fields: { name: s('Ana Ficticia – Ação') } },
  { path: 'users/pt/workout_plans/p1', fields: { clientId: s('c1'), title: s('Treino A') } },
  { path: 'users/pt/clients/c1/notas/n1', fields: { texto: s('subcoleção') } },
]).catch((error) => { console.error(error.message); process.exitCode = 1; });
