import {
  ClientRecord,
  FidelizacaoRecord,
  PaymentRecord,
  isOtherNonPayingClient,
  trainingTypeShortLabel,
} from '../types/studio';
import {
  buildRecentMonthOptions,
  findActiveCurrentMonthPayment,
  formatPhoneDisplay,
  formatShortDate,
  getEffectiveClientFidelizacaoMonths,
  getPaymentCategory,
  normalizePaymentMethod,
} from '../data/seedCatalog';

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel cells starting with =, +, -, @, tab, CR).
 */
function safeExcelCell(value: unknown): string | number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Number(value.toFixed(2)) : 0;
  }
  const str = String(value ?? '').trim();
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function autoFitColumns(rows: Array<Record<string, string | number>>): Array<{ wch: number }> {
  if (rows.length === 0) return [];
  const keys = Object.keys(rows[0]);
  return keys.map((key) => {
    let maxLen = key.length + 2;
    rows.forEach((row) => {
      const len = String(row[key] ?? '').length;
      if (len + 2 > maxLen) maxLen = len + 2;
    });
    return { wch: Math.min(48, Math.max(11, maxLen)) };
  });
}

export interface FullExcelExportInput {
  clients: ClientRecord[];
  payments: PaymentRecord[];
  fidelizacoes: FidelizacaoRecord[];
  periodLabel?: string;
  monthFilter?: string; // '' = all months, or 'YYYY-MM'
  clientIdFilter?: string; // '' = all clients
  statusFilter?: 'ALL' | 'PAID' | 'PENDING';
}

/**
 * Generates and downloads a complete multi-sheet Excel workbook (.xlsx) using SheetJS (lazy-loaded).
 * Strictly intended for Super-Admin financial reporting.
 */
