// Ephemeral UI confirmation. Firestore authorization remains a server responsibility.
export type StudentSession = Readonly<{
  memberUid: string;
  studioUid: string;
  clientId: string;
  pinHash: string;
}>;

export function matchesStudentSession(
  session: StudentSession | null, memberUid: string | undefined, studioUid: string,
  clientId: string, pinHash?: string
): boolean {
  return !!session && !!memberUid && !!studioUid && !!clientId &&
    session.memberUid === memberUid && session.studioUid === studioUid &&
    session.clientId === clientId && session.pinHash === (pinHash ?? '');
}

export function canReplacePin(stored: unknown, expected: string): boolean {
  return (stored ?? '') === expected;
}

export function validStudentId(value: string | undefined): string {
  return value && /^[a-zA-Z0-9_-]{1,128}$/.test(value) ? value : '';
}
