type AccountStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
type AccountSnapshot = { id: string; uid: string; status: AccountStatus };

// UI state belongs to the identity that produced it; server rules remain authoritative.
export function resolvePtApproval(
  uid: string | null | undefined,
  readyUid: string | null,
  account: AccountSnapshot | null,
): { ready: boolean; status: AccountStatus } {
  if (!uid || readyUid !== uid) return { ready: false, status: 'PENDING' };
  if (!account || account.uid !== uid || account.id !== uid) {
    return { ready: true, status: 'PENDING' };
  }
  return { ready: true, status: account.status };
}
