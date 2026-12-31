export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'ALTERED' | 'CANCELLED';

export type TrainingType = 'PERSONALIZADO' | 'GRUPO' | 'OUTROS';

export function normalizeTrainingType(raw?: unknown): TrainingType {
  const s = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (s === 'PERSONALIZADO') return 'PERSONALIZADO';
  if (s === 'OUTROS') return 'OUTROS';
  return 'GRUPO';
}

export function isOtherNonPayingClient(
  client?: Pick<ClientRecord, 'trainingType'> | null
): boolean {
  return normalizeTrainingType(client?.trainingType) === 'OUTROS';
}

export function trainingTypeShortLabel(raw?: string | null): string {
  const t = normalizeTrainingType(raw);
  if (t === 'PERSONALIZADO') return 'Personalizado';
  if (t === 'OUTROS') return 'Outros';
  return 'Grupo';
}

export function trainingTypeLongLabel(raw?: string | null): string {
  const t = normalizeTrainingType(raw);
  if (t === 'PERSONALIZADO') return 'Treino Personalizado';
  if (t === 'OUTROS') return 'Outros (Isento)';
  return 'Treino em Grupo';
}

export type AttendanceStatus = '' | 'PENDING' | 'PRESENT' | 'ABSENT';

export const SUPER_ADMIN_EMAIL = 'pafm77pedrinho77@gmail.com';

export function isSuperAdminEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}

export type PtAccountStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface PtAccountRecord {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  status: PtAccountStatus;
  isAdmin: boolean;
  requestedAtMillis: number;
  reviewedAtMillis: number;
}

export type PtNotificationType = 'CANCELLED' | 'ALTERED' | 'UNAVAILABLE' | 'ASSESSMENT' | 'FEEDBACK';

export interface PtNotificationRecord {
  id: string;
  userId: string;
  clientId: string;
  clientName: string;
  type: PtNotificationType;
  summary: string;
  weekKey: string;
  read: boolean;
  timestampMillis: number;
}

export interface ClientRecord {
  id: string;
  userId: string;
  name: string;
  phone: string;
  notes: string;
  active: boolean;
  newClient: boolean;
  monthlyFeeEur: number;
  fidelizacaoMonths: number;
  fidelizacaoStartMillis: number;
  trainingType: TrainingType;
  weeklySessionLimit?: number;
  fixedSlots?: string[];
  loginPinHash?: string;
  birthDate?: string;
  weeklyGoalSessions?: number;
  createdAtMillis?: number;
}

export interface TrainingWeekRecord {
  id: string;
  userId: string;
  weekKey: string;
  label: string;
  startDateMillis: number;
  published: boolean;
  showDayWorkoutTypes?: boolean;
  dayWorkoutTypes?: Record<string, string>;
}

export function getWeekDayWorkoutType(
  week: TrainingWeekRecord | null | undefined,
  dayOfWeek: number
): string {
  if (!week || !week.showDayWorkoutTypes) return '';
  return (week.dayWorkoutTypes?.[String(dayOfWeek)] || '').trim();
}

export const DAY_WORKOUT_TYPE_SUGGESTIONS: string[] = [
  'Full Body',
  'Membros Inferiores',
  'Membros Superiores',
  'Pernas & Glúteos',
  'Peito & Costas',
  'HIIT / Metabólico',
  'Core & Mobilidade',
  'Força',
  'Funcional',
  'Cardio',
];

export interface TrainingSessionRecord {
  id: string;
  userId: string;
  weekKey: string;
  dayOfWeek: number;
  dateLabel: string;
  timeLabel: string;
  durationMinutes: number;
  capacity: number;
  note: string;
  startMillis: number;
  ptPrivatePersonal?: boolean;
  bookedCount?: number;
}

export function shouldBePtPrivatePersonal(
  ptPrivatePersonal?: boolean,
  capacity?: number,
  note?: string
): boolean {
  if (ptPrivatePersonal) return true;
  if (typeof capacity === 'number' && Number.isFinite(capacity) && capacity <= 1) return true;
  const normalizedNote = (note ?? '').trim().toLowerCase();
  return (
    normalizedNote.includes('personalizado') ||
    normalizedNote.includes('personal training') ||
    normalizedNote.includes('só pt') ||
    normalizedNote.includes('so pt')
  );
}

export function isPtOnlyPersonalSession(
  session: Pick<TrainingSessionRecord, 'ptPrivatePersonal' | 'capacity' | 'note'> | null | undefined
): boolean {
  if (!session) return false;
  return shouldBePtPrivatePersonal(session.ptPrivatePersonal, session.capacity, session.note);
}

export function getSessionConfirmedCount(
  session: TrainingSessionRecord,
  bookings: BookingRecord[]
): number {
  const localConfirmed = bookings.filter(
    (b) => b.sessionId === session.id && b.status === 'CONFIRMED'
  ).length;
  if (typeof session.bookedCount === 'number' && Number.isFinite(session.bookedCount)) {
    return Math.max(0, Math.max(session.bookedCount, localConfirmed));
  }
  return localConfirmed;
}

