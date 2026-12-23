import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  EyeOff,
  Plus,
  Search,
  Send,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  AttendanceStatus,
  BookingRecord,
  ClientRecord,
  MessageTemplateRecord,
  StudioSettingsRecord,
  TrainingSessionRecord,
  TrainingWeekRecord,
  isPtOnlyPersonalSession,
  normalizeTrainingType,
  trainingTypeShortLabel,
} from '../types/studio';
import {
  buildMessageFromTemplate,
  formatPhoneDisplay,
  isWeekContainingDate,
  MONTHS_PT,
} from '../data/seedCatalog';
import * as repo from '../services/firestoreRepository';
import {
  isConfirmationSent,
  markConfirmationSent,
  useSentConfirmationsVersion,
} from '../services/sentConfirmationsStore';
import {
  BrandCard,
  EmptyState,
  FieldLabel,
  GoldButton,
  Input,
  Modal,
  SecondaryButton,
  StatusPill,
  Textarea,
} from './UiPrimitives';
import { PrivatePersonalSessionModal } from './PrivatePersonalSessionModal';

interface PtTrainingMarcacoesViewProps {
  uid: string;
  clients: ClientRecord[];
  weeks: TrainingWeekRecord[];
  activeWeek: TrainingWeekRecord | null;
  sessions: TrainingSessionRecord[];
  bookings: BookingRecord[];
  templates: MessageTemplateRecord[];
  settings: StudioSettingsRecord;
  selectedClientId: string;
  onSelectClient: (clientId: string) => void;
  onShiftWeek: (delta: number) => void;
  onOpenWhatsApp: (phone: string | null, msg: string) => void;
  onBanner: (msg: string) => void;
}

const WEEKDAYS_PT: Array<{ day: number; short: string; full: string }> = [
  { day: 1, short: 'Seg', full: 'Segunda' },
  { day: 2, short: 'Ter', full: 'Terça' },
  { day: 3, short: 'Qua', full: 'Quarta' },
  { day: 4, short: 'Qui', full: 'Quinta' },
  { day: 5, short: 'Sex', full: 'Sexta' },
  { day: 6, short: 'Sáb', full: 'Sábado' },
  { day: 7, short: 'Dom', full: 'Domingo' },
];

function computeEndTime(timeLabel: string, durationMinutes: number): string {
  const parts = timeLabel.split(':');
  if (parts.length < 2) return '';
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m)) return '';
  const total = h * 60 + m + Math.max(0, durationMinutes);
  const endH = Math.floor(total / 60) % 24;
  const endM = total % 60;
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
}

interface PendingMessageModal {
  title: string;
  subtitle: string;
  client: ClientRecord;
  message: string;
  weekSummaryMessage?: string;
  markSentWeekKey?: string;
  markSentSessionIds?: string[];
}

