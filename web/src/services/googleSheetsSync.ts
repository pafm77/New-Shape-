import { GoogleAuthProvider, reauthenticateWithPopup, signInWithPopup } from 'firebase/auth';
import { auth } from '../firebase';
import { ClientRecord, PaymentRecord, TrainingType, isSuperAdminEmail } from '../types/studio';
import { MONTHS_PT, normalizePaymentMethod, normalizePortuguesePhone } from '../data/seedCatalog';

export const DEFAULT_SPREADSHEET_ID = '1uOUM9KD4FTjncGzYSUQ8sTVhxdTgPefr9jYtXDWb1K4';
export const GOOGLE_SHEETS_READONLY_SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
export const SPREADSHEET_ID_REGEX = /^[a-zA-Z0-9_-]{20,120}$/;
export const APPS_SCRIPT_URL_REGEX =
  /^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec$/;

export type GoogleSheetsConnectionMode = 'GOOGLE_OAUTH' | 'APPS_SCRIPT';

export interface SheetsColumnMapping {
  name?: string;
  phone?: string;
  amount?: string;
  status?: string;
  date?: string;
  plan?: string;
  notes?: string;
  method?: string;
  rowId?: string;
}

export interface GoogleSheetsConfig {
  connectionMode: GoogleSheetsConnectionMode;
  spreadsheetId: string;
  scriptUrl: string;
  sheetName: string;
  syncToken: string;
  autoSyncOnOpen: boolean;
  columnMapping: SheetsColumnMapping;
  importedFingerprints: string[];
  lastSyncedAtMillis: number;
  lastSyncSummary: string;
}

export const DEFAULT_GOOGLE_SHEETS_CONFIG: GoogleSheetsConfig = {
  connectionMode: 'GOOGLE_OAUTH',
  spreadsheetId: DEFAULT_SPREADSHEET_ID,
  scriptUrl: '',
  sheetName: '',
  syncToken: '',
  autoSyncOnOpen: true,
  columnMapping: {},
  importedFingerprints: [],
  lastSyncedAtMillis: 0,
  lastSyncSummary: '',
};

export interface RawSheetRow {
  rowNumber: number;
  values: Record<string, unknown>;
}

export interface FetchSheetResult {
  spreadsheetId?: string;
  spreadsheetTitle?: string;
  sheetName: string;
  availableSheets: string[];
  headers: string[];
  rows: RawSheetRow[];
  fetchedAtMillis: number;
  viaServerProxy: boolean;
  sourceMode: 'GOOGLE_OAUTH' | 'APPS_SCRIPT_PROXY' | 'APPS_SCRIPT_DIRECT';
}

export type SheetMatchStatus = 'EXACT' | 'AMBIGUOUS' | 'NOT_FOUND' | 'INVALID';

export interface MatchedSheetRow {
  rowKey: string;
  rowNumber: number;
  externalRowId: string;
  rawName: string;
  rawPhone: string;
  normalizedPhone: string;
  amountEur: number;
  paid: boolean;
  statusLabel: string;
  dateMillis: number;
  dateDisplay: string;
  monthYear: string;
  monthLabel: string;
  plan: string;
  method: string;
  notes: string;
  inferredTrainingType: TrainingType;
  matchStatus: SheetMatchStatus;
  matchReason: string;
  matchedClient: ClientRecord | null;
  candidateClients: ClientRecord[];
  isDuplicate: boolean;
  duplicateReason: string;
  fingerprint: string;
}

