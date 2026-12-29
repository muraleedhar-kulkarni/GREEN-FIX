export const ADMIN_EMAIL = '202601120034@mitaoe.ac.in';

// Replace with the Firebase Auth UID of the 202601120034@mitaoe.ac.in account
// after creating it in Firebase Console -> Authentication -> Users.
export const ADMIN_UID = 'IR9PuuQKVFh5zl6GFcsloKHzFUH3';

export interface AuthIdentity {
  uid?: string | null;
  email?: string | null;
  isAnonymous?: boolean | null;
}

export function isAdminUser(user: AuthIdentity | null | undefined): boolean {
  if (!user || user.isAnonymous || !user.uid) {
    return false;
  }
  return user.uid === ADMIN_UID;
}
