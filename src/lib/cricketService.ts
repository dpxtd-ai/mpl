import {
  collection,
  deleteDoc,
  doc,
  getDoc,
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
  type ArchivedMatchSummary,
  type ArchivedPlayerMapping,
  type AuctionArchive,
  type HomeSlide,
  type LiveScore,
  type MatchDelivery,
  type MatchFixture,
  type MatchFormat,
  type Player,
  type PlayerLeagueStat,
  type Team,
  type TeamProfile,
} from '../types/cricket';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

function clip(val: string, max: number): string {
  return String(val ?? '').trim().slice(0, max);
}

function clipMin(val: string, min: number, fallback: string, max: number): string {
  const cleaned = clip(val, max);
  if (cleaned.length >= min) return cleaned;
  return clip(fallback, max);
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function isValidFirestoreId(id: string): boolean {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code: unknown }).code) : '';
  const msg = err instanceof Error ? err.message : String(err);
  return code === 'permission-denied' || msg.includes('Missing or insufficient permissions');
}

export function fixSpelling(raw: string): string {
  return raw
    .replace(/Mothewada/g, 'Mothawada')
    .replace(/mothewada/g, 'mothawada')
    .replace(/MOTHEWADA/g, 'MOTHAWADA')
    .replace(/Greenfield Oval/gi, 'Mothawada');
}

/**
 * Normalizes Google Drive share links into direct embeddable image URLs.
 * Passes through uploaded data URLs and standard HTTPS image URLs unchanged.
 */
export function normalizePhotoUrl(raw: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:image/')) return trimmed;

  // Google Drive: https://drive.google.com/file/d/FILE_ID/view...
  const fileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch?.[1]) {
    return `https://drive.google.com/thumbnail?id=${fileMatch[1]}&sz=w400`;
  }
  // Google Drive: https://drive.google.com/open?id=FILE_ID or uc?id=FILE_ID
  const idMatch = trimmed.match(/drive\.google\.com\/(?:open|uc|thumbnail)\?[^#]*[?&]?id=([a-zA-Z0-9_-]+)/i);
  if (idMatch?.[1]) {
    return `https://drive.google.com/thumbnail?id=${idMatch[1]}&sz=w400`;
  }
  // lh3.googleusercontent.com or any normal http(s) URL
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '';
}

/**
 * Compute performance-based rankings:
 * - Newly created/uploaded players with zero match activity get rank 0.
 * - Best performer gets rank 1, next gets 2, etc.
 */
export function computePlayerRankings(players: Player[]): Map<string, number> {
  const map = new Map<string, number>();
  const active: Array<{ id: string; score: number; runs: number; wickets: number; name: string }> = [];

  for (const p of players) {
    const hasActivity = p.matches > 0 || p.runs > 0 || p.wickets > 0 || p.catches > 0;
    if (!hasActivity) {
      map.set(p.id, 0);
      continue;
    }
    const score = p.runs + p.battingAvg * 1.5 + p.wickets * 20 + p.catches * 5;
    active.push({ id: p.id, score, runs: p.runs, wickets: p.wickets, name: p.name });
  }

  active.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.runs !== a.runs) return b.runs - a.runs;
    if (b.wickets !== a.wickets) return b.wickets - a.wickets;
    return a.name.localeCompare(b.name);
  });

  active.forEach((entry, idx) => {
    map.set(entry.id, idx + 1);
  });

  return map;
}

/**
 * Groups flat ball outcomes into overs separated by pipe characters ("|") for clean tallying.
 */
export function groupOutcomesByOver(
  outcomes: Array<{ outcome: string; isLegal?: boolean }>
): string[][] {
  const overs: string[][] = [];
  let current: string[] = [];
  let legalCount = 0;

  for (const item of outcomes) {
    const clean = item.outcome.trim();
    if (!clean) continue;
    const inferredLegal =
      item.isLegal !== undefined
        ? item.isLegal
        : !clean.toUpperCase().startsWith('WD') && !clean.toUpperCase().startsWith('NB');
    current.push(clean);
    if (inferredLegal) {
      legalCount += 1;
      if (legalCount === 6) {
        overs.push(current);
        current = [];
        legalCount = 0;
      }
    }
  }
  if (current.length > 0) {
    overs.push(current);
  }
  return overs;
}

export interface BowlerStatRow {
  name: string;
  legalBalls: number;
  maidens: number;
  runs: number;
  wickets: number;
}

/**
 * Computes exact per-bowler bowling figures (O, M, R, W) from ball-by-ball deliveries.
 * Run-outs do not count against the bowler's wickets or runs conceded.
 */
export function computeBowlerStats(
  deliveries: Array<
    Pick<MatchDelivery, 'inningsNumber' | 'overNumber' | 'bowlerName' | 'runsAdded' | 'isLegal' | 'wicketType'>
  >,
  inningsNumber = 1,
  strictInnings = false
): BowlerStatRow[] {
  const matching = deliveries.filter((d) => (d.inningsNumber || 1) === (inningsNumber || 1));
  const source = strictInnings ? matching : matching.length > 0 ? matching : deliveries;
  const byBowler = new Map<string, BowlerStatRow>();
  const overAgg = new Map<string, { bowlerKey: string; legal: number; runs: number }>();

  for (const d of source) {
    const cleanName = d.bowlerName.trim();
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    let row = byBowler.get(key);
    if (!row) {
      row = { name: cleanName, legalBalls: 0, maidens: 0, runs: 0, wickets: 0 };
      byBowler.set(key, row);
    }

    const bowlerRuns = d.wicketType === 'run-out' ? 0 : Math.max(0, Number(d.runsAdded) || 0);
    row.runs += bowlerRuns;
    if (d.isLegal) row.legalBalls += 1;
    if (d.wicketType !== 'none' && d.wicketType !== 'run-out') {
      row.wickets += 1;
    }

    const ovKey = `${key}__${d.overNumber || 1}`;
    const ov = overAgg.get(ovKey) ?? { bowlerKey: key, legal: 0, runs: 0 };
    if (d.isLegal) ov.legal += 1;
    ov.runs += bowlerRuns;
    overAgg.set(ovKey, ov);
  }

  for (const ov of overAgg.values()) {
    if (ov.legal >= 6 && ov.runs === 0) {
      const row = byBowler.get(ov.bowlerKey);
      if (row) row.maidens += 1;
    }
  }

  return Array.from(byBowler.values());
}

export interface BatterStatRow {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  isOut: boolean;
  dismissalText: string;
}

/**
 * Computes exact per-batter batting figures (R, B, 4s, 6s, dismissal) from ball-by-ball deliveries.
 * Wides and no-balls do not count as legal balls faced by the batter.
 */
export function computeBatterStats(
  deliveries: Array<
    Pick<
      MatchDelivery,
      | 'inningsNumber'
      | 'outcome'
      | 'runsAdded'
      | 'isLegal'
      | 'strikerName'
      | 'nonStrikerName'
      | 'bowlerName'
      | 'wicketType'
      | 'dismissedBatter'
      | 'fielderName'
    >
  >,
  inningsNumber = 1,
  strictInnings = false
): BatterStatRow[] {
  const matching = deliveries.filter((d) => (d.inningsNumber || 1) === (inningsNumber || 1));
  const source = strictInnings ? matching : matching.length > 0 ? matching : deliveries;
  const byBatter = new Map<string, BatterStatRow>();

  const ensureBatter = (rawName: string): BatterStatRow | null => {
    const clean = rawName.trim();
    if (!clean) return null;
    const key = clean.toLowerCase();
    let row = byBatter.get(key);
    if (!row) {
      row = { name: clean, runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false, dismissalText: 'not out' };
      byBatter.set(key, row);
    }
    return row;
  };

  for (const d of source) {
    const striker = ensureBatter(d.strikerName);
    if (d.nonStrikerName?.trim()) ensureBatter(d.nonStrikerName);
    const upper = (d.outcome || '').toUpperCase();
    const isExtra = upper.startsWith('WD') || upper.startsWith('NB');

    if (striker && !isExtra) {
      striker.balls += 1;
      if (d.wicketType === 'none') {
        const r = Math.max(0, Number(d.runsAdded) || 0);
        striker.runs += r;
        if (r === 4) striker.fours += 1;
        if (r === 6) striker.sixes += 1;
      }
    }

    if (d.wicketType !== 'none' && d.dismissedBatter?.trim()) {
      const outRow = ensureBatter(d.dismissedBatter);
      if (outRow) {
        outRow.isOut = true;
        const bw = d.bowlerName?.trim() || 'Bowler';
        const fl = d.fielderName?.trim() || '';
        if (d.wicketType === 'caught') {
          outRow.dismissalText = fl ? `c ${fl} b ${bw}` : `c & b ${bw}`;
        } else if (d.wicketType === 'bowled') {
          outRow.dismissalText = `b ${bw}`;
        } else if (d.wicketType === 'stumped') {
          outRow.dismissalText = fl ? `st ${fl} b ${bw}` : `st b ${bw}`;
        } else if (d.wicketType === 'lbw') {
          outRow.dismissalText = `lbw b ${bw}`;
        } else {
          outRow.dismissalText = fl ? `run out (${fl})` : 'run out';
        }
      }
    }
  }

  return Array.from(byBatter.values());
}

/**
 * Picks Man of the Match strictly from real ball-by-ball contributions across both innings.
 */
