import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { DEFAULT_LIVE_SCORE, DEFAULT_MATCHES, DEFAULT_PLAYERS, DEFAULT_TEAM_PROFILE } from '../data/seedData';
import {
  FIELD_LIMITS,
  type LiveScore,
  type MatchFixture,
  type Player,
  type TeamProfile,
} from '../types/cricket';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

function clip(val: string, max: number): string {
  return val.trim().slice(0, max);
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function sanitizeId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64) || `item-${Date.now()}`;
}

export function formatOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const overs = Math.floor(safeBalls / 6);
  const balls = safeBalls % 6;
  return `${overs}.${balls}`;
}

export function calcRunRate(runs: number, legalBalls: number): string {
  if (legalBalls <= 0) return '0.00';
  return ((runs / legalBalls) * 6).toFixed(2);
}

export function calcRequiredRunRate(target: number, runs: number, legalBalls: number, oversLimit: number): string {
  const totalBalls = oversLimit * 6;
  const remaining = totalBalls - legalBalls;
  const needed = target - runs;
  if (target <= 0 || needed <= 0) return '0.00';
  if (remaining <= 0) return '—';
  return ((needed / remaining) * 6).toFixed(2);
}

export function calcStrikeRate(runs: number, balls: number): string {
  if (balls <= 0) return '0.0';
  return ((runs / balls) * 100).toFixed(1);
}

export function calcEconomy(runs: number, legalBalls: number): string {
  if (legalBalls <= 0) return '0.00';
  return ((runs / legalBalls) * 6).toFixed(2);
}

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('You must sign in as an authorized administrator to save changes.');
  }
  return uid;
}

// --- Real-time Subscriptions ---

export function subscribeTeamProfile(
  onData: (profile: TeamProfile | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'teamProfile';
  const q = query(collection(db, path), where('isPublic', '==', true), limit(1));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) {
        onData(null);
        return;
      }
      const d = snap.docs[0];
      const raw = d.data();
      onData({
        id: d.id,
        name: String(raw.name ?? ''),
        tagline: String(raw.tagline ?? ''),
        founded: Number(raw.founded ?? 1998),
        division: String(raw.division ?? ''),
        homeGround: String(raw.homeGround ?? ''),
        city: String(raw.city ?? ''),
        captain: String(raw.captain ?? ''),
        headCoach: String(raw.headCoach ?? ''),
        capacity: Number(raw.capacity ?? 0),
        pitchType: String(raw.pitchType ?? ''),
        seasonYear: Number(raw.seasonYear ?? 2026),
        wins: Number(raw.wins ?? 0),
        losses: Number(raw.losses ?? 0),
        draws: Number(raw.draws ?? 0),
        netRunRate: String(raw.netRunRate ?? '0.00'),
        totalRuns: Number(raw.totalRuns ?? 0),
        totalWickets: Number(raw.totalWickets ?? 0),
        quote: String(raw.quote ?? ''),
        quoteAuthor: String(raw.quoteAuthor ?? ''),
        isPublic: Boolean(raw.isPublic ?? true),
      });
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Logged in handleFirestoreError; caller handles fallback gracefully.
      }
    }
  );
}

export function subscribePlayers(
  onData: (players: Player[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'players';
  const q = query(collection(db, path), where('isPublic', '==', true), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list: Player[] = snap.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          name: String(raw.name ?? ''),
          jerseyNumber: Number(raw.jerseyNumber ?? 0),
          role: raw.role ?? 'batter',
          battingStyle: String(raw.battingStyle ?? ''),
          bowlingStyle: String(raw.bowlingStyle ?? ''),
          matches: Number(raw.matches ?? 0),
          innings: Number(raw.innings ?? 0),
          runs: Number(raw.runs ?? 0),
          highScore: String(raw.highScore ?? '0'),
          battingAvg: Number(raw.battingAvg ?? 0),
          strikeRate: Number(raw.strikeRate ?? 0),
          fifties: Number(raw.fifties ?? 0),
          hundreds: Number(raw.hundreds ?? 0),
          wickets: Number(raw.wickets ?? 0),
          bowlingAvg: Number(raw.bowlingAvg ?? 0),
          economy: Number(raw.economy ?? 0),
          bestBowling: String(raw.bestBowling ?? '-'),
          catches: Number(raw.catches ?? 0),
          isCaptain: Boolean(raw.isCaptain),
          featuredSlot: raw.featuredSlot ?? 'none',
          recentScores: Array.isArray(raw.recentScores)
            ? raw.recentScores.slice(0, FIELD_LIMITS.RECENT_SCORES_MAX).map(Number)
            : [],
          bio: String(raw.bio ?? ''),
          isPublic: Boolean(raw.isPublic ?? true),
        };
      });
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Handled gracefully.
      }
    }
  );
}