export const GOOGLE_APPS_SCRIPT_CODE = `/**
 * New Shape — Google Apps Script Seguro para Sincronização Direta (Só Admin)
 * Colar em: Google Sheets > Extensões > Apps Script
 * Configurar em: Definições do projeto > Propriedades do script:
 *   - SYNC_TOKEN = <chave secreta longa inventada por ti>
 *   - DEFAULT_SHEET_NAME = Pagamentos (opcional)
 * Publicar em: Implementar > Nova implementação > Aplicação Web
 *   - Executar como: Eu | Quem tem acesso: Qualquer pessoa
 */

function constantTimeEquals_(a, b) {
  var strA = String(a || '');
  var strB = String(b || '');
  var maxLen = Math.max(strA.length, strB.length);
  var diff = strA.length ^ strB.length;
  for (var i = 0; i < maxLen; i++) {
    var codeA = i < strA.length ? strA.charCodeAt(i) : 0;
    var codeB = i < strB.length ? strB.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0 && strA.length > 0;
}

function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function normalizeCellValue_(val) {
  if (val === null || val === undefined) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone() || 'Europe/Lisbon', 'yyyy-MM-dd');
  }
  return val;
}

function readSheetPayload_(requestedSheetName) {
  var props = PropertiesService.getScriptProperties();
  var defaultTab = (props.getProperty('DEFAULT_SHEET_NAME') || '').trim();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var allSheets = ss.getSheets();
  var availableSheets = allSheets.map(function (s) { return s.getName(); });

  var targetName = (requestedSheetName || defaultTab || '').trim();
  var sheet = targetName ? ss.getSheetByName(targetName) : allSheets[0];

  if (!sheet && targetName) {
    var lower = targetName.toLowerCase();
    for (var i = 0; i < allSheets.length; i++) {
      if (allSheets[i].getName().trim().toLowerCase() === lower) {
        sheet = allSheets[i];
        break;
      }
    }
  }

  if (!sheet) {
    return {
      ok: false,
      status: 404,
      error: 'Separador "' + targetName + '" não encontrado. Disponíveis: ' + availableSheets.join(', '),
      availableSheets: availableSheets,
    };
  }

  var values = sheet.getDataRange().getValues();
  if (!values || values.length === 0) {
    return { ok: true, sheetName: sheet.getName(), availableSheets: availableSheets, headers: [], rows: [] };
  }

  var headerRowIdx = 0;
  for (var r = 0; r < values.length; r++) {
    if (values[r].some(function (c) { return String(c == null ? '' : c).trim() !== ''; })) {
      headerRowIdx = r;
      break;
    }
  }

  var rawHeaders = values[headerRowIdx];
  var headers = rawHeaders.map(function (h, idx) {
    var clean = String(h == null ? '' : h).trim();
    return clean || 'Coluna_' + (idx + 1);
  });

  var rows = [];
  for (var rowIdx = headerRowIdx + 1; rowIdx < values.length; rowIdx++) {
    var rowVals = values[rowIdx];
    var isBlank = rowVals.every(function (c) { return String(c == null ? '' : c).trim() === ''; });
    if (isBlank) continue;
    var record = {};
    for (var colIdx = 0; colIdx < headers.length; colIdx++) {
      record[headers[colIdx]] = normalizeCellValue_(rowVals[colIdx]);
    }
    rows.push({ rowNumber: rowIdx + 1, values: record });
  }

  return {
    ok: true,
    sheetName: sheet.getName(),
    availableSheets: availableSheets,
    headers: headers,
    rows: rows,
    exportedAt: new Date().toISOString(),
  };
}

function doPost(e) {
  try {
    var expectedToken = (PropertiesService.getScriptProperties().getProperty('SYNC_TOKEN') || '').trim();
    if (!expectedToken || expectedToken.length < 8) {
      return jsonResponse_({ ok: false, status: 500, error: 'SYNC_TOKEN não configurado em Propriedades do Script.' });
    }
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!constantTimeEquals_(body.token, expectedToken)) {
      return jsonResponse_({ ok: false, status: 401, error: 'Token secreto inválido. Acesso negado.' });
    }
    return jsonResponse_(readSheetPayload_(body.sheetName || ''));
  } catch (err) {
    return jsonResponse_({ ok: false, status: 500, error: err && err.message ? err.message : 'Erro interno.' });
  }
}

function doGet() {
  return jsonResponse_({ ok: true, service: 'New Shape Secure Sheets Sync' });
}`;

// --- Normalization Helpers ---

export function stripAccentsLower(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizePhoneForMatch(raw: unknown): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00351') && digits.length >= 14) return digits.slice(5, 14);
  if (digits.startsWith('351') && digits.length === 12) return digits.slice(3);
  if (digits.length > 9 && digits.slice(-9).startsWith('9')) return digits.slice(-9);
  return digits;
}

