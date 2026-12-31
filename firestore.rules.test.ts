/**
 * Firestore Security Rules Specification Tests (Dirty Dozen)
 * Run with Firebase Emulator Suite (`@firebase/rules-unit-testing`) when testing locally.
 */

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated live score write', collection: 'liveScore', op: 'update', expect: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified admin email spoof', collection: 'teamProfile', op: 'update', expect: 'PERMISSION_DENIED' },
  { id: 3, name: 'Non-admin player creation', collection: 'players', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow field injection (isVerified)', collection: 'players', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: 5, name: 'Invalid document ID poisoning', collection: 'players', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: 6, name: 'Wickets > 10 out of bounds', collection: 'liveScore', op: 'update', expect: 'PERMISSION_DENIED' },
  { id: 7, name: 'recentBalls array > 12 elements', collection: 'liveScore', op: 'update', expect: 'PERMISSION_DENIED' },
  { id: 8, name: 'Invalid match format enum', collection: 'matches', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: 9, name: 'Spoofed updatedBy UID', collection: 'players', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: 10, name: 'Client-forged updatedAt timestamp', collection: 'liveScore', op: 'update', expect: 'PERMISSION_DENIED' },
  { id: 11, name: 'Unauthenticated read/list on admins', collection: 'admins', op: 'list', expect: 'PERMISSION_DENIED' },
  { id: 12, name: 'Public read of non-public player doc', collection: 'players', op: 'get', expect: 'PERMISSION_DENIED' },
] as const;
