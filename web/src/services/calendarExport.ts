import { TrainingSessionRecord, TrainingWeekRecord, getWeekDayWorkoutType } from '../types/studio';

function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatIcsUtcTimestamp(millis: number): string {
  const d = new Date(millis);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}` +
    `${pad(d.getUTCMonth() + 1)}` +
    `${pad(d.getUTCDate())}T` +
    `${pad(d.getUTCHours())}` +
    `${pad(d.getUTCMinutes())}` +
    `${pad(d.getUTCSeconds())}Z`
  );
}

function buildIcsFilename(session: TrainingSessionRecord): string {
  const d = new Date(session.startMillis);
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const timePart = session.timeLabel.replace(/[^0-9]/g, '') || `${pad(d.getHours())}${pad(d.getMinutes())}`;
  return `treino-newshape-${datePart}-${timePart}.ics`;
}

export function buildWorkoutIcsContent(
  session: TrainingSessionRecord,
  week?: TrainingWeekRecord,
  clientName?: string
): string {
  const startMs = session.startMillis;
  const durationMins = Math.max(15, session.durationMinutes || 60);
  const endMs = startMs + durationMins * 60_000;
  const nowMs = Date.now();

  const workoutType = week ? getWeekDayWorkoutType(week, session.dayOfWeek) : '';
  const summary = workoutType ? `Treino New Shape — ${workoutType}` : 'Treino New Shape';

  const descLines: string[] = [
    `Treino confirmado na New Shape (${durationMins} min).`,
  ];
  if (workoutType) descLines.push(`Tipo de treino: ${workoutType}`);
  if (session.note?.trim()) descLines.push(`Nota: ${session.note.trim()}`);
  if (clientName?.trim()) descLines.push(`Aluno: ${clientName.trim()}`);

  const uid = `${session.id}-${startMs}@newshape.app`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//New Shape//Portal do Aluno//PT',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(uid)}`,
    `DTSTAMP:${formatIcsUtcTimestamp(nowMs)}`,
    `DTSTART:${formatIcsUtcTimestamp(startMs)}`,
    `DTEND:${formatIcsUtcTimestamp(endMs)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(descLines.join('\n'))}`,
    'LOCATION:New Shape',
    'STATUS:CONFIRMED',
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(summary)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return `${lines.join('\r\n')}\r\n`;
}

/**
 * Triggers a 100% offline .ics calendar download compatible with
 * Apple Calendar (iOS/macOS), Google Calendar (Android/Web), and Outlook.
 */
export function downloadWorkoutIcs(
  session: TrainingSessionRecord,
  week?: TrainingWeekRecord,
  clientName?: string
): boolean {
  if (!session.startMillis || session.startMillis <= 0) return false;
  try {
    const ics = buildWorkoutIcsContent(session, week, clientName);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildIcsFilename(session);
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    return true;
  } catch {
    return false;
  }
}

export function formatNextWorkoutCountdown(
  startMillis: number,
  durationMinutes: number,
  nowMs: number = Date.now()
): string {
  if (!startMillis || startMillis <= 0) return '';
  const endMillis = startMillis + Math.max(30, durationMinutes) * 60_000;
  if (nowMs >= startMillis && nowMs <= endMillis) {
    return 'a decorrer agora';
  }
  const diffMs = startMillis - nowMs;
  if (diffMs <= 0) return 'a começar';

  const totalMins = Math.max(1, Math.round(diffMs / 60_000));
  if (totalMins < 60) {
    return `em ${totalMins} min`;
  }
  const totalHours = Math.floor(totalMins / 60);
  const remMins = totalMins % 60;
  if (totalHours < 24) {
    if (totalHours < 6 && remMins >= 5) {
      return `em ${totalHours}h ${remMins}m`;
    }
    return `em ${totalHours}h`;
  }
  const days = Math.round(diffMs / 86_400_000);
  if (days <= 1) return 'em 1 dia';
  return `em ${days} dias`;
}

export function formatNextWorkoutHeadline(
  session: TrainingSessionRecord,
  nowMs: number = Date.now()
): { dayPart: string; countdown: string; fullLine: string } {
  const now = new Date(nowMs);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const target = new Date(session.startMillis);
  const targetStart = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const diffDays = Math.round((targetStart - todayStart) / 86_400_000);

  const dayLabel =
    diffDays === 0 ? 'Hoje' : diffDays === 1 ? 'Amanhã' : session.dateLabel;
  const dayPart = `${dayLabel} às ${session.timeLabel}`;
  const countdown = formatNextWorkoutCountdown(
    session.startMillis,
    session.durationMinutes,
    nowMs
  );
  const fullLine = countdown ? `${dayPart} · ${countdown}` : dayPart;
  return { dayPart, countdown, fullLine };
}
