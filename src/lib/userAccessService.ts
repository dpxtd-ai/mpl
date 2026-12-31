import { deleteApp } from 'firebase/app';
import { createUserWithEmailAndPassword, signOut, updateProfile } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  getStaffCreatorAuth,
  handleFirestoreError,
  OperationType,
  usernameToEmail,
} from './firebase';
import type { AppUser } from '../types/cricket';

const USERNAME_PATTERN = /^[a-z0-9_.-]{3,32}$/;

export interface CreateStaffInput {
  username: string;
  password: string;
  displayName: string;
  canTeams: boolean;
  canRegister: boolean;
  canAuction: boolean;
  canSchedule: boolean;
  canScorer: boolean;
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(raw: string): string {
  const clean = normalizeUsername(raw);
  if (!USERNAME_PATTERN.test(clean)) {
    throw new Error(
      'Username must be 3–32 characters using lowercase letters, numbers, dots, underscores, or hyphens.'
    );
  }
  return clean;
}

function mapAppUser(uid: string, raw: Record<string, unknown>): AppUser {
  return {
    uid,
    username: String(raw.username ?? ''),
    displayName: String(raw.displayName ?? ''),
    email: String(raw.email ?? ''),
    role: 'staff',
    canTeams: Boolean(raw.canTeams),
    canRegister: Boolean(raw.canRegister),
    canAuction: Boolean(raw.canAuction),
    canSchedule: Boolean(raw.canSchedule),
    canScorer: Boolean(raw.canScorer),
    active: Boolean(raw.active),
    createdBy: String(raw.createdBy ?? ''),
  };
}

export function subscribeOwnAppUser(
  uid: string,
  onData: (user: AppUser | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'appUsers', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapAppUser(snap.id, snap.data()));
    },
    (err) => {
      console.error('Failed to read user access:', err);
      onData(null);
    }
  );
}

export function subscribeAllAppUsers(onData: (users: AppUser[]) => void): Unsubscribe {
  const q = query(collection(db, 'appUsers'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapAppUser(d.id, d.data()))
        .sort((a, b) => a.username.localeCompare(b.username));
      onData(list);
    },
    (err) => {
      console.error('Failed to list app users:', err);
      onData([]);
    }
  );
}

export async function createStaffUser(input: CreateStaffInput): Promise<AppUser> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) {
    throw new Error('Admin must be signed in to create staff users.');
  }

  const username = validateUsername(input.username);
  const displayName = input.displayName.trim().slice(0, 80) || username;
  if (input.password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const email = usernameToEmail(username);
  const { secondaryApp, secondaryAuth } = getStaffCreatorAuth();

  try {
    const credential = await createUserWithEmailAndPassword(secondaryAuth, email, input.password);
    await updateProfile(credential.user, { displayName });
    const newUid = credential.user.uid;
    await signOut(secondaryAuth);

    const payload = {
      username,
      displayName,
      email,
      role: 'staff' as const,
      canTeams: Boolean(input.canTeams),
      canRegister: Boolean(input.canRegister),
      canAuction: Boolean(input.canAuction),
      canSchedule: Boolean(input.canSchedule),
      canScorer: Boolean(input.canScorer),
      active: true,
      createdBy: adminUid,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'appUsers', newUid), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `appUsers/${newUid}`);
    }

    return {
      uid: newUid,
      username,
      displayName,
      email,
      role: 'staff',
      canTeams: Boolean(input.canTeams),
      canRegister: Boolean(input.canRegister),
      canAuction: Boolean(input.canAuction),
      canSchedule: Boolean(input.canSchedule),
      canScorer: Boolean(input.canScorer),
      active: true,
      createdBy: adminUid,
    };
  } finally {
    await deleteApp(secondaryApp).catch(() => undefined);
  }
}

export async function updateStaffPermissions(
  target: AppUser,
  updates: Partial<
    Pick<
      AppUser,
      'displayName' | 'canTeams' | 'canRegister' | 'canAuction' | 'canSchedule' | 'canScorer' | 'active'
    >
  >
): Promise<void> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) {
    throw new Error('Admin must be signed in to update user permissions.');
  }

  try {
    await updateDoc(doc(db, 'appUsers', target.uid), {
      displayName: (updates.displayName ?? target.displayName).trim().slice(0, 80) || target.username,
      canTeams: updates.canTeams ?? target.canTeams,
      canRegister: updates.canRegister ?? target.canRegister,
      canAuction: updates.canAuction ?? target.canAuction,
      canSchedule: updates.canSchedule ?? target.canSchedule,
      canScorer: updates.canScorer ?? target.canScorer,
      active: updates.active ?? target.active,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appUsers/${target.uid}`);
  }
}

export async function removeStaffUserAccess(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'appUsers', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `appUsers/${uid}`);
  }
}
