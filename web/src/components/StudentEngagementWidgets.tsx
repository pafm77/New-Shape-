import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Cake,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Dumbbell,
  Flame,
  Footprints,
  Megaphone,
  MessageCircle,
  Send,
  Sparkles,
  Star,
  Target,
  Trash2,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  AnnouncementReadRecord,
  BookingRecord,
  ClientRecord,
  FidelizacaoRecord,
  MessageTemplateRecord,
  PaymentRecord,
  PhysicalAssessmentRecord,
  StudioAnnouncementRecord,
  TrainingSessionRecord,
  WorkoutFeedbackFeeling,
  WorkoutFeedbackRecord,
  WorkoutLoadLogRecord,
} from '../types/studio';
import {
  buildMessageFromTemplate,
  buildWhatsAppUrl,
  findActiveCurrentMonthPayment,
  formatShortDate,
  getClientFidelizacaoStatus,
} from '../data/seedCatalog';
import { dispatchLocalPushNotification } from '../services/notificationService';
import { BrandCard, FieldLabel, GoldButton, Input, Modal, SecondaryButton, StatusPill, Textarea } from './UiPrimitives';

// --- Date & Birthday Utilities ---
export interface ParsedBirthDate {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export function parseBirthDate(raw?: string | null): ParsedBirthDate | null {
  if (!raw) return null;
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const now = new Date();
  if (year < 1920 || year > now.getFullYear() || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const candidate = new Date(year, month - 1, day);
  if (
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== month - 1 ||
    candidate.getDate() !== day
  ) {
    return null;
  }
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (candidate.getTime() > todayMidnight.getTime()) {
    return null;
  }
  return { year, month, day };
}

export function formatBirthDatePt(raw?: string | null): string {
  const p = parseBirthDate(raw);
  if (!p) return '';
  return `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${p.year}`;
}

export function getCurrentAge(raw?: string | null, now = new Date()): number | null {
  const p = parseBirthDate(raw);
  if (!p) return null;
  let age = now.getFullYear() - p.year;
  const curMonth = now.getMonth() + 1;
  const curDay = now.getDate();
  if (curMonth < p.month || (curMonth === p.month && curDay < p.day)) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

export interface UpcomingBirthdayItem {
  client: ClientRecord;
  turningAge: number;
  daysUntil: number;
  isToday: boolean;
  isTomorrow: boolean;
  formattedDayMonth: string;
}

export function getUpcomingBirthdays(
  clients: ClientRecord[],
  windowDays = 30,
  now = new Date()
): UpcomingBirthdayItem[] {
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const items: UpcomingBirthdayItem[] = [];

  for (const client of clients) {
    if (!client.active) continue;
    const p = parseBirthDate(client.birthDate);
    if (!p) continue;

    let targetYear = now.getFullYear();
    const buildBirthdayDate = (yr: number) => {
      // Handle Feb 29 on non-leap years as Feb 28
      const isLeap = (yr % 4 === 0 && yr % 100 !== 0) || yr % 400 === 0;
      const day = p.month === 2 && p.day === 29 && !isLeap ? 28 : p.day;
      return new Date(yr, p.month - 1, day);
    };

    let nextBday = buildBirthdayDate(targetYear);
    if (nextBday.getTime() < todayMidnight) {
      targetYear += 1;
      nextBday = buildBirthdayDate(targetYear);
    }

    const daysUntil = Math.round((nextBday.getTime() - todayMidnight) / 86_400_000);
    if (daysUntil >= 0 && daysUntil <= windowDays) {
      const turningAge = targetYear - p.year;
      if (turningAge > 0 && turningAge <= 120) {
        items.push({
          client,
          turningAge,
          daysUntil,
          isToday: daysUntil === 0,
          isTomorrow: daysUntil === 1,
          formattedDayMonth: `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}`,
        });
      }
    }
  }

  return items.sort(
    (a, b) => a.daysUntil - b.daysUntil || a.client.name.localeCompare(b.client.name)
  );
}

// --- 1. Student Portal: Mandatory Studio Announcements Pop-up (blocks until acknowledged) + local alert (0 €) ---
export const StudioAnnouncementsBanner: React.FC<{
  announcements: StudioAnnouncementRecord[];
  reads: AnnouncementReadRecord[];
  client: ClientRecord;
  onMarkRead: (announcementId: string) => Promise<void>;
}> = ({ announcements, reads, client, onMarkRead }) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const now = Date.now();

  const unreadActive = useMemo(() => {
    const readIds = new Set(
      reads.filter((r) => r.clientId === client.id).map((r) => r.announcementId)
    );
    return announcements
      .filter((a) => a.active && a.expiresAtMillis > now && !readIds.has(a.id))
      .sort((a, b) => b.createdAtMillis - a.createdAtMillis);
  }, [announcements, reads, client.id, now]);

  useEffect(() => {
    if (unreadActive.length === 0) return;
    unreadActive.forEach((ann) => {
      const storageKey = `ns_ann_notified_${client.id}_${ann.id}`;
      try {
        if (localStorage.getItem(storageKey) === '1') return;
        localStorage.setItem(storageKey, '1');
      } catch {
        // Ignore storage errors
      }
      void dispatchLocalPushNotification(
        `Aviso New Shape: ${ann.title}`,
        ann.message.slice(0, 140),
        `studio-ann-${ann.id}`,
        '/'
      );
    });
  }, [unreadActive, client.id]);

  if (unreadActive.length === 0) return null;

  const ann = unreadActive[0];
  const daysLeft = Math.max(1, Math.ceil((ann.expiresAtMillis - now) / 86_400_000));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mandatory_announcement_title"
      data-testid="studio_announcement_mandatory_modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#EAB308]/80 bg-gradient-to-b from-[#2A2311] via-[#1B1B1E] to-[#18181B] p-5 shadow-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusPill tone="gold">
            <Megaphone className="h-3.5 w-3.5" />
            Aviso Obrigatório do Estúdio
          </StatusPill>
          {unreadActive.length > 1 && (
            <span className="rounded-full border border-[#323238] bg-[#242429] px-2.5 py-0.5 text-[11px] font-bold text-[#FACC15]">
              1 de {unreadActive.length}
            </span>
          )}
        </div>

        <div className="space-y-2">
          <h3 id="mandatory_announcement_title" className="text-lg font-extrabold text-[#F4F4F5]">
            {ann.title}
          </h3>
          <p className="max-h-60 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[#323238] bg-[#161619] p-3 text-sm leading-relaxed text-[#E4E4E7]">
            {ann.message}
          </p>
          <p className="text-[11px] text-[#A1A1AA]">
            Válido por mais {daysLeft} dia{daysLeft === 1 ? '' : 's'} · até{' '}
            {formatShortDate(ann.expiresAtMillis)}
          </p>
        </div>

        <GoldButton
          type="button"
          fullWidth
          disabled={busyId === ann.id}
          onClick={async () => {
            setBusyId(ann.id);
            try {
              await onMarkRead(ann.id);
            } finally {
              setBusyId(null);
            }
          }}
        >
          <CheckCircle2 className="h-4 w-4" />
          {busyId === ann.id ? 'A confirmar leitura...' : 'Li e compreendi'}
        </GoldButton>
      </div>
    </div>
  );
};

// --- 2. Student Portal: Mandatory Birth Date Pop-up (blocks portal until filled, disappears once saved) ---
export const BirthDateMandatoryModal: React.FC<{
  client: ClientRecord;
  onSaveBirthDate: (birthDate: string) => Promise<void>;
  onSwitchToPt?: () => void;
}> = ({ client, onSaveBirthDate, onSwitchToPt }) => {
  const [birthDate, setBirthDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedForClientId, setSavedForClientId] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setBirthDate('');
    setError('');
  }, [client.id]);

  const hasBirthDate = Boolean(parseBirthDate(client.birthDate));
  const savedLocally = savedForClientId === client.id;
  const visible = !hasBirthDate && !savedLocally;

  useEffect(() => {
    if (!visible || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [visible]);

  if (!visible) return null;

  const firstName = client.name.trim().split(/\s+/)[0] || client.name;
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const handleSave = async () => {
    if (!parseBirthDate(birthDate)) {
      setError('Escolhe uma data de nascimento válida.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await onSaveBirthDate(birthDate);
      setSavedForClientId(client.id);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível guardar a data de nascimento. Tenta novamente.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mandatory_birthdate_title"
      data-testid="birthdate_mandatory_modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#EAB308]/60 bg-gradient-to-b from-[#242015] via-[#1B1B1E] to-[#161619] p-6 shadow-2xl shadow-black/70">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#EAB308]/50 bg-[#EAB308]/15 text-[#FACC15]">
            <Cake className="h-7 w-7" />
          </div>
          <StatusPill tone="gold">Preenchimento obrigatório</StatusPill>
          <h2
            id="mandatory_birthdate_title"
            className="mt-3 text-xl font-extrabold tracking-tight text-[#F4F4F5]"
          >
            Olá, {firstName}! 🎂
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#D4D4D8]">
            Antes de continuares, indica a tua <strong className="text-[#F4F4F5]">data de nascimento</strong> para completarmos o teu perfil no New Shape.
          </p>
        </div>

        <div className="mt-5 space-y-3">
          <div>
            <FieldLabel>Data de nascimento</FieldLabel>
            <Input
              type="date"
              value={birthDate}
              onChange={(e) => {
                setBirthDate(e.target.value);
                setError('');
              }}
              max={todayIso}
              min="1925-01-01"
              className="w-full min-h-[48px] text-base"
              aria-label="Data de nascimento"
              data-testid="birthdate_mandatory_input"
            />
          </div>

          {error && (
            <p className="text-xs font-semibold text-[#EF4444]" data-testid="birthdate_mandatory_error">
              {error}
            </p>
          )}

          <GoldButton
            type="button"
            disabled={saving || !birthDate}
            onClick={handleSave}
            className="w-full min-h-[48px] justify-center text-sm"
            data-testid="birthdate_mandatory_save_btn"
          >
            <CheckCircle2 className="h-4 w-4" />
            {saving ? 'A guardar...' : 'Guardar e continuar'}
          </GoldButton>

          <p className="text-center text-[11px] text-[#A1A1AA]">
            Este pedido aparece apenas uma vez e desaparece assim que guardares.
          </p>

          {onSwitchToPt && (
            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={onSwitchToPt}
                className="text-xs font-semibold text-[#A1A1AA] underline-offset-4 transition hover:text-[#FACC15] hover:underline"
                data-testid="birthdate_mandatory_back_pt_btn"
              >
                Voltar ao modo PT
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// --- 3. Student Portal: Weekly Training Goal & Streak Card ---
function getMondayMidnight(date: Date): number {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0=Sun, 1=Mon...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.getTime();
}

export const WeeklyGoalStreakCard: React.FC<{
  client: ClientRecord;
  bookings: BookingRecord[];
  sessions: TrainingSessionRecord[];
}> = ({ client, bookings, sessions }) => {
  const goal = useMemo(() => {
    if (client.weeklyGoalSessions && client.weeklyGoalSessions > 0) {
      return client.weeklyGoalSessions;
    }
    if (client.weeklySessionLimit && client.weeklySessionLimit > 0) {
      return client.weeklySessionLimit;
    }
    return 2;
  }, [client.weeklyGoalSessions, client.weeklySessionLimit]);

  const { currentWeekCount, streakWeeks, bestStreak, recentWeeks } = useMemo(() => {
    const sessionMap = new Map(sessions.map((s) => [s.id, s]));
    const countByWeekStart = new Map<number, number>();
    const currentWeekStart = getMondayMidnight(new Date());

    bookings.forEach((b) => {
      if (b.clientId !== client.id) return;
      if (b.status !== 'CONFIRMED') return;
      if (b.attendanceStatus === 'ABSENT') return;
      const s = sessionMap.get(b.sessionId);
      if (!s || !s.startMillis) return;
      const wkStart = getMondayMidnight(new Date(s.startMillis));
      countByWeekStart.set(wkStart, (countByWeekStart.get(wkStart) ?? 0) + 1);
    });

    const currentCount = countByWeekStart.get(currentWeekStart) ?? 0;

    // Streak: count backwards from current week if already met, else from previous week
    let streak = 0;
    const WEEK_MS = 7 * 86_400_000;
    let cursor = currentCount >= goal ? currentWeekStart : currentWeekStart - WEEK_MS;
    for (let i = 0; i < 52; i++) {
      const c = countByWeekStart.get(cursor) ?? 0;
      if (c >= goal) {
        streak += 1;
        cursor -= WEEK_MS;
      } else {
        break;
      }
    }

    // Best streak across recorded weeks
    const metWeeks = Array.from(countByWeekStart.entries())
      .filter(([, c]) => c >= goal)
      .map(([wk]) => wk)
      .sort((a, b) => a - b);
    let best = 0;
    let run = 0;
    let prev = -1;
    metWeeks.forEach((wk) => {
      if (prev >= 0 && Math.abs(wk - prev - WEEK_MS) < 4 * 3_600_000) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > best) best = run;
      prev = wk;
    });

    // Last 6 weeks visual tracker
    const slots = [5, 4, 3, 2, 1, 0].map((offset) => {
      const wkStart = currentWeekStart - offset * WEEK_MS;
      const d = new Date(wkStart);
      const count = countByWeekStart.get(wkStart) ?? 0;
      const label =
        offset === 0
          ? 'Atual'
          : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      return {
        wkStart,
        label,
        count,
        met: count >= goal,
        isCurrent: offset === 0,
      };
    });

    return {
      currentWeekCount: currentCount,
      streakWeeks: streak,
      bestStreak: Math.max(best, streak),
      recentWeeks: slots,
    };
  }, [client.id, bookings, sessions, goal]);

  const pct = Math.min(100, Math.round((currentWeekCount / Math.max(1, goal)) * 100));
  const goalMet = currentWeekCount >= goal;

  return (
    <BrandCard
      highlight={goalMet}
      className="h-full flex flex-col justify-between gap-2.5 sm:gap-3 !p-3 sm:!p-4"
    >
      <div className="space-y-2.5 sm:space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-[#3D3314] text-[#EAB308]">
              <Target className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-extrabold leading-tight text-[#F4F4F5]">
                Meta Semanal & Sequência
              </h3>
              <p className="truncate text-[11px] sm:text-xs text-[#A1A1AA]">
                {currentWeekCount}/{goal} treino{goal === 1 ? '' : 's'} esta semana
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {goalMet ? (
              <StatusPill tone="green">
                <Sparkles className="h-3 w-3" />
                Meta cumprida!
              </StatusPill>
            ) : (
              <StatusPill tone="gold">
                Falta{goal - currentWeekCount === 1 ? '' : 'm'} {goal - currentWeekCount}
              </StatusPill>
            )}
            {streakWeeks > 0 && (
              <StatusPill tone="amber">
                <Flame className="h-3 w-3" />
                {streakWeeks}s
              </StatusPill>
            )}
          </div>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-[#242429]">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              goalMet ? 'bg-[#22C55E]' : 'bg-[#EAB308]'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* Visual streak strip: last 4 weeks on narrow mobile side-by-side, 6 weeks on sm+ */}
        <div className="grid grid-cols-4 sm:grid-cols-6 gap-1 sm:gap-1.5">
          {recentWeeks.map((slot, idx) => (
            <div
              key={slot.wkStart}
              className={`${idx < 2 ? 'hidden sm:block' : ''} rounded-lg sm:rounded-xl border px-1 py-1 sm:py-1.5 text-center transition ${
                slot.met
                  ? 'border-[#22C55E]/60 bg-[#143521]/60'
                  : slot.isCurrent
                    ? 'border-[#EAB308]/60 bg-[#3D3314]/45'
                    : 'border-[#323238] bg-[#242429]'
              }`}
            >
              <p
                className={`text-[10px] sm:text-[11px] font-extrabold ${
                  slot.met
                    ? 'text-[#22C55E]'
                    : slot.isCurrent
                      ? 'text-[#FACC15]'
                      : 'text-[#A1A1AA]'
                }`}
              >
                {slot.met ? '✓' : `${slot.count}/${goal}`}
              </p>
              <p
                className={`mt-0.5 truncate text-[9px] sm:text-[10px] ${
                  slot.isCurrent ? 'font-bold text-[#F4F4F5]' : 'text-[#A1A1AA]'
                }`}
              >
                {slot.label}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] sm:text-[11px] text-[#A1A1AA]">
        <span className="truncate">
          {streakWeeks > 0
            ? `🔥 ${streakWeeks} semana${streakWeeks === 1 ? '' : 's'} seguida${streakWeeks === 1 ? '' : 's'}!`
            : goalMet
              ? 'Objetivo concluído! Mantém o ritmo.'
              : 'Confirma os teus treinos da semana.'}
        </span>
        {bestStreak > 1 && (
          <span className="shrink-0 font-semibold text-[#FACC15]">Recorde: {bestStreak}s</span>
        )}
      </div>
    </BrandCard>
  );
};

// --- 3A. Student Portal: Current-Month Monthly Fee Status Card ---
export const StudentMonthlyFeeCard: React.FC<{
  client: ClientRecord;
  payments: PaymentRecord[];
  fidelizacoes?: FidelizacaoRecord[];
  currentMonthYear: string;
  currentMonthLabel: string;
  paymentsLoaded?: boolean;
  onOpenBilling: () => void;
}> = ({
  client,
  payments,
  fidelizacoes = [],
  currentMonthYear,
  currentMonthLabel,
  paymentsLoaded = true,
  onOpenBilling,
}) => {
  const fidStatus = useMemo(
    () => getClientFidelizacaoStatus(client, fidelizacoes),
    [client, fidelizacoes]
  );

  const currentPayment = useMemo(
    () => findActiveCurrentMonthPayment(client, payments, fidelizacoes, currentMonthYear),
    [client, payments, fidelizacoes, currentMonthYear]
  );

  const isPaid = Boolean(currentPayment);
  const borderClass = !paymentsLoaded
    ? 'border-[#323238]'
    : isPaid
      ? 'border-[#22C55E]/70 hover:border-[#22C55E]'
      : 'border-[#F59E0B]/75 hover:border-[#FACC15]';

  const formatEur = (val: number) =>
    Number.isInteger(val) ? `€${val}` : `€${val.toFixed(2)}`;

  const detailText = !paymentsLoaded
    ? 'A carregar estado...'
    : currentPayment
      ? currentPayment.paidAtMillis > 0
        ? `${formatEur(currentPayment.amountEur)} · ${formatShortDate(currentPayment.paidAtMillis)}`
        : `Liquidada (${formatEur(currentPayment.amountEur)})`
      : fidStatus.hasExpired && fidStatus.latestExpiredEndMillis > 0
        ? `Fidelização terminada (${formatShortDate(fidStatus.latestExpiredEndMillis)})`
        : client.monthlyFeeEur > 0
          ? `${formatEur(client.monthlyFeeEur)}/mês por pagar`
          : 'Pagamento por efetuar';

  return (
    <button
      type="button"
      onClick={onOpenBilling}
      data-testid="student_monthly_fee_summary_card"
      className={`h-full w-full rounded-2xl border bg-[#1B1B1E] p-3 sm:p-4 text-left shadow-sm transition flex flex-col justify-between gap-2.5 ${borderClass}`}
    >
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <div
            className={`flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl ${
              !paymentsLoaded
                ? 'bg-[#242429] text-[#A1A1AA]'
                : isPaid
                  ? 'bg-[#143521] text-[#22C55E]'
                  : 'bg-[#3D2E10] text-[#F59E0B]'
            }`}
          >
            {isPaid ? (
              <CheckCircle2 className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            ) : (
              <CreditCard className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-xs sm:text-sm font-extrabold leading-tight text-[#F4F4F5]">
              Mensalidade
            </h3>
            <p className="truncate text-[10px] sm:text-xs text-[#A1A1AA]">
              {currentMonthLabel}
            </p>
          </div>
        </div>

        <div>
          {!paymentsLoaded ? (
            <StatusPill tone="neutral">A verificar...</StatusPill>
          ) : isPaid ? (
            <StatusPill tone="green">Paga ✓</StatusPill>
          ) : (
            <StatusPill tone="amber">Por pagar</StatusPill>
          )}
        </div>

        <p
          className={`text-[11px] sm:text-xs font-semibold leading-snug ${
            !paymentsLoaded
              ? 'text-[#A1A1AA]'
              : isPaid
                ? 'text-[#4ADE80]'
                : 'text-[#F4F4F5]'
          }`}
        >
          {detailText}
        </p>
      </div>

      <span className="text-[10px] sm:text-[11px] font-bold text-[#FACC15]">
        Ver histórico →
      </span>
    </button>
  );
};

// --- 3B. Student Portal: Streaks & Achievements (Conquistas & Medalhas) Card ---
interface StudentBadgeItem {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  unlocked: boolean;
  progressText: string;
}

export const StudentAchievementsCard: React.FC<{
  client: ClientRecord;
  bookings: BookingRecord[];
  sessions: TrainingSessionRecord[];
  workoutLoadLogs: WorkoutLoadLogRecord[];
  assessments: PhysicalAssessmentRecord[];
  feedbackItems?: WorkoutFeedbackRecord[];
}> = ({ client, bookings, sessions, workoutLoadLogs, assessments, feedbackItems = [] }) => {
  const goal = useMemo(() => {
    if (client.weeklyGoalSessions && client.weeklyGoalSessions > 0) return client.weeklyGoalSessions;
    if (client.weeklySessionLimit && client.weeklySessionLimit > 0) return client.weeklySessionLimit;
    return 2;
  }, [client.weeklyGoalSessions, client.weeklySessionLimit]);

  const badges = useMemo<StudentBadgeItem[]>(() => {
    const now = Date.now();
    const sessionMap = new Map(sessions.map((s) => [s.id, s]));
    let totalWorkouts = 0;
    const countByWeek = new Map<number, number>();

    bookings.forEach((b) => {
      if (b.clientId !== client.id) return;
      if (b.status !== 'CONFIRMED') return;
      if (b.attendanceStatus === 'ABSENT') return;
      const s = sessionMap.get(b.sessionId);
      if (!s || !s.startMillis) return;
      if (s.startMillis <= now) totalWorkouts += 1;
      const wk = getMondayMidnight(new Date(s.startMillis));
      countByWeek.set(wk, (countByWeek.get(wk) ?? 0) + 1);
    });

    const WEEK_MS = 7 * 86_400_000;
    const metWeeks = Array.from(countByWeek.entries())
      .filter(([, c]) => c >= goal)
      .map(([wk]) => wk)
      .sort((a, b) => a - b);
    let bestStreak = 0;
    let run = 0;
    let prev = -1;
    metWeeks.forEach((wk) => {
      if (prev >= 0 && Math.abs(wk - prev - WEEK_MS) < 4 * 3_600_000) run += 1;
      else run = 1;
      if (run > bestStreak) bestStreak = run;
      prev = wk;
    });

    const clientLogs = workoutLoadLogs.filter((l) => l.clientId === client.id && l.numericKg > 0);
    const logsByEx = new Map<string, WorkoutLoadLogRecord[]>();
    clientLogs.forEach((l) => {
      const k = l.exerciseName.trim().toLowerCase();
      if (!k) return;
      const arr = logsByEx.get(k) ?? [];
      arr.push(l);
      logsByEx.set(k, arr);
    });
    let prProgressionCount = 0;
    logsByEx.forEach((list) => {
      const sorted = [...list].sort((a, b) => a.loggedAtMillis - b.loggedAtMillis);
      if (sorted.length >= 2) {
        const maxKg = Math.max(...sorted.map((x) => x.numericKg));
        if (maxKg > sorted[0].numericKg + 0.05) prProgressionCount += 1;
      }
    });
    const loggedExercisesCount = logsByEx.size;
    const prMetric = Math.max(prProgressionCount, loggedExercisesCount >= 3 ? 1 : 0);
    const assessCount = assessments.filter((a) => a.clientId === client.id).length;
    const fbCount = feedbackItems.filter((f) => f.clientId === client.id).length;
    const trackingUnlocked = assessCount >= 2 || fbCount >= 3;

    return [
      {
        id: 'first_workout',
        title: 'Primeiro Passo',
        subtitle: '1º treino concluído',
        icon: <Footprints className="h-4 w-4" />,
        unlocked: totalWorkouts >= 1,
        progressText: `${Math.min(totalWorkouts, 1)}/1`,
      },
      {
        id: 'ten_workouts',
        title: 'Em Ritmo',
        subtitle: '10 treinos feitos',
        icon: <Flame className="h-4 w-4" />,
        unlocked: totalWorkouts >= 10,
        progressText: `${Math.min(totalWorkouts, 10)}/10`,
      },
      {
        id: 'twentyfive_workouts',
        title: 'Dedicação Total',
        subtitle: '25 treinos feitos',
        icon: <Dumbbell className="h-4 w-4" />,
        unlocked: totalWorkouts >= 25,
        progressText: `${Math.min(totalWorkouts, 25)}/25`,
      },
      {
        id: 'fifty_workouts',
        title: 'Lenda New Shape',
        subtitle: '50 treinos feitos',
        icon: <Trophy className="h-4 w-4" />,
        unlocked: totalWorkouts >= 50,
        progressText: `${Math.min(totalWorkouts, 50)}/50`,
      },
      {
        id: 'streak_2w',
        title: 'Ritmo Certo',
        subtitle: '2 semanas seguidas',
        icon: <Zap className="h-4 w-4" />,
        unlocked: bestStreak >= 2,
        progressText: `${Math.min(bestStreak, 2)}/2 sem.`,
      },
      {
        id: 'streak_4w',
        title: 'Mês Perfeito',
        subtitle: '4 semanas seguidas',
        icon: <Award className="h-4 w-4" />,
        unlocked: bestStreak >= 4,
        progressText: `${Math.min(bestStreak, 4)}/4 sem.`,
      },
      {
        id: 'pr_breaker',
        title: 'Quebra-Recordes',
        subtitle: 'Subiu carga / PR',
        icon: <TrendingUp className="h-4 w-4" />,
        unlocked: prMetric >= 1,
        progressText:
          prProgressionCount > 0
            ? `${prProgressionCount} PR(s)`
            : `${Math.min(loggedExercisesCount, 3)}/3 ex.`,
      },
      {
        id: 'tracker',
        title: 'Foco & Evolução',
        subtitle: '2 avaliações ou 3 feedbacks',
        icon: <Star className="h-4 w-4" />,
        unlocked: trackingUnlocked,
        progressText: trackingUnlocked ? 'Ativo ✓' : `${assessCount}/2 aval.`,
      },
    ];
  }, [client.id, bookings, sessions, workoutLoadLogs, assessments, feedbackItems, goal]);

  const unlockedCount = badges.filter((b) => b.unlocked).length;
  const pct = Math.round((unlockedCount / Math.max(1, badges.length)) * 100);

  return (
    <BrandCard highlight={unlockedCount >= 4} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#3D3314] text-[#FACC15]">
            <Trophy className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-[#F4F4F5]">Conquistas & Medalhas</h3>
            <p className="text-[11px] text-[#A1A1AA]">
              Desbloqueia medalhas com a tua consistência e recordes
            </p>
          </div>
        </div>
        <StatusPill tone="gold">
          {unlockedCount}/{badges.length}
        </StatusPill>
      </div>

      <div className="h-2 w-full overflow-hidden rounded-full bg-[#242429]">
        <div
          className="h-full rounded-full bg-[#EAB308] transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {badges.map((badge) => (
          <div
            key={badge.id}
            className={`flex items-center gap-2.5 rounded-xl border p-2.5 transition ${
              badge.unlocked
                ? 'border-[#EAB308]/70 bg-[#3D3314]/40'
                : 'border-[#323238] bg-[#242429]/75 opacity-80'
            }`}
          >
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                badge.unlocked
                  ? 'bg-[#EAB308] text-[#121214]'
                  : 'bg-[#18181B] text-[#71717A]'
              }`}
            >
              {badge.icon}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <p
                  className={`truncate text-xs font-extrabold ${
                    badge.unlocked ? 'text-[#FACC15]' : 'text-[#D4D4D8]'
                  }`}
                >
                  {badge.title}
                </p>
                <span
                  className={`shrink-0 text-[10px] font-bold ${
                    badge.unlocked ? 'text-[#22C55E]' : 'text-[#A1A1AA]'
                  }`}
                >
                  {badge.unlocked ? '✓' : badge.progressText}
                </span>
              </div>
              <p className="truncate text-[11px] text-[#A1A1AA]">{badge.subtitle}</p>
            </div>
          </div>
        ))}
      </div>
    </BrandCard>
  );
};

// --- 4. Student Portal: Post-Workout Quick Feedback Modal ---
export const PostWorkoutFeedbackModal: React.FC<{
  open: boolean;
  planTitle: string;
  onClose: () => void;
  onSubmit: (payload: {
    rpe: number;
    feeling: WorkoutFeedbackFeeling;
    note: string;
  }) => Promise<void>;
}> = ({ open, planTitle, onClose, onSubmit }) => {
  const [feeling, setFeeling] = useState<WorkoutFeedbackFeeling>('IDEAL');
  const [rpe, setRpe] = useState<number>(7);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectFeeling = (next: WorkoutFeedbackFeeling) => {
    setFeeling(next);
    if (next === 'LEVE') setRpe(5);
    else if (next === 'IDEAL') setRpe(7);
    else setRpe(9);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmit({ rpe, feeling, note: note.trim() });
      setNote('');
      setFeeling('IDEAL');
      setRpe(7);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Como correu o treino?"
      subtitle={planTitle || 'Feedback pós-treino para o PT'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <FieldLabel>Sensação geral</FieldLabel>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { key: 'LEVE', label: 'Leve', desc: 'Fácil / recuperação', tone: 'border-[#22C55E] bg-[#143521] text-[#22C55E]' },
                { key: 'IDEAL', label: 'Ideal', desc: 'No ponto certo', tone: 'border-[#EAB308] bg-[#3D3314] text-[#FACC15]' },
                { key: 'PESADO', label: 'Pesado', desc: 'Muito exigente', tone: 'border-[#EF4444] bg-[#3B1518] text-[#EF4444]' },
              ] as const
            ).map((opt) => {
              const active = feeling === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => selectFeeling(opt.key)}
                  className={`rounded-xl border px-3 py-2.5 text-center transition ${
                    active
                      ? opt.tone
                      : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:border-[#52525B]'
                  }`}
                >
                  <div className="text-sm font-extrabold">{opt.label}</div>
                  <div className="mt-0.5 text-[10px] opacity-85">{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <FieldLabel>Esforço sentido (RPE 1 a 10)</FieldLabel>
            <StatusPill tone={rpe >= 9 ? 'red' : rpe >= 6 ? 'gold' : 'green'}>
              RPE {rpe}/10
            </StatusPill>
          </div>
          <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setRpe(v)}
                className={`min-h-[40px] rounded-xl border text-xs font-extrabold transition ${
                  rpe === v
                    ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                    : 'border-[#323238] bg-[#242429] text-[#E4E4E7] hover:border-[#EAB308]/60'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        <div>
          <FieldLabel>Nota rápida para o PT (opcional)</FieldLabel>
          <Textarea
            rows={2}
            maxLength={400}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ex.: Senti ligeiro desconforto no ombro ou consegui subir 2,5 kg no agachamento..."
          />
        </div>

        <div className="flex gap-2 pt-1">
          <SecondaryButton type="button" onClick={onClose} className="flex-1">
            Agora não
          </SecondaryButton>
          <GoldButton type="submit" disabled={submitting} className="flex-1">
            <Send className="h-4 w-4" />
            {submitting ? 'A enviar...' : 'Enviar feedback'}
          </GoldButton>
        </div>
      </form>
    </Modal>
  );
};

// --- 5. PT/Admin Home: Upcoming Birthdays & Exact Age Card ---
export const UpcomingBirthdaysCard: React.FC<{
  clients: ClientRecord[];
  whatsappWebMode: boolean;
  templates?: MessageTemplateRecord[];
  reminderUntilMillis?: number;
  onRenewReminder?: () => Promise<void>;
}> = ({ clients, whatsappWebMode, templates = [] }) => {
  const upcoming = useMemo(() => getUpcomingBirthdays(clients, 30), [clients]);
  const activeClients = useMemo(() => clients.filter((c) => c.active), [clients]);
  const missingBirthDateCount = useMemo(
    () => activeClients.filter((c) => !parseBirthDate(c.birthDate)).length,
    [activeClients]
  );

  if (upcoming.length === 0 && missingBirthDateCount === 0) return null;

  const sendBirthdayWhatsApp = (item: UpcomingBirthdayItem) => {
    const key = item.isToday ? 'ANIVERSARIO_HOJE' : 'ANIVERSARIO_ANTECIPADO';
    const msg = buildMessageFromTemplate(templates, key, '', {
      clientName: item.client.name,
      ageYears: item.turningAge,
      dateLabel: item.formattedDayMonth,
    });
    const url = buildWhatsAppUrl(item.client.phone, msg, whatsappWebMode);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <BrandCard
      highlight={upcoming.some((u) => u.isToday)}
      className="space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#3D3314] text-[#EAB308]">
            <Cake className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-[#F4F4F5]">
              Aniversários dos Alunos
            </h3>
            <p className="text-xs text-[#A1A1AA]">
              {upcoming.length > 0
                ? `${upcoming.length} aniversário${upcoming.length === 1 ? '' : 's'} nos próximos 30 dias`
                : 'Sem aniversários nos próximos 30 dias'}
            </p>
          </div>
        </div>
        {upcoming.some((u) => u.isToday) && (
          <StatusPill tone="gold">🎂 Aniversariante hoje!</StatusPill>
        )}
      </div>

      {upcoming.length > 0 && (
        <div className="space-y-2">
          {upcoming.map((item) => (
            <div
              key={item.client.id}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 ${
                item.isToday
                  ? 'border-[#EAB308]/70 bg-[#3D3314]/35'
                  : 'border-[#323238] bg-[#242429]/70'
              }`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-[#F4F4F5]">
                    {item.client.name}
                  </span>
                  <StatusPill tone={item.isToday ? 'gold' : item.daysUntil <= 7 ? 'amber' : 'blue'}>
                    {item.isToday
                      ? 'Hoje! 🎉'
                      : item.isTomorrow
                        ? 'Amanhã'
                        : `${item.formattedDayMonth} (em ${item.daysUntil}d)`}
                  </StatusPill>
                </div>
                <p className="mt-0.5 text-xs text-[#D4D4D8]">
                  <span className="font-semibold text-[#FACC15]">
                    Faz {item.turningAge} anos
                  </span>{' '}
                  · {formatBirthDatePt(item.client.birthDate)}
                </p>
              </div>
              {item.client.phone && (
                <button
                  type="button"
                  onClick={() => sendBirthdayWhatsApp(item)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#143521] border border-[#22C55E]/40 px-3 py-1.5 text-xs font-bold text-[#22C55E] transition hover:bg-[#19452B]"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Parabéns
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {missingBirthDateCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#323238] bg-[#161619] px-3 py-2 text-xs text-[#A1A1AA]">
          <span className="flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5 text-[#EAB308]" />
            {missingBirthDateCount} aluno{missingBirthDateCount === 1 ? '' : 's'} ainda sem data de nascimento · pop-up obrigatório ao entrar até preencherem
          </span>
        </div>
      )}
    </BrandCard>
  );
};

// --- 6. PT Training Tab: Recent Post-Workout Feedback List for Selected Student ---
export const PtRecentFeedbackCard: React.FC<{
  clientName: string;
  feedbackItems: WorkoutFeedbackRecord[];
  onDelete?: (id: string) => Promise<void>;
}> = ({ clientName, feedbackItems, onDelete }) => {
  if (feedbackItems.length === 0) return null;

  const feelingMeta = (feeling: WorkoutFeedbackFeeling) => {
    if (feeling === 'LEVE') return { label: 'Leve', tone: 'green' as const };
    if (feeling === 'PESADO') return { label: 'Pesado', tone: 'red' as const };
    return { label: 'Ideal', tone: 'gold' as const };
  };

  return (
    <BrandCard className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#3D3314] text-[#EAB308]">
            <Activity className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-sm font-extrabold text-[#F4F4F5]">
              Feedback Pós-Treino — {clientName}
            </h4>
            <p className="text-[11px] text-[#A1A1AA]">
              Últimos {Math.min(feedbackItems.length, 6)} registos de esforço (RPE)
            </p>
          </div>
        </div>
        <StatusPill tone="neutral">{feedbackItems.length}</StatusPill>
      </div>

      <div className="space-y-2">
        {feedbackItems.slice(0, 6).map((fb) => {
          const meta = feelingMeta(fb.feeling);
          return (
            <div
              key={fb.id}
              className="rounded-xl border border-[#323238] bg-[#242429]/60 p-3 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
                  <StatusPill tone={fb.rpe >= 9 ? 'red' : fb.rpe >= 6 ? 'gold' : 'green'}>
                    RPE {fb.rpe}/10
                  </StatusPill>
                  <span className="text-xs font-bold text-[#F4F4F5]">{fb.planTitle}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[#A1A1AA]">
                    {formatShortDate(fb.timestampMillis)}
                  </span>
                  {onDelete && (
                    <button
                      type="button"
                      onClick={() => onDelete(fb.id)}
                      title="Apagar feedback"
                      className="rounded-lg p-1 text-[#71717A] hover:bg-[#3B1518] hover:text-[#EF4444]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              {fb.note && (
                <p className="text-xs italic text-[#D4D4D8]">“{fb.note}”</p>
              )}
            </div>
          );
        })}
      </div>
    </BrandCard>
  );
};
