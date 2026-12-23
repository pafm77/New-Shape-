import type {
  ClientRecord,
  WorkoutPlanItemRecord,
  WorkoutPlanRecord,
} from '../types/studio.ts';

interface GroupedBlock {
  blockNumber: number;
  isGrouped: boolean;
  groupLabel: string;
  items: WorkoutPlanItemRecord[];
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatIsoPtDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim());
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function formatTodayPt(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

function groupSortedItems(items: WorkoutPlanItemRecord[]): GroupedBlock[] {
  const sorted = [...items].sort((a, b) => a.orderIndex - b.orderIndex);
  const blocks: GroupedBlock[] = [];
  let idx = 0;
  let blockNumber = 1;

  while (idx < sorted.length) {
    const current = sorted[idx];
    const group = (current.supersetGroup || '').trim();
    if (group) {
      const grouped: WorkoutPlanItemRecord[] = [current];
      let nextIdx = idx + 1;
      while (
        nextIdx < sorted.length &&
        (sorted[nextIdx].supersetGroup || '').trim() === group
      ) {
        grouped.push(sorted[nextIdx]);
        nextIdx += 1;
      }
      if (grouped.length >= 2) {
        const groupLabel =
          grouped.length === 2
            ? 'Bi-set · Sem descanso entre eles'
            : grouped.length === 3
            ? 'Tri-set · Sem descanso entre eles'
            : `Circuito (${grouped.length}) · Sem descanso entre eles`;
        blocks.push({
          blockNumber: blockNumber++,
          isGrouped: true,
          groupLabel,
          items: grouped,
        });
        idx = nextIdx;
        continue;
      }
    }

    blocks.push({
      blockNumber: blockNumber++,
      isGrouped: false,
      groupLabel: '',
      items: [current],
    });
    idx += 1;
  }

  return blocks;
}

function itemLabel(block: GroupedBlock, indexInBlock: number): string {
  if (!block.isGrouped) return `${block.blockNumber}`;
  const letter = String.fromCharCode(65 + (indexInBlock % 26));
  return `${block.blockNumber}${letter}`;
}

function formatPlanValidity(plan: Pick<WorkoutPlanRecord, 'availableFromDate' | 'activeUntilDate'>): string {
  const from = (plan.availableFromDate || '').trim();
  const until = (plan.activeUntilDate || '').trim();
  const parts: string[] = [];
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) parts.push(`Início: ${formatIsoPtDate(from)}`);
  if (/^\d{4}-\d{2}-\d{2}$/.test(until)) parts.push(`Até: ${formatIsoPtDate(until)}`);
  return parts.join(' · ');
}

export function buildDuplicatePlanTitle(originalTitle: string): string {
  const clean = (originalTitle || '').trim() || 'Plano de treino';
  const suffix = ' (Cópia)';
  if (clean.toLowerCase().endsWith('(cópia)')) {
    return clean.slice(0, 120);
  }
  const maxBase = Math.max(1, 120 - suffix.length);
  return `${clean.slice(0, maxBase)}${suffix}`;
}

export function formatWorkoutPlanWhatsAppText(
  plan: Pick<WorkoutPlanRecord, 'title' | 'splitLabel' | 'availableFromDate' | 'activeUntilDate'>,
  items: WorkoutPlanItemRecord[],
  clientName?: string
): string {
  const cleanName = (clientName || '').trim();
  const headerLines: string[] = [];
  if (cleanName) {
    headerLines.push(`Olá ${cleanName}! Segue o teu plano de treino New Shape 💪`);
    headerLines.push('');
  }
  headerLines.push(`*${plan.title.trim()}*`);
  if (plan.splitLabel && plan.splitLabel.trim()) {
    headerLines.push(`_${plan.splitLabel.trim()}_`);
  }
  const validity = formatPlanValidity(plan);
  if (validity) {
    headerLines.push(`📅 ${validity}`);
  }

  const blocks = groupSortedItems(items);
  if (blocks.length === 0) {
    headerLines.push('', 'Ainda sem exercícios neste plano.');
    return headerLines.join('\n');
  }

  const bodyLines: string[] = [''];
  blocks.forEach((block) => {
    if (block.isGrouped) {
      bodyLines.push(`⚡ *${block.groupLabel}*`);
    }
    block.items.forEach((item, inIdx) => {
      const isNonLast = block.isGrouped && inIdx < block.items.length - 1;
      const isLastInGroup = block.isGrouped && inIdx === block.items.length - 1;
      const details: string[] = [`${item.sets}×${item.reps}`];
      if (item.loadKg && item.loadKg.trim()) details.push(item.loadKg.trim());
      if (isNonLast) {
        details.push('sem descanso');
      } else if (isLastInGroup) {
        details.push(`descanso ${item.restSeconds}s após bloco`);
      } else {
        details.push(`descanso ${item.restSeconds}s`);
      }
      bodyLines.push(`*${itemLabel(block, inIdx)}.* ${item.exerciseName.trim()}`);
      bodyLines.push(`   ${details.join(' · ')}`);
      if (item.notes && item.notes.trim()) {
        bodyLines.push(`   _Nota: ${item.notes.trim()}_`);
      }
    });
    bodyLines.push('');
  });

  bodyLines.push('Bom treino! 🔥');
  return [...headerLines, ...bodyLines].join('\n').trim();
}