export function extractFirstAndLastNameKey(raw: string): string {
  const clean = stripAccentsLower(raw).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const parts = clean.split(' ').filter(Boolean);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1]}`;
}

export function isValidAppsScriptUrl(url: string): boolean {
  return APPS_SCRIPT_URL_REGEX.test(url.trim());
}

export function extractSpreadsheetId(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,120})/);
  const candidate = urlMatch ? urlMatch[1] : trimmed;
  return SPREADSHEET_ID_REGEX.test(candidate) ? candidate : '';
}

export function isValidSpreadsheetId(raw: string): boolean {
  return Boolean(extractSpreadsheetId(raw));
}

// --- Auto Column Detection ---

const HEADER_CANDIDATES: Record<keyof SheetsColumnMapping, string[]> = {
  name: ['nome completo', 'nome aluno', 'nome', 'aluno', 'cliente', 'name', 'student'],
  phone: ['contacto telefonico', 'telemovel', 'telefone', 'contacto', 'contato', 'whatsapp', 'phone', 'tlm', 'numero', 'mobile'],
  amount: ['valor pago', 'valor', 'montante', 'mensalidade', 'preco', 'total', 'pago eur', 'amount', 'eur', 'pagamento'],
  status: ['estado do pagamento', 'estado pagamento', 'estado', 'situacao', 'status', 'pago'],
  date: ['data pagamento', 'data do pagamento', 'data', 'mes', 'periodo', 'date', 'dia'],
  plan: ['plano/servico', 'plano', 'servico', 'modalidade', 'tipo', 'pack', 'fidelizacao', 'categoria', 'plan'],
  method: ['metodo', 'metodo de pagamento', 'meio', 'forma pagamento', 'via', 'method'],
  notes: ['notas', 'observacoes', 'obs', 'descricao', 'comentario', 'notes'],
  rowId: ['id', 'ref', 'referencia', 'codigo', 'fatura', 'recibo', 'nº', 'nr'],
};

export function autoDetectColumnMapping(
  headers: string[],
  existing?: SheetsColumnMapping
): SheetsColumnMapping {
  const headerSet = new Set(headers);
  const normalizedHeaders = headers.map((h) => ({ raw: h, norm: stripAccentsLower(h) }));
  const result: SheetsColumnMapping = {};

  (Object.keys(HEADER_CANDIDATES) as Array<keyof SheetsColumnMapping>).forEach((field) => {
    const saved = existing?.[field];
    if (saved && headerSet.has(saved)) {
      result[field] = saved;
      return;
    }
    const candidates = HEADER_CANDIDATES[field];
    // Exact normalized match first
    for (const cand of candidates) {
      const exact = normalizedHeaders.find((h) => h.norm === cand);
      if (exact) {
        result[field] = exact.raw;
        return;
      }
    }
    // Partial substring match fallback
    for (const cand of candidates) {
      const partial = normalizedHeaders.find(
        (h) => h.norm.includes(cand) && !Object.values(result).includes(h.raw)
      );
      if (partial) {
        result[field] = partial.raw;
        return;
      }
    }
  });

  return result;
}

// --- Value Parsers ---

export function parseCurrencyAmount(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.round(raw * 100) / 100 : null;
  }
  const str = String(raw ?? '').trim();
  if (!str) return null;
  // Remove currency symbols and spaces
  let clean = str.replace(/[€$£\s]/g, '').replace(/eur/gi, '');
  if (!clean) return null;
  // Handle European format "1.250,50" vs "55,00" vs "55.00"
  const lastComma = clean.lastIndexOf(',');
  const lastDot = clean.lastIndexOf('.');
  if (lastComma > lastDot) {
    clean = clean.replace(/\./g, '').replace(',', '.');
  } else if (lastComma !== -1 && lastDot === -1) {
    clean = clean.replace(',', '.');
  }
  const n = Number(clean);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1, janeiro: 1,
  fev: 2, fevereiro: 2, feb: 2,
  mar: 3, marco: 3,
  abr: 4, abril: 4, apr: 4,
  mai: 5, maio: 5, may: 5,
  jun: 6, junho: 6,
  jul: 7, julho: 7,
  ago: 8, agosto: 8, aug: 8,
  set: 9, setembro: 9, sep: 9,
  out: 10, outubro: 10, oct: 10,
  nov: 11, novembro: 11,
  dez: 12, dezembro: 12, dec: 12,
};

export function parseSheetDate(raw: unknown): {
  dateMillis: number;
  monthYear: string;
  monthLabel: string;
  dateDisplay: string;
} {
  const now = new Date();
  let parsed: Date | null = null;

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    parsed = raw;
  } else if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw > 25569 && raw < 70000) {
      // Excel/Sheets serial date
      parsed = new Date(Math.round((raw - 25569) * 86400 * 1000));
    } else if (raw > 1_000_000_000_000) {
      parsed = new Date(raw);
    }
  } else {
    const str = String(raw ?? '').trim();
    if (str) {
      // YYYY-MM-DD
      const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?/);
      // DD/MM/YYYY or DD-MM-YYYY
      const ptMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
      if (isoMatch) {
        const y = Number(isoMatch[1]);
        const m = Number(isoMatch[2]);
        const d = isoMatch[3] ? Number(isoMatch[3]) : 1;
        if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
          parsed = new Date(y, m - 1, d, 12, 0, 0);
        }
      } else if (ptMatch) {
        const d = Number(ptMatch[1]);
        const m = Number(ptMatch[2]);
        let y = Number(ptMatch[3]);
        if (y < 100) y += 2000;
        if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
          parsed = new Date(y, m - 1, d, 12, 0, 0);
        }
      } else {
        // Text month e.g. "Dez 2026" or "Dezembro 2026"
        const norm = stripAccentsLower(str);
        const tokens = norm.split(/[\s/-]+/).filter(Boolean);
        let foundMonth = 0;
        let foundYear = now.getFullYear();
        tokens.forEach((tok) => {
          if (MONTH_NAME_MAP[tok]) foundMonth = MONTH_NAME_MAP[tok];
          else if (/^\d{4}$/.test(tok)) foundYear = Number(tok);
        });
        if (foundMonth >= 1 && foundMonth <= 12) {
          parsed = new Date(foundYear, foundMonth - 1, 1, 12, 0, 0);
        } else {
          const nativeDate = new Date(str);
          if (!Number.isNaN(nativeDate.getTime())) parsed = nativeDate;
        }
      }
    }
  }

  const effective = parsed && !Number.isNaN(parsed.getTime()) ? parsed : now;
  const y = effective.getFullYear();
  const m = effective.getMonth() + 1;
  const d = effective.getDate();
  const monthYear = `${y}-${String(m).padStart(2, '0')}`;
  const monthLabel = `${MONTHS_PT[m - 1] || 'Mês'} ${y}`;
  const dateDisplay = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
  return {
    dateMillis: effective.getTime(),
    monthYear,
    monthLabel,
    dateDisplay,
  };
}

export function parsePaymentStatus(rawStatus: unknown, amountEur: number): {
  paid: boolean;
  label: string;
} {
  const norm = stripAccentsLower(String(rawStatus ?? ''));
  if (!norm) {
    return amountEur > 0 ? { paid: true, label: 'Pago' } : { paid: false, label: 'Pendente' };
  }
  if (
    norm.includes('pendent') ||
    norm.includes('falta') ||
    norm.includes('por pagar') ||
    norm.includes('atras') ||
    norm.includes('nao') ||
    norm.includes('divida') ||
    norm === 'no' ||
    norm === 'false' ||
    norm === '0'
  ) {
    return { paid: false, label: 'Pendente' };
  }
  if (
    norm.includes('pago') ||
    norm.includes('confirm') ||
    norm.includes('liquid') ||
    norm.includes('receb') ||
    norm.includes('ok') ||
    norm === 'sim' ||
    norm === 'yes' ||
    norm === 'true' ||
    norm === '1'
  ) {
    return { paid: true, label: 'Pago' };
  }
  return amountEur > 0 ? { paid: true, label: String(rawStatus).trim() } : { paid: false, label: 'Pendente' };
}

function inferTrainingType(plan: string): TrainingType {
  const norm = stripAccentsLower(plan);
  if (norm.includes('personal') || norm.includes('pt ') || norm === 'pt' || norm.includes('1:1')) {
    return 'PERSONALIZADO';
  }
  if (norm.includes('outro') || norm.includes('isento')) {
    return 'OUTROS';
  }
  return 'GRUPO';
}

export function buildRowFingerprint(params: {
  sheetName: string;
  rowNumber: number;
  externalRowId: string;
  clientId: string;
  monthYear: string;
  amountEur: number;
  dateDisplay: string;
}): string {
  const cleanSheet = stripAccentsLower(params.sheetName).replace(/[^a-z0-9]/g, '').slice(0, 20) || 'sheet';
  const amt = params.amountEur.toFixed(2);
  if (params.externalRowId) {
    const cleanExt = params.externalRowId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
    return `id:${cleanSheet}:${cleanExt}`;
  }
  return `row:${cleanSheet}:${params.rowNumber}|${params.clientId}|${params.monthYear}|${amt}|${params.dateDisplay}`;
}

export function buildSemanticPaymentKey(
  clientId: string,
  monthYear: string,
  amountEur: number,
  paid: boolean
): string {
  return `${clientId}|${monthYear}|${amountEur.toFixed(2)}|${paid ? '1' : '0'}`;
}

// --- Smart Matching Engine ---

export function matchSheetRowsToClients(params: {
  sheetName: string;
  rows: RawSheetRow[];
  mapping: SheetsColumnMapping;
  clients: ClientRecord[];
  existingPayments: PaymentRecord[];
  importedFingerprints: string[];
}): MatchedSheetRow[] {
  const { sheetName, rows, mapping, clients, existingPayments, importedFingerprints } = params;

  // Build fast lookup indexes
  const byPhone = new Map<string, ClientRecord[]>();
  const byFullName = new Map<string, ClientRecord[]>();
  const byFirstLast = new Map<string, ClientRecord[]>();

  clients.forEach((c) => {
    const p = normalizePhoneForMatch(c.phone);
    if (p) {
      const list = byPhone.get(p) || [];
      list.push(c);
      byPhone.set(p, list);
    }
    const full = stripAccentsLower(c.name);
    if (full) {
      const list = byFullName.get(full) || [];
      list.push(c);
      byFullName.set(full, list);
    }
    const fl = extractFirstAndLastNameKey(c.name);
    if (fl) {
      const list = byFirstLast.get(fl) || [];
      list.push(c);
      byFirstLast.set(fl, list);
    }
  });

  const fpSet = new Set(importedFingerprints);
  const existingSemanticSet = new Set<string>();
  const existingRowTagSet = new Set<string>();

  existingPayments.forEach((p) => {
    existingSemanticSet.add(buildSemanticPaymentKey(p.clientId, p.monthYear, p.amountEur, p.paid));
    const tagMatch = p.note.match(/\[GS#([^\]]+)\]/);
    if (tagMatch?.[1]) existingRowTagSet.add(tagMatch[1]);
  });

  const getCell = (row: RawSheetRow, col?: string): unknown =>
    col ? row.values[col] : undefined;

  return rows.map((row) => {
    const rawName = String(getCell(row, mapping.name) ?? '').trim();
    const rawPhone = String(getCell(row, mapping.phone) ?? '').trim();
    const normalizedPhone = normalizePhoneForMatch(rawPhone);
    const parsedAmount = parseCurrencyAmount(getCell(row, mapping.amount));
    const amountEur = parsedAmount ?? 0;
    const { paid, label: statusLabel } = parsePaymentStatus(
      getCell(row, mapping.status),
      amountEur
    );
    const { dateMillis, monthYear, monthLabel, dateDisplay } = parseSheetDate(
      getCell(row, mapping.date)
    );
    const plan = String(getCell(row, mapping.plan) ?? '').trim();
    const rawMethod = String(getCell(row, mapping.method) ?? '').trim();
    const rawNotes = String(getCell(row, mapping.notes) ?? '').trim();
    const externalRowId = String(getCell(row, mapping.rowId) ?? '').trim();

    const detectedMethod =
      normalizePaymentMethod(rawMethod) ||
      normalizePaymentMethod(rawNotes) ||
      normalizePaymentMethod(plan) ||
      'MbWay';

    const noteParts: string[] = [detectedMethod];
    if (plan) noteParts.push(plan);
    if (rawNotes && rawNotes.toLowerCase() !== detectedMethod.toLowerCase()) {
      noteParts.push(rawNotes);
    }
    const cleanRowTag = externalRowId
      ? externalRowId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)
      : `L${row.rowNumber}`;
    noteParts.push(`[GS#${cleanRowTag}]`);
    const combinedNotes = noteParts.join(' · ').slice(0, 200);

    // 1. Check validity
    const hasIdentity = Boolean(rawName || normalizedPhone);
    const hasValidAmount = parsedAmount !== null && parsedAmount >= 0 && (parsedAmount > 0 || !paid);

    let matchStatus: SheetMatchStatus = 'NOT_FOUND';
    let matchReason = 'Nenhum aluno correspondente na base de dados';
    let matchedClient: ClientRecord | null = null;
    let candidateClients: ClientRecord[] = [];

    if (!hasIdentity || !hasValidAmount) {
      matchStatus = 'INVALID';
      matchReason = !hasIdentity
        ? 'Linha sem nome nem telemóvel'
        : 'Valor inválido ou em falta';
    } else {
      // Priority 1: Normalized phone number
      if (normalizedPhone) {
        const phoneMatches = byPhone.get(normalizedPhone) || [];
        if (phoneMatches.length === 1) {
          matchStatus = 'EXACT';
          matchedClient = phoneMatches[0];
          candidateClients = phoneMatches;
          matchReason = 'Telemóvel exato';
        } else if (phoneMatches.length > 1) {
          matchStatus = 'AMBIGUOUS';
          candidateClients = phoneMatches;
          matchReason = `${phoneMatches.length} alunos com o mesmo telemóvel`;
        }
      }

      // Priority 2: First + Last name (only if not matched/ambiguous by phone)
      if (!matchedClient && candidateClients.length === 0 && rawName) {
        const fullKey = stripAccentsLower(rawName);
        const fullMatches = byFullName.get(fullKey) || [];
        if (fullMatches.length === 1) {
          matchStatus = 'EXACT';
          matchedClient = fullMatches[0];
          candidateClients = fullMatches;
          matchReason = 'Nome completo exato';
        } else if (fullMatches.length > 1) {
          matchStatus = 'AMBIGUOUS';
          candidateClients = fullMatches;
          matchReason = `${fullMatches.length} alunos com o mesmo nome`;
        } else {
          const flKey = extractFirstAndLastNameKey(rawName);
          const flMatches = flKey ? byFirstLast.get(flKey) || [] : [];
          if (flMatches.length === 1) {
            matchStatus = 'EXACT';
            matchedClient = flMatches[0];
            candidateClients = flMatches;
            matchReason = 'Primeiro e último nome';
          } else if (flMatches.length > 1) {
            matchStatus = 'AMBIGUOUS';
            candidateClients = flMatches;
            matchReason = `${flMatches.length} alunos com o mesmo 1.º e último nome`;
          }
        }
      }
    }

    const effectiveClientId = matchedClient?.id || 'unmatched';
    const fingerprint = buildRowFingerprint({
      sheetName,
      rowNumber: row.rowNumber,
      externalRowId,
      clientId: effectiveClientId,
      monthYear,
      amountEur,
      dateDisplay,
    });

    // Duplicate detection (by saved fingerprint, by [GS#...] tag, or by client+month+amount+status)
    let isDuplicate = false;
    let duplicateReason = '';
    if (fpSet.has(fingerprint)) {
      isDuplicate = true;
      duplicateReason = 'Já sincronizado anteriormente';
    } else if (existingRowTagSet.has(cleanRowTag) && externalRowId) {
      isDuplicate = true;
      duplicateReason = `Referência ${externalRowId} já registada`;
    } else if (
      matchedClient &&
      existingSemanticSet.has(
        buildSemanticPaymentKey(matchedClient.id, monthYear, amountEur, paid)
      )
    ) {
      isDuplicate = true;
      duplicateReason = `Já existe registo de €${amountEur.toFixed(2)} em ${monthLabel}`;
    }

    return {
      rowKey: `${sheetName}_${row.rowNumber}`,
      rowNumber: row.rowNumber,
      externalRowId,
      rawName,
      rawPhone: normalizePortuguesePhone(rawPhone) || rawPhone,
      normalizedPhone,
      amountEur,
      paid,
      statusLabel,
      dateMillis,
      dateDisplay,
      monthYear,
      monthLabel,
      plan,
      method: detectedMethod,
      notes: combinedNotes,
      inferredTrainingType: inferTrainingType(plan),
      matchStatus,
      matchReason,
      matchedClient,
      candidateClients,
      isDuplicate,
      duplicateReason,
      fingerprint,
    };
  });
}

