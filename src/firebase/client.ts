import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { type GreenFixReport, type ReportContact } from '../utils/reports';
import { hashSecretAnswer, type LostFoundItem } from '../utils/lostFound';

const app = initializeApp(firebaseConfig);
// Pass explicit firestoreDatabaseId from firebase-applet-config.json
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function describeAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  if (
    code === 'auth/wrong-password' ||
    code === 'auth/invalid-credential' ||
    code === 'auth/user-not-found' ||
    code === 'auth/invalid-email'
  ) {
    return 'Incorrect email or password.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Wait a moment and try again.';
  }
  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
    return 'This sign-in method is not enabled yet in Firebase Authentication.';
  }
  return 'Could not connect. Please try again.';
}

export async function ensureSessionUser(): Promise<User> {
  if (auth.currentUser) {
    return auth.currentUser;
  }
  const result = await signInAnonymously(auth);
  return result.user;
}

export async function signInAdminWithCredentials(email: string, password: string): Promise<User> {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

// ============ Reports ============
export async function createReport(
  report: GreenFixReport & { photo: string },
  contact: Pick<ReportContact, 'name' | 'email'>,
): Promise<void> {
  const path = `reports/${report.id}`;
  try {
    const batch = writeBatch(db);
    // Public report document never contains reporter name, email, or UID
    batch.set(doc(db, 'reports', report.id), report);
    // Admin-only contact document stored separately
    batch.set(doc(db, 'reportContacts', report.id), {
      reportId: report.id,
      name: contact.name,
      email: contact.email,
      resolvedEmailSent: false,
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function voteOnReport(reportId: string, uid: string): Promise<void> {
  const voteId = `${reportId}_${uid}`;
  const path = `reports/${reportId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'votes', voteId), {
      uid,
      reportId,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'reports', reportId), {
      votes: increment(1),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function advanceReportStatus(
  report: Pick<GreenFixReport, 'id' | 'status'>,
): Promise<void> {
  const path = `reports/${report.id}`;
  const nextStatus = report.status + 1;
  const done = report.status === 1 ? Date.now() : 0;
  try {
    await updateDoc(doc(db, 'reports', report.id), {
      status: nextStatus,
      done,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markResolvedEmailSent(reportId: string): Promise<void> {
  const path = `reportContacts/${reportId}`;
  try {
    await updateDoc(doc(db, 'reportContacts', reportId), {
      resolvedEmailSent: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteReport(reportId: string): Promise<void> {
  const path = `reports/${reportId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'reports', reportId));
    batch.delete(doc(db, 'reportContacts', reportId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadUserVotedReportIds(uid: string): Promise<Set<string>> {
  const path = 'votes';
  try {
    const q = query(collection(db, path), where('uid', '==', uid), limit(500));
    const snapshot = await getDocs(q);
    const ids = new Set<string>();
    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      if (typeof data.reportId === 'string') {
        ids.add(data.reportId);
      }
    });
    return ids;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ============ Lost and Found ============
export async function createLostFoundItem(
  item: LostFoundItem,
  secretContact: string,
  normalizedAnswer: string,
): Promise<void> {
  const publicPath = `lostFound/${item.id}`;
  try {
    if (item.kind === 'lost') {
      await setDoc(doc(db, 'lostFound', item.id), {
        ...item,
        question: '',
        contact: secretContact,
      });
      return;
    }

    const answerHash = await hashSecretAnswer(normalizedAnswer);
    const batch = writeBatch(db);
    // Public doc never receives secret answer or Found item collection info
    batch.set(doc(db, 'lostFound', item.id), {
      ...item,
      contact: '',
    });
    // Admin-only hash index
    batch.set(doc(db, 'lostFoundSecrets', item.id), {
      itemId: item.id,
      answerHash,
    });
    // Answer-gated collection info doc verified by firestore.rules
    batch.set(doc(db, 'lostFoundSecrets', item.id, 'claims', answerHash), {
      itemId: item.id,
      contact: secretContact,
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicPath);
  }
}

export async function verifyFoundItemAnswer(
  itemId: string,
  guess: string,
): Promise<string | null> {
  const guessHash = await hashSecretAnswer(guess);
  const claimRef = doc(db, 'lostFoundSecrets', itemId, 'claims', guessHash);
  try {
    const snap = await getDoc(claimRef);
    if (!snap.exists()) {
      return null;
    }
    const data = snap.data();
    return typeof data.contact === 'string' ? data.contact : null;
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code: unknown }).code)
        : '';
    if (code === 'permission-denied') {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, `lostFoundSecrets/${itemId}/claims`);
  }
}

export async function markLostFoundReturned(itemId: string): Promise<void> {
  const path = `lostFound/${itemId}`;
  try {
    await updateDoc(doc(db, 'lostFound', itemId), {
      status: 1,
      done: Date.now(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLostFoundItem(
  item: Pick<LostFoundItem, 'id' | 'kind'>,
): Promise<void> {
  const path = `lostFound/${item.id}`;
  try {
    if (item.kind === 'lost') {
      await deleteDoc(doc(db, 'lostFound', item.id));
      return;
    }

    const secretRef = doc(db, 'lostFoundSecrets', item.id);
    const secretSnap = await getDoc(secretRef);
    const batch = writeBatch(db);
    batch.delete(doc(db, 'lostFound', item.id));
    if (secretSnap.exists()) {
      const answerHash = secretSnap.data().answerHash;
      if (typeof answerHash === 'string' && /^[0-9a-f]{64}$/.test(answerHash)) {
        batch.delete(doc(db, 'lostFoundSecrets', item.id, 'claims', answerHash));
      }
      batch.delete(secretRef);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function getReadableErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) {
    try {
      const parsed = JSON.parse(error.message) as Partial<FirestoreErrorInfo>;
      if (parsed && typeof parsed.error === 'string') {
        const msg = parsed.error.toLowerCase();
        if (msg.includes('quota exceeded')) {
          return 'Daily database quota exceeded. Quota resets at midnight Pacific.';
        }
        if (msg.includes('permission') || msg.includes('insufficient')) {
          return fallback;
        }
        if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('network')) {
          return 'Database could not be reached. Check your connection and try again.';
        }
      }
    } catch {
      const lower = error.message.toLowerCase();
      if (lower.includes('offline') || lower.includes('unavailable')) {
        return 'Database could not be reached. Check your connection and try again.';
      }
    }
  }
  return fallback;
}
