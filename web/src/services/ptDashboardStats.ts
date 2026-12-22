import type {
  BookingRecord,
  ClientRecord,
  FidelizacaoRecord,
  PtNotificationRecord,
  TrainingSessionRecord,
  WaitlistEntryRecord,
} from '../types/studio';

export interface UpcomingBirthday {
  clientId: string;
  name: string;
  dayMonth: string;
  daysUntil: number;
}

export interface ExpiringFidelizacaoItem {
  id: string;
  clientId: string;
  clientName: string;
  endDateMillis: number;
  daysUntil: number;
  durationMonths: number;
}

export interface PtDashboardSnapshot {
  activeClientsCount: number;
  newClientsCount: number;
  todaySessions: TrainingSessionRecord[];
  todayBookedTotal: number;
  todayCapacityTotal: number;
  waitlistCount: number;
  unreadNotificationsCount: number;
  recentNotifications: PtNotificationRecord[];
  upcomingBirthdays: UpcomingBirthday[];
  expiringFidelizacoes: ExpiringFidelizacaoItem[];
  activeClientsWithoutUpcomingCount: number;
}

const DAY_MS = 86_400_000;

function parseMonthDay(raw?: string): { month: number; day: number } | null {
  if (!raw) return null;
  const clean = raw.trim();
  const iso = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) {
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return { month, day };
    return null;
  }
  const pt = clean.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (pt) {
    const day = Number(pt[1]);
    const month = Number(pt[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return { month, day };
  }
  return null;
}

function daysUntilNextBirthday(month: number, day: number, nowDate: Date): number {
  const todayUtc = Date.UTC(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const thisYear = Date.UTC(nowDate.getFullYear(), month - 1, day);
  if (thisYear >= todayUtc) {
    return Math.round((thisYear - todayUtc) / DAY_MS);
  }
  const nextYear = Date.UTC(nowDate.getFullYear() + 1, month - 1, day);
  return Math.round((nextYear - todayUtc) / DAY_MS);
}

/** Pure in-memory KPI snapshot for the PT executive dashboard (0 extra Firestore reads). */
export function computePtDashboardSnapshot(params: {
  clients: ClientRecord[];
  sessions: TrainingSessionRecord[];
  bookings: BookingRecord[];
  waitlistEntries: WaitlistEntryRecord[];
  ptNotifications: PtNotificationRecord[];
  fidelizacoes: FidelizacaoRecord[];
  now?: Date;
}): PtDashboardSnapshot {
  const {
    clients,
    sessions,
    bookings,
    waitlistEntries,
    ptNotifications,
    fidelizacoes,
    now = new Date(),
  } = params;

  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dayEnd = dayStart + DAY_MS;

  const activeClients = clients.filter((c) => c.active);
  const clientNameById = new Map(clients.map((c) => [c.id, c.name]));

  const todaySessions = sessions
    .filter((s) => s.startMillis >= dayStart && s.startMillis < dayEnd)
    .sort((a, b) => a.startMillis - b.startMillis);

  const confirmedBySession = new Map<string, number>();
  const clientsWithUpcoming = new Set<string>();
  const upcomingSessionIds = new Set(
    sessions.filter((s) => s.startMillis >= dayStart).map((s) => s.id)
  );

  for (const b of bookings) {
    if (b.status === 'CONFIRMED') {
      confirmedBySession.set(b.sessionId, (confirmedBySession.get(b.sessionId) ?? 0) + 1);
    }
    if (b.status !== 'CANCELLED' && upcomingSessionIds.has(b.sessionId)) {
      clientsWithUpcoming.add(b.clientId);
    }
  }

  let todayBookedTotal = 0;
  let todayCapacityTotal = 0;
  for (const s of todaySessions) {
    todayCapacityTotal += Math.max(0, s.capacity || 0);
    todayBookedTotal += s.bookedCount ?? confirmedBySession.get(s.id) ?? 0;
  }

  const upcomingBirthdays: UpcomingBirthday[] = [];
  for (const c of activeClients) {
    const parsed = parseMonthDay(c.birthDate);
    if (!parsed) continue;
    const daysUntil = daysUntilNextBirthday(parsed.month, parsed.day, now);
    if (daysUntil >= 0 && daysUntil <= 7) {
      upcomingBirthdays.push({
        clientId: c.id,
        name: c.name,
        dayMonth: `${String(parsed.day).padStart(2, '0')}/${String(parsed.month).padStart(2, '0')}`,
        daysUntil,
      });
    }
  }
  upcomingBirthdays.sort((a, b) => a.daysUntil - b.daysUntil || a.name.localeCompare(b.name));

  const expiringFidelizacoes: ExpiringFidelizacaoItem[] = [];
  for (const f of fidelizacoes) {
    if (!f.endDateMillis) continue;
    const daysUntil = Math.ceil((f.endDateMillis - dayStart) / DAY_MS);
    if (daysUntil >= 0 && daysUntil <= 30) {
      expiringFidelizacoes.push({
        id: f.id,
        clientId: f.clientId,
        clientName: clientNameById.get(f.clientId) || 'Aluno',
        endDateMillis: f.endDateMillis,
        daysUntil,
        durationMonths: f.durationMonths,
      });
    }
  }
  expiringFidelizacoes.sort((a, b) => a.daysUntil - b.daysUntil);

  const sortedNotifs = [...ptNotifications].sort((a, b) => b.timestampMillis - a.timestampMillis);
  const unreadNotifs = sortedNotifs.filter((n) => !n.read);

  return {
    activeClientsCount: activeClients.length,
    newClientsCount: activeClients.filter((c) => c.newClient).length,
    todaySessions,
    todayBookedTotal,
    todayCapacityTotal,
    waitlistCount: waitlistEntries.length,
    unreadNotificationsCount: unreadNotifs.length,
    recentNotifications: (unreadNotifs.length > 0 ? unreadNotifs : sortedNotifs).slice(0, 3),
    upcomingBirthdays: upcomingBirthdays.slice(0, 5),
    expiringFidelizacoes: expiringFidelizacoes.slice(0, 5),
    activeClientsWithoutUpcomingCount: activeClients.filter((c) => !clientsWithUpcoming.has(c.id))
      .length,
  };
}