export function computeManOfTheMatch(
  deliveries: Array<
    Pick<
      MatchDelivery,
      | 'outcome'
      | 'runsAdded'
      | 'isLegal'
      | 'strikerName'
      | 'bowlerName'
      | 'wicketType'
      | 'fielderName'
    >
  >
): string {
  const scores = new Map<
    string,
    { name: string; points: number; runs: number; wickets: number; bowlerRuns: number; bowlerBalls: number }
  >();

  const ensure = (rawName: string) => {
    const clean = rawName.trim();
    const key = clean.toLowerCase();
    if (!key || key === 'striker' || key === 'non-striker' || key === 'bowler') return null;
    let entry = scores.get(key);
    if (!entry) {
      entry = { name: clean, points: 0, runs: 0, wickets: 0, bowlerRuns: 0, bowlerBalls: 0 };
      scores.set(key, entry);
    }
    return entry;
  };

  for (const d of deliveries) {
    const upper = (d.outcome || '').toUpperCase();
    const isExtra = upper.startsWith('WD') || upper.startsWith('NB');
    if (!isExtra && d.wicketType === 'none') {
      const s = ensure(d.strikerName);
      if (s) {
        const r = Math.max(0, Number(d.runsAdded) || 0);
        s.runs += r;
        s.points += r + (r === 4 ? 1 : 0) + (r === 6 ? 2 : 0);
      }
    }
    const b = ensure(d.bowlerName);
    if (b) {
      if (d.wicketType !== 'run-out') {
        b.bowlerRuns += Math.max(0, Number(d.runsAdded) || 0);
      }
      if (d.isLegal) b.bowlerBalls += 1;
      if (d.wicketType !== 'none' && d.wicketType !== 'run-out') {
        b.wickets += 1;
        b.points += 25;
      }
    }
    if (d.wicketType === 'caught' && d.fielderName?.trim()) {
      const f = ensure(d.fielderName);
      if (f) f.points += 10;
    } else if (d.wicketType === 'stumped' && d.fielderName?.trim()) {
      const f = ensure(d.fielderName);
      if (f) f.points += 10;
    } else if (d.wicketType === 'run-out' && d.fielderName?.trim()) {
      const f = ensure(d.fielderName);
      if (f) f.points += 12;
    }
  }

  // Economy bonus for bowlers who bowled at least 1 over
  for (const entry of scores.values()) {
    if (entry.bowlerBalls >= 6) {
      const econ = (entry.bowlerRuns / entry.bowlerBalls) * 6;
      if (econ <= 4) entry.points += 15;
      else if (econ <= 6) entry.points += 8;
      else if (econ <= 8) entry.points += 3;
    }
  }

  let best: { name: string; points: number; runs: number; wickets: number } | null = null;
  for (const entry of scores.values()) {
    if (
      !best ||
      entry.points > best.points ||
      (entry.points === best.points && entry.runs + entry.wickets * 20 > best.runs + best.wickets * 20)
    ) {
      best = entry;
    }
  }
  return best?.name ?? '';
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
        name: fixSpelling(String(raw.name ?? '')),
        tagline: fixSpelling(String(raw.tagline ?? '')),
        founded: Number(raw.founded ?? 2026),
        division: fixSpelling(String(raw.division ?? '')),
        homeGround: fixSpelling(String(raw.homeGround ?? '')),
        city: fixSpelling(String(raw.city ?? '')),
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
        quote: fixSpelling(String(raw.quote ?? '')),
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
            active: raw.active === undefined ? true : Boolean(raw.active),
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
  const q = query(collection(db, path), where('isPublic', '==', true), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const list: Player[] = snap.docs.map((d) => {
        const raw = d.data();
        const leagueStats: PlayerLeagueStat[] = Array.isArray(raw.leagueStats)
          ? raw.leagueStats.map((item) => {
              const s = (item ?? {}) as Record<string, unknown>;
              return {
                leagueName: fixSpelling(String(s.leagueName ?? 'Mothawada Premier League')),
                monthYear: String(s.monthYear ?? ''),
                format: s.format === 'Underarm' ? 'Underarm' : 'Overarm',
                teamName: String(s.teamName ?? ''),
                soldPoints: Number(s.soldPoints ?? 0),
                matches: Number(s.matches ?? 0),
                runs: Number(s.runs ?? 0),
                wickets: Number(s.wickets ?? 0),
                catches: Number(s.catches ?? 0),
                battingAvg: Number(s.battingAvg ?? 0),
                strikeRate: Number(s.strikeRate ?? 0),
                economy: Number(s.economy ?? 0),
              };
            })
          : [];
        return {
          id: d.id,
          name: String(raw.name ?? ''),
          jerseyNumber: Number(raw.jerseyNumber ?? 0),
          role: raw.role ?? 'batter',
          battingStyle: String(raw.battingStyle ?? 'Right-hand bat'),
          bowlingStyle: String(raw.bowlingStyle ?? 'None'),
          photoUrl: normalizePhotoUrl(String(raw.photoUrl ?? '')),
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
          inCurrentAuction: raw.inCurrentAuction === undefined ? true : Boolean(raw.inCurrentAuction),
          rank: Number(raw.rank ?? 0),
          leagueStats,
          isPublic: Boolean(raw.isPublic ?? true),
        };
      });
      const rankings = computePlayerRankings(list);
      onData(list.map((p) => ({ ...p, rank: rankings.get(p.id) ?? 0 })));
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
            venue: fixSpelling(String(raw.venue ?? '')),
            status: raw.status ?? 'upcoming',
            series: fixSpelling(String(raw.series ?? '')),
            teamAScore: String(raw.teamAScore ?? raw.homeScore ?? ''),
            teamBScore: String(raw.teamBScore ?? raw.opponentScore ?? ''),
            resultSummary: fixSpelling(String(raw.resultSummary ?? '')),
            tossSummary: fixSpelling(String(raw.tossSummary ?? '')),
            playerOfMatch: String(raw.playerOfMatch ?? ''),
            assignedScorerEmail: String(raw.assignedScorerEmail ?? ''),
            assignedScorerName: String(raw.assignedScorerName ?? ''),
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

function mapLiveScoreDoc(id: string, raw: Record<string, unknown>): LiveScore {
  const rawFormat = raw.format === 'Underarm' ? 'Underarm' : 'Overarm';
  return {
    id,
    activeMatchId: String(raw.activeMatchId ?? ''),
    matchTitle: fixSpelling(String(raw.matchTitle ?? '')),
    series: fixSpelling(String(raw.series ?? '')),
    format: rawFormat,
    venue: fixSpelling(String(raw.venue ?? '')),
    status: (raw.status as LiveScore['status']) ?? 'upcoming',
    statusNote: fixSpelling(String(raw.statusNote ?? '')),
    tossSummary: fixSpelling(String(raw.tossSummary ?? '')),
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
    lastCommentary: fixSpelling(String(raw.lastCommentary ?? '')),
    commentaryLog: Array.isArray(raw.commentaryLog)
      ? raw.commentaryLog.slice(0, FIELD_LIMITS.COMMENTARY_LOG_MAX).map((c) => fixSpelling(String(c)))
      : [],
    assignedScorerEmail: String(raw.assignedScorerEmail ?? '').trim().toLowerCase(),
    assignedScorerName: String(raw.assignedScorerName ?? '').trim(),
    isPublic: Boolean(raw.isPublic ?? true),
  };
}

export function subscribeAllLiveScores(
  onData: (scores: LiveScore[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'liveScore';
  const q = query(collection(db, path), where('isPublic', '==', true), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapLiveScoreDoc(d.id, d.data() as Record<string, unknown>));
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
  return subscribeAllLiveScores((list) => {
    const active = list.find((s) => s.status === 'live' || s.status === 'innings-break') ?? list[0] ?? null;
    onData(active);
  }, onError);
}

/**
 * Builds a LiveScore view model directly from a MatchFixture and its recorded deliveries
 * so older completed matches without a dedicated liveScore/{matchId} doc open identically
 * in LiveMatchCenter.
 */
export function buildFallbackLiveScoreFromFixture(
  fixture: MatchFixture,
  deliveries: MatchDelivery[]
): LiveScore {
  const hasInn2 = deliveries.some((d) => (d.inningsNumber || 1) === 2);
  const inn1 = deliveries.filter((d) => (d.inningsNumber || 1) === 1);
  const inn2 = deliveries.filter((d) => (d.inningsNumber || 1) === 2);
  const tossLower = (fixture.tossSummary || '').toLowerCase();
  const teamALower = fixture.teamAName.toLowerCase();
  const teamBLower = fixture.teamBName.toLowerCase();

  let batFirstIsA = true;
  if (tossLower.includes(teamBLower)) {
    batFirstIsA = tossLower.includes('bowl');
  } else if (tossLower.includes(teamALower)) {
    batFirstIsA = !tossLower.includes('bowl');
  }

  const team1Name = batFirstIsA ? fixture.teamAName : fixture.teamBName;
  const team1Short = batFirstIsA ? fixture.teamAShort : fixture.teamBShort;
  const team2Name = batFirstIsA ? fixture.teamBName : fixture.teamAName;
  const team2Short = batFirstIsA ? fixture.teamBShort : fixture.teamAShort;

  const inn1Runs = inn1.reduce((s, d) => s + Math.max(0, Number(d.runsAdded) || 0), 0);
  const inn1Wkts = Math.min(10, inn1.filter((d) => d.wicketType !== 'none').length);
  const inn1Balls = inn1.filter((d) => d.isLegal).length;

  const activeInn = hasInn2 ? 2 : 1;
  const activeList = activeInn === 2 ? inn2 : inn1;
  const runs = activeList.reduce((s, d) => s + Math.max(0, Number(d.runsAdded) || 0), 0);
  const wickets = Math.min(10, activeList.filter((d) => d.wicketType !== 'none').length);
  const legalBalls = activeList.filter((d) => d.isLegal).length;

  return {
    id: fixture.id,
    activeMatchId: fixture.id,
    matchTitle: `${fixture.teamAName} vs ${fixture.teamBName}`,
    series: fixture.series,
    format: fixture.format,
    venue: fixture.venue,
    status: fixture.status === 'completed' ? 'completed' : fixture.status === 'live' ? 'live' : 'upcoming',
    statusNote: fixture.resultSummary || `${fixture.teamAName} vs ${fixture.teamBName}`,
    tossSummary: fixture.tossSummary || '',
    battingTeam: activeInn === 2 ? team2Name : team1Name,
    battingShort: activeInn === 2 ? team2Short : team1Short,
    bowlingTeam: activeInn === 2 ? team1Name : team2Name,
    bowlingShort: activeInn === 2 ? team1Short : team2Short,
    runs,
    wickets,
    legalBalls,
    oversLimit: fixture.overs,
    target: hasInn2 ? inn1Runs + 1 : 0,
    inningsNumber: activeInn,
    firstInningsSummary: inn1.length > 0 ? `${team1Short} ${inn1Runs}/${inn1Wkts} (${formatOvers(inn1Balls)} ov)` : '',
    strikerName: '',
    strikerRuns: 0,
    strikerBalls: 0,
    strikerFours: 0,
    strikerSixes: 0,
    nonStrikerName: '',
    nonStrikerRuns: 0,
    nonStrikerBalls: 0,
    nonStrikerFours: 0,
    nonStrikerSixes: 0,
    bowlerName: '',
    bowlerLegalBalls: 0,
    bowlerMaidens: 0,
    bowlerRuns: 0,
    bowlerWickets: 0,
    recentBalls: activeList.slice(-FIELD_LIMITS.RECENT_BALLS_MAX).map((d) => d.outcome),
    lastCommentary:
      deliveries.length > 0
        ? deliveries[deliveries.length - 1].commentary
        : fixture.resultSummary || '',
    commentaryLog: activeList
      .slice(-FIELD_LIMITS.COMMENTARY_LOG_MAX)
      .reverse()
      .map((d) => d.commentary),
    assignedScorerEmail: fixture.assignedScorerEmail || '',
    assignedScorerName: fixture.assignedScorerName || '',
    isPublic: true,
  };
}

export function subscribeMatchDeliveries(
  matchId: string,
  onData: (deliveries: MatchDelivery[]) => void
): Unsubscribe {
  const cleanId = matchId.trim();
  if (!cleanId) {
    onData([]);
    return () => {};
  }
  const path = 'matchDeliveries';
  const q = query(
    collection(db, path),
    where('isPublic', '==', true),
    where('matchId', '==', cleanId),
    limit(500)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: MatchDelivery[] = snap.docs
        .map((d) => {
          const raw = d.data();
          const wt = raw.wicketType;
          const wicketType: MatchDelivery['wicketType'] =
            wt === 'bowled' ||
            wt === 'caught' ||
            wt === 'stumped' ||
            wt === 'run-out' ||
            wt === 'lbw'
              ? wt
              : 'none';
          return {
            id: d.id,
            matchId: String(raw.matchId ?? ''),
            inningsNumber: Number(raw.inningsNumber ?? 1),
            overNumber: Number(raw.overNumber ?? 1),
            ballInOver: Number(raw.ballInOver ?? 0),
            overLabel: String(raw.overLabel ?? '0.0'),
            outcome: String(raw.outcome ?? '0'),
            runsAdded: Number(raw.runsAdded ?? 0),
            isLegal: Boolean(raw.isLegal ?? true),
            strikerName: String(raw.strikerName ?? ''),
            nonStrikerName: String(raw.nonStrikerName ?? ''),
            bowlerName: String(raw.bowlerName ?? ''),
            wicketType,
            dismissedBatter: String(raw.dismissedBatter ?? ''),
            fielderName: String(raw.fielderName ?? ''),
            commentary: String(raw.commentary ?? ''),
            seq: Number(raw.seq ?? 0),
            timestampIso: String(raw.timestampIso ?? ''),
            isPublic: Boolean(raw.isPublic ?? true),
          };
        })
        .sort((a, b) => a.seq - b.seq);
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Logged
      }
      onData([]);
    }
  );
}

export async function fetchMatchDeliveries(matchId: string): Promise<MatchDelivery[]> {
  const cleanId = matchId.trim();
  if (!cleanId) return [];
  try {
    const q = query(
      collection(db, 'matchDeliveries'),
      where('isPublic', '==', true),
      where('matchId', '==', cleanId),
      limit(500)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const raw = d.data();
        const wt = raw.wicketType;
        const wicketType: MatchDelivery['wicketType'] =
          wt === 'bowled' ||
          wt === 'caught' ||
          wt === 'stumped' ||
          wt === 'run-out' ||
          wt === 'lbw'
            ? wt
            : 'none';
        return {
          id: d.id,
          matchId: String(raw.matchId ?? ''),
          inningsNumber: Number(raw.inningsNumber ?? 1),
          overNumber: Number(raw.overNumber ?? 1),
          ballInOver: Number(raw.ballInOver ?? 0),
          overLabel: String(raw.overLabel ?? '0.0'),
          outcome: String(raw.outcome ?? '0'),
          runsAdded: Number(raw.runsAdded ?? 0),
          isLegal: Boolean(raw.isLegal ?? true),
          strikerName: String(raw.strikerName ?? ''),
          nonStrikerName: String(raw.nonStrikerName ?? ''),
          bowlerName: String(raw.bowlerName ?? ''),
          wicketType,
          dismissedBatter: String(raw.dismissedBatter ?? ''),
          fielderName: String(raw.fielderName ?? ''),
          commentary: String(raw.commentary ?? ''),
          seq: Number(raw.seq ?? 0),
          timestampIso: String(raw.timestampIso ?? ''),
          isPublic: Boolean(raw.isPublic ?? true),
        };
      })
      .sort((a, b) => a.seq - b.seq);
  } catch {
    return [];
  }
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
    name: clipMin(profile.name, 2, 'Mothawada Premier League', FIELD_LIMITS.NAME_MAX),
    tagline: clip(profile.tagline, FIELD_LIMITS.TAGLINE_MAX),
    founded: clamp(Math.round(profile.founded), 1800, 2100),
    division: clipMin(profile.division, 2, 'MPL Division', FIELD_LIMITS.NAME_MAX),
    homeGround: clipMin(profile.homeGround, 2, 'Mothawada', 100),
    city: clipMin(profile.city, 2, 'Mothawada', FIELD_LIMITS.NAME_MAX),
    captain: clip(profile.captain, FIELD_LIMITS.NAME_MAX),
    headCoach: clip(profile.headCoach, FIELD_LIMITS.NAME_MAX),
    capacity: clamp(Math.round(profile.capacity), 0, 200000),
    pitchType: clip(profile.pitchType, FIELD_LIMITS.NAME_MAX),
    seasonYear: clamp(Math.round(profile.seasonYear), 2000, 2100),
    wins: clamp(Math.round(profile.wins), 0, 1000),
    losses: clamp(Math.round(profile.losses), 0, 1000),
    draws: clamp(Math.round(profile.draws), 0, 1000),
    netRunRate: clipMin(profile.netRunRate, 1, '0.00', 16),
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
    name: clipMin(team.name, 2, 'Team', FIELD_LIMITS.NAME_MAX),
    shortCode: clipMin((team.shortCode || '').toUpperCase(), 2, 'TM', FIELD_LIMITS.SHORT_MAX),
    ownerName: clip(team.ownerName, FIELD_LIMITS.NAME_MAX),
    totalPoints,
    remainingPoints,
    playersCount: clamp(Math.round(team.playersCount), 0, 100),
    active: team.active !== false,
    isPublic: true,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
}

function buildPlayerPayload(player: Omit<Player, 'id'>, uid: string) {
  return {
    name: clipMin(player.name, 2, 'Player', FIELD_LIMITS.NAME_MAX),
    jerseyNumber: clamp(Math.round(player.jerseyNumber), 0, 99),
    role: player.role,
    battingStyle: clipMin(player.battingStyle, 2, 'Right-hand bat', 60),
    bowlingStyle: clip(player.bowlingStyle || 'None', 60),
    photoUrl: clip(normalizePhotoUrl(player.photoUrl || ''), FIELD_LIMITS.PHOTO_URL_MAX),
    basePoints: clamp(Math.round(player.basePoints), 0, 10000000),
    soldPoints: clamp(Math.round(player.soldPoints), 0, 10000000),
    auctionStatus: player.auctionStatus === 'sold' ? 'sold' : 'unsold',
    teamId: clip(player.teamId || '', 128),
    teamName: clip(player.teamName || '', FIELD_LIMITS.NAME_MAX),
    matches: clamp(Math.round(player.matches), 0, 1000),
    innings: clamp(Math.round(player.innings), 0, 2000),
    runs: clamp(Math.round(player.runs), 0, 50000),
    highScore: clipMin(player.highScore, 1, '0', 16),
    battingAvg: clamp(Number((player.battingAvg || 0).toFixed(1)), 0, 300),
    strikeRate: clamp(Number((player.strikeRate || 0).toFixed(1)), 0, 500),
    fifties: clamp(Math.round(player.fifties), 0, 500),
    hundreds: clamp(Math.round(player.hundreds), 0, 200),
    wickets: clamp(Math.round(player.wickets), 0, 2000),
    bowlingAvg: clamp(Number((player.bowlingAvg || 0).toFixed(1)), 0, 300),
    economy: clamp(Number((player.economy || 0).toFixed(2)), 0, 50),
    bestBowling: clipMin(player.bestBowling, 1, '-', 16),
    catches: clamp(Math.round(player.catches), 0, 1000),
    isCaptain: Boolean(player.isCaptain),
    recentScores: (player.recentScores ?? [])
      .slice(0, FIELD_LIMITS.RECENT_SCORES_MAX)
      .map((n) => clamp(Math.round(n), 0, 500)),
    bio: clip(player.bio, FIELD_LIMITS.BIO_MAX),
    inCurrentAuction: player.inCurrentAuction === undefined ? true : Boolean(player.inCurrentAuction),
    rank: clamp(Math.round(player.rank ?? 0), 0, 10000),
    leagueStats: (player.leagueStats ?? []).slice(0, 40).map((s) => ({
      leagueName: clip(s.leagueName, 100),
      monthYear: clip(s.monthYear, 40),
      format: s.format === 'Underarm' ? 'Underarm' : 'Overarm',
      teamName: clip(s.teamName, FIELD_LIMITS.NAME_MAX),
      soldPoints: clamp(Math.round(s.soldPoints), 0, 10000000),
      matches: clamp(Math.round(s.matches), 0, 1000),
      runs: clamp(Math.round(s.runs), 0, 50000),
      wickets: clamp(Math.round(s.wickets), 0, 2000),
      catches: clamp(Math.round(s.catches), 0, 1000),
      battingAvg: clamp(Number((s.battingAvg || 0).toFixed(1)), 0, 300),
      strikeRate: clamp(Number((s.strikeRate || 0).toFixed(1)), 0, 500),
      economy: clamp(Number((s.economy || 0).toFixed(2)), 0, 50),
    })),
    isPublic: true,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
}

function buildMatchPayload(fixture: Omit<MatchFixture, 'id'>, uid: string) {
  const fmt = fixture.format === 'Underarm' ? 'Underarm' : 'Overarm';
  return {
    teamAId: clip(fixture.teamAId, 128),
    teamAName: clipMin(fixture.teamAName, 2, 'Team A', FIELD_LIMITS.NAME_MAX),
    teamAShort: clipMin((fixture.teamAShort || '').toUpperCase(), 2, 'TMA', FIELD_LIMITS.SHORT_MAX),
    teamBId: clip(fixture.teamBId, 128),
    teamBName: clipMin(fixture.teamBName, 2, 'Team B', FIELD_LIMITS.NAME_MAX),
    teamBShort: clipMin((fixture.teamBShort || '').toUpperCase(), 2, 'TMB', FIELD_LIMITS.SHORT_MAX),
    format: fmt,
    overs: clamp(Math.round(fixture.overs), 1, 90),
    date: clipMin(fixture.date, 2, 'TBD', 40),
    time: clipMin(fixture.time, 2, 'TBD', 20),
    venue: clipMin(fixture.venue, 2, 'Mothawada', FIELD_LIMITS.VENUE_MAX),
    status: fixture.status,
    series: clipMin(fixture.series || `${fmt} League`, 2, `${fmt} League`, FIELD_LIMITS.NAME_MAX),
    teamAScore: clip(fixture.teamAScore, 30),
    teamBScore: clip(fixture.teamBScore, 30),
    resultSummary: clip(fixture.resultSummary, FIELD_LIMITS.RESULT_MAX),
    tossSummary: clip(fixture.tossSummary, 160),
    playerOfMatch: clip(fixture.playerOfMatch, FIELD_LIMITS.NAME_MAX),
    assignedScorerEmail: clip((fixture.assignedScorerEmail || '').toLowerCase(), 120),
    assignedScorerName: clip(fixture.assignedScorerName || '', FIELD_LIMITS.NAME_MAX),
    sortOrder: clamp(Math.round(fixture.sortOrder), 0, 10000),
    isPublic: true,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
}

function buildLiveScorePayload(live: Omit<LiveScore, 'id'>, uid: string) {
  const fmt = live.format === 'Underarm' ? 'Underarm' : 'Overarm';
  return {
    activeMatchId: clip(live.activeMatchId || '', 128),
    matchTitle: clipMin(live.matchTitle, 2, 'Live Match', 100),
    series: clipMin(live.series, 2, `${fmt} League`, FIELD_LIMITS.NAME_MAX),
    format: fmt,
    venue: clipMin(live.venue, 2, 'Mothawada', FIELD_LIMITS.VENUE_MAX),
    status: live.status,
    statusNote: clip(live.statusNote, 180),
    tossSummary: clip(live.tossSummary || '', 160),
    assignedScorerEmail: clip((live.assignedScorerEmail || '').toLowerCase(), 120),
    assignedScorerName: clip(live.assignedScorerName || '', FIELD_LIMITS.NAME_MAX),
    battingTeam: clipMin(live.battingTeam, 2, 'TBD', 50),
    battingShort: clipMin((live.battingShort || '').toUpperCase(), 2, 'TBD', FIELD_LIMITS.SHORT_MAX),
    bowlingTeam: clipMin(live.bowlingTeam, 2, 'TBD', 50),
    bowlingShort: clipMin((live.bowlingShort || '').toUpperCase(), 2, 'TBD', FIELD_LIMITS.SHORT_MAX),
    runs: clamp(Math.round(live.runs), 0, 1000),
    wickets: clamp(Math.round(live.wickets), 0, 10),
    legalBalls: clamp(Math.round(live.legalBalls), 0, 3000),
    oversLimit: clamp(Math.round(live.oversLimit), 1, 90),
    target: clamp(Math.round(live.target), 0, 1000),
    inningsNumber: clamp(Math.round(live.inningsNumber), 1, 4),
    firstInningsSummary: clip(live.firstInningsSummary, FIELD_LIMITS.NAME_MAX),
    strikerName: clip(live.strikerName ?? '', FIELD_LIMITS.NAME_MAX),
    strikerRuns: clamp(Math.round(live.strikerRuns), 0, 500),
    strikerBalls: clamp(Math.round(live.strikerBalls), 0, 600),
    strikerFours: clamp(Math.round(live.strikerFours), 0, 100),
    strikerSixes: clamp(Math.round(live.strikerSixes), 0, 50),
    nonStrikerName: clip(live.nonStrikerName ?? '', FIELD_LIMITS.NAME_MAX),
    nonStrikerRuns: clamp(Math.round(live.nonStrikerRuns), 0, 500),
    nonStrikerBalls: clamp(Math.round(live.nonStrikerBalls), 0, 600),
    nonStrikerFours: clamp(Math.round(live.nonStrikerFours), 0, 100),
    nonStrikerSixes: clamp(Math.round(live.nonStrikerSixes), 0, 50),
    bowlerName: clip(live.bowlerName ?? '', FIELD_LIMITS.NAME_MAX),
    bowlerLegalBalls: clamp(Math.round(live.bowlerLegalBalls), 0, 600),
    bowlerMaidens: clamp(Math.round(live.bowlerMaidens), 0, 50),
    bowlerRuns: clamp(Math.round(live.bowlerRuns), 0, 300),
    bowlerWickets: clamp(Math.round(live.bowlerWickets), 0, 10),
    recentBalls: (live.recentBalls ?? [])
      .slice(0, FIELD_LIMITS.RECENT_BALLS_MAX)
      .map((b) => clip(String(b ?? ''), 8)),
    lastCommentary: clip(live.lastCommentary, FIELD_LIMITS.COMMENTARY_MAX),
    commentaryLog: (live.commentaryLog ?? [])
      .slice(0, FIELD_LIMITS.COMMENTARY_LOG_MAX)
      .map((c) => clip(String(c ?? ''), FIELD_LIMITS.COMMENTARY_MAX)),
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

function isNotFoundError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'code' in err &&
      String((err as { code: unknown }).code) === 'not-found'
  );
}

function buildScorerUpdatePayload(live: LiveScore, uid: string, includeInningsTransition = false) {
  return {
    status: live.status,
    statusNote: clip(live.statusNote, 180),
    ...(includeInningsTransition
      ? {
          inningsNumber: clamp(Math.round(live.inningsNumber), 1, 4),
          target: clamp(Math.round(live.target), 0, 1000),
          firstInningsSummary: clip(live.firstInningsSummary, FIELD_LIMITS.NAME_MAX),
          battingTeam: clip(live.battingTeam || 'TBD', 50),
          battingShort: clip((live.battingShort || 'TBD').toUpperCase(), FIELD_LIMITS.SHORT_MAX),
          bowlingTeam: clip(live.bowlingTeam || 'TBD', 50),
          bowlingShort: clip((live.bowlingShort || 'TBD').toUpperCase(), FIELD_LIMITS.SHORT_MAX),
        }
      : {}),
    runs: clamp(Math.round(live.runs), 0, 1000),
    wickets: clamp(Math.round(live.wickets), 0, 10),
    legalBalls: clamp(Math.round(live.legalBalls), 0, 3000),
    strikerName: clip(live.strikerName ?? '', FIELD_LIMITS.NAME_MAX),
    strikerRuns: clamp(Math.round(live.strikerRuns), 0, 500),
    strikerBalls: clamp(Math.round(live.strikerBalls), 0, 600),
    strikerFours: clamp(Math.round(live.strikerFours), 0, 100),
    strikerSixes: clamp(Math.round(live.strikerSixes), 0, 50),
    nonStrikerName: clip(live.nonStrikerName ?? '', FIELD_LIMITS.NAME_MAX),
    nonStrikerRuns: clamp(Math.round(live.nonStrikerRuns), 0, 500),
    nonStrikerBalls: clamp(Math.round(live.nonStrikerBalls), 0, 600),
    nonStrikerFours: clamp(Math.round(live.nonStrikerFours), 0, 100),
    nonStrikerSixes: clamp(Math.round(live.nonStrikerSixes), 0, 50),
    bowlerName: clip(live.bowlerName ?? '', FIELD_LIMITS.NAME_MAX),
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
  };
}

async function collectScorerDenyDiag(docId: string, live: LiveScore): Promise<string> {
  try {
    const u = auth.currentUser;
    const uid = u?.uid ?? '';
    const tokenRes = u ? await u.getIdTokenResult() : null;
    const tokenEmail = String(tokenRes?.claims?.email ?? '');
    const tokenVerified = Boolean(tokenRes?.claims?.email_verified);
    const emailId = (u?.email ?? '').trim().toLowerCase();
    const userSnap = emailId ? await getDoc(doc(db, 'appUsers', emailId)) : null;
    const liveSnap = await getDoc(doc(db, 'liveScore', docId));
    const uData = userSnap?.exists() ? userSnap.data() : null;
    const lData = liveSnap.exists() ? liveSnap.data() : null;

    const issues: string[] = [];
    if (uData) {
      if (uData.active !== true) issues.push(`act:${typeof uData.active}=${String(uData.active)}`);
      if (uData.canScorer !== true) issues.push(`scr:${typeof uData.canScorer}=${String(uData.canScorer)}`);
    } else {
      issues.push('noStaffDoc');
    }

    if (lData && uid) {
      const merged: Record<string, unknown> = {
        ...lData,
        ...buildScorerUpdatePayload(live, uid),
      };
      const reqKeys = [
        'matchTitle', 'series', 'format', 'venue', 'status', 'statusNote',
        'battingTeam', 'battingShort', 'bowlingTeam', 'bowlingShort',
        'runs', 'wickets', 'legalBalls', 'oversLimit', 'target', 'inningsNumber',
        'firstInningsSummary',
        'strikerName', 'strikerRuns', 'strikerBalls', 'strikerFours', 'strikerSixes',
        'nonStrikerName', 'nonStrikerRuns', 'nonStrikerBalls', 'nonStrikerFours', 'nonStrikerSixes',
        'bowlerName', 'bowlerLegalBalls', 'bowlerMaidens', 'bowlerRuns', 'bowlerWickets',
        'recentBalls', 'lastCommentary', 'commentaryLog',
        'isPublic', 'updatedBy', 'updatedAt',
      ];
      const allowed = new Set([...reqKeys, 'activeMatchId', 'tossSummary', 'assignedScorerEmail', 'assignedScorerName']);
      const missing = reqKeys.filter((k) => !(k in merged));
      const extra = Object.keys(merged).filter((k) => !allowed.has(k));
      if (missing.length) issues.push(`miss=${missing.join('+')}`);
      if (extra.length) issues.push(`extra=${extra.join('+')}`);

      const chkStr = (k: string, min: number, max: number) => {
        const v = merged[k];
        if (typeof v !== 'string' || v.length < min || v.length > max) {
          issues.push(`${k}:${typeof v}(${typeof v === 'string' ? v.length : String(v)})`);
        }
      };
      const chkNum = (k: string, min: number, max: number) => {
        const v = merged[k];
        if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
          issues.push(`${k}:${typeof v}(${String(v)})`);
        }
      };
      if ('activeMatchId' in merged) chkStr('activeMatchId', 0, 128);
      if ('tossSummary' in merged) chkStr('tossSummary', 0, 160);
      chkStr('matchTitle', 2, 100);
      chkStr('series', 2, 80);
      if (merged.format !== 'Overarm' && merged.format !== 'Underarm') issues.push(`fmt:${String(merged.format)}`);
      chkStr('venue', 2, 120);
      if (!['upcoming', 'live', 'innings-break', 'stumps', 'completed'].includes(String(merged.status))) {
        issues.push(`status:${String(merged.status)}`);
      }
      chkStr('statusNote', 0, 180);
      chkStr('battingTeam', 2, 50);
      chkStr('battingShort', 2, 6);
      chkStr('bowlingTeam', 2, 50);
      chkStr('bowlingShort', 2, 6);
      chkNum('runs', 0, 1000);
      chkNum('wickets', 0, 10);
      chkNum('legalBalls', 0, 3000);
      chkNum('oversLimit', 1, 90);
      chkNum('target', 0, 1000);
      chkNum('inningsNumber', 1, 4);
      chkNum('strikerRuns', 0, 500);
      chkNum('strikerBalls', 0, 600);
      chkNum('strikerFours', 0, 100);
      chkNum('strikerSixes', 0, 50);
      chkNum('nonStrikerRuns', 0, 500);
      chkNum('nonStrikerBalls', 0, 600);
      chkNum('nonStrikerFours', 0, 100);
      chkNum('nonStrikerSixes', 0, 50);
      chkNum('bowlerLegalBalls', 0, 600);
      chkNum('bowlerMaidens', 0, 50);
      chkNum('bowlerRuns', 0, 300);
      chkNum('bowlerWickets', 0, 10);
      chkStr('firstInningsSummary', 0, 80);
      chkStr('strikerName', 0, 80);
      chkStr('nonStrikerName', 0, 80);
      chkStr('bowlerName', 0, 80);
      chkStr('lastCommentary', 0, 240);
      if ('assignedScorerEmail' in merged) chkStr('assignedScorerEmail', 0, 120);
      if ('assignedScorerName' in merged) chkStr('assignedScorerName', 0, 80);
      if (merged.isPublic !== true && merged.isPublic !== false) issues.push(`isPublic:${String(merged.isPublic)}`);
      if (!Array.isArray(merged.recentBalls) || merged.recentBalls.length > 12 || (merged.recentBalls.length > 0 && typeof merged.recentBalls[0] !== 'string')) {
        issues.push(`recentBalls:${Array.isArray(merged.recentBalls) ? merged.recentBalls.length : typeof merged.recentBalls}`);
      }
      if (!Array.isArray(merged.commentaryLog) || merged.commentaryLog.length > 12 || (merged.commentaryLog.length > 0 && typeof merged.commentaryLog[0] !== 'string')) {
        issues.push(`commentaryLog:${Array.isArray(merged.commentaryLog) ? merged.commentaryLog.length : typeof merged.commentaryLog}`);
      }
      if (Number(merged.runs) < Number(lData.runs)) issues.push(`r<prev(${String(lData.runs)}->${String(merged.runs)})`);
      if (Number(merged.wickets) < Number(lData.wickets)) issues.push(`w<prev(${String(lData.wickets)}->${String(merged.wickets)})`);
      if (Number(merged.legalBalls) < Number(lData.legalBalls)) issues.push(`b<prev(${String(lData.legalBalls)}->${String(merged.legalBalls)})`);
      if (Number(merged.inningsNumber) !== Number(lData.inningsNumber)) issues.push(`inn:${String(lData.inningsNumber)}->${String(merged.inningsNumber)}`);
      if (merged.format !== lData.format) issues.push(`fmt!=prev`);
      if (merged.oversLimit !== lData.oversLimit) issues.push(`ov!=prev`);
      if (merged.isPublic !== lData.isPublic) issues.push(`pub!=prev`);
      const existingOwner = typeof lData.assignedScorerEmail === 'string' ? lData.assignedScorerEmail.trim().toLowerCase() : '';
      if (existingOwner && existingOwner !== tokenEmail.trim().toLowerCase()) {
        issues.push(`owner:${existingOwner}!=${tokenEmail.trim().toLowerCase()}`);
      }
      if (merged.updatedBy !== uid) issues.push(`uidMismatch`);
    }

    const ownerInfo = lData && typeof lData.assignedScorerEmail === 'string' ? lData.assignedScorerEmail : '';
    return `|diag:tok=${tokenEmail}(v=${tokenVerified}),staff=${userSnap?.exists() ? 'yes' : 'no'}(act=${String(uData?.active)},scr=${String(uData?.canScorer)}),live=${liveSnap?.exists() ? 'yes' : 'no'}(st:${String(lData?.status)}->${live.status},inn:${String(lData?.inningsNumber)}->${live.inningsNumber},r:${String(lData?.runs)}->${live.runs},w:${String(lData?.wickets)}->${live.wickets},b:${String(lData?.legalBalls)}->${live.legalBalls},pub:${String(lData?.isPublic)},owner:${ownerInfo || 'none'}),issues=${issues.length ? issues.join(',') : 'none'}`;
  } catch (dErr) {
    return `|diagErr:${dErr instanceof Error ? dErr.message : String(dErr)}`;
  }
}

export async function updateLiveScoreScoring(
  live: LiveScore,
  includeInningsTransition = false
): Promise<void> {
  const uid = requireUid();
  const docId = sanitizeId(live.id || 'current');
  const liveRef = doc(db, 'liveScore', docId);
  try {
    try {
      await updateDoc(liveRef, buildScorerUpdatePayload(live, uid, includeInningsTransition));
    } catch (innerErr) {
      if (isNotFoundError(innerErr)) {
        await setDoc(liveRef, buildLiveScorePayload(live, uid));
        return;
      }
      throw innerErr;
    }
  } catch (error) {
    const diag = await collectScorerDenyDiag(docId, live);
    handleFirestoreError(error, OperationType.UPDATE, `liveScore/${docId}#updateDoc${diag}`);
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

/**
 * Admin-only helper to assign or reassign a single staff scorer (or Admin)
 * to an already-live match (including legacy liveScore/current documents).
 */
export async function assignMatchScorer(
  live: LiveScore,
  fixture: MatchFixture | undefined,
  scorerEmail: string,
  scorerName: string
): Promise<void> {
  const uid = requireUid();
  const docId = sanitizeId(live.id || fixture?.id || 'current');
  const cleanEmail = clip(scorerEmail.toLowerCase(), 120);
  const cleanName = clip(scorerName, FIELD_LIMITS.NAME_MAX);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'liveScore', docId), {
      assignedScorerEmail: cleanEmail,
      assignedScorerName: cleanName,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
    if (fixture) {
      batch.update(doc(db, 'matches', fixture.id), {
        assignedScorerEmail: cleanEmail,
        assignedScorerName: cleanName,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `assign-scorer/${docId}`);
  }
}

export async function recordDeliveryAndScore(
  live: LiveScore,
  delivery: Omit<MatchDelivery, 'id' | 'isPublic'>,
  isAdminMode: boolean,
  includeInningsTransition = false
): Promise<void> {
  const uid = requireUid();
  const docId = sanitizeId(live.id || 'current');
  const liveRef = doc(db, 'liveScore', docId);
  const deliveryId = sanitizeId(
    `dl-${delivery.matchId || 'live'}-${delivery.seq}-${Date.now().toString().slice(-4)}`
  );
  const deliveryPayload = delivery.matchId
    ? {
        matchId: clip(delivery.matchId, 128),
        inningsNumber: clamp(Math.round(delivery.inningsNumber), 1, 4),
        overNumber: clamp(Math.round(delivery.overNumber), 1, 90),
        ballInOver: clamp(Math.round(delivery.ballInOver), 0, 30),
        overLabel: clip(delivery.overLabel, 16),
        outcome: clip(delivery.outcome, 12),
        runsAdded: clamp(Math.round(delivery.runsAdded), 0, 20),
        isLegal: Boolean(delivery.isLegal),
        strikerName: clip(delivery.strikerName || 'Striker', FIELD_LIMITS.NAME_MAX),
        nonStrikerName: clip(delivery.nonStrikerName || '', FIELD_LIMITS.NAME_MAX),
        bowlerName: clip(delivery.bowlerName || 'Bowler', FIELD_LIMITS.NAME_MAX),
        wicketType: delivery.wicketType,
        dismissedBatter: clip(delivery.dismissedBatter || '', FIELD_LIMITS.NAME_MAX),
        fielderName: clip(delivery.fielderName || '', FIELD_LIMITS.NAME_MAX),
        commentary: clip(delivery.commentary || '', FIELD_LIMITS.COMMENTARY_MAX),
        seq: clamp(Math.round(delivery.seq), 0, 10000),
        timestampIso: clip(delivery.timestampIso || new Date().toISOString(), 40),
        isPublic: true,
        createdBy: uid,
        createdAt: serverTimestamp(),
      }
    : null;

  const commitBatch = async (useSetForLive: boolean) => {
    const batch = writeBatch(db);
    if (deliveryPayload) {
      batch.set(doc(db, 'matchDeliveries', deliveryId), deliveryPayload);
    }
    if (useSetForLive) {
      batch.set(liveRef, buildLiveScorePayload(live, uid));
    } else {
      batch.update(liveRef, buildScorerUpdatePayload(live, uid, includeInningsTransition));
    }
    await batch.commit();
  };

  try {
    try {
      await commitBatch(isAdminMode);
    } catch (innerErr) {
      if (!isAdminMode && isNotFoundError(innerErr)) {
        await commitBatch(true);
        return;
      }
      throw innerErr;
    }
  } catch (error) {
    const diag = await collectScorerDenyDiag(docId, live);
    handleFirestoreError(
      error,
      OperationType.WRITE,
      deliveryPayload
        ? `matchDeliveries/${deliveryId}|liveScore/${docId}#batch${diag}`
        : `liveScore/${docId}#batch${diag}`
    );
  }
}

export interface StartLiveOptions {
  tossSummary: string;
  battingTeam: string;
  battingShort: string;
  bowlingTeam: string;
  bowlingShort: string;
  strikerName: string;
  nonStrikerName: string;
  bowlerName: string;
  assignedScorerEmail?: string;
  assignedScorerName?: string;
}

export async function activateMatchLive(
  fixture: MatchFixture,
  opts?: StartLiveOptions
): Promise<void> {
  const uid = requireUid();
  const docId = sanitizeId(fixture.id);
  const tossSummary = opts?.tossSummary || fixture.tossSummary || 'Toss completed';
  const battingTeam = opts?.battingTeam || fixture.teamAName;
  const battingShort = opts?.battingShort || fixture.teamAShort;
  const bowlingTeam = opts?.bowlingTeam || fixture.teamBName;
  const bowlingShort = opts?.bowlingShort || fixture.teamBShort;
  const strikerName = opts?.strikerName?.trim() || 'Striker';
  const nonStrikerName = opts?.nonStrikerName?.trim() || 'Non-Striker';
  const bowlerName = opts?.bowlerName?.trim() || 'Bowler';
  const assignedScorerEmail = clip((opts?.assignedScorerEmail || '').toLowerCase(), 120);
  const assignedScorerName = clip(opts?.assignedScorerName || '', FIELD_LIMITS.NAME_MAX);

  const matchPayload = buildMatchPayload(
    {
      ...fixture,
      status: 'live',
      tossSummary,
      assignedScorerEmail,
      assignedScorerName,
    },
    uid
  );
  const livePayload = buildLiveScorePayload(
    {
      ...DEFAULT_LIVE_SCORE,
      activeMatchId: fixture.id,
      matchTitle: `${fixture.teamAName} vs ${fixture.teamBName}`,
      series: fixture.series,
      format: fixture.format,
      venue: fixture.venue,
      status: 'live',
      tossSummary,
      statusNote: `${tossSummary} · ${battingTeam} batting first`,
      battingTeam,
      battingShort,
      bowlingTeam,
      bowlingShort,
      oversLimit: fixture.overs,
      strikerName,
      nonStrikerName,
      bowlerName,
      assignedScorerEmail,
      assignedScorerName,
      lastCommentary: `Match started! ${tossSummary}. Openers: ${strikerName} & ${nonStrikerName}. First over by ${bowlerName}.`,
      commentaryLog: [
        `0.0 — Match started: ${fixture.teamAName} vs ${fixture.teamBName} (${fixture.format}, ${fixture.overs} ov). ${tossSummary}.`,
      ],
    },
    uid
  );

  const commitActivate = async () => {
    const batch = writeBatch(db);
    batch.set(doc(db, 'matches', fixture.id), matchPayload);
    batch.set(doc(db, 'liveScore', docId), livePayload);
    await batch.commit();
  };

  try {
    try {
      await commitActivate();
    } catch (innerErr) {
      if (isPermissionDeniedError(innerErr) && auth.currentUser) {
        await auth.currentUser.getIdToken(true);
        await commitActivate();
      } else {
        throw innerErr;
      }
    }
  } catch (error) {
    let diag = '';
    try {
      const u = auth.currentUser;
      const tokenRes = u ? await u.getIdTokenResult() : null;
      const tokenEmail = String(tokenRes?.claims?.email ?? '');
      const tokenVerified = Boolean(tokenRes?.claims?.email_verified);
      const issues: string[] = [];
      if (!isValidFirestoreId(fixture.id)) issues.push(`badFixId:${fixture.id}`);
      if (!isValidFirestoreId(docId)) issues.push(`badLiveId:${docId}`);
      const chkStr = (label: string, v: unknown, min: number, max: number) => {
        if (typeof v !== 'string' || v.length < min || v.length > max) {
          issues.push(`${label}:${typeof v}(${typeof v === 'string' ? v.length : String(v)})`);
        }
      };
      const chkNum = (label: string, v: unknown, min: number, max: number) => {
        if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
          issues.push(`${label}:${String(v)}`);
        }
      };
      chkStr('m.teamAId', matchPayload.teamAId, 0, 128);
      chkStr('m.teamAName', matchPayload.teamAName, 2, 80);
      chkStr('m.teamAShort', matchPayload.teamAShort, 2, 6);
      chkStr('m.teamBId', matchPayload.teamBId, 0, 128);
      chkStr('m.teamBName', matchPayload.teamBName, 2, 80);
      chkStr('m.teamBShort', matchPayload.teamBShort, 2, 6);
      chkNum('m.overs', matchPayload.overs, 1, 90);
      chkStr('m.date', matchPayload.date, 2, 40);
      chkStr('m.time', matchPayload.time, 2, 20);
      chkStr('m.venue', matchPayload.venue, 2, 120);
      chkStr('m.series', matchPayload.series, 2, 80);
      chkStr('m.teamAScore', matchPayload.teamAScore, 0, 30);
      chkStr('m.teamBScore', matchPayload.teamBScore, 0, 30);
      chkStr('m.resultSummary', matchPayload.resultSummary, 0, 200);
      chkStr('m.tossSummary', matchPayload.tossSummary, 0, 160);
      chkStr('m.playerOfMatch', matchPayload.playerOfMatch, 0, 80);
      chkStr('m.scorerEmail', matchPayload.assignedScorerEmail, 0, 120);
      chkStr('m.scorerName', matchPayload.assignedScorerName, 0, 80);
      chkNum('m.sortOrder', matchPayload.sortOrder, 0, 10000);
      chkStr('l.activeMatchId', livePayload.activeMatchId, 0, 128);
      chkStr('l.matchTitle', livePayload.matchTitle, 2, 100);
      chkStr('l.series', livePayload.series, 2, 80);
      chkStr('l.venue', livePayload.venue, 2, 120);
      chkStr('l.statusNote', livePayload.statusNote, 0, 180);
      chkStr('l.tossSummary', livePayload.tossSummary, 0, 160);
      chkStr('l.scorerEmail', livePayload.assignedScorerEmail, 0, 120);
      chkStr('l.scorerName', livePayload.assignedScorerName, 0, 80);
      chkStr('l.battingTeam', livePayload.battingTeam, 2, 50);
      chkStr('l.bowlingTeam', livePayload.bowlingTeam, 2, 50);
      chkStr('l.battingShort', livePayload.battingShort, 2, 6);
      chkStr('l.bowlingShort', livePayload.bowlingShort, 2, 6);
      chkNum('l.oversLimit', livePayload.oversLimit, 1, 90);
      chkStr('l.strikerName', livePayload.strikerName, 0, 80);
      chkStr('l.nonStrikerName', livePayload.nonStrikerName, 0, 80);
      chkStr('l.bowlerName', livePayload.bowlerName, 0, 80);
      chkStr('l.lastCommentary', livePayload.lastCommentary, 0, 240);
      if (u && matchPayload.updatedBy !== u.uid) issues.push('m.uidMismatch');
      if (u && livePayload.updatedBy !== u.uid) issues.push('l.uidMismatch');
      let fixState = 'err';
      let liveState = 'err';
      try {
        const fs = await getDoc(doc(db, 'matches', fixture.id));
        fixState = fs.exists() ? `yes(${String(fs.data().status ?? '')})` : 'no';
      } catch {
        // Ignore diagnostic read failure
      }
      try {
        const ls = await getDoc(doc(db, 'liveScore', docId));
        liveState = ls.exists() ? `yes(${String(ls.data().status ?? '')})` : 'no';
      } catch {
        // Ignore diagnostic read failure
      }
      const errCode =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code: unknown }).code)
          : '';
      diag = `|diag:code=${errCode},tok=${tokenEmail}(v=${tokenVerified}),fix=${fixState},live=${liveState},assign=${assignedScorerEmail},mK=${Object.keys(matchPayload).length},lK=${Object.keys(livePayload).length},issues=${issues.length ? issues.join(';') : 'none'}`;
    } catch {
      diag = '|diag:err';
    }
    handleFirestoreError(error, OperationType.WRITE, `live-activate/${fixture.id}${diag}`);
  }
}

export async function completeMatchAndSyncStats(
  fixture: MatchFixture,
  live: LiveScore,
  players: Player[],
  deliveries: MatchDelivery[],
  leagueName: string,
  monthYear: string
): Promise<{ syncedCount: number; playerOfMatch: string; resultSummary: string }> {
  const uid = requireUid();
  try {
    const finalScore = `${live.runs}/${live.wickets} (${formatOvers(live.legalBalls)} ov)`;
    const teamAScore =
      live.battingShort === fixture.teamAShort ? finalScore : fixture.teamAScore || live.firstInningsSummary;
    const teamBScore =
      live.battingShort === fixture.teamBShort ? finalScore : fixture.teamBScore || live.firstInningsSummary;

    // Aggregate per-player stats from deliveries
    const stats = new Map<
      string,
      { runs: number; balls: number; wickets: number; bowlerRuns: number; bowlerLegal: number; catches: number; out: boolean; played: boolean }
    >();
    const ensure = (name: string) => {
      const key = name.trim().toLowerCase();
      if (!key || key === 'striker' || key === 'non-striker' || key === 'bowler') return null;
      if (!stats.has(key)) {
        stats.set(key, {
          runs: 0,
          balls: 0,
          wickets: 0,
          bowlerRuns: 0,
          bowlerLegal: 0,
          catches: 0,
          out: false,
          played: true,
        });
      }
      return stats.get(key)!;
    };

    for (const d of deliveries) {
      const s = ensure(d.strikerName);
      if (d.nonStrikerName) ensure(d.nonStrikerName);
      const b = ensure(d.bowlerName);
      const outOutcome = d.outcome.toUpperCase();
      const isExtra = outOutcome.startsWith('WD') || outOutcome.startsWith('NB');

      if (s && !isExtra) {
        s.balls += 1;
        if (d.wicketType === 'none') {
          s.runs += d.runsAdded;
        }
      }
      if (b) {
        if (d.wicketType !== 'run-out') {
          b.bowlerRuns += d.runsAdded;
        }
        if (d.isLegal) b.bowlerLegal += 1;
        if (d.wicketType !== 'none' && d.wicketType !== 'run-out') {
          b.wickets += 1;
        }
      }
      if (d.wicketType !== 'none' && d.dismissedBatter) {
        const outBatter = ensure(d.dismissedBatter);
        if (outBatter) outBatter.out = true;
      }
      if (d.wicketType === 'caught' && d.fielderName) {
        const f = ensure(d.fielderName);
        if (f) f.catches += 1;
      }
    }

    const updatedPlayers: Player[] = [];
    for (const p of players) {
      const matchStat = stats.get(p.name.trim().toLowerCase());
      if (!matchStat) continue;

      const matches = p.matches + 1;
      const innings = p.innings + (matchStat.balls > 0 || matchStat.out ? 1 : 0);
      const runs = p.runs + matchStat.runs;
      const wickets = p.wickets + matchStat.wickets;
      const catches = p.catches + matchStat.catches;
      const prevHigh = Number(String(p.highScore).replace(/[^0-9]/g, '')) || 0;
      const highScore = String(Math.max(prevHigh, matchStat.runs));
      const battingAvg = innings > 0 ? Number((runs / innings).toFixed(1)) : 0;
      const strikeRate =
        matchStat.balls > 0
          ? Number((((matchStat.runs / matchStat.balls) * 100 + p.strikeRate) / (p.strikeRate > 0 ? 2 : 1)).toFixed(1))
          : p.strikeRate;
      const economy =
        matchStat.bowlerLegal > 0
          ? Number(((matchStat.bowlerRuns / matchStat.bowlerLegal) * 6).toFixed(2))
          : p.economy;
      const fifties = p.fifties + (matchStat.runs >= 50 && matchStat.runs < 100 ? 1 : 0);
      const hundreds = p.hundreds + (matchStat.runs >= 100 ? 1 : 0);
      const recentScores = [...(p.recentScores ?? []), matchStat.runs].slice(
        -FIELD_LIMITS.RECENT_SCORES_MAX
      );

      // Update league-wise stats entry
      const leagueList = [...(p.leagueStats ?? [])];
      const existingIdx = leagueList.findIndex(
        (ls) =>
          ls.monthYear === monthYear &&
          ls.format === fixture.format &&
          ls.leagueName.toLowerCase() === leagueName.toLowerCase()
      );
      if (existingIdx >= 0) {
        const prev = leagueList[existingIdx];
        const lMatches = prev.matches + 1;
        const lRuns = prev.runs + matchStat.runs;
        leagueList[existingIdx] = {
          ...prev,
          teamName: p.teamName || prev.teamName,
          soldPoints: p.soldPoints || prev.soldPoints,
          matches: lMatches,
          runs: lRuns,
          wickets: prev.wickets + matchStat.wickets,
          catches: prev.catches + matchStat.catches,
          battingAvg: lMatches > 0 ? Number((lRuns / lMatches).toFixed(1)) : 0,
          strikeRate: matchStat.balls > 0 ? strikeRate : prev.strikeRate,
          economy: matchStat.bowlerLegal > 0 ? economy : prev.economy,
        };
      } else {
        leagueList.push({
          leagueName,
          monthYear,
          format: fixture.format,
          teamName: p.teamName || 'Unassigned',
          soldPoints: p.soldPoints || 0,
          matches: 1,
          runs: matchStat.runs,
          wickets: matchStat.wickets,
          catches: matchStat.catches,
          battingAvg: matchStat.runs,
          strikeRate: matchStat.balls > 0 ? Number(((matchStat.runs / matchStat.balls) * 100).toFixed(1)) : 0,
          economy: matchStat.bowlerLegal > 0 ? economy : 0,
        });
      }

      updatedPlayers.push({
        ...p,
        matches,
        innings,
        runs,
        wickets,
        catches,
        highScore,
        battingAvg,
        strikeRate,
        economy,
        fifties,
        hundreds,
        recentScores,
        leagueStats: leagueList,
      });
    }

    const mergedAll = players.map((p) => updatedPlayers.find((u) => u.id === p.id) ?? p);
    const ranks = computePlayerRankings(mergedAll);

    const motm = computeManOfTheMatch(deliveries) || fixture.playerOfMatch || '';
    const baseResult = (live.statusNote || 'Match Completed').replace(/\s*·\s*Man of the Match:.*$/i, '').trim();
    const resultSummary = clip(
      motm ? `${baseResult} · Man of the Match: ${motm}` : baseResult,
      FIELD_LIMITS.RESULT_MAX
    );
    const completedStatusNote = clip(
      motm ? `${baseResult} · Man of the Match: ${motm}` : baseResult,
      180
    );

    const cleanFirstSummary = (live.firstInningsSummary || '').replace(/^[^0-9]*\s+(?=\d)/, '').trim();
    const finalScoreClipped = clip(finalScore, 30);
    const firstSummaryClipped = clip(cleanFirstSummary || live.firstInningsSummary || '', 30);
    const resolvedTeamAScore =
      live.battingShort === fixture.teamAShort
        ? finalScoreClipped
        : clip(fixture.teamAScore || firstSummaryClipped, 30);
    const resolvedTeamBScore =
      live.battingShort === fixture.teamBShort
        ? finalScoreClipped
        : clip(fixture.teamBScore || firstSummaryClipped, 30);

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    ops.push((batch) => {
      batch.set(
        doc(db, 'matches', fixture.id),
        buildMatchPayload(
          {
            ...fixture,
            status: 'completed',
            teamAScore: resolvedTeamAScore,
            teamBScore: resolvedTeamBScore,
            tossSummary: live.tossSummary || fixture.tossSummary,
            resultSummary,
            playerOfMatch: motm,
            assignedScorerEmail: fixture.assignedScorerEmail ?? '',
            assignedScorerName: fixture.assignedScorerName ?? '',
          },
          uid
        )
      );
      batch.set(
        doc(db, 'liveScore', sanitizeId(live.id || fixture.id)),
        buildLiveScorePayload(
          {
            ...live,
            status: 'completed',
            statusNote: completedStatusNote,
            assignedScorerEmail: live.assignedScorerEmail ?? '',
            assignedScorerName: live.assignedScorerName ?? '',
          },
          uid
        )
      );
    });

    for (const up of updatedPlayers) {
      ops.push((batch) => {
        batch.set(
          doc(db, 'players', up.id),
          buildPlayerPayload({ ...up, rank: ranks.get(up.id) ?? 0 }, uid)
        );
      });
    }

    const CHUNK = 380;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + CHUNK)) op(batch);
      await batch.commit();
    }
    return { syncedCount: updatedPlayers.length, playerOfMatch: motm, resultSummary };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `match-complete/${fixture.id}`);
  }
}