export const PtTrainingMarcacoesView: React.FC<PtTrainingMarcacoesViewProps> = ({
  uid,
  clients,
  weeks,
  activeWeek,
  sessions,
  bookings,
  templates,
  settings,
  selectedClientId,
  onSelectClient,
  onShiftWeek,
  onOpenWhatsApp,
  onBanner,
}) => {
  const activeClients = useMemo(
    () => [...clients.filter((c) => c.active)].sort((a, b) => a.name.localeCompare(b.name)),
    [clients]
  );

  const [clientQuery, setClientQuery] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState<'ALL' | 'BOOKED' | 'UNBOOKED'>('ALL');
  const [askMessageOnAction, setAskMessageOnAction] = useState(true);
  const [showPrivateModal, setShowPrivateModal] = useState(false);

  const clientMap = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);
  const sessionMap = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);
  const weekMap = useMemo(() => new Map(weeks.map((w) => [w.weekKey, w])), [weeks]);

  const weekKey = activeWeek?.weekKey || '';

  const clientWeekBookingCounts = useMemo(() => {
    const map = new Map<string, { confirmed: number; pending: number }>();
    if (!weekKey) return map;
    bookings.forEach((b) => {
      if (b.weekKey !== weekKey || b.status === 'CANCELLED') return;
      const cur = map.get(b.clientId) || { confirmed: 0, pending: 0 };
      if (b.status === 'CONFIRMED') cur.confirmed += 1;
      else cur.pending += 1;
      map.set(b.clientId, cur);
    });
    return map;
  }, [bookings, weekKey]);

  const bookedClientsCount = useMemo(
    () =>
      activeClients.filter((c) => {
        const st = clientWeekBookingCounts.get(c.id);
        return (st?.confirmed ?? 0) + (st?.pending ?? 0) > 0;
      }).length,
    [activeClients, clientWeekBookingCounts]
  );
  const unbookedClientsCount = activeClients.length - bookedClientsCount;

  const normalizeSearchText = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  const matchesClientQuery = (c: ClientRecord, rawQuery: string) => {
    const q = normalizeSearchText(rawQuery);
    if (!q) return true;
    const qDigits = rawQuery.replace(/\D/g, '');
    const nameMatch = normalizeSearchText(c.name).includes(q);
    const phoneMatch =
      qDigits.length > 0 && Boolean(c.phone) && c.phone.replace(/\D/g, '').includes(qDigits);
    return nameMatch || phoneMatch;
  };

  const filteredClients = useMemo(() => {
    return activeClients.filter((c) => {
      const st = clientWeekBookingCounts.get(c.id);
      const totalBooked = (st?.confirmed ?? 0) + (st?.pending ?? 0);
      if (bookingStatusFilter === 'BOOKED' && totalBooked === 0) return false;
      if (bookingStatusFilter === 'UNBOOKED' && totalBooked > 0) return false;
      return matchesClientQuery(c, clientQuery);
    });
  }, [activeClients, clientQuery, bookingStatusFilter, clientWeekBookingCounts]);

  const queryMatchesInAllCount = useMemo(() => {
    if (!clientQuery.trim() || bookingStatusFilter === 'ALL') return 0;
    return activeClients.filter((c) => matchesClientQuery(c, clientQuery)).length;
  }, [activeClients, clientQuery, bookingStatusFilter]);

  const effectiveClient = useMemo(() => {
    if (filteredClients.length > 0) {
      return filteredClients.find((c) => c.id === selectedClientId) || filteredClients[0];
    }
    if (!clientQuery.trim() && bookingStatusFilter === 'ALL') {
      return activeClients.find((c) => c.id === selectedClientId) || activeClients[0] || null;
    }
    return null;
  }, [activeClients, filteredClients, selectedClientId, clientQuery, bookingStatusFilter]);

  const weekSessions = useMemo(
    () =>
      weekKey
        ? sessions
            .filter((s) => s.weekKey === weekKey)
            .sort((a, b) => a.startMillis - b.startMillis || a.timeLabel.localeCompare(b.timeLabel))
        : [],
    [sessions, weekKey]
  );

  // Active bookings for the selected student in the currently viewed week
  const studentWeekBookings = useMemo(() => {
    if (!effectiveClient || !weekKey) return [];
    return bookings
      .filter(
        (b) =>
          b.clientId === effectiveClient.id &&
          b.weekKey === weekKey &&
          b.status !== 'CANCELLED'
      )
      .map((booking) => ({
        booking,
        session: sessionMap.get(booking.sessionId) || null,
      }))
      .filter((x): x is { booking: BookingRecord; session: TrainingSessionRecord } => x.session !== null)
      .sort(
        (a, b) =>
          a.session.startMillis - b.session.startMillis ||
          a.session.timeLabel.localeCompare(b.session.timeLabel)
      );
  }, [bookings, effectiveClient, weekKey, sessionMap]);

  const studentBookedBySessionId = useMemo(() => {
    const map = new Map<string, BookingRecord>();
    studentWeekBookings.forEach(({ booking }) => map.set(booking.sessionId, booking));
    return map;
  }, [studentWeekBookings]);

  const confirmedCountInWeek = useMemo(
    () => studentWeekBookings.filter((x) => x.booking.status === 'CONFIRMED').length,
    [studentWeekBookings]
  );

  const sentConfirmVersion = useSentConfirmationsVersion(uid);

  const confirmedPublicSessionsInWeek = useMemo(
    () =>
      studentWeekBookings
        .filter((x) => x.booking.status === 'CONFIRMED' && !isPtOnlyPersonalSession(x.session))
        .map((x) => x.session),
    [studentWeekBookings]
  );

  const confirmedPublicCountInWeek = confirmedPublicSessionsInWeek.length;

  const isWeekConfirmSent = useMemo(
    () =>
      Boolean(
        effectiveClient &&
          weekKey &&
          confirmedPublicSessionsInWeek.length > 0 &&
          isConfirmationSent(
            uid,
            weekKey,
            effectiveClient.id,
            confirmedPublicSessionsInWeek.map((s) => s.id)
          )
      ),
    [uid, weekKey, effectiveClient, confirmedPublicSessionsInWeek, sentConfirmVersion]
  );

  // Current month count of Personal Training sessions given (Studio total + selected client)
  const monthlyPersonalSummary = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    let studioGiven = 0;
    let clientGiven = 0;
    let clientAbsent = 0;
    bookings.forEach((b) => {
      if (b.status !== 'CONFIRMED') return;
      const ses = sessionMap.get(b.sessionId);
      if (!ses || ses.startMillis <= 0) return;
      const dt = new Date(ses.startMillis);
      if (dt.getFullYear() !== y || dt.getMonth() !== m) return;
      const c = clientMap.get(b.clientId);
      const isPersonal = isPtOnlyPersonalSession(ses) || c?.trainingType === 'PERSONALIZADO';
      if (!isPersonal) return;
      if (b.attendanceStatus === 'PRESENT') {
        studioGiven += 1;
        if (effectiveClient && b.clientId === effectiveClient.id) clientGiven += 1;
      } else if (b.attendanceStatus === 'ABSENT') {
        if (effectiveClient && b.clientId === effectiveClient.id) clientAbsent += 1;
      }
    });
    return {
      monthLabel: MONTHS_PT[m],
      studioGiven,
      clientGiven,
      clientAbsent,
    };
  }, [bookings, sessionMap, clientMap, effectiveClient]);

  const handleSetAttendance = async (
    bookingId: string,
    nextStatus: AttendanceStatus,
    clientName: string
  ) => {
    setBusyKey(bookingId);
    try {
      await repo.setBookingAttendance(uid, bookingId, nextStatus);
      onBanner(
        nextStatus === 'PRESENT'
          ? `Presença de ${clientName} confirmada ✓`
          : nextStatus === 'ABSENT'
          ? `Falta de ${clientName} registada.`
          : `Registo de presença de ${clientName} limpo.`
      );
    } finally {
      setBusyKey(null);
    }
  };

  // Per-day metadata for the 7-day strip
  const dayStats = useMemo(() => {
    const now = new Date();
    const mondayMs = activeWeek?.startDateMillis || 0;
    return WEEKDAYS_PT.map(({ day, short, full }) => {
      const date = mondayMs ? new Date(mondayMs + (day - 1) * 86400000) : null;
      const isToday =
        date !== null &&
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth() &&
        date.getDate() === now.getDate();
      const daySessions = weekSessions.filter((s) => s.dayOfWeek === day);
      const studentHasDay = daySessions.some((s) => studentBookedBySessionId.has(s.id));
      return {
        day,
        short,
        full,
        dayNumber: date ? date.getDate() : null,
        monthLabel: date ? MONTHS_PT[date.getMonth()] : '',
        isToday,
        sessions: daySessions,
        studentHasDay,
      };
    });
  }, [activeWeek?.startDateMillis, weekSessions, studentBookedBySessionId]);

  const defaultDay = useMemo(() => {
    const todayEntry = dayStats.find((d) => d.isToday && d.sessions.length > 0);
    if (todayEntry) return todayEntry.day;
    const withSessions = dayStats.find((d) => d.sessions.length > 0);
    return withSessions ? withSessions.day : 1;
  }, [dayStats]);

  const [selectedDay, setSelectedDay] = useState<number>(defaultDay);
  const [swappingTarget, setSwappingTarget] = useState<{
    booking: BookingRecord;
    session: TrainingSessionRecord;
  } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [messageModal, setMessageModal] = useState<PendingMessageModal | null>(null);
  const [copiedMsg, setCopiedMsg] = useState(false);

  // Keep selected day valid when week changes
  useEffect(() => {
    setSelectedDay(defaultDay);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekKey]);

  // Clear swap mode when switching student
  useEffect(() => {
    setSwappingTarget(null);
  }, [effectiveClient?.id]);

  const currentDayInfo = dayStats.find((d) => d.day === selectedDay) || dayStats[0];

  const buildConfirmMessage = (
    client: ClientRecord,
    targetSessions: TrainingSessionRecord[],
    targetWeek: TrainingWeekRecord | null
  ): string => {
    return buildMessageFromTemplate(templates, 'CONFIRMACAO', settings.siteBaseUrl, {
      clientName: client.name,
      sessions: targetSessions,
      week: targetWeek,
      ptUid: uid,
      studentPortalCode: settings.studentPortalCode,
    });
  };

  const buildSwapMessage = (
    client: ClientRecord,
    oldSession: TrainingSessionRecord,
    newSession: TrainingSessionRecord,
    updatedWeekSessions: TrainingSessionRecord[],
    targetWeek: TrainingWeekRecord | null
  ): string => {
    const oldEnd = computeEndTime(oldSession.timeLabel, oldSession.durationMinutes);
    const newEnd = computeEndTime(newSession.timeLabel, newSession.durationMinutes);
    const oldStr = `${oldSession.dateLabel} às ${oldSession.timeLabel.replace(':', 'h')}${oldEnd ? `–${oldEnd.replace(':', 'h')}` : ''}`;
    const newStr = `${newSession.dateLabel} às ${newSession.timeLabel.replace(':', 'h')}${newEnd ? `–${newEnd.replace(':', 'h')}` : ''}`;

    const base = buildMessageFromTemplate(templates, 'ALTERACAO', settings.siteBaseUrl, {
      clientName: client.name,
      sessions: updatedWeekSessions.length > 0 ? updatedWeekSessions : [newSession],
      week: targetWeek,
      ptUid: uid,
      studentPortalCode: settings.studentPortalCode,
    });
    return `${base}\n\n🔄 Troca efetuada:\n• Antes: ${oldStr}\n• Novo horário: ${newStr}`;
  };

  const shouldPromptMessage = (client: ClientRecord) =>
    askMessageOnAction && Boolean(client.phone && client.phone.trim().length > 0);

  const handleBookForStudent = async (session: TrainingSessionRecord) => {
    if (!effectiveClient) return;
    setBusyKey(session.id);
    try {
      await repo.addManualBooking(uid, session.id, session.weekKey, effectiveClient.id);
      onBanner(`Treino marcado para ${effectiveClient.name} (${session.dateLabel} · ${session.timeLabel}) ✓`);
      if (shouldPromptMessage(effectiveClient) && !isPtOnlyPersonalSession(session)) {
        const targetWeek = weekMap.get(session.weekKey) || activeWeek;
        const singleMsg = buildConfirmMessage(effectiveClient, [session], targetWeek);

        const allWeekConfirmed = [
          ...studentWeekBookings
            .filter(
              (x) =>
                x.booking.status === 'CONFIRMED' &&
                x.session.id !== session.id &&
                !isPtOnlyPersonalSession(x.session)
            )
            .map((x) => x.session),
          session,
        ].sort((a, b) => a.startMillis - b.startMillis || a.timeLabel.localeCompare(b.timeLabel));
        const weekSummary =
          allWeekConfirmed.length > 1
            ? buildConfirmMessage(effectiveClient, allWeekConfirmed, targetWeek)
            : undefined;

        setMessageModal({
          title: 'Treino marcado · Enviar mensagem',
          subtitle: `${effectiveClient.name} · ${session.dateLabel} às ${session.timeLabel}`,
          client: effectiveClient,
          message: singleMsg,
          weekSummaryMessage: weekSummary,
          markSentWeekKey: session.weekKey,
          markSentSessionIds: allWeekConfirmed.map((s) => s.id),
        });
      }
    } catch (e) {
      onBanner((e as Error).message || 'Erro ao marcar treino.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmPendingBooking = async (booking: BookingRecord, session: TrainingSessionRecord) => {
    if (!effectiveClient) return;
    setBusyKey(booking.id);
    try {
      await repo.confirmClientBookings(uid, [booking], sessionMap);
      onBanner(`Horário de ${effectiveClient.name} confirmado ✓`);
      if (shouldPromptMessage(effectiveClient) && !isPtOnlyPersonalSession(session)) {
        const targetWeek = weekMap.get(session.weekKey) || activeWeek;
        const msg = buildConfirmMessage(effectiveClient, [session], targetWeek);
        const nextConfirmedIds = Array.from(
          new Set([
            ...confirmedPublicSessionsInWeek.map((s) => s.id),
            session.id,
          ])
        );
        setMessageModal({
          title: 'Marcação confirmada · Enviar mensagem',
          subtitle: `${effectiveClient.name} · ${session.dateLabel} às ${session.timeLabel}`,
          client: effectiveClient,
          message: msg,
          markSentWeekKey: session.weekKey,
          markSentSessionIds: nextConfirmedIds,
        });
      }
    } catch (e) {
      onBanner((e as Error).message || 'Erro ao confirmar marcação.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSwapToSession = async (newSession: TrainingSessionRecord) => {
    if (!effectiveClient || !swappingTarget) return;
    setBusyKey(newSession.id);
    try {
      const { booking: oldBooking, session: oldSession } = swappingTarget;
      await repo.swapBookingToSession(uid, oldBooking, newSession);

      setSwappingTarget(null);
      onBanner(
        `Horário de ${effectiveClient.name} trocado para ${newSession.dateLabel} às ${newSession.timeLabel} ✓`
      );
      if (shouldPromptMessage(effectiveClient) && !isPtOnlyPersonalSession(newSession) && !isPtOnlyPersonalSession(oldSession)) {
        const targetWeek = weekMap.get(newSession.weekKey) || activeWeek;
        const updatedWeekConfirmed = bookings
          .filter(
            (b) =>
              b.clientId === effectiveClient.id &&
              b.weekKey === newSession.weekKey &&
              b.status === 'CONFIRMED' &&
              b.id !== oldBooking.id
          )
          .map((b) => sessionMap.get(b.sessionId))
          .filter((s): s is TrainingSessionRecord => Boolean(s));

        const merged = [
          ...updatedWeekConfirmed.filter((s) => s.id !== newSession.id),
          newSession,
        ].sort((a, b) => a.startMillis - b.startMillis || a.timeLabel.localeCompare(b.timeLabel));

        const swapMsg = buildSwapMessage(effectiveClient, oldSession, newSession, [newSession], targetWeek);
        const weekSummary =
          merged.length > 1
            ? buildSwapMessage(effectiveClient, oldSession, newSession, merged, targetWeek)
            : undefined;

        setMessageModal({
          title: 'Horário trocado · Enviar mensagem',
          subtitle: `${effectiveClient.name} · Novo: ${newSession.dateLabel} às ${newSession.timeLabel}`,
          client: effectiveClient,
          message: swapMsg,
          weekSummaryMessage: weekSummary,
          markSentWeekKey: newSession.weekKey,
          markSentSessionIds: merged.filter((s) => !isPtOnlyPersonalSession(s)).map((s) => s.id),
        });
      }
    } catch (e) {
      onBanner((e as Error).message || 'Erro ao trocar horário.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemoveBooking = async (booking: BookingRecord, session: TrainingSessionRecord) => {
    if (!effectiveClient) return;
    setBusyKey(booking.id);
    try {
      await repo.removeBooking(uid, booking.id, {
        booking,
        session,
      });
      if (swappingTarget?.booking.id === booking.id) {
        setSwappingTarget(null);
      }
      onBanner(`Treino de ${effectiveClient.name} desmarcado.`);
      if (shouldPromptMessage(effectiveClient)) {
        const firstName = effectiveClient.name.trim().split(/\s+/)[0] || effectiveClient.name;
        const cancelMsg = `Olá ${firstName}, o teu treino de ${session.dateLabel} às ${session.timeLabel.replace(':', 'h')} foi desmarcado. Diz-me quando preferes reagendar! 💪 New Shape`;
        setMessageModal({
          title: 'Treino desmarcado · Avisar aluno',
          subtitle: `${effectiveClient.name} · ${session.dateLabel} às ${session.timeLabel}`,
          client: effectiveClient,
          message: cancelMsg,
        });
      }
    } catch (e) {
      onBanner((e as Error).message || 'Erro ao desmarcar treino.');
    } finally {
      setBusyKey(null);
    }
  };

  if (activeClients.length === 0) {
    return (
      <EmptyState
        icon={<UserCheck className="h-6 w-6" />}
        title="Sem alunos ativos"
        subtitle="Adiciona alunos na aba Alunos para poderes marcar ou trocar treinos por eles."
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Step 1: Select Student */}
      <BrandCard>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#FACC15]">
              Marcar ou Trocar Treino pelo Aluno
            </p>
            <p className="text-xs text-[#A1A1AA]">
              Escolhe o aluno, vê se já tem treinos marcados e marca/troca horários (mensagem opcional).
            </p>
          </div>
          {effectiveClient && (
            <StatusPill
              tone={
                normalizeTrainingType(effectiveClient.trainingType) === 'PERSONALIZADO'
                  ? 'gold'
                  : normalizeTrainingType(effectiveClient.trainingType) === 'OUTROS'
                  ? 'neutral'
                  : 'green'
              }
            >
              {trainingTypeShortLabel(effectiveClient.trainingType)}
            </StatusPill>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'ALL' as const, label: `Todos (${activeClients.length})` },
                { id: 'BOOKED' as const, label: `Já marcados (${bookedClientsCount})` },
                { id: 'UNBOOKED' as const, label: `Por marcar (${unbookedClientsCount})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBookingStatusFilter(opt.id)}
                className={`rounded-xl border px-2.5 py-1 text-xs font-bold transition ${
                  bookingStatusFilter === opt.id
                    ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                    : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#A1A1AA]">
            <input
              type="checkbox"
              checked={askMessageOnAction}
              onChange={(e) => setAskMessageOnAction(e.target.checked)}
              className="h-4 w-4 accent-[#EAB308]"
            />
            Pedir envio de mensagem ao marcar
          </label>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div>
            <FieldLabel>Pesquisar Aluno</FieldLabel>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
              <Input
                value={clientQuery}
                onChange={(e) => setClientQuery(e.target.value)}
                placeholder="Nome ou telemóvel..."
                className="pl-9 pr-9"
                data-testid="pt_training_marcacoes_search"
              />
              {clientQuery && (
                <button
                  type="button"
                  onClick={() => setClientQuery('')}
                  aria-label="Limpar pesquisa"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#A1A1AA] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {clientQuery.trim().length > 0 && (
              <div
                className="mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-[#323238] bg-[#161619] p-1 space-y-1"
                role="listbox"
                aria-label="Sugestões de alunos"
              >
                {filteredClients.length === 0 ? (
                  <p className="px-2.5 py-2 text-xs text-[#A1A1AA]">
                    Nenhum aluno encontrado para "{clientQuery.trim()}".
                  </p>
                ) : (
                  filteredClients.slice(0, 8).map((c) => {
                    const st = clientWeekBookingCounts.get(c.id);
                    const conf = st?.confirmed ?? 0;
                    const pend = st?.pending ?? 0;
                    const isSelected = c.id === effectiveClient?.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          onSelectClient(c.id);
                          setClientQuery('');
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                          isSelected
                            ? 'bg-[#3D3314] text-[#FACC15]'
                            : 'text-[#F4F4F5] hover:bg-[#242429]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-bold">{c.name}</p>
                          {c.phone && <p className="text-[11px] text-[#A1A1AA]">{formatPhoneDisplay(c.phone)}</p>}
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            conf > 0
                              ? 'bg-[#143521] text-[#4ADE80]'
                              : pend > 0
                              ? 'bg-[#3D3314] text-[#FACC15]'
                              : 'bg-[#242429] text-[#A1A1AA]'
                          }`}
                        >
                          {conf > 0 ? `✓ ${conf} marcado${conf > 1 ? 's' : ''}` : pend > 0 ? `${pend} pendente${pend > 1 ? 's' : ''}` : 'Por marcar'}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          <div>
            <FieldLabel>Aluno Selecionado ({filteredClients.length})</FieldLabel>
            <select
              value={effectiveClient?.id || ''}
              onChange={(e) => onSelectClient(e.target.value)}
              className="w-full rounded-xl border border-[#323238] bg-[#242429] px-3.5 py-2.5 text-sm font-semibold text-[#F4F4F5] outline-none focus:border-[#EAB308]"
            >
              {filteredClients.length === 0 ? (
                <option value="">Nenhum aluno encontrado</option>
              ) : (
                filteredClients.map((c) => {
                  const st = clientWeekBookingCounts.get(c.id);
                  const conf = st?.confirmed ?? 0;
                  const pend = st?.pending ?? 0;
                  const statusStr =
                    conf > 0
                      ? `✓ ${conf} marcado${conf > 1 ? 's' : ''}`
                      : pend > 0
                      ? `${pend} por confirmar`
                      : 'Por marcar';
                  return (
                    <option key={c.id} value={c.id}>
                      {c.name} · {statusStr}
                      {!c.phone ? ' (sem tel.)' : ''}
                    </option>
                  );
                })
              )}
            </select>
          </div>
        </div>

        {clientQuery.trim().length > 0 && (
          <div className="mt-2.5">
            {filteredClients.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {filteredClients.slice(0, 8).map((c) => {
                  const isSelected = effectiveClient?.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onSelectClient(c.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-bold transition ${
                        isSelected
                          ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                          : 'border-[#323238] bg-[#242429] text-[#F4F4F5] hover:border-[#EAB308]/60'
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
                {filteredClients.length > 8 && (
                  <span className="self-center text-[11px] text-[#A1A1AA]">
                    +{filteredClients.length - 8} mais no seletor
                  </span>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#323238] bg-[#1A1A1E] px-3 py-2 text-xs text-[#A1A1AA]">
                <span>
                  Nenhum aluno encontrado para &ldquo;{clientQuery.trim()}&rdquo;
                  {bookingStatusFilter !== 'ALL' && queryMatchesInAllCount > 0
                    ? ` neste filtro (${queryMatchesInAllCount} em Todos)`
                    : '.'}
                </span>
                <div className="flex items-center gap-2">
                  {bookingStatusFilter !== 'ALL' && queryMatchesInAllCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setBookingStatusFilter('ALL')}
                      className="font-bold text-[#FACC15] hover:underline"
                    >
                      Ver em Todos
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setClientQuery('')}
                    className="font-bold text-[#E4E4E7] hover:underline"
                  >
                    Limpar pesquisa
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {effectiveClient && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#323238] bg-[#242429]/70 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#F4F4F5]">{effectiveClient.name}</p>
              <p className="text-xs text-[#A1A1AA]">
                {effectiveClient.phone ? formatPhoneDisplay(effectiveClient.phone) : 'Sem telemóvel (marcação direta sem mensagem)'}
                {effectiveClient.weeklySessionLimit && effectiveClient.weeklySessionLimit > 0
                  ? ` · Pacote ${effectiveClient.weeklySessionLimit}×/semana`
                  : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusPill tone={confirmedCountInWeek > 0 ? 'green' : 'amber'}>
                {confirmedCountInWeek > 0
                  ? `✓ ${confirmedCountInWeek}${
                      effectiveClient.weeklySessionLimit && effectiveClient.weeklySessionLimit > 0
                        ? `/${effectiveClient.weeklySessionLimit}`
                        : ''
                    } marcado${confirmedCountInWeek > 1 ? 's' : ''}`
                  : 'Sem treinos marcados'}
              </StatusPill>
              {(monthlyPersonalSummary.clientGiven > 0 ||
                effectiveClient.trainingType === 'PERSONALIZADO') && (
                <StatusPill tone="gold">
                  Personalizados ({monthlyPersonalSummary.monthLabel}):{' '}
                  {monthlyPersonalSummary.clientGiven}✓
                  {monthlyPersonalSummary.clientAbsent > 0
                    ? ` · ${monthlyPersonalSummary.clientAbsent}✕`
                    : ''}
                </StatusPill>
              )}
            </div>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#323238] pt-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#A1A1AA]">
            <StatusPill tone="gold">
              Personalizados dados ({monthlyPersonalSummary.monthLabel}):{' '}
              {monthlyPersonalSummary.studioGiven}
            </StatusPill>
          </div>
          <GoldButton onClick={() => setShowPrivateModal(true)}>
            <EyeOff className="h-4 w-4" />
            + Personalizado (Oculto)
          </GoldButton>
        </div>
      </BrandCard>

      {/* Week Navigation + Current Bookings of this Student */}
      <BrandCard highlight={Boolean(swappingTarget)}>
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onShiftWeek(-1)}
            aria-label="Semana anterior"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#323238] bg-[#242429] text-[#F4F4F5] hover:border-[#EAB308]"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="text-center">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
              Semana
            </p>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <p className="text-sm font-extrabold text-[#F4F4F5]">
                {activeWeek ? activeWeek.label : 'Sem semana criada'}
              </p>
              {isWeekContainingDate(activeWeek) ? (
                <StatusPill tone="gold">Semana atual</StatusPill>
              ) : (
                <button
                  type="button"
                  onClick={() => onShiftWeek(0)}
                  className="rounded-full border border-[#EAB308]/50 bg-[#3D3314]/70 px-2 py-0.5 text-[10px] font-bold text-[#FACC15] hover:border-[#EAB308]"
                >
                  Semana atual
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onShiftWeek(1)}
            aria-label="Semana seguinte"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#323238] bg-[#242429] text-[#F4F4F5] hover:border-[#EAB308]"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        {/* Active Swap Banner */}
        {swappingTarget && effectiveClient && (
          <div className="mt-3 rounded-xl border border-[#EAB308] bg-[#3D3314]/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#FACC15]">
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  Modo Troca Ativo · {effectiveClient.name}
                </p>
                <p className="mt-0.5 text-xs text-[#F4F4F5]">
                  A trocar{' '}
                  <strong>
                    {swappingTarget.session.dateLabel} às {swappingTarget.session.timeLabel}
                  </strong>
                  . Escolhe abaixo o novo dia e horário (nesta ou noutra semana).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSwappingTarget(null)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#EAB308]/50 bg-[#1B1B1E] px-2.5 py-1.5 text-xs font-bold text-[#FACC15] hover:bg-[#242429]"
              >
                <X className="h-3.5 w-3.5" />
                Cancelar troca
              </button>
            </div>
          </div>
        )}

        {/* Current Bookings for the selected student in this week */}
        {effectiveClient && (
          <div className="mt-3 border-t border-[#323238] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#F4F4F5]">
                Horários de {effectiveClient.name.split(' ')[0]} nesta semana (
                {studentWeekBookings.length})
              </p>
              {confirmedPublicCountInWeek > 0 && !isWeekConfirmSent && (
                <button
                  type="button"
                  onClick={() => {
                    const msg = buildConfirmMessage(effectiveClient, confirmedPublicSessionsInWeek, activeWeek);
                    setMessageModal({
                      title: 'Enviar confirmação da semana',
                      subtitle: `${effectiveClient.name} · ${confirmedPublicSessionsInWeek.length} treino(s) confirmado(s)`,
                      client: effectiveClient,
                      message: msg,
                      markSentWeekKey: weekKey,
                      markSentSessionIds: confirmedPublicSessionsInWeek.map((s) => s.id),
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#EAB308] px-2.5 py-1.5 text-xs font-bold text-[#121214] hover:bg-[#FACC15]"
                >
                  <Send className="h-3.5 w-3.5" />
                  Enviar mensagem ({confirmedPublicCountInWeek})
                </button>
              )}
            </div>

            {studentWeekBookings.length === 0 ? (
              <p className="mt-2 text-xs text-[#A1A1AA]">
                Ainda sem treinos marcados nesta semana. Escolhe um dia e horário abaixo para marcar.
              </p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {studentWeekBookings.map(({ booking, session }) => {
                  const isSwappingThis = swappingTarget?.booking.id === booking.id;
                  const endTime = computeEndTime(session.timeLabel, session.durationMinutes);
                  const isConfirmed = booking.status === 'CONFIRMED';
                  const isPastSession = session.startMillis > 0 && session.startMillis <= Date.now();
                  const isPresent = booking.attendanceStatus === 'PRESENT';
                  const isAbsent = booking.attendanceStatus === 'ABSENT';
                  return (
                    <div
                      key={booking.id}
                      className={`rounded-xl border p-2.5 transition space-y-2 ${
                        isSwappingThis
                          ? 'border-[#EAB308] bg-[#3D3314]/50'
                          : isPresent
                          ? 'border-[#22C55E]/55 bg-[#143524]/35'
                          : isAbsent
                          ? 'border-[#EF4444]/55 bg-[#3B1518]/30'
                          : isConfirmed
                          ? 'border-[#22C55E]/40 bg-[#143524]/25'
                          : isPastSession
                          ? 'border-[#323238] bg-[#1B1B1E]'
                          : 'border-[#F59E0B]/40 bg-[#3F2A10]/30'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-[#F4F4F5]">
                              {session.dateLabel}
                            </span>
                            {isPtOnlyPersonalSession(session) && (
                              <StatusPill tone="gold">Personalizado · Oculto</StatusPill>
                            )}
                            <StatusPill tone={isConfirmed ? 'green' : isPastSession ? 'neutral' : 'amber'}>
                              {isConfirmed ? 'Confirmado ✓' : isPastSession ? 'Expirado' : 'Por confirmar'}
                            </StatusPill>
                          </div>
                          <p className="mt-0.5 text-xs font-semibold text-[#FACC15]">
                            {session.timeLabel}
                            {endTime ? ` – ${endTime}` : ''} · {session.durationMinutes} min
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {!isConfirmed && !isPastSession && (
                            <button
                              type="button"
                              disabled={busyKey === booking.id}
                              onClick={() => handleConfirmPendingBooking(booking, session)}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#22C55E] px-2.5 py-1 text-xs font-bold text-[#0B1F14] hover:brightness-110 disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Confirmar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setSwappingTarget(isSwappingThis ? null : { booking, session })
                            }
                            className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                              isSwappingThis
                                ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                                : 'border-[#EAB308]/60 bg-[#1B1B1E] text-[#FACC15] hover:bg-[#3D3314]'
                            }`}
                          >
                            <ArrowLeftRight className="h-3.5 w-3.5" />
                            {isSwappingThis ? 'A trocar...' : 'Trocar horário'}
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === booking.id}
                            onClick={async () => {
                              if (isPtOnlyPersonalSession(session)) {
                                setBusyKey(booking.id);
                                try {
                                  await repo.removeBooking(uid, booking.id, {
                                    booking,
                                    session,
                                  });
                                  if (isSwappingThis) setSwappingTarget(null);
                                  onBanner(`Treino personalizado desmarcado para ${effectiveClient.name}.`);
                                } finally {
                                  setBusyKey(null);
                                }
                              } else {
                                await handleRemoveBooking(booking, session);
                              }
                            }}
                            aria-label="Desmarcar treino"
                            className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-[#EF4444]/40 bg-[#3B1518]/60 px-2.5 py-1 text-xs font-bold text-[#EF4444] hover:bg-[#3B1518] disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {isConfirmed && (
                        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#323238]/60">
                          <button
                            type="button"
                            disabled={busyKey === booking.id}
                            onClick={() =>
                              handleSetAttendance(
                                booking.id,
                                isPresent ? '' : 'PRESENT',
                                effectiveClient.name
                              )
                            }
                            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border text-xs font-extrabold transition disabled:opacity-40 ${
                              isPresent
                                ? 'border-[#22C55E] bg-[#22C55E] text-[#121214]'
                                : 'border-[#323238] bg-[#1B1B1E] text-[#D4D4D8] hover:border-[#22C55E] hover:text-[#86EFAC]'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                            {isPresent ? 'Veio ✓' : 'Presença'}
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === booking.id}
                            onClick={() =>
                              handleSetAttendance(
                                booking.id,
                                isAbsent ? '' : 'ABSENT',
                                effectiveClient.name
                              )
                            }
                            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border text-xs font-extrabold transition disabled:opacity-40 ${
                              isAbsent
                                ? 'border-[#EF4444] bg-[#EF4444] text-white'
                                : 'border-[#323238] bg-[#1B1B1E] text-[#A1A1AA] hover:border-[#EF4444] hover:text-[#FCA5A5]'
                            }`}
                          >
                            <X className="h-3.5 w-3.5" />
                            {isAbsent ? 'Faltou ✕' : 'Falta'}
                          </button>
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

      {/* Step 2: Day-by-Day, Hour-by-Hour Picker */}
      {weekSessions.length === 0 ? (
        <EmptyState
          icon={<Calendar className="h-6 w-6" />}
          title="Sem horários nesta semana"
          subtitle="Cria os horários desta semana em Início → Semanas ou muda para outra semana acima."
        />
      ) : (
        <div className="space-y-3">
          {/* 7-day strip */}
          <div className="grid grid-cols-7 gap-1.5">
            {dayStats.map((d) => {
              const isSelected = d.day === selectedDay;
              return (
                <button
                  key={d.day}
                  type="button"
                  onClick={() => setSelectedDay(d.day)}
                  className={`flex flex-col items-center justify-center rounded-xl border px-1 py-2 transition ${
                    isSelected
                      ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                      : d.sessions.length > 0
                      ? 'border-[#323238] bg-[#1B1B1E] text-[#F4F4F5] hover:border-[#EAB308]/60'
                      : 'border-[#27272A] bg-[#141416] text-[#71717A]'
                  }`}
                >
                  <span className="text-[10px] font-bold uppercase">{d.short}</span>
                  {d.dayNumber !== null && (
                    <span className="mt-0.5 text-sm font-extrabold">{d.dayNumber}</span>
                  )}
                  <div className="mt-1 flex items-center gap-1">
                    {d.studentHasDay && (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSelected ? 'bg-[#121214]' : 'bg-[#22C55E]'
                        }`}
                      />
                    )}
                    <span
                      className={`text-[9px] font-bold ${
                        isSelected
                          ? 'text-[#121214]/80'
                          : d.sessions.length > 0
                          ? 'text-[#A1A1AA]'
                          : 'text-[#52525B]'
                      }`}
                    >
                      {d.sessions.length}h
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Day Header */}
          <div className="flex items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={() => setSelectedDay((prev) => (prev <= 1 ? 7 : prev - 1))}
              aria-label="Dia anterior"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#323238] bg-[#1B1B1E] text-[#F4F4F5] hover:border-[#EAB308]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="text-center">
              <p className="text-sm font-extrabold text-[#F4F4F5]">
                {currentDayInfo.full}
                {currentDayInfo.dayNumber !== null
                  ? `, ${currentDayInfo.dayNumber} ${currentDayInfo.monthLabel}`
                  : ''}
              </p>
              <p className="text-xs text-[#A1A1AA]">
                {currentDayInfo.sessions.length} horário(s) disponível(is)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDay((prev) => (prev >= 7 ? 1 : prev + 1))}
              aria-label="Dia seguinte"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#323238] bg-[#1B1B1E] text-[#F4F4F5] hover:border-[#EAB308]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Hour-by-hour slots */}
          {currentDayInfo.sessions.length === 0 ? (
            <BrandCard>
              <p className="py-4 text-center text-xs text-[#A1A1AA]">
                Sem horários neste dia. Seleciona outro dia da semana acima.
              </p>
            </BrandCard>
          ) : (
            <div className="space-y-2.5">
              {currentDayInfo.sessions.map((session) => {
                const confirmedInSlot = bookings.filter(
                  (b) => b.sessionId === session.id && b.status === 'CONFIRMED'
                ).length;
                const isFull = confirmedInSlot >= session.capacity;
                const existingBooking = studentBookedBySessionId.get(session.id);
                const isOriginalSwapSlot = swappingTarget?.session.id === session.id;
                const endTime = computeEndTime(session.timeLabel, session.durationMinutes);
                const isBusy = busyKey === session.id || busyKey === existingBooking?.id;

                return (
                  <BrandCard
                    key={session.id}
                    highlight={Boolean(existingBooking) || isOriginalSwapSlot}
                  >
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="flex shrink-0 flex-col items-center justify-center rounded-xl border border-[#323238] bg-[#242429] px-3 py-2 text-center min-w-[78px]">
                          <span className="text-base font-extrabold text-[#FACC15]">
                            {session.timeLabel}
                          </span>
                          {endTime && (
                            <span className="text-[10px] font-semibold text-[#A1A1AA]">
                              até {endTime}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isPtOnlyPersonalSession(session) && (
                              <StatusPill tone="gold">Personalizado · Oculto</StatusPill>
                            )}
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-[#F4F4F5]">
                              <Clock className="h-3.5 w-3.5 text-[#A1A1AA]" />
                              {session.durationMinutes} min
                            </span>
                            <StatusPill tone={isFull ? 'red' : 'neutral'}>
                              {confirmedInSlot}/{session.capacity} confirmados
                            </StatusPill>
                          </div>
                          {session.note && (
                            <p className="mt-1 text-xs text-[#FACC15]">{session.note}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
                        {swappingTarget ? (
                          isOriginalSwapSlot ? (
                            <StatusPill tone="gold">Horário atual</StatusPill>
                          ) : existingBooking ? (
                            <StatusPill tone="green">Já marcado ✓</StatusPill>
                          ) : (
                            <GoldButton
                              disabled={isBusy}
                              onClick={() => handleSwapToSession(session)}
                            >
                              <ArrowLeftRight className="h-4 w-4" />
                              {isBusy ? 'A trocar...' : 'Trocar para aqui'}
                            </GoldButton>
                          )
                        ) : existingBooking ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {(() => {
                              const isPastSlot = session.startMillis > 0 && session.startMillis <= Date.now();
                              const isConf = existingBooking.status === 'CONFIRMED';
                              return (
                                <StatusPill
                                  tone={isConf ? 'green' : isPastSlot ? 'neutral' : 'amber'}
                                >
                                  {isConf ? 'Marcado ✓' : isPastSlot ? 'Expirado' : 'Por confirmar'}
                                </StatusPill>
                              );
                            })()}
                            <button
                              type="button"
                              onClick={() =>
                                setSwappingTarget({ booking: existingBooking, session })
                              }
                              className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-[#EAB308]/60 bg-[#242429] px-3 py-1.5 text-xs font-bold text-[#FACC15] hover:bg-[#3D3314]"
                            >
                              <ArrowLeftRight className="h-3.5 w-3.5" />
                              Trocar
                            </button>
                          </div>
                        ) : (
                          <GoldButton
                            disabled={isBusy}
                            onClick={() => handleBookForStudent(session)}
                          >
                            <Plus className="h-4 w-4" />
                            {isBusy
                              ? 'A marcar...'
                              : isFull
                              ? 'Marcar (extra)'
                              : 'Marcar treino'}
                          </GoldButton>
                        )}
                      </div>
                    </div>
                  </BrandCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Send Message Modal */}
      {messageModal && (
        <Modal
          open
          title={messageModal.title}
          subtitle={messageModal.subtitle}
          onClose={() => {
            setMessageModal(null);
            setCopiedMsg(false);
          }}
        >
          <div className="space-y-3">
            {messageModal.weekSummaryMessage && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setMessageModal((prev) =>
                      prev && prev.weekSummaryMessage
                        ? {
                            ...prev,
                            message: prev.weekSummaryMessage,
                            weekSummaryMessage: prev.message,
                          }
                        : prev
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#EAB308]/60 bg-[#3D3314]/50 px-3 py-1.5 text-xs font-bold text-[#FACC15] hover:bg-[#3D3314]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Alternar: só este treino / semana completa
                </button>
              </div>
            )}

            <div>
              <FieldLabel>Mensagem para {messageModal.client.name}</FieldLabel>
              <Textarea
                rows={5}
                value={messageModal.message}
                onChange={(e) =>
                  setMessageModal((prev) => (prev ? { ...prev, message: e.target.value } : null))
                }
              />
            </div>

            <div className="space-y-2 pt-1">
              <GoldButton
                fullWidth
                onClick={() => {
                  if (messageModal.markSentWeekKey && messageModal.markSentSessionIds?.length) {
                    markConfirmationSent(
                      uid,
                      messageModal.markSentWeekKey,
                      messageModal.client.id,
                      messageModal.markSentSessionIds
                    );
                  }
                  onOpenWhatsApp(messageModal.client.phone || null, messageModal.message);
                  onBanner(`WhatsApp aberto para ${messageModal.client.name}.`);
                  setMessageModal(null);
                  setCopiedMsg(false);
                }}
              >
                <Send className="h-4 w-4" />
                Enviar pelo WhatsApp
              </GoldButton>

              <SecondaryButton
                fullWidth
                onClick={() => {
                  if (navigator.clipboard) {
                    navigator.clipboard.writeText(messageModal.message).catch(() => {});
                  }
                  setCopiedMsg(true);
                  onBanner('Mensagem copiada.');
                }}
              >
                <Copy className="h-4 w-4" />
                {copiedMsg ? 'Copiada ✓' : 'Copiar'}
              </SecondaryButton>

              <button
                type="button"
                onClick={() => {
                  setMessageModal(null);
                  setCopiedMsg(false);
                }}
                className="w-full rounded-xl border border-[#323238] bg-transparent py-2 text-xs font-semibold text-[#A1A1AA] transition hover:bg-[#242429] hover:text-white"
              >
                Concluir sem enviar mensagem
              </button>
            </div>
          </div>
        </Modal>
      )}
      <PrivatePersonalSessionModal
        open={showPrivateModal}
        clients={clients}
        initialClientId={effectiveClient?.id}
        initialDateMs={
          activeWeek?.startDateMillis
            ? activeWeek.startDateMillis + (selectedDay - 1) * 86_400_000
            : Date.now()
        }
        onClose={() => setShowPrivateModal(false)}
        onSubmit={async (payload) => {
          await repo.createPrivatePersonalSessionAndBooking(uid, payload);
          onBanner(
            `Treino personalizado (oculto) marcado para ${payload.clientName} ✓`
          );
        }}
      />
    </div>
  );
};