export function subscribeMatches(
  onData: (matches: MatchFixture[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'matches';
  const q = query(collection(db, path), where('isPublic', '==', true), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list: MatchFixture[] = snap.docs
        .map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            opponent: String(raw.opponent ?? ''),
            opponentShort: String(raw.opponentShort ?? ''),
            format: raw.format ?? 'T20',
            date: String(raw.date ?? ''),
            time: String(raw.time ?? ''),
            venue: String(raw.venue ?? ''),
            isHome: Boolean(raw.isHome),
            status: raw.status ?? 'upcoming',
            series: String(raw.series ?? ''),
            homeScore: String(raw.homeScore ?? ''),
            opponentScore: String(raw.opponentScore ?? ''),
            resultSummary: String(raw.resultSummary ?? ''),
            tossSummary: String(raw.tossSummary ?? ''),
            playerOfMatch: String(raw.playerOfMatch ?? ''),
            sortOrder: Number(raw.sortOrder ?? 99),
            isPublic: Boolean(raw.isPublic ?? true),
          };
        })
        .sort((a, b) => a.sortOrder - b.sortOrder);
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Handled gracefully.
      }
    }
  );
}

export function subscribeLiveScore(
  onData: (score: LiveScore | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'liveScore';
  const q = query(collection(db, path), where('isPublic', '==', true), limit(1));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) {
        onData(null);
        return;
      }
      const d = snap.docs[0];
      const raw = d.data();
      onData({
        id: d.id,
        matchTitle: String(raw.matchTitle ?? ''),
        series: String(raw.series ?? ''),
        format: raw.format ?? 'T20',
        venue: String(raw.venue ?? ''),
        status: raw.status ?? 'live',
        statusNote: String(raw.statusNote ?? ''),
        battingTeam: String(raw.battingTeam ?? ''),
        battingShort: String(raw.battingShort ?? ''),
        bowlingTeam: String(raw.bowlingTeam ?? ''),
        bowlingShort: String(raw.bowlingShort ?? ''),
        runs: Number(raw.runs ?? 0),
        wickets: Number(raw.wickets ?? 0),
        legalBalls: Number(raw.legalBalls ?? 0),
        oversLimit: Number(raw.oversLimit ?? 20),
        target: Number(raw.target ?? 0),
        inningsNumber: Number(raw.inningsNumber ?? 1),
        firstInningsSummary: String(raw.firstInningsSummary ?? ''),
        strikerName: String(raw.strikerName ?? ''),
        strikerRuns: Number(raw.strikerRuns ?? 0),
        strikerBalls: Number(raw.strikerBalls ?? 0),
        strikerFours: Number(raw.strikerFours ?? 0),
        strikerSixes: Number(raw.strikerSixes ?? 0),
        nonStrikerName: String(raw.nonStrikerName ?? ''),
        nonStrikerRuns: Number(raw.nonStrikerRuns ?? 0),
        nonStrikerBalls: Number(raw.nonStrikerBalls ?? 0),
        nonStrikerFours: Number(raw.nonStrikerFours ?? 0),
        nonStrikerSixes: Number(raw.nonStrikerSixes ?? 0),
        bowlerName: String(raw.bowlerName ?? ''),
        bowlerLegalBalls: Number(raw.bowlerLegalBalls ?? 0),
        bowlerMaidens: Number(raw.bowlerMaidens ?? 0),
        bowlerRuns: Number(raw.bowlerRuns ?? 0),
        bowlerWickets: Number(raw.bowlerWickets ?? 0),
        recentBalls: Array.isArray(raw.recentBalls)
          ? raw.recentBalls.slice(0, FIELD_LIMITS.RECENT_BALLS_MAX).map(String)
          : [],
        lastCommentary: String(raw.lastCommentary ?? ''),
        commentaryLog: Array.isArray(raw.commentaryLog)
          ? raw.commentaryLog.slice(0, FIELD_LIMITS.COMMENTARY_LOG_MAX).map(String)
          : [],
        isPublic: Boolean(raw.isPublic ?? true),
      });
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Handled gracefully.
      }
    }
  );
}

// --- Payload Builders (strict schema alignment) ---

