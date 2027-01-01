import * as XLSX from 'xlsx';
import { FIELD_LIMITS, type Player, type PlayerRole } from '../types/cricket';
import { normalizePhotoUrl, sanitizeId } from './cricketService';

export interface ParsedExcelResult {
  players: Player[];
  skipped: string[];
}

function normalizeHeader(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normalizeRole(raw: unknown): PlayerRole {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s.includes('keep') || s === 'wk' || s.includes('wicket')) return 'wicketkeeper';
  if (s.includes('all')) return 'all-rounder';
  if (s.includes('bowl')) return 'bowler';
  return 'batter';
}

function getField(row: Record<string, unknown>, aliases: string[]): unknown {
  for (const [k, v] of Object.entries(row)) {
    const norm = normalizeHeader(k);
    if (aliases.includes(norm) && v !== undefined && v !== null && String(v).trim() !== '') {
      return v;
    }
  }
  return undefined;
}

export function downloadPlayerTemplate(): void {
  const sampleRows = [
    {
      Name: 'Rohan Patil',
      'Jersey Number': 7,
      Role: 'All-Rounder',
      'Batting Style': 'Right-hand bat',
      'Bowling Style': 'Overarm medium',
      'Base Points': 500,
      'Photo URL': '',
      Bio: 'Sample player row — replace with your players',
    },
    {
      Name: 'Amit Sharma',
      'Jersey Number': 18,
      Role: 'Batter',
      'Batting Style': 'Right-hand bat',
      'Bowling Style': 'None',
      'Base Points': 400,
      'Photo URL': '',
      Bio: '',
    },
  ];
  const sheet = XLSX.utils.json_to_sheet(sampleRows);
  sheet['!cols'] = [
    { wch: 22 },
    { wch: 14 },
    { wch: 15 },
    { wch: 18 },
    { wch: 18 },
    { wch: 13 },
    { wch: 30 },
    { wch: 32 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'Players');
  XLSX.writeFile(wb, 'MPL-Players-Template.xlsx');
}

export async function parsePlayersExcelFile(file: File): Promise<ParsedExcelResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('The uploaded file has no worksheets.');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (rawRows.length === 0) {
    throw new Error('The uploaded file is empty. Add player rows and try again.');
  }

  const players: Player[] = [];
  const skipped: string[] = [];
  const usedIds = new Set<string>();
  const stamp = Date.now().toString().slice(-5);

  rawRows.forEach((row, idx) => {
    const rowNum = idx + 2;
    const rawName = getField(row, ['name', 'playername', 'fullname', 'player']);
    const name = String(rawName ?? '').trim().slice(0, FIELD_LIMITS.NAME_MAX);
    if (name.length < 2) {
      skipped.push(`Row ${rowNum}: missing valid player name`);
      return;
    }

    const rawJersey = getField(row, ['jerseynumber', 'jersey', 'jerseyno', 'no', 'number', 'shirtno']);
    const jerseyParsed = Math.round(Number(rawJersey));
    const jerseyNumber = Number.isFinite(jerseyParsed)
      ? Math.max(0, Math.min(99, jerseyParsed))
      : 0;

    const rawRole = getField(row, ['role', 'playerrole', 'type', 'category']);
    const role = normalizeRole(rawRole);

    const battingStyle = String(
      getField(row, ['battingstyle', 'batting', 'batstyle', 'bat']) ?? 'Right-hand bat'
    )
      .trim()
      .slice(0, 60);

    const bowlingStyle = String(
      getField(row, ['bowlingstyle', 'bowling', 'bowlstyle', 'bowl', 'format']) ?? 'Overarm'
    )
      .trim()
      .slice(0, 60);

    const rawBase = getField(row, ['basepoints', 'base', 'baseprice', 'points', 'minbid']);
    const baseParsed = Math.round(Number(String(rawBase ?? '500').replace(/[^0-9.-]/g, '')));
    const basePoints = Number.isFinite(baseParsed)
      ? Math.max(0, Math.min(10000000, baseParsed))
      : 500;

    const rawPhoto = String(getField(row, ['photourl', 'photo', 'imageurl', 'image', 'pic']) ?? '').trim();
    const photoUrl = normalizePhotoUrl(rawPhoto).slice(0, FIELD_LIMITS.PHOTO_URL_MAX);

    const bio = String(getField(row, ['bio', 'notes', 'note', 'description', 'about']) ?? '')
      .trim()
      .slice(0, FIELD_LIMITS.BIO_MAX);

    let id = sanitizeId(`xl-${name}-${rowNum}-${stamp}`);
    while (usedIds.has(id)) {
      id = sanitizeId(`${id}-${Math.floor(Math.random() * 90 + 10)}`);
    }
    usedIds.add(id);

    players.push({
      id,
      name,
      jerseyNumber,
      role,
      battingStyle: battingStyle || 'Right-hand bat',
      bowlingStyle: bowlingStyle || 'None',
      photoUrl,
      basePoints,
      soldPoints: 0,
      auctionStatus: 'unsold',
      teamId: '',
      teamName: '',
      matches: 0,
      innings: 0,
      runs: 0,
      highScore: '0',
      battingAvg: 0,
      strikeRate: 0,
      fifties: 0,
      hundreds: 0,
      wickets: 0,
      bowlingAvg: 0,
      economy: 0,
      bestBowling: '-',
      catches: 0,
      isCaptain: false,
      recentScores: [],
      bio,
      inCurrentAuction: true,
      rank: 0,
      leagueStats: [],
      isPublic: true,
    });
  });

  if (players.length === 0) {
    throw new Error('No valid player rows found. Check that your Excel file has a "Name" column.');
  }

  return { players, skipped };
}
