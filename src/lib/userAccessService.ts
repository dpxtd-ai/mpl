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
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, db, handleFirestoreError, OperationType } from './firebase';
import type { AppUser } from '../types/cricket';

const EMAIL_PATTERN = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

export interface CreateGoogleUserInput {
  email: string;
  displayName: string;
  canTeams: boolean;
  canRegister: boolean;
  canAuction: boolean;
  canSchedule: boolean;
  canScorer: boolean;
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateEmail(raw: string): string {
  const clean = normalizeEmail(raw);
  if (clean.length < 5 || clean.length > 120 || !EMAIL_PATTERN.test(clean)) {
    throw new Error('Enter a valid Google email address (e.g. name@gmail.com).');
  }
  if (clean === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    throw new Error('The primary admin account already has full access to all menus.');
  }
  return clean;
}

function mapAppUser(id: string, raw: Record<string, unknown>): AppUser {
  return {
    email: normalizeEmail(String(raw.email ?? id)),
    displayName: String(raw.displayName ?? id),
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
  email: string,
  onData: (user: AppUser | null) => void
): Unsubscribe {
  const normalized = normalizeEmail(email);
  return onSnapshot(
    doc(db, 'appUsers', normalized),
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
  const q = query(collection(db, 'appUsers'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapAppUser(d.id, d.data()))
        .sort((a, b) => a.email.localeCompare(b.email));
      onData(list);
    },
    (err) => {
      console.error('Failed to list app users:', err);
      onData([]);
    }
  );
}

export async function addGoogleUserAccess(input: CreateGoogleUserInput): Promise<AppUser> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) {
    throw new Error('Admin must be signed in with Google to add users.');
  }

  const email = validateEmail(input.email);
  const displayName = input.displayName.trim().slice(0, 80) || email.split('@')[0] || email;

  const payload = {
    email,
    displayName,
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
    await setDoc(doc(db, 'appUsers', email), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `appUsers/${email}`);
  }

  return {
    email,
    displayName,
    role: 'staff',
    canTeams: Boolean(input.canTeams),
    canRegister: Boolean(input.canRegister),
    canAuction: Boolean(input.canAuction),
    canSchedule: Boolean(input.canSchedule),
    canScorer: Boolean(input.canScorer),
    active: true,
    createdBy: adminUid,
  };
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

  const email = normalizeEmail(target.email);
  try {
    await updateDoc(doc(db, 'appUsers', email), {
      displayName: (updates.displayName ?? target.displayName).trim().slice(0, 80) || email,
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
    handleFirestoreError(err, OperationType.UPDATE, `appUsers/${email}`);
  }
}

export async function removeStaffUserAccess(email: string): Promise<void> {
  const normalized = normalizeEmail(email);
  try {
    await deleteDoc(doc(db, 'appUsers', normalized));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `appUsers/${normalized}`);
  }
}
