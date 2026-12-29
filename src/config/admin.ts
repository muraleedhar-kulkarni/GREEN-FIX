// Admin rights are granted exclusively to these non-anonymous Firebase Auth UIDs.
// Mirrors the allowlist inside firestore.rules (isAdmin()).
export const ADMIN_UIDS = [
  'IR9PuuQKVFh5zl6GFcsloKHzFUH3',
  'di290YnlT0hxJPmK3y17pwY1qLq1',
] as const;

export interface AuthIdentity {
  uid?: string | null;
  email?: string | null;
  isAnonymous?: boolean | null;
}

export function isAdminUser(user: AuthIdentity | null | undefined): boolean {
  if (!user || user.isAnonymous || !user.uid) {
    return false;
  }
  return (ADMIN_UIDS as readonly string[]).includes(user.uid);
}
