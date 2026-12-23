import type {
  ClientRecord,
  ExerciseRecord,
  FidelizacaoRecord,
  MessageTemplateRecord,
  PaymentRecord,
  TrainingSessionRecord,
  TrainingWeekRecord,
} from '../types/studio';
import { CSV_TABLE_EXERCISES, DEFAULT_MUSCLE_GROUPS } from './exerciseTableCatalog.ts';

export { DEFAULT_MUSCLE_GROUPS };

export const MONTHS_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const DAYS_PT: Record<number, string> = {
  1: 'Segunda',
  2: 'Terça',
  3: 'Quarta',
  4: 'Quinta',
  5: 'Sexta',
  6: 'Sábado',
  7: 'Domingo',
};

export function normalizePortuguesePhone(input: string): string {
  let digits = input.replace(/\D/g, '');
  if (digits.startsWith('00351')) digits = digits.slice(5);
  else if (digits.startsWith('351') && digits.length > 9) digits = digits.slice(3);
  return digits.slice(0, 9);
}

export function isValidPortuguesePhone(phone: string): boolean {
  const clean = normalizePortuguesePhone(phone);
  return clean.length === 9 && (clean.startsWith('9') || clean.startsWith('2'));
}

export function formatPhoneDisplay(phone: string): string {
  const d = normalizePortuguesePhone(phone);
  if (d.length === 9) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  return phone;
}

export function getMondayOfWeek(date: Date = new Date()): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function getIsoWeekNumber(date: Date): { year: number; week: number } {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { year: temp.getUTCFullYear(), week };
}

export function formatWeekKey(monday: Date): string {
  const { year, week } = getIsoWeekNumber(monday);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

export function formatWeekRangeLabel(monday: Date): string {
  const end = new Date(monday);
  end.setDate(end.getDate() + 6);
  const sDay = monday.getDate();
  const eDay = end.getDate();
  const sMonth = MONTHS_PT[monday.getMonth()];
  const eMonth = MONTHS_PT[end.getMonth()];
  return sMonth === eMonth ? `${sDay}–${eDay} ${eMonth}` : `${sDay} ${sMonth}–${eDay} ${eMonth}`;
}

export function isWeekContainingDate(
  week: Pick<TrainingWeekRecord, 'weekKey' | 'startDateMillis'> | null | undefined,
  targetDate: Date = new Date()
): boolean {
  if (!week) return false;
  const targetMonday = getMondayOfWeek(targetDate);
  if (week.weekKey === formatWeekKey(targetMonday)) return true;
  if (week.startDateMillis > 0) {
    const targetNoon = new Date(
      targetDate.getFullYear(),
      targetDate.getMonth(),
      targetDate.getDate(),
      12,
      0,
      0,
      0
    ).getTime();
    return targetNoon >= week.startDateMillis && targetNoon < week.startDateMillis + 7 * 86_400_000;
  }
  return false;
}

export function pickDefaultWeekForDate(
  weeks: TrainingWeekRecord[],
  targetDate: Date = new Date()
): TrainingWeekRecord | null {
  if (weeks.length === 0) return null;
  const exact = weeks.find((w) => isWeekContainingDate(w, targetDate));
  if (exact) return exact;
  const targetMondayMs = getMondayOfWeek(targetDate).getTime();
  const upcoming = weeks
    .filter((w) => w.startDateMillis >= targetMondayMs - 12 * 3_600_000)
    .sort((a, b) => a.startDateMillis - b.startDateMillis)[0];
  if (upcoming) return upcoming;
  return [...weeks].sort((a, b) => b.startDateMillis - a.startDateMillis)[0] || null;
}

export function isSundayDate(date: Date = new Date()): boolean {
  return date.getDay() === 0;
}

/**
 * For student workout bookings ONLY:
 * - On Sunday, returns tomorrow (Monday of the following week) so students always see next week's days.
 * - Monday through Saturday, returns the current date unchanged.
 */
export function getStudentBookingTargetDate(now: Date = new Date()): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
  if (d.getDay() === 0) {
    d.setDate(d.getDate() + 1);
  }
  return d;
}

/**
 * On Sunday ONLY, restricts student booking weeks to next week onward so the finished week is never shown.
 * Monday through Saturday, returns all published weeks unchanged.
 */
export function filterStudentBookingWeeks(
  publishedWeeks: TrainingWeekRecord[],
  now: Date = new Date()
): TrainingWeekRecord[] {
  if (!isSundayDate(now)) return publishedWeeks;
  const targetDate = getStudentBookingTargetDate(now);
  const nextMondayMs = getMondayOfWeek(targetDate).getTime();
  return publishedWeeks.filter(
    (w) =>
      isWeekContainingDate(w, targetDate) ||
      w.startDateMillis >= nextMondayMs - 12 * 3_600_000
  );
}

