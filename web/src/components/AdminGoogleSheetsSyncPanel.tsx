import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Filter,
  HelpCircle,
  KeyRound,
  Link2,
  RefreshCw,
  Save,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  UserPlus,
  XCircle,
} from 'lucide-react';
import {
  ClientRecord,
  FidelizacaoRecord,
  PaymentRecord,
  isOtherNonPayingClient,
} from '../types/studio';
import {
  buildRecentMonthOptions,
  findActiveCurrentMonthPayment,
  formatPhoneDisplay,
  formatShortDate,
  isExtraFeePayment,
  normalizePortuguesePhone,
} from '../data/seedCatalog';
import * as repo from '../services/firestoreRepository';
import {
  DEFAULT_GOOGLE_SHEETS_CONFIG,
  DEFAULT_SPREADSHEET_ID,
  FetchSheetResult,
  GOOGLE_APPS_SCRIPT_CODE,
  GoogleSheetsConfig,
  MatchedSheetRow,
  SheetMatchStatus,
  SheetsColumnMapping,
  autoDetectColumnMapping,
  buildRowFingerprint,
  clearGoogleSheetsAccessToken,
  clearSheetsSyncCache,
  extractSpreadsheetId,
  fetchGoogleSheetRows,
  fetchGoogleSheetRowsViaOAuth,
  getStoredGoogleSheetsAccessToken,
  hasActiveGoogleSheetsOAuthSession,
  isValidAppsScriptUrl,
  isValidSpreadsheetId,
  matchSheetRowsToClients,
  probeServerSheetsConfig,
  requestGoogleSheetsAccessToken,
} from '../services/googleSheetsSync';
import { exportFullFinancialReportXlsx } from '../services/excelExportService';
import {
  BrandCard,
  FieldLabel,
  GoldButton,
  Input,
  SecondaryButton,
  StatusPill,
} from './UiPrimitives';

interface AdminGoogleSheetsSyncPanelProps {
  uid: string;
  isSuperAdmin: boolean;
  clients: ClientRecord[];
  payments: PaymentRecord[];
  fidelizacoes: FidelizacaoRecord[];
  onBanner: (msg: string) => void;
}

type ReviewFilter = 'ACTIONABLE' | 'EXACT' | 'AMBIGUOUS' | 'NOT_FOUND' | 'DUPLICATE' | 'INVALID' | 'ALL';

const MAPPING_FIELDS: Array<{ key: keyof SheetsColumnMapping; label: string; required?: boolean }> = [
  { key: 'name', label: 'Nome do Aluno', required: true },
  { key: 'phone', label: 'Telemóvel / Contacto' },
  { key: 'amount', label: 'Valor Pago (€)', required: true },
  { key: 'status', label: 'Estado do Pagamento' },
  { key: 'date', label: 'Data / Mês' },
  { key: 'plan', label: 'Plano / Serviço' },
  { key: 'method', label: 'Método (MbWay/Dinheiro)' },
  { key: 'notes', label: 'Notas' },
  { key: 'rowId', label: 'ID / Referência (opcional)' },
];

export const AdminGoogleSheetsSyncPanel: React.FC<AdminGoogleSheetsSyncPanelProps> = ({
  uid,
  isSuperAdmin,
  clients,
  payments,
  fidelizacoes,
  onBanner,
}) => {
  // Hard defense-in-depth gate: never render or run hooks/fetches for non-admins
  if (!isSuperAdmin) return null;

  return (
    <AdminGoogleSheetsSyncPanelInner
      uid={uid}
      clients={clients}
      payments={payments}
      fidelizacoes={fidelizacoes}
      onBanner={onBanner}
    />
  );
};

