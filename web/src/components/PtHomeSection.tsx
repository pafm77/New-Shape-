import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { trainerAccounts } from '../services/studentAccountRuntime';
import { StudentAccountLinks } from './StudentAccountLinks';
import { StudentTransitionPanel } from './StudentTransitionPanel';
import { scrollPageToTop } from './ScrollToTopButton';
import {
  AlertTriangle,
  Award,
  Bell,
  Cake,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Dumbbell,
  Edit3,
  EyeOff,
  Hourglass,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  Share2,
  ShieldCheck,
  Trash2,
  Calendar,
  CheckCheck,
  Clock,
  Link2,
  Users,
  X,
} from 'lucide-react';
import {
  AttendanceStatus,
  BookingRecord,
  BookingWithSession,
  ClientRecord,
  FidelizacaoRecord,
  MessageTemplateRecord,
  PaymentRecord,
  PendingConfirmationCard,
  PtNotificationRecord,
  StudioSettingsRecord,
  TrainingSessionRecord,
  TrainingWeekRecord,
  WaitlistEntryRecord,
  WeekResponseRecord,
  getWeekDayWorkoutType,
  isPtOnlyPersonalSession,
  normalizeTrainingType,
  trainingTypeShortLabel,
  shouldBePtPrivatePersonal,
} from '../types/studio';
import { DayWorkoutTypesModal } from './DayWorkoutTypesModal';
import { markConfirmationSent } from '../services/sentConfirmationsStore';
import { computePtDashboardSnapshot } from '../services/ptDashboardStats';
import {
  buildMessageFromTemplate,
  buildPtPortalLink,
  buildStudentPortalLink,
  buildWaitlistPromotedMessage,
  buildWhatsAppUrl,
  DEFAULT_WEB_BASE_URL,
  FIXED_DAY_OPTIONS,
  formatCutoffLabel,
  formatFixedSlot,
  formatFixedSlotsSummary,
  formatPhoneDisplay,
  formatTimeAgo,
  getEffectiveCutoffMinutes,
  getEffectiveReminderLeadMinutes,
  isWeekContainingDate,
  normalizeFixedSlots,
} from '../data/seedCatalog';
import * as repo from '../services/firestoreRepository';
import {
  dispatchLocalPushNotification,
  formatLeadMinutesLabel,
  getNotificationPermission,
  getPtAlertsPreference,
  requestNotificationPermission,
  savePtAlertsPreference,
} from '../services/notificationService';
import { isIosDevice, isStandalonePwa } from '../services/pwaInstall';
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
import { computeInactiveStudentsCount } from './PtAttendanceSubTab';
import { UpcomingBirthdaysCard } from './StudentEngagementWidgets';

const BusinessSummaryCard = lazy(() =>
  import('./BusinessSummaryCard').then((m) => ({ default: m.BusinessSummaryCard }))
);
const PtMarcacoesView = lazy(() =>
  import('./PtMarcacoesView').then((m) => ({ default: m.PtMarcacoesView }))
);

export type PtHomeSubTab = 'confirm' | 'marcacoes' | 'weeks' | 'responses' | 'messages' | 'settings';

interface PtHomeSectionProps {
  uid: string;
  isSuperAdmin: boolean;
  userEmail?: string | null;
  clients: ClientRecord[];
  weeks: TrainingWeekRecord[];
  activeWeek: TrainingWeekRecord | null;
  sessions: TrainingSessionRecord[];
  bookings: BookingRecord[];
  payments?: PaymentRecord[];
  paymentsLoaded?: boolean;
  onLoadPayments?: () => void;
  fidelizacoes?: FidelizacaoRecord[];
  waitlistEntries: WaitlistEntryRecord[];
  weekResponses: WeekResponseRecord[];
  ptNotifications: PtNotificationRecord[];
  pendingPtCount: number;
  templates: MessageTemplateRecord[];
  settings: StudioSettingsRecord;
  pendingQueue: PendingConfirmationCard[];
  lockedByWhatsApp: boolean;
  requestedSubTab?: { tab: PtHomeSubTab; nonce: number } | null;
  onShiftWeek: (delta: number) => void;
  onWhatsAppOpened: () => void;
  onConfirmCard: (card: PendingConfirmationCard) => Promise<void>;
  onJumpToTeamApprovals: () => void;
  onJumpToFinance?: () => void;
  onJumpToFidelizacoes?: () => void;
  onJumpToAttendance?: () => void;
  onJumpToAssessment?: (clientId: string) => void;
  onBanner: (msg: string) => void;
}

