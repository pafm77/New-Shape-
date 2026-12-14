// Keep list browsing inexpensive; profile data is requested only when needed.
export function trainingAndAssessmentDemand(
  role: string, ptTab: string, studentTab: string, clientProfileOpen = false
): {training: boolean; assessments: boolean} {
  const profile = role === 'PT' && ptTab === 'clients' && clientProfileOpen;
  return {
    training: profile || (role === 'PT' && (ptTab === 'training' || ptTab === 'assessment')) ||
      (role === 'STUDENT' && (studentTab === 'treino' || studentTab === 'avaliacao')),
    assessments: profile || (role === 'PT' && ptTab === 'assessment') ||
      (role === 'STUDENT' && studentTab === 'avaliacao'),
  };
}

// Immutable readiness update; an unrelated module keeps its existing state.
export function withBundleReadiness<K extends string, T extends Record<K, boolean>>(
  state: T, key: K, ready: boolean
): T {
  return state[key] === ready ? state : { ...state, [key]: ready };
}

// Keep independent request gates for these groups so a partially loaded
// history never marks a plan or the full report as ready.
export function trainingReads(reason: 'training' | 'feedback' | 'achievements') {
  switch (reason) {
    case 'feedback': return ['feedback'] as const;
    case 'achievements': return ['workoutLogs', 'feedback', 'assessments'] as const;
    case 'training': return ['training', 'workoutLogs', 'feedback'] as const;
  }
}