export interface WorkoutPlanPdfInput {
  plan: WorkoutPlanRecord;
  items: WorkoutPlanItemRecord[];
  client?: ClientRecord | null;
  generatedDate?: string;
}

export function buildWorkoutPlanPrintHtml(input: WorkoutPlanPdfInput): string {
  const { plan, items, client } = input;
  const generatedDate = input.generatedDate || formatTodayPt();
  const blocks = groupSortedItems(items);
  const validity = formatPlanValidity(plan);
  const isDraft = !plan.clientId || !plan.clientId.trim();
  const recipientLabel = client?.name
    ? client.name
    : isDraft
    ? 'Modelo reutilizável (sem aluno)'
    : 'Aluno New Shape';

  const rowsHtml = blocks
    .map((block) => {
      const groupBanner = block.isGrouped
        ? `<tr class="group-row"><td colspan="5">⚡ ${escapeHtml(block.groupLabel)}</td></tr>`
        : '';
      const itemRows = block.items
        .map((item, inIdx) => {
          const isNonLast = block.isGrouped && inIdx < block.items.length - 1;
          const restLabel = isNonLast ? 'Sem descanso' : `${item.restSeconds}s`;
          const notesLine =
            item.notes && item.notes.trim()
              ? `<div class="ex-notes">${escapeHtml(item.notes.trim())}</div>`
              : '';
          const groupMeta =
            item.muscleGroup && item.muscleGroup.trim()
              ? `<span class="ex-group">${escapeHtml(item.muscleGroup.trim())}</span>`
              : '';
          return `
            <tr${block.isGrouped ? ' class="grouped-item"' : ''}>
              <td class="col-idx">${escapeHtml(itemLabel(block, inIdx))}</td>
              <td class="col-name">
                <div class="ex-name">${escapeHtml(item.exerciseName.trim())} ${groupMeta}</div>
                ${notesLine}
              </td>
              <td class="col-num">${escapeHtml(`${item.sets} × ${item.reps}`)}</td>
              <td class="col-load">${escapeHtml(item.loadKg?.trim() || '—')}</td>
              <td class="col-rest">${escapeHtml(restLabel)}</td>
            </tr>`;
        })
        .join('');
      return groupBanner + itemRows;
    })
    .join('');

  return `<!doctype html>
<html lang="pt">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(plan.title)} · New Shape</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #121214;
      color: #F4F4F5;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .actions {
      display: flex;
      gap: 8px;
      margin: 0 auto 14px;
      max-width: 820px;
      justify-content: flex-end;
    }
    .btn {
      background: #EAB308;
      color: #121214;
      border: 0;
      border-radius: 10px;
      padding: 10px 16px;
      font-weight: 800;
      font-size: 13px;
      cursor: pointer;
    }
    .page {
      max-width: 820px;
      margin: 0 auto;
      background: #18181B;
      border: 1px solid #323238;
      border-radius: 18px;
      padding: 28px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      border-bottom: 2px solid #EAB308;
      padding-bottom: 16px;
      margin-bottom: 20px;
    }
    .brand { font-size: 22px; font-weight: 900; letter-spacing: 0.08em; color: #FACC15; }
    .brand-sub { font-size: 11px; color: #A1A1AA; margin-top: 2px; text-transform: uppercase; letter-spacing: 0.12em; }
    .plan-title { font-size: 21px; font-weight: 800; color: #FFFFFF; margin: 10px 0 4px; }
    .meta { font-size: 12px; color: #A1A1AA; }
    .pill {
      display: inline-block;
      background: #3D3314;
      border: 1px solid #EAB308;
      color: #FACC15;
      font-size: 11px;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: 999px;
      margin: 4px 6px 0 0;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
      background: #242429;
      border-radius: 12px;
      overflow: hidden;
      margin-bottom: 18px;
    }
    th, td {
      padding: 10px;
      text-align: left;
      border-bottom: 1px solid #323238;
      vertical-align: top;
    }
    th {
      background: #1B1B1E;
      color: #FACC15;
      font-weight: 700;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .group-row td {
      background: #3D3314;
      color: #FACC15;
      font-weight: 800;
      font-size: 11px;
      letter-spacing: 0.03em;
      padding: 6px 10px;
      border-left: 4px solid #EAB308;
    }
    .grouped-item td:first-child {
      border-left: 4px solid #EAB308;
    }
    .col-idx { width: 46px; font-weight: 800; color: #FACC15; }
    .col-num { width: 108px; font-weight: 700; color: #F4F4F5; white-space: nowrap; }
    .col-load { width: 96px; color: #FACC15; font-weight: 700; }
    .col-rest { width: 104px; color: #A1A1AA; white-space: nowrap; }
    .ex-name { font-weight: 700; color: #FFFFFF; }
    .ex-group {
      display: inline-block;
      margin-left: 6px;
      font-size: 10px;
      font-weight: 600;
      color: #A1A1AA;
      border: 1px solid #323238;
      border-radius: 999px;
      padding: 1px 6px;
    }
    .ex-notes { font-size: 11px; color: #A1A1AA; margin-top: 3px; }
    .empty {
      padding: 20px;
      text-align: center;
      color: #A1A1AA;
      background: #242429;
      border: 1px solid #323238;
      border-radius: 12px;
      margin-bottom: 18px;
      font-size: 13px;
    }
    .footer {
      border-top: 1px solid #323238;
      padding-top: 12px;
      font-size: 11px;
      color: #71717A;
      display: flex;
      justify-content: space-between;
      gap: 12px;
    }
    @media print {
      body { background: #121214; padding: 0; }
      .actions { display: none !important; }
      .page { border: none; border-radius: 0; max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="actions">
    <button class="btn" onclick="window.print()">Guardar como PDF / Imprimir</button>
  </div>
  <div class="page">
    <div class="header">
      <div>
        <div class="brand">NEW SHAPE</div>
        <div class="brand-sub">Ficha Oficial de Plano de Treino</div>
        <div class="plan-title">${escapeHtml(plan.title.trim())}</div>
        <div class="meta">
          <span class="pill">${escapeHtml(recipientLabel)}</span>
          ${plan.splitLabel?.trim() ? `<span class="pill">${escapeHtml(plan.splitLabel.trim())}</span>` : ''}
          ${validity ? `<span class="pill">${escapeHtml(validity)}</span>` : ''}
        </div>
      </div>
      <div class="meta" style="text-align:right">
        <div><strong>Exercícios</strong></div>
        <div>${items.length}</div>
        <div style="margin-top:6px"><strong>Emitido em</strong></div>
        <div>${escapeHtml(generatedDate)}</div>
      </div>
    </div>

    ${
      items.length === 0
        ? '<div class="empty">Ainda sem exercícios neste plano de treino.</div>'
        : `<table>
      <thead>
        <tr>
          <th>#</th>
          <th>Exercício</th>
          <th>Séries × Reps</th>
          <th>Carga</th>
          <th>Descanso</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>`
    }

    <div class="footer">
      <span>New Shape · Estúdio de Treino Personalizado &amp; Grupo</span>
      <span>Ficha gerada em ${escapeHtml(generatedDate)}</span>
    </div>
  </div>
  <script>
    setTimeout(function() { window.print(); }, 350);
  </script>
</body>
</html>`;
}

export function openWorkoutPlanPdfReport(input: WorkoutPlanPdfInput): boolean {
  const html = buildWorkoutPlanPrintHtml(input);
  const win = window.open('', '_blank', 'width=900,height=980');
  if (!win) return false;
  try {
    win.opener = null;
  } catch {
    // Ignore read-only opener implementations in restricted webviews.
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}
