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
