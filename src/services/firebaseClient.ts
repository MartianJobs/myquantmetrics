import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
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
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { ChartDrawing, Timeframe } from '../types/terminal';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;

export type OperationTypeValue = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationTypeValue;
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

export function handleFirestoreError(error: unknown, operationType: OperationTypeValue, path: string | null): never {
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

export async function testFirestoreConnection(): Promise<{ connected: boolean; error?: string }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { connected: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      return { connected: false, error: 'Firestore client is offline. Check Firebase configuration.' };
    }
    // Permission denied on nonexistent test doc still confirms live network reachability to Firestore
    return { connected: true };
  }
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export interface UserWorkspaceDoc {
  virtualBalance: number;
  initialBalance: number;
  defaultSymbol: string;
  defaultTimeframe: Timeframe;
}

export async function loadOrCreateUserWorkspace(uid: string): Promise<UserWorkspaceDoc> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        virtualBalance: typeof data.virtualBalance === 'number' ? data.virtualBalance : 100000,
        initialBalance: typeof data.initialBalance === 'number' ? data.initialBalance : 100000,
        defaultSymbol: typeof data.defaultSymbol === 'string' ? data.defaultSymbol : 'SPY',
        defaultTimeframe: (data.defaultTimeframe as Timeframe) || '1D',
      };
    }
    const initial: UserWorkspaceDoc = {
      virtualBalance: 100000,
      initialBalance: 100000,
      defaultSymbol: 'SPY',
      defaultTimeframe: '1D',
    };
    await setDoc(ref, {
      userId: uid,
      ...initial,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return initial;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function updateUserWorkspace(uid: string, patch: Partial<UserWorkspaceDoc>): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchUserDrawings(uid: string): Promise<ChartDrawing[]> {
  const path = `users/${uid}/drawings`;
  try {
    const q = query(collection(db, path), where('userId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const created = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString();
      return {
        id: d.id,
        symbol: String(data.symbol ?? 'SPY'),
        timeframe: (data.timeframe as Timeframe) ?? '1D',
        toolType: (data.toolType as ChartDrawing['toolType']) ?? 'trendline',
        label: String(data.label ?? ''),
        color: String(data.color ?? '#38BDF8'),
        p1Time: Number(data.p1Time ?? 0),
        p1Price: Number(data.p1Price ?? 0),
        p2Time: Number(data.p2Time ?? 0),
        p2Price: Number(data.p2Price ?? 0),
        createdAt: created,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveUserDrawing(uid: string, drawing: ChartDrawing): Promise<void> {
  const path = `users/${uid}/drawings/${drawing.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'drawings', drawing.id), {
      userId: uid,
      symbol: drawing.symbol.slice(0, 24),
      timeframe: drawing.timeframe,
      toolType: drawing.toolType,
      label: drawing.label.slice(0, 120),
      color: drawing.color.slice(0, 32),
      p1Time: drawing.p1Time,
      p1Price: drawing.p1Price,
      p2Time: drawing.p2Time,
      p2Price: drawing.p2Price,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteUserDrawing(uid: string, drawingId: string): Promise<void> {
  const path = `users/${uid}/drawings/${drawingId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'drawings', drawingId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