export interface RollbackResult {
  nextLive: LiveScore;
  removedDelivery: MatchDelivery;
  revertedInnings: boolean;
  reopenedMatch: boolean;
}

/**
 * Admin-only rollback of the most recent delivery.
 * Deletes the last matchDeliveries record, rebuilds liveScore (even reverting
 * an innings 2 break back to innings 1), and reopens a completed fixture if needed.
 */
export async function rollbackLastDelivery(
  currentLive: LiveScore,
  allDeliveries: MatchDelivery[],
  fixture?: MatchFixture
): Promise<RollbackResult> {
  const uid = requireUid();
  if (allDeliveries.length === 0) {
    throw new Error('No recorded deliveries available to rollback.');
  }
  const sorted = [...allDeliveries].sort((a, b) => a.seq - b.seq);
  const removedDelivery = sorted[sorted.length - 1];
  const remaining = sorted.slice(0, -1);

  const curInnings = currentLive.inningsNumber || 1;
  const revertedInnings = curInnings === 2 && (removedDelivery.inningsNumber || 1) === 1;
  const targetInnings = revertedInnings ? 1 : curInnings;

  const innDeliveries = remaining.filter((d) => (d.inningsNumber || 1) === targetInnings);
  const runs = innDeliveries.reduce((sum, d) => sum + Math.max(0, Number(d.runsAdded) || 0), 0);
  const wickets = Math.min(10, innDeliveries.filter((d) => d.wicketType !== 'none').length);
  const legalBalls = innDeliveries.filter((d) => d.isLegal).length;

  const battingTeam = revertedInnings ? currentLive.bowlingTeam : currentLive.battingTeam;
  const battingShort = revertedInnings ? currentLive.bowlingShort : currentLive.battingShort;
  const bowlingTeam = revertedInnings ? currentLive.battingTeam : currentLive.bowlingTeam;
  const bowlingShort = revertedInnings ? currentLive.battingShort : currentLive.bowlingShort;
  const target = revertedInnings ? 0 : currentLive.target;
  const firstInningsSummary = revertedInnings ? '' : currentLive.firstInningsSummary;

  const batterMap = new Map<string, BatterStatRow>();
  for (const row of computeBatterStats(innDeliveries, targetInnings, true)) {
    batterMap.set(row.name.trim().toLowerCase(), row);
  }
  const statsForBatter = (name: string) =>
    batterMap.get(name.trim().toLowerCase()) ?? { runs: 0, balls: 0, fours: 0, sixes: 0 };

  let strikerName = '';
  let nonStrikerName = '';
  let bowlerName = '';
  let bowlerLegalBalls = 0;
  let bowlerMaidens = 0;
  let bowlerRuns = 0;
  let bowlerWickets = 0;

  if (innDeliveries.length > 0) {
    const prevLast = innDeliveries[innDeliveries.length - 1];
    strikerName = prevLast.strikerName.trim();
    nonStrikerName = prevLast.nonStrikerName.trim();

    if (prevLast.wicketType !== 'none' && prevLast.dismissedBatter?.trim()) {
      const outKey = prevLast.dismissedBatter.trim().toLowerCase();
      if (strikerName.toLowerCase() === outKey) strikerName = '';
      else if (nonStrikerName.toLowerCase() === outKey) nonStrikerName = '';
    }

    const runsForSwap = prevLast.isLegal
      ? Math.max(0, Number(prevLast.runsAdded) || 0)
      : Math.max(0, (Number(prevLast.runsAdded) || 0) - 1);
    const shouldSwapForRuns = prevLast.wicketType === 'none' && runsForSwap % 2 === 1;
    const shouldSwapForOver = prevLast.isLegal && legalBalls > 0 && legalBalls % 6 === 0;
    if (shouldSwapForRuns !== shouldSwapForOver) {
      const tmp = strikerName;
      strikerName = nonStrikerName;
      nonStrikerName = tmp;
    }

    const waitingForNewOver =
      legalBalls >= 6 && legalBalls % 6 === 0 && legalBalls < currentLive.oversLimit * 6;
    if (!waitingForNewOver) {
      bowlerName = prevLast.bowlerName.trim();
      const bwRow = computeBowlerStats(innDeliveries, targetInnings).find(
        (r) => r.name.trim().toLowerCase() === bowlerName.toLowerCase()
      );
      if (bwRow) {
        bowlerLegalBalls = bwRow.legalBalls;
        bowlerMaidens = bwRow.maidens;
        bowlerRuns = bwRow.runs;
        bowlerWickets = bwRow.wickets;
      }
    }
  } else {
    strikerName = removedDelivery.strikerName.trim();
    nonStrikerName = removedDelivery.nonStrikerName.trim();
    bowlerName = removedDelivery.bowlerName.trim();
  }

  const sStats = statsForBatter(strikerName);
  const nsStats = statsForBatter(nonStrikerName);

  const recentBalls = innDeliveries
    .slice(-FIELD_LIMITS.RECENT_BALLS_MAX)
    .map((d) => d.outcome);
  const commentaryLog = innDeliveries
    .slice(-FIELD_LIMITS.COMMENTARY_LOG_MAX)
    .reverse()
    .map((d) => d.commentary);
  const lastCommentary =
    innDeliveries.length > 0
      ? innDeliveries[innDeliveries.length - 1].commentary
      : `Rolled back ${removedDelivery.overLabel} (${removedDelivery.outcome}). Ready to re-score.`;

  let statusNote = `${battingTeam} ${runs}/${wickets} (${formatOvers(legalBalls)}/${currentLive.oversLimit} ov)`;
  if (target > 0) {
    const needed = Math.max(0, target - runs);
    const left = Math.max(0, currentLive.oversLimit * 6 - legalBalls);
    statusNote = `${battingTeam} need ${needed} runs in ${left} balls`;
  } else if (legalBalls >= 6 && legalBalls % 6 === 0 && legalBalls < currentLive.oversLimit * 6) {
    statusNote = `Over ${Math.floor(legalBalls / 6)} completed — select next bowler · ${battingTeam} ${runs}/${wickets}`;
  }

  const nextLive: LiveScore = {
    ...currentLive,
    status: 'live',
    statusNote: clip(statusNote, 180),
    battingTeam,
    battingShort,
    bowlingTeam,
    bowlingShort,
    inningsNumber: targetInnings,
    target,
    firstInningsSummary,
    runs,
    wickets,
    legalBalls,
    strikerName,
    strikerRuns: sStats.runs,
    strikerBalls: sStats.balls,
    strikerFours: sStats.fours,
    strikerSixes: sStats.sixes,
    nonStrikerName,
    nonStrikerRuns: nsStats.runs,
    nonStrikerBalls: nsStats.balls,
    nonStrikerFours: nsStats.fours,
    nonStrikerSixes: nsStats.sixes,
    bowlerName,
    bowlerLegalBalls,
    bowlerMaidens,
    bowlerRuns,
    bowlerWickets,
    recentBalls,
    lastCommentary: clip(lastCommentary, FIELD_LIMITS.COMMENTARY_MAX),
    commentaryLog,
  };

  const reopenedMatch = Boolean(fixture && fixture.status === 'completed');
  const deliveryDocId = removedDelivery.id;
  const liveDocId = sanitizeId(currentLive.id || fixture?.id || 'current');
  const fixtureDocId = fixture ? fixture.id : '';
  const livePayload = buildLiveScorePayload(nextLive, uid);
  const matchPayload =
    fixture && reopenedMatch
      ? buildMatchPayload(
          {
            ...fixture,
            status: 'live',
            resultSummary: '',
            playerOfMatch: '',
          },
          uid
        )
      : null;

  const commitRollbackBatch = async () => {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'matchDeliveries', deliveryDocId));
    batch.set(doc(db, 'liveScore', liveDocId), livePayload);
    if (fixtureDocId && matchPayload) {
      batch.set(doc(db, 'matches', fixtureDocId), matchPayload);
    }
    await batch.commit();
  };

  try {
    try {
      await commitRollbackBatch();
    } catch (innerErr) {
      if (isPermissionDeniedError(innerErr) && auth.currentUser) {
        await auth.currentUser.getIdToken(true);
        await commitRollbackBatch();
      } else {
        throw innerErr;
      }
    }
    return { nextLive, removedDelivery, revertedInnings, reopenedMatch };
  } catch (error) {
    let diag = '';
    try {
      const u = auth.currentUser;
      const tokenRes = u ? await u.getIdTokenResult() : null;
      const tokenEmail = String(tokenRes?.claims?.email ?? '');
      const tokenVerified = Boolean(tokenRes?.claims?.email_verified);
      const issues: string[] = [];
      if (!isValidFirestoreId(deliveryDocId)) issues.push(`badDelId:${deliveryDocId}`);
      if (!isValidFirestoreId(liveDocId)) issues.push(`badLiveId:${liveDocId}`);
      if (reopenedMatch && !isValidFirestoreId(fixtureDocId)) issues.push(`badFixId:${fixtureDocId}`);
      const chkStr = (label: string, v: unknown, min: number, max: number) => {
        if (typeof v !== 'string' || v.length < min || v.length > max) {
          issues.push(`${label}:${typeof v}(${typeof v === 'string' ? v.length : String(v)})`);
        }
      };
      chkStr('live.matchTitle', livePayload.matchTitle, 2, 100);
      chkStr('live.series', livePayload.series, 2, 80);
      chkStr('live.venue', livePayload.venue, 2, 120);
      chkStr('live.battingTeam', livePayload.battingTeam, 2, 50);
      chkStr('live.battingShort', livePayload.battingShort, 2, 6);
      chkStr('live.bowlingTeam', livePayload.bowlingTeam, 2, 50);
      chkStr('live.bowlingShort', livePayload.bowlingShort, 2, 6);
      chkStr('live.statusNote', livePayload.statusNote, 0, 180);
      chkStr('live.firstInningsSummary', livePayload.firstInningsSummary, 0, 80);
      chkStr('live.lastCommentary', livePayload.lastCommentary, 0, 240);
      if (matchPayload) {
        chkStr('fix.teamAName', matchPayload.teamAName, 2, 80);
        chkStr('fix.teamAShort', matchPayload.teamAShort, 2, 6);
        chkStr('fix.teamBName', matchPayload.teamBName, 2, 80);
        chkStr('fix.teamBShort', matchPayload.teamBShort, 2, 6);
        chkStr('fix.date', matchPayload.date, 2, 40);
        chkStr('fix.time', matchPayload.time, 2, 20);
        chkStr('fix.venue', matchPayload.venue, 2, 120);
        chkStr('fix.series', matchPayload.series, 2, 80);
      }
      const delSnap = await getDoc(doc(db, 'matchDeliveries', deliveryDocId)).catch(() => null);
      const liveSnap = await getDoc(doc(db, 'liveScore', liveDocId)).catch(() => null);
      const fixSnap = fixtureDocId ? await getDoc(doc(db, 'matches', fixtureDocId)).catch(() => null) : null;
      diag = `|diag:tok=${tokenEmail}(v=${tokenVerified}),del=${delSnap ? (delSnap.exists() ? 'yes' : 'no') : 'err'},live=${liveDocId}(${liveSnap ? (liveSnap.exists() ? 'yes' : 'no') : 'err'}),fix=${fixtureDocId || 'none'}(reopen=${reopenedMatch},${fixSnap ? (fixSnap.exists() ? 'yes' : 'no') : 'err'}),issues=${issues.length ? issues.join(',') : 'none'}`;
    } catch (dErr) {
      diag = `|diagErr:${dErr instanceof Error ? dErr.message : String(dErr)}`;
    }
    handleFirestoreError(error, OperationType.WRITE, `match-rollback/${deliveryDocId}${diag}`);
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
          const matchSummaries: ArchivedMatchSummary[] = Array.isArray(raw.matchSummaries)
            ? raw.matchSummaries.map((ms) => {
                const entry = (ms ?? {}) as Record<string, unknown>;
                return {
                  matchId: String(entry.matchId ?? ''),
                  title: fixSpelling(String(entry.title ?? '')),
                  format: entry.format === 'Underarm' ? 'Underarm' : 'Overarm',
                  date: String(entry.date ?? ''),
                  scoreSummary: String(entry.scoreSummary ?? ''),
                  resultSummary: fixSpelling(String(entry.resultSummary ?? '')),
                  tossSummary: fixSpelling(String(entry.tossSummary ?? '')),
                };
              })
            : [];
          return {
            id: d.id,
            leagueName: fixSpelling(String(raw.leagueName ?? 'Mothawada Premier League')),
            monthYear: String(raw.monthYear ?? ''),
            format: raw.format === 'Underarm' ? ('Underarm' as MatchFormat) : ('Overarm' as MatchFormat),
            archivedAtIso: String(raw.archivedAtIso ?? ''),
            archivedAtLabel: String(raw.archivedAtLabel ?? ''),
            mappedPlayersCount: Number(raw.mappedPlayersCount ?? mappings.length),
            totalSpentPoints: Number(raw.totalSpentPoints ?? 0),
            mappings,
            matchSummaries,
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
 * Explicitly archive a completed month/year auction & matches snapshot without wiping active players.
 */
export async function saveAuctionArchiveSnapshot(
  players: Player[],
  matches: MatchFixture[],
  leagueNameRaw: string,
  monthYearRaw: string,
  format: MatchFormat
): Promise<number> {
  const uid = requireUid();
  const mapped: ArchivedPlayerMapping[] = players
    .filter((p) => p.auctionStatus === 'sold' && p.teamId)
    .slice(0, 200)
    .map((p) => ({
      playerId: p.id,
      name: clip(p.name, FIELD_LIMITS.NAME_MAX),
      jerseyNumber: clamp(Math.round(p.jerseyNumber), 0, 99),
      role: p.role,
      teamId: clip(p.teamId, 128),
      teamName: clip(p.teamName, FIELD_LIMITS.NAME_MAX),
      soldPoints: clamp(Math.round(p.soldPoints), 0, 10000000),
    }));

  const matchSummaries: ArchivedMatchSummary[] = matches.slice(0, 100).map((m) => ({
    matchId: m.id,
    title: clip(`${m.teamAName} vs ${m.teamBName}`, 120),
    format: m.format,
    date: clip(m.date, 40),
    scoreSummary: clip(`${m.teamAShort} ${m.teamAScore || '-'} · ${m.teamBShort} ${m.teamBScore || '-'}`, 80),
    resultSummary: clip(m.resultSummary || m.status, 140),
    tossSummary: clip(m.tossSummary || '', 140),
  }));

  const now = new Date();
  const archiveId = sanitizeId(`arch-${now.getTime()}`);
  const totalSpentPoints = mapped.reduce((sum, p) => sum + p.soldPoints, 0);

  try {
    await setDoc(doc(db, 'auctionArchives', archiveId), {
      leagueName: clipMin(leagueNameRaw, 1, DEFAULT_TEAM_PROFILE.name, 100),
      monthYear: clip(monthYearRaw, 40),
      format,
      archivedAtIso: now.toISOString(),
      archivedAtLabel: clip(
        now.toLocaleString(undefined, {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
        80
      ),
      mappedPlayersCount: mapped.length,
      totalSpentPoints: clamp(totalSpentPoints, 0, 100000000),
      mappings: mapped,
      matchSummaries,
      createdBy: uid,
      createdAt: serverTimestamp(),
    });
    return mapped.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auctionArchives/${archiveId}`);
  }
}

/**
 * Starts a fresh month/year & format auction from Excel while PRESERVING career match details:
 * 1) Archives previously mapped/sold players AND match summaries to auctionArchives.
 * 2) Preserves ALL existing players' career stats & appends their previous league snapshot to leagueStats.
 * 3) Existing players matching the new Excel keep stats & photo, reset to unsold, and get inCurrentAuction = true.
 * 4) Existing players NOT in the new Excel keep all career history and get inCurrentAuction = false (excluded from new auction).
 * 5) New players in Excel are created with inCurrentAuction = true and rank = 0.
 * 6) Resets all teams' purses to full points for the new auction.
 */
export async function replacePlayersWithFreshExcel(
  newPlayers: Player[],
  existingTeams: Team[],
  existingMatches: MatchFixture[],
  leagueNameRaw: string,
  monthYearRaw = '',
  format: MatchFormat = 'Overarm'
): Promise<{ archivedCount: number; preservedCount: number; insertedCount: number }> {
  const uid = requireUid();
  if (newPlayers.length === 0) {
    throw new Error('No players provided to upload.');
  }

  try {
    const existingSnap = await getDocs(query(collection(db, 'players'), limit(500)));
    const mapped: ArchivedPlayerMapping[] = [];
    const existingByName = new Map<string, Player>();

    existingSnap.forEach((docSnap) => {
      const raw = docSnap.data();
      const leagueStats: PlayerLeagueStat[] = Array.isArray(raw.leagueStats)
        ? (raw.leagueStats as PlayerLeagueStat[])
        : [];
      const playerObj: Player = {
        id: docSnap.id,
        name: String(raw.name ?? ''),
        jerseyNumber: Number(raw.jerseyNumber ?? 0),
        role:
          raw.role === 'bowler' ||
          raw.role === 'all-rounder' ||
          raw.role === 'wicketkeeper'
            ? raw.role
            : 'batter',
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
        recentScores: Array.isArray(raw.recentScores) ? raw.recentScores.map(Number) : [],
        bio: String(raw.bio ?? ''),
        inCurrentAuction: raw.inCurrentAuction === undefined ? true : Boolean(raw.inCurrentAuction),
        rank: Number(raw.rank ?? 0),
        leagueStats,
        isPublic: true,
      };
      existingByName.set(playerObj.name.trim().toLowerCase(), playerObj);

      if (playerObj.auctionStatus === 'sold' && playerObj.teamId.trim().length > 0) {
        mapped.push({
          playerId: docSnap.id,
          name: clip(playerObj.name, FIELD_LIMITS.NAME_MAX),
          jerseyNumber: clamp(Math.round(playerObj.jerseyNumber), 0, 99),
          role: playerObj.role,
          teamId: clip(playerObj.teamId, 128),
          teamName: clip(playerObj.teamName, FIELD_LIMITS.NAME_MAX),
          soldPoints: clamp(Math.round(playerObj.soldPoints), 0, 10000000),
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
    const leagueName = clipMin(leagueNameRaw || DEFAULT_TEAM_PROFILE.name, 1, 'MPL', 100);
    const monthYear = clip(
      monthYearRaw || now.toLocaleString(undefined, { month: 'long', year: 'numeric' }),
      40
    );

    const matchSummaries: ArchivedMatchSummary[] = existingMatches.slice(0, 100).map((m) => ({
      matchId: m.id,
      title: clip(`${m.teamAName} vs ${m.teamBName}`, 120),
      format: m.format,
      date: clip(m.date, 40),
      scoreSummary: clip(`${m.teamAShort} ${m.teamAScore || '-'} · ${m.teamBShort} ${m.teamBScore || '-'}`, 80),
      resultSummary: clip(m.resultSummary || m.status, 140),
      tossSummary: clip(m.tossSummary || '', 140),
    }));

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    if (mapped.length > 0 || matchSummaries.length > 0) {
      const limitedMappings = mapped.slice(0, 200);
      const totalSpentPoints = limitedMappings.reduce((sum, p) => sum + p.soldPoints, 0);
      const archiveId = sanitizeId(`arch-${now.getTime()}`);
      ops.push((batch) => {
        batch.set(doc(db, 'auctionArchives', archiveId), {
          leagueName,
          monthYear,
          format,
          archivedAtIso,
          archivedAtLabel: clip(archivedAtLabel, 80),
          mappedPlayersCount: limitedMappings.length,
          totalSpentPoints: clamp(totalSpentPoints, 0, 100000000),
          mappings: limitedMappings,
          matchSummaries,
          createdBy: uid,
          createdAt: serverTimestamp(),
        });
      });
    }

    const matchedIds = new Set<string>();
    let insertedCount = 0;
    let preservedCount = 0;

    for (const xl of newPlayers) {
      const match = existingByName.get(xl.name.trim().toLowerCase());
      if (match) {
        matchedIds.add(match.id);
        preservedCount += 1;
        const leagueList = [...(match.leagueStats ?? [])];
        if (match.auctionStatus === 'sold' && match.teamName) {
          leagueList.push({
            leagueName,
            monthYear,
            format,
            teamName: match.teamName,
            soldPoints: match.soldPoints,
            matches: match.matches,
            runs: match.runs,
            wickets: match.wickets,
            catches: match.catches,
            battingAvg: match.battingAvg,
            strikeRate: match.strikeRate,
            economy: match.economy,
          });
        }
        ops.push((batch) => {
          batch.set(
            doc(db, 'players', match.id),
            buildPlayerPayload(
              {
                ...match,
                jerseyNumber: xl.jerseyNumber || match.jerseyNumber,
                role: xl.role || match.role,
                battingStyle: xl.battingStyle || match.battingStyle,
                bowlingStyle: xl.bowlingStyle || match.bowlingStyle,
                basePoints: xl.basePoints,
                photoUrl: xl.photoUrl || match.photoUrl,
                bio: xl.bio || match.bio,
                auctionStatus: 'unsold',
                soldPoints: 0,
                teamId: '',
                teamName: '',
                inCurrentAuction: true,
                leagueStats: leagueList,
              },
              uid
            )
          );
        });
      } else {
        insertedCount += 1;
        const docId = sanitizeId(xl.id || `xl-${xl.name}-${now.getTime()}`);
        ops.push((batch) => {
          batch.set(
            doc(db, 'players', docId),
            buildPlayerPayload(
              {
                ...xl,
                auctionStatus: 'unsold',
                soldPoints: 0,
                teamId: '',
                teamName: '',
                inCurrentAuction: true,
                rank: 0,
                leagueStats: [],
              },
              uid
            )
          );
        });
      }
    }

    // Keep existing players NOT in the new Excel with their career history intact, just hidden from the new auction
    existingByName.forEach((existing) => {
      if (matchedIds.has(existing.id)) return;
      preservedCount += 1;
      const leagueList = [...(existing.leagueStats ?? [])];
      if (existing.auctionStatus === 'sold' && existing.teamName) {
        leagueList.push({
          leagueName,
          monthYear,
          format,
          teamName: existing.teamName,
          soldPoints: existing.soldPoints,
          matches: existing.matches,
          runs: existing.runs,
          wickets: existing.wickets,
          catches: existing.catches,
          battingAvg: existing.battingAvg,
          strikeRate: existing.strikeRate,
          economy: existing.economy,
        });
      }
      ops.push((batch) => {
        batch.set(
          doc(db, 'players', existing.id),
          buildPlayerPayload(
            {
              ...existing,
              auctionStatus: 'unsold',
              soldPoints: 0,
              teamId: '',
              teamName: '',
              inCurrentAuction: false,
              leagueStats: leagueList,
            },
            uid
          )
        );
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
      preservedCount,
      insertedCount,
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
