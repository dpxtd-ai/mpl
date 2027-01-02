export type PlayerRole = 'batter' | 'bowler' | 'all-rounder' | 'wicketkeeper';
export type AuctionStatus = 'unsold' | 'sold';
export type MatchFormat = 'Overarm' | 'Underarm';
export type MatchStatus = 'upcoming' | 'live' | 'completed';
export type LiveMatchStatus = 'upcoming' | 'live' | 'innings-break' | 'stumps' | 'completed';
export type WicketType = 'none' | 'bowled' | 'caught' | 'stumped' | 'run-out' | 'lbw';

export interface PlayerLeagueStat {
  leagueName: string;
  monthYear: string;
  format: MatchFormat;
  teamName: string;
  soldPoints: number;
  matches: number;
  runs: number;
  wickets: number;
  catches: number;
  battingAvg: number;
  strikeRate: number;
  economy: number;
}

export interface TeamProfile {
  id: string;
  name: string;
  tagline: string;
  founded: number;
  division: string;
  homeGround: string;
  city: string;
  captain: string;
  headCoach: string;
  capacity: number;
  pitchType: string;
  seasonYear: number;
  wins: number;
  losses: number;
  draws: number;
  netRunRate: string;
  totalRuns: number;
  totalWickets: number;
  quote: string;
  quoteAuthor: string;
  isPublic: boolean;
}

export interface Team {
  id: string;
  name: string;
  shortCode: string;
  ownerName: string;
  totalPoints: number;
  remainingPoints: number;
  playersCount: number;
  active?: boolean;
  isPublic: boolean;
}

export interface Player {
  id: string;
  name: string;
  jerseyNumber: number;
  role: PlayerRole;
  battingStyle: string;
  bowlingStyle: string;
  photoUrl: string;
  basePoints: number;
  soldPoints: number;
  auctionStatus: AuctionStatus;
  teamId: string;
  teamName: string;
  matches: number;
  innings: number;
  runs: number;
  highScore: string;
  battingAvg: number;
  strikeRate: number;
  fifties: number;
  hundreds: number;
  wickets: number;
  bowlingAvg: number;
  economy: number;
  bestBowling: string;
  catches: number;
  isCaptain: boolean;
  recentScores: number[];
  bio: string;
  isPublic: boolean;
  inCurrentAuction?: boolean;
  rank?: number;
  leagueStats?: PlayerLeagueStat[];
}

export interface MatchFixture {
  id: string;
  teamAId: string;
  teamAName: string;
  teamAShort: string;
  teamBId: string;
  teamBName: string;
  teamBShort: string;
  format: MatchFormat;
  overs: number;
  date: string;
  time: string;
  venue: string;
  status: MatchStatus;
  series: string;
  teamAScore: string;
  teamBScore: string;
  resultSummary: string;
  tossSummary: string;
  playerOfMatch: string;
  assignedScorerEmail?: string;
  assignedScorerName?: string;
  sortOrder: number;
  isPublic: boolean;
}

export interface LiveScore {
  id: string;
  activeMatchId?: string;
  matchTitle: string;
  series: string;
  format: MatchFormat;
  venue: string;
  status: LiveMatchStatus;
  statusNote: string;
  tossSummary?: string;
  battingTeam: string;
  battingShort: string;
  bowlingTeam: string;
  bowlingShort: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  oversLimit: number;
  target: number;
  inningsNumber: number;
  firstInningsSummary: string;
  strikerName: string;
  strikerRuns: number;
  strikerBalls: number;
  strikerFours: number;
  strikerSixes: number;
  nonStrikerName: string;
  nonStrikerRuns: number;
  nonStrikerBalls: number;
  nonStrikerFours: number;
  nonStrikerSixes: number;
  bowlerName: string;
  bowlerLegalBalls: number;
  bowlerMaidens: number;
  bowlerRuns: number;
  bowlerWickets: number;
  recentBalls: string[];
  lastCommentary: string;
  commentaryLog: string[];
  assignedScorerEmail?: string;
  assignedScorerName?: string;
  isPublic: boolean;
}

export interface MatchDelivery {
  id: string;
  matchId: string;
  inningsNumber: number;
  overNumber: number;
  ballInOver: number;
  overLabel: string;
  outcome: string;
  runsAdded: number;
  isLegal: boolean;
  strikerName: string;
  nonStrikerName: string;
  bowlerName: string;
  wicketType: WicketType;
  dismissedBatter: string;
  fielderName: string;
  commentary: string;
  seq: number;
  timestampIso: string;
  isPublic: boolean;
}

export interface AppUser {
  email: string;
  displayName: string;
  role: 'staff';
  canTeams: boolean;
  canRegister: boolean;
  canAuction: boolean;
  canSchedule: boolean;
  canScorer: boolean;
  active: boolean;
  createdBy: string;
}

export interface HomeSlide {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  sortOrder: number;
  isPublic: boolean;
}

export interface ArchivedPlayerMapping {
  playerId: string;
  name: string;
  jerseyNumber: number;
  role: PlayerRole;
  teamId: string;
  teamName: string;
  soldPoints: number;
}

export interface ArchivedMatchSummary {
  matchId: string;
  title: string;
  format: MatchFormat;
  date: string;
  scoreSummary: string;
  resultSummary: string;
  tossSummary: string;
}

export interface AuctionArchive {
  id: string;
  leagueName: string;
  monthYear?: string;
  format?: MatchFormat;
  archivedAtIso: string;
  archivedAtLabel: string;
  mappedPlayersCount: number;
  totalSpentPoints: number;
  mappings: ArchivedPlayerMapping[];
  matchSummaries?: ArchivedMatchSummary[];
}

export const FIELD_LIMITS = {
  NAME_MAX: 80,
  SHORT_MAX: 6,
  TAGLINE_MAX: 200,
  VENUE_MAX: 120,
  BIO_MAX: 500,
  QUOTE_MAX: 400,
  RESULT_MAX: 200,
  COMMENTARY_MAX: 240,
  SLIDE_TITLE_MAX: 80,
  SLIDE_SUBTITLE_MAX: 140,
  PHOTO_URL_MAX: 65000,
  RECENT_BALLS_MAX: 12,
  COMMENTARY_LOG_MAX: 12,
  RECENT_SCORES_MAX: 8,
} as const;
