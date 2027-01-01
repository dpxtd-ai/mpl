import type { LiveScore, MatchFixture, Player, Team, TeamProfile } from '../types/cricket';

export const DEFAULT_TEAM_PROFILE: TeamProfile = {
  id: 'club',
  name: 'Mothawada Premier League',
  tagline:
    'Community Overarm and Underarm cricket league featuring player registration auctions, team points purses, live scoring, and scheduled fixtures.',
  founded: 2026,
  division: 'Overarm & Underarm League',
  homeGround: 'Mothawada',
  city: 'League Ground',
  captain: 'Committee',
  headCoach: 'Auction Desk',
  capacity: 4200,
  pitchType: 'Turf & Matting',
  seasonYear: 2026,
  wins: 0,
  losses: 0,
  draws: 0,
  netRunRate: '0.00',
  totalRuns: 0,
  totalWickets: 0,
  quote:
    'Register players with photos, run transparent point-based team auctions, and schedule Overarm and Underarm fixtures from one live hub.',
  quoteAuthor: 'League Organizers',
  isPublic: true,
};

export const DEFAULT_TEAMS: Team[] = [
   
];

// Clean start: no dummy players or dummy fixtures.
export const DEFAULT_PLAYERS: Player[] = [];
export const DEFAULT_MATCHES: MatchFixture[] = [];

export const DEFAULT_LIVE_SCORE: LiveScore = {
  id: 'current',
  matchTitle: 'No Live Match Scheduled',
  series: 'Mothawada Premier League',
  format: 'Overarm',
  venue: 'Mothawada',
  status: 'upcoming',
  statusNote: 'Schedule a match between any two teams and start live scoring from Manage League.',
  battingTeam: 'TBD',
  battingShort: 'TBD',
  bowlingTeam: 'TBD',
  bowlingShort: 'TBD',
  runs: 0,
  wickets: 0,
  legalBalls: 0,
  oversLimit: 6,
  target: 0,
  inningsNumber: 1,
  firstInningsSummary: '',
  strikerName: 'Striker',
  strikerRuns: 0,
  strikerBalls: 0,
  strikerFours: 0,
  strikerSixes: 0,
  nonStrikerName: 'Non-Striker',
  nonStrikerRuns: 0,
  nonStrikerBalls: 0,
  nonStrikerFours: 0,
  nonStrikerSixes: 0,
  bowlerName: 'Bowler',
  bowlerLegalBalls: 0,
  bowlerMaidens: 0,
  bowlerRuns: 0,
  bowlerWickets: 0,
  recentBalls: [],
  lastCommentary: 'Waiting for first scheduled Overarm or Underarm match to begin.',
  commentaryLog: [],
  isPublic: true,
};