export interface BookingRecord {
  id: string;
  userId: string;
  sessionId: string;
  weekKey: string;
  clientId: string;
  status: BookingStatus;
  attendanceStatus: AttendanceStatus;
  requestedAtMillis: number;
}

export interface WeekResponseRecord {
  id: string;
  userId: string;
  weekKey: string;
  clientId: string;
  status: 'UNAVAILABLE' | 'REMINDED';
}

export interface PaymentRecord {
  id: string;
  userId: string;
  clientId: string;
  monthYear: string;
  monthLabel: string;
  amountEur: number;
  paid: boolean;
  paidAtMillis: number;
  note: string;
}

export interface FidelizacaoRecord {
  id: string;
  userId: string;
  clientId: string;
  durationMonths: 1 | 6 | 12;
  startDateMillis: number;
  endDateMillis: number;
  notes: string;
}

export interface ExerciseRecord {
  id: string;
  userId: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  instructions: string;
  custom: boolean;
}

export interface WorkoutPlanRecord {
  id: string;
  userId: string;
  clientId: string;
  title: string;
  splitLabel: string;
  availableFromDate?: string;
  activeUntilDate?: string;
  sourcePlanId?: string;
  createdAtMillis: number;
}

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function getTodayLocalIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIsoDatePt(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim());
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function addDaysToIsoDate(baseIso: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((baseIso || '').trim());
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addMonthsToIsoDate(baseIso: string, months: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((baseIso || '').trim());
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  d.setMonth(d.getMonth() + months);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function isWorkoutPlanScheduledForFuture(
  plan: Pick<WorkoutPlanRecord, 'availableFromDate'>,
  todayIso: string = getTodayLocalIsoDate()
): boolean {
  const d = (plan.availableFromDate || '').trim();
  return ISO_DATE_REGEX.test(d) && d > todayIso;
}

export function isWorkoutPlanExpired(
  plan: Pick<WorkoutPlanRecord, 'activeUntilDate'>,
  todayIso: string = getTodayLocalIsoDate()
): boolean {
  const d = (plan.activeUntilDate || '').trim();
  return ISO_DATE_REGEX.test(d) && d < todayIso;
}

export function isWorkoutPlanAvailableToStudent(
  plan: Pick<WorkoutPlanRecord, 'clientId' | 'availableFromDate' | 'activeUntilDate'>,
  todayIso: string = getTodayLocalIsoDate()
): boolean {
  if (!plan.clientId || !plan.clientId.trim()) return false;
  if (isWorkoutPlanScheduledForFuture(plan, todayIso)) return false;
  if (isWorkoutPlanExpired(plan, todayIso)) return false;
  return true;
}

export function findRelatedWorkoutPlans(
  targetPlan: WorkoutPlanRecord,
  allPlans: WorkoutPlanRecord[]
): WorkoutPlanRecord[] {
  const rootId = (targetPlan.sourcePlanId || '').trim() || targetPlan.id;
  const targetTitle = targetPlan.title.trim().toLowerCase();
  const targetSplit = (targetPlan.splitLabel || '').trim().toLowerCase();

  return allPlans.filter((p) => {
    if (p.id === targetPlan.id) return true;
    const pSource = (p.sourcePlanId || '').trim();
    if (rootId && (p.id === rootId || pSource === rootId || pSource === targetPlan.id)) {
      return true;
    }
    // Legacy copies have no sourcePlanId. A matching name is not proof of a link.
    // Accept only the signature of the old batch writers: same millisecond, different
    // students. Anything less certain is left in place.
    if (pSource || (targetPlan.sourcePlanId || '').trim()) return false;
    if (!targetPlan.createdAtMillis || p.createdAtMillis !== targetPlan.createdAtMillis) return false;
    const client = (p.clientId || '').trim();
    const targetClient = (targetPlan.clientId || '').trim();
    if (!client || !targetClient || client === targetClient) return false;
    const pTitle = p.title.trim().toLowerCase();
    const pSplit = (p.splitLabel || '').trim().toLowerCase();
    return Boolean(targetTitle) && pTitle === targetTitle && pSplit === targetSplit;
  });
}

export interface PlanDeletionBatch {
  planIds: string[];
  itemIds: string[];
}

/**
 * Groups plan deletions so that each plan and its exercises commit atomically.
 * A plan too large for one batch loses its plan document only in the last one.
 */
export function buildPlanDeletionBatches(
  planIds: string[],
  items: Array<{ id: string; planId: string }>,
  maxWrites = 400
): PlanDeletionBatch[] {
  const itemsByPlan = new Map<string, Set<string>>(planIds.map((id) => [id, new Set<string>()]));
  items.forEach((item) => itemsByPlan.get(item.planId)?.add(item.id));

  const batches: PlanDeletionBatch[] = [];
  let current: PlanDeletionBatch = { planIds: [], itemIds: [] };
  const size = () => current.planIds.length + current.itemIds.length;
  const flush = () => {
    if (size() > 0) batches.push(current);
    current = { planIds: [], itemIds: [] };
  };

  itemsByPlan.forEach((itemIds, planId) => {
    if (size() + itemIds.size + 1 > maxWrites) flush();
    itemIds.forEach((itemId) => {
      if (size() >= maxWrites) flush();
      current.itemIds.push(itemId);
    });
    if (size() >= maxWrites) flush();
    current.planIds.push(planId);
  });
  flush();
  return batches;
}

export interface WorkoutPlanItemRecord {
  id: string;
  userId: string;
  planId: string;
  exerciseId: string;
  exerciseName: string;
  muscleGroup: string;
  sets: number;
  reps: string;
  loadKg: string;
  lastLoadKg?: string;
  lastRepsDone?: string;
  lastLoggedAtMillis?: number;
  restSeconds: number;
  notes: string;
  orderIndex: number;
  supersetGroup?: string;
}

export interface WorkoutExerciseBlock {
  blockNumber: number;
  supersetGroup: string;
  items: WorkoutPlanItemRecord[];
  isGrouped: boolean;
  groupLabel: string;
}

export function groupWorkoutPlanItems(sortedItems: WorkoutPlanItemRecord[]): WorkoutExerciseBlock[] {
  const blocks: WorkoutExerciseBlock[] = [];
  let idx = 0;
  let blockNumber = 1;
  while (idx < sortedItems.length) {
    const current = sortedItems[idx];
    const group = (current.supersetGroup || '').trim();
    if (group) {
      const grouped: WorkoutPlanItemRecord[] = [current];
      let nextIdx = idx + 1;
      while (
        nextIdx < sortedItems.length &&
        (sortedItems[nextIdx].supersetGroup || '').trim() === group
      ) {
        grouped.push(sortedItems[nextIdx]);
        nextIdx++;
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
          supersetGroup: group,
          items: grouped,
          isGrouped: true,
          groupLabel,
        });
        idx = nextIdx;
        continue;
      }
    }
    blocks.push({
      blockNumber: blockNumber++,
      supersetGroup: '',
      items: [current],
      isGrouped: false,
      groupLabel: '',
    });
    idx++;
  }
  return blocks;
}

