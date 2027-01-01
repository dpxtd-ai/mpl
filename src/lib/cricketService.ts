import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_LIVE_SCORE,
  DEFAULT_TEAM_PROFILE,
  DEFAULT_TEAMS,
} from '../data/seedData';
import {
  FIELD_LIMITS,
  type ArchivedPlayerMapping,
  type AuctionArchive,
  type HomeSlide,
  type LiveScore,
  type MatchFixture,
  type Player,
  type Team,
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
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 64) || `item-${Date.now()}`
  );
}

export function formatOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  return `${Math.floor(safeBalls / 6)}.${safeBalls % 6}`;
}

export function calcRunRate(runs: number, legalBalls: number): string {
  if (legalBalls <= 0) return '0.00';
  return ((runs / legalBalls) * 6).toFixed(2);
}

export function calcRequiredRunRate(
  target: number,
  runs: number,
  legalBalls: number,
  oversLimit: number
): string {
  const remaining = oversLimit * 6 - legalBalls;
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

/**
 * Compress an uploaded player photo on-device to a crisp 240x240 JPEG data URL
 * so it fits comfortably within Firestore document size limits.
 */
export async function compressPlayerPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image data.'));
      img.onload = () => {
        const size = 240;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image processing is not supported in this browser.'));
          return;
        }
        // Center-crop square portrait
        const scale = Math.max(size / img.width, size / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const dx = (size - drawW) / 2;
        const dy = (size - drawH) / 2;
        ctx.fillStyle = '#E9EEEA';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, dx, dy, drawW, drawH);

        let quality = 0.78;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 58000 && quality > 0.35) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > FIELD_LIMITS.PHOTO_URL_MAX) {
          reject(new Error('Image is still too large after compression. Try a smaller photo.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Compress an uploaded home page banner slide photo to a wide 16:10 JPEG data URL
 * so it stays crisp and fits comfortably within Firestore document size limits.
 */
export async function compressSlidePhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image data.'));
      img.onload = () => {
        const width = 640;
        const height = 400;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image processing is not supported in this browser.'));
          return;
        }
        const scale = Math.max(width / img.width, height / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const dx = (width - drawW) / 2;
        const dy = (height - drawH) / 2;
        ctx.fillStyle = '#0D261C';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, dx, dy, drawW, drawH);

        let quality = 0.78;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 58000 && quality > 0.3) {
          quality -= 0.08;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > FIELD_LIMITS.PHOTO_URL_MAX) {
          reject(new Error('Image is still too large after compression. Try a smaller photo or use an HTTPS image URL.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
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
        founded: Number(raw.founded ?? 2026),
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
        // Logged
      }
    }
  );
}

export function subscribeTeams(
  onData: (teams: Team[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'teams';
  const q = query(collection(db, path), where('isPublic', '==', true), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const list: Team[] = snap.docs
        .map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            name: String(raw.name ?? ''),
            shortCode: String(raw.shortCode ?? ''),
            ownerName: String(raw.ownerName ?? ''),
            totalPoints: Number(raw.totalPoints ?? 0),
            remainingPoints: Number(raw.remainingPoints ?? 0),
            playersCount: Number(raw.playersCount ?? 0),
            isPublic: Boolean(raw.isPublic ?? true),
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Logged
      }
    }
  );
}

export function subscribePlayers(
  onData: (players: Player[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'players';
  const q = query(collection(db, path), where('isPublic', '==', true), limit(100));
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
          battingStyle: String(raw.battingStyle ?? 'Right-hand bat'),
          bowlingStyle: String(raw.bowlingStyle ?? 'None'),
          photoUrl: String(raw.photoUrl ?? ''),
          basePoints: Number(raw.basePoints ?? 0),
          soldPoints: Number(raw.soldPoints ?? 0),
          auctionStatus: raw.auctionStatus === 'sold' ? 'sold' : 'unsold',
          teamId: String(raw.teamId ?? ''),
          teamName: String(raw.teamName ?? ''),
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
        // Logged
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
          // Guard gracefully if an older schema document is still present before reset
          const legacyOpponent = raw.opponent ? String(raw.opponent) : '';
          const legacyShort = raw.opponentShort ? String(raw.opponentShort) : '';
          const rawFormat: MatchFixture['format'] =
            raw.format === 'Underarm' ? 'Underarm' : 'Overarm';
          return {
            id: d.id,
            teamAId: String(raw.teamAId ?? ''),
            teamAName: String(raw.teamAName ?? 'Team A'),
            teamAShort: String(raw.teamAShort ?? 'TMA'),
            teamBId: String(raw.teamBId ?? ''),
            teamBName: String(raw.teamBName ?? (legacyOpponent || 'Team B')),
            teamBShort: String(raw.teamBShort ?? (legacyShort || 'TMB')),
            format: rawFormat,
            overs: Number(raw.overs ?? (rawFormat === 'Underarm' ? 5 : 6)),
            date: String(raw.date ?? ''),
            time: String(raw.time ?? ''),
            venue: String(raw.venue ?? ''),
            status: raw.status ?? 'upcoming',
            series: String(raw.series ?? ''),
            teamAScore: String(raw.teamAScore ?? raw.homeScore ?? ''),
            teamBScore: String(raw.teamBScore ?? raw.opponentScore ?? ''),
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
        // Logged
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
      const rawFormat = raw.format === 'Underarm' ? 'Underarm' : 'Overarm';
      onData({
        id: d.id,
        matchTitle: String(raw.matchTitle ?? ''),
        series: String(raw.series ?? ''),
        format: rawFormat,
        venue: String(raw.venue ?? ''),
        status: raw.status ?? 'upcoming',
        statusNote: String(raw.statusNote ?? ''),
        battingTeam: String(raw.battingTeam ?? 'TBD'),
        battingShort: String(raw.battingShort ?? 'TBD'),
        bowlingTeam: String(raw.bowlingTeam ?? 'TBD'),
        bowlingShort: String(raw.bowlingShort ?? 'TBD'),
        runs: Number(raw.runs ?? 0),
        wickets: Number(raw.wickets ?? 0),
        legalBalls: Number(raw.legalBalls ?? 0),
        oversLimit: Number(raw.oversLimit ?? 6),
        target: Number(raw.target ?? 0),
        inningsNumber: Number(raw.inningsNumber ?? 1),
        firstInningsSummary: String(raw.firstInningsSummary ?? ''),
        strikerName: String(raw.strikerName ?? 'Striker'),
        strikerRuns: Number(raw.strikerRuns ?? 0),
        strikerBalls: Number(raw.strikerBalls ?? 0),
        strikerFours: Number(raw.strikerFours ?? 0),
        strikerSixes: Number(raw.strikerSixes ?? 0),
        nonStrikerName: String(raw.nonStrikerName ?? 'Non-Striker'),
        nonStrikerRuns: Number(raw.nonStrikerRuns ?? 0),
        nonStrikerBalls: Number(raw.nonStrikerBalls ?? 0),
        nonStrikerFours: Number(raw.nonStrikerFours ?? 0),
        nonStrikerSixes: Number(raw.nonStrikerSixes ?? 0),
        bowlerName: String(raw.bowlerName ?? 'Bowler'),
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
        // Logged
      }
    }
  );
}

export function subscribeHomeSlides(
  onData: (slides: HomeSlide[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'homeSlides';
  const q = query(collection(db, path), where('isPublic', '==', true), limit(20));
  return onSnapshot(
    q,
    (snap) => {
      const list: HomeSlide[] = snap.docs
        .map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            title: String(raw.title ?? ''),
            subtitle: String(raw.subtitle ?? ''),
            imageUrl: String(raw.imageUrl ?? ''),
            sortOrder: Number(raw.sortOrder ?? 99),
            isPublic: Boolean(raw.isPublic ?? true),
          };
        })
        .filter((s) => s.imageUrl.length > 0)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Logged
      }
    }
  );
}

// --- Payload Builders ---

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

function buildTeamPayload(team: Omit<Team, 'id'>, uid: string) {
  const totalPoints = clamp(Math.round(team.totalPoints), 0, 10000000);
  const remainingPoints = clamp(Math.round(team.remainingPoints), 0, totalPoints);
  return {
    name: clip(team.name, FIELD_LIMITS.NAME_MAX),
    shortCode: clip(team.shortCode.toUpperCase() || 'TM', FIELD_LIMITS.SHORT_MAX),
    ownerName: clip(team.ownerName, FIELD_LIMITS.NAME_MAX),
    totalPoints,
    remainingPoints,
    playersCount: clamp(Math.round(team.playersCount), 0, 100),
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
    photoUrl: clip(player.photoUrl || '', FIELD_LIMITS.PHOTO_URL_MAX),
    basePoints: clamp(Math.round(player.basePoints), 0, 10000000),
    soldPoints: clamp(Math.round(player.soldPoints), 0, 10000000),
    auctionStatus: player.auctionStatus === 'sold' ? 'sold' : 'unsold',
    teamId: clip(player.teamId || '', 128),
    teamName: clip(player.teamName || '', FIELD_LIMITS.NAME_MAX),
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
    teamAId: clip(fixture.teamAId, 128),
    teamAName: clip(fixture.teamAName, FIELD_LIMITS.NAME_MAX),
    teamAShort: clip(fixture.teamAShort.toUpperCase() || 'TMA', FIELD_LIMITS.SHORT_MAX),
    teamBId: clip(fixture.teamBId, 128),
    teamBName: clip(fixture.teamBName, FIELD_LIMITS.NAME_MAX),
    teamBShort: clip(fixture.teamBShort.toUpperCase() || 'TMB', FIELD_LIMITS.SHORT_MAX),
    format: fixture.format === 'Underarm' ? 'Underarm' : 'Overarm',
    overs: clamp(Math.round(fixture.overs), 1, 90),
    date: clip(fixture.date, 40),
    time: clip(fixture.time, 20),
    venue: clip(fixture.venue, FIELD_LIMITS.VENUE_MAX),
    status: fixture.status,
    series: clip(fixture.series || `${fixture.format} League`, FIELD_LIMITS.NAME_MAX),
    teamAScore: clip(fixture.teamAScore, 30),
    teamBScore: clip(fixture.teamBScore, 30),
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
    format: live.format === 'Underarm' ? 'Underarm' : 'Overarm',
    venue: clip(live.venue, FIELD_LIMITS.VENUE_MAX),
    status: live.status,
    statusNote: clip(live.statusNote, 180),
    battingTeam: clip(live.battingTeam || 'TBD', 50),
    battingShort: clip((live.battingShort || 'TBD').toUpperCase(), FIELD_LIMITS.SHORT_MAX),
    bowlingTeam: clip(live.bowlingTeam || 'TBD', 50),
    bowlingShort: clip((live.bowlingShort || 'TBD').toUpperCase(), FIELD_LIMITS.SHORT_MAX),
    runs: clamp(Math.round(live.runs), 0, 1000),
    wickets: clamp(Math.round(live.wickets), 0, 10),
    legalBalls: clamp(Math.round(live.legalBalls), 0, 3000),
    oversLimit: clamp(Math.round(live.oversLimit), 1, 90),
    target: clamp(Math.round(live.target), 0, 1000),
    inningsNumber: clamp(Math.round(live.inningsNumber), 1, 4),
    firstInningsSummary: clip(live.firstInningsSummary, FIELD_LIMITS.NAME_MAX),
    strikerName: clip(live.strikerName || 'Striker', FIELD_LIMITS.NAME_MAX),
    strikerRuns: clamp(Math.round(live.strikerRuns), 0, 500),
    strikerBalls: clamp(Math.round(live.strikerBalls), 0, 600),
    strikerFours: clamp(Math.round(live.strikerFours), 0, 100),
    strikerSixes: clamp(Math.round(live.strikerSixes), 0, 50),
    nonStrikerName: clip(live.nonStrikerName || 'Non-Striker', FIELD_LIMITS.NAME_MAX),
    nonStrikerRuns: clamp(Math.round(live.nonStrikerRuns), 0, 500),
    nonStrikerBalls: clamp(Math.round(live.nonStrikerBalls), 0, 600),
    nonStrikerFours: clamp(Math.round(live.nonStrikerFours), 0, 100),
    nonStrikerSixes: clamp(Math.round(live.nonStrikerSixes), 0, 50),
    bowlerName: clip(live.bowlerName || 'Bowler', FIELD_LIMITS.NAME_MAX),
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
  try {
    await setDoc(doc(db, 'teamProfile', docId), buildTeamProfilePayload(profile, uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `teamProfile/${docId}`);
  }
}

export async function saveTeam(team: Team): Promise<void> {
  const uid = requireUid();
  const docId = sanitizeId(team.id || `team-${team.name}`);
  try {
    await setDoc(doc(db, 'teams', docId), buildTeamPayload(team, uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `teams/${docId}`);
  }
}

export async function removeTeam(teamId: string): Promise<void> {
  requireUid();
  const docId = sanitizeId(teamId);
  try {
    await deleteDoc(doc(db, 'teams', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `teams/${docId}`);
  }
}

export async function savePlayer(player: Player): Promise<void> {
  const uid = requireUid();
  const docId = sanitizeId(player.id || `p-${player.name}`);
  try {
    await setDoc(doc(db, 'players', docId), buildPlayerPayload(player, uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `players/${docId}`);
  }
}

export async function removePlayer(player: Player, teams: Team[]): Promise<void> {
  const uid = requireUid();
  const docId = sanitizeId(player.id);
  try {
    const batch = writeBatch(db);
    // Refund points automatically if deleting a sold player
    if (player.auctionStatus === 'sold' && player.teamId) {
      const ownerTeam = teams.find((t) => t.id === player.teamId);
      if (ownerTeam) {
        batch.set(
          doc(db, 'teams', ownerTeam.id),
          buildTeamPayload(
            {
              ...ownerTeam,
              remainingPoints: ownerTeam.remainingPoints + player.soldPoints,
              playersCount: Math.max(0, ownerTeam.playersCount - 1),
            },
            uid
          )
        );
      }
    }
    batch.delete(doc(db, 'players', docId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `players/${docId}`);
  }
}

/**
 * Atomic auction sale: assigns player to targetTeam, deducts soldPoints from targetTeam credit,
 * and refunds any previous team if reassigning an already sold player.
 */
export async function assignPlayerToTeam(
  player: Player,
  targetTeam: Team,
  soldPointsRaw: number,
  allTeams: Team[]
): Promise<void> {
  const uid = requireUid();
  const soldPoints = Math.round(soldPointsRaw);
  if (!Number.isFinite(soldPoints) || soldPoints < 0) {
    throw new Error('Buy points must be 0 or greater.');
  }

  const prevTeam =
    player.auctionStatus === 'sold' && player.teamId
      ? allTeams.find((t) => t.id === player.teamId)
      : undefined;

  const isSameTeam = prevTeam?.id === targetTeam.id;
  const availableCredit = isSameTeam
    ? targetTeam.remainingPoints + player.soldPoints
    : targetTeam.remainingPoints;

  if (soldPoints > availableCredit) {
    throw new Error(
      `${targetTeam.name} only has ${availableCredit.toLocaleString()} points remaining.`
    );
  }

  try {
    const batch = writeBatch(db);

    if (prevTeam && !isSameTeam) {
      batch.set(
        doc(db, 'teams', prevTeam.id),
        buildTeamPayload(
          {
            ...prevTeam,
            remainingPoints: prevTeam.remainingPoints + player.soldPoints,
            playersCount: Math.max(0, prevTeam.playersCount - 1),
          },
          uid
        )
      );
    }

    batch.update(doc(db, 'teams', targetTeam.id), {
      remainingPoints: clamp(availableCredit - soldPoints, 0, targetTeam.totalPoints),
      playersCount: clamp(
        isSameTeam ? targetTeam.playersCount : targetTeam.playersCount + 1,
        0,
        100
      ),
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'players', player.id), {
      auctionStatus: 'sold',
      teamId: targetTeam.id,
      teamName: clip(targetTeam.name, FIELD_LIMITS.NAME_MAX),
      soldPoints: clamp(soldPoints, 0, 10000000),
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `auction/${player.id}`);
  }
}

/**
 * Atomic release back to auction pool, refunding sold points to the team.
 */
export async function releasePlayerToPool(player: Player, allTeams: Team[]): Promise<void> {
  const uid = requireUid();
  if (player.auctionStatus !== 'sold') return;

  try {
    const batch = writeBatch(db);
    const ownerTeam = allTeams.find((t) => t.id === player.teamId);
    if (ownerTeam) {
      batch.set(
        doc(db, 'teams', ownerTeam.id),
        buildTeamPayload(
          {
            ...ownerTeam,
            remainingPoints: ownerTeam.remainingPoints + player.soldPoints,
            playersCount: Math.max(0, ownerTeam.playersCount - 1),
          },
          uid
        )
      );
    }

    batch.set(
      doc(db, 'players', player.id),
      buildPlayerPayload(
        {
          ...player,
          auctionStatus: 'unsold',
          teamId: '',
          teamName: '',
          soldPoints: 0,
        },
        uid
      )
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `auction-release/${player.id}`);
  }
}

export async function saveMatchFixture(fixture: MatchFixture): Promise<void> {
  const uid = requireUid();
  const docId = sanitizeId(fixture.id || `m-${fixture.teamAShort}-${fixture.teamBShort}`);
  try {
    await setDoc(doc(db, 'matches', docId), buildMatchPayload(fixture, uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `matches/${docId}`);
  }
}

export async function removeMatchFixture(matchId: string): Promise<void> {
  requireUid();
  const docId = sanitizeId(matchId);
  try {
    await deleteDoc(doc(db, 'matches', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `matches/${docId}`);
  }
}

export async function saveLiveScore(live: LiveScore): Promise<void> {
  const uid = requireUid();
  const docId = sanitizeId(live.id || 'current');
  try {
    await setDoc(doc(db, 'liveScore', docId), buildLiveScorePayload(live, uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `liveScore/${docId}`);
  }
}

export async function updateLiveScoreScoring(live: LiveScore): Promise<void> {
  const uid = requireUid();
  const docId = sanitizeId(live.id || 'current');
  try {
    await updateDoc(doc(db, 'liveScore', docId), {
      status: live.status,
      statusNote: clip(live.statusNote, 180),
      runs: clamp(Math.round(live.runs), 0, 1000),
      wickets: clamp(Math.round(live.wickets), 0, 10),
      legalBalls: clamp(Math.round(live.legalBalls), 0, 3000),
      strikerName: clip(live.strikerName || 'Striker', FIELD_LIMITS.NAME_MAX),
      strikerRuns: clamp(Math.round(live.strikerRuns), 0, 500),
      strikerBalls: clamp(Math.round(live.strikerBalls), 0, 600),
      strikerFours: clamp(Math.round(live.strikerFours), 0, 100),
      strikerSixes: clamp(Math.round(live.strikerSixes), 0, 50),
      nonStrikerName: clip(live.nonStrikerName || 'Non-Striker', FIELD_LIMITS.NAME_MAX),
      nonStrikerRuns: clamp(Math.round(live.nonStrikerRuns), 0, 500),
      nonStrikerBalls: clamp(Math.round(live.nonStrikerBalls), 0, 600),
      nonStrikerFours: clamp(Math.round(live.nonStrikerFours), 0, 100),
      nonStrikerSixes: clamp(Math.round(live.nonStrikerSixes), 0, 50),
      bowlerName: clip(live.bowlerName || 'Bowler', FIELD_LIMITS.NAME_MAX),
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
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `liveScore/${docId}`);
  }
}

export async function removeLiveScore(matchId = 'current'): Promise<void> {
  requireUid();
  const docId = sanitizeId(matchId);
  try {
    await deleteDoc(doc(db, 'liveScore', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `liveScore/${docId}`);
  }
}

export async function activateMatchLive(fixture: MatchFixture): Promise<void> {
  const uid = requireUid();
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'matches', fixture.id),
      buildMatchPayload({ ...fixture, status: 'live' }, uid)
    );
    batch.set(
      doc(db, 'liveScore', 'current'),
      buildLiveScorePayload(
        {
          ...DEFAULT_LIVE_SCORE,
          matchTitle: `${fixture.teamAName} vs ${fixture.teamBName}`,
          series: fixture.series,
          format: fixture.format,
          venue: fixture.venue,
          status: 'live',
          statusNote: `${fixture.teamAName} batting first · ${fixture.overs} overs (${fixture.format})`,
          battingTeam: fixture.teamAName,
          battingShort: fixture.teamAShort,
          bowlingTeam: fixture.teamBName,
          bowlingShort: fixture.teamBShort,
          oversLimit: fixture.overs,
          lastCommentary: `Match started: ${fixture.teamAName} vs ${fixture.teamBName} (${fixture.format}).`,
          commentaryLog: [
            `0.0 — Match started between ${fixture.teamAName} and ${fixture.teamBName} (${fixture.format}, ${fixture.overs} overs).`,
          ],
        },
        uid
      )
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `live-activate/${fixture.id}`);
  }
}

function buildHomeSlidePayload(slide: Omit<HomeSlide, 'id'>, uid: string) {
  return {
    title: clip(slide.title, FIELD_LIMITS.SLIDE_TITLE_MAX),
    subtitle: clip(slide.subtitle, FIELD_LIMITS.SLIDE_SUBTITLE_MAX),
    imageUrl: clip(slide.imageUrl, FIELD_LIMITS.PHOTO_URL_MAX),
    sortOrder: clamp(Math.round(slide.sortOrder), 0, 1000),
    isPublic: true,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
}

export async function saveHomeSlide(slide: HomeSlide): Promise<void> {
  const uid = requireUid();
  const docId = sanitizeId(slide.id || `slide-${Date.now()}`);
  if (!slide.imageUrl.trim()) {
    throw new Error('Please upload a slide image or provide an image URL.');
  }
  try {
    await setDoc(doc(db, 'homeSlides', docId), buildHomeSlidePayload(slide, uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `homeSlides/${docId}`);
  }
}

export async function removeHomeSlide(slideId: string): Promise<void> {
  requireUid();
  const docId = sanitizeId(slideId);
  try {
    await deleteDoc(doc(db, 'homeSlides', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `homeSlides/${docId}`);
  }
}

export function subscribeAuctionArchives(
  onData: (archives: AuctionArchive[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'auctionArchives';
  const q = query(collection(db, path), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const list: AuctionArchive[] = snap.docs
        .map((d) => {
          const raw = d.data();
          const mappings: ArchivedPlayerMapping[] = Array.isArray(raw.mappings)
            ? raw.mappings.map((m) => {
                const entry = (m ?? {}) as Record<string, unknown>;
                return {
                  playerId: String(entry.playerId ?? ''),
                  name: String(entry.name ?? ''),
                  jerseyNumber: Number(entry.jerseyNumber ?? 0),
                  role:
                    entry.role === 'bowler' ||
                    entry.role === 'all-rounder' ||
                    entry.role === 'wicketkeeper'
                      ? entry.role
                      : 'batter',
                  teamId: String(entry.teamId ?? ''),
                  teamName: String(entry.teamName ?? ''),
                  soldPoints: Number(entry.soldPoints ?? 0),
                };
              })
            : [];
          return {
            id: d.id,
            leagueName: String(raw.leagueName ?? 'Mothawada Premier League'),
            archivedAtIso: String(raw.archivedAtIso ?? ''),
            archivedAtLabel: String(raw.archivedAtLabel ?? ''),
            mappedPlayersCount: Number(raw.mappedPlayersCount ?? mappings.length),
            totalSpentPoints: Number(raw.totalSpentPoints ?? 0),
            mappings,
          };
        })
        .sort((a, b) => b.archivedAtIso.localeCompare(a.archivedAtIso));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Logged
      }
    }
  );
}

/**
 * Replaces ALL active auction players with newly uploaded Excel players:
 * 1) Archives any currently mapped/sold players with league name & date/time stamp.
 * 2) Deletes all previous active players.
 * 3) Resets all teams' remainingPoints to totalPoints (fresh auction purse).
 * 4) Writes all newly uploaded players as 'unsold'.
 */
export async function replacePlayersWithFreshExcel(
  newPlayers: Player[],
  existingTeams: Team[],
  leagueNameRaw: string
): Promise<{ archivedCount: number; deletedCount: number; insertedCount: number }> {
  const uid = requireUid();
  if (newPlayers.length === 0) {
    throw new Error('No players provided to upload.');
  }

  try {
    const existingSnap = await getDocs(query(collection(db, 'players'), limit(500)));
    const mapped: ArchivedPlayerMapping[] = [];

    existingSnap.forEach((docSnap) => {
      const raw = docSnap.data();
      if (raw.auctionStatus === 'sold' && String(raw.teamId ?? '').trim().length > 0) {
        mapped.push({
          playerId: docSnap.id,
          name: clip(String(raw.name ?? ''), FIELD_LIMITS.NAME_MAX),
          jerseyNumber: clamp(Math.round(Number(raw.jerseyNumber ?? 0)), 0, 99),
          role:
            raw.role === 'bowler' ||
            raw.role === 'all-rounder' ||
            raw.role === 'wicketkeeper'
              ? raw.role
              : 'batter',
          teamId: clip(String(raw.teamId ?? ''), 128),
          teamName: clip(String(raw.teamName ?? ''), FIELD_LIMITS.NAME_MAX),
          soldPoints: clamp(Math.round(Number(raw.soldPoints ?? 0)), 0, 10000000),
        });
      }
    });

    const now = new Date();
    const archivedAtIso = now.toISOString();
    const archivedAtLabel = now.toLocaleString(undefined, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const leagueName = clip(leagueNameRaw || DEFAULT_TEAM_PROFILE.name, 100);

    // Collect operations in safe chunks (< 400 ops per Firestore batch)
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    if (mapped.length > 0) {
      const limitedMappings = mapped.slice(0, 200);
      const totalSpentPoints = limitedMappings.reduce((sum, p) => sum + p.soldPoints, 0);
      const archiveId = sanitizeId(`arch-${now.getTime()}`);
      ops.push((batch) => {
        batch.set(doc(db, 'auctionArchives', archiveId), {
          leagueName,
          archivedAtIso,
          archivedAtLabel: clip(archivedAtLabel, 80),
          mappedPlayersCount: limitedMappings.length,
          totalSpentPoints: clamp(totalSpentPoints, 0, 100000000),
          mappings: limitedMappings,
          createdBy: uid,
          createdAt: serverTimestamp(),
        });
      });
    }

    existingSnap.forEach((docSnap) => {
      ops.push((batch) => {
        batch.delete(docSnap.ref);
      });
    });

    for (const team of existingTeams) {
      ops.push((batch) => {
        batch.set(
          doc(db, 'teams', team.id),
          buildTeamPayload(
            {
              ...team,
              remainingPoints: team.totalPoints,
              playersCount: 0,
            },
            uid
          )
        );
      });
    }

    for (const player of newPlayers) {
      const docId = sanitizeId(player.id || `xl-${player.name}-${now.getTime()}`);
      ops.push((batch) => {
        batch.set(
          doc(db, 'players', docId),
          buildPlayerPayload(
            {
              ...player,
              auctionStatus: 'unsold',
              soldPoints: 0,
              teamId: '',
              teamName: '',
            },
            uid
          )
        );
      });
    }

    const CHUNK = 380;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + CHUNK)) {
        op(batch);
      }
      await batch.commit();
    }

    return {
      archivedCount: mapped.length,
      deletedCount: existingSnap.size,
      insertedCount: newPlayers.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'players/excel-replace');
  }
}

export async function updateAuctionArchiveLeagueName(
  archiveId: string,
  leagueNameRaw: string
): Promise<void> {
  requireUid();
  const docId = sanitizeId(archiveId);
  const leagueName = clip(leagueNameRaw, 100);
  if (leagueName.length < 1) {
    throw new Error('League name cannot be empty.');
  }
  try {
    await updateDoc(doc(db, 'auctionArchives', docId), { leagueName });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `auctionArchives/${docId}`);
  }
}

export async function removeAuctionArchive(archiveId: string): Promise<void> {
  requireUid();
  const docId = sanitizeId(archiveId);
  try {
    await deleteDoc(doc(db, 'auctionArchives', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `auctionArchives/${docId}`);
  }
}

/**
 * Deletes any old dummy players/matches/teams and resets Firestore to ONLY the 4 clean auction teams.
 */
export async function resetToCleanTeams(): Promise<void> {
  const uid = requireUid();
  try {
    const [existingPlayers, existingMatches, existingTeams] = await Promise.all([
      getDocs(query(collection(db, 'players'), limit(100))),
      getDocs(query(collection(db, 'matches'), limit(100))),
      getDocs(query(collection(db, 'teams'), limit(100))),
    ]);

    const batch = writeBatch(db);
    existingPlayers.forEach((d) => batch.delete(d.ref));
    existingMatches.forEach((d) => batch.delete(d.ref));
    existingTeams.forEach((d) => batch.delete(d.ref));

    batch.set(
      doc(db, 'teamProfile', DEFAULT_TEAM_PROFILE.id),
      buildTeamProfilePayload(DEFAULT_TEAM_PROFILE, uid)
    );
    batch.set(
      doc(db, 'liveScore', DEFAULT_LIVE_SCORE.id),
      buildLiveScorePayload(DEFAULT_LIVE_SCORE, uid)
    );
    for (const team of DEFAULT_TEAMS) {
      batch.set(doc(db, 'teams', team.id), buildTeamPayload(team, uid));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'reset-clean-teams');
  }
}