const AdminGoogleSheetsSyncPanelInner: React.FC<{
  uid: string;
  clients: ClientRecord[];
  payments: PaymentRecord[];
  fidelizacoes: FidelizacaoRecord[];
  onBanner: (msg: string) => void;
}> = ({ uid, clients, payments, fidelizacoes, onBanner }) => {
  // Connection & config state
  const [config, setConfig] = useState<GoogleSheetsConfig>(DEFAULT_GOOGLE_SHEETS_CONFIG);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [serverConfigured, setServerConfigured] = useState(false);
  const [oauthConnected, setOauthConnected] = useState<boolean>(() =>
    hasActiveGoogleSheetsOAuthSession()
  );
  const [saveTokenInCloud, setSaveTokenInCloud] = useState(true);
  const [showToken, setShowToken] = useState(false);
  const [showConfigDrawer, setShowConfigDrawer] = useState(false);
  const [showAppsScriptModal, setShowAppsScriptModal] = useState(false);
  const [showMappingBar, setShowMappingBar] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  // Sync state
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [sheetResult, setSheetResult] = useState<FetchSheetResult | null>(null);
  const [activeMapping, setActiveMapping] = useState<SheetsColumnMapping>({});
  const [manualOverrides, setManualOverrides] = useState<Record<string, string>>({});
  const [creatingClientRowKey, setCreatingClientRowKey] = useState<string | null>(null);
  const [applyingBatch, setApplyingBatch] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('ACTIONABLE');

  // Admin Billing Summary & Excel Export filters
  const [exportMonthFilter, setExportMonthFilter] = useState<string>('');
  const [exportClientFilter, setExportClientFilter] = useState<string>('');
  const [exportStatusFilter, setExportStatusFilter] = useState<'ALL' | 'PAID' | 'PENDING'>('ALL');
  const [exportingXlsx, setExportingXlsx] = useState(false);

  const autoSyncedRef = useRef(false);
  const clientMap = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);
  const sortedClients = useMemo(
    () => clients.slice().sort((a, b) => a.name.localeCompare(b.name, 'pt')),
    [clients]
  );

  // Load saved Super-Admin integration config & probe Vercel server env configuration
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [stored, probe] = await Promise.all([
          repo.fetchGoogleSheetsConfig(uid).catch(() => null),
          probeServerSheetsConfig(),
        ]);
        if (!active) return;
        setServerConfigured(probe.serverConfigured);
        setOauthConnected(hasActiveGoogleSheetsOAuthSession());
        if (stored) {
          setConfig({
            connectionMode: stored.connectionMode || 'GOOGLE_OAUTH',
            spreadsheetId: stored.spreadsheetId || DEFAULT_SPREADSHEET_ID,
            scriptUrl: stored.scriptUrl,
            sheetName: stored.sheetName || probe.defaultSheetName || '',
            syncToken: stored.syncToken || '',
            autoSyncOnOpen: stored.autoSyncOnOpen,
            columnMapping: stored.columnMapping || {},
            importedFingerprints: stored.importedFingerprints || [],
            lastSyncedAtMillis: stored.lastSyncedAtMillis || 0,
            lastSyncSummary: stored.lastSyncSummary || '',
          });
          setActiveMapping(stored.columnMapping || {});
          setSaveTokenInCloud(Boolean(stored.syncToken));
        } else {
          setConfig((prev) => ({
            ...prev,
            connectionMode: probe.serverConfigured ? 'APPS_SCRIPT' : 'GOOGLE_OAUTH',
            spreadsheetId: DEFAULT_SPREADSHEET_ID,
            sheetName: probe.defaultSheetName || '',
          }));
        }
      } finally {
        if (active) setConfigLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [uid]);

  const cleanSpreadsheetId = extractSpreadsheetId(config.spreadsheetId) || DEFAULT_SPREADSHEET_ID;
  const isOAuthMode = config.connectionMode === 'GOOGLE_OAUTH';

  const canSyncWithoutPopup = isOAuthMode
    ? isValidSpreadsheetId(cleanSpreadsheetId) && oauthConnected
    : serverConfigured ||
      (isValidAppsScriptUrl(config.scriptUrl) && config.syncToken.trim().length >= 8);

  const canSyncOnClick = isOAuthMode
    ? isValidSpreadsheetId(cleanSpreadsheetId)
    : canSyncWithoutPopup;

  const handleSyncNow = useCallback(
    async (
      forceRefresh = true,
      options?: { overrideTab?: string; allowInteractiveAuth?: boolean }
    ) => {
      const targetTab =
        options?.overrideTab !== undefined ? options.overrideTab : config.sheetName;
      const allowInteractiveAuth = options?.allowInteractiveAuth ?? true;

      if (!canSyncOnClick) {
        setShowConfigDrawer(true);
        setSyncError(
          isOAuthMode
            ? 'Insere um ID ou URL válido do documento Google Sheets.'
            : 'Configura primeiro o URL do Google Apps Script e o Token Secreto.'
        );
        return;
      }

      setSyncing(true);
      setSyncError(null);
      try {
        let res: FetchSheetResult;
        if (isOAuthMode) {
          let token = getStoredGoogleSheetsAccessToken();
          if (!token) {
            if (!allowInteractiveAuth) {
              setOauthConnected(false);
              return;
            }
            token = await requestGoogleSheetsAccessToken();
            setOauthConnected(true);
          }
          res = await fetchGoogleSheetRowsViaOAuth({
            spreadsheetId: cleanSpreadsheetId,
            sheetName: targetTab,
            accessToken: token,
            forceRefresh,
          });
          setOauthConnected(true);
        } else {
          res = await fetchGoogleSheetRows({
            scriptUrl: config.scriptUrl,
            syncToken: config.syncToken,
            sheetName: targetTab,
            forceRefresh,
          });
        }

        setSheetResult(res);
        setConfig((prev) => ({
          ...prev,
          spreadsheetId: cleanSpreadsheetId,
          sheetName: res.sheetName,
        }));
        const detected = autoDetectColumnMapping(res.headers, config.columnMapping);
        setActiveMapping(detected);
        // If essential columns weren't detected automatically, reveal the mapping bar right away
        if (!detected.name || !detected.amount) {
          setShowMappingBar(true);
        }
        setManualOverrides({});
        if (forceRefresh) {
          onBanner(
            `Google Sheets "${res.spreadsheetTitle || res.sheetName}" sincronizado (${res.rows.length} linha(s) em "${res.sheetName}") ✓`
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao sincronizar Google Sheets.';
        if (msg.includes('expirou') || msg.includes('Autorização Google')) {
          setOauthConnected(false);
        }
        setSyncError(msg);
      } finally {
        setSyncing(false);
      }
    },
    [
      canSyncOnClick,
      cleanSpreadsheetId,
      config.columnMapping,
      config.scriptUrl,
      config.sheetName,
      config.syncToken,
      isOAuthMode,
      onBanner,
    ]
  );

  // Automatic silent sync on opening the Admin Finance panel (once per mount, respecting cache, never pops up unexpectedly)
  useEffect(() => {
    if (!configLoaded || autoSyncedRef.current) return;
    if (config.autoSyncOnOpen && canSyncWithoutPopup) {
      autoSyncedRef.current = true;
      void handleSyncNow(false, { allowInteractiveAuth: false });
    }
  }, [configLoaded, config.autoSyncOnOpen, canSyncWithoutPopup, handleSyncNow]);

  const handleSaveConfig = async () => {
    const cleanUrl = config.scriptUrl.trim();
    const extractedId = extractSpreadsheetId(config.spreadsheetId);
    if (config.connectionMode === 'GOOGLE_OAUTH' && !extractedId) {
      setSyncError('ID ou URL do documento Google Sheets inválido.');
      return;
    }
    if (config.connectionMode === 'APPS_SCRIPT' && cleanUrl && !isValidAppsScriptUrl(cleanUrl)) {
      setSyncError(
        'URL inválido. Deve seguir o formato https://script.google.com/macros/s/.../exec'
      );
      return;
    }
    setSavingConfig(true);
    setSyncError(null);
    try {
      await repo.saveGoogleSheetsConfig(uid, {
        connectionMode: config.connectionMode,
        spreadsheetId: extractedId || DEFAULT_SPREADSHEET_ID,
        scriptUrl: cleanUrl,
        sheetName: config.sheetName.trim(),
        syncToken: saveTokenInCloud ? config.syncToken.trim() : '',
        autoSyncOnOpen: config.autoSyncOnOpen,
        columnMapping: activeMapping as Record<string, string>,
        importedFingerprints: config.importedFingerprints,
        lastSyncedAtMillis: config.lastSyncedAtMillis,
        lastSyncSummary: config.lastSyncSummary,
      });
      setConfig((prev) => ({
        ...prev,
        spreadsheetId: extractedId || DEFAULT_SPREADSHEET_ID,
      }));
      clearSheetsSyncCache();
      onBanner('Configuração segura do Google Sheets guardada ✓');
      setShowConfigDrawer(false);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Erro ao guardar configuração.');
    } finally {
      setSavingConfig(false);
    }
  };

  // Match all fetched rows against current students & deduplication ledger
  const matchedRows: MatchedSheetRow[] = useMemo(() => {
    if (!sheetResult) return [];
    return matchSheetRowsToClients({
      sheetName: sheetResult.sheetName,
      rows: sheetResult.rows,
      mapping: activeMapping,
      clients,
      existingPayments: payments,
      importedFingerprints: config.importedFingerprints,
    });
  }, [sheetResult, activeMapping, clients, payments, config.importedFingerprints]);

  // Apply manual dropdown overrides for AMBIGUOUS / NOT_FOUND rows
  const effectiveRows = useMemo(() => {
    return matchedRows.map((row) => {
      const overrideId = manualOverrides[row.rowKey];
      if (!overrideId) return row;
      const resolvedClient = clientMap.get(overrideId) || null;
      if (!resolvedClient) return row;
      const fp = buildRowFingerprint({
        sheetName: sheetResult?.sheetName || config.sheetName,
        rowNumber: row.rowNumber,
        externalRowId: row.externalRowId,
        clientId: resolvedClient.id,
        monthYear: row.monthYear,
        amountEur: row.amountEur,
        dateDisplay: row.dateDisplay,
      });
      const dupByFp = config.importedFingerprints.includes(fp);
      const dupByPayment = payments.some(
        (p) =>
          p.clientId === resolvedClient.id &&
          p.monthYear === row.monthYear &&
          Math.abs(p.amountEur - row.amountEur) < 0.01 &&
          p.paid === row.paid
      );
      return {
        ...row,
        matchedClient: resolvedClient,
        matchStatus: 'EXACT' as SheetMatchStatus,
        matchReason: 'Associado manualmente pelo Admin',
        fingerprint: fp,
        isDuplicate: dupByFp || dupByPayment,
        duplicateReason: dupByFp
          ? 'Já sincronizado anteriormente'
          : dupByPayment
          ? `Já existe registo de €${row.amountEur.toFixed(2)} em ${row.monthLabel}`
          : '',
      };
    });
  }, [matchedRows, manualOverrides, clientMap, sheetResult?.sheetName, config.sheetName, config.importedFingerprints, payments]);

  const counts = useMemo(() => {
    let exactNew = 0;
    let ambiguous = 0;
    let notFound = 0;
    let invalid = 0;
    let duplicates = 0;
    effectiveRows.forEach((r) => {
      if (r.isDuplicate) {
        duplicates += 1;
        return;
      }
      if (r.matchStatus === 'EXACT') exactNew += 1;
      else if (r.matchStatus === 'AMBIGUOUS') ambiguous += 1;
      else if (r.matchStatus === 'NOT_FOUND') notFound += 1;
      else invalid += 1;
    });
    return { exactNew, ambiguous, notFound, invalid, duplicates, total: effectiveRows.length };
  }, [effectiveRows]);

  const readyToApplyRows = useMemo(
    () => effectiveRows.filter((r) => !r.isDuplicate && r.matchStatus === 'EXACT' && r.matchedClient),
    [effectiveRows]
  );

  const visibleReviewRows = useMemo(() => {
    return effectiveRows.filter((r) => {
      if (reviewFilter === 'ALL') return true;
      if (reviewFilter === 'DUPLICATE') return r.isDuplicate;
      if (reviewFilter === 'ACTIONABLE') return !r.isDuplicate && r.matchStatus !== 'INVALID';
      if (reviewFilter === 'INVALID') return r.matchStatus === 'INVALID';
      return !r.isDuplicate && r.matchStatus === reviewFilter;
    });
  }, [effectiveRows, reviewFilter]);

  const handleApplyRows = async (rowsToApply: MatchedSheetRow[]) => {
    const validItems: repo.SyncedPaymentApplyItem[] = rowsToApply
      .filter((r) => !r.isDuplicate && r.matchedClient && r.matchStatus === 'EXACT')
      .map((r) => ({
        clientId: r.matchedClient!.id,
        monthYear: r.monthYear,
        monthLabel: r.monthLabel,
        amountEur: r.amountEur,
        paid: r.paid,
        paidAtMillis: r.dateMillis,
        note: r.notes,
        fingerprint: r.fingerprint,
        updateClientBaseFeeIfZero:
          (r.matchedClient!.monthlyFeeEur || 0) <= 0 &&
          !isOtherNonPayingClient(r.matchedClient!) &&
          !isExtraFeePayment(r.notes),
      }));

    if (validItems.length === 0) {
      onBanner('Não há novas correspondências prontas para aplicar.');
      return;
    }

    setApplyingBatch(true);
    try {
      const { createdCount, mergedFingerprints } = await repo.applySyncedSheetPaymentsBatch(
        uid,
        validItems,
        config.importedFingerprints,
        {
          connectionMode: config.connectionMode,
          spreadsheetId: cleanSpreadsheetId,
          scriptUrl: config.scriptUrl.trim(),
          sheetName: sheetResult?.sheetName || config.sheetName,
          syncToken: saveTokenInCloud ? config.syncToken.trim() : '',
          autoSyncOnOpen: config.autoSyncOnOpen,
          columnMapping: activeMapping as Record<string, string>,
        }
      );
      setConfig((prev) => ({
        ...prev,
        importedFingerprints: mergedFingerprints,
        lastSyncedAtMillis: Date.now(),
        lastSyncSummary: `${createdCount} pagamento(s) aplicado(s) do Google Sheets`,
      }));
      onBanner(`${createdCount} pagamento(s) aplicado(s) e históricos atualizados ✓`);
    } catch (err) {
      onBanner(err instanceof Error ? err.message : 'Erro ao aplicar pagamentos em lote.');
    } finally {
      setApplyingBatch(false);
    }
  };

  const handleCreateClientFromRow = async (row: MatchedSheetRow) => {
    const cleanName = row.rawName.trim() || `Aluno ${row.rawPhone || row.rowNumber}`;
    setCreatingClientRowKey(row.rowKey);
    try {
      const newClientId = await repo.addClient(uid, {
        name: cleanName,
        phone: normalizePortuguesePhone(row.rawPhone),
        notes: row.plan ? `Criado via Google Sheets (${row.plan})` : 'Criado via Google Sheets',
        newClient: true,
        monthlyFeeEur: row.inferredTrainingType === 'OUTROS' ? 0 : row.amountEur,
        trainingType: row.inferredTrainingType,
      });
      setManualOverrides((prev) => ({ ...prev, [row.rowKey]: newClientId }));
      onBanner(`Aluno "${cleanName}" criado e associado à linha #${row.rowNumber} ✓`);
    } catch (err) {
      onBanner(err instanceof Error ? err.message : 'Erro ao criar aluno.');
    } finally {
      setCreatingClientRowKey(null);
    }
  };

  // --- Admin Billing Summary (Total Faturado, Total Recebido, Pendentes) + Quick Filters ---
  const availableMonths = useMemo(() => {
    const map = new Map<string, string>();
    buildRecentMonthOptions().forEach((m) => map.set(m.monthYear, m.monthLabel));
    payments.forEach((p) => {
      if (p.monthYear && !map.has(p.monthYear)) {
        map.set(p.monthYear, p.monthLabel || p.monthYear);
      }
    });
    return Array.from(map.entries())
      .map(([monthYear, monthLabel]) => ({ monthYear, monthLabel }))
      .sort((a, b) => b.monthYear.localeCompare(a.monthYear));
  }, [payments]);

  const currentMonthYear = buildRecentMonthOptions()[0]?.monthYear || '';

  const billingSummary = useMemo(() => {
    const scopedPayments = payments.filter((p) => {
      const c = clientMap.get(p.clientId);
      if (isOtherNonPayingClient(c)) return false;
      if (exportMonthFilter && p.monthYear !== exportMonthFilter) return false;
      if (exportClientFilter && p.clientId !== exportClientFilter) return false;
      if (exportStatusFilter === 'PAID' && !p.paid) return false;
      if (exportStatusFilter === 'PENDING' && p.paid) return false;
      return true;
    });

    const received = scopedPayments
      .filter((p) => p.paid)
      .reduce((acc, p) => acc + p.amountEur, 0);
    const explicitPending = scopedPayments
      .filter((p) => !p.paid)
      .reduce((acc, p) => acc + p.amountEur, 0);

    const targetMonth = exportMonthFilter || currentMonthYear;
    const missingFromActive = clients
      .filter(
        (c) =>
          c.active &&
          !isOtherNonPayingClient(c) &&
          (!exportClientFilter || c.id === exportClientFilter) &&
          !findActiveCurrentMonthPayment(c, payments, fidelizacoes, targetMonth)
      )
      .reduce((acc, c) => acc + Math.max(0, c.monthlyFeeEur || 0), 0);

    const pending =
      exportStatusFilter === 'PAID'
        ? 0
        : Math.max(explicitPending, missingFromActive);
    const totalBilled = received + pending;

    return {
      totalBilled,
      received,
      pending,
      count: scopedPayments.length,
    };
  }, [
    payments,
    clients,
    fidelizacoes,
    clientMap,
    exportMonthFilter,
    exportClientFilter,
    exportStatusFilter,
    currentMonthYear,
  ]);

  const handleExportXlsx = async () => {
    setExportingXlsx(true);
    try {
      const selectedMonthObj = availableMonths.find((m) => m.monthYear === exportMonthFilter);
      const selectedClientObj = exportClientFilter ? clientMap.get(exportClientFilter) : null;
      const periodParts = [
        selectedMonthObj ? selectedMonthObj.monthLabel : 'Todos os meses',
        selectedClientObj ? `Aluno: ${selectedClientObj.name}` : 'Todos os alunos',
        exportStatusFilter === 'PAID'
          ? 'Só Pagos'
          : exportStatusFilter === 'PENDING'
          ? 'Só Pendentes'
          : 'Todos os estados',
      ];
      const res = await exportFullFinancialReportXlsx({
        clients,
        payments,
        fidelizacoes,
        periodLabel: periodParts.join(' · '),
        monthFilter: exportMonthFilter,
        clientIdFilter: exportClientFilter,
        statusFilter: exportStatusFilter,
      });
      onBanner(
        `Excel "${res.filename}" exportado (${res.paymentRows} pagamento(s), ${res.studentRows} aluno(s)) ✓`
      );
    } catch (err) {
      onBanner(err instanceof Error ? err.message : 'Erro ao exportar Excel (.xlsx).');
    } finally {
      setExportingXlsx(false);
    }
  };

  return (
    <BrandCard highlight>
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#EAB308]/50 bg-[#3D3314] text-[#FACC15]">
            <Cloud className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-[#F4F4F5]">
                Sincronização Direta Google Sheets &amp; Relatório Excel
              </h3>
              <StatusPill tone="gold">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3" />
                  Só Admin
                </span>
              </StatusPill>
              {isOAuthMode ? (
                oauthConnected ? (
                  <StatusPill tone="green">Google OAuth Ligado</StatusPill>
                ) : (
                  <StatusPill tone="blue">Doc Ligado (Autorizar 1 Clique)</StatusPill>
                )
              ) : serverConfigured ? (
                <StatusPill tone="green">Proxy Seguro Ativo</StatusPill>
              ) : canSyncWithoutPopup ? (
                <StatusPill tone="blue">Apps Script Ativo</StatusPill>
              ) : (
                <StatusPill tone="amber">Por configurar</StatusPill>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              {isOAuthMode ? (
                <>
                  Ligado diretamente ao documento privado{' '}
                  <a
                    href={`https://docs.google.com/spreadsheets/d/${cleanSpreadsheetId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-[11px] text-[#FACC15] underline decoration-[#EAB308]/50 hover:text-white"
                  >
                    {cleanSpreadsheetId.slice(0, 8)}…{cleanSpreadsheetId.slice(-6)}
                    <ExternalLink className="h-3 w-3" />
                  </a>{' '}
                  (apenas leitura com a tua conta Admin Google).
                </>
              ) : (
                'Lê automaticamente a tua folha privada do Google Sheets (protegida por token secreto), cruza alunos por telemóvel e nome, evita duplicados e exporta Excel (.xlsx) completo.'
              )}
            </p>
            {config.lastSyncedAtMillis > 0 && (
              <p className="mt-1 text-[11px] text-[#22C55E]">
                Última sincronização: {formatShortDate(config.lastSyncedAtMillis)} ·{' '}
                {config.lastSyncSummary || 'Concluída'}
              </p>
            )}
          </div>
        </div>

        {/* 1-Click Primary Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <GoldButton
            disabled={syncing}
            onClick={() => void handleSyncNow(true, { allowInteractiveAuth: true })}
            data-testid="sheets_sync_now_btn"
          >
            {isOAuthMode && !oauthConnected ? (
              <KeyRound className={`h-4 w-4 ${syncing ? 'animate-pulse' : ''}`} />
            ) : (
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            )}
            {syncing
              ? 'A sincronizar…'
              : isOAuthMode && !oauthConnected
              ? 'Autorizar & Sincronizar'
              : 'Sincronizar Agora'}
          </GoldButton>

          <SecondaryButton
            disabled={exportingXlsx}
            onClick={() => void handleExportXlsx()}
            data-testid="export_full_xlsx_btn"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#22C55E]" />
            {exportingXlsx ? 'A gerar .xlsx…' : 'Exportar Relatório Completo (.xlsx)'}
          </SecondaryButton>

          <button
            type="button"
            onClick={() => setShowConfigDrawer((v) => !v)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#323238] bg-[#242429] px-3 py-2 text-xs font-bold text-[#F4F4F5] hover:border-[#EAB308]"
          >
            <Settings2 className="h-4 w-4 text-[#EAB308]" />
            Configurar
            {showConfigDrawer ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Billing Summary + Quick Filters (linked directly to .xlsx export) */}
      <div className="mt-4 rounded-xl border border-[#323238] bg-[#161619] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#FACC15]">
            <Filter className="h-3.5 w-3.5" />
            Resumo de Faturação &amp; Filtros Rápidos (aplicados ao .xlsx)
          </div>
          {(exportMonthFilter || exportClientFilter || exportStatusFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setExportMonthFilter('');
                setExportClientFilter('');
                setExportStatusFilter('ALL');
              }}
              className="text-[11px] font-bold text-[#A1A1AA] hover:text-[#FACC15]"
            >
              Limpar filtros
            </button>
          )}
        </div>

        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <select
            aria-label="Filtrar por mês"
            value={exportMonthFilter}
            onChange={(e) => setExportMonthFilter(e.target.value)}
            className="w-full rounded-xl border border-[#323238] bg-[#242429] px-3 py-2 text-xs text-[#F4F4F5] outline-none focus:border-[#EAB308]"
          >
            <option value="">Todos os meses / períodos</option>
            {availableMonths.map((m) => (
              <option key={m.monthYear} value={m.monthYear}>
                {m.monthLabel} ({m.monthYear})
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por aluno"
            value={exportClientFilter}
            onChange={(e) => setExportClientFilter(e.target.value)}
            className="w-full rounded-xl border border-[#323238] bg-[#242429] px-3 py-2 text-xs text-[#F4F4F5] outline-none focus:border-[#EAB308]"
          >
            <option value="">Todos os alunos ({sortedClients.length})</option>
            {sortedClients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.phone ? `(${formatPhoneDisplay(c.phone)})` : ''}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por estado"
            value={exportStatusFilter}
            onChange={(e) =>
              setExportStatusFilter(e.target.value as 'ALL' | 'PAID' | 'PENDING')
            }
            className="w-full rounded-xl border border-[#323238] bg-[#242429] px-3 py-2 text-xs text-[#F4F4F5] outline-none focus:border-[#EAB308]"
          >
            <option value="ALL">Todos os estados (Pago + Pendente)</option>
            <option value="PAID">Apenas Pagos</option>
            <option value="PENDING">Apenas Pendentes / Em falta</option>
          </select>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="rounded-xl border border-[#323238] bg-[#1B1B1E] px-3.5 py-2.5">
            <p className="text-[11px] text-[#A1A1AA]">Total Faturado / Previsto</p>
            <p className="mt-0.5 text-lg font-extrabold text-[#FACC15]">
              €{billingSummary.totalBilled.toFixed(2)}
            </p>
          </div>
          <div className="rounded-xl border border-[#22C55E]/30 bg-[#143521]/30 px-3.5 py-2.5">
            <p className="text-[11px] text-[#A1A1AA]">Total Recebido</p>
            <p className="mt-0.5 text-lg font-extrabold text-[#22C55E]">
              €{billingSummary.received.toFixed(2)}
            </p>
          </div>
          <div className="rounded-xl border border-[#F59E0B]/30 bg-[#3B2A14]/30 px-3.5 py-2.5">
            <p className="text-[11px] text-[#A1A1AA]">Valores Pendentes / Em Falta</p>
            <p className="mt-0.5 text-lg font-extrabold text-[#F59E0B]">
              €{billingSummary.pending.toFixed(2)}
            </p>
          </div>
        </div>
      </div>

      {/* Error banner */}
      {syncError && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#EF4444]/50 bg-[#3B1518]/60 p-3 text-xs text-[#FCA5A5]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
          <div className="min-w-0 flex-1">
            <p className="font-bold text-[#F87171]">Não foi possível sincronizar</p>
            <p className="mt-0.5">{syncError}</p>
          </div>
        </div>
      )}

      {/* Configuration Drawer (Direct Google OAuth & Optional Apps Script) */}
      {showConfigDrawer && (
        <div className="mt-4 space-y-3 rounded-xl border border-[#EAB308]/40 bg-[#161619] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Link2 className="h-4 w-4 text-[#EAB308]" />
              <h4 className="text-sm font-bold text-[#F4F4F5]">
                Ligação Segura ao Google Sheets (Só Admin)
              </h4>
            </div>

            {/* Connection Mode Switcher */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfig((prev) => ({ ...prev, connectionMode: 'GOOGLE_OAUTH' }))}
                className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                  isOAuthMode
                    ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                    : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:text-white'
                }`}
              >
                Ligação Direta Google (OAuth)
              </button>
              <button
                type="button"
                onClick={() => setConfig((prev) => ({ ...prev, connectionMode: 'APPS_SCRIPT' }))}
                className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                  !isOAuthMode
                    ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                    : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:text-white'
                }`}
              >
                Apps Script (/exec)
              </button>
            </div>
          </div>

          {isOAuthMode ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="md:col-span-2">
                <FieldLabel>ID ou URL do Documento Google Sheets (privado)</FieldLabel>
                <Input
                  value={config.spreadsheetId}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, spreadsheetId: e.target.value }))
                  }
                  placeholder={DEFAULT_SPREADSHEET_ID}
                />
                {config.spreadsheetId.trim() && !isValidSpreadsheetId(config.spreadsheetId) ? (
                  <p className="mt-1 text-[11px] text-[#EF4444]">
                    Cola o ID do documento (ex.: {DEFAULT_SPREADSHEET_ID}) ou o URL completo do Google Sheets.
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-[#A1A1AA]">
                    A folha mantém-se 100% privada na tua conta Google. Apenas leitura (scope{' '}
                    <code className="rounded bg-[#242429] px-1 text-[#FACC15]">
                      spreadsheets.readonly
                    </code>
                    ), sem guardar tokens na base de dados.
                  </p>
                )}
              </div>

              <div>
                <FieldLabel>Separador Preferido (vazio = abre o 1.º separador)</FieldLabel>
                {sheetResult && sheetResult.availableSheets.length > 0 ? (
                  <select
                    value={config.sheetName}
                    onChange={(e) => setConfig((prev) => ({ ...prev, sheetName: e.target.value }))}
                    className="w-full rounded-xl border border-[#323238] bg-[#242429] px-3 py-2.5 text-sm text-[#F4F4F5] outline-none focus:border-[#EAB308]"
                  >
                    {sheetResult.availableSheets.map((tab) => (
                      <option key={tab} value={tab}>
                        {tab}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    value={config.sheetName}
                    onChange={(e) => setConfig((prev) => ({ ...prev, sheetName: e.target.value }))}
                    placeholder="Deixa vazio para detetar automaticamente"
                  />
                )}
              </div>

              <div className="flex items-end gap-2">
                {oauthConnected && (
                  <button
                    type="button"
                    onClick={() => {
                      clearGoogleSheetsAccessToken();
                      clearSheetsSyncCache();
                      setOauthConnected(false);
                      onBanner('Sessão de leitura Google Sheets terminada neste separador.');
                    }}
                    className="rounded-xl border border-[#323238] bg-[#242429] px-3 py-2.5 text-xs font-bold text-[#FCA5A5] hover:border-[#EF4444]"
                  >
                    Desligar sessão Google
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowAppsScriptModal((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#EAB308]/60 bg-[#3D3314] px-2.5 py-1.5 text-xs font-bold text-[#FACC15] hover:bg-[#52441A]"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  {showAppsScriptModal
                    ? 'Ocultar Código Apps Script'
                    : 'Ver / Copiar Código Apps Script'}
                </button>
              </div>

              {serverConfigured && (
                <div className="rounded-lg border border-[#22C55E]/40 bg-[#143521]/40 px-3 py-2 text-xs text-[#86EFAC]">
                  Variáveis de ambiente seguras detetadas no servidor Vercel. Podes deixar URL/Token
                  em branco para usar sempre as chaves do servidor.
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="md:col-span-2">
                  <FieldLabel>URL da Aplicação Web Google Apps Script (/exec)</FieldLabel>
                  <Input
                    value={config.scriptUrl}
                    onChange={(e) => setConfig((prev) => ({ ...prev, scriptUrl: e.target.value }))}
                    placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  />
                  {config.scriptUrl.trim() && !isValidAppsScriptUrl(config.scriptUrl) && (
                    <p className="mt-1 text-[11px] text-[#EF4444]">
                      O URL deve começar por https://script.google.com/macros/s/ e terminar em /exec
                    </p>
                  )}
                </div>

                <div>
                  <FieldLabel>Token Secreto (SYNC_TOKEN definido no Apps Script)</FieldLabel>
                  <div className="relative">
                    <Input
                      type={showToken ? 'text' : 'password'}
                      value={config.syncToken}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, syncToken: e.target.value }))
                      }
                      placeholder="Chave secreta (mín. 8 caracteres)"
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowToken((v) => !v)}
                      aria-label={showToken ? 'Ocultar token' : 'Mostrar token'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-white"
                    >
                      {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <FieldLabel>Nome do Separador no Google Sheets</FieldLabel>
                  {sheetResult && sheetResult.availableSheets.length > 0 ? (
                    <select
                      value={config.sheetName}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, sheetName: e.target.value }))
                      }
                      className="w-full rounded-xl border border-[#323238] bg-[#242429] px-3 py-2.5 text-sm text-[#F4F4F5] outline-none focus:border-[#EAB308]"
                    >
                      {sheetResult.availableSheets.map((tab) => (
                        <option key={tab} value={tab}>
                          {tab}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Input
                      value={config.sheetName}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, sheetName: e.target.value }))
                      }
                      placeholder="Ex.: Pagamentos ou Folha1"
                    />
                  )}
                </div>
              </div>
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#F4F4F5]">
                <input
                  type="checkbox"
                  checked={config.autoSyncOnOpen}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, autoSyncOnOpen: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[#EAB308]"
                />
                Sincronizar automaticamente ao abrir Finanças
              </label>

              {!isOAuthMode && (
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#A1A1AA]">
                  <input
                    type="checkbox"
                    checked={saveTokenInCloud}
                    onChange={(e) => setSaveTokenInCloud(e.target.checked)}
                    className="h-4 w-4 accent-[#EAB308]"
                  />
                  Guardar token na config privada do Admin (só eu)
                </label>
              )}
            </div>

            <div className="flex items-center gap-2">
              <SecondaryButton onClick={() => setShowConfigDrawer(false)}>Fechar</SecondaryButton>
              <GoldButton disabled={savingConfig} onClick={() => void handleSaveConfig()}>
                <Save className="h-4 w-4" />
                {savingConfig ? 'A guardar…' : 'Guardar Ligação'}
              </GoldButton>
            </div>
          </div>

          {/* Copyable Google Apps Script Code (only in Apps Script mode) */}
          {!isOAuthMode && showAppsScriptModal && (
            <div className="mt-3 space-y-2 rounded-xl border border-[#323238] bg-[#121214] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#FACC15]">
                  Passos rápidos (Google Sheets &gt; Extensões &gt; Apps Script):
                </p>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(GOOGLE_APPS_SCRIPT_CODE);
                    onBanner('Código Google Apps Script copiado! Cola em Extensões > Apps Script.');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#EAB308] px-2.5 py-1 text-xs font-bold text-[#121214] hover:bg-[#FACC15]"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copiar Código Completo
                </button>
              </div>
              <ol className="list-decimal space-y-1 pl-4 text-[11px] text-[#A1A1AA]">
                <li>
                  Mantém a tua folha Google Sheets como{' '}
                  <strong className="text-[#F4F4F5]">Restrita (privada)</strong>.
                </li>
                <li>
                  Abre <strong className="text-[#F4F4F5]">Extensões &gt; Apps Script</strong>, apaga
                  o código inicial e cola o script abaixo.
                </li>
                <li>
                  Em{' '}
                  <strong className="text-[#F4F4F5]">
                    Definições do projeto &gt; Propriedades do script
                  </strong>
                  , cria{' '}
                  <code className="rounded bg-[#242429] px-1 text-[#FACC15]">SYNC_TOKEN</code> com
                  uma chave secreta tua.
                </li>
                <li>
                  Clica em{' '}
                  <strong className="text-[#F4F4F5]">
                    Implementar &gt; Nova implementação &gt; Aplicação Web
                  </strong>{' '}
                  (Executar como: <strong className="text-[#F4F4F5]">Eu</strong> · Acesso:{' '}
                  <strong className="text-[#F4F4F5]">Qualquer pessoa</strong>) e cola o URL{' '}
                  <code className="rounded bg-[#242429] px-1 text-[#FACC15]">/exec</code> acima.
                </li>
              </ol>
              <pre className="max-h-56 overflow-auto rounded-lg border border-[#323238] bg-[#0B0B0D] p-3 text-[11px] leading-relaxed text-[#E4E4E7]">
                {GOOGLE_APPS_SCRIPT_CODE}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Synced Sheet Review & Batch Apply Workspace */}
      {sheetResult && (
        <div className="mt-4 space-y-3 border-t border-[#323238] pt-4">
          {/* Top summary bar + 1-click batch apply */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-bold text-[#F4F4F5]">
                  {sheetResult.spreadsheetTitle
                    ? `${sheetResult.spreadsheetTitle} · Separador "${sheetResult.sheetName}"`
                    : `Revisão Rápida — Separador "${sheetResult.sheetName}"`}
                </h4>
                <StatusPill tone="neutral">{counts.total} linha(s)</StatusPill>
                {sheetResult.sourceMode === 'GOOGLE_OAUTH' ? (
                  <StatusPill tone="green">Google Sheets Direto</StatusPill>
                ) : sheetResult.viaServerProxy ? (
                  <StatusPill tone="green">Via Proxy Seguro</StatusPill>
                ) : null}
              </div>
              <p className="mt-0.5 text-[11px] text-[#A1A1AA]">
                1.ª prioridade: Telemóvel (normalizado) · 2.ª prioridade: Primeiro e último nome
                (sem acentos) · Proteção ativa contra duplicados.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowMappingBar((v) => !v)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#323238] bg-[#242429] px-3 py-1.5 text-xs font-bold text-[#F4F4F5] hover:border-[#EAB308]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#EAB308]" />
                Mapear Colunas
              </button>

              <GoldButton
                disabled={applyingBatch || readyToApplyRows.length === 0}
                onClick={() => void handleApplyRows(readyToApplyRows)}
                data-testid="sheets_batch_apply_btn"
              >
                <CheckCheck className="h-4 w-4" />
                {applyingBatch
                  ? 'A aplicar…'
                  : `Aplicar Todas as Exatas (${readyToApplyRows.length})`}
              </GoldButton>
            </div>
          </div>

          {/* 1-Click Tab Switcher when spreadsheet has multiple tabs */}
          {sheetResult.availableSheets.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#323238] bg-[#161619] px-3 py-2">
              <span className="text-[11px] font-bold text-[#A1A1AA]">Separadores do documento:</span>
              {sheetResult.availableSheets.map((tab) => {
                const isCurrent = tab === sheetResult.sheetName;
                return (
                  <button
                    key={tab}
                    type="button"
                    disabled={syncing || isCurrent}
                    onClick={() =>
                      void handleSyncNow(true, { overrideTab: tab, allowInteractiveAuth: true })
                    }
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                      isCurrent
                        ? 'border-[#EAB308] bg-[#3D3314] text-[#FACC15]'
                        : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:border-[#EAB308]/60 hover:text-white'
                    }`}
                  >
                    {tab}
                  </button>
                );
              })}
            </div>
          )}

          {/* Live Association Diagnostic Strip */}
          <div className="rounded-xl border border-[#323238] bg-[#161619] px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-[#F4F4F5]">Estado da Associação:</span>
                {counts.exactNew + counts.duplicates > 0 ? (
                  <span className="font-bold text-[#22C55E]">
                    ✓ Consegue associar automaticamente {counts.exactNew + counts.duplicates} de{' '}
                    {counts.total} linha(s)
                    {counts.duplicates > 0 ? ` (${counts.duplicates} já registada(s))` : ''}
                  </span>
                ) : counts.total > 0 ? (
                  <span className="font-bold text-[#F59E0B]">
                    Verifica o mapeamento de colunas abaixo ou associa manualmente os alunos
                  </span>
                ) : (
                  <span className="text-[#A1A1AA]">Este separador está vazio.</span>
                )}
              </div>
              <span className="text-[11px] text-[#A1A1AA]">
                Colunas detetadas: Nome{' '}
                <strong className="text-[#F4F4F5]">{activeMapping.name || '—'}</strong> · Tlm{' '}
                <strong className="text-[#F4F4F5]">{activeMapping.phone || '—'}</strong> · Valor{' '}
                <strong className="text-[#F4F4F5]">{activeMapping.amount || '—'}</strong>
              </span>
            </div>
          </div>

          {/* Adjustable Column Mapping Bar */}
          {showMappingBar && (
            <div className="rounded-xl border border-[#323238] bg-[#161619] p-3.5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#FACC15]">
                  Mapeamento de Colunas (detetado automaticamente — ajusta se algum cabeçalho mudou)
                </p>
                <button
                  type="button"
                  onClick={() => void handleSaveConfig()}
                  className="text-xs font-bold text-[#22C55E] hover:underline"
                >
                  Guardar mapeamento
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {MAPPING_FIELDS.map((field) => (
                  <div key={field.key}>
                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                      {field.label}
                      {field.required ? ' *' : ''}
                    </label>
                    <select
                      value={activeMapping[field.key] || ''}
                      onChange={(e) =>
                        setActiveMapping((prev) => ({
                          ...prev,
                          [field.key]: e.target.value || undefined,
                        }))
                      }
                      className="w-full rounded-lg border border-[#323238] bg-[#242429] px-2 py-1.5 text-xs text-[#F4F4F5] outline-none focus:border-[#EAB308]"
                    >
                      <option value="">— Não mapear —</option>
                      {sheetResult.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4-State Classification Pills / Filters */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                {
                  id: 'ACTIONABLE' as const,
                  label: `Por rever (${counts.exactNew + counts.ambiguous + counts.notFound})`,
                },
                { id: 'EXACT' as const, label: `Exatas (${counts.exactNew})` },
                { id: 'AMBIGUOUS' as const, label: `Ambíguas (${counts.ambiguous})` },
                { id: 'NOT_FOUND' as const, label: `Não encontradas (${counts.notFound})` },
                { id: 'DUPLICATE' as const, label: `Duplicados (${counts.duplicates})` },
                { id: 'INVALID' as const, label: `Inválidas (${counts.invalid})` },
                { id: 'ALL' as const, label: `Todas (${counts.total})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setReviewFilter(f.id)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  reviewFilter === f.id
                    ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                    : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Review Rows List */}
          {visibleReviewRows.length === 0 ? (
            <div className="rounded-xl border border-[#22C55E]/30 bg-[#143521]/20 p-4 text-center text-xs text-[#86EFAC]">
              {counts.total === 0
                ? 'A folha não tem linhas de dados.'
                : 'Tudo em dia! Não há linhas pendentes neste filtro.'}
            </div>
          ) : (
            <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
              {visibleReviewRows.map((row) => {
                const isResolved = !row.isDuplicate && row.matchStatus === 'EXACT' && row.matchedClient;
                const needsManual =
                  !row.isDuplicate &&
                  (row.matchStatus === 'AMBIGUOUS' || row.matchStatus === 'NOT_FOUND');

                const borderClass = row.isDuplicate
                  ? 'border-[#323238] bg-[#1B1B1E]/60 opacity-75'
                  : row.matchStatus === 'EXACT'
                  ? 'border-[#22C55E]/40 bg-[#143521]/20'
                  : row.matchStatus === 'AMBIGUOUS'
                  ? 'border-[#F59E0B]/50 bg-[#3B2A14]/30'
                  : row.matchStatus === 'NOT_FOUND'
                  ? 'border-[#60A5FA]/40 bg-[#172554]/25'
                  : 'border-[#EF4444]/40 bg-[#3B1518]/25';

                return (
                  <div
                    key={row.rowKey}
                    className={`rounded-xl border p-3 transition ${borderClass}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-[#242429] px-1.5 py-0.5 text-[10px] font-bold text-[#A1A1AA]">
                            Linha #{row.rowNumber}
                          </span>
                          <span className="text-sm font-bold text-[#F4F4F5]">
                            {row.rawName || '(Sem nome)'}
                          </span>
                          {row.rawPhone && (
                            <span className="text-xs text-[#A1A1AA]">
                              · {formatPhoneDisplay(row.rawPhone)}
                            </span>
                          )}
                          <span className="text-sm font-extrabold text-[#FACC15]">
                            €{row.amountEur.toFixed(2)}
                          </span>
                          <StatusPill tone={row.paid ? 'green' : 'amber'}>
                            {row.paid ? 'Pago' : 'Pendente'}
                          </StatusPill>

                          {row.isDuplicate ? (
                            <StatusPill tone="neutral">Duplicado</StatusPill>
                          ) : row.matchStatus === 'EXACT' ? (
                            <StatusPill tone="green">
                              <span className="inline-flex items-center gap-1">
                                <CheckCircle2 className="h-3 w-3" />
                                Correspondência Exata
                              </span>
                            </StatusPill>
                          ) : row.matchStatus === 'AMBIGUOUS' ? (
                            <StatusPill tone="amber">
                              <span className="inline-flex items-center gap-1">
                                <HelpCircle className="h-3 w-3" />
                                Ambíguo / Vários Possíveis
                              </span>
                            </StatusPill>
                          ) : row.matchStatus === 'NOT_FOUND' ? (
                            <StatusPill tone="blue">Não Encontrado</StatusPill>
                          ) : (
                            <StatusPill tone="red">
                              <span className="inline-flex items-center gap-1">
                                <XCircle className="h-3 w-3" />
                                Inválido / Incompleto
                              </span>
                            </StatusPill>
                          )}
                        </div>

                        <p className="mt-1 text-[11px] text-[#A1A1AA]">
                          {row.monthLabel} ({row.dateDisplay}) · {row.method}
                          {row.plan ? ` · ${row.plan}` : ''}
                          {' · '}
                          <strong className="text-[#F4F4F5]">
                            {row.isDuplicate
                              ? row.duplicateReason
                              : row.matchedClient
                              ? `→ ${row.matchedClient.name} (${row.matchReason})`
                              : row.matchReason}
                          </strong>
                        </p>
                      </div>

                      {/* Single-row apply button when resolved */}
                      {isResolved && (
                        <button
                          type="button"
                          disabled={applyingBatch}
                          onClick={() => void handleApplyRows([row])}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#22C55E] px-2.5 py-1.5 text-xs font-bold text-[#121214] hover:bg-[#4ADE80] disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Aplicar
                        </button>
                      )}
                    </div>

                    {/* Manual selector ONLY for AMBIGUOUS or NOT_FOUND rows */}
                    {needsManual && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-[#323238]/70 pt-2.5">
                        <select
                          aria-label={`Associar aluno para linha ${row.rowNumber}`}
                          value={manualOverrides[row.rowKey] || ''}
                          onChange={(e) =>
                            setManualOverrides((prev) => ({
                              ...prev,
                              [row.rowKey]: e.target.value,
                            }))
                          }
                          className="min-w-[210px] flex-1 rounded-lg border border-[#323238] bg-[#242429] px-2.5 py-1.5 text-xs text-[#F4F4F5] outline-none focus:border-[#EAB308]"
                        >
                          <option value="">Selecionar aluno existente…</option>
                          {row.candidateClients.length > 0 && (
                            <optgroup label="Possíveis correspondências">
                              {row.candidateClients.map((c) => (
                                <option key={c.id} value={c.id}>
                                  ★ {c.name} ({formatPhoneDisplay(c.phone)})
                                </option>
                              ))}
                            </optgroup>
                          )}
                          <optgroup label="Todos os alunos">
                            {sortedClients.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} ({formatPhoneDisplay(c.phone)})
                              </option>
                            ))}
                          </optgroup>
                        </select>

                        {row.matchStatus === 'NOT_FOUND' && (
                          <button
                            type="button"
                            disabled={creatingClientRowKey === row.rowKey}
                            onClick={() => void handleCreateClientFromRow(row)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#EAB308]/60 bg-[#3D3314] px-2.5 py-1.5 text-xs font-bold text-[#FACC15] hover:bg-[#52441A] disabled:opacity-50"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            {creatingClientRowKey === row.rowKey
                              ? 'A criar…'
                              : '+ Criar aluno e associar'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </BrandCard>
  );
};