export function formatBlockItemLabel(block: WorkoutExerciseBlock, indexInBlock: number): string {
  if (!block.isGrouped) return `${block.blockNumber}`;
  return `${block.blockNumber}${String.fromCharCode(65 + indexInBlock)}`;
}

export interface WorkoutLoadLogRecord {
  id: string;
  userId: string;
  clientId: string;
  planId: string;
  planItemId: string;
  exerciseId: string;
  exerciseName: string;
  loadKg: string;
  repsDone?: string;
  numericKg: number;
  loggedAtMillis: number;
}

export interface WaitlistEntryRecord {
  id: string;
  userId: string;
  sessionId: string;
  weekKey: string;
  clientId: string;
  createdAtMillis: number;
}

export interface MessageTemplateRecord {
  id: string;
  userId: string;
  templateKey: string;
  title: string;
  description: string;
  body: string;
  defaultBody: string;
}

export interface StudioSettingsRecord {
  id: string;
  userId: string;
  clientsCanEdit: boolean;
  cutoffHours: number;
  cutoffMinutes?: number;
  reminderLeadMinutes?: number;
  whatsappWebMode: boolean;
  siteBaseUrl: string;
  studentPortalCode?: string;
  ptWhatsappPhone?: string;
  birthDateReminderUntilMillis?: number;
  seeded: boolean;
}

export interface PhysicalAssessmentRecord {
  id: string;
  userId: string;
  clientId: string;
  dateMillis: number;
  weightKg: number;
  ageYears: number;
  heightCm: number;
  sex: 'M' | 'F';
  bodyFatPct: number;
  muscleMassKg: number;
  visceralFat: number;
  bmi: number;
  bmrKcal: number;
  notes: string;
}

export interface BookingWithSession {
  booking: BookingRecord;
  session: TrainingSessionRecord;
}

export interface PendingConfirmationCard {
  client: ClientRecord;
  week: TrainingWeekRecord;
  items: BookingWithSession[];
  requestedAtMillis: number;
  isCancelledAll: boolean;
  isAltered: boolean;
}

export interface ImportResult {
  added: number;
  ignored: number;
  errors: string[];
}

export interface StudioAnnouncementRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  durationDays: number;
  createdAtMillis: number;
  expiresAtMillis: number;
  active: boolean;
}

export interface AnnouncementReadRecord {
  id: string;
  userId: string;
  announcementId: string;
  clientId: string;
  clientName: string;
  readAtMillis: number;
}

export type WorkoutFeedbackFeeling = 'LEVE' | 'IDEAL' | 'PESADO';

export interface WorkoutFeedbackRecord {
  id: string;
  userId: string;
  clientId: string;
  clientName: string;
  planId: string;
  planTitle: string;
  rpe: number;
  feeling: WorkoutFeedbackFeeling;
  note: string;
  timestampMillis: number;
}
