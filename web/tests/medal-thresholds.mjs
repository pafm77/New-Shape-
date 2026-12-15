// Mounted by the local Playwright suite. Exercise the real component without
// creating historical documents or adding a query to the portal.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { StudentAchievementsCard } from '../src/components/StudentEngagementWidgets';

export function checkMedalThresholds() {
  const box = document.createElement('div');
  const root = createRoot(box);
  const client = {id:'mine', weeklyGoalSessions:2};
  const sessions = Array.from({length:50}, (_, i) => ({
    id:'s'+i, startMillis:new Date(2024, 0, 1 + (i % 4) * 7, 10, Math.floor(i / 4)).getTime()
  }));
  const bookings = sessions.map(s => ({
    sessionId:s.id, clientId:client.id, status:'CONFIRMED', attendanceStatus:'PRESENT'
  }));
  const others = Array.from({length:3}, () => ({clientId:'other'}));
  const logs = [
    {clientId:client.id, exerciseName:' Remo', numericKg:12, loggedAtMillis:2},
    {clientId:client.id, exerciseName:'remo ', numericKg:10, loggedAtMillis:1},
  ];
  const own = {clientId:client.id};
  function expect(count, unlocked, extra = {}) {
    flushSync(() => root.render(createElement(StudentAchievementsCard, {
      client, bookings:bookings.slice(0, count), sessions,
      assessments:others, feedbackItems:others, workoutLoadLogs:[], ...extra
    })));
    const checks = [...box.querySelectorAll('span')].filter(s => s.textContent === '✓');
    if (!box.textContent.includes(unlocked + '/8') || checks.length !== unlocked) {
      throw Error('Unexpected medal total at ' + count + ' workouts, expected ' + unlocked);
    }
  }
  try {
    for (const [count, unlocked] of [[0,0],[1,1],[5,1],[6,2],[7,2],[8,3],[9,3],[10,4],
      [24,4],[25,5],[49,5],[50,6]]) expect(count,unlocked);
    expect(50,6,{workoutLoadLogs:logs.map(l => ({...l,clientId:'other'}))});
    expect(50,7,{workoutLoadLogs:logs, assessments:[own],feedbackItems:[own,own]});
    expect(50,8,{workoutLoadLogs:logs, assessments:[own,own]});
    expect(50,8,{workoutLoadLogs:logs, feedbackItems:[own,own,own]});
    expect(0,0);
  } finally { root.unmount(); }
}