function buildTeamProfilePayload(profile: Omit<TeamProfile, 'id'>, uid: string) {
  return {
    name: clip(profile.name, FIELD_LIMITS.NAME_MAX),
    tagline: clip(profile.tagline, FIELD_LIMITS.TAGLINE_MAX),
    founded: clamp(Math.round(profile.founded), 1800, 2100),
    division: clip(profile.division, FIELD_LIMITS.NAME_MAX),
    homeGround: clip(profile.homeGround, 100),
    city: clip(profile.city, FIELD_LIMITS.NAME_MAX),
    captain: clip(profile.captain, FIELD_LIMITS.NAME_MAX),
    headCoach: clip(profile.headCoach, FIELD_LIMITS.NAME_MAX),
    capacity: clamp(Math.round(profile.capacity), 0, 200000),
    pitchType: clip(profile.pitchType, FIELD_LIMITS.NAME_MAX),
    seasonYear: clamp(Math.round(profile.seasonYear), 2000, 2100),
    wins: clamp(Math.round(profile.wins), 0, 1000),
    losses: clamp(Math.round(profile.losses), 0, 1000),
    draws: clamp(Math.round(profile.draws), 0, 1000),
    netRunRate: clip(profile.netRunRate || '0.00', 16),
    totalRuns: clamp(Math.round(profile.totalRuns), 0, 1000000),
    totalWickets: clamp(Math.round(profile.totalWickets), 0, 10000),
    quote: clip(profile.quote, FIELD_LIMITS.QUOTE_MAX),
    quoteAuthor: clip(profile.quoteAuthor, 100),
    isPublic: true,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
}

function buildPlayerPayload(player: Omit<Player, 'id'>, uid: string) {
  return {
    name: clip(player.name, FIELD_LIMITS.NAME_MAX),
    jerseyNumber: clamp(Math.round(player.jerseyNumber), 0, 99),
    role: player.role,
    battingStyle: clip(player.battingStyle || 'Right-hand bat', 60),
    bowlingStyle: clip(player.bowlingStyle || 'None', 60),
    matches: clamp(Math.round(player.matches), 0, 1000),
    innings: clamp(Math.round(player.innings), 0, 2000),
    runs: clamp(Math.round(player.runs), 0, 50000),
    highScore: clip(player.highScore || '0', 16),
    battingAvg: clamp(Number(player.battingAvg.toFixed(1)), 0, 300),
    strikeRate: clamp(Number(player.strikeRate.toFixed(1)), 0, 500),
    fifties: clamp(Math.round(player.fifties), 0, 500),
    hundreds: clamp(Math.round(player.hundreds), 0, 200),
    wickets: clamp(Math.round(player.wickets), 0, 2000),
    bowlingAvg: clamp(Number(player.bowlingAvg.toFixed(1)), 0, 300),
    economy: clamp(Number(player.economy.toFixed(2)), 0, 50),
    bestBowling: clip(player.bestBowling || '-', 16),
    catches: clamp(Math.round(player.catches), 0, 1000),
    isCaptain: Boolean(player.isCaptain),
    featuredSlot: player.featuredSlot,
    recentScores: (player.recentScores ?? [])
      .slice(0, FIELD_LIMITS.RECENT_SCORES_MAX)
      .map((n) => clamp(Math.round(n), 0, 500)),
    bio: clip(player.bio, FIELD_LIMITS.BIO_MAX),
    isPublic: true,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
}

function buildMatchPayload(fixture: Omit<MatchFixture, 'id'>, uid: string) {
  return {
    opponent: clip(fixture.opponent, FIELD_LIMITS.NAME_MAX),
    opponentShort: clip(fixture.opponentShort.toUpperCase() || 'OPP', FIELD_LIMITS.SHORT_MAX),
    format: fixture.format,
    date: clip(fixture.date, 40),
    time: clip(fixture.time, 20),
    venue: clip(fixture.venue, FIELD_LIMITS.VENUE_MAX),
    isHome: Boolean(fixture.isHome),
    status: fixture.status,
    series: clip(fixture.series || 'League Fixture', FIELD_LIMITS.NAME_MAX),
    homeScore: clip(fixture.homeScore, 30),
    opponentScore: clip(fixture.opponentScore, 30),
    resultSummary: clip(fixture.resultSummary, FIELD_LIMITS.RESULT_MAX),
    tossSummary: clip(fixture.tossSummary, 160),
    playerOfMatch: clip(fixture.playerOfMatch, FIELD_LIMITS.NAME_MAX),
    sortOrder: clamp(Math.round(fixture.sortOrder), 0, 10000),
    isPublic: true,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
}

function buildLiveScorePayload(live: Omit<LiveScore, 'id'>, uid: string) {
  return {
    matchTitle: clip(live.matchTitle, 100),
    series: clip(live.series, FIELD_LIMITS.NAME_MAX),
    format: live.format,
    venue: clip(live.venue, FIELD_LIMITS.VENUE_MAX),
    status: live.status,
    statusNote: clip(live.statusNote, 180),
    battingTeam: clip(live.battingTeam, 50),
    battingShort: clip(live.battingShort.toUpperCase(), FIELD_LIMITS.SHORT_MAX),
    bowlingTeam: clip(live.bowlingTeam, 50),
    bowlingShort: clip(live.bowlingShort.toUpperCase(), FIELD_LIMITS.SHORT_MAX),
    runs: clamp(Math.round(live.runs), 0, 1000),
    wickets: clamp(Math.round(live.wickets), 0, 10),
    legalBalls: clamp(Math.round(live.legalBalls), 0, 3000),
    oversLimit: clamp(Math.round(live.oversLimit), 1, 450),
    target: clamp(Math.round(live.target), 0, 1000),
    inningsNumber: clamp(Math.round(live.inningsNumber), 1, 4),
    firstInningsSummary: clip(live.firstInningsSummary, FIELD_LIMITS.NAME_MAX),
    strikerName: clip(live.strikerName, FIELD_LIMITS.NAME_MAX),
    strikerRuns: clamp(Math.round(live.strikerRuns), 0, 500),
    strikerBalls: clamp(Math.round(live.strikerBalls), 0, 600),
    strikerFours: clamp(Math.round(live.strikerFours), 0, 100),
    strikerSixes: clamp(Math.round(live.strikerSixes), 0, 50),
    nonStrikerName: clip(live.nonStrikerName, FIELD_LIMITS.NAME_MAX),
    nonStrikerRuns: clamp(Math.round(live.nonStrikerRuns), 0, 500),
    nonStrikerBalls: clamp(Math.round(live.nonStrikerBalls), 0, 600),
    nonStrikerFours: clamp(Math.round(live.nonStrikerFours), 0, 100),
    nonStrikerSixes: clamp(Math.round(live.nonStrikerSixes), 0, 50),
    bowlerName: clip(live.bowlerName, FIELD_LIMITS.NAME_MAX),
    bowlerLegalBalls: clamp(Math.round(live.bowlerLegalBalls), 0, 600),
    bowlerMaidens: clamp(Math.round(live.bowlerMaidens), 0, 50),
    bowlerRuns: clamp(Math.round(live.bowlerRuns), 0, 300),
    bowlerWickets: clamp(Math.round(live.bowlerWickets), 0, 10),
    recentBalls: (live.recentBalls ?? [])
      .slice(0, FIELD_LIMITS.RECENT_BALLS_MAX)
      .map((b) => clip(b, 8)),
    lastCommentary: clip(live.lastCommentary, FIELD_LIMITS.COMMENTARY_MAX),
    commentaryLog: (live.commentaryLog ?? [])
      .slice(0, FIELD_LIMITS.COMMENTARY_LOG_MAX)
      .map((c) => clip(c, FIELD_LIMITS.COMMENTARY_MAX)),
    isPublic: true,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
}

// --- Admin Write Operations ---

export async function saveTeamProfile(profile: TeamProfile): Promise<void> {
  const uid = requireUid();
  const docId = sanitizeId(profile.id || 'club');
  const path = `teamProfile/${docId}`;
  try {
    await setDoc(doc(db, 'teamProfile', docId), buildTeamProfilePayload(profile, uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function savePlayer(player: Player): Promise<void> {
  const uid = requireUid();
  const docId = sanitizeId(player.id || `p-${player.name}`);
  const path = `players/${docId}`;
  try {
    await setDoc(doc(db, 'players', docId), buildPlayerPayload(player, uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removePlayer(playerId: string): Promise<void> {
  requireUid();
  const docId = sanitizeId(playerId);
  const path = `players/${docId}`;
  try {
    await deleteDoc(doc(db, 'players', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveMatchFixture(fixture: MatchFixture): Promise<void> {
  const uid = requireUid();
  const docId = sanitizeId(fixture.id || `m-${fixture.opponent}`);
  const path = `matches/${docId}`;
  try {
    await setDoc(doc(db, 'matches', docId), buildMatchPayload(fixture, uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeMatchFixture(matchId: string): Promise<void> {
  requireUid();
  const docId = sanitizeId(matchId);
  const path = `matches/${docId}`;
  try {
    await deleteDoc(doc(db, 'matches', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveLiveScore(live: LiveScore): Promise<void> {
  const uid = requireUid();
  const docId = sanitizeId(live.id || 'current');
  const path = `liveScore/${docId}`;
  try {
    await setDoc(doc(db, 'liveScore', docId), buildLiveScorePayload(live, uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function seedInitialClubData(): Promise<void> {
  const uid = requireUid();
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'teamProfile', DEFAULT_TEAM_PROFILE.id),
      buildTeamProfilePayload(DEFAULT_TEAM_PROFILE, uid)
    );
    batch.set(
      doc(db, 'liveScore', DEFAULT_LIVE_SCORE.id),
      buildLiveScorePayload(DEFAULT_LIVE_SCORE, uid)
    );
    for (const player of DEFAULT_PLAYERS) {
      batch.set(doc(db, 'players', player.id), buildPlayerPayload(player, uid));
    }
    for (const fixture of DEFAULT_MATCHES) {
      batch.set(doc(db, 'matches', fixture.id), buildMatchPayload(fixture, uid));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch-seed');
  }
}