export function pickStudentDefaultWeek(
  publishedWeeks: TrainingWeekRecord[],
  now: Date = new Date()
): TrainingWeekRecord | null {
  const eligible = filterStudentBookingWeeks(publishedWeeks, now);
  return pickDefaultWeekForDate(eligible, getStudentBookingTargetDate(now));
}

export function formatDayDate(date: Date): string {
  const jsDay = date.getDay();
  const dayNum = jsDay === 0 ? 7 : jsDay;
  const dayName = DAYS_PT[dayNum] || 'Dia';
  return `${dayName}, ${date.getDate()} ${MONTHS_PT[date.getMonth()]}`;
}

export function formatShortDate(millis: number): string {
  if (!millis) return '—';
  const d = new Date(millis);
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS_PT[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatTimeAgo(millis: number): string {
  const diffMin = Math.max(1, Math.floor((Date.now() - millis) / 60000));
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `há ${diffH} h`;
  const diffD = Math.floor(diffH / 24);
  return `há ${diffD} d`;
}

export function createSessionModel(
  userId: string,
  weekKey: string,
  mondayMillis: number,
  dayOfWeek: number,
  hour: number,
  minute: number,
  durationMinutes: number,
  capacity: number,
  note: string
): Omit<TrainingSessionRecord, 'id'> {
  const d = new Date(mondayMillis);
  d.setDate(d.getDate() + (dayOfWeek - 1));
  d.setHours(hour, minute, 0, 0);
  return {
    userId,
    weekKey,
    dayOfWeek,
    dateLabel: formatDayDate(d),
    timeLabel: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    durationMinutes,
    capacity,
    note,
    startMillis: d.getTime(),
  };
}

export const PAYMENT_METHODS = ['MbWay', 'Dinheiro', 'João'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export function normalizePaymentMethod(raw: string): PaymentMethod | null {
  const clean = raw.trim().toLowerCase();
  if (clean === 'mbway' || clean === 'mb way' || clean.includes('mbway') || clean.includes('mb way')) return 'MbWay';
  if (clean === 'dinheiro' || clean.includes('dinheiro')) return 'Dinheiro';
  if (clean === 'joão' || clean === 'joao' || clean.includes('joão') || clean.includes('joao')) return 'João';
  return null;
}

export type PaymentCategory = 'MENSALIDADE' | 'SEGURO' | 'JOIA';
export const DEFAULT_JOIA_EUR = 30;

export function getPaymentCategory(note: string): PaymentCategory {
  const clean = (note || '').trim().toLowerCase();
  if (clean.includes('seguro')) return 'SEGURO';
  if (clean.includes('jóia') || clean.includes('joia') || clean.includes('inscri')) return 'JOIA';
  return 'MENSALIDADE';
}

export function isExtraFeePayment(note: string): boolean {
  return getPaymentCategory(note) !== 'MENSALIDADE';
}

export function splitAmountAcrossMonths(totalAmount: number, months: number): number[] {
  const count = Math.max(1, Math.round(months));
  const clamped = Math.max(0, Math.min(100000, Number.isFinite(totalAmount) ? totalAmount : 0));
  const totalCents = Math.round(clamped * 100);
  const baseCents = Math.floor(totalCents / count);
  const remainder = totalCents - baseCents * count;
  return Array.from({ length: count }, (_, idx) => {
    const cents = idx < remainder ? baseCents + 1 : baseCents;
    return Number((cents / 100).toFixed(2));
  });
}

export interface ClientFidelizacaoStatus {
  hasActive: boolean;
  hasExpired: boolean;
  activeEndMillis: number;
  latestExpiredEndMillis: number;
  effectiveMonths: 1 | 6 | 12;
}

export function isFidelizacaoPayment(note: string): boolean {
  const clean = (note || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return clean.includes('fideliza');
}

export function getClientFidelizacaoStatus(
  client:
    | Pick<ClientRecord, 'id' | 'fidelizacaoMonths' | 'fidelizacaoStartMillis'>
    | null
    | undefined,
  fidelizacoes: FidelizacaoRecord[],
  now: number = Date.now()
): ClientFidelizacaoStatus {
  if (!client) {
    return {
      hasActive: false,
      hasExpired: false,
      activeEndMillis: 0,
      latestExpiredEndMillis: 0,
      effectiveMonths: 1,
    };
  }

  const clientContracts = fidelizacoes.filter(
    (f) => f.clientId === client.id && f.endDateMillis > 0
  );

  if (clientContracts.length > 0) {
    const activeContracts = clientContracts
      .filter((f) => f.endDateMillis >= now)
      .sort((a, b) => b.endDateMillis - a.endDateMillis);
    if (activeContracts.length > 0) {
      const latestActive = activeContracts[0];
      const dur =
        latestActive.durationMonths === 6 || latestActive.durationMonths === 12
          ? latestActive.durationMonths
          : 1;
      return {
        hasActive: true,
        hasExpired: false,
        activeEndMillis: latestActive.endDateMillis,
        latestExpiredEndMillis: 0,
        effectiveMonths: dur,
      };
    }

    const latestExpired = clientContracts
      .slice()
      .sort((a, b) => b.endDateMillis - a.endDateMillis)[0];
    return {
      hasActive: false,
      hasExpired: true,
      activeEndMillis: 0,
      latestExpiredEndMillis: latestExpired.endDateMillis,
      effectiveMonths: 1,
    };
  }

  // Fallback to profile-level fidelização fields when no explicit contract records exist
  const hasProfileFid = client.fidelizacaoMonths === 6 || client.fidelizacaoMonths === 12;
  if (hasProfileFid) {
    if ((client.fidelizacaoStartMillis || 0) > 0) {
      const endDate = new Date(client.fidelizacaoStartMillis);
      endDate.setMonth(endDate.getMonth() + client.fidelizacaoMonths);
      const profileEndMillis = endDate.getTime();
      if (profileEndMillis >= now) {
        return {
          hasActive: true,
          hasExpired: false,
          activeEndMillis: profileEndMillis,
          latestExpiredEndMillis: 0,
          effectiveMonths: client.fidelizacaoMonths as 6 | 12,
        };
      }
      return {
        hasActive: false,
        hasExpired: true,
        activeEndMillis: 0,
        latestExpiredEndMillis: profileEndMillis,
        effectiveMonths: 1,
      };
    }
    return {
      hasActive: true,
      hasExpired: false,
      activeEndMillis: 0,
      latestExpiredEndMillis: 0,
      effectiveMonths: client.fidelizacaoMonths as 6 | 12,
    };
  }

  return {
    hasActive: false,
    hasExpired: false,
    activeEndMillis: 0,
    latestExpiredEndMillis: 0,
    effectiveMonths: 1,
  };
}

export function getEffectiveClientFidelizacaoMonths(
  client:
    | Pick<ClientRecord, 'id' | 'fidelizacaoMonths' | 'fidelizacaoStartMillis'>
    | null
    | undefined,
  fidelizacoes: FidelizacaoRecord[]
): 1 | 6 | 12 {
  return getClientFidelizacaoStatus(client, fidelizacoes).effectiveMonths;
}

/**
 * Returns the active paid monthly-fee payment for `monthYear` (excluding Seguro/Jóia).
 * When a client's fidelização period has expired (`endDateMillis < now`), any payment recorded
 * on or before the expiration timestamp (such as pre-split fidelização installments) no longer
 * counts as paid for the current/future month — the client automatically appears as "Por pagar"
 * until a fresh payment or renewal is recorded after expiration.
 */
export function findActiveCurrentMonthPayment(
  client:
    | Pick<ClientRecord, 'id' | 'fidelizacaoMonths' | 'fidelizacaoStartMillis'>
    | null
    | undefined,
  payments: PaymentRecord[],
  fidelizacoes: FidelizacaoRecord[],
  monthYear: string,
  now: number = Date.now()
): PaymentRecord | undefined {
  if (!client || !monthYear) return undefined;

  const matching = payments.filter(
    (p) =>
      p.clientId === client.id &&
      p.monthYear === monthYear &&
      p.paid &&
      !isExtraFeePayment(p.note)
  );
  if (matching.length === 0) return undefined;

  const nowDate = new Date(now);
  const currentCalendarMonthYear = `${nowDate.getFullYear()}-${String(
    nowDate.getMonth() + 1
  ).padStart(2, '0')}`;

  const fidStatus = getClientFidelizacaoStatus(client, fidelizacoes, now);
  const enforceExpiredCheck =
    fidStatus.hasExpired &&
    fidStatus.latestExpiredEndMillis > 0 &&
    monthYear >= currentCalendarMonthYear;

  const valid = enforceExpiredCheck
    ? matching.filter((p) => p.paidAtMillis > fidStatus.latestExpiredEndMillis)
    : matching;

  if (valid.length === 0) return undefined;
  return valid.slice().sort((a, b) => b.paidAtMillis - a.paidAtMillis)[0];
}

export function formatRgpdConsentStamp(ts: number = Date.now()): string {
  const d = new Date(ts);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `RGPD aceite em ${dd}/${mm}/${yyyy} às ${hh}:${min}`;
}

export function buildRecentMonthOptions(): { monthYear: string; monthLabel: string }[] {
  const out: { monthYear: string; monthLabel: string }[] = [];
  const now = new Date();
  for (let offset = 0; offset >= -5; offset--) {
    const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    out.push({
      monthYear: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      monthLabel: `${MONTHS_PT[d.getMonth()]} ${d.getFullYear()}`,
    });
  }
  return out;
}

export interface PaymentMonthOption {
  monthYear: string;
  monthLabel: string;
  offset: number;
  isNextMonth: boolean;
  isFuture: boolean;
  isCurrent: boolean;
}

export function getNextMonthOption(): { monthYear: string; monthLabel: string } {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return {
    monthYear: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
    monthLabel: `${MONTHS_PT[d.getMonth()]} ${d.getFullYear()}`,
  };
}

export function buildPaymentMonthOptions(
  futureMonths = 2,
  pastMonths = 3
): PaymentMonthOption[] {
  const out: PaymentMonthOption[] = [];
  const now = new Date();
  for (let offset = futureMonths; offset >= -pastMonths; offset--) {
    const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    out.push({
      monthYear: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      monthLabel: `${MONTHS_PT[d.getMonth()]} ${d.getFullYear()}`,
      offset,
      isNextMonth: offset === 1,
      isFuture: offset > 0,
      isCurrent: offset === 0,
    });
  }
  return out;
}

export function buildConsecutiveMonths(
  startMonthYear: string,
  count: number
): { monthYear: string; monthLabel: string }[] {
  const [yStr, mStr] = startMonthYear.split('-');
  const now = new Date();
  const startYear = Number(yStr) || now.getFullYear();
  const startMonthIdx = Math.max(0, (Number(mStr) || now.getMonth() + 1) - 1);
  const total = Math.max(1, count);
  const out: { monthYear: string; monthLabel: string }[] = [];
  for (let i = 0; i < total; i++) {
    const d = new Date(startYear, startMonthIdx + i, 1);
    out.push({
      monthYear: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      monthLabel: `${MONTHS_PT[d.getMonth()]} ${d.getFullYear()}`,
    });
  }
  return out;
}

export function calculateBmi(weightKg: number, heightCm: number): number {
  if (weightKg <= 0 || heightCm <= 0) return 0;
  const hM = heightCm / 100;
  return Number((weightKg / (hM * hM)).toFixed(2));
}

export function calculateBmrMifflinStJeor(
  weightKg: number,
  heightCm: number,
  ageYears: number,
  sex: 'M' | 'F'
): number {
  if (weightKg <= 0 || heightCm <= 0 || ageYears <= 0) return 0;
  const base = 10 * weightKg + 6.25 * heightCm - 5 * ageYears;
  return Math.max(0, Math.round(sex === 'F' ? base - 161 : base + 5));
}

export function bmiClassification(bmi: number): string {
  if (bmi <= 0) return '—';
  if (bmi < 18.5) return 'Abaixo do peso';
  if (bmi < 25) return 'Peso normal';
  if (bmi < 30) return 'Excesso de peso';
  return 'Obesidade';
}

export function buildWhatsAppUrl(
  phone: string | null,
  message: string,
  whatsappWebMode: boolean
): string {
  const encoded = encodeURIComponent(message);
  if (phone) {
    const clean = normalizePortuguesePhone(phone);
    const intl = clean.length === 9 ? `351${clean}` : phone.replace(/\D/g, '');
    return whatsappWebMode
      ? `https://web.whatsapp.com/send?phone=${intl}&text=${encoded}`
      : `https://wa.me/${intl}?text=${encoded}`;
  }
  return whatsappWebMode
    ? `https://web.whatsapp.com/send?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export const DEFAULT_WEB_BASE_URL = 'https://newshape.vercel.app';

export function getEffectiveCutoffMinutes(settings: {
  cutoffMinutes?: number;
  cutoffHours: number;
}): number {
  if (typeof settings.cutoffMinutes === 'number' && !Number.isNaN(settings.cutoffMinutes)) {
    return Math.max(0, Math.min(4320, Math.round(settings.cutoffMinutes)));
  }
  return Math.max(0, Math.min(4320, Math.round(settings.cutoffHours * 60)));
}

export function formatCutoffLabel(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m === 0) return 'sem limite';
  if (m >= 60 && m % 60 === 0) return `${m / 60}h`;
  return `${m} min`;
}

export function getEffectiveReminderLeadMinutes(settings: {
  reminderLeadMinutes?: number;
}): number {
  if (
    typeof settings.reminderLeadMinutes === 'number' &&
    !Number.isNaN(settings.reminderLeadMinutes)
  ) {
    return Math.max(5, Math.min(1440, Math.round(settings.reminderLeadMinutes)));
  }
  return 60;
}

export function generatePortalCode(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = 'ns_';
  for (let i = 0; i < 14; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function buildPtPortalLink(siteBaseUrl: string): string {
  const baseUrl = (siteBaseUrl || window.location.origin || DEFAULT_WEB_BASE_URL).replace(/\/$/, '');
  return `${baseUrl}/painel`;
}

export function buildStudentPortalLink(
  siteBaseUrl: string,
  ptUid: string,
  studentPortalCode?: string,
  weekSlug?: string
): string {
  const baseUrl = (siteBaseUrl || window.location.origin || DEFAULT_WEB_BASE_URL).replace(/\/$/, '');
  const path = weekSlug ? `/s/${weekSlug.toLowerCase()}` : '/aluno';
  if (!ptUid) return `${baseUrl}${path}`;
  const params = new URLSearchParams({ pt: ptUid });
  if (studentPortalCode) params.set('code', studentPortalCode);
  return `${baseUrl}${path}?${params.toString()}`;
}

export function buildMessageFromTemplate(
  templates: MessageTemplateRecord[],
  templateKey: string,
  siteBaseUrl: string,
  opts: {
    clientName?: string;
    sessions?: TrainingSessionRecord[];
    week?: TrainingWeekRecord | null;
    ptUid?: string;
    studentPortalCode?: string;
    monthLabel?: string;
    amountText?: string;
    durationLabel?: string;
    dateLabel?: string;
    daysCount?: number | string;
    ageYears?: number | string;
  }
): string {
  const found =
    templates.find((t) => t.templateKey === templateKey) ||
    DEFAULT_TEMPLATES.find((t) => t.templateKey === templateKey);
  const body = found?.body || '';
  const firstName = (opts.clientName || 'Aluno').trim().split(/\s+/)[0] || 'Aluno';
  const sessionsText = (opts.sessions || [])
    .map((s) => `• ${s.dateLabel} – ${s.timeLabel.replace(':', 'h')}`)
    .join('\n');
  const weekSlug = (opts.week?.weekKey || '2026-w47').toLowerCase();
  const link = buildStudentPortalLink(
    siteBaseUrl,
    opts.ptUid || '',
    opts.studentPortalCode,
    weekSlug
  );
  const weekLabel = opts.week?.label || '';

  return body
    .replaceAll('{nome}', firstName)
    .replaceAll('{treinos}', sessionsText)
    .replaceAll('{link}', link)
    .replaceAll('{semana}', weekLabel)
    .replaceAll('{mes}', opts.monthLabel ?? '')
    .replaceAll('{valor}', opts.amountText ?? '')
    .replaceAll('{duracao}', opts.durationLabel ?? '')
    .replaceAll('{data}', opts.dateLabel ?? '')
    .replaceAll('{dias}', opts.daysCount !== undefined ? String(opts.daysCount) : '')
    .replaceAll('{idade}', opts.ageYears !== undefined ? String(opts.ageYears) : '');
}

export function buildWaitlistPromotedMessage(
  clientName: string,
  session: TrainingSessionRecord,
  templates: MessageTemplateRecord[] = []
): string {
  const firstName = (clientName || 'Aluno').trim().split(/\s+/)[0] || 'Aluno';
  const timeFormatted = (session.timeLabel || '').replace(':', 'h');
  const slotLine = [session.dateLabel?.trim(), timeFormatted.trim()].filter(Boolean).join(' – ');
  const found =
    templates.find((t) => t.templateKey === 'LISTA_ESPERA') ||
    DEFAULT_TEMPLATES.find((t) => t.templateKey === 'LISTA_ESPERA');
  const body = found?.body || '';
  if (body.trim()) {
    return body
      .replaceAll('{nome}', firstName)
      .replaceAll('{treinos}', slotLine ? `• ${slotLine}` : '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  const lines = [
    `Olá ${firstName}! ✅ Boas notícias: surgiu uma vaga na lista de espera e o teu treino ficou marcado!`,
  ];
  if (slotLine) {
    lines.push(`• ${slotLine}`);
  }
  lines.push('Até já! 💪 New Shape');
  return lines.join('\n');
}

export function mergeMessageTemplates(
  remote: MessageTemplateRecord[],
  userId: string
): MessageTemplateRecord[] {
  const byKey = new Map<string, MessageTemplateRecord>();
  remote.forEach((t) => byKey.set(t.templateKey, t));
  const merged: MessageTemplateRecord[] = DEFAULT_TEMPLATES.map((def) => {
    const existing = byKey.get(def.templateKey);
    if (existing) {
      byKey.delete(def.templateKey);
      return {
        ...def,
        ...existing,
        defaultBody: def.defaultBody,
        userId: existing.userId || userId,
      };
    }
    return { ...def, userId };
  });
  byKey.forEach((extra) => merged.push(extra));
  return merged;
}

export const DEFAULT_EXERCISES: Omit<ExerciseRecord, 'userId'>[] = CSV_TABLE_EXERCISES;

export const DEFAULT_TEMPLATES: Omit<MessageTemplateRecord, 'userId'>[] = [
  {
    id: 'CONVITE',
    templateKey: 'CONVITE',
    title: 'Convite da semana',
    description: 'Enviado para a lista de transmissão ao publicar a semana.',
    body: 'Olá! Já estão disponíveis os treinos da semana ({semana}) 👇\n{link}\nEscolhe os teus horários! 💪 New Shape',
    defaultBody: 'Olá! Já estão disponíveis os treinos da semana ({semana}) 👇\n{link}\nEscolhe os teus horários! 💪 New Shape',
  },
  {
    id: 'LEMBRETE',
    templateKey: 'LEMBRETE',
    title: 'Lembrete',
    description: 'Enviado a quem ainda não respondeu na semana.',
    body: 'Olá {nome}! Ainda não vimos a tua resposta para a semana {semana}. Podes marcar aqui: {link} 💪 New Shape',
    defaultBody: 'Olá {nome}! Ainda não vimos a tua resposta para a semana {semana}. Podes marcar aqui: {link} 💪 New Shape',
  },
  {
    id: 'CONFIRMACAO',
    templateKey: 'CONFIRMACAO',
    title: 'Confirmação',
    description: 'Ao confirmar o pedido de um cliente.',
    body: 'Olá {nome}! ✅ Treino confirmado:\n{treinos}\nAté já! 💪 New Shape',
    defaultBody: 'Olá {nome}! ✅ Treino confirmado:\n{treinos}\nAté já! 💪 New Shape',
  },
  {
    id: 'RECUSA',
    templateKey: 'RECUSA',
    title: 'Recusa de horário',
    description: 'Quando um horário pedido não está disponível.',
    body: 'Olá {nome}, infelizmente não deu para o horário:\n{treinos}\nPodes escolher outro horário aqui: {link} 💪 New Shape',
    defaultBody: 'Olá {nome}, infelizmente não deu para o horário:\n{treinos}\nPodes escolher outro horário aqui: {link} 💪 New Shape',
  },
  {
    id: 'ALTERACAO',
    templateKey: 'ALTERACAO',
    title: 'Alteração de horário',
    description: 'Quando moves um cliente para outro treino com vaga.',
    body: 'Olá {nome}! 🔄 Atualizámos o teu treino:\n{treinos}\nConfirmado! 💪 New Shape',
    defaultBody: 'Olá {nome}! 🔄 Atualizámos o teu treino:\n{treinos}\nConfirmado! 💪 New Shape',
  },
  {
    id: 'CANCELAMENTO',
    templateKey: 'CANCELAMENTO',
    title: 'Cancelamento',
    description: 'Resposta quando o cliente desmarca todos os treinos.',
    body: 'Olá {nome}, recebemos o teu cancelamento para a semana {semana}. Quando quiseres reagendar usa o link: {link} 💪 New Shape',
    defaultBody: 'Olá {nome}, recebemos o teu cancelamento para a semana {semana}. Quando quiseres reagendar usa o link: {link} 💪 New Shape',
  },
  {
    id: 'LISTA_ESPERA',
    templateKey: 'LISTA_ESPERA',
    title: 'Lista de espera (vaga)',
    description: 'Enviado quando promoves um aluno da lista de espera. Usa {nome} e {treinos}.',
    body: 'Olá {nome}! ✅ Boas notícias: surgiu uma vaga na lista de espera e o teu treino ficou marcado!\n{treinos}\nAté já! 💪 New Shape',
    defaultBody: 'Olá {nome}! ✅ Boas notícias: surgiu uma vaga na lista de espera e o teu treino ficou marcado!\n{treinos}\nAté já! 💪 New Shape',
  },
  {
    id: 'MENSALIDADE_PENDENTE',
    templateKey: 'MENSALIDADE_PENDENTE',
    title: 'Mensalidade pendente',
    description: 'Lembrete simpático de pagamento mensal. Usa {nome}, {mes} e {valor}.',
    body: 'Olá {nome}! 👋 Lembrete simpático da New Shape relativo à mensalidade de {mes}{valor}. Quando puderes regularizar, avisa-me. Obrigado e bons treinos! 💪',
    defaultBody: 'Olá {nome}! 👋 Lembrete simpático da New Shape relativo à mensalidade de {mes}{valor}. Quando puderes regularizar, avisa-me. Obrigado e bons treinos! 💪',
  },
  {
    id: 'FIDELIZACAO_RENOVACAO',
    templateKey: 'FIDELIZACAO_RENOVACAO',
    title: 'Fidelização a terminar',
    description: 'Aviso de renovação antes do fim. Usa {nome}, {duracao}, {data} e {dias}.',
    body: 'Olá {nome}! A tua fidelização de {duracao} na New Shape termina em {data} (faltam {dias} dias). Vamos combinar a renovação para manteres o teu ritmo? 💪',
    defaultBody: 'Olá {nome}! A tua fidelização de {duracao} na New Shape termina em {data} (faltam {dias} dias). Vamos combinar a renovação para manteres o teu ritmo? 💪',
  },
  {
    id: 'FIDELIZACAO_EXPIRADA',
    templateKey: 'FIDELIZACAO_EXPIRADA',
    title: 'Fidelização terminada',
    description: 'Aviso de renovação após término. Usa {nome}, {duracao} e {data}.',
    body: 'Olá {nome}! A tua fidelização de {duracao} na New Shape terminou em {data}. Vamos combinar a renovação para continuares a evoluir connosco? 💪',
    defaultBody: 'Olá {nome}! A tua fidelização de {duracao} na New Shape terminou em {data}. Vamos combinar a renovação para continuares a evoluir connosco? 💪',
  },
  {
    id: 'ANIVERSARIO_HOJE',
    templateKey: 'ANIVERSARIO_HOJE',
    title: 'Aniversário (hoje)',
    description: 'Enviado no dia de aniversário do aluno. Usa {nome} e {idade}.',
    body: 'Parabéns {nome}! 🎉🎂 Toda a equipa New Shape deseja-te um excelente {idade}º aniversário, cheio de saúde, energia e grandes treinos! 💪',
    defaultBody: 'Parabéns {nome}! 🎉🎂 Toda a equipa New Shape deseja-te um excelente {idade}º aniversário, cheio de saúde, energia e grandes treinos! 💪',
  },
  {
    id: 'ANIVERSARIO_ANTECIPADO',
    templateKey: 'ANIVERSARIO_ANTECIPADO',
    title: 'Aniversário (antecipado)',
    description: 'Enviado antes do dia de aniversário. Usa {nome}, {idade} e {data}.',
    body: 'Olá {nome}! 🎂 Vimos que o teu {idade}º aniversário está quase a chegar ({data}). Muitos parabéns antecipados da equipa New Shape! 💪',
    defaultBody: 'Olá {nome}! 🎂 Vimos que o teu {idade}º aniversário está quase a chegar ({data}). Muitos parabéns antecipados da equipa New Shape! 💪',
  },
  {
    id: 'INATIVIDADE_DIAS',
    templateKey: 'INATIVIDADE_DIAS',
    title: 'Check-in de ausência (com dias)',
    description: 'Acompanhamento de aluno sem treinar há vários dias. Usa {nome} e {dias}.',
    body: 'Olá {nome}! Já faz {dias} dias desde o teu último treino na New Shape 💪 Está tudo bem contigo? Quando voltamos a treinar?',
    defaultBody: 'Olá {nome}! Já faz {dias} dias desde o teu último treino na New Shape 💪 Está tudo bem contigo? Quando voltamos a treinar?',
  },
  {
    id: 'INATIVIDADE_GERAL',
    templateKey: 'INATIVIDADE_GERAL',
    title: 'Check-in de ausência (geral)',
    description: 'Acompanhamento quando não há treinos recentes registados. Usa {nome}.',
    body: 'Olá {nome}! Sentimos a tua falta na New Shape 💪 Vamos agendar o teu próximo treino esta semana?',
    defaultBody: 'Olá {nome}! Sentimos a tua falta na New Shape 💪 Vamos agendar o teu próximo treino esta semana?',
  },
  {
    id: 'CONVITE_PORTAL_ALUNO',
    templateKey: 'CONVITE_PORTAL_ALUNO',
    title: 'Convite para o Portal do Aluno',
    description: 'Enviado ao partilhar o link pessoal de acesso. Usa {link}.',
    body: 'Olá! 💪 Já podes aceder ao teu Portal de Aluno New Shape (marcações, treinos e avaliações) através deste link:\n{link}\n\nEntras apenas com o teu número de telemóvel!',
    defaultBody: 'Olá! 💪 Já podes aceder ao teu Portal de Aluno New Shape (marcações, treinos e avaliações) através deste link:\n{link}\n\nEntras apenas com o teu número de telemóvel!',
  },
  {
    id: 'GUIA_APP_ALUNO',
    templateKey: 'GUIA_APP_ALUNO',
    title: 'Guia de instalação da App',
    description: 'Enviado com os passos para adicionar a App ao telemóvel. Usa {link}.',
    body: 'Olá! 📲 Aqui tens o link para colocares a App *New Shape* no ecrã principal do teu telemóvel:\n{link}\n\n🍏 *iPhone (Safari):*\n1. Abre o link no *Safari*\n2. Toca no botão *Partilhar* (quadrado com seta para cima)\n3. Escolhe *"Adicionar ao ecrã principal"* e toca em *Adicionar*\n\n🤖 *Android (Chrome):*\n1. Abre o link no *Google Chrome*\n2. Toca nos *3 pontinhos* no canto superior direito\n3. Escolhe *"Instalar aplicação"* (ou *"Adicionar ao ecrã principal"*)\n\nDepois entra só com o teu número de telemóvel! 💪 New Shape',
    defaultBody: 'Olá! 📲 Aqui tens o link para colocares a App *New Shape* no ecrã principal do teu telemóvel:\n{link}\n\n🍏 *iPhone (Safari):*\n1. Abre o link no *Safari*\n2. Toca no botão *Partilhar* (quadrado com seta para cima)\n3. Escolhe *"Adicionar ao ecrã principal"* e toca em *Adicionar*\n\n🤖 *Android (Chrome):*\n1. Abre o link no *Google Chrome*\n2. Toca nos *3 pontinhos* no canto superior direito\n3. Escolhe *"Instalar aplicação"* (ou *"Adicionar ao ecrã principal"*)\n\nDepois entra só com o teu número de telemóvel! 💪 New Shape',
  },
];

export const FIXED_DAY_OPTIONS: Array<{ dayOfWeek: number; short: string; full: string }> = [
  { dayOfWeek: 1, short: 'Seg', full: 'Segunda' },
  { dayOfWeek: 2, short: 'Ter', full: 'Terça' },
  { dayOfWeek: 3, short: 'Qua', full: 'Quarta' },
  { dayOfWeek: 4, short: 'Qui', full: 'Quinta' },
  { dayOfWeek: 5, short: 'Sex', full: 'Sexta' },
  { dayOfWeek: 6, short: 'Sáb', full: 'Sábado' },
  { dayOfWeek: 7, short: 'Dom', full: 'Domingo' },
];

export interface ParsedFixedSlot {
  dayOfWeek: number;
  hour: number;
  minute: number;
  timeLabel: string;
  key: string;
}

export function parseFixedSlot(raw: string): ParsedFixedSlot | null {
  const parts = String(raw || '').trim().split('|');
  if (parts.length !== 2) return null;
  const dayOfWeek = Number(parts[0]);
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 7) return null;
  const timeMatch = parts[1].trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!timeMatch) return null;
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  const timeLabel = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return {
    dayOfWeek,
    hour,
    minute,
    timeLabel,
    key: `${dayOfWeek}|${timeLabel}`,
  };
}

export function normalizeFixedSlots(slots?: string[]): string[] {
  if (!Array.isArray(slots)) return [];
  const unique = new Map<string, ParsedFixedSlot>();
  slots.forEach((raw) => {
    const parsed = parseFixedSlot(raw);
    if (parsed && !unique.has(parsed.key)) {
      unique.set(parsed.key, parsed);
    }
  });
  return Array.from(unique.values())
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.hour - b.hour || a.minute - b.minute)
    .slice(0, 21)
    .map((s) => s.key);
}

export function formatFixedSlot(slot: string): string {
  const parsed = parseFixedSlot(slot);
  if (!parsed) return slot;
  const dayShort = FIXED_DAY_OPTIONS.find((d) => d.dayOfWeek === parsed.dayOfWeek)?.short ?? `Dia ${parsed.dayOfWeek}`;
  return `${dayShort} ${parsed.timeLabel}`;
}

export function formatFixedSlotsSummary(slots?: string[]): string {
  const normalized = normalizeFixedSlots(slots);
  if (normalized.length === 0) return '';
  return normalized.map(formatFixedSlot).join(' · ');
}