// --- Direct Google Sheets API v4 OAuth Session (Admin-only, tab-session memory only) ---

const OAUTH_TOKEN_STORAGE_KEY = 'ns_admin_gsheets_oauth_session';
const OAUTH_TOKEN_TTL_MS = 50 * 60 * 1000; // Google OAuth access tokens last 60 min; refresh proactively after 50 min

interface StoredOAuthSession {
  accessToken: string;
  email: string;
  expiresAtMillis: number;
}

let inMemoryOAuthSession: StoredOAuthSession | null = null;

export function clearGoogleSheetsAccessToken(): void {
  inMemoryOAuthSession = null;
  try {
    sessionStorage.removeItem(OAUTH_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage unavailability
  }
}

export function getStoredGoogleSheetsAccessToken(): string | null {
  const currentEmail = (auth.currentUser?.email || '').trim().toLowerCase();
  if (!isSuperAdminEmail(currentEmail)) {
    clearGoogleSheetsAccessToken();
    return null;
  }

  const now = Date.now();
  if (
    inMemoryOAuthSession &&
    inMemoryOAuthSession.email === currentEmail &&
    inMemoryOAuthSession.expiresAtMillis > now + 30_000
  ) {
    return inMemoryOAuthSession.accessToken;
  }

  try {
    const raw = sessionStorage.getItem(OAUTH_TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredOAuthSession>;
    if (
      typeof parsed.accessToken === 'string' &&
      parsed.accessToken.length > 20 &&
      parsed.email === currentEmail &&
      typeof parsed.expiresAtMillis === 'number' &&
      parsed.expiresAtMillis > now + 30_000
    ) {
      inMemoryOAuthSession = {
        accessToken: parsed.accessToken,
        email: parsed.email,
        expiresAtMillis: parsed.expiresAtMillis,
      };
      return inMemoryOAuthSession.accessToken;
    }
    sessionStorage.removeItem(OAUTH_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore parse errors
  }
  return null;
}

export function hasActiveGoogleSheetsOAuthSession(): boolean {
  return Boolean(getStoredGoogleSheetsAccessToken());
}

function saveGoogleSheetsAccessToken(accessToken: string, email: string): void {
  const session: StoredOAuthSession = {
    accessToken,
    email: email.trim().toLowerCase(),
    expiresAtMillis: Date.now() + OAUTH_TOKEN_TTL_MS,
  };
  inMemoryOAuthSession = session;
  try {
    sessionStorage.setItem(OAUTH_TOKEN_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage unavailability
  }
}

export async function requestGoogleSheetsAccessToken(): Promise<string> {
  const currentUser = auth.currentUser;
  const email = (currentUser?.email || '').trim().toLowerCase();
  if (!currentUser || !isSuperAdminEmail(email)) {
    throw new Error('Acesso reservado exclusivamente ao Administrador.');
  }

  const provider = new GoogleAuthProvider();
  provider.addScope(GOOGLE_SHEETS_READONLY_SCOPE);
  provider.setCustomParameters({
    login_hint: email,
    include_granted_scopes: 'true',
  });

  let result;
  try {
    result = await reauthenticateWithPopup(currentUser, provider);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request'
    ) {
      throw new Error('Autorização Google cancelada. Clica novamente quando quiseres ligar a folha.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('O navegador bloqueou o popup do Google. Permite popups neste site e tenta novamente.');
    }
    // Fallback to signInWithPopup if reauthenticateWithPopup fails due to provider mismatch
    result = await signInWithPopup(auth, provider);
  }

  const verifiedEmail = (result.user?.email || '').trim().toLowerCase();
  if (!isSuperAdminEmail(verifiedEmail)) {
    clearGoogleSheetsAccessToken();
    throw new Error('Tens de autorizar com a conta Google do Administrador.');
  }

  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken || '';
  if (!accessToken) {
    throw new Error(
      'O Google não devolveu permissão de leitura do Sheets. Confirma que aceitaste o acesso ao Google Sheets no popup.'
    );
  }

  saveGoogleSheetsAccessToken(accessToken, verifiedEmail);
  return accessToken;
}

const HEADER_HINT_TOKENS = [
  'nome',
  'aluno',
  'cliente',
  'telem',
  'telef',
  'contact',
  'valor',
  'pago',
  'mensal',
  'estado',
  'data',
  'mes',
  'plano',
  'metodo',
  'notas',
  'mbway',
  'obs',
  'servico',
  'total',
  'preco',
];

function detectBestHeaderRowIndex(values: unknown[][]): number {
  const maxScan = Math.min(values.length, 10);
  let bestIdx = 0;
  let bestScore = -1;

  for (let r = 0; r < maxScan; r++) {
    const row = Array.isArray(values[r]) ? values[r] : [];
    const nonEmptyCells = row
      .map((c) => String(c ?? '').trim())
      .filter((s) => s.length > 0);
    if (nonEmptyCells.length === 0) continue;

    let keywordHits = 0;
    let textCells = 0;
    nonEmptyCells.forEach((cell) => {
      const norm = stripAccentsLower(cell);
      if (isNaN(Number(cell.replace(/[€$,.\s]/g, '')))) {
        textCells += 1;
      }
      if (HEADER_HINT_TOKENS.some((tok) => norm.includes(tok))) {
        keywordHits += 1;
      }
    });

    // Prefer rows with multiple header-like text columns over single-cell banner titles
    const score = keywordHits * 10 + (nonEmptyCells.length >= 2 ? textCells * 2 : 0) + (r === 0 ? 0.5 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = r;
    }
  }
  return bestIdx;
}

function parseValueMatrixToRows(values: unknown[][]): { headers: string[]; rows: RawSheetRow[] } {
  if (!Array.isArray(values) || values.length === 0) {
    return { headers: [], rows: [] };
  }

  const headerRowIdx = detectBestHeaderRowIndex(values);
  const rawHeaderRow = Array.isArray(values[headerRowIdx]) ? values[headerRowIdx] : [];
  let maxCols = rawHeaderRow.length;
  for (let i = headerRowIdx + 1; i < values.length; i++) {
    if (Array.isArray(values[i]) && values[i].length > maxCols) {
      maxCols = values[i].length;
    }
  }

  const usedHeaderNames = new Set<string>();
  const headers: string[] = [];
  for (let colIdx = 0; colIdx < maxCols; colIdx++) {
    const base = String(rawHeaderRow[colIdx] ?? '').trim() || `Coluna_${colIdx + 1}`;
    let unique = base;
    let suffix = 2;
    while (usedHeaderNames.has(unique)) {
      unique = `${base} (${suffix})`;
      suffix += 1;
    }
    usedHeaderNames.add(unique);
    headers.push(unique);
  }

  const rows: RawSheetRow[] = [];
  for (let r = headerRowIdx + 1; r < values.length; r++) {
    const rowVals = Array.isArray(values[r]) ? values[r] : [];
    const isBlank = rowVals.every((c) => String(c ?? '').trim() === '');
    if (isBlank) continue;

    const record: Record<string, unknown> = {};
    for (let colIdx = 0; colIdx < headers.length; colIdx++) {
      record[headers[colIdx]] = colIdx < rowVals.length ? rowVals[colIdx] : '';
    }
    rows.push({
      rowNumber: r + 1,
      values: record,
    });
  }

  return { headers, rows };
}

export async function fetchGoogleSheetRowsViaOAuth(params: {
  spreadsheetId: string;
  sheetName?: string;
  accessToken: string;
  forceRefresh?: boolean;
}): Promise<FetchSheetResult> {
  const cleanId = extractSpreadsheetId(params.spreadsheetId);
  if (!cleanId) {
    throw new Error('ID do documento Google Sheets inválido.');
  }

  const requestedTab = (params.sheetName || '').trim();
  const cacheKey = `oauth|${cleanId}|${requestedTab}`;

  if (
    !params.forceRefresh &&
    lastSyncCache &&
    lastSyncCache.cacheKey === cacheKey &&
    Date.now() - lastSyncCache.cachedAtMillis < CACHE_TTL_MS
  ) {
    return lastSyncCache.result;
  }

  const authHeaders = {
    Authorization: `Bearer ${params.accessToken}`,
    Accept: 'application/json',
  };

  // Step 1: Read spreadsheet title + available tabs
  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    cleanId
  )}?fields=properties.title,sheets.properties(title,sheetId)`;
  const metaRes = await fetch(metaUrl, { headers: authHeaders });

  if (metaRes.status === 401) {
    clearGoogleSheetsAccessToken();
    throw new Error('A sessão de autorização Google Sheets expirou. Clica em "Autorizar & Sincronizar" para renovar.');
  }
  if (metaRes.status === 403) {
    const errBody = await metaRes.json().catch(() => ({}));
    const rawMsg = String((errBody as { error?: { message?: string } })?.error?.message || '');
    if (rawMsg.toLowerCase().includes('has not been used') || rawMsg.toLowerCase().includes('disabled')) {
      throw new Error(
        'A Google Sheets API precisa de estar ativa no projeto Google Cloud (gen-lang-client-0155852066). Ativa "Google Sheets API" na consola Google Cloud e tenta novamente.'
      );
    }
    throw new Error(
      'A tua conta Google não tem permissão de leitura neste documento. Confirma que o documento está partilhado com pafm77pedrinho77@gmail.com.'
    );
  }
  if (metaRes.status === 404) {
    throw new Error(`Documento Google Sheets (${cleanId}) não encontrado. Confirma o ID do documento.`);
  }
  if (!metaRes.ok) {
    const errBody = await metaRes.json().catch(() => ({}));
    const rawMsg = String((errBody as { error?: { message?: string } })?.error?.message || '');
    throw new Error(rawMsg || `Erro ao aceder ao Google Sheets (HTTP ${metaRes.status}).`);
  }

  const metaJson = (await metaRes.json()) as {
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  };

  const spreadsheetTitle = metaJson.properties?.title || 'Google Sheets';
  const availableSheets = (metaJson.sheets || [])
    .map((s) => s.properties?.title || '')
    .filter(Boolean);

  if (availableSheets.length === 0) {
    throw new Error('Este documento Google Sheets não contém separadores visíveis.');
  }

  // Pick requested tab (exact or case-insensitive) or automatically default to the first tab
  let resolvedTab = availableSheets[0];
  if (requestedTab) {
    const exact = availableSheets.find((t) => t === requestedTab);
    const ci = availableSheets.find(
      (t) => t.trim().toLowerCase() === requestedTab.trim().toLowerCase()
    );
    if (exact) resolvedTab = exact;
    else if (ci) resolvedTab = ci;
  }

  // Step 2: Fetch full grid values from resolved tab
  const escapedTab = `'${resolvedTab.replace(/'/g, "''")}'`;
  const valuesUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    cleanId
  )}/values/${encodeURIComponent(
    escapedTab
  )}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`;

  const valuesRes = await fetch(valuesUrl, { headers: authHeaders });
  if (valuesRes.status === 401) {
    clearGoogleSheetsAccessToken();
    throw new Error('A sessão de autorização Google Sheets expirou. Clica novamente para autorizar.');
  }
  if (!valuesRes.ok) {
    const errBody = await valuesRes.json().catch(() => ({}));
    const rawMsg = String((errBody as { error?: { message?: string } })?.error?.message || '');
    throw new Error(rawMsg || `Erro ao ler os dados do separador "${resolvedTab}".`);
  }

  const valuesJson = (await valuesRes.json()) as { values?: unknown[][] };
  const { headers, rows } = parseValueMatrixToRows(valuesJson.values || []);

  const result: FetchSheetResult = {
    spreadsheetId: cleanId,
    spreadsheetTitle,
    sheetName: resolvedTab,
    availableSheets,
    headers,
    rows,
    fetchedAtMillis: Date.now(),
    viaServerProxy: false,
    sourceMode: 'GOOGLE_OAUTH',
  };

  lastSyncCache = { cacheKey, result, cachedAtMillis: Date.now() };
  return result;
}

// --- Network Fetch with In-Memory Cache & Server Proxy Fallback ---

interface SyncCacheEntry {
  cacheKey: string;
  result: FetchSheetResult;
  cachedAtMillis: number;
}

let lastSyncCache: SyncCacheEntry | null = null;
const CACHE_TTL_MS = 45_000;

export function clearSheetsSyncCache(): void {
  lastSyncCache = null;
}

export async function probeServerSheetsConfig(): Promise<{
  available: boolean;
  serverConfigured: boolean;
  defaultSheetName: string;
}> {
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) return { available: false, serverConfigured: false, defaultSheetName: '' };
    const res = await fetch('/api/sheets-sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ action: 'status' }),
    });
    if (!res.ok) return { available: false, serverConfigured: false, defaultSheetName: '' };
    const data = await res.json();
    return {
      available: Boolean(data?.ok),
      serverConfigured: Boolean(data?.serverConfigured),
      defaultSheetName: typeof data?.defaultSheetName === 'string' ? data.defaultSheetName : '',
    };
  } catch {
    return { available: false, serverConfigured: false, defaultSheetName: '' };
  }
}

export async function fetchGoogleSheetRows(params: {
  scriptUrl: string;
  syncToken: string;
  sheetName: string;
  forceRefresh?: boolean;
  useServerProxyIfAvailable?: boolean;
}): Promise<FetchSheetResult> {
  const cleanUrl = params.scriptUrl.trim();
  const cleanToken = params.syncToken.trim();
  const cleanSheet = params.sheetName.trim();
  const cacheKey = `${cleanUrl}|${cleanSheet}`;

  if (
    !params.forceRefresh &&
    lastSyncCache &&
    lastSyncCache.cacheKey === cacheKey &&
    Date.now() - lastSyncCache.cachedAtMillis < CACHE_TTL_MS
  ) {
    return lastSyncCache.result;
  }

  // 1. Try hardened Vercel server-side proxy first (supports server-only secrets & avoids any browser CORS issues)
  if (params.useServerProxyIfAvailable !== false) {
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (idToken) {
        const proxyRes = await fetch('/api/sheets-sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            scriptUrl: cleanUrl || undefined,
            syncToken: cleanToken || undefined,
            sheetName: cleanSheet || undefined,
          }),
        });
        if (proxyRes.status !== 404 && proxyRes.status !== 405 && proxyRes.status !== 503) {
          const data = await proxyRes.json();
          if (!proxyRes.ok || !data?.ok) {
            throw new Error(data?.error || 'Erro ao sincronizar via servidor.');
          }
          const result: FetchSheetResult = {
            sheetName: data.sheetName || cleanSheet || 'Folha1',
            availableSheets: Array.isArray(data.availableSheets) ? data.availableSheets : [],
            headers: Array.isArray(data.headers) ? data.headers : [],
            rows: Array.isArray(data.rows) ? data.rows : [],
            fetchedAtMillis: Date.now(),
            viaServerProxy: true,
            sourceMode: 'APPS_SCRIPT_PROXY',
          };
          lastSyncCache = { cacheKey, result, cachedAtMillis: Date.now() };
          return result;
        }
      }
    } catch (proxyErr) {
      // If server returned an explicit auth/token/sheet error, surface it directly instead of silently retrying
      if (
        proxyErr instanceof Error &&
        (proxyErr.message.includes('Token') ||
          proxyErr.message.includes('Administrador') ||
          proxyErr.message.includes('Separador'))
      ) {
        throw proxyErr;
      }
      // Otherwise fall through to direct Apps Script POST when running locally without Vercel API
    }
  }

  // 2. Direct browser -> Google Apps Script Web App POST (text/plain avoids CORS preflight, token stays in body)
  if (!isValidAppsScriptUrl(cleanUrl)) {
    throw new Error(
      'Configura um URL válido do Google Apps Script (https://script.google.com/macros/s/.../exec).'
    );
  }
  if (!cleanToken || cleanToken.length < 8) {
    throw new Error('Insere o Token Secreto definido no Apps Script (mínimo 8 caracteres).');
  }

  const directRes = await fetch(cleanUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      token: cleanToken,
      sheetName: cleanSheet,
    }),
  });

  const text = await directRes.text();
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(
      'Resposta inválida do Google Apps Script. Confirma que está publicado como Aplicação Web (Executar como: Eu · Acesso: Qualquer pessoa).'
    );
  }

  if (!directRes.ok || !parsed.ok) {
    throw new Error(
      typeof parsed.error === 'string' ? parsed.error : 'Falha ao ler a folha Google Sheets.'
    );
  }

  const result: FetchSheetResult = {
    sheetName: typeof parsed.sheetName === 'string' ? parsed.sheetName : cleanSheet || 'Folha1',
    availableSheets: Array.isArray(parsed.availableSheets)
      ? (parsed.availableSheets as string[])
      : [],
    headers: Array.isArray(parsed.headers) ? (parsed.headers as string[]) : [],
    rows: Array.isArray(parsed.rows) ? (parsed.rows as RawSheetRow[]) : [],
    fetchedAtMillis: Date.now(),
    viaServerProxy: false,
    sourceMode: 'APPS_SCRIPT_DIRECT',
  };
  lastSyncCache = { cacheKey, result, cachedAtMillis: Date.now() };
  return result;
}
