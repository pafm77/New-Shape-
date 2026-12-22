import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computePtDashboardSnapshot } from '../src/services/ptDashboardStats.ts';

test('computes today occupancy, upcoming clients, waitlist, alerts, and expiring contracts locally', () => {
  const now = new Date(2026, 11, 28, 10, 0, 0); // 28 Dec 2026 (tests year boundary!)
  const todaySesMs = new Date(2026, 11, 28, 18, 0, 0).getTime();
  const tomorrowSesMs = new Date(2026, 11, 29, 9, 0, 0).getTime();

  const snapshot = computePtDashboardSnapshot({
    now,
    clients: [
      { id: 'c1', active: true, newClient: true, name: 'Ana', birthDate: '1995-01-02' },
      { id: 'c2', active: true, newClient: false, name: 'Bruno', birthDate: '28/12/1990' },
      { id: 'c3', active: false, newClient: false, name: 'Carlos', birthDate: '1990-12-28' },
    ],
    sessions: [
      { id: 's1', startMillis: todaySesMs, capacity: 6, bookedCount: 4, timeLabel: '18:00' },
      { id: 's2', startMillis: tomorrowSesMs, capacity: 4, timeLabel: '09:00' },
    ],
    bookings: [
      { id: 'b1', sessionId: 's1', clientId: 'c1', status: 'CONFIRMED' },
      { id: 'b2', sessionId: 's2', clientId: 'c2', status: 'CANCELLED' },
    ],
    waitlistEntries: [{ id: 'w1' }, { id: 'w2' }],
    ptNotifications: [
      { id: 'n1', read: false, timestampMillis: 500, summary: 'Novo feedback' },
      { id: 'n2', read: true, timestampMillis: 900, summary: 'Antiga' },
    ],
    fidelizacoes: [
      { id: 'f1', clientId: 'c1', durationMonths: 6, endDateMillis: new Date(2027, 0, 10).getTime() },
      { id: 'f2', clientId: 'c2', durationMonths: 12, endDateMillis: new Date(2027, 5, 1).getTime() },
    ],
  });

  assert.equal(snapshot.activeClientsCount, 2);
  assert.equal(snapshot.newClientsCount, 1);
  assert.equal(snapshot.todaySessions.length, 1);
  assert.equal(snapshot.todayBookedTotal, 4);
  assert.equal(snapshot.todayCapacityTotal, 6);
  assert.equal(snapshot.waitlistCount, 2);
  assert.equal(snapshot.unreadNotificationsCount, 1);
  assert.equal(snapshot.recentNotifications[0].id, 'n1');
  assert.equal(snapshot.activeClientsWithoutUpcomingCount, 1); // c2 only has CANCELLED
  assert.deepEqual(
    snapshot.upcomingBirthdays.map((b) => [b.clientId, b.daysUntil]),
    [
      ['c2', 0],
      ['c1', 5],
    ]
  );
  assert.deepEqual(
    snapshot.expiringFidelizacoes.map((f) => f.id),
    ['f1']
  );
});
