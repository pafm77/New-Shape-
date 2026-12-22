import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Cake,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Dumbbell,
  FileText,
  History,
  KeyRound,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  Play,
  Plus,
  RefreshCw,
  Scale,
  Send,
  Settings,
  Square,
  Timer,
  Trophy,
  UserCheck,
  Users,
  Zap,
} from 'lucide-react';
import {
  AnnouncementReadRecord,
  BookingRecord,
  ClientRecord,
  FidelizacaoRecord,
  formatBlockItemLabel,
  formatIsoDatePt,
  groupWorkoutPlanItems,
  isOtherNonPayingClient,
  isWorkoutPlanAvailableToStudent,
  PaymentRecord,
  PhysicalAssessmentRecord,
  StudioAnnouncementRecord,
  StudioSettingsRecord,
  TrainingSessionRecord,
  TrainingWeekRecord,
  WaitlistEntryRecord,
  WeekResponseRecord,
  WorkoutFeedbackRecord,
  WorkoutLoadLogRecord,
  WorkoutPlanItemRecord,
  WorkoutPlanRecord,
  isPtOnlyPersonalSession,
} from '../types/studio';
import {
  buildRecentMonthOptions,
  buildWhatsAppUrl,
  findActiveCurrentMonthPayment,
  formatFixedSlotsSummary,
  formatPhoneDisplay,
  formatShortDate,
  filterStudentBookingWeeks,
  getClientFidelizacaoStatus,
  getEffectiveReminderLeadMinutes,
  getStudentBookingTargetDate,
  isSundayDate,
  pickStudentDefaultWeek,
} from '../data/seedCatalog';
import * as repo from '../services/firestoreRepository';
import {
  dispatchLocalPushNotification,
  formatLeadMinutesLabel,
  getNotificationPermission,
  getReminderPreferences,
  requestNotificationPermission,
  saveReminderPreferences,
  scheduleConfirmedWorkoutReminders,
} from '../services/notificationService';
import { isIosDevice, isStandalonePwa } from '../services/pwaInstall';
import {
  hashStudentPin,
  isValidFourDigitPin,
  normalizePinInput,
  verifyStudentPin,
} from '../services/pinCrypto';
import { StudentAgendaSection } from './StudentAgendaSection';
import { ChristmasDailyPopup } from './ChristmasDailyPopup';
import { scrollPageToTop } from './ScrollToTopButton';
import { NewShapeLogo } from './NewShapeLogo';
import {
  ExerciseLastLoadBadge,
  resolveLastExerciseLoad,
} from './ExerciseLastLoadBadge';
import {
  BrandCard,
  EmptyState,
  FieldLabel,
  GoldButton,
  Input,
  Modal,
  SecondaryButton,
  StatusPill,
} from './UiPrimitives';
import { StudentInstallBanner } from './StudentInstallBanner';

const AssessmentDashboard = lazy(() =>
  import('./PtAssessmentSection').then((m) => ({ default: m.AssessmentDashboard }))
);
const NewAssessmentModal = lazy(() =>
  import('./PtAssessmentSection').then((m) => ({ default: m.NewAssessmentModal }))
);
const StrengthEvolutionChartCard = lazy(() =>
  import('./StudentProgressCharts').then((m) => ({ default: m.StrengthEvolutionChartCard }))
);
const StudentConsistencyCard = lazy(() =>
  import('./StudentProgressCharts').then((m) => ({ default: m.StudentConsistencyCard }))
);
const ExerciseProgressModal = lazy(() =>
  import('./ExerciseProgressModal').then((m) => ({ default: m.ExerciseProgressModal }))
);
import {
  BirthDateMandatoryModal,
  PostWorkoutFeedbackModal,
  StudentAchievementsCard,
  StudentMonthlyFeeCard,
  StudioAnnouncementsBanner,
  WeeklyGoalStreakCard,
  formatBirthDatePt,
  parseBirthDate,
} from './StudentEngagementWidgets';
import {
  ActiveWorkoutHudCard,
  ActiveWorkoutSummaryData,
  ActiveWorkoutSummaryModal,
  BrokenPrRecord,
  parseRepAverage,
} from './ActiveWorkoutSummaryModal';
import { openStudentEvolutionPdfReport } from '../services/evolutionReportGenerator';

interface StudentPortalProps {
  uid: string;
  client: ClientRecord;
  weeks: TrainingWeekRecord[];
  sessions: TrainingSessionRecord[];
  bookings: BookingRecord[];
  waitlistEntries: WaitlistEntryRecord[];
  weekResponses: WeekResponseRecord[];
  payments: PaymentRecord[];
  fidelizacoes: FidelizacaoRecord[];
  workoutPlans: WorkoutPlanRecord[];
  workoutPlanItems: WorkoutPlanItemRecord[];
  workoutLoadLogs: WorkoutLoadLogRecord[];
  assessments: PhysicalAssessmentRecord[];
  studioAnnouncements?: StudioAnnouncementRecord[];
  announcementReads?: AnnouncementReadRecord[];
  workoutFeedback?: WorkoutFeedbackRecord[];
  settings: StudioSettingsRecord;
  initialWeekSlug?: string;
  showInstallPrompt?: boolean;
  onUpdateStudentPin: (loginPinHash: string) => Promise<void>;
  onSwitchStudent: () => void;
  onSwitchToPt?: () => void;
  onSignOut: () => void;
  onBanner: (msg: string) => void;
  onTabChange?: (tab: StudentTab) => void;
  onRefreshTab?: (tab: StudentTab) => void;
  paymentsLoaded?: boolean;
  achievementDataReady?: boolean;
  onLoadAchievementData?: () => void;
}

export type StudentTab = 'agenda' | 'treino' | 'avaliacao';

function localCalendarDay() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