export const PtHomeSection: React.FC<PtHomeSectionProps> = ({
  uid,
  isSuperAdmin,
  userEmail,
  clients,
  activeWeek,
  sessions,
  bookings,
  payments = [],
  paymentsLoaded = true,
  onLoadPayments,
  fidelizacoes = [],
  waitlistEntries,
  weekResponses,
  ptNotifications,
  pendingPtCount,
  templates,
  settings,
  pendingQueue,
  lockedByWhatsApp,
  requestedSubTab,
  onShiftWeek,
  onWhatsAppOpened,
  onConfirmCard,
  onJumpToTeamApprovals,
  onJumpToFinance,
  onJumpToFidelizacoes,
  onJumpToAttendance,
  onJumpToAssessment,
  onBanner,
}) => {
  const [subTab, setSubTab] = useState<PtHomeSubTab>('confirm');

  useEffect(() => {
    if (requestedSubTab) {
      setSubTab(requestedSubTab.tab);
    }
  }, [requestedSubTab]);

  useEffect(() => {
    scrollPageToTop(false);
  }, [subTab]);

  // Display only already-loaded studio records; zero additional Firestore queries.
  const day = new Date();
  const dashboard = useMemo(
    () =>
      computePtDashboardSnapshot({
        clients,
        sessions,
        bookings,
        waitlistEntries,
        ptNotifications,
        fidelizacoes,
        now: day,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clients, sessions, bookings, waitlistEntries, ptNotifications, fidelizacoes, day.toDateString()]
  );
  const todayCount = dashboard.todaySessions.length;

  const openWa = (phone: string | null, message: string, lock: boolean) => {
    const url = buildWhatsAppUrl(phone, message, settings.whatsappWebMode);
    if (lock) onWhatsAppOpened();
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-4">
      <section aria-label="Resumo do painel PT" className="hidden space-y-3 md:block">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <button type="button" onClick={() => setSubTab('marcacoes')} className="min-w-0 rounded-2xl border border-[#323238] bg-[#1B1B1E] p-4 text-left transition hover:border-[#EAB308]">
            <Calendar aria-hidden="true" className="mb-2 h-5 w-5 text-[#FACC15]" />
            <span className="block text-3xl font-extrabold tabular-nums text-[#F4F4F5]">{todayCount}</span>
            <span className="block text-sm font-semibold text-[#F4F4F5]">Sessões de hoje</span>
            <span className="block text-xs text-[#A1A1AA]">
              {dashboard.todayCapacityTotal > 0
                ? `${dashboard.todayBookedTotal}/${dashboard.todayCapacityTotal} vagas ocupadas`
                : 'Na agenda carregada'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('confirm')}
            className={`min-w-0 rounded-2xl border p-4 text-left transition hover:border-[#EAB308] ${
              pendingQueue.length > 0
                ? 'border-[#EAB308]/60 bg-[#252013]'
                : 'border-[#323238] bg-[#1B1B1E]'
            }`}
          >
            <Clock aria-hidden="true" className="mb-2 h-5 w-5 text-[#FACC15]" />
            <span className="block text-3xl font-extrabold tabular-nums text-[#F4F4F5]">{pendingQueue.length}</span>
            <span className="block text-sm font-semibold text-[#F4F4F5]">Por confirmar</span>
            <span className="block text-xs text-[#A1A1AA]">Ver pedidos</span>
          </button>
          <button type="button" onClick={() => setSubTab('marcacoes')} className="min-w-0 rounded-2xl border border-[#323238] bg-[#1B1B1E] p-4 text-left transition hover:border-[#EAB308]">
            <Hourglass aria-hidden="true" className="mb-2 h-5 w-5 text-[#FACC15]" />
            <span className="block text-3xl font-extrabold tabular-nums text-[#F4F4F5]">{dashboard.waitlistCount}</span>
            <span className="block text-sm font-semibold text-[#F4F4F5]">Lista de espera</span>
            <span className="block text-xs text-[#A1A1AA]">Na janela ativa</span>
          </button>
          <div className="min-w-0 rounded-2xl border border-[#323238] bg-[#1B1B1E] p-4">
            <Users aria-hidden="true" className="mb-2 h-5 w-5 text-[#FACC15]" />
            <span className="block text-3xl font-extrabold tabular-nums text-[#F4F4F5]">{dashboard.activeClientsCount}</span>
            <span className="block text-sm font-semibold text-[#F4F4F5]">Alunos ativos</span>
            <span className="block text-xs text-[#A1A1AA]">
              {dashboard.activeClientsWithoutUpcomingCount > 0
                ? `${dashboard.activeClientsWithoutUpcomingCount} sem marcação futura`
                : 'Todos com treino marcado'}
            </span>
          </div>
          <button type="button" onClick={() => setSubTab('confirm')} className="min-w-0 rounded-2xl border border-[#323238] bg-[#1B1B1E] p-4 text-left transition hover:border-[#EAB308]">
            <Bell aria-hidden="true" className="mb-2 h-5 w-5 text-[#FACC15]" />
            <span className="block text-3xl font-extrabold tabular-nums text-[#F4F4F5]">
              {dashboard.unreadNotificationsCount + dashboard.upcomingBirthdays.length}
            </span>
            <span className="block text-sm font-semibold text-[#F4F4F5]">Alertas & novidades</span>
            <span className="block text-xs text-[#A1A1AA]">
              {dashboard.unreadNotificationsCount} aviso(s) · {dashboard.upcomingBirthdays.length} aniv.
            </span>
          </button>
        </div>

        {/* Tablet & Desktop 2-column executive overview strip (zero extra reads) */}
        {subTab === 'confirm' && (
          <div className="hidden gap-3 md:grid md:grid-cols-2">
            <div className="rounded-2xl border border-[#323238] bg-[#1B1B1E] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#F4F4F5]">Agenda de hoje</h3>
                <button
                  type="button"
                  onClick={() => setSubTab('marcacoes')}
                  className="text-xs font-bold text-[#FACC15] hover:underline"
                >
                  Abrir marcações →
                </button>
              </div>
              {dashboard.todaySessions.length === 0 ? (
                <p className="text-xs text-[#A1A1AA]">Sem sessões marcadas para hoje na agenda carregada.</p>
              ) : (
                <div className="space-y-2.5">
                  {dashboard.todaySessions.slice(0, 4).map((ses) => {
                    const occupied = ses.bookedCount ?? bookings.filter((b) => b.sessionId === ses.id && b.status === 'CONFIRMED').length;
                    const cap = Math.max(1, ses.capacity || 1);
                    const pct = Math.min(100, Math.round((occupied / cap) * 100));
                    return (
                      <div key={ses.id} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-semibold text-[#F4F4F5]">
                            <span className="mr-1.5 font-extrabold text-[#FACC15]">{ses.timeLabel.replace(':', 'h')}</span>
                            {ses.note?.trim() || (isPtOnlyPersonalSession(ses) ? 'Personalizado' : 'Sessão')}
                          </span>
                          <span className="shrink-0 tabular-nums font-bold text-[#A1A1AA]">
                            {occupied}/{ses.capacity}
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-[#242429]">
                          <div
                            className="h-full rounded-full bg-[#EAB308] transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[#323238] bg-[#1B1B1E] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#F4F4F5]">Atenção imediata</h3>
                {dashboard.expiringFidelizacoes.length > 0 && (
                  <button
                    type="button"
                    onClick={onJumpToFidelizacoes}
                    className="text-xs font-bold text-[#FACC15] hover:underline"
                  >
                    Ver fidelizações →
                  </button>
                )}
              </div>
              <div className="space-y-2 text-xs">
                {dashboard.recentNotifications.slice(0, 2).map((n) => (
                  <div key={n.id} className="flex items-start gap-2 rounded-xl border border-[#323238] bg-[#242429] px-3 py-2">
                    <Bell className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FACC15]" />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#F4F4F5]">{n.clientName || 'Estúdio'}</p>
                      <p className="line-clamp-1 text-[#A1A1AA]">{n.summary}</p>
                    </div>
                  </div>
                ))}
                {dashboard.upcomingBirthdays.slice(0, 2).map((b) => (
                  <div key={b.clientId} className="flex items-center justify-between gap-2 rounded-xl border border-[#323238] bg-[#242429] px-3 py-2">
                    <span className="flex min-w-0 items-center gap-2 truncate font-semibold text-[#F4F4F5]">
                      <Cake className="h-3.5 w-3.5 shrink-0 text-[#FACC15]" />
                      <span className="truncate">{b.name}</span>
                    </span>
                    <span className="shrink-0 font-bold text-[#FACC15]">
                      {b.daysUntil === 0 ? 'Hoje' : `em ${b.daysUntil}d`} ({b.dayMonth})
                    </span>
                  </div>
                ))}
                {dashboard.expiringFidelizacoes.slice(0, 1).map((f) => (
                  <div key={f.id} className="flex items-center justify-between gap-2 rounded-xl border border-[#EAB308]/40 bg-[#3D3314]/40 px-3 py-2">
                    <span className="flex min-w-0 items-center gap-2 truncate font-semibold text-[#FDE68A]">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#FACC15]" />
                      <span className="truncate">{f.clientName} · {f.durationMonths}m</span>
                    </span>
                    <span className="shrink-0 font-bold text-[#FACC15]">
                      {f.daysUntil === 0 ? 'Termina hoje' : `termina em ${f.daysUntil}d`}
                    </span>
                  </div>
                ))}
                {dashboard.recentNotifications.length === 0 &&
                  dashboard.upcomingBirthdays.length === 0 &&
                  dashboard.expiringFidelizacoes.length === 0 && (
                    <p className="text-xs text-[#A1A1AA]">Sem alertas urgentes, aniversários próximos ou fidelizações a expirar.</p>
                  )}
              </div>
            </div>
          </div>
        )}
      </section>
      {/* Sub-navigation: Por confirmar / Marcações / Semanas / Respostas / Mensagens / Definições */}
      <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-[#323238] bg-[#1B1B1E] p-1.5">
        {[
          {
            id: 'confirm' as const,
            label: pendingQueue.length > 0 ? `Por confirmar (${pendingQueue.length})` : 'Por confirmar',
          },
          { id: 'marcacoes' as const, label: 'Marcações' },
          { id: 'weeks' as const, label: 'Semanas' },
          { id: 'responses' as const, label: 'Respostas' },
          { id: 'messages' as const, label: 'Mensagens' },
          { id: 'settings' as const, label: 'Definições' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`min-h-[40px] flex-1 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold transition ${
              subTab === tab.id
                ? 'bg-[#EAB308] text-[#121214]'
                : 'text-[#A1A1AA] hover:bg-[#242429] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {subTab === 'confirm' && (
        <PorConfirmarView
          uid={uid}
          isSuperAdmin={isSuperAdmin}
          userEmail={userEmail}
          clients={clients}
          activeWeek={activeWeek}
          sessions={sessions}
          bookings={bookings}
          payments={payments}
          paymentsLoaded={paymentsLoaded}
          onLoadPayments={onLoadPayments}
          fidelizacoes={fidelizacoes}
          weekResponses={weekResponses}
          ptNotifications={ptNotifications}
          pendingPtCount={pendingPtCount}
          templates={templates}
          settings={settings}
          pendingQueue={pendingQueue}
          lockedByWhatsApp={lockedByWhatsApp}
          onJumpToResponses={() => setSubTab('responses')}
          onJumpToTeamApprovals={onJumpToTeamApprovals}
          onJumpToFinance={onJumpToFinance}
          onJumpToFidelizacoes={onJumpToFidelizacoes}
          onJumpToAttendance={onJumpToAttendance}
          onJumpToAssessment={onJumpToAssessment}
          onJumpToCurrentWeek={() => onShiftWeek(0)}
          onConfirmCard={onConfirmCard}
          onOpenWhatsApp={(phone, msg) => openWa(phone, msg, true)}
          onBanner={onBanner}
        />
      )}

      {subTab === 'marcacoes' && (
        <Suspense
          fallback={
            <div className="flex items-center justify-center rounded-2xl border border-[#323238] bg-[#1B1B1E] p-8 text-xs text-[#A1A1AA]">
              A carregar marcações…
            </div>
          }
        >
          <PtMarcacoesView
            uid={uid}
            clients={clients}
            activeWeek={activeWeek}
            sessions={sessions}
            bookings={bookings}
            waitlistEntries={waitlistEntries}
            templates={templates}
            settings={settings}
            onShiftWeek={onShiftWeek}
            onOpenWhatsApp={(phone, msg) => openWa(phone, msg, false)}
            onBanner={onBanner}
          />
        </Suspense>
      )}

      {subTab === 'weeks' && (
        <SemanasView
          uid={uid}
          isSuperAdmin={isSuperAdmin}
          clients={clients}
          activeWeek={activeWeek}
          sessions={sessions}
          bookings={bookings}
          waitlistEntries={waitlistEntries}
          weekResponses={weekResponses}
          templates={templates}
          settings={settings}
          onShiftWeek={onShiftWeek}
          onOpenWhatsApp={(phone, msg) => openWa(phone, msg, false)}
          onBanner={onBanner}
        />
      )}

      {subTab === 'responses' && (
        <RespostasView
          uid={uid}
          clients={clients}
          activeWeek={activeWeek}
          bookings={bookings}
          weekResponses={weekResponses}
          templates={templates}
          settings={settings}
          onShiftWeek={onShiftWeek}
          onOpenWhatsApp={(phone, msg) => openWa(phone, msg, true)}
        />
      )}

      {subTab === 'messages' && (
        <MensagensView
          uid={uid}
          activeWeek={activeWeek}
          templates={templates}
          settings={settings}
          onBanner={onBanner}
        />
      )}

      {subTab === 'settings' && (
        <PtSettingsView
          uid={uid}
          settings={settings}
          templates={templates}
          onBanner={onBanner}
        />
      )}
    </div>
  );
};

// ---------------- Por Confirmar ----------------
const PorConfirmarView: React.FC<{
  uid: string;
  isSuperAdmin: boolean;
  userEmail?: string | null;
  clients: ClientRecord[];
  activeWeek: TrainingWeekRecord | null;
  sessions: TrainingSessionRecord[];
  bookings: BookingRecord[];
  payments: PaymentRecord[];
  paymentsLoaded?: boolean;
  onLoadPayments?: () => void;
  fidelizacoes: FidelizacaoRecord[];
  weekResponses: WeekResponseRecord[];
  ptNotifications: PtNotificationRecord[];
  pendingPtCount: number;
  templates: MessageTemplateRecord[];
  settings: StudioSettingsRecord;
  pendingQueue: PendingConfirmationCard[];
  lockedByWhatsApp: boolean;
  onJumpToResponses: () => void;
  onJumpToTeamApprovals: () => void;
  onJumpToFinance?: () => void;
  onJumpToFidelizacoes?: () => void;
  onJumpToAttendance?: () => void;
  onJumpToAssessment?: (clientId: string) => void;
  onJumpToCurrentWeek?: () => void;
  onConfirmCard: (card: PendingConfirmationCard) => Promise<void>;
  onOpenWhatsApp: (phone: string | null, msg: string) => void;
  onBanner: (msg: string) => void;
}> = ({
  uid,
  isSuperAdmin,
  userEmail,
  clients,
  activeWeek,
  sessions,
  bookings,
  payments,
  paymentsLoaded = true,
  onLoadPayments,
  fidelizacoes,
  weekResponses,
  ptNotifications,
  pendingPtCount,
  templates,
  settings,
  pendingQueue,
  lockedByWhatsApp,
  onJumpToResponses,
  onJumpToTeamApprovals,
  onJumpToFinance,
  onJumpToFidelizacoes,
  onJumpToAttendance,
  onJumpToAssessment,
  onJumpToCurrentWeek,
  onConfirmCard,
  onOpenWhatsApp,
  onBanner,
}) => {
  const activeClients = clients.filter((c) => c.active);
  const unreadNotifs = useMemo(
    () => ptNotifications.filter((n) => !n.read),
    [ptNotifications]
  );

  const expiringFidsCount = useMemo(() => {
    const now = Date.now();
    return fidelizacoes.filter((f) => {
      const daysLeft = Math.floor((f.endDateMillis - now) / 86_400_000);
      return daysLeft <= 30;
    }).length;
  }, [fidelizacoes]);

  const inactiveStudentsCount = useMemo(
    () => computeInactiveStudentsCount(clients, sessions, bookings, 7),
    [clients, sessions, bookings]
  );

  const weekBookedIds = useMemo(() => {
    if (!activeWeek) return new Set<string>();
    return new Set(
      bookings
        .filter((b) => b.weekKey === activeWeek.weekKey && b.status !== 'CANCELLED')
        .map((b) => b.clientId)
    );
  }, [bookings, activeWeek]);

  const unavailableIds = useMemo(() => {
    if (!activeWeek) return new Set<string>();
    return new Set(
      weekResponses
        .filter((r) => r.weekKey === activeWeek.weekKey && r.status === 'UNAVAILABLE')
        .map((r) => r.clientId)
    );
  }, [weekResponses, activeWeek]);

  const notRespondedCount = activeClients.filter(
    (c) => !weekBookedIds.has(c.id) && !unavailableIds.has(c.id)
  ).length;

  return (
    <div className="space-y-4">
      {isSuperAdmin && pendingPtCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EAB308] bg-[#3D3314] p-4">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="h-5 w-5 shrink-0 text-[#FACC15] mt-0.5" />
            <div>
              <p className="text-sm font-bold text-[#FACC15]">
                {pendingPtCount} Personal Trainer(s) a aguardar confirmação
              </p>
              <p className="text-xs text-[#F4F4F5]">
                Confirma ou recusa o registo em Gestão → Equipa PT.
              </p>
            </div>
          </div>
          <GoldButton onClick={onJumpToTeamApprovals}>Ver pedidos PT</GoldButton>
        </div>
      )}

      {(expiringFidsCount > 0 || inactiveStudentsCount > 0) && (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {expiringFidsCount > 0 && (
            <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-[#F59E0B]/60 bg-[#3D2E10]/50 px-3.5 py-3">
              <div className="flex items-start gap-2 min-w-0">
                <Award className="mt-0.5 h-4 w-4 shrink-0 text-[#FACC15]" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#FDE68A]">
                    {expiringFidsCount} fidelização(ões) a terminar (≤30d)
                  </p>
                  <p className="text-[11px] text-[#D4D4D8]">
                    Envia mensagem de renovação pelo WhatsApp
                  </p>
                </div>
              </div>
              {onJumpToFidelizacoes && (
                <button
                  type="button"
                  onClick={onJumpToFidelizacoes}
                  className="shrink-0 rounded-xl bg-[#EAB308] px-2.5 py-1.5 text-[11px] font-extrabold text-[#121214]"
                >
                  Ver
                </button>
              )}
            </div>
          )}
          {inactiveStudentsCount > 0 && (
            <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-[#F59E0B]/50 bg-[#242429] px-3.5 py-3">
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#F4F4F5]">
                    {inactiveStudentsCount} aluno(s) inativo(s) (≥7 dias)
                  </p>
                  <p className="text-[11px] text-[#A1A1AA]">
                    Consulta assiduidade e faz check-in rápido
                  </p>
                </div>
              </div>
              {onJumpToAttendance && (
                <button
                  type="button"
                  onClick={onJumpToAttendance}
                  className="shrink-0 rounded-xl border border-[#EAB308]/60 bg-[#3D3314]/60 px-2.5 py-1.5 text-[11px] font-extrabold text-[#FACC15]"
                >
                  Assiduidade
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {unreadNotifs.length > 0 && (
        <BrandCard highlight>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[#FACC15]" />
              <h3 className="text-sm font-bold text-[#FACC15]">
                Notificações Recentes ({unreadNotifs.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={async () => {
                await repo.markAllPtNotificationsRead(uid, ptNotifications);
                onBanner('Alertas marcados como lidos.');
              }}
              className="text-xs font-bold text-[#FACC15] hover:underline"
            >
              Marcar todos lidos
            </button>
          </div>
          <div className="mt-3 space-y-2">
            {unreadNotifs.slice(0, 5).map((n) => (
              <div
                key={n.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#323238] bg-[#242429] p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-[#F4F4F5]">{n.clientName}</span>
                    <StatusPill
                      tone={
                        n.type === 'CANCELLED'
                          ? 'red'
                          : n.type === 'UNAVAILABLE'
                          ? 'amber'
                          : n.type === 'ASSESSMENT'
                          ? 'green'
                          : n.type === 'FEEDBACK'
                          ? 'gold'
                          : 'gold'
                      }
                    >
                      {n.type === 'CANCELLED'
                        ? 'Cancelou treino'
                        : n.type === 'UNAVAILABLE'
                        ? 'Indisponível'
                        : n.type === 'ASSESSMENT'
                        ? 'Nova avaliação física'
                        : n.type === 'FEEDBACK'
                        ? 'Feedback pós-treino'
                        : 'Alterou horário'}
                    </StatusPill>
                    <span className="text-[11px] text-[#A1A1AA]">
                      {formatTimeAgo(n.timestampMillis)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#D4D4D8]">{n.summary}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  {n.type === 'ASSESSMENT' && n.clientId && onJumpToAssessment && (
                    <button
                      type="button"
                      onClick={() => {
                        void repo.markPtNotificationRead(uid, n.id);
                        onJumpToAssessment(n.clientId);
                      }}
                      className="rounded-lg border border-[#22C55E]/50 bg-[#143524]/40 px-2.5 py-1 text-[11px] font-bold text-[#22C55E] hover:bg-[#143524]"
                    >
                      Ver avaliação →
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => repo.markPtNotificationRead(uid, n.id)}
                    className="rounded-lg border border-[#323238] bg-[#1B1B1E] px-2.5 py-1 text-[11px] font-bold text-[#FACC15] hover:border-[#EAB308]"
                  >
                    OK
                  </button>
                </div>
              </div>
            ))}
          </div>
        </BrandCard>
      )}

      <UpcomingBirthdaysCard
        clients={clients}
        whatsappWebMode={settings.whatsappWebMode}
        templates={templates}
        reminderUntilMillis={settings.birthDateReminderUntilMillis ?? 0}
        onRenewReminder={async () => {
          await repo.setBirthDateReminderWindow(uid, 30);
          onBanner('Lembrete de data de nascimento renovado por 30 dias!');
        }}
      />

      {activeWeek && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EAB308]/40 bg-[#3D3314]/70 p-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold text-[#FACC15]">Semana {activeWeek.label}</p>
              {isWeekContainingDate(activeWeek) ? (
                <StatusPill tone="gold">Semana atual</StatusPill>
              ) : (
                onJumpToCurrentWeek && (
                  <button
                    type="button"
                    onClick={onJumpToCurrentWeek}
                    className="rounded-full border border-[#EAB308]/50 bg-[#242429] px-2 py-0.5 text-[10px] font-bold text-[#FACC15] hover:border-[#EAB308]"
                  >
                    Ir para semana atual
                  </button>
                )
              )}
            </div>
            <p className="text-xs text-[#F4F4F5]">
              {notRespondedCount} aluno(s) ativo(s) ainda por responder
            </p>
          </div>
          <button
            type="button"
            onClick={onJumpToResponses}
            className="text-xs font-bold text-[#FACC15] hover:underline"
          >
            Ver respostas →
          </button>
        </div>
      )}

      <div className="flex items-center gap-2.5">
        <h2 className="text-xl font-bold text-[#F4F4F5]">Por confirmar</h2>
        {pendingQueue.length > 0 && <StatusPill tone="gold">{pendingQueue.length}</StatusPill>}
      </div>

      {pendingQueue.length === 0 ? (
        <EmptyState
          icon={<CheckCheck className="h-6 w-6" />}
          title="Fila vazia!"
          subtitle="Todos os pedidos de marcação estão confirmados."
        />
      ) : (
        <div className="space-y-3">
          {pendingQueue.map((card, index) => (
            <PendingCardItem
              key={`${card.client.id}_${card.week.weekKey}`}
              card={card}
              isFirst={index === 0}
              locked={lockedByWhatsApp}
              weekSessions={sessions.filter((s) => s.weekKey === card.week.weekKey)}
              allBookings={bookings}
              templates={templates}
              settings={settings}
              onConfirmAll={async () => {
                const tplKey = card.isCancelledAll ? 'CANCELAMENTO' : 'CONFIRMACAO';
                const msg = buildMessageFromTemplate(templates, tplKey, settings.siteBaseUrl, {
                  clientName: card.client.name,
                  sessions: card.items.map((i) => i.session),
                  week: card.week,
                  ptUid: uid,
                  studentPortalCode: settings.studentPortalCode,
                });
                await onConfirmCard(card);
                if (!card.isCancelledAll) {
                  const sessionById = new Map(sessions.map((s) => [s.id, s]));
                  const existingConfirmedIds = bookings
                    .filter(
                      (b) =>
                        b.clientId === card.client.id &&
                        b.weekKey === card.week.weekKey &&
                        b.status === 'CONFIRMED'
                    )
                    .map((b) => sessionById.get(b.sessionId))
                    .filter((s): s is TrainingSessionRecord => Boolean(s && !isPtOnlyPersonalSession(s)))
                    .map((s) => s.id);
                  const newlyConfirmedIds = card.items
                    .filter((i) => !isPtOnlyPersonalSession(i.session))
                    .map((i) => i.session.id);
                  markConfirmationSent(uid, card.week.weekKey, card.client.id, [
                    ...existingConfirmedIds,
                    ...newlyConfirmedIds,
                  ]);
                }
                onOpenWhatsApp(card.client.phone || null, msg);
              }}
              onConfirmSilently={async () => {
                await onConfirmCard(card);
                onBanner(`Confirmado para ${card.client.name} ✓ (sem envio de mensagem)`);
              }}
              onRejectItem={async (item) => {
                const msg = buildMessageFromTemplate(templates, 'RECUSA', settings.siteBaseUrl, {
                  clientName: card.client.name,
                  sessions: [item.session],
                  week: card.week,
                  ptUid: uid,
                  studentPortalCode: settings.studentPortalCode,
                });
                await repo.removeBooking(uid, item.booking.id, {
                  booking: item.booking,
                  session: item.session,
                });
                onBanner('Horário recusado e removido.');
                onOpenWhatsApp(card.client.phone, msg);
              }}
              onMoveItem={async (item, targetSession) => {
                const msg = buildMessageFromTemplate(templates, 'ALTERACAO', settings.siteBaseUrl, {
                  clientName: card.client.name,
                  sessions: [targetSession],
                  week: card.week,
                  ptUid: uid,
                  studentPortalCode: settings.studentPortalCode,
                });
                await repo.moveBooking(uid, item.booking.id, targetSession.id);
                onBanner(`Movido para ${targetSession.dateLabel} · ${targetSession.timeLabel}`);
                onOpenWhatsApp(card.client.phone, msg);
              }}
            />
          ))}
        </div>
      )}

      <PortalLinksCard
        uid={uid}
        settings={settings}
        templates={templates}
        showRegenerate
        onOpenWhatsApp={onOpenWhatsApp}
        onBanner={onBanner}
      />

      {isSuperAdmin && (
        <Suspense
          fallback={
            <div className="flex items-center justify-center rounded-2xl border border-[#323238] bg-[#1B1B1E] p-6 text-xs text-[#A1A1AA]">
              A carregar resumo de negócio…
            </div>
          }
        >
          <BusinessSummaryCard
            clients={clients}
            payments={payments}
            paymentsLoaded={paymentsLoaded}
            onLoadPayments={onLoadPayments}
            fidelizacoes={fidelizacoes}
            bookings={bookings}
            isSuperAdmin={isSuperAdmin}
            userEmail={userEmail}
            onJumpToFinance={onJumpToFinance}
            onJumpToFidelizacoes={onJumpToFidelizacoes}
          />
        </Suspense>
      )}
    </div>
  );
};

const PendingCardItem: React.FC<{
  card: PendingConfirmationCard;
  isFirst: boolean;
  locked: boolean;
  weekSessions: TrainingSessionRecord[];
  allBookings: BookingRecord[];
  templates: MessageTemplateRecord[];
  settings: StudioSettingsRecord;
  onConfirmAll: () => Promise<void>;
  onConfirmSilently: () => Promise<void>;
  onRejectItem: (item: BookingWithSession) => Promise<void>;
  onMoveItem: (item: BookingWithSession, target: TrainingSessionRecord) => Promise<void>;
}> = ({
  card,
  isFirst,
  locked,
  weekSessions,
  allBookings,
  templates,
  settings,
  onConfirmAll,
  onConfirmSilently,
  onRejectItem,
  onMoveItem,
}) => {
  const [showPreview, setShowPreview] = useState(false);
  const [moveOpenId, setMoveOpenId] = useState<string | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<string>('');
  const hasPhone = Boolean(card.client.phone && card.client.phone.trim().length > 0);

  const previewText = buildMessageFromTemplate(
    templates,
    card.isCancelledAll ? 'CANCELAMENTO' : 'CONFIRMACAO',
    settings.siteBaseUrl,
    {
      clientName: card.client.name,
      sessions: card.items.map((i) => i.session),
      week: card.week,
      ptUid: card.client.userId,
      studentPortalCode: settings.studentPortalCode,
    }
  );

  return (
    <BrandCard highlight={isFirst}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-bold text-[#F4F4F5]">
              {card.client.name}
            </h3>
            {(card.client.fixedSlots?.length ?? 0) > 0 && (
              <StatusPill tone="gold">Horário Fixo</StatusPill>
            )}
            {card.isAltered && <StatusPill tone="amber">Alterado</StatusPill>}
            {card.isCancelledAll && <StatusPill tone="red">Cancelou</StatusPill>}
            {card.client.newClient && <StatusPill tone="blue">Novo</StatusPill>}
          </div>
          <p className="text-xs text-[#A1A1AA]">
            {hasPhone ? formatPhoneDisplay(card.client.phone) : 'Sem telemóvel'}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-[#A1A1AA]">{formatTimeAgo(card.requestedAtMillis)}</p>
          <p className="text-xs font-semibold text-[#EAB308]">{card.week.label}</p>
        </div>
      </div>

      <div className="my-3 border-t border-[#323238]" />

      <div className="space-y-2.5">
        {card.items.map((item) => {
          const isMoveOpen = moveOpenId === item.booking.id;
          const availableTargets = weekSessions.filter((s) => {
            if (s.id === item.session.id) return false;
            const confirmedTaken = allBookings.filter(
              (b) => b.sessionId === s.id && b.status === 'CONFIRMED'
            ).length;
            return s.capacity - confirmedTaken > 0;
          });

          return (
            <div
              key={item.booking.id}
              className="rounded-xl p-3 bg-[#242429]/60"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-sm font-semibold text-[#F4F4F5]">
                    {item.session.dateLabel} – {item.session.timeLabel.replace(':', 'h')}
                  </p>
                </div>
                {!card.isCancelledAll && (
                  <div className="flex items-center gap-3 text-xs font-semibold">
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => onRejectItem(item)}
                      className="text-[#EF4444] hover:underline disabled:opacity-40"
                    >
                      Recusar
                    </button>
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => {
                        if (isMoveOpen) {
                          setMoveOpenId(null);
                        } else {
                          setMoveOpenId(item.booking.id);
                          setSelectedTargetId(availableTargets[0]?.id || '');
                        }
                      }}
                      className="text-[#EAB308] hover:underline disabled:opacity-40"
                    >
                      {isMoveOpen ? 'Fechar mover' : 'Mover para...'}
                    </button>
                  </div>
                )}
              </div>

              {isMoveOpen && (
                <div className="mt-2.5 space-y-2 rounded-xl border border-[#323238] bg-[#1B1B1E] p-3">
                  {availableTargets.length === 0 ? (
                    <p className="text-xs text-[#A1A1AA]">
                      Sem outros treinos com vagas esta semana.
                    </p>
                  ) : (
                    <>
                      <select
                        value={selectedTargetId}
                        onChange={(e) => setSelectedTargetId(e.target.value)}
                        className="w-full rounded-xl border border-[#323238] bg-[#242429] px-3 py-2 text-xs text-[#F4F4F5] outline-none focus:border-[#EAB308]"
                      >
                        {availableTargets.map((t) => {
                          const confirmedTaken = allBookings.filter(
                            (b) => b.sessionId === t.id && b.status === 'CONFIRMED'
                          ).length;
                          return (
                            <option key={t.id} value={t.id}>
                              {t.dateLabel} – {t.timeLabel.replace(':', 'h')} (
                              {t.capacity - confirmedTaken} vagas)
                            </option>
                          );
                        })}
                      </select>
                      <SecondaryButton
                        fullWidth
                        disabled={locked || !selectedTargetId}
                        onClick={() => {
                          const target = availableTargets.find((t) => t.id === selectedTargetId);
                          if (target) {
                            setMoveOpenId(null);
                            onMoveItem(item, target);
                          }
                        }}
                      >
                        Mover, confirmar e abrir WhatsApp
                      </SecondaryButton>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => setShowPreview((p) => !p)}
        className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#A1A1AA] hover:text-white"
      >
        {showPreview ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        Ver mensagem
      </button>

      {showPreview && (
        <pre className="mt-2 whitespace-pre-wrap rounded-xl border border-[#323238] bg-[#242429] p-3 text-xs text-[#F4F4F5] font-sans">
          {previewText}
        </pre>
      )}

      <div className="mt-4 space-y-2">
        {!hasPhone ? (
          <GoldButton fullWidth disabled={locked} onClick={onConfirmSilently}>
            <Check className="h-4 w-4" />
            Confirmar sem mensagem
          </GoldButton>
        ) : (
          <>
            {isFirst ? (
              <GoldButton fullWidth disabled={locked} onClick={onConfirmAll}>
                <Check className="h-4 w-4" />
                {card.isCancelledAll ? 'Responder e abrir WhatsApp' : 'Confirmar e abrir WhatsApp'}
              </GoldButton>
            ) : (
              <SecondaryButton fullWidth disabled={locked} onClick={onConfirmAll}>
                <Check className="h-4 w-4" />
                {card.isCancelledAll ? 'Responder e abrir WhatsApp' : 'Confirmar e abrir WhatsApp'}
              </SecondaryButton>
            )}
            <button
              type="button"
              disabled={locked}
              onClick={onConfirmSilently}
              className="w-full rounded-xl border border-[#323238] bg-[#242429] py-2 text-xs font-bold text-[#A1A1AA] transition hover:border-[#22C55E]/60 hover:text-[#86EFAC] disabled:opacity-40"
            >
              Confirmar sem enviar mensagem
            </button>
          </>
        )}
      </div>
    </BrandCard>
  );
};

// ---------------- Semanas ----------------
const SemanasView: React.FC<{
  uid: string;
  isSuperAdmin: boolean;
  clients: ClientRecord[];
  activeWeek: TrainingWeekRecord | null;
  sessions: TrainingSessionRecord[];
  bookings: BookingRecord[];
  waitlistEntries: WaitlistEntryRecord[];
  weekResponses: WeekResponseRecord[];
  templates: MessageTemplateRecord[];
  settings: StudioSettingsRecord;
  onShiftWeek: (delta: number) => void;
  onOpenWhatsApp: (phone: string | null, msg: string) => void;
  onBanner: (msg: string) => void;
}> = ({
  uid,
  isSuperAdmin,
  clients,
  activeWeek,
  sessions,
  bookings,
  waitlistEntries,
  weekResponses,
  templates,
  settings,
  onShiftWeek,
  onOpenWhatsApp,
  onBanner,
}) => {
  const [showNewSession, setShowNewSession] = useState(false);
  const [newSessionInitialPrivate, setNewSessionInitialPrivate] = useState(false);
  const [visibilityFilter, setVisibilityFilter] = useState<'ALL' | 'PUBLIC' | 'PRIVATE'>('ALL');
  const [showFixedManager, setShowFixedManager] = useState(false);
  const [fixedManagerInitialClientId, setFixedManagerInitialClientId] = useState<string>('');
  const [showDayTypesModal, setShowDayTypesModal] = useState(false);
  const [applyingFixed, setApplyingFixed] = useState(false);
  const [duplicatingWeek, setDuplicatingWeek] = useState(false);
  const [detailSessionId, setDetailSessionId] = useState<string | null>(null);
  const [editSession, setEditSession] = useState<TrainingSessionRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TrainingSessionRecord | null>(null);

  const fixedClients = useMemo(
    () =>
      clients
        .filter((c) => c.active && (c.fixedSlots?.length ?? 0) > 0)
        .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())),
    [clients]
  );

  const weekSessions = useMemo(
    () =>
      activeWeek
        ? sessions.filter((s) => s.weekKey === activeWeek.weekKey).sort((a, b) => a.startMillis - b.startMillis)
        : [],
    [sessions, activeWeek]
  );

  const privateSessionsCount = useMemo(
    () => weekSessions.filter((s) => isPtOnlyPersonalSession(s)).length,
    [weekSessions]
  );
  const publicSessionsCount = weekSessions.length - privateSessionsCount;
  const filteredWeekSessions = useMemo(() => {
    if (visibilityFilter === 'PUBLIC') return weekSessions.filter((s) => !isPtOnlyPersonalSession(s));
    if (visibilityFilter === 'PRIVATE') return weekSessions.filter((s) => isPtOnlyPersonalSession(s));
    return weekSessions;
  }, [weekSessions, visibilityFilter]);

  const detailSession = detailSessionId ? sessions.find((s) => s.id === detailSessionId) || null : null;

  const inviteMsg = activeWeek
    ? buildMessageFromTemplate(templates, 'CONVITE', settings.siteBaseUrl, {
        week: activeWeek,
        ptUid: uid,
        studentPortalCode: settings.studentPortalCode,
      })
    : '';

  const handleApplyFixedToActiveWeek = async () => {
    if (!activeWeek) return;
    setApplyingFixed(true);
    try {
      const res = await repo.applyFixedSchedulesForWeek(
        uid,
        activeWeek,
        clients,
        sessions,
        bookings,
        weekResponses
      );
      onBanner(
        res.createdBookings > 0
          ? `${res.createdBookings} marcação(ões) de horário fixo criada(s) em Por confirmar!`
          : 'Todos os horários fixos já estão aplicados nesta semana.'
      );
    } finally {
      setApplyingFixed(false);
    }
  };

  const handleDuplicatePrev = async () => {
    if (!activeWeek || duplicatingWeek) return;
    setDuplicatingWeek(true);
    try {
      const prevMonday = new Date(activeWeek.startDateMillis);
      prevMonday.setDate(prevMonday.getDate() - 7);
      const prevWeek = await repo.ensureWeekExists(uid, prevMonday.getTime());
      const prevKey = prevWeek.weekKey;
      const prevSessions = sessions.filter((s) => s.weekKey === prevKey);
      if (prevSessions.length === 0) {
        onBanner('A semana anterior não tem treinos para duplicar.');
        return;
      }
      const prevBookings = bookings.filter((b) => b.weekKey === prevKey);
      const targetBookings = bookings.filter((b) => b.weekKey === activeWeek.weekKey);
      const { added, addedPrivateBookings, createdSessions, createdBookings } =
        await repo.duplicatePreviousWeek(
          uid,
          activeWeek,
          prevSessions,
          weekSessions,
          prevBookings,
          targetBookings
        );
      const mergedSessions = [...sessions, ...createdSessions];
      const mergedBookings = [...bookings, ...createdBookings];
      const fixedRes = await repo.applyFixedSchedulesForWeek(
        uid,
        activeWeek,
        clients,
        mergedSessions,
        mergedBookings,
        weekResponses
      );
      let copiedDayTypes = false;
      if (
        prevWeek.showDayWorkoutTypes &&
        prevWeek.dayWorkoutTypes &&
        Object.keys(prevWeek.dayWorkoutTypes).length > 0 &&
        !activeWeek.showDayWorkoutTypes &&
        (!activeWeek.dayWorkoutTypes || Object.keys(activeWeek.dayWorkoutTypes).length === 0)
      ) {
        await repo.updateWeekDayWorkoutTypes(uid, activeWeek.weekKey, true, prevWeek.dayWorkoutTypes);
        copiedDayTypes = true;
      }
      const parts: string[] = [];
      if (added > 0) parts.push(`${added} treino(s) copiado(s)`);
      if (addedPrivateBookings > 0) {
        parts.push(`${addedPrivateBookings} marcação(ões) privada(s) PT`);
      }
      if (fixedRes.createdBookings > 0) {
        parts.push(`${fixedRes.createdBookings} horário(s) fixo(s) em Por confirmar`);
      }
      if (copiedDayTypes) {
        parts.push('tipos de treino por dia copiados');
      }
      onBanner(
        parts.length > 0
          ? `Semana duplicada: ${parts.join(' · ')} ✓`
          : 'Esta semana já tem todos os treinos e horários fixos da semana anterior.'
      );
    } finally {
      setDuplicatingWeek(false);
    }
  };

  const handleExportCsv = () => {
    if (!activeWeek) return;
    const clientMap = new Map(clients.map((c) => [c.id, c]));
    const rows = ['Dia;Hora;Duracao(min);Vagas;Inscrito;Telemovel;Estado;Nota'];
    weekSessions.forEach((s) => {
      const sBookings = bookings.filter((b) => b.sessionId === s.id && b.status !== 'CANCELLED');
      if (sBookings.length === 0) {
        rows.push(`${s.dateLabel};${s.timeLabel};${s.durationMinutes};${s.capacity};(Sem inscritos);; ;${s.note}`);
      } else {
        sBookings.forEach((b) => {
          const c = clientMap.get(b.clientId);
          rows.push(
            `${s.dateLabel};${s.timeLabel};${s.durationMinutes};${s.capacity};${c?.name || ''};${
              c?.phone || ''
            };${b.status};${s.note}`
          );
        });
      }
    });
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `new-shape-${activeWeek.weekKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onBanner('CSV da semana exportado.');
  };

  return (
    <div className="space-y-4">
      <BrandCard>
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => onShiftWeek(-1)}
            aria-label="Semana anterior"
            className="rounded-xl p-2 text-[#EAB308] hover:bg-[#242429]"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="text-center">
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <h2 className="text-lg font-bold text-[#F4F4F5]">{activeWeek?.label || 'Semana'}</h2>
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
            <p
              className={`text-xs font-medium ${
                activeWeek?.published ? 'text-[#22C55E]' : 'text-[#F59E0B]'
              }`}
            >
              {activeWeek?.published
                ? 'Publicada · Visível para alunos'
                : 'Rascunho · Oculta dos alunos'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onShiftWeek(1)}
            aria-label="Semana seguinte"
            className="rounded-xl p-2 text-[#EAB308] hover:bg-[#242429]"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        {activeWeek && (
          <div className="mt-4 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <GoldButton
                onClick={() => {
                  setNewSessionInitialPrivate(false);
                  setShowNewSession(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Novo treino
              </GoldButton>
              <button
                type="button"
                onClick={() => {
                  setNewSessionInitialPrivate(true);
                  setShowNewSession(true);
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#EAB308]/70 bg-[#3D3314]/70 px-3 py-2 text-xs font-extrabold text-[#FACC15] transition hover:bg-[#EAB308] hover:text-[#121214]"
              >
                <EyeOff className="h-4 w-4" />
                Horário Personalizado (Só PT)
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <SecondaryButton
                onClick={async () => {
                  const nextPublished = !activeWeek.published;
                  await repo.setWeekPublished(uid, activeWeek.weekKey, nextPublished);
                  if (nextPublished) {
                    const fixedRes = await repo.applyFixedSchedulesForWeek(
                      uid,
                      activeWeek,
                      clients,
                      sessions,
                      bookings,
                      weekResponses
                    );
                    onBanner(
                      fixedRes.createdBookings > 0
                        ? `Semana publicada! ${fixedRes.createdBookings} horário(s) fixo(s) enviados para Por confirmar.`
                        : 'Semana publicada!'
                    );
                  } else {
                    onBanner('Semana ocultada.');
                  }
                }}
              >
                {activeWeek.published ? 'Despublicar' : 'Publicar'}
              </SecondaryButton>
              <SecondaryButton disabled={duplicatingWeek} onClick={handleDuplicatePrev}>
                <Copy className="h-4 w-4" />
                {duplicatingWeek ? 'A duplicar...' : 'Duplicar anterior'}
              </SecondaryButton>
              <SecondaryButton onClick={handleExportCsv}>
                <Download className="h-4 w-4" />
                CSV
              </SecondaryButton>
            </div>

            {(() => {
              const configuredCount = Object.values(activeWeek.dayWorkoutTypes ?? {}).filter(
                (v) => v.trim().length > 0
              ).length;
              const isDayTypesActive = Boolean(activeWeek.showDayWorkoutTypes) && configuredCount > 0;
              const shortDays: Array<[number, string]> = [
                [1, 'Seg'],
                [2, 'Ter'],
                [3, 'Qua'],
                [4, 'Qui'],
                [5, 'Sex'],
                [6, 'Sáb'],
                [7, 'Dom'],
              ];
              return (
                <button
                  type="button"
                  onClick={() => setShowDayTypesModal(true)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    isDayTypesActive
                      ? 'border-[#EAB308]/60 bg-[#3D3314]/45 hover:border-[#EAB308]'
                      : 'border-[#323238] bg-[#242429] hover:border-[#EAB308]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Dumbbell
                        className={`h-4 w-4 shrink-0 ${
                          isDayTypesActive ? 'text-[#FACC15]' : 'text-[#A1A1AA]'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#F4F4F5]">Tipo de treino por dia</p>
                        <p className="text-[11px] text-[#A1A1AA]">
                          {isDayTypesActive
                            ? 'Visível para alunos · Toca para editar ou desativar'
                            : 'Opcional · Escolhe se queres definir o foco de cada dia'}
                        </p>
                      </div>
                    </div>
                    <StatusPill tone={isDayTypesActive ? 'gold' : 'neutral'}>
                      {isDayTypesActive ? `Ativo (${configuredCount})` : 'Opcional'}
                    </StatusPill>
                  </div>
                  {isDayTypesActive && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {shortDays.map(([dayNum, shortLbl]) => {
                        const lbl = getWeekDayWorkoutType(activeWeek, dayNum);
                        if (!lbl) return null;
                        return (
                          <span
                            key={dayNum}
                            className="rounded-lg border border-[#EAB308]/35 bg-[#1B1B1E] px-2 py-0.5 text-[11px] font-bold text-[#FACC15]"
                          >
                            {shortLbl}: {lbl}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </button>
              );
            })()}
          </div>
        )}
      </BrandCard>

      {(isSuperAdmin || fixedClients.length > 0) && (
        <BrandCard highlight={fixedClients.length > 0}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-[#FACC15]">
                  Pessoas com Dias Fixos ({fixedClients.length})
                </h3>
              </div>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                Marcações geradas automaticamente todas as semanas em{' '}
                <strong className="text-[#F4F4F5]">Por confirmar</strong> para aprovação do PT.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {isSuperAdmin && (
                <GoldButton
                  onClick={() => {
                    setFixedManagerInitialClientId('');
                    setShowFixedManager(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  Gerir Dias Fixos
                </GoldButton>
              )}
              {activeWeek && fixedClients.length > 0 && (
                <SecondaryButton
                  disabled={applyingFixed}
                  onClick={handleApplyFixedToActiveWeek}
                >
                  <RefreshCw className={`h-4 w-4 ${applyingFixed ? 'animate-spin' : ''}`} />
                  {applyingFixed ? 'A aplicar...' : 'Aplicar à semana (Por confirmar)'}
                </SecondaryButton>
              )}
            </div>
          </div>

          {fixedClients.length === 0 ? (
            <p className="mt-3 text-xs text-[#A1A1AA]">
              Ainda não existem alunos com dias fixos. Carrega em &quot;Gerir Dias Fixos&quot; para
              definir quem tem horário semanal fixo.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {fixedClients.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#323238] bg-[#242429] px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#F4F4F5]">{c.name}</p>
                    <p className="text-xs font-semibold text-[#FACC15]">
                      {formatFixedSlotsSummary(c.fixedSlots)}
                    </p>
                  </div>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setFixedManagerInitialClientId(c.id);
                        setShowFixedManager(true);
                      }}
                      className="rounded-lg border border-[#323238] bg-[#1B1B1E] px-2.5 py-1.5 text-xs font-bold text-[#FACC15] hover:border-[#EAB308]"
                    >
                      Editar
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </BrandCard>
      )}

      {activeWeek?.published && (
        <BrandCard highlight>
          <h3 className="text-sm font-bold text-[#FACC15]">Convite da semana</h3>
          <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-[#242429] p-3 text-xs text-[#F4F4F5] font-sans">
            {inviteMsg}
          </pre>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
            <SecondaryButton
              onClick={async () => {
                await navigator.clipboard.writeText(inviteMsg);
                onBanner('Convite copiado!');
              }}
            >
              <Copy className="h-4 w-4" />
              Copiar mensagem
            </SecondaryButton>
            <GoldButton onClick={() => onOpenWhatsApp(null, inviteMsg)}>
              <Share2 className="h-4 w-4" />
              Partilhar no WhatsApp
            </GoldButton>
          </div>
        </BrandCard>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold text-[#F4F4F5]">
          Treinos ({filteredWeekSessions.length})
        </h3>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'ALL' as const, label: `Todos (${weekSessions.length})` },
              { id: 'PUBLIC' as const, label: `Visíveis (${publicSessionsCount})` },
              { id: 'PRIVATE' as const, label: `Personalizado Só PT (${privateSessionsCount})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setVisibilityFilter(f.id)}
              className={`rounded-xl border px-2.5 py-1 text-xs font-bold transition ${
                visibilityFilter === f.id
                  ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                  : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {filteredWeekSessions.length === 0 ? (
        <div className="space-y-3">
          <EmptyState
            icon={<Calendar className="h-6 w-6" />}
            title={
              visibilityFilter === 'PRIVATE'
                ? 'Sem horários personalizados (Só PT) nesta semana'
                : 'Sem treinos nesta semana'
            }
            subtitle={
              visibilityFilter === 'PRIVATE'
                ? "Carrega em 'Horário Personalizado (Só PT)' para criar horários ocultos dos alunos."
                : 'Copia todos os treinos (incluindo horários privados PT e dias fixos) da semana anterior com 1 clique.'
            }
          />
          {visibilityFilter !== 'PRIVATE' && activeWeek && (
            <div className="flex justify-center">
              <GoldButton disabled={duplicatingWeek} onClick={handleDuplicatePrev}>
                <Copy className="h-4 w-4" />
                {duplicatingWeek ? 'A duplicar semana anterior...' : 'Duplicar semana anterior (1 clique)'}
              </GoldButton>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredWeekSessions.map((session) => {
            const sBookings = bookings.filter(
              (b) => b.sessionId === session.id && b.status !== 'CANCELLED'
            );
            const confirmedBookings = sBookings.filter((b) => b.status === 'CONFIRMED');
            const confirmedCount = confirmedBookings.length;
            const pendingCount = sBookings.filter(
              (b) => b.status === 'PENDING' || b.status === 'ALTERED'
            ).length;
            const presentCount = confirmedBookings.filter(
              (b) => b.attendanceStatus === 'PRESENT'
            ).length;
            const absentCount = confirmedBookings.filter(
              (b) => b.attendanceStatus === 'ABSENT'
            ).length;
            const sessionWaitlistCount = waitlistEntries.filter(
              (w) => w.sessionId === session.id
            ).length;
            const isFull = confirmedCount >= session.capacity;
            const nowDate = new Date();
            const sesDate = new Date(session.startMillis);
            const isToday =
              session.startMillis > 0 &&
              nowDate.getFullYear() === sesDate.getFullYear() &&
              nowDate.getMonth() === sesDate.getMonth() &&
              nowDate.getDate() === sesDate.getDate();
            const isPrivateSession = isPtOnlyPersonalSession(session);
            return (
              <div
                key={session.id}
                onClick={() => setDetailSessionId(session.id)}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border p-4 transition hover:border-[#EAB308]/60 ${
                  isToday
                    ? 'border-[#EAB308]/70 bg-[#3D3314]/35'
                    : isPrivateSession
                    ? 'border-[#EAB308]/45 bg-[#231F14]/70'
                    : 'border-[#323238] bg-[#1B1B1E]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-sm font-bold text-[#F4F4F5]">
                      {session.dateLabel} · {session.timeLabel.replace(':', 'h')}
                    </p>
                    {isPrivateSession && (
                      <StatusPill tone="gold">Personalizado · Só PT</StatusPill>
                    )}
                    {isToday && <StatusPill tone="gold">Hoje</StatusPill>}
                    {(presentCount > 0 || absentCount > 0) && (
                      <StatusPill tone="green">
                        {presentCount}✓{absentCount > 0 ? ` · ${absentCount}✕` : ''}
                      </StatusPill>
                    )}
                    {sessionWaitlistCount > 0 && (
                      <StatusPill tone="amber">
                        Espera: {sessionWaitlistCount}
                      </StatusPill>
                    )}
                    {(() => {
                      const dayType = getWeekDayWorkoutType(activeWeek, session.dayOfWeek);
                      return dayType ? <StatusPill tone="gold">{dayType}</StatusPill> : null;
                    })()}
                  </div>
                  <p className="text-xs text-[#A1A1AA]">
                    {session.durationMinutes} min{session.note ? ` · ${session.note}` : ''}
                    {isPrivateSession ? ' · Oculto dos alunos' : ''}
                    {isToday && confirmedCount > 0 ? ' · Toca para marcar presenças' : ''}
                  </p>
                  {pendingCount > 0 && (
                    <p className="mt-1 text-xs font-semibold text-[#F59E0B]">
                      {pendingCount} por confirmar
                    </p>
                  )}
                </div>

                <div
                  className="flex items-center gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <StatusPill tone={isFull ? 'red' : 'gold'}>
                    {confirmedCount}/{session.capacity}
                  </StatusPill>
                  <button
                    type="button"
                    onClick={() => setEditSession(session)}
                    aria-label="Editar treino"
                    className="rounded-lg p-2 text-[#A1A1AA] hover:bg-[#242429] hover:text-white"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(session)}
                    aria-label="Apagar treino"
                    className="rounded-lg p-2 text-[#EF4444] hover:bg-[#3B1518]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* New Session Modal */}
      {showNewSession && activeWeek && (
        <NewSessionModal
          initialPrivatePersonal={newSessionInitialPrivate}
          onClose={() => setShowNewSession(false)}
          onCreate={async (days, h, m, dur, cap, note, ptPrivatePersonal) => {
            await repo.createSessions(uid, activeWeek, days, h, m, dur, cap, note, ptPrivatePersonal);
            setShowNewSession(false);
            onBanner(
              ptPrivatePersonal
                ? 'Horário(s) de Treino Personalizado (Só PT) criado(s)!'
                : 'Treino(s) criado(s)!'
            );
          }}
        />
      )}

      {/* Admin Fixed Schedule Manager Modal */}
      {showFixedManager && isSuperAdmin && (
        <FixedScheduleManagerModal
          clients={clients}
          initialClientId={fixedManagerInitialClientId}
          onClose={() => setShowFixedManager(false)}
          onSaveClient={async (client, slots) => {
            const normalized = normalizeFixedSlots(slots);
            await repo.updateClientFixedSlots(uid, client.id, normalized);
            let appliedCount = 0;
            if (activeWeek && normalized.length > 0 && client.active) {
              const res = await repo.applyFixedSchedulesForWeek(
                uid,
                activeWeek,
                [{ ...client, fixedSlots: normalized }],
                sessions,
                bookings,
                weekResponses,
                client.id
              );
              appliedCount = res.createdBookings;
            }
            onBanner(
              appliedCount > 0
                ? `Dias fixos de ${client.name} guardados! ${appliedCount} marcação(ões) enviada(s) para Por confirmar.`
                : `Dias fixos de ${client.name} atualizados!`
            );
          }}
        />
      )}

      {/* Optional Daily Workout Types Modal */}
      {activeWeek && (
        <DayWorkoutTypesModal
          open={showDayTypesModal}
          weekLabel={activeWeek.label}
          initialEnabled={Boolean(activeWeek.showDayWorkoutTypes)}
          initialTypes={activeWeek.dayWorkoutTypes ?? {}}
          onClose={() => setShowDayTypesModal(false)}
          onSave={async (enabled, typesMap) => {
            await repo.updateWeekDayWorkoutTypes(uid, activeWeek.weekKey, enabled, typesMap);
            const activeCount = Object.values(typesMap).filter((v) => v.trim().length > 0).length;
            onBanner(
              enabled && activeCount > 0
                ? `Tipos de treino guardados (${activeCount} dia(s)) ✓`
                : 'Tipos de treino por dia desativados para esta semana ✓'
            );
          }}
        />
      )}

      {/* Session Detail Modal */}
      {detailSession && (
        <SessionDetailModal
          session={detailSession}
          bookings={bookings.filter((b) => b.sessionId === detailSession.id && b.status !== 'CANCELLED')}
          waitlistEntries={waitlistEntries
            .filter((w) => w.sessionId === detailSession.id)
            .sort((a, b) => a.createdAtMillis - b.createdAtMillis)}
          clients={clients}
          onClose={() => setDetailSessionId(null)}
          onAddClient={async (clientId) => {
            await repo.addManualBooking(uid, detailSession.id, detailSession.weekKey, clientId);
            onBanner('Cliente adicionado e confirmado.');
          }}
          onRemoveBooking={async (bid) => {
            const targetBooking = bookings.find((b) => b.id === bid) || null;
            await repo.removeBooking(uid, bid, {
              booking: targetBooking,
              session: detailSession,
            });
            onBanner('Inscrição removida.');
          }}
          onPromoteWaitlist={async (entry) => {
            const client = clients.find((c) => c.id === entry.clientId);
            const msg = buildWaitlistPromotedMessage(client?.name || '', detailSession, templates);
            const waUrl = buildWhatsAppUrl(client?.phone || null, msg, settings.whatsappWebMode);
            const popup = window.open('', '_blank');
            try {
              await repo.promoteWaitlistEntry(uid, entry);
              if (popup && !popup.closed) {
                popup.opener = null;
                popup.location.href = waUrl;
              } else {
                onOpenWhatsApp(client?.phone || null, msg);
              }
              onBanner(`${client?.name || 'Aluno'} promovido da lista de espera · a abrir mensagem ✓`);
            } catch (err) {
              if (popup && !popup.closed) popup.close();
              onBanner(err instanceof Error ? err.message : 'Não foi possível promover o aluno.');
            }
          }}
          onRemoveWaitlist={async (entryId) => {
            await repo.leaveWaitlist(uid, entryId);
            onBanner('Aluno removido da lista de espera.');
          }}
          onSetAttendance={async (bid, status) => {
            await repo.setBookingAttendance(uid, bid, status);
            onBanner(
              status === 'PRESENT'
                ? 'Presença confirmada ✓'
                : status === 'ABSENT'
                ? 'Falta registada.'
                : 'Presença limpa.'
            );
          }}
          onEdit={() => {
            setDetailSessionId(null);
            setEditSession(detailSession);
          }}
        />
      )}

      {/* Edit Session Modal */}
      {editSession && (
        <EditSessionModal
          session={editSession}
          onClose={() => setEditSession(null)}
          onSave={async (updated) => {
            await repo.updateSession(uid, updated);
            setEditSession(null);
            onBanner('Treino atualizado.');
          }}
        />
      )}

      {/* Delete Confirm Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Apagar treino?"
        onClose={() => setDeleteTarget(null)}
      >
        <p className="text-sm text-[#A1A1AA]">
          Isto vai apagar{' '}
          <strong className="text-white">
            {deleteTarget?.dateLabel} às {deleteTarget?.timeLabel}
          </strong>{' '}
          e todas as reservas associadas.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <SecondaryButton onClick={() => setDeleteTarget(null)}>Cancelar</SecondaryButton>
          <button
            type="button"
            onClick={async () => {
              if (deleteTarget) {
                await repo.deleteSession(uid, deleteTarget.id, bookings, deleteTarget);
                setDeleteTarget(null);
                onBanner('Treino apagado.');
              }
            }}
            className="rounded-xl bg-[#EF4444] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#DC2626]"
          >
            Apagar
          </button>
        </div>
      </Modal>
    </div>
  );
};

const NewSessionModal: React.FC<{
  initialPrivatePersonal?: boolean;
  onClose: () => void;
  onCreate: (
    days: number[],
    h: number,
    m: number,
    dur: number,
    cap: number,
    note: string,
    ptPrivatePersonal: boolean
  ) => Promise<void>;
}> = ({ initialPrivatePersonal = false, onClose, onCreate }) => {
  const [days, setDays] = useState<number[]>([1, 3]);
  const [time, setTime] = useState('18:00');
  const [duration, setDuration] = useState(60);
  const [ptPrivatePersonal, setPtPrivatePersonal] = useState(initialPrivatePersonal);
  const [capacity, setCapacity] = useState(initialPrivatePersonal ? '1' : '6');
  const [note, setNote] = useState('');
  const dayLabels = [
    [1, 'Seg'],
    [2, 'Ter'],
    [3, 'Qua'],
    [4, 'Qui'],
    [5, 'Sex'],
    [6, 'Sáb'],
    [7, 'Dom'],
  ] as const;

  const toggleDay = (d: number) =>
    setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));

  const togglePrivate = (next: boolean) => {
    setPtPrivatePersonal(next);
    if (next && capacity === '6') setCapacity('1');
    if (!next && capacity === '1') setCapacity('6');
  };

  return (
    <Modal
      open
      title={ptPrivatePersonal ? 'Novo Horário Personalizado (Só PT)' : 'Novo treino'}
      subtitle={
        ptPrivatePersonal
          ? 'Oculto dos alunos · Visível apenas no Portal PT'
          : 'Visível para alunos quando a semana estiver publicada'
      }
      onClose={onClose}
    >
      <div className="space-y-4">
        {/* Visibility / Private Personal Toggle */}
        <label
          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
            ptPrivatePersonal
              ? 'border-[#EAB308] bg-[#3D3314]/50'
              : 'border-[#323238] bg-[#242429]'
          }`}
        >
          <input
            type="checkbox"
            checked={ptPrivatePersonal}
            onChange={(e) => togglePrivate(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[#EAB308]"
          />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#FACC15]">
              <EyeOff className="h-3.5 w-3.5" />
              Treino Personalizado · Só visível para o PT (oculto dos alunos)
            </p>
            <p className="mt-0.5 text-[11px] text-[#D4D4D8]">
              {ptPrivatePersonal
                ? 'Estes horários não aparecem no Portal do Aluno nem no convite da semana. Apenas o PT pode ver e marcar alunos.'
                : 'Ativa esta opção para criar horários exclusivos de treino personalizado ocultos dos alunos.'}
            </p>
          </div>
        </label>

        <div>
          <FieldLabel>Dias (podes escolher vários)</FieldLabel>
          <div className="grid grid-cols-7 gap-1.5">
            {dayLabels.map(([num, lbl]) => {
              const active = days.includes(num);
              return (
                <button
                  key={num}
                  type="button"
                  onClick={() => toggleDay(num)}
                  className={`rounded-xl border py-2.5 text-xs font-bold transition ${
                    active
                      ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                      : 'border-[#323238] bg-[#242429] text-[#F4F4F5]'
                  }`}
                >
                  {lbl}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <FieldLabel>Hora</FieldLabel>
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Vagas</FieldLabel>
            <Input
              type="number"
              min={1}
              max={50}
              value={capacity}
              onChange={(e) => {
                const next = e.target.value;
                setCapacity(next);
                if (Number(next) === 1) setPtPrivatePersonal(true);
              }}
            />
          </div>
        </div>

        <div>
          <FieldLabel>Duração</FieldLabel>
          <div className="flex flex-wrap gap-2">
            {[30, 45, 60, 75, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDuration(d)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
                  duration === d
                    ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                    : 'border-[#323238] bg-[#242429] text-[#A1A1AA]'
                }`}
              >
                {d} min
              </button>
            ))}
          </div>
        </div>

        <div>
          <FieldLabel>
            {ptPrivatePersonal
              ? 'Nota (opcional, ex: Treino Personalizado 1-a-1)'
              : 'Nota (opcional, ex: treino ao ar livre)'}
          </FieldLabel>
          <Input
            value={note}
            onChange={(e) => {
              const next = e.target.value;
              setNote(next);
              if (shouldBePtPrivatePersonal(false, Number(capacity) || 6, next)) {
                setPtPrivatePersonal(true);
              }
            }}
            placeholder={
              ptPrivatePersonal ? 'Ex: Treino Personalizado (Só PT)' : 'Ex: Treino ao ar livre'
            }
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <SecondaryButton onClick={onClose}>Cancelar</SecondaryButton>
          <GoldButton
            disabled={days.length === 0}
            onClick={() => {
              const [hStr, mStr] = time.split(':');
              const effectiveCap = Math.max(1, Number(capacity) || (ptPrivatePersonal ? 1 : 6));
              const effectivePrivate = shouldBePtPrivatePersonal(ptPrivatePersonal, effectiveCap, note);
              onCreate(
                days,
                Number(hStr) || 18,
                Number(mStr) || 0,
                duration,
                effectiveCap,
                note,
                effectivePrivate
              );
            }}
          >
            {shouldBePtPrivatePersonal(ptPrivatePersonal, Math.max(1, Number(capacity) || (ptPrivatePersonal ? 1 : 6)), note)
              ? 'Criar horário (Só PT)'
              : 'Criar treino'}
          </GoldButton>
        </div>
      </div>
    </Modal>
  );
};

const EditSessionModal: React.FC<{
  session: TrainingSessionRecord;
  onClose: () => void;
  onSave: (updated: TrainingSessionRecord) => Promise<void>;
}> = ({ session, onClose, onSave }) => {
  const [timeLabel, setTimeLabel] = useState(session.timeLabel);
  const [duration, setDuration] = useState(String(session.durationMinutes));
  const [capacity, setCapacity] = useState(String(session.capacity));
  const [note, setNote] = useState(session.note);
  const [ptPrivatePersonal, setPtPrivatePersonal] = useState(isPtOnlyPersonalSession(session));

  return (
    <Modal open title="Editar treino" subtitle={session.dateLabel} onClose={onClose}>
      <div className="space-y-3">
        <label
          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
            ptPrivatePersonal
              ? 'border-[#EAB308] bg-[#3D3314]/50'
              : 'border-[#323238] bg-[#242429]'
          }`}
        >
          <input
            type="checkbox"
            checked={ptPrivatePersonal}
            onChange={(e) => {
              const next = e.target.checked;
              setPtPrivatePersonal(next);
              if (!next && capacity === '1') setCapacity('6');
            }}
            className="mt-0.5 h-4 w-4 accent-[#EAB308]"
          />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#FACC15]">
              <EyeOff className="h-3.5 w-3.5" />
              Treino Personalizado · Só visível para o PT (oculto dos alunos)
            </p>
            <p className="mt-0.5 text-[11px] text-[#A1A1AA]">
              Treinos personalizados (ou com 1 vaga) ficam sempre ocultos no Portal do Aluno.
            </p>
          </div>
        </label>

        <div>
          <FieldLabel>Hora (HH:mm)</FieldLabel>
          <Input type="time" value={timeLabel} onChange={(e) => setTimeLabel(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <FieldLabel>Duração (min)</FieldLabel>
            <Input type="number" value={duration} onChange={(e) => setDuration(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Vagas</FieldLabel>
            <Input
              type="number"
              value={capacity}
              onChange={(e) => {
                const next = e.target.value;
                setCapacity(next);
                if (Number(next) === 1) setPtPrivatePersonal(true);
              }}
            />
          </div>
        </div>
        <div>
          <FieldLabel>Nota opcional</FieldLabel>
          <Input
            value={note}
            onChange={(e) => {
              const next = e.target.value;
              setNote(next);
              if (shouldBePtPrivatePersonal(false, Number(capacity) || session.capacity, next)) {
                setPtPrivatePersonal(true);
              }
            }}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <SecondaryButton onClick={onClose}>Cancelar</SecondaryButton>
          <GoldButton
            onClick={() => {
              const safeCap = Math.max(1, Number(capacity) || session.capacity);
              onSave({
                ...session,
                timeLabel: timeLabel || session.timeLabel,
                durationMinutes: Math.max(10, Number(duration) || session.durationMinutes),
                capacity: safeCap,
                note,
                ptPrivatePersonal: shouldBePtPrivatePersonal(ptPrivatePersonal, safeCap, note),
              });
            }}
          >
            Guardar
          </GoldButton>
        </div>
      </div>
    </Modal>
  );
};

const SessionDetailModal: React.FC<{
  session: TrainingSessionRecord;
  bookings: BookingRecord[];
  waitlistEntries: WaitlistEntryRecord[];
  clients: ClientRecord[];
  onClose: () => void;
  onAddClient: (clientId: string) => Promise<void>;
  onRemoveBooking: (bookingId: string) => Promise<void>;
  onPromoteWaitlist: (entry: WaitlistEntryRecord) => Promise<void>;
  onRemoveWaitlist: (entryId: string) => Promise<void>;
  onSetAttendance: (bookingId: string, status: AttendanceStatus) => Promise<void>;
  onEdit: () => void;
}> = ({
  session,
  bookings,
  waitlistEntries,
  clients,
  onClose,
  onAddClient,
  onRemoveBooking,
  onPromoteWaitlist,
  onRemoveWaitlist,
  onSetAttendance,
  onEdit,
}) => {
  const clientMap = new Map(clients.map((c) => [c.id, c]));
  const enrolledIds = new Set(bookings.map((b) => b.clientId));
  const availableClients = clients
    .filter((c) => c.active && !enrolledIds.has(c.id))
    .slice()
    .sort((a, b) => {
      if (isPtOnlyPersonalSession(session)) {
        const aPers = a.trainingType === 'PERSONALIZADO' ? 0 : 1;
        const bPers = b.trainingType === 'PERSONALIZADO' ? 0 : 1;
        if (aPers !== bPers) return aPers - bPers;
      }
      return a.name.localeCompare(b.name);
    });
  const [selectedClientId, setSelectedClientId] = useState(availableClients[0]?.id || '');

  const confirmedCount = bookings.filter((b) => b.status === 'CONFIRMED').length;

  return (
    <Modal
      open
      title={`${session.dateLabel} · ${session.timeLabel.replace(':', 'h')}`}
      subtitle={`${confirmedCount}/${session.capacity} vagas preenchidas (${bookings.length} pedidos) · ${session.durationMinutes} min`}
      onClose={onClose}
    >
      <div className="space-y-4">
        {isPtOnlyPersonalSession(session) && (
          <div className="flex items-center gap-2 rounded-xl border border-[#EAB308]/50 bg-[#3D3314]/50 px-3 py-2 text-xs font-semibold text-[#FACC15]">
            <EyeOff className="h-4 w-4 shrink-0" />
            Horário Personalizado (Só PT) · Oculto dos alunos
          </div>
        )}
        <div>
          <FieldLabel>Inscritos & Confirmação de Presença</FieldLabel>
          {bookings.length === 0 ? (
            <p className="text-xs text-[#A1A1AA]">Ainda não há inscritos neste treino.</p>
          ) : (
            <div className="space-y-2">
              {bookings.map((b) => {
                const c = clientMap.get(b.clientId);
                if (!c) return null;
                const confirmed = b.status === 'CONFIRMED';
                const isPresent = b.attendanceStatus === 'PRESENT';
                const isAbsent = b.attendanceStatus === 'ABSENT';
                return (
                  <div
                    key={b.id}
                    className="space-y-2 rounded-xl border border-[#323238] bg-[#242429] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-bold text-[#F4F4F5]">
                            {c.name}
                          </p>
                          <StatusPill
                            tone={
                              normalizeTrainingType(c.trainingType) === 'PERSONALIZADO'
                                ? 'gold'
                                : normalizeTrainingType(c.trainingType) === 'OUTROS'
                                ? 'neutral'
                                : 'blue'
                            }
                          >
                            {trainingTypeShortLabel(c.trainingType)}
                          </StatusPill>
                        </div>
                        <p className="text-xs text-[#A1A1AA]">{formatPhoneDisplay(c.phone)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusPill tone={confirmed ? 'green' : 'amber'}>
                          {confirmed ? 'Confirmado' : 'Pendente'}
                        </StatusPill>
                        <button
                          type="button"
                          onClick={() => onRemoveBooking(b.id)}
                          className="text-xs font-semibold text-[#EF4444] hover:underline"
                        >
                          Remover
                        </button>
                      </div>
                    </div>

                    {confirmed && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#323238]/70 pt-2">
                        <span className="text-[11px] font-semibold text-[#A1A1AA]">
                          Presença no treino:
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onSetAttendance(b.id, isPresent ? '' : 'PRESENT')
                            }
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                              isPresent
                                ? 'border-[#22C55E] bg-[#22C55E] text-[#121214]'
                                : 'border-[#323238] bg-[#1B1B1E] text-[#A1A1AA] hover:border-[#22C55E] hover:text-[#22C55E]'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                            Presente
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onSetAttendance(b.id, isAbsent ? '' : 'ABSENT')
                            }
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                              isAbsent
                                ? 'border-[#EF4444] bg-[#EF4444] text-white'
                                : 'border-[#323238] bg-[#1B1B1E] text-[#A1A1AA] hover:border-[#EF4444] hover:text-[#EF4444]'
                            }`}
                          >
                            <X className="h-3.5 w-3.5" />
                            Falta
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {waitlistEntries.length > 0 && (
          <div className="border-t border-[#323238] pt-3 space-y-2">
            <FieldLabel>
              Lista de Espera ({waitlistEntries.length}) · Ordem de chegada
            </FieldLabel>
            <div className="space-y-2">
              {waitlistEntries.map((entry, idx) => {
                const c = clientMap.get(entry.clientId);
                if (!c) return null;
                return (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F59E0B]/40 bg-[#3B2A10]/45 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusPill tone="amber">#{idx + 1}</StatusPill>
                        <p className="text-sm font-bold text-[#F4F4F5]">{c.name}</p>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#A1A1AA]">
                        {formatPhoneDisplay(c.phone)} · entrou {formatTimeAgo(entry.createdAtMillis)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onPromoteWaitlist(entry)}
                        className="rounded-lg bg-[#EAB308] px-2.5 py-1.5 text-xs font-bold text-[#121214] hover:bg-[#FACC15]"
                      >
                        Promover ✓
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveWaitlist(entry.id)}
                        className="text-xs font-semibold text-[#EF4444] hover:underline"
                      >
                        Remover
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {availableClients.length > 0 && (
          <div className="border-t border-[#323238] pt-3 space-y-2">
            <FieldLabel>Adicionar cliente à mão (fica logo confirmado)</FieldLabel>
            <select
              value={selectedClientId || availableClients[0].id}
              onChange={(e) => setSelectedClientId(e.target.value)}
              className="w-full rounded-xl border border-[#323238] bg-[#242429] px-3 py-2.5 text-sm text-[#F4F4F5] outline-none focus:border-[#EAB308]"
            >
              {availableClients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({formatPhoneDisplay(c.phone)})
                </option>
              ))}
            </select>
            <GoldButton
              fullWidth
              onClick={() => onAddClient(selectedClientId || availableClients[0].id)}
            >
              Adicionar (Confirmado)
            </GoldButton>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <SecondaryButton onClick={onEdit}>Editar treino</SecondaryButton>
          <SecondaryButton onClick={onClose}>Fechar</SecondaryButton>
        </div>
      </div>
    </Modal>
  );
};

// ---------------- Respostas (Lembretes) ----------------
const RespostasView: React.FC<{
  uid: string;
  clients: ClientRecord[];
  activeWeek: TrainingWeekRecord | null;
  bookings: BookingRecord[];
  weekResponses: WeekResponseRecord[];
  templates: MessageTemplateRecord[];
  settings: StudioSettingsRecord;
  onShiftWeek: (delta: number) => void;
  onOpenWhatsApp: (phone: string, msg: string) => void;
}> = ({
  uid,
  clients,
  activeWeek,
  bookings,
  weekResponses,
  templates,
  settings,
  onShiftWeek,
  onOpenWhatsApp,
}) => {
  const activeClients = clients.filter((c) => c.active);
  const bookedIds = new Set(
    activeWeek
      ? bookings
          .filter((b) => b.weekKey === activeWeek.weekKey && b.status !== 'CANCELLED')
          .map((b) => b.clientId)
      : []
  );
  const unavailableIds = new Set(
    activeWeek
      ? weekResponses
          .filter((r) => r.weekKey === activeWeek.weekKey && r.status === 'UNAVAILABLE')
          .map((r) => r.clientId)
      : []
  );
  const remindedIds = new Set(
    activeWeek
      ? weekResponses
          .filter((r) => r.weekKey === activeWeek.weekKey && r.status === 'REMINDED')
          .map((r) => r.clientId)
      : []
  );

  const missing = activeClients.filter((c) => !bookedIds.has(c.id) && !unavailableIds.has(c.id));
  const unavailable = activeClients.filter((c) => unavailableIds.has(c.id));

  return (
    <div className="space-y-4">
      <BrandCard>
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => onShiftWeek(-1)}
            className="rounded-xl p-2 text-[#EAB308] hover:bg-[#242429]"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="text-center">
            <p className="text-xs text-[#A1A1AA]">Ainda não responderam</p>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <h2 className="text-lg font-bold text-[#F4F4F5]">{activeWeek?.label || '—'}</h2>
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
            className="rounded-xl p-2 text-[#EAB308] hover:bg-[#242429]"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-2 text-center text-xs text-[#A1A1AA]">
          {missing.length} clientes ativos ainda não responderam. Envia um lembrete de cada vez.
        </p>
      </BrandCard>

      {missing.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="h-6 w-6" />}
          title="Todos responderam!"
          subtitle="Todos os clientes ativos já marcaram ou avisaram esta semana."
        />
      ) : (
        <div className="space-y-2.5">
          {missing.map((c) => {
            const isReminded = remindedIds.has(c.id);
            return (
              <div
                key={c.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-[#323238] bg-[#1B1B1E] p-4"
              >
                <div>
                  <p className="text-sm font-bold text-[#F4F4F5]">{c.name}</p>
                  <p className="text-xs text-[#A1A1AA]">{formatPhoneDisplay(c.phone)}</p>
                </div>
                {isReminded ? (
                  <StatusPill tone="green">Enviado ✓</StatusPill>
                ) : (
                  activeWeek && (
                    <SecondaryButton
                      onClick={async () => {
                        const msg = buildMessageFromTemplate(
                          templates,
                          'LEMBRETE',
                          settings.siteBaseUrl,
                          {
                            clientName: c.name,
                            week: activeWeek,
                            ptUid: uid,
                            studentPortalCode: settings.studentPortalCode,
                          }
                        );
                        await repo.markClientReminded(uid, activeWeek.weekKey, c.id);
                        onOpenWhatsApp(c.phone, msg);
                      }}
                    >
                      Lembrete
                    </SecondaryButton>
                  )
                )}
              </div>
            );
          })}
        </div>
      )}

      {unavailable.length > 0 && (
        <div className="space-y-2 pt-2">
          <h3 className="text-sm font-semibold text-[#A1A1AA]">
            Disseram &ldquo;Esta semana não posso&rdquo; ({unavailable.length})
          </h3>
          {unavailable.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between rounded-xl border border-[#323238] bg-[#1B1B1E] px-4 py-3"
            >
              <span className="text-sm text-[#F4F4F5]">{c.name}</span>
              <StatusPill>Não pode</StatusPill>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ---------------- Mensagens ----------------
const MensagensView: React.FC<{
  uid: string;
  activeWeek: TrainingWeekRecord | null;
  templates: MessageTemplateRecord[];
  settings: StudioSettingsRecord;
  onBanner: (msg: string) => void;
}> = ({ uid, activeWeek, templates, settings, onBanner }) => {
  return (
    <div className="space-y-4">
      <PortalLinksCard
        uid={uid}
        settings={settings}
        templates={templates}
        showRegenerate
        onOpenWhatsApp={(phone, msg) => {
          const url = buildWhatsAppUrl(phone, msg, settings.whatsappWebMode);
          window.open(url, '_blank', 'noopener,noreferrer');
        }}
        onBanner={onBanner}
      />

      <div>
        <h2 className="text-xl font-bold text-[#F4F4F5]">
          Mensagens WhatsApp ({templates.length})
        </h2>
        <p className="text-xs text-[#A1A1AA]">
          Edita todas as mensagens enviadas pelo PT no WhatsApp. Variáveis disponíveis:{' '}
          {'{nome}'}, {'{treinos}'}, {'{link}'}, {'{semana}'}, {'{mes}'}, {'{valor}'},{' '}
          {'{duracao}'}, {'{data}'}, {'{dias}'} e {'{idade}'}.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {templates.map((tpl) => (
          <TemplateEditorCard
            key={tpl.templateKey}
            template={tpl}
            uid={uid}
            settings={settings}
            activeWeekLabel={activeWeek?.label || '16–22 Nov'}
            onSave={async (body) => {
              await repo.saveMessageTemplate(uid, tpl.templateKey, body);
              onBanner(`Modelo "${tpl.title}" guardado.`);
            }}
            onReset={async () => {
              await repo.saveMessageTemplate(uid, tpl.templateKey, tpl.defaultBody);
              onBanner(`Modelo "${tpl.title}" reposto.`);
            }}
          />
        ))}
      </div>
    </div>
  );
};

// ---------------- Definições (PT) ----------------
const PtSettingsView: React.FC<{
  uid: string;
  settings: StudioSettingsRecord;
  templates?: MessageTemplateRecord[];
  onBanner: (msg: string) => void;
}> = ({ uid, settings, templates = [], onBanner }) => {
  const [clientsCanEdit, setClientsCanEdit] = useState(settings.clientsCanEdit);
  const [cutoffMinutes, setCutoffMinutes] = useState(
    String(getEffectiveCutoffMinutes(settings))
  );
  const [reminderLeadMinutes, setReminderLeadMinutes] = useState(
    String(getEffectiveReminderLeadMinutes(settings))
  );
  const [whatsappWebMode, setWhatsappWebMode] = useState(settings.whatsappWebMode);
  const [siteBaseUrl, setSiteBaseUrl] = useState(settings.siteBaseUrl);
  const [ptWhatsappPhone, setPtWhatsappPhone] = useState(settings.ptWhatsappPhone || '');
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());
  const [ptAlertsEnabled, setPtAlertsEnabled] = useState(() => getPtAlertsPreference());
  const needsIosHomeScreen = isIosDevice() && !isStandalonePwa();

  useEffect(() => {
    setClientsCanEdit(settings.clientsCanEdit);
    setCutoffMinutes(String(getEffectiveCutoffMinutes(settings)));
    setReminderLeadMinutes(String(getEffectiveReminderLeadMinutes(settings)));
    setWhatsappWebMode(settings.whatsappWebMode);
    setSiteBaseUrl(settings.siteBaseUrl);
    setPtWhatsappPhone(settings.ptWhatsappPhone || '');
  }, [settings]);

  const parsedMinutes =
    cutoffMinutes.trim() === '' || Number.isNaN(Number(cutoffMinutes))
      ? 15
      : Math.max(0, Math.min(4320, Math.round(Number(cutoffMinutes))));

  const parsedReminderMinutes =
    reminderLeadMinutes.trim() === '' || Number.isNaN(Number(reminderLeadMinutes))
      ? 60
      : Math.max(5, Math.min(1440, Math.round(Number(reminderLeadMinutes))));

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Settings className="h-5 w-5 text-[#EAB308]" />
        <div>
          <h2 className="text-xl font-bold text-[#F4F4F5]">Definições do Estúdio</h2>
          <p className="text-xs text-[#A1A1AA]">
            Notificações na barra do telemóvel, regras de marcação, WhatsApp e links de acesso.
          </p>
        </div>
      </div>

      {/* Notificações na barra do telemóvel em destaque no topo */}
      <BrandCard highlight>
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 rounded-xl bg-[#3D3314] p-2 text-[#FACC15]">
                <Bell className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#F4F4F5]">
                  Notificações na Barra do Telemóvel (PT)
                </p>
                <p className="text-xs text-[#A1A1AA]">
                  Recebe um alerta imediato no telemóvel sempre que um aluno registar feedback,
                  avaliação, cancelar ou alterar o horário.
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              aria-label="Ativar alertas push do PT"
              checked={ptAlertsEnabled && notifPerm === 'granted'}
              onChange={async (e) => {
                const next = e.target.checked;
                if (next && notifPerm !== 'granted') {
                  const res = await requestNotificationPermission();
                  setNotifPerm(res);
                  if (res === 'granted') {
                    setPtAlertsEnabled(true);
                    savePtAlertsPreference(true);
                    onBanner('Notificações na barra do telemóvel ativadas!');
                  } else {
                    onBanner('Permissão de notificações não autorizada neste browser.');
                  }
                } else {
                  setPtAlertsEnabled(next);
                  savePtAlertsPreference(next);
                  onBanner(next ? 'Alertas do PT ativados.' : 'Alertas do PT desativados.');
                }
              }}
              className="mt-1 h-5 w-5 shrink-0 accent-[#EAB308]"
            />
          </div>

          {needsIosHomeScreen && (
            <p className="rounded-xl border border-[#EAB308]/40 bg-[#3D3314]/50 px-3 py-2 text-[11px] text-[#FDE68A]">
              No iPhone, para receber notificações na barra do telemóvel, adiciona primeiro a app ao
              ecrã principal (Partilhar → Adicionar ao ecrã principal) e abre-a pelo ícone.
            </p>
          )}

          {notifPerm === 'denied' && (
            <p className="rounded-xl border border-[#EF4444]/40 bg-[#3B1518]/50 px-3 py-2 text-[11px] text-[#FCA5A5]">
              As notificações estão bloqueadas nas definições deste browser. Toca no ícone do
              cadeado junto ao endereço do site e ativa &ldquo;Notificações&rdquo;.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {notifPerm !== 'granted' ? (
              <GoldButton
                onClick={async () => {
                  const res = await requestNotificationPermission();
                  setNotifPerm(res);
                  if (res === 'granted') {
                    setPtAlertsEnabled(true);
                    savePtAlertsPreference(true);
                    onBanner('Notificações na barra do telemóvel ativadas!');
                  } else {
                    onBanner('Permissão de notificações não autorizada neste browser.');
                  }
                }}
              >
                <Bell className="h-4 w-4" />
                {notifPerm === 'unsupported'
                  ? 'Não suportado neste browser'
                  : 'Ativar notificações no telemóvel'}
              </GoldButton>
            ) : (
              <>
                <StatusPill tone={ptAlertsEnabled ? 'green' : 'amber'}>
                  {ptAlertsEnabled ? 'Notificações ativas ✓' : 'Em pausa'}
                </StatusPill>
                <SecondaryButton
                  onClick={async () => {
                    await dispatchLocalPushNotification(
                      'New Shape · Teste de Alerta PT',
                      'As notificações na barra do telemóvel estão ativas!'
                    );
                    onBanner('Notificação de teste enviada para a barra do telemóvel.');
                  }}
                >
                  Testar notificação
                </SecondaryButton>
              </>
            )}
          </div>
        </div>
      </BrandCard>

      <BrandCard>
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-[#F4F4F5]">Clientes podem alterar o pedido</p>
              <p className="text-xs text-[#A1A1AA]">
                Mesmo depois de confirmado. A alteração volta à fila como &ldquo;Alterado&rdquo;.
              </p>
            </div>
            <input
              type="checkbox"
              checked={clientsCanEdit}
              onChange={(e) => setClientsCanEdit(e.target.checked)}
              className="h-5 w-5 accent-[#EAB308]"
            />
          </div>

          <div>
            <FieldLabel>Antecedência mínima antes do treino (minutos)</FieldLabel>
            <Input
              type="number"
              min={0}
              max={4320}
              value={cutoffMinutes}
              onChange={(e) => setCutoffMinutes(e.target.value)}
            />
            <p className="mt-1 text-[11px] text-[#A1A1AA]">
              Atual: <strong className="text-[#FACC15]">{formatCutoffLabel(parsedMinutes)}</strong> antes do treino
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[
                { mins: 15, label: '15 min' },
                { mins: 30, label: '30 min' },
                { mins: 60, label: '1h' },
                { mins: 120, label: '2h' },
                { mins: 720, label: '12h' },
                { mins: 0, label: 'Sem limite' },
              ].map((preset) => (
                <button
                  key={preset.mins}
                  type="button"
                  onClick={() => setCutoffMinutes(String(preset.mins))}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                    parsedMinutes === preset.mins
                      ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                      : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:border-[#EAB308] hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <FieldLabel>Antecedência padrão dos lembretes de treino dos alunos (minutos)</FieldLabel>
            <Input
              type="number"
              min={5}
              max={1440}
              value={reminderLeadMinutes}
              onChange={(e) => setReminderLeadMinutes(e.target.value)}
            />
            <p className="mt-1 text-[11px] text-[#A1A1AA]">
              Atual:{' '}
              <strong className="text-[#FACC15]">
                {formatLeadMinutesLabel(parsedReminderMinutes)}
              </strong>{' '}
              antes do treino (entre 5 min e 24h)
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[
                { mins: 15, label: '15 min' },
                { mins: 30, label: '30 min' },
                { mins: 45, label: '45 min' },
                { mins: 60, label: '1h' },
                { mins: 120, label: '2h' },
                { mins: 1440, label: '24h' },
              ].map((preset) => (
                <button
                  key={preset.mins}
                  type="button"
                  onClick={() => setReminderLeadMinutes(String(preset.mins))}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                    parsedReminderMinutes === preset.mins
                      ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                      : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:border-[#EAB308] hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-[#F4F4F5]">Sempre web.whatsapp.com</p>
              <p className="text-xs text-[#A1A1AA]">
                Útil no computador se a app WhatsApp Desktop não abrir diretamente.
              </p>
            </div>
            <input
              type="checkbox"
              checked={whatsappWebMode}
              onChange={(e) => setWhatsappWebMode(e.target.checked)}
              className="h-5 w-5 accent-[#EAB308]"
            />
          </div>

          <div>
            <FieldLabel>Telemóvel WhatsApp do PT (para avisos de cancelamento/alteração)</FieldLabel>
            <Input
              type="tel"
              value={ptWhatsappPhone}
              onChange={(e) => setPtWhatsappPhone(e.target.value)}
              placeholder="Ex: 912 345 678"
            />
            <p className="mt-1 text-[11px] text-[#A1A1AA]">
              Quando um aluno cancela ou altera o horário, a app abre logo o WhatsApp dirigido a este número.
            </p>
          </div>

          <div>
            <FieldLabel>Endereço do site nos links</FieldLabel>
            <Input
              value={siteBaseUrl}
              onChange={(e) => setSiteBaseUrl(e.target.value)}
              placeholder={DEFAULT_WEB_BASE_URL}
            />
          </div>

          <GoldButton
            fullWidth
            onClick={async () => {
              await repo.saveStudioSettings(uid, {
                ...settings,
                clientsCanEdit,
                cutoffHours: Math.floor(parsedMinutes / 60),
                cutoffMinutes: parsedMinutes,
                reminderLeadMinutes: parsedReminderMinutes,
                whatsappWebMode,
                siteBaseUrl: siteBaseUrl.trim() || window.location.origin || DEFAULT_WEB_BASE_URL,
                ptWhatsappPhone,
                seeded: true,
              });
              onBanner('Definições guardadas!');
            }}
          >
            Guardar definições
          </GoldButton>
        </div>
      </BrandCard>

      <PortalLinksCard
        uid={uid}
        settings={settings}
        templates={templates}
        showRegenerate
        onOpenWhatsApp={(phone, msg) => {
          const url = buildWhatsAppUrl(phone, msg, settings.whatsappWebMode);
          window.open(url, '_blank', 'noopener,noreferrer');
        }}
        onBanner={onBanner}
      />
    </div>
  );
};

export const PortalLinksCard: React.FC<{
  uid: string;
  settings: StudioSettingsRecord;
  templates?: MessageTemplateRecord[];
  showRegenerate?: boolean;
  onOpenWhatsApp: (phone: string | null, msg: string) => void;
  onBanner: (msg: string) => void;
}> = ({ uid, settings, templates = [], showRegenerate = false, onOpenWhatsApp, onBanner }) => {
  // Null while individual student accounts are switched off.
  const accounts = trainerAccounts(uid);
  const [regenerating, setRegenerating] = useState(false);
  const [confirmRegenOpen, setConfirmRegenOpen] = useState(false);
  const [syncingDomain, setSyncingDomain] = useState(false);
  const ptLink = buildPtPortalLink(settings.siteBaseUrl);
  const studentLink = buildStudentPortalLink(
    settings.siteBaseUrl,
    uid,
    settings.studentPortalCode
  );
  const studentInviteText = buildMessageFromTemplate(
    templates,
    'CONVITE_PORTAL_ALUNO',
    settings.siteBaseUrl,
    {
      ptUid: uid,
      studentPortalCode: settings.studentPortalCode,
    }
  ).replace(
    /\/aluno\?[^\s]+/,
    studentLink.replace(/^https?:\/\/[^/]+/, '')
  );
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const currentHost = typeof window !== 'undefined' ? window.location.host : '';
  const normalizedSavedBase = settings.siteBaseUrl.trim().replace(/\/+$/, '');
  const showDomainMismatch =
    currentOrigin.startsWith('https://') &&
    normalizedSavedBase.length > 0 &&
    normalizedSavedBase !== currentOrigin;

  const handleConfirmRegenerate = async () => {
    setRegenerating(true);
    try {
      await repo.regenerateStudentPortalCode(uid);
      setConfirmRegenOpen(false);
      onBanner('Novo Link do Aluno gerado! Partilha o novo link com os alunos.');
    } catch {
      onBanner('Não foi possível renovar o link. Tenta novamente.');
    } finally {
      setRegenerating(false);
    }
  };

  return (
    <BrandCard highlight>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link2 className="h-4 w-4 text-[#EAB308]" />
          <h3 className="text-sm font-bold text-[#FACC15]">Links de Acesso (PT e Aluno)</h3>
        </div>
        {showRegenerate && (
          <button
            type="button"
            disabled={regenerating}
            onClick={() => setConfirmRegenOpen(true)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#EAB308]/45 bg-[#242429] px-3 py-1.5 text-xs font-bold text-[#FACC15] hover:border-[#EAB308] hover:bg-[#3D3314] transition disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${regenerating ? 'animate-spin' : ''}`} />
            {regenerating ? 'A gerar...' : 'Renovar link aluno'}
          </button>
        )}
      </div>

      {showDomainMismatch && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F59E0B]/50 bg-[#3B2A10] px-3 py-2.5 text-xs text-[#FDE68A]">
          <span>
            Os links estão a usar <strong>{normalizedSavedBase}</strong> em vez do endereço atual (
            <strong>{currentHost}</strong>).
          </span>
          <button
            type="button"
            disabled={syncingDomain}
            onClick={async () => {
              setSyncingDomain(true);
              try {
                await repo.saveStudioSettings(uid, {
                  ...settings,
                  siteBaseUrl: currentOrigin,
                });
                onBanner(`Links atualizados para ${currentHost}!`);
              } finally {
                setSyncingDomain(false);
              }
            }}
            className="rounded-lg bg-[#EAB308] px-2.5 py-1 text-xs font-bold text-[#121214] hover:bg-[#FACC15]"
          >
            {syncingDomain ? 'A atualizar...' : `Usar ${currentHost}`}
          </button>
        </div>
      )}

      <div className="mt-3 space-y-3">
        <div className="rounded-xl border border-[#323238] bg-[#242429]/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-[#F4F4F5]">Link do PT (Painel de Gestão)</p>
              <p className="mt-0.5 truncate text-[11px] font-mono text-[#A1A1AA]">{ptLink}</p>
            </div>
            <SecondaryButton
              onClick={async () => {
                await navigator.clipboard.writeText(ptLink);
                onBanner('Link do PT copiado!');
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              Copiar PT
            </SecondaryButton>
          </div>
        </div>

        <div className="rounded-xl border border-[#EAB308]/40 bg-[#242429]/80 p-3">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#FACC15]">
              Link do Aluno (Entrada direta só com telemóvel)
            </p>
            <p className="mt-0.5 break-all text-[11px] font-mono text-[#F4F4F5]">
              {settings.studentPortalCode
                ? studentLink
                : 'A gerar código de acesso do aluno...'}
            </p>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <SecondaryButton
              disabled={!settings.studentPortalCode}
              onClick={async () => {
                await navigator.clipboard.writeText(studentLink);
                onBanner('Link do Aluno copiado!');
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              Copiar Link Aluno
            </SecondaryButton>
            <GoldButton
              disabled={!settings.studentPortalCode}
              onClick={() => onOpenWhatsApp(null, studentInviteText)}
            >
              <Share2 className="h-3.5 w-3.5" />
              Enviar no WhatsApp
            </GoldButton>
            <a
              href="/guia-do-aluno-new-shape.pdf"
              download="Guia-do-Aluno-New-Shape.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#323238] bg-[#242429] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#F4F4F5] transition hover:border-[#EAB308] hover:text-[#FACC15]"
            >
              <Download className="h-3.5 w-3.5 text-[#EAB308]" />
              Guia do Aluno (PDF)
            </a>
          </div>
        </div>
        {accounts && (
          <StudentAccountLinks
            accessLink={accounts.accessLink(settings.siteBaseUrl)}
            onCreateInvite={() => accounts.registrationLink(settings.siteBaseUrl)}
            onOpenWhatsApp={onOpenWhatsApp}
            onBanner={onBanner}
          />
        )}
        {accounts && (
          <StudentTransitionPanel
            loadStatus={accounts.status}
            closeSharedAccess={accounts.closeSharedAccess}
            onBanner={onBanner}
          />
        )}
      </div>

      <Modal
        open={confirmRegenOpen}
        title="Renovar Link do Aluno?"
        subtitle="Esta ação gera um novo código de acesso para o estúdio"
        onClose={() => {
          if (!regenerating) setConfirmRegenOpen(false);
        }}
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-[#D4D4D8]">
            Ao renovar o link, é criado um novo código de estúdio. Os links antigos já enviados aos
            alunos deixam de abrir o portal e terás de partilhar o novo link.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <SecondaryButton
              disabled={regenerating}
              onClick={() => setConfirmRegenOpen(false)}
            >
              Cancelar
            </SecondaryButton>
            <GoldButton
              disabled={regenerating}
              onClick={handleConfirmRegenerate}
            >
              <RefreshCw className={`h-4 w-4 ${regenerating ? 'animate-spin' : ''}`} />
              {regenerating ? 'A renovar...' : 'Sim, renovar link'}
            </GoldButton>
          </div>
        </div>
      </Modal>
    </BrandCard>
  );
};

const TemplateEditorCard: React.FC<{
  template: MessageTemplateRecord;
  uid: string;
  settings: StudioSettingsRecord;
  activeWeekLabel: string;
  onSave: (body: string) => Promise<void>;
  onReset: () => Promise<void>;
}> = ({ template, uid, settings, activeWeekLabel, onSave, onReset }) => {
  const [body, setBody] = useState(template.body);

  useEffect(() => {
    setBody(template.body);
  }, [template.body]);

  const allTags = [
    '{nome}',
    '{treinos}',
    '{link}',
    '{semana}',
    '{mes}',
    '{valor}',
    '{duracao}',
    '{data}',
    '{dias}',
    '{idade}',
  ];
  const relevantTags = allTags.filter(
    (tag) => template.defaultBody.includes(tag) || template.description.includes(tag)
  );
  const visibleTags = relevantTags.length > 0 ? relevantTags : ['{nome}', '{treinos}', '{link}', '{semana}'];

  const preview = body
    .replaceAll('{nome}', 'Ana')
    .replaceAll('{treinos}', '• Segunda, 16 Nov – 18h00\n• Quarta, 18 Nov – 19h00')
    .replaceAll(
      '{link}',
      buildStudentPortalLink(settings.siteBaseUrl, uid, settings.studentPortalCode, '2026-w47')
    )
    .replaceAll('{semana}', activeWeekLabel)
    .replaceAll('{mes}', 'Dez 2026')
    .replaceAll('{valor}', ' (€65)')
    .replaceAll('{duracao}', '6 meses')
    .replaceAll('{data}', '15/01/2027')
    .replaceAll('{dias}', '10')
    .replaceAll('{idade}', '32');

  return (
    <BrandCard>
      <h3 className="text-sm font-bold text-[#FACC15]">{template.title}</h3>
      <p className="text-xs text-[#A1A1AA]">{template.description}</p>
      <div className="mt-3">
        <Textarea rows={template.defaultBody.length > 260 ? 6 : 3} value={body} onChange={(e) => setBody(e.target.value)} />
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {visibleTags.map((tag) => (
          <button
            key={tag}
            type="button"
            onClick={() => setBody((b) => `${b} ${tag}`)}
            className="rounded-lg border border-[#323238] bg-[#242429] px-2.5 py-1 text-xs font-mono text-[#FACC15] hover:border-[#EAB308]"
          >
            {tag}
          </button>
        ))}
      </div>
      <div className="mt-3">
        <p className="text-[11px] font-semibold text-[#A1A1AA] mb-1">Pré-visualização</p>
        <pre className="whitespace-pre-wrap rounded-xl bg-[#242429] p-3 text-xs text-[#F4F4F5] font-sans">
          {preview}
        </pre>
      </div>
      <div className="mt-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            setBody(template.defaultBody);
            onReset();
          }}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#A1A1AA] hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Repor original
        </button>
        <GoldButton onClick={() => onSave(body)}>
          <Clock className="hidden" />
          Guardar
        </GoldButton>
      </div>
    </BrandCard>
  );
};

const FixedScheduleManagerModal: React.FC<{
  clients: ClientRecord[];
  initialClientId?: string;
  onClose: () => void;
  onSaveClient: (client: ClientRecord, slots: string[]) => Promise<void>;
}> = ({ clients, initialClientId, onClose, onSaveClient }) => {
  const activeClients = useMemo(
    () =>
      clients
        .filter((c) => c.active)
        .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())),
    [clients]
  );

  const [selectedClientId, setSelectedClientId] = useState<string>(
    initialClientId || activeClients[0]?.id || ''
  );
  const selectedClient = activeClients.find((c) => c.id === selectedClientId) || null;
  const [draftSlots, setDraftSlots] = useState<string[]>(
    normalizeFixedSlots(selectedClient?.fixedSlots)
  );
  const [dayOfWeek, setDayOfWeek] = useState<number>(1);
  const [timeStr, setTimeStr] = useState<string>('09:00');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const c = activeClients.find((x) => x.id === selectedClientId);
    setDraftSlots(normalizeFixedSlots(c?.fixedSlots));
  }, [selectedClientId, activeClients]);

  return (
    <Modal open title="Gerir Pessoas com Dias Fixos" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-xs text-[#A1A1AA]">
          Escolhe o aluno e define os seus dias e horas fixas. As marcações serão criadas
          automaticamente todas as semanas como{' '}
          <strong className="text-[#F4F4F5]">Por confirmar</strong> para o PT confirmar.
        </p>

        {activeClients.length === 0 ? (
          <p className="text-sm text-[#A1A1AA]">Sem alunos ativos para configurar.</p>
        ) : (
          <>
            <div>
              <FieldLabel>Aluno</FieldLabel>
              <select
                value={selectedClientId}
                onChange={(e) => setSelectedClientId(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#323238] bg-[#242429] px-3 py-2 text-sm text-[#F4F4F5] focus:border-[#EAB308] focus:outline-none"
              >
                {activeClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {(c.fixedSlots?.length ?? 0) > 0
                      ? ` (${c.fixedSlots!.length} fixo${c.fixedSlots!.length > 1 ? 's' : ''})`
                      : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <FieldLabel>Horários fixos definidos ({draftSlots.length})</FieldLabel>
              {draftSlots.length === 0 ? (
                <p className="text-xs text-[#A1A1AA]">
                  Nenhum dia fixo adicionado para este aluno.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {draftSlots.map((slot) => (
                    <span
                      key={slot}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAB308]/50 bg-[#3D3314]/60 px-3 py-1.5 text-xs font-bold text-[#FACC15]"
                    >
                      {formatFixedSlot(slot)}
                      <button
                        type="button"
                        aria-label={`Remover ${formatFixedSlot(slot)}`}
                        onClick={() =>
                          setDraftSlots((prev) => prev.filter((item) => item !== slot))
                        }
                        className="rounded-full p-0.5 text-[#FACC15] hover:bg-[#121214]/40"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[130px] flex-1">
                <FieldLabel>Dia da semana</FieldLabel>
                <select
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(Number(e.target.value))}
                  className="min-h-[44px] w-full rounded-xl border border-[#323238] bg-[#242429] px-3 py-2 text-sm text-[#F4F4F5] focus:border-[#EAB308] focus:outline-none"
                >
                  {FIXED_DAY_OPTIONS.map((d) => (
                    <option key={d.dayOfWeek} value={d.dayOfWeek}>
                      {d.full}
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-[120px]">
                <FieldLabel>Hora</FieldLabel>
                <Input
                  type="time"
                  value={timeStr}
                  onChange={(e) => setTimeStr(e.target.value)}
                />
              </div>
              <SecondaryButton
                onClick={() => {
                  if (!timeStr) return;
                  setDraftSlots((prev) => normalizeFixedSlots([...prev, `${dayOfWeek}|${timeStr}`]));
                }}
              >
                <Plus className="h-4 w-4" />
                Adicionar
              </SecondaryButton>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <SecondaryButton onClick={onClose}>Fechar</SecondaryButton>
              <GoldButton
                disabled={!selectedClient || saving}
                onClick={async () => {
                  if (!selectedClient) return;
                  setSaving(true);
                  try {
                    await onSaveClient(selectedClient, draftSlots);
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                <Check className="h-4 w-4" />
                {saving ? 'A guardar...' : 'Guardar Dias Fixos'}
              </GoldButton>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};