export async function exportFullFinancialReportXlsx(
  input: FullExcelExportInput
): Promise<{ filename: string; paymentRows: number; studentRows: number }> {
  // Dynamically load SheetJS only when the Admin clicks Export (0 KB on initial page load)
  const XLSX = await import('xlsx');

  const {
    clients,
    payments,
    fidelizacoes,
    monthFilter = '',
    clientIdFilter = '',
    statusFilter = 'ALL',
  } = input;

  const recentMonths = buildRecentMonthOptions();
  const currentMonthYear = recentMonths[0]?.monthYear || '';
  const currentMonthLabel = recentMonths[0]?.monthLabel || currentMonthYear;
  const clientMap = new Map(clients.map((c) => [c.id, c]));

  // Filter payments according to current Admin filters (excluding OUTROS non-paying category from financial totals)
  const filteredPayments = payments
    .filter((p) => {
      const client = clientMap.get(p.clientId);
      if (isOtherNonPayingClient(client)) return false;
      if (monthFilter && p.monthYear !== monthFilter) return false;
      if (clientIdFilter && p.clientId !== clientIdFilter) return false;
      if (statusFilter === 'PAID' && !p.paid) return false;
      if (statusFilter === 'PENDING' && p.paid) return false;
      return true;
    })
    .slice()
    .sort((a, b) => b.paidAtMillis - a.paidAtMillis || b.monthYear.localeCompare(a.monthYear));

  const targetMonth = monthFilter || currentMonthYear;
  const payingActiveClients = clients.filter((c) => c.active && !isOtherNonPayingClient(c));

  // Build per-student financial summary rows
  const studentRows: Array<Record<string, string | number>> = clients
    .filter((c) => !clientIdFilter || c.id === clientIdFilter)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, 'pt'))
    .map((c) => {
      const isExempt = isOtherNonPayingClient(c);
      const clientAllPayments = payments.filter((p) => p.clientId === c.id);
      const clientScopedPayments = filteredPayments.filter((p) => p.clientId === c.id);
      const totalPaid = clientScopedPayments
        .filter((p) => p.paid)
        .reduce((acc, p) => acc + p.amountEur, 0);
      const explicitPending = clientScopedPayments
        .filter((p) => !p.paid)
        .reduce((acc, p) => acc + p.amountEur, 0);

      const hasPaidTargetMonth = Boolean(
        findActiveCurrentMonthPayment(c, clientAllPayments, fidelizacoes, targetMonth)
      );
      const inferredMissingThisMonth =
        !isExempt && c.active && !hasPaidTargetMonth && explicitPending === 0
          ? Math.max(0, c.monthlyFeeEur || 0)
          : 0;
      const totalPending = explicitPending + inferredMissingThisMonth;

      const latestPaid = clientAllPayments
        .filter((p) => p.paid)
        .sort((a, b) => b.paidAtMillis - a.paidAtMillis)[0];

      const fidMonths = getEffectiveClientFidelizacaoMonths(c, fidelizacoes);
      const financialState = isExempt
        ? 'Isento (Outros)'
        : !c.active
        ? 'Inativo'
        : totalPending > 0
        ? 'Em falta / Pendente'
        : hasPaidTargetMonth
        ? 'Em dia'
        : 'Sem registo no mês';

      return {
        Aluno: safeExcelCell(c.name),
        Telemóvel: safeExcelCell(formatPhoneDisplay(c.phone)),
        Modalidade: safeExcelCell(trainingTypeShortLabel(c.trainingType)),
        Estado_Aluno: c.active ? 'Ativo' : 'Inativo',
        Mensalidade_Base_EUR: safeExcelCell(isExempt ? 0 : c.monthlyFeeEur || 0),
        Fidelização: fidMonths > 1 ? `${fidMonths} meses` : 'Mensal',
        Total_Pago_EUR: safeExcelCell(totalPaid),
        Valor_Pendente_EUR: safeExcelCell(totalPending),
        Qtd_Pagamentos: clientScopedPayments.length,
        Último_Pagamento: latestPaid ? formatShortDate(latestPaid.paidAtMillis) : '—',
        Estado_Financeiro: safeExcelCell(financialState),
        Notas: safeExcelCell(c.notes || ''),
      };
    });

  // Build detailed payments ledger sheet
  const paymentRows: Array<Record<string, string | number>> = filteredPayments.map((p) => {
    const client = clientMap.get(p.clientId);
    const category = getPaymentCategory(p.note);
    const method = normalizePaymentMethod(p.note) || 'Outro';
    return {
      Data: formatShortDate(p.paidAtMillis),
      Mês_Período: safeExcelCell(p.monthLabel || p.monthYear),
      Chave_Mês: safeExcelCell(p.monthYear),
      Aluno: safeExcelCell(client?.name || 'Aluno'),
      Telemóvel: safeExcelCell(client ? formatPhoneDisplay(client.phone) : ''),
      Modalidade: safeExcelCell(trainingTypeShortLabel(client?.trainingType)),
      Categoria:
        category === 'SEGURO' ? 'Seguro' : category === 'JOIA' ? 'Jóia' : 'Mensalidade',
      Método: safeExcelCell(method),
      Valor_EUR: safeExcelCell(p.amountEur),
      Estado: p.paid ? 'Pago' : 'Pendente',
      Notas_Referência: safeExcelCell(p.note || ''),
    };
  });

  // Build overall executive summary sheet
  const totalReceived = filteredPayments
    .filter((p) => p.paid)
    .reduce((acc, p) => acc + p.amountEur, 0);
  const totalExplicitPending = filteredPayments
    .filter((p) => !p.paid)
    .reduce((acc, p) => acc + p.amountEur, 0);

  const unpaidActiveStudents = payingActiveClients.filter(
    (c) => !findActiveCurrentMonthPayment(c, payments, fidelizacoes, targetMonth)
  );
  const missingMonthlyFees = unpaidActiveStudents.reduce(
    (acc, c) => acc + Math.max(0, c.monthlyFeeEur || 0),
    0
  );
  const totalPendingAll = Math.max(totalExplicitPending, missingMonthlyFees);
  const totalBilledExpected = totalReceived + totalPendingAll;
  const collectionRatePct =
    totalBilledExpected > 0 ? Math.round((totalReceived / totalBilledExpected) * 1000) / 10 : 100;

  const byMethodTotals: Record<string, number> = { MbWay: 0, Dinheiro: 0, João: 0, Outro: 0 };
  const byModalityTotals: Record<string, number> = { Personalizado: 0, Grupo: 0 };
  filteredPayments
    .filter((p) => p.paid)
    .forEach((p) => {
      const m = normalizePaymentMethod(p.note) || 'Outro';
      byMethodTotals[m] = (byMethodTotals[m] || 0) + p.amountEur;
      const mod = trainingTypeShortLabel(clientMap.get(p.clientId)?.trainingType);
      if (mod === 'Personalizado') byModalityTotals.Personalizado += p.amountEur;
      else if (mod === 'Grupo') byModalityTotals.Grupo += p.amountEur;
    });

  const summaryRows: Array<Record<string, string | number>> = [
    { Indicador: 'Relatório Financeiro', Valor: 'New Shape Studio (Só Administrador)', Detalhe: '' },
    {
      Indicador: 'Data de Exportação',
      Valor: formatShortDate(Date.now()),
      Detalhe: input.periodLabel || (monthFilter ? `Mês ${monthFilter}` : `Referência: ${currentMonthLabel}`),
    },
    { Indicador: '', Valor: '', Detalhe: '' },
    {
      Indicador: 'Total Faturado / Previsto (€)',
      Valor: safeExcelCell(totalBilledExpected),
      Detalhe: 'Recebido + Pendentes/Em falta',
    },
    {
      Indicador: 'Total Recebido (€)',
      Valor: safeExcelCell(totalReceived),
      Detalhe: `${filteredPayments.filter((p) => p.paid).length} pagamento(s) confirmados`,
    },
    {
      Indicador: 'Valores Pendentes / Em Falta (€)',
      Valor: safeExcelCell(totalPendingAll),
      Detalhe: `${unpaidActiveStudents.length} aluno(s) ativo(s) sem mensalidade paga em ${targetMonth}`,
    },
    {
      Indicador: 'Taxa de Cobrança (%)',
      Valor: `${collectionRatePct}%`,
      Detalhe: `${payingActiveClients.length - unpaidActiveStudents.length}/${payingActiveClients.length} alunos ativos em dia`,
    },
    { Indicador: '', Valor: '', Detalhe: '' },
    {
      Indicador: 'Recebido — Treino Personalizado (€)',
      Valor: safeExcelCell(byModalityTotals.Personalizado),
      Detalhe: '',
    },
    {
      Indicador: 'Recebido — Treino em Grupo (€)',
      Valor: safeExcelCell(byModalityTotals.Grupo),
      Detalhe: '',
    },
    { Indicador: '', Valor: '', Detalhe: '' },
    { Indicador: 'Método — MbWay (€)', Valor: safeExcelCell(byMethodTotals.MbWay), Detalhe: '' },
    { Indicador: 'Método — Dinheiro (€)', Valor: safeExcelCell(byMethodTotals.Dinheiro), Detalhe: '' },
    { Indicador: 'Método — João (€)', Valor: safeExcelCell(byMethodTotals.João), Detalhe: '' },
    { Indicador: 'Método — Outro (€)', Valor: safeExcelCell(byMethodTotals.Outro), Detalhe: '' },
  ];

  // Assemble Workbook
  const wb = XLSX.utils.book_new();

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = autoFitColumns(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumo Faturação');

  const wsStudents = XLSX.utils.json_to_sheet(
    studentRows.length > 0
      ? studentRows
      : [{ Info: 'Sem alunos para os filtros selecionados.' }]
  );
  wsStudents['!cols'] = autoFitColumns(studentRows);
  XLSX.utils.book_append_sheet(wb, wsStudents, 'Resumo por Aluno');

  const wsPayments = XLSX.utils.json_to_sheet(
    paymentRows.length > 0
      ? paymentRows
      : [{ Info: 'Sem pagamentos para os filtros selecionados.' }]
  );
  wsPayments['!cols'] = autoFitColumns(paymentRows);
  XLSX.utils.book_append_sheet(wb, wsPayments, 'Histórico Pagamentos');

  const dateSlug = new Date().toISOString().slice(0, 10);
  const suffix = monthFilter ? `_${monthFilter}` : '';
  const filename = `NewShape_Relatorio_Financeiro${suffix}_${dateSlug}.xlsx`;
  XLSX.writeFile(wb, filename);

  return {
    filename,
    paymentRows: paymentRows.length,
    studentRows: studentRows.length,
  };
}