export const StudentPortal: React.FC<StudentPortalProps> = ({
  uid,
  client,
  weeks,
  sessions,
  bookings,
  waitlistEntries,
  weekResponses,
  payments,
  fidelizacoes,
  workoutPlans,
  workoutPlanItems,
  workoutLoadLogs,
  assessments,
  studioAnnouncements = [],
  announcementReads = [],
  workoutFeedback = [],
  settings,
  initialWeekSlug,
  showInstallPrompt = false,
  onUpdateStudentPin,
  onSwitchStudent,
  onSwitchToPt,
  onSignOut,
  onBanner,
  onTabChange,
  onRefreshTab,
  paymentsLoaded = true,
  achievementDataReady = false,
  onLoadAchievementData,
}) => {
  const [tab, setTab] = useState<StudentTab>('agenda');
  const achievementContext = JSON.stringify([uid, client.id]);
  const [openAchievementContext, setOpenAchievementContext] = useState<string | null>(null);
  const achievementsOpen = openAchievementContext === achievementContext;
  useEffect(() => {
    onTabChange?.(tab);
    scrollPageToTop(false);
  }, [tab, onTabChange]);
  const [showNewAssessmentModal, setShowNewAssessmentModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showBillingModal, setShowBillingModal] = useState(false);
  const [pinFormMode, setPinFormMode] = useState<'idle' | 'create' | 'change' | 'remove'>('idle');
  const [pinCurrent, setPinCurrent] = useState('');
  const [pinNew, setPinNew] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSaving, setPinSaving] = useState(false);
  const [birthDateDraft, setBirthDateDraft] = useState(client.birthDate || '');
  const [savingBirthDate, setSavingBirthDate] = useState(false);
  const [feedbackTarget, setFeedbackTarget] = useState<{
    planId: string;
    planTitle: string;
  } | null>(null);
  const [historyTarget, setHistoryTarget] = useState<{
    exerciseId: string;
    exerciseName: string;
  } | null>(null);

  useEffect(() => {
    setBirthDateDraft(client.birthDate || '');
  }, [client.id, client.birthDate]);
  const firstName = client.name.trim().split(/\s+/)[0] || client.name;
  const weeklyLimit = client.weeklySessionLimit ?? 0;

  // Push / local training reminders
  const studioDefaultLeadMins = getEffectiveReminderLeadMinutes(settings);
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());
  const [reminderEnabled, setReminderEnabled] = useState(
    () => getReminderPreferences(studioDefaultLeadMins).enabled
  );
  const [hasCustomLead, setHasCustomLead] = useState(
    () => getReminderPreferences(studioDefaultLeadMins).hasCustomLead
  );
  const [reminderLeadMins, setReminderLeadMins] = useState(
    () => getReminderPreferences(studioDefaultLeadMins).leadMinutes
  );

  useEffect(() => {
    if (!hasCustomLead) {
      setReminderLeadMins(studioDefaultLeadMins);
    }
  }, [studioDefaultLeadMins, hasCustomLead]);

  // WhatsApp prompt modal after cancelling or modifying schedule
  const [whatsAppAlertModal, setWhatsAppAlertModal] = useState<{
    title: string;
    subtitle: string;
    message: string;
  } | null>(null);

  // Active workout execution state (captures last-workout baseline loads per item)
  const [executingPlanId, setExecutingPlanId] = useState<string | null>(null);
  const [workoutStartedAt, setWorkoutStartedAt] = useState<number>(0);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [baselineLoads, setBaselineLoads] = useState<Record<string, string>>({});
  const [completedItemIds, setCompletedItemIds] = useState<Set<string>>(new Set());
  const [completedSetKeys, setCompletedSetKeys] = useState<Set<string>>(new Set());
  const [sessionBrokenPrs, setSessionBrokenPrs] = useState<BrokenPrRecord[]>([]);
  const [workoutSummary, setWorkoutSummary] = useState<ActiveWorkoutSummaryData | null>(null);
  const [restSecondsLeft, setRestSecondsLeft] = useState<number>(0);
  const restIntervalRef = useRef<number | null>(null);
  const [collapsedPlanIds, setCollapsedPlanIds] = useState<Set<string>>(() => new Set());

  const parseLoadNum = (raw?: string | null): number | null => {
    if (!raw) return null;
    const m = raw.replace(',', '.').match(/\d+(\.\d+)?/);
    if (!m) return null;
    const v = Number(m[0]);
    return Number.isFinite(v) && v > 0 ? v : null;
  };

  const previousPrByExercise = useMemo(() => {
    const map = new Map<string, number>();
    workoutLoadLogs
      .filter((l) => l.clientId === client.id && l.numericKg > 0)
      .forEach((l) => {
        const k = l.exerciseName.trim().toLowerCase();
        if (!k) return;
        const cur = map.get(k);
        if (cur === undefined || l.numericKg > cur) map.set(k, l.numericKg);
      });
    const clientPlanIds = new Set(
      workoutPlans.filter((p) => p.clientId === client.id).map((p) => p.id)
    );
    workoutPlanItems
      .filter((it) => clientPlanIds.has(it.planId))
      .forEach((it) => {
        const k = it.exerciseName.trim().toLowerCase();
        if (!k) return;
        [parseLoadNum(it.loadKg), parseLoadNum(it.lastLoadKg)].forEach((v) => {
          if (v !== null) {
            const cur = map.get(k);
            if (cur === undefined || v > cur) map.set(k, v);
          }
        });
      });
    return map;
  }, [workoutLoadLogs, workoutPlans, workoutPlanItems, client.id]);

  useEffect(() => {
    if (!executingPlanId || workoutStartedAt <= 0) {
      setElapsedSeconds(0);
      return;
    }
    const tick = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - workoutStartedAt) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [executingPlanId, workoutStartedAt]);

  const togglePlanCollapsed = (planId: string) => {
    setCollapsedPlanIds((prev) => {
      const next = new Set(prev);
      if (next.has(planId)) next.delete(planId);
      else next.add(planId);
      return next;
    });
  };

  const visibleSessions = useMemo(
    () => sessions.filter((s) => !isPtOnlyPersonalSession(s)),
    [sessions]
  );
  const visibleSessionIds = useMemo(
    () => new Set(visibleSessions.map((s) => s.id)),
    [visibleSessions]
  );
  const visibleBookings = useMemo(
    () => bookings.filter((b) => visibleSessionIds.has(b.sessionId)),
    [bookings, visibleSessionIds]
  );

  useEffect(() => {
    if (!reminderEnabled || notifPerm !== 'granted') return;
    return scheduleConfirmedWorkoutReminders(client.id, bookings, visibleSessions, reminderLeadMins);
  }, [reminderEnabled, notifPerm, client.id, bookings, visibleSessions, reminderLeadMins]);

  useEffect(() => {
    if (restSecondsLeft <= 0) {
      if (restIntervalRef.current) {
        window.clearInterval(restIntervalRef.current);
        restIntervalRef.current = null;
      }
      return;
    }
    if (!restIntervalRef.current) {
      restIntervalRef.current = window.setInterval(() => {
        setRestSecondsLeft((prev) => {
          if (prev <= 1) {
            if (restIntervalRef.current) {
              window.clearInterval(restIntervalRef.current);
              restIntervalRef.current = null;
            }
            if (notifPerm === 'granted') {
              void dispatchLocalPushNotification(
                'Descanso terminado · New Shape',
                'Hora da próxima série! Bora 💪',
                'newshape-rest-timer'
              );
            }
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (restIntervalRef.current) {
        window.clearInterval(restIntervalRef.current);
        restIntervalRef.current = null;
      }
    };
  }, [restSecondsLeft > 0, notifPerm]);

  const startRestTimer = (seconds: number) => {
    const safeSec = Math.max(10, Math.min(600, seconds || 60));
    setRestSecondsLeft(safeSec);
  };

  const startWorkoutExecution = (planId: string, items: WorkoutPlanItemRecord[]) => {
    const snapshot: Record<string, string> = {};
    items.forEach((it) => {
      snapshot[it.id] = (it.loadKg || it.lastLoadKg || '').trim();
    });
    setBaselineLoads(snapshot);
    setCompletedItemIds(new Set());
    setCompletedSetKeys(new Set());
    setSessionBrokenPrs([]);
    setWorkoutStartedAt(Date.now());
    setElapsedSeconds(0);
    setExecutingPlanId(planId);
    onBanner('Treino ativo iniciado! Marca cada série (S1, S2...) para controlar o descanso.');
  };

  const computePlanMetrics = (planItems: WorkoutPlanItemRecord[]) => {
    let totalSets = 0;
    let doneSets = 0;
    let totalVolumeKg = 0;
    planItems.forEach((it) => {
      const setsCount = Math.max(1, Math.min(12, it.sets || 1));
      totalSets += setsCount;
      let itemDone = 0;
      if (completedItemIds.has(it.id)) {
        itemDone = setsCount;
      } else {
        for (let s = 1; s <= setsCount; s++) {
          if (completedSetKeys.has(`${it.id}:${s}`)) itemDone += 1;
        }
      }
      doneSets += itemDone;
      if (itemDone > 0) {
        const kg = parseLoadNum(it.loadKg) ?? parseLoadNum(it.lastLoadKg) ?? 0;
        const repsUsed = parseRepAverage((it.lastRepsDone || '').trim() || it.reps);
        totalVolumeKg += kg * itemDone * repsUsed;
      }
    });
    const doneExercises = planItems.filter((it) => completedItemIds.has(it.id)).length;
    return { totalSets, doneSets, doneExercises, totalVolumeKg };
  };

  const finishActiveWorkout = (plan: WorkoutPlanRecord) => {
    const planItems = workoutPlanItems
      .filter((i) => i.planId === plan.id)
      .sort((a, b) => a.orderIndex - b.orderIndex);
    const m = computePlanMetrics(planItems);
    setWorkoutSummary({
      planId: plan.id,
      planTitle: plan.title,
      durationSeconds: elapsedSeconds,
      completedSets: m.doneSets,
      totalSets: m.totalSets,
      completedExercises: m.doneExercises,
      totalExercises: planItems.length,
      totalVolumeKg: m.totalVolumeKg,
      brokenPrs: sessionBrokenPrs,
    });
    setExecutingPlanId(null);
    setWorkoutStartedAt(0);
    setRestSecondsLeft(0);
  };

  const toggleSingleSet = (item: WorkoutPlanItemRecord, setNum: number, isSupersetNonLast: boolean) => {
    const totalSets = Math.max(1, Math.min(12, item.sets || 1));
    const key = `${item.id}:${setNum}`;
    const wasDone = completedSetKeys.has(key);
    const nextKeys = new Set(completedSetKeys);
    if (wasDone) nextKeys.delete(key);
    else nextKeys.add(key);
    setCompletedSetKeys(nextKeys);

    let allDone = true;
    for (let s = 1; s <= totalSets; s++) {
      if (!nextKeys.has(`${item.id}:${s}`)) {
        allDone = false;
        break;
      }
    }
    setCompletedItemIds((prev) => {
      const next = new Set(prev);
      if (allDone) next.add(item.id);
      else next.delete(item.id);
      return next;
    });
    if (!wasDone && !isSupersetNonLast && item.restSeconds > 0) {
      startRestTimer(item.restSeconds);
    }
  };

  const toggleWholeExercise = (item: WorkoutPlanItemRecord) => {
    const totalSets = Math.max(1, Math.min(12, item.sets || 1));
    const wasDone = completedItemIds.has(item.id);
    setCompletedItemIds((prev) => {
      const next = new Set(prev);
      if (wasDone) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
    setCompletedSetKeys((prev) => {
      const next = new Set(prev);
      for (let s = 1; s <= totalSets; s++) {
        const k = `${item.id}:${s}`;
        if (wasDone) next.delete(k);
        else next.add(k);
      }
      return next;
    });
  };

  const [todayIso, setTodayIso] = useState(localCalendarDay);
  useEffect(() => {
    // Recapture the local day at midnight, including after a suspended tab wakes.
    let timer: number;
    const updateDay = () => {
      window.clearTimeout(timer);
      setTodayIso(localCalendarDay());
      const midnight = new Date();
      midnight.setHours(24, 0, 0, 0);
      timer = window.setTimeout(updateDay, Math.max(100, midnight.getTime() - Date.now()));
    };
    updateDay();
    document.addEventListener('visibilitychange', updateDay);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', updateDay);
    };
  }, []);

  const currentCalendarDate = useMemo(() => {
    const [y, m, day] = todayIso.split('-').map(Number);
    return new Date(y, (m || 1) - 1, day || 1, 12, 0, 0, 0);
  }, [todayIso]);

  const isSundayBookingMode = useMemo(
    () => isSundayDate(currentCalendarDate),
    [currentCalendarDate]
  );

  const bookingTargetDate = useMemo(
    () => getStudentBookingTargetDate(currentCalendarDate),
    [currentCalendarDate]
  );

  const allPublishedWeeks = useMemo(
    () => weeks.filter((w) => w.published),
    [weeks]
  );

  const publishedWeeks = useMemo(
    () => filterStudentBookingWeeks(allPublishedWeeks, currentCalendarDate),
    [allPublishedWeeks, currentCalendarDate]
  );

  const defaultWeek = useMemo(
    () => pickStudentDefaultWeek(allPublishedWeeks, currentCalendarDate),
    [allPublishedWeeks, currentCalendarDate]
  );
  const userSelectedWeekRef = useRef(false);
  const [selectedWeekKey, setSelectedWeekKey] = useState(() => {
    if (initialWeekSlug) {
      const match = publishedWeeks.find(
        (w) => w.weekKey.toLowerCase() === initialWeekSlug.toLowerCase()
      );
      if (match) return match.weekKey;
    }
    return defaultWeek?.weekKey || '';
  });

  useEffect(() => {
    userSelectedWeekRef.current = false;
  }, [todayIso]);

  useEffect(() => {
    if (publishedWeeks.length === 0) {
      if (selectedWeekKey) setSelectedWeekKey('');
      return;
    }
    const stillValid = publishedWeeks.some((w) => w.weekKey === selectedWeekKey);
    if (!userSelectedWeekRef.current || !stillValid) {
      const match = initialWeekSlug
        ? publishedWeeks.find(
            (w) => w.weekKey.toLowerCase() === initialWeekSlug.toLowerCase()
          )
        : undefined;
      const targetKey =
        match?.weekKey || defaultWeek?.weekKey || '';
      if (targetKey && targetKey !== selectedWeekKey) {
        setSelectedWeekKey(targetKey);
      }
    }
  }, [publishedWeeks, defaultWeek, selectedWeekKey, initialWeekSlug, todayIso]);

  const handleSelectWeekKey = (weekKey: string) => {
    userSelectedWeekRef.current = true;
    setSelectedWeekKey(weekKey);
  };

  const selectedIndex = publishedWeeks.findIndex((w) => w.weekKey === selectedWeekKey);
  const activeWeekIdx = selectedIndex >= 0 ? selectedIndex
    : Math.max(0, publishedWeeks.findIndex((w) => w.weekKey === defaultWeek?.weekKey));
  const activeWeek = publishedWeeks[activeWeekIdx] ?? null;

  const clientWeekBookings = useMemo(
    () =>
      activeWeek
        ? bookings.filter(
            (b) =>
              b.weekKey === activeWeek.weekKey &&
              b.clientId === client.id &&
              b.status !== 'CANCELLED' &&
              visibleSessionIds.has(b.sessionId)
          )
        : [],
    [bookings, activeWeek, client.id, visibleSessionIds]
  );

  const [draftSessionIds, setDraftSessionIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    setDraftSessionIds(new Set(clientWeekBookings.map((b) => b.sessionId)));
  }, [activeWeek?.weekKey, client.id, bookings]);

  const weekResponse = activeWeek
    ? weekResponses.find(
        (r) => r.weekKey === activeWeek.weekKey && r.clientId === client.id
      )
    : undefined;

  const clientPlans = useMemo(
    () =>
      workoutPlans.filter(
        (p) => p.clientId === client.id && isWorkoutPlanAvailableToStudent(p, todayIso)
      ),
    [workoutPlans, client.id, todayIso]
  );

  const clientAssessments = useMemo(
    () =>
      assessments
        .filter((a) => a.clientId === client.id)
        .sort((a, b) => a.dateMillis - b.dateMillis),
    [assessments, client.id]
  );

  const clientPayments = useMemo(
    () => payments.filter((p) => p.clientId === client.id),
    [payments, client.id]
  );

  const clientFidelizacoes = useMemo(
    () => fidelizacoes.filter((f) => f.clientId === client.id),
    [fidelizacoes, client.id]
  );

  const navItems: {
    id: StudentTab;
    label: string;
    mobileLabel: string;
    icon: React.ReactNode;
    badge?: number;
  }[] = [
    {
      id: 'agenda',
      label: 'Agenda',
      mobileLabel: 'Agenda',
      icon: <Calendar className="h-4 w-4" />,
    },
    {
      id: 'treino',
      label: 'Treino',
      mobileLabel: 'Treino',
      icon: <Dumbbell className="h-4 w-4" />,
    },
    {
      id: 'avaliacao',
      label: 'Avaliação',
      mobileLabel: 'Avaliação',
      icon: <Scale className="h-4 w-4" />,
    },
  ];

  const currentMonth = useMemo(() => buildRecentMonthOptions()[0], []);
  const clientFidStatus = useMemo(
    () => getClientFidelizacaoStatus(client, clientFidelizacoes),
    [client, clientFidelizacoes]
  );
  const monthPaid = useMemo(
    () =>
      findActiveCurrentMonthPayment(
        client,
        clientPayments,
        clientFidelizacoes,
        currentMonth.monthYear
      ),
    [client, clientPayments, clientFidelizacoes, currentMonth.monthYear]
  );

  return (
    <div className="min-h-screen bg-[#121214] text-[#F4F4F5] pb-28 lg:pb-0 lg:flex">
      {/* Desktop Sidebar — Idêntica ao Painel PT */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#323238] bg-[#18181B] p-4">
        <div className="mb-6">
          <NewShapeLogo compact />
          <p className="mt-2 truncate text-xs font-semibold text-[#FACC15]">
            Olá, {firstName}!
          </p>
          <p className="truncate text-[11px] text-[#A1A1AA]">{client.name}</p>
        </div>

        <nav className="flex-1 flex flex-col justify-center space-y-1.5">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              aria-current={tab === item.id ? "page" : undefined}
              className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-bold transition ${
                tab === item.id
                  ? 'bg-[#EAB308] text-[#121214]'
                  : 'text-[#A1A1AA] hover:bg-[#242429] hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                {item.icon}
                {item.label}
              </span>
              {item.badge !== undefined && item.badge > 0 && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                    tab === item.id
                      ? 'bg-[#121214] text-[#FACC15]'
                      : 'bg-[#EAB308] text-[#121214]'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="mt-4 space-y-2 border-t border-[#323238] pt-4">
          <button
            type="button"
            onClick={() => {
              setNotifPerm(getNotificationPermission());
              setShowSettingsModal(true);
            }}
            className="flex w-full items-center justify-between rounded-xl border border-[#323238] bg-[#242429] px-3 py-2 text-xs font-bold text-[#F4F4F5] hover:border-[#EAB308]"
          >
            <span className="flex items-center gap-2">
              <Settings className="h-4 w-4 text-[#EAB308]" />
              Definições
            </span>
            {notifPerm === 'granted' && reminderEnabled && (
              <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
            )}
          </button>
          <button
            type="button"
            onClick={onSwitchStudent}
            className="flex w-full items-center gap-2 rounded-xl border border-[#323238] bg-[#242429] px-3 py-2 text-xs font-bold text-[#F4F4F5] hover:border-[#EAB308]"
          >
            <Users className="h-4 w-4 text-[#EAB308]" />
            Mudar de aluno
          </button>
          {onSwitchToPt && (
            <button
              type="button"
              onClick={onSwitchToPt}
              className="flex w-full items-center gap-2 rounded-xl border border-[#323238] bg-[#242429] px-3 py-2 text-xs font-bold text-[#F4F4F5] hover:border-[#EAB308]"
            >
              <UserCheck className="h-4 w-4 text-[#EAB308]" />
              Vista PT
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[#A1A1AA] hover:bg-[#242429] hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            Terminar sessão
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 lg:pl-64">
        {/* Mobile Top Bar — Idêntica ao Painel PT */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#323238] bg-[#121214]/95 px-4 py-3 backdrop-blur-md lg:hidden">
          <NewShapeLogo compact />
          <div className="flex items-center gap-2">
            {onRefreshTab && tab !== 'agenda' && (
              <button
                type="button"
                onClick={() => onRefreshTab(tab)}
                aria-label="Atualizar dados"
                title="Atualizar dados"
                className="rounded-xl border border-[#323238] bg-[#1B1B1E] p-1.5 text-[#FACC15]"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setNotifPerm(getNotificationPermission());
                setShowSettingsModal(true);
              }}
              aria-label="Definições"
              title="Definições"
              className="relative rounded-xl border border-[#323238] bg-[#1B1B1E] p-1.5 text-[#FACC15]"
            >
              <Settings className="h-4 w-4" />
              {notifPerm === 'granted' && reminderEnabled && (
                <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#22C55E]" />
              )}
            </button>
            <button
              type="button"
              onClick={onSwitchStudent}
              className="rounded-xl border border-[#323238] bg-[#1B1B1E] px-2.5 py-1.5 text-xs font-bold text-[#F4F4F5]"
            >
              {firstName}
            </button>
            {onSwitchToPt && (
              <button
                type="button"
                onClick={onSwitchToPt}
                className="rounded-xl border border-[#323238] bg-[#1B1B1E] px-2.5 py-1.5 text-xs font-bold text-[#FACC15]"
              >
                Vista PT
              </button>
            )}
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sair"
              className="rounded-xl border border-[#323238] bg-[#1B1B1E] p-1.5 text-[#A1A1AA]"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-5xl px-4 py-5 space-y-4">
          <section aria-label="Área do aluno" className="flex items-center gap-3">
            <div aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#323238] bg-[#242429] text-lg font-bold text-[#FACC15]">
              {firstName.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <h1 className="break-words text-2xl font-extrabold tracking-tight">Olá, {firstName}!</h1>
              <p className="text-sm text-[#A1A1AA]">O teu treino, num só lugar.</p>
            </div>
          </section>
          {showInstallPrompt && (
            <StudentInstallBanner
              onInstalled={() =>
                onBanner('App do Aluno adicionada ao ecrã principal!')
              }
            />
          )}
          <StudioAnnouncementsBanner
            announcements={studioAnnouncements}
            reads={announcementReads}
            client={client}
            onMarkRead={async (announcementId) => {
              await repo.markAnnouncementRead(uid, {
                announcementId,
                clientId: client.id,
                clientName: client.name,
              });
              onBanner('Aviso marcado como lido ✓');
            }}
          />
          {tab === 'agenda' && (
            <div className="space-y-4">
              <button
                type="button"
                aria-expanded={achievementsOpen}
                aria-controls="student-home-achievements"
                data-testid="student_home_achievements"
                onClick={() => setOpenAchievementContext(achievementsOpen ? null : achievementContext)}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-2xl border border-[#323238] bg-[#1B1B1E] p-3 text-left hover:border-[#EAB308]"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#3D3314] text-[#FACC15]">
                  <Trophy aria-hidden="true" className="h-5 w-5" />
                </div>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-[#F4F4F5]">Conquistas</span>
                  <span className="block text-xs text-[#A1A1AA]">Vê as tuas medalhas e o teu progresso.</span>
                </span>
                {achievementsOpen ? <ChevronUp aria-hidden="true" className="h-4 w-4 text-[#FACC15]" /> : <ChevronDown aria-hidden="true" className="h-4 w-4 text-[#FACC15]" />}
              </button>
              <section id="student-home-achievements" aria-label="As tuas conquistas" hidden={!achievementsOpen}>
                {achievementsOpen && (
                  <div className="space-y-2">
                    <p className="text-xs text-[#A1A1AA]">
                      Medalhas calculadas com o histórico disponível. Os resultados podem estar incompletos quando faltam dados.
                    </p>
                    {!achievementDataReady && onLoadAchievementData && (
                      <SecondaryButton type="button" onClick={onLoadAchievementData}>
                        Carregar dados de treino e avaliação
                      </SecondaryButton>
                    )}
                    <StudentAchievementsCard
                      client={client}
                      bookings={visibleBookings}
                      sessions={visibleSessions}
                      workoutLoadLogs={workoutLoadLogs}
                      assessments={assessments}
                      feedbackItems={workoutFeedback}
                    />
                  </div>
                )}
              </section>
              {isOtherNonPayingClient(client) ? (
                <WeeklyGoalStreakCard
                  client={client}
                  bookings={bookings}
                  sessions={visibleSessions}
                />
              ) : (
                <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] sm:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] gap-2.5 sm:gap-3 items-stretch">
                  <WeeklyGoalStreakCard
                    client={client}
                    bookings={bookings}
                    sessions={visibleSessions}
                  />
                  <StudentMonthlyFeeCard
                    client={client}
                    payments={clientPayments}
                    fidelizacoes={clientFidelizacoes}
                    currentMonthYear={currentMonth.monthYear}
                    currentMonthLabel={currentMonth.monthLabel}
                    paymentsLoaded={paymentsLoaded}
                    onOpenBilling={() => setShowBillingModal(true)}
                  />
                </div>
              )}
              <StudentAgendaSection
                uid={uid}
                client={client}
                firstName={firstName}
                publishedWeeks={publishedWeeks}
                allPublishedWeeks={allPublishedWeeks}
                bookingTargetDate={bookingTargetDate}
                isSundayBookingMode={isSundayBookingMode}
                activeWeek={activeWeek}
                activeWeekIdx={activeWeekIdx}
                onSelectWeekKey={handleSelectWeekKey}
                sessions={visibleSessions}
                bookings={bookings}
                clientWeekBookings={clientWeekBookings}
                draftSessionIds={draftSessionIds}
                setDraftSessionIds={setDraftSessionIds}
                waitlistEntries={waitlistEntries}
                weekResponse={weekResponse}
                settings={settings}
                weeklyLimit={weeklyLimit}
                studioDefaultLeadMins={studioDefaultLeadMins}
                notifPerm={notifPerm}
                setNotifPerm={setNotifPerm}
                reminderEnabled={reminderEnabled}
                setReminderEnabled={setReminderEnabled}
                hasCustomLead={hasCustomLead}
                setHasCustomLead={setHasCustomLead}
                reminderLeadMins={reminderLeadMins}
                setReminderLeadMins={setReminderLeadMins}
                onBanner={onBanner}
                onWhatsAppAlert={setWhatsAppAlertModal}
              />
            </div>
          )}

          {tab === 'treino' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-[#F4F4F5]">Os Teus Planos de Treino</h2>
                <p className="text-xs text-[#A1A1AA]">
                  Inicia o treino para veres a carga do último treino em cada exercício, usar o temporizador de descanso e registar a carga de hoje.
                </p>
              </div>

              {restSecondsLeft > 0 && (
                <div className="sticky top-16 z-20 flex items-center justify-between gap-3 rounded-2xl border border-[#EAB308] bg-[#3D3314] px-4 py-3 shadow-lg">
                  <div className="flex items-center gap-2.5">
                    <Timer className="h-5 w-5 text-[#FACC15]" />
                    <div>
                      <p className="text-xs font-semibold text-[#FACC15]">Descanso em curso</p>
                      <p className="text-xl font-extrabold text-white">
                        {Math.floor(restSecondsLeft / 60)}:
                        {String(restSecondsLeft % 60).padStart(2, '0')}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRestSecondsLeft((s) => s + 15)}
                      className="rounded-lg border border-[#EAB308]/60 bg-[#242429] px-2.5 py-1.5 text-xs font-bold text-[#FACC15] hover:bg-[#2F2F36]"
                    >
                      +15s
                    </button>
                    <SecondaryButton onClick={() => setRestSecondsLeft(0)}>
                      Saltar
                    </SecondaryButton>
                  </div>
                </div>
              )}

              {executingPlanId && (() => {
                const activePlan = clientPlans.find((p) => p.id === executingPlanId);
                if (!activePlan) return null;
                const activeItems = workoutPlanItems
                  .filter((i) => i.planId === activePlan.id)
                  .sort((a, b) => a.orderIndex - b.orderIndex);
                const metrics = computePlanMetrics(activeItems);
                return (
                  <ActiveWorkoutHudCard
                    planTitle={activePlan.title}
                    elapsedSeconds={elapsedSeconds}
                    completedSets={metrics.doneSets}
                    totalSets={metrics.totalSets}
                    completedExercises={metrics.doneExercises}
                    totalExercises={activeItems.length}
                    totalVolumeKg={metrics.totalVolumeKg}
                    brokenPrCount={sessionBrokenPrs.length}
                    onFinish={() => finishActiveWorkout(activePlan)}
                  />
                );
              })()}

              {clientPlans.length === 0 ? (
                <EmptyState
                  icon={<Dumbbell className="h-6 w-6" />}
                  title="Sem plano de treino ainda"
                  subtitle="O teu Personal Trainer vai publicar o teu plano de treino aqui."
                />
              ) : (
                <>
                  {clientPlans.length > 1 && (() => {
                    const allCollapsed = clientPlans.every((p) => collapsedPlanIds.has(p.id));
                    return (
                      <div className="flex items-center justify-between gap-2 px-1">
                        <span className="text-xs font-semibold text-[#A1A1AA]">
                          {clientPlans.length} planos de treino
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setCollapsedPlanIds(
                              allCollapsed ? new Set() : new Set(clientPlans.map((p) => p.id))
                            );
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#323238] bg-[#242429] px-3 py-1.5 text-xs font-bold text-[#FACC15] transition hover:border-[#EAB308]"
                        >
                          {allCollapsed ? (
                            <>
                              <Maximize2 className="h-3.5 w-3.5" />
                              Maximizar todos
                            </>
                          ) : (
                            <>
                              <Minimize2 className="h-3.5 w-3.5" />
                              Minimizar todos
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })()}

                  {clientPlans.map((plan) => {
                  const items = workoutPlanItems
                    .filter((i) => i.planId === plan.id)
                    .sort((a, b) => a.orderIndex - b.orderIndex);
                  const isExecuting = executingPlanId === plan.id;
                  const doneCount = items.filter((i) => completedItemIds.has(i.id)).length;
                  const isExpanded = !collapsedPlanIds.has(plan.id);

                  return (
                    <BrandCard key={plan.id} highlight>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => togglePlanCollapsed(plan.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <h3 className="text-base font-bold text-[#FACC15]">{plan.title}</h3>
                          {(plan.splitLabel || !isExpanded) && (
                            <p className="text-xs text-[#A1A1AA]">
                              {[plan.splitLabel, !isExpanded ? `${items.length} exercício(s)` : '']
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                          {plan.activeUntilDate && /^\d{4}-\d{2}-\d{2}$/.test(plan.activeUntilDate) && (
                            <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#A1A1AA]">
                              <Clock className="h-3 w-3 text-[#EAB308]" />
                              Ativo até {formatIsoDatePt(plan.activeUntilDate)}
                            </p>
                          )}
                          {isExecuting && (
                            <p className="mt-1 text-xs font-bold text-[#22C55E]">
                              Em execução · {doneCount}/{items.length} exercício(s) concluído(s)
                            </p>
                          )}
                        </button>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => togglePlanCollapsed(plan.id)}
                            aria-label={isExpanded ? 'Minimizar plano' : 'Maximizar plano'}
                            title={isExpanded ? 'Minimizar plano' : 'Maximizar plano'}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#323238] bg-[#242429] px-2.5 py-1.5 text-xs font-bold text-[#FACC15] transition hover:border-[#EAB308]"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">Minimizar</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">Maximizar</span>
                              </>
                            )}
                          </button>
                          {isExecuting ? (
                            <SecondaryButton onClick={() => finishActiveWorkout(plan)}>
                              <Square className="h-3.5 w-3.5 text-[#EF4444]" />
                              Terminar treino
                            </SecondaryButton>
                          ) : (
                            <>
                              <SecondaryButton
                                onClick={() =>
                                  setFeedbackTarget({ planId: plan.id, planTitle: plan.title })
                                }
                              >
                                <Activity className="h-3.5 w-3.5 text-[#EAB308]" />
                                Feedback
                              </SecondaryButton>
                              <GoldButton
                                disabled={items.length === 0}
                                onClick={() => {
                                  setCollapsedPlanIds((prev) => {
                                    if (!prev.has(plan.id)) return prev;
                                    const next = new Set(prev);
                                    next.delete(plan.id);
                                    return next;
                                  });
                                  startWorkoutExecution(plan.id, items);
                                }}
                              >
                                <Play className="h-3.5 w-3.5" />
                                Executar Treino
                              </GoldButton>
                            </>
                          )}
                        </div>
                      </div>

                      {isExpanded && (
                      <div className="mt-3 space-y-2.5 border-t border-[#323238] pt-3">
                        {(() => {
                          const blocks = groupWorkoutPlanItems(items);
                          let flatIdx = 0;
                          const renderExerciseCard = (
                            item: WorkoutPlanItemRecord,
                            index: number,
                            labelPrefix: string,
                            isSupersetNonLast: boolean,
                            isSupersetLast: boolean
                          ) => {
                            const baselineOverride = isExecuting
                              ? baselineLoads[item.id]
                              : undefined;
                            return (
                              <StudentExerciseLoadCard
                                key={item.id}
                                index={index}
                                item={item}
                                clientId={client.id}
                                workoutPlans={workoutPlans}
                                workoutPlanItems={workoutPlanItems}
                                workoutLoadLogs={workoutLoadLogs}
                                isExecuting={isExecuting}
                                isDone={completedItemIds.has(item.id)}
                                completedSetKeys={completedSetKeys}
                                baselineLoadOverride={baselineOverride}
                                labelPrefix={labelPrefix}
                                isSupersetNonLast={isSupersetNonLast}
                                isSupersetLast={isSupersetLast}
                                onToggleSet={(setNum) =>
                                  toggleSingleSet(item, setNum, isSupersetNonLast)
                                }
                                onToggleDone={() => toggleWholeExercise(item)}
                                onStartRest={() => startRestTimer(item.restSeconds)}
                                onOpenHistory={() =>
                                  setHistoryTarget({
                                    exerciseId: item.exerciseId,
                                    exerciseName: item.exerciseName,
                                  })
                                }
                                onSaveLoad={async (newLoad, newRepsDone) => {
                                  if (isExecuting) {
                                    const newKg = parseLoadNum(newLoad);
                                    if (newKg !== null && newKg > 0) {
                                      const k = item.exerciseName.trim().toLowerCase();
                                      const prevPr = previousPrByExercise.get(k) ?? null;
                                      if (prevPr === null || newKg > prevPr + 0.05) {
                                        setSessionBrokenPrs((prevList) => {
                                          const existing = prevList.find(
                                            (p) =>
                                              p.exerciseName.toLowerCase() ===
                                              item.exerciseName.toLowerCase()
                                          );
                                          const nextRecord: BrokenPrRecord = {
                                            exerciseName: item.exerciseName,
                                            previousKg: existing ? existing.previousKg : prevPr,
                                            newKg: Math.max(existing?.newKg ?? 0, newKg),
                                          };
                                          return [
                                            ...prevList.filter(
                                              (p) =>
                                                p.exerciseName.toLowerCase() !==
                                                item.exerciseName.toLowerCase()
                                            ),
                                            nextRecord,
                                          ];
                                        });
                                      }
                                    }
                                  }
                                  const loadChanged = newLoad.trim() !== item.loadKg.trim();
                                  const prevForStorage = (
                                    baselineLoads[item.id] ||
                                    (loadChanged ? item.loadKg : item.lastLoadKg) ||
                                    item.lastLoadKg ||
                                    newLoad
                                  ).trim();
                                  await repo.updateWorkoutPlanItemLoad(
                                    uid,
                                    item.id,
                                    newLoad,
                                    prevForStorage,
                                    {
                                      clientId: client.id,
                                      planId: plan.id,
                                      exerciseId: item.exerciseId,
                                      exerciseName: item.exerciseName,
                                    },
                                    newRepsDone
                                  );
                                  const summaryParts: string[] = [];
                                  if (newLoad) summaryParts.push(newLoad);
                                  if (newRepsDone) summaryParts.push(`${newRepsDone} reps`);
                                  onBanner(
                                    summaryParts.length > 0
                                      ? `Registo de "${item.exerciseName}" guardado (${summaryParts.join(' · ')})!`
                                      : `Registo de "${item.exerciseName}" atualizado!`
                                  );
                                }}
                              />
                            );
                          };

                          return blocks.map((block) => {
                            if (block.isGrouped) {
                              const startIdx = flatIdx;
                              flatIdx += block.items.length;
                              return (
                                <div
                                  key={`student_group_${block.supersetGroup}_${startIdx}`}
                                  className="rounded-xl border border-[#EAB308]/60 border-l-4 border-l-[#EAB308] bg-[#1B1B1E] p-3 space-y-2.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <StatusPill tone="gold">{block.groupLabel}</StatusPill>
                                  </div>
                                  {block.items.map((item, inIdx) => {
                                    const isNonLast = inIdx < block.items.length - 1;
                                    const isLast = inIdx === block.items.length - 1;
                                    return (
                                      <div key={item.id} className="space-y-2">
                                        {renderExerciseCard(
                                          item,
                                          startIdx + inIdx,
                                          formatBlockItemLabel(block, inIdx),
                                          isNonLast,
                                          isLast
                                        )}
                                        {isNonLast && (
                                          <div className="inline-flex items-center gap-1.5 rounded-md bg-[#EAB308]/15 px-2.5 py-1 text-[11px] font-semibold text-[#FACC15]">
                                            <Zap className="h-3 w-3" />
                                            Sem descanso · passa logo ao seguinte
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              );
                            }

                            const item = block.items[0];
                            const idx = flatIdx;
                            flatIdx += 1;
                            return renderExerciseCard(
                              item,
                              idx,
                              formatBlockItemLabel(block, 0),
                              false,
                              false
                            );
                          });
                        })()}
                      </div>
                      )}
                    </BrandCard>
                  );
                })}
                </>
              )}

              {historyTarget && (
                <Suspense fallback={null}>
                  <ExerciseProgressModal
                    open
                    clientName={client.name}
                    clientId={client.id}
                    exerciseId={historyTarget.exerciseId}
                    exerciseName={historyTarget.exerciseName}
                    workoutLoadLogs={workoutLoadLogs}
                    onClose={() => setHistoryTarget(null)}
                  />
                </Suspense>
              )}
            </div>
          )}

          {tab === 'avaliacao' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-[#F4F4F5]">A Tua Avaliação Física</h2>
                  <p className="text-xs text-[#A1A1AA]">
                    Regista as tuas medições (IMC e TMB calculados automaticamente)
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <SecondaryButton
                    onClick={() => {
                      const ok = openStudentEvolutionPdfReport({
                        client,
                        assessments,
                        bookings: visibleBookings,
                        sessions: visibleSessions,
                        workoutPlans,
                        workoutPlanItems,
                        workoutLoadLogs,
                      });
                      if (!ok) {
                        onBanner('Permite pop-ups no browser para gerar o relatório PDF.');
                      }
                    }}
                  >
                    <FileText className="h-4 w-4 text-[#EAB308]" />
                    Relatório PDF
                  </SecondaryButton>
                  <GoldButton onClick={() => setShowNewAssessmentModal(true)}>
                    <Plus className="h-4 w-4" />
                    Nova Avaliação
                  </GoldButton>
                </div>
              </div>
              <Suspense
                fallback={
                  <div className="flex items-center justify-center rounded-2xl border border-[#323238] bg-[#1B1B1E] p-8 text-xs text-[#A1A1AA]">
                    A carregar gráficos e avaliações…
                  </div>
                }
              >
                <StudentConsistencyCard
                  clientId={client.id}
                  bookings={visibleBookings}
                  sessions={visibleSessions}
                />

                <StudentAchievementsCard
                  client={client}
                  bookings={visibleBookings}
                  sessions={visibleSessions}
                  workoutLoadLogs={workoutLoadLogs}
                  assessments={assessments}
                  feedbackItems={workoutFeedback}
                />

                <AssessmentDashboard
                  assessments={clientAssessments}
                  onDelete={async (id) => {
                    await repo.deletePhysicalAssessment(uid, id);
                    onBanner('Avaliação apagada.');
                  }}
                />

                <StrengthEvolutionChartCard
                  clientId={client.id}
                  workoutLoadLogs={workoutLoadLogs}
                  workoutPlans={workoutPlans}
                  workoutPlanItems={workoutPlanItems}
                />

                {showNewAssessmentModal && (
                  <NewAssessmentModal
                    clientName={client.name}
                    latest={clientAssessments[clientAssessments.length - 1] || null}
                    onClose={() => setShowNewAssessmentModal(false)}
                    onSave={async (payload) => {
                      await repo.addPhysicalAssessment(uid, {
                        clientId: client.id,
                        dateMillis: Date.now(),
                        ...payload,
                      });
                      const parts: string[] = [`${payload.weightKg.toFixed(1)} kg`];
                      if (payload.bodyFatPct > 0) parts.push(`${payload.bodyFatPct.toFixed(1)}% MG`);
                      if (payload.muscleMassKg > 0) parts.push(`${payload.muscleMassKg.toFixed(1)} kg músculo`);
                      const bmiVal =
                        payload.heightCm > 0
                          ? payload.weightKg / Math.pow(payload.heightCm / 100, 2)
                          : 0;
                      if (bmiVal > 0) parts.push(`IMC ${bmiVal.toFixed(1)}`);
                      repo
                        .createPtNotification(uid, {
                          clientId: client.id,
                          clientName: client.name,
                          type: 'ASSESSMENT',
                          summary: `Registou uma nova avaliação física: ${parts.join(' · ')}`,
                          weekKey: '',
                        })
                        .catch(() => {});
                      setShowNewAssessmentModal(false);
                      onBanner('Avaliação física guardada e PT notificado!');
                    }}
                  />
                )}
              </Suspense>
            </div>
          )}

        </main>
      </div>

      {/* Mobile Bottom Nav — Floating Pill Capsule (3 abas centradas) */}
      <nav
        aria-label="Navegação do aluno"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[calc(0.625rem+env(safe-area-inset-bottom))] pt-2 lg:hidden"
      >
        <div className="pointer-events-auto mx-auto grid w-full max-w-sm grid-cols-3 items-center gap-1 rounded-full border border-[#323238] bg-[#18181B]/95 p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.65)] backdrop-blur-xl">
          {navItems.map((item) => {
            const isActive = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-full px-2 py-2 text-center text-[11px] font-bold transition-all duration-200 ${
                  isActive
                    ? 'bg-[#3D3314] text-[#FACC15]'
                    : 'bg-transparent text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                <span className="relative inline-flex items-center justify-center">
                  {item.icon}
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 flex min-w-[16px] items-center justify-center rounded-full bg-[#EAB308] px-1 text-[9px] font-extrabold leading-4 text-[#121214] shadow-sm">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </span>
                <span className="w-full truncate leading-none">{item.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modal Mensalidade & Fidelização (aberto a partir do cartão na Agenda) */}
      {showBillingModal && (
        <Modal
          open
          title="Mensalidade & Fidelização"
          subtitle="Estado da mensalidade atual, contrato e histórico"
          onClose={() => setShowBillingModal(false)}
        >
          <div className="space-y-4">
            <BrandCard highlight={!monthPaid}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs text-[#A1A1AA]">Estado em {currentMonth.monthLabel}</p>
                  <p className="mt-0.5 text-xl font-extrabold text-[#F4F4F5]">
                    {client.monthlyFeeEur > 0 ? `€${client.monthlyFeeEur}/mês` : 'Plano ativo'}
                  </p>
                  {!monthPaid &&
                    clientFidStatus.hasExpired &&
                    clientFidStatus.latestExpiredEndMillis > 0 && (
                      <p className="mt-0.5 text-xs font-medium text-[#F59E0B]">
                        Fidelização terminou em{' '}
                        {formatShortDate(clientFidStatus.latestExpiredEndMillis)}
                      </p>
                    )}
                </div>
                <StatusPill tone={monthPaid ? 'green' : 'amber'}>
                  {monthPaid ? `Pago €${monthPaid.amountEur.toFixed(0)} ✓` : 'Por pagar'}
                </StatusPill>
              </div>
            </BrandCard>

            {clientFidelizacoes.length > 0 && (
              <BrandCard>
                <h3 className="text-base font-bold text-[#F4F4F5]">Fidelização</h3>
                <div className="mt-2.5 space-y-2">
                  {clientFidelizacoes.map((f) => {
                    const daysLeft = Math.floor((f.endDateMillis - Date.now()) / 86_400_000);
                    return (
                      <div
                        key={f.id}
                        className="flex items-center justify-between rounded-xl bg-[#242429] p-3 text-xs"
                      >
                        <div>
                          <p className="font-bold text-[#FACC15]">
                            Contrato {f.durationMonths} Meses
                          </p>
                          <p className="text-[#A1A1AA]">
                            {formatShortDate(f.startDateMillis)} →{' '}
                            {formatShortDate(f.endDateMillis)}
                          </p>
                        </div>
                        <StatusPill
                          tone={daysLeft < 0 ? 'red' : daysLeft < 30 ? 'amber' : 'green'}
                        >
                          {daysLeft < 0 ? 'Expirada' : `${daysLeft} dias rest.`}
                        </StatusPill>
                      </div>
                    );
                  })}
                </div>
              </BrandCard>
            )}

            <BrandCard>
              <h3 className="text-base font-bold text-[#F4F4F5]">Histórico de Pagamentos</h3>
              {clientPayments.length === 0 ? (
                <p className="mt-2 text-xs text-[#A1A1AA]">Sem pagamentos registados.</p>
              ) : (
                <div className="mt-2.5 space-y-2">
                  {clientPayments.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-xl bg-[#242429] px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-bold text-[#F4F4F5]">
                          {p.monthLabel} · €{p.amountEur.toFixed(2)}
                        </p>
                        <p className="text-[#A1A1AA]">
                          {formatShortDate(p.paidAtMillis)}
                          {p.note ? ` · ${p.note}` : ''}
                        </p>
                      </div>
                      <StatusPill tone="green">Pago</StatusPill>
                    </div>
                  ))}
                </div>
              )}
            </BrandCard>
          </div>
        </Modal>
      )}

      {/* Student Definições Modal */}
      {showSettingsModal && (
        <Modal
          open
          title="Definições"
          subtitle="Notificações na barra do telemóvel e informações da tua conta"
          onClose={() => setShowSettingsModal(false)}
        >
          <div className="space-y-4">
            {/* Notificações na barra do telemóvel */}
            <div className="rounded-2xl border border-[#EAB308]/40 bg-[#242429] p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 rounded-xl bg-[#3D3314] p-2 text-[#FACC15]">
                    <Bell className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#F4F4F5]">
                      Notificações na Barra do Telemóvel
                    </p>
                    <p className="text-xs text-[#A1A1AA]">
                      Recebe lembretes automáticos antes de cada treino confirmado e no fim do
                      temporizador de descanso.
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  aria-label="Ativar lembretes de treino"
                  checked={reminderEnabled && notifPerm === 'granted'}
                  onChange={async (e) => {
                    const next = e.target.checked;
                    if (next && notifPerm !== 'granted') {
                      const res = await requestNotificationPermission();
                      setNotifPerm(res);
                      if (res === 'granted') {
                        setReminderEnabled(true);
                        saveReminderPreferences(true, hasCustomLead ? reminderLeadMins : null);
                        onBanner('Notificações na barra do telemóvel ativadas!');
                      } else {
                        onBanner('Permissão de notificações não autorizada neste browser.');
                      }
                    } else {
                      setReminderEnabled(next);
                      saveReminderPreferences(next, hasCustomLead ? reminderLeadMins : null);
                      onBanner(next ? 'Lembretes ativados.' : 'Lembretes desativados.');
                    }
                  }}
                  className="mt-1 h-5 w-5 shrink-0 accent-[#EAB308]"
                />
              </div>

              {isIosDevice() && !isStandalonePwa() && (
                <p className="rounded-xl border border-[#EAB308]/40 bg-[#3D3314]/50 px-3 py-2 text-[11px] text-[#FDE68A]">
                  No iPhone, adiciona primeiro a app ao ecrã principal (Partilhar → Adicionar ao
                  ecrã principal) e abre pelo ícone para ativar notificações.
                </p>
              )}

              {notifPerm === 'denied' && (
                <p className="rounded-xl border border-[#EF4444]/40 bg-[#3B1518]/50 px-3 py-2 text-[11px] text-[#FCA5A5]">
                  As notificações estão bloqueadas nas definições deste browser. Toca no cadeado
                  junto ao endereço do site e ativa &ldquo;Notificações&rdquo;.
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {notifPerm !== 'granted' ? (
                  <GoldButton
                    onClick={async () => {
                      const res = await requestNotificationPermission();
                      setNotifPerm(res);
                      if (res === 'granted') {
                        setReminderEnabled(true);
                        saveReminderPreferences(true, hasCustomLead ? reminderLeadMins : null);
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
                    <StatusPill tone={reminderEnabled ? 'green' : 'amber'}>
                      {reminderEnabled ? 'Notificações ativas ✓' : 'Em pausa'}
                    </StatusPill>
                    <SecondaryButton
                      onClick={async () => {
                        await dispatchLocalPushNotification(
                          'New Shape · Lembrete de Treino',
                          `Tudo pronto, ${firstName}! Vais receber avisos ${formatLeadMinutesLabel(reminderLeadMins)} antes do treino.`
                        );
                        onBanner('Notificação de teste enviada para a barra do telemóvel.');
                      }}
                    >
                      Testar notificação
                    </SecondaryButton>
                  </>
                )}
              </div>

              {/* Antecedência do lembrete */}
              <div className="border-t border-[#323238] pt-3">
                <p className="text-xs font-semibold text-[#D4D4D8]">
                  Avisar antes do treino:{' '}
                  <strong className="text-[#FACC15]">
                    {formatLeadMinutesLabel(reminderLeadMins)}
                  </strong>
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setHasCustomLead(false);
                      setReminderLeadMins(studioDefaultLeadMins);
                      saveReminderPreferences(reminderEnabled, null);
                      onBanner(
                        `Lembrete reposto para o padrão do PT (${formatLeadMinutesLabel(studioDefaultLeadMins)}).`
                      );
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                      !hasCustomLead
                        ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                        : 'border-[#323238] bg-[#1B1B1E] text-[#A1A1AA] hover:border-[#EAB308] hover:text-white'
                    }`}
                  >
                    Padrão PT ({formatLeadMinutesLabel(studioDefaultLeadMins)})
                  </button>
                  {[
                    { mins: 15, label: '15 min' },
                    { mins: 30, label: '30 min' },
                    { mins: 45, label: '45 min' },
                    { mins: 60, label: '1h' },
                    { mins: 120, label: '2h' },
                  ].map((preset) => (
                    <button
                      key={preset.mins}
                      type="button"
                      onClick={() => {
                        setHasCustomLead(true);
                        setReminderLeadMins(preset.mins);
                        saveReminderPreferences(reminderEnabled, preset.mins);
                        onBanner(`Lembrete definido para ${preset.label} antes do treino.`);
                      }}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                        hasCustomLead && reminderLeadMins === preset.mins
                          ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                          : 'border-[#323238] bg-[#1B1B1E] text-[#A1A1AA] hover:border-[#EAB308] hover:text-white'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* PIN de 4 Dígitos */}
            <div className="rounded-2xl border border-[#323238] bg-[#242429] p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 rounded-xl bg-[#3D3314] p-2 text-[#FACC15]">
                    {client.loginPinHash ? <Lock className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#F4F4F5]">PIN de 4 Dígitos</p>
                    <p className="text-xs text-[#A1A1AA]">
                      {client.loginPinHash
                        ? 'A tua conta está protegida com PIN ao iniciar sessão.'
                        : 'Adiciona um PIN de 4 dígitos para proteger o acesso à tua conta.'}
                    </p>
                  </div>
                </div>
                <StatusPill tone={client.loginPinHash ? 'green' : 'neutral'}>
                  {client.loginPinHash ? 'PIN ativo 🔒' : 'Sem PIN'}
                </StatusPill>
              </div>

              {pinFormMode === 'idle' ? (
                <div className="flex flex-wrap gap-2">
                  {!client.loginPinHash ? (
                    <GoldButton
                      onClick={() => {
                        setPinCurrent('');
                        setPinNew('');
                        setPinConfirm('');
                        setPinError(null);
                        setPinFormMode('create');
                      }}
                    >
                      <KeyRound className="h-4 w-4" />
                      Criar PIN de 4 dígitos
                    </GoldButton>
                  ) : (
                    <>
                      <SecondaryButton
                        onClick={() => {
                          setPinCurrent('');
                          setPinNew('');
                          setPinConfirm('');
                          setPinError(null);
                          setPinFormMode('change');
                        }}
                      >
                        Alterar PIN
                      </SecondaryButton>
                      <button
                        type="button"
                        onClick={() => {
                          setPinCurrent('');
                          setPinNew('');
                          setPinConfirm('');
                          setPinError(null);
                          setPinFormMode('remove');
                        }}
                        className="rounded-xl border border-[#EF4444]/40 bg-[#3B1518]/60 px-3 py-2 text-xs font-bold text-[#FCA5A5] hover:border-[#EF4444]"
                      >
                        Remover PIN
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <form
                  className="space-y-2.5 border-t border-[#323238] pt-3"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setPinError(null);
                    if (pinFormMode === 'change' || pinFormMode === 'remove') {
                      if (!isValidFourDigitPin(pinCurrent)) {
                        setPinError('Introduz o teu PIN atual de 4 dígitos.');
                        return;
                      }
                      const ok = await verifyStudentPin(pinCurrent, client.loginPinHash || '');
                      if (!ok) {
                        setPinError('O PIN atual está incorreto.');
                        return;
                      }
                    }
                    if (pinFormMode === 'create' || pinFormMode === 'change') {
                      if (!isValidFourDigitPin(pinNew)) {
                        setPinError('O novo PIN tem de ter exatamente 4 dígitos.');
                        return;
                      }
                      if (pinNew !== pinConfirm) {
                        setPinError('Os dois campos do novo PIN não coincidem.');
                        return;
                      }
                    }
                    setPinSaving(true);
                    try {
                      if (pinFormMode === 'remove') {
                        await onUpdateStudentPin('');
                        onBanner('PIN removido da tua conta.');
                      } else {
                        const hashed = await hashStudentPin(pinNew);
                        await onUpdateStudentPin(hashed);
                        onBanner(
                          pinFormMode === 'create'
                            ? 'PIN de 4 dígitos ativado com sucesso!'
                            : 'PIN de 4 dígitos alterado com sucesso!'
                        );
                      }
                      setPinFormMode('idle');
                      setPinCurrent('');
                      setPinNew('');
                      setPinConfirm('');
                    } catch (err) {
                      setPinError(
                        err instanceof Error ? err.message : 'Não foi possível atualizar o PIN.'
                      );
                    } finally {
                      setPinSaving(false);
                    }
                  }}
                >
                  {(pinFormMode === 'change' || pinFormMode === 'remove') && (
                    <div>
                      <FieldLabel>PIN atual (4 dígitos)</FieldLabel>
                      <Input
                        type="password"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={4}
                        value={pinCurrent}
                        onChange={(e) => {
                          setPinCurrent(normalizePinInput(e.target.value));
                          setPinError(null);
                        }}
                        placeholder="••••"
                        className="text-center tracking-[0.4em] font-bold"
                      />
                    </div>
                  )}
                  {(pinFormMode === 'create' || pinFormMode === 'change') && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <FieldLabel>Novo PIN</FieldLabel>
                        <Input
                          type="password"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={4}
                          value={pinNew}
                          onChange={(e) => {
                            setPinNew(normalizePinInput(e.target.value));
                            setPinError(null);
                          }}
                          placeholder="••••"
                          className="text-center tracking-[0.4em] font-bold"
                        />
                      </div>
                      <div>
                        <FieldLabel>Confirmar PIN</FieldLabel>
                        <Input
                          type="password"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={4}
                          value={pinConfirm}
                          onChange={(e) => {
                            setPinConfirm(normalizePinInput(e.target.value));
                            setPinError(null);
                          }}
                          placeholder="••••"
                          className="text-center tracking-[0.4em] font-bold"
                        />
                      </div>
                    </div>
                  )}
                  {pinError && <p className="text-xs font-medium text-[#EF4444]">{pinError}</p>}
                  <div className="flex flex-wrap gap-2">
                    <GoldButton type="submit" disabled={pinSaving}>
                      {pinSaving
                        ? 'A guardar...'
                        : pinFormMode === 'remove'
                        ? 'Confirmar remoção'
                        : 'Guardar PIN'}
                    </GoldButton>
                    <SecondaryButton
                      type="button"
                      disabled={pinSaving}
                      onClick={() => {
                        setPinFormMode('idle');
                        setPinError(null);
                      }}
                    >
                      Cancelar
                    </SecondaryButton>
                  </div>
                </form>
              )}
            </div>

            {/* Data de Nascimento */}
            <div className="rounded-2xl border border-[#323238] bg-[#242429] p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 rounded-xl bg-[#3D3314] p-2 text-[#FACC15]">
                    <Cake className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#F4F4F5]">Data de Nascimento</p>
                    <p className="text-xs text-[#A1A1AA]">
                      {parseBirthDate(client.birthDate)
                        ? `Registada: ${formatBirthDatePt(client.birthDate)}`
                        : 'Adiciona a tua data de nascimento para assinalarmos o teu aniversário.'}
                    </p>
                  </div>
                </div>
                <StatusPill tone={parseBirthDate(client.birthDate) ? 'green' : 'amber'}>
                  {parseBirthDate(client.birthDate) ? 'Preenchida ✓' : 'Por preencher'}
                </StatusPill>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  type="date"
                  value={birthDateDraft}
                  max={new Date().toISOString().slice(0, 10)}
                  min="1925-01-01"
                  onChange={(e) => setBirthDateDraft(e.target.value)}
                  className="flex-1"
                />
                <GoldButton
                  type="button"
                  disabled={savingBirthDate || !parseBirthDate(birthDateDraft)}
                  onClick={async () => {
                    setSavingBirthDate(true);
                    try {
                      await repo.updateClientBirthDate(uid, client.id, birthDateDraft);
                      onBanner('Data de nascimento guardada! 🎂');
                    } finally {
                      setSavingBirthDate(false);
                    }
                  }}
                >
                  {savingBirthDate ? 'A guardar...' : 'Guardar'}
                </GoldButton>
              </div>
            </div>

            {/* Atalho no Ecrã Principal */}
            {showInstallPrompt && !isStandalonePwa() && (
              <StudentInstallBanner
                compact
                onInstalled={() => onBanner('App do Aluno adicionada ao ecrã principal!')}
              />
            )}

            {/* A Tua Conta */}
            <div className="rounded-2xl border border-[#323238] bg-[#1B1B1E] p-3.5 space-y-2 text-xs">
              <p className="font-bold text-[#FACC15]">A Tua Conta</p>
              <div className="flex justify-between gap-2">
                <span className="text-[#A1A1AA]">Nome</span>
                <span className="font-semibold text-[#F4F4F5]">{client.name}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#A1A1AA]">Telemóvel</span>
                <span className="font-semibold text-[#F4F4F5]">
                  {client.phone ? formatPhoneDisplay(client.phone) : 'Não registado'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#A1A1AA]">Plano semanal</span>
                <span className="font-semibold text-[#F4F4F5]">
                  {weeklyLimit > 0 ? `${weeklyLimit} treinos / semana` : 'Sem limite semanal'}
                </span>
              </div>
              {client.fixedSlots && client.fixedSlots.length > 0 && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#A1A1AA]">Dias fixos</span>
                  <span className="text-right font-semibold text-[#FACC15]">
                    {formatFixedSlotsSummary(client.fixedSlots)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <SecondaryButton onClick={() => setShowSettingsModal(false)}>Fechar</SecondaryButton>
            </div>
          </div>
        </Modal>
      )}

      {/* Mandatory Birth Date Pop-up for students without birthDate */}
      <BirthDateMandatoryModal
        client={client}
        onSwitchToPt={onSwitchToPt}
        onSaveBirthDate={async (birthDate) => {
          await repo.updateClientBirthDate(uid, client.id, birthDate);
          onBanner('Data de nascimento guardada! Obrigado 🎂');
        }}
      />

      {/* Festive Christmas & New Year Daily Pop-up (Dec 1–31, once per day) */}
      <ChristmasDailyPopup
        client={client}
        blocked={!parseBirthDate(client.birthDate)}
      />

      {/* Active Workout Final Summary Modal */}
      <ActiveWorkoutSummaryModal
        summary={workoutSummary}
        studentName={client.name}
        onSendFeedback={() => {
          if (!workoutSummary) return;
          const target = {
            planId: workoutSummary.planId,
            planTitle: workoutSummary.planTitle,
          };
          setWorkoutSummary(null);
          setFeedbackTarget(target);
        }}
        onClose={() => setWorkoutSummary(null)}
        onBanner={onBanner}
      />

      {/* Post-Workout Feedback Modal */}
      <PostWorkoutFeedbackModal
        open={Boolean(feedbackTarget)}
        planTitle={feedbackTarget?.planTitle || ''}
        onClose={() => setFeedbackTarget(null)}
        onSubmit={async ({ rpe, feeling, note }) => {
          if (!feedbackTarget) return;
          await repo.addWorkoutFeedback(uid, {
            clientId: client.id,
            clientName: client.name,
            planId: feedbackTarget.planId,
            planTitle: feedbackTarget.planTitle,
            rpe,
            feeling,
            note,
          });
          onBanner('Feedback enviado ao PT! Bom descanso 💪');
        }}
      />

      {/* WhatsApp Handoff Modal on Cancel / Schedule Change */}
      {whatsAppAlertModal && (
        <Modal
          open
          title={whatsAppAlertModal.title}
          subtitle={whatsAppAlertModal.subtitle}
          onClose={() => setWhatsAppAlertModal(null)}
        >
          <div className="space-y-3">
            <pre className="whitespace-pre-wrap rounded-xl border border-[#323238] bg-[#242429] p-3 text-xs text-[#F4F4F5] font-sans">
              {whatsAppAlertModal.message}
            </pre>
            {!settings.ptWhatsappPhone && (
              <p className="text-[11px] text-[#F59E0B]">
                Dica: o WhatsApp vai abrir para escolheres o contacto do teu PT (o PT pode configurar
                o seu número em Definições).
              </p>
            )}
            <div className="flex flex-col sm:flex-row justify-end gap-2 pt-1">
              <SecondaryButton onClick={() => setWhatsAppAlertModal(null)}>
                Fechar
              </SecondaryButton>
              <GoldButton
                onClick={() => {
                  const url = buildWhatsAppUrl(
                    settings.ptWhatsappPhone || null,
                    whatsAppAlertModal.message,
                    settings.whatsappWebMode
                  );
                  window.open(url, '_blank', 'noopener,noreferrer');
                  setWhatsAppAlertModal(null);
                }}
              >
                <Send className="h-4 w-4" />
                Enviar mensagem pelo WhatsApp
              </GoldButton>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

const StudentExerciseLoadCard: React.FC<{
  index: number;
  item: WorkoutPlanItemRecord;
  clientId: string;
  workoutPlans: WorkoutPlanRecord[];
  workoutPlanItems: WorkoutPlanItemRecord[];
  workoutLoadLogs: WorkoutLoadLogRecord[];
  isExecuting: boolean;
  isDone: boolean;
  completedSetKeys: Set<string>;
  baselineLoadOverride?: string;
  labelPrefix?: string;
  isSupersetNonLast?: boolean;
  isSupersetLast?: boolean;
  onToggleSet: (setNum: number) => void;
  onToggleDone: () => void;
  onStartRest: () => void;
  onOpenHistory: () => void;
  onSaveLoad: (newLoad: string, newRepsDone: string) => Promise<void>;
}> = ({
  index,
  item,
  clientId,
  workoutPlans,
  workoutPlanItems,
  workoutLoadLogs,
  isExecuting,
  isDone,
  completedSetKeys,
  baselineLoadOverride,
  labelPrefix,
  isSupersetNonLast = false,
  isSupersetLast = false,
  onToggleSet,
  onToggleDone,
  onStartRest,
  onOpenHistory,
  onSaveLoad,
}) => {
  const [draft, setDraft] = useState(item.loadKg);
  const [repsDraft, setRepsDraft] = useState(item.lastRepsDone ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(item.loadKg);
  }, [item.loadKg]);

  useEffect(() => {
    setRepsDraft(item.lastRepsDone ?? '');
  }, [item.lastRepsDone]);

  const formatLoadInput = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (/^\d+([.,]\d+)?$/.test(trimmed)) {
      return `${trimmed.replace(',', '.')} kg`;
    }
    return trimmed;
  };

  const formatted = formatLoadInput(draft);
  const cleanReps = repsDraft.trim().slice(0, 40);
  const savedReps = (item.lastRepsDone ?? '').trim();
  const hasChanged = formatted !== item.loadKg.trim() || cleanReps !== savedReps;
  const hasAnyValue = formatted.length > 0 || cleanReps.length > 0;

  const parseNumericLoad = (raw: string): number | null => {
    const m = raw.replace(',', '.').match(/\d+(\.\d+)?/);
    return m ? Number(m[0]) : null;
  };

  const handleSave = async () => {
    if (saving || !hasChanged || !hasAnyValue) return;
    setSaving(true);
    try {
      await onSaveLoad(formatted, cleanReps);
    } finally {
      setSaving(false);
    }
  };

  const resolvedHistory = useMemo(
    () =>
      resolveLastExerciseLoad({
        item,
        clientId,
        workoutPlans,
        workoutPlanItems,
        baselineLoadOverride,
      }),
    [item, clientId, workoutPlans, workoutPlanItems, baselineLoadOverride]
  );

  const baseNum = parseNumericLoad(resolvedHistory.load || item.loadKg);

  return (
    <div
      className={`rounded-xl border p-3 space-y-2.5 transition ${
        isDone
          ? 'border-[#22C55E]/60 bg-[#143521]/40'
          : isExecuting
          ? 'border-[#EAB308]/50 bg-[#242429]'
          : 'border-[#323238] bg-[#242429]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-[#F4F4F5]">
            {labelPrefix ?? index + 1}. {item.exerciseName}
          </p>
          <p className="mt-0.5 text-xs font-semibold text-[#EAB308]">
            {item.sets} séries × {item.reps}
            {item.loadKg ? ` · Atual: ${item.loadKg}` : ''}
            {item.lastRepsDone ? ` · Feitas: ${item.lastRepsDone} reps` : ''} ·{' '}
            {isSupersetNonLast
              ? 'sem descanso → passa ao seguinte'
              : isSupersetLast
              ? `descanso após bloco: ${item.restSeconds}s`
              : `descanso ${item.restSeconds}s`}
          </p>
          {item.notes && <p className="mt-1 text-xs text-[#A1A1AA]">{item.notes}</p>}
        </div>
        {isExecuting && (
          <button
            type="button"
            onClick={onToggleDone}
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
              isDone
                ? 'border-[#22C55E] bg-[#22C55E] text-[#121214]'
                : 'border-[#323238] bg-[#1B1B1E] text-[#A1A1AA] hover:border-[#22C55E] hover:text-[#22C55E]'
            }`}
          >
            <Check className="h-3.5 w-3.5" />
            {isDone ? 'Feito' : 'Concluir'}
          </button>
        )}
      </div>

      {/* Carga do Último Treino (Badge + Tooltip histórico do aluno) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ExerciseLastLoadBadge
          item={item}
          clientId={clientId}
          workoutPlans={workoutPlans}
          workoutPlanItems={workoutPlanItems}
          workoutLoadLogs={workoutLoadLogs}
          baselineLoadOverride={baselineLoadOverride}
          emphasize={isExecuting}
          onOpenHistory={onOpenHistory}
        />
        {resolvedHistory.loggedAtMillis > 0 ? (
          <span className="inline-flex items-center gap-1 text-[11px] text-[#A1A1AA]">
            <History className="h-3 w-3 text-[#EAB308]/75" />
            {formatShortDate(resolvedHistory.loggedAtMillis)}
          </span>
        ) : null}
      </div>

      {/* Interactive Per-Set Checklist during Active Workout */}
      {isExecuting && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-[#A1A1AA]">Séries:</span>
          {Array.from({ length: Math.max(1, Math.min(12, item.sets || 1)) }, (_, idx) => {
            const setNum = idx + 1;
            const setDone = completedSetKeys.has(`${item.id}:${setNum}`);
            return (
              <button
                key={setNum}
                type="button"
                onClick={() => onToggleSet(setNum)}
                className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                  setDone
                    ? 'border-[#22C55E] bg-[#143521] text-[#22C55E]'
                    : 'border-[#323238] bg-[#18181B] text-[#E4E4E7] hover:border-[#EAB308]'
                }`}
              >
                {setDone && <Check className="h-3 w-3" />}
                S{setNum}
              </button>
            );
          })}
        </div>
      )}

      <div className="space-y-2 border-t border-[#323238]/70 pt-2">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="flex items-center gap-1.5">
            <label className="shrink-0 text-[11px] font-semibold text-[#A1A1AA]">
              Peso (kg):
            </label>
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value.slice(0, 40))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSave();
                }
              }}
              placeholder="Ex: 40 kg"
              aria-label={`Peso (kg) para ${item.exerciseName}`}
              className="min-w-0 flex-1 rounded-lg border border-[#323238] bg-[#18181B] px-2.5 py-1.5 text-xs font-semibold text-[#F4F4F5] placeholder-[#71717A] outline-none focus:border-[#EAB308]"
            />
            {baseNum !== null && (
              <button
                type="button"
                onClick={() => setDraft(`${baseNum + 2.5} kg`)}
                className="shrink-0 rounded-lg border border-[#323238] bg-[#1B1B1E] px-2 py-1.5 text-[11px] font-bold text-[#FACC15] hover:border-[#EAB308]"
              >
                +2.5 kg
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <label className="shrink-0 text-[11px] font-semibold text-[#A1A1AA]">
              Repetições:
            </label>
            <input
              type="text"
              value={repsDraft}
              onChange={(e) => setRepsDraft(e.target.value.slice(0, 40))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSave();
                }
              }}
              placeholder={item.reps ? `Ex: ${item.reps}` : 'Ex: 12, 11, 10'}
              aria-label={`Repetições para ${item.exerciseName}`}
              className="min-w-0 flex-1 rounded-lg border border-[#323238] bg-[#18181B] px-2.5 py-1.5 text-xs font-semibold text-[#F4F4F5] placeholder-[#71717A] outline-none focus:border-[#EAB308]"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {isExecuting && !isSupersetNonLast && item.restSeconds > 0 && (
            <button
              type="button"
              onClick={onStartRest}
              className="inline-flex items-center gap-1 rounded-lg border border-[#323238] bg-[#1B1B1E] px-2.5 py-1.5 text-[11px] font-bold text-[#A1A1AA] hover:border-[#EAB308] hover:text-white"
            >
              <Clock className="h-3 w-3 text-[#EAB308]" />
              {isSupersetLast ? `Bloco ${item.restSeconds}s` : `Descanso ${item.restSeconds}s`}
            </button>
          )}
          <button
            type="button"
            disabled={!hasChanged || !hasAnyValue || saving}
            onClick={handleSave}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              hasChanged && hasAnyValue
                ? 'bg-[#EAB308] text-[#121214] hover:bg-[#FACC15]'
                : 'border border-[#323238] bg-[#1B1B1E] text-[#71717A] cursor-not-allowed'
            }`}
          >
            <Check className="h-3.5 w-3.5" />
            {saving ? 'A guardar...' : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  );
};
