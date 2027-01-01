import { useState } from 'react';
import { Check, ChevronDown, Download, FileSpreadsheet, History, Pencil, Trash2, Upload, X } from 'lucide-react';
import {
  removeAuctionArchive,
  replacePlayersWithFreshExcel,
  updateAuctionArchiveLeagueName,
} from '../lib/cricketService';
import { downloadPlayerTemplate, parsePlayersExcelFile } from '../lib/excelAuctionService';
import type { AuctionArchive, Player, Team } from '../types/cricket';

interface ExcelImportHistoryTabProps {
  defaultLeagueName: string;
  teams: Team[];
  existingPlayers: Player[];
  archives: AuctionArchive[];
  busy: boolean;
  setBusy: (v: boolean) => void;
  showNotice: (type: 'ok' | 'err', text: string) => void;
}

export function ExcelImportHistoryTab({
  defaultLeagueName,
  teams,
  existingPlayers,
  archives,
  busy,
  setBusy,
  showNotice,
}: ExcelImportHistoryTabProps) {
  const [leagueLabel, setLeagueLabel] = useState(defaultLeagueName);
  const [fileName, setFileName] = useState('');
  const [parsedPlayers, setParsedPlayers] = useState<Player[]>([]);
  const [skippedRows, setSkippedRows] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [expandedArchiveId, setExpandedArchiveId] = useState<string | null>(null);
  const [editingArchiveId, setEditingArchiveId] = useState<string | null>(null);
  const [editingLeagueName, setEditingLeagueName] = useState('');

  const soldCount = existingPlayers.filter((p) => p.auctionStatus === 'sold' && p.teamId).length;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setConfirming(false);
    try {
      const result = await parsePlayersExcelFile(file);
      setFileName(file.name);
      setParsedPlayers(result.players);
      setSkippedRows(result.skipped);
      showNotice(
        'ok',
        `Loaded ${result.players.length} players from ${file.name}. Review the preview below and confirm replacement.`
      );
    } catch (err) {
      setFileName('');
      setParsedPlayers([]);
      setSkippedRows([]);
      showNotice('err', err instanceof Error ? err.message : 'Failed to read Excel file.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleConfirmReplace = async () => {
    if (parsedPlayers.length === 0) return;
    setBusy(true);
    try {
      const result = await replacePlayersWithFreshExcel(
        parsedPlayers,
        teams,
        leagueLabel.trim() || defaultLeagueName
      );
      setParsedPlayers([]);
      setSkippedRows([]);
      setFileName('');
      setConfirming(false);
      showNotice(
        'ok',
        result.archivedCount > 0
          ? `Saved ${result.archivedCount} previously mapped players to History, cleared ${result.deletedCount} old players, reset team points, and loaded ${result.insertedCount} fresh players.`
          : `Cleared ${result.deletedCount} old players, reset team points, and loaded ${result.insertedCount} fresh players.`
      );
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not import Excel data.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveArchiveName = async (archive: AuctionArchive) => {
    const trimmed = editingLeagueName.trim();
    if (!trimmed) {
      showNotice('err', 'League name cannot be empty.');
      return;
    }
    setBusy(true);
    try {
      await updateAuctionArchiveLeagueName(archive.id, trimmed);
      setEditingArchiveId(null);
      setEditingLeagueName('');
      showNotice('ok', `Updated archive label to "${trimmed}".`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not update archive label.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteArchive = async (archive: AuctionArchive) => {
    setBusy(true);
    try {
      await removeAuctionArchive(archive.id);
      if (editingArchiveId === archive.id) {
        setEditingArchiveId(null);
        setEditingLeagueName('');
      }
      showNotice('ok', `Deleted history record for "${archive.leagueName}".`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not delete history record.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Upload Section */}
      <div className="space-y-4 pb-6 border-b border-[#DCE3DE]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#141E1A] flex items-center gap-1.5">
              <FileSpreadsheet className="w-4 h-4 text-[#124E36]" aria-hidden="true" />
              Fresh Excel Player Upload
            </p>
            <p className="text-xs text-[#4B5B54]">
              Deletes previous active auction players, resets team points for a fresh auction, and saves any previously mapped players in date &amp; time-wise History below.
            </p>
          </div>
          <button
            type="button"
            onClick={downloadPlayerTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#CBD5CE] bg-white text-[#141E1A] rounded-md hover:bg-[#F6F8F6] cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Sample Template
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
          <label className="text-xs text-[#4B5B54] space-y-1">
            <span>League label for archiving previous mapped players</span>
            <input
              disabled={busy}
              value={leagueLabel}
              onChange={(e) => setLeagueLabel(e.target.value)}
              maxLength={100}
              placeholder="e.g. Mothawada Premier League — Season 1"
              className="w-full px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
            />
          </label>

          <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#141E1A] text-white rounded-md hover:bg-[#23322C] cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Choose Excel / CSV</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              disabled={busy}
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
          </label>
        </div>

        {skippedRows.length > 0 && (
          <div className="p-3 text-xs rounded-md border border-[#E6D5A8] bg-[#FFFBEB] text-[#78590C] space-y-1">
            <p className="font-semibold">Skipped {skippedRows.length} invalid row(s):</p>
            <p className="truncate">{skippedRows.slice(0, 3).join(' · ')}</p>
          </div>
        )}

        {parsedPlayers.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#4B5B54]">
              <span>
                Previewing <strong className="text-[#141E1A]">{parsedPlayers.length}</strong> fresh
                players from <strong className="font-mono text-[#141E1A]">{fileName}</strong>
              </span>
              {soldCount > 0 && (
                <span className="text-[#124E36] font-medium">
                  {soldCount} mapped player(s) will be archived first
                </span>
              )}
            </div>

            <div className="border border-[#DCE3DE] rounded-md overflow-x-auto max-h-64 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#FAFBF9] border-b border-[#DCE3DE] text-[#4B5B54] sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Name</th>
                    <th className="py-2 px-2">#</th>
                    <th className="py-2 px-2">Role</th>
                    <th className="py-2 px-3 text-right">Base Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1EE]">
                  {parsedPlayers.slice(0, 50).map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 px-3 font-medium text-[#141E1A]">{p.name}</td>
                      <td className="py-2 px-2 font-mono text-[#4B5B54]">{p.jerseyNumber}</td>
                      <td className="py-2 px-2 capitalize text-[#4B5B54]">{p.role}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[#141E1A]">
                        {p.basePoints.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {parsedPlayers.length > 50 && (
                <p className="p-2 text-[11px] text-center text-[#4B5B54] border-t border-[#EDF1EE]">
                  Showing first 50 of {parsedPlayers.length} players. All {parsedPlayers.length} will be imported.
                </p>
              )}
            </div>

            {!confirming ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirming(true)}
                  className="px-4 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-50 cursor-pointer"
                >
                  Replace Auction Data with {parsedPlayers.length} Players
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setParsedPlayers([]);
                    setSkippedRows([]);
                    setFileName('');
                  }}
                  className="px-3 py-2 text-xs font-medium border border-[#DCE3DE] rounded-md text-[#4B5B54] hover:text-[#141E1A] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div className="p-3.5 rounded-md border border-[#EFC6C6] bg-[#FDF2F2] flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[#9E2A2B]">
                  Confirm: archive <strong>{soldCount}</strong> mapped players, remove{' '}
                  <strong>{existingPlayers.length}</strong> current players, reset team purses, and upload{' '}
                  <strong>{parsedPlayers.length}</strong> fresh players?
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConfirmReplace()}
                    className="px-3.5 py-1.5 text-xs font-medium bg-[#9E2A2B] text-white rounded-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    Yes, Replace Now
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirming(false)}
                    className="px-3 py-1.5 text-xs font-medium border border-[#EFC6C6] bg-white text-[#9E2A2B] rounded-md cursor-pointer"
                  >
                    Back
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Previous Mapped Players History (Date & Time-wise) */}
      <div className="space-y-3">
        <p className="text-xs font-semibold text-[#141E1A] flex items-center gap-1.5">
          <History className="w-4 h-4 text-[#124E36]" aria-hidden="true" />
          Previously Mapped Auction History ({archives.length})
        </p>

        {archives.length === 0 ? (
          <p className="text-xs text-[#4B5B54] py-4 border-t border-[#DCE3DE]">
            No archived auctions yet. Whenever you upload fresh Excel data, any players already sold to teams are automatically saved here with league name, date, and time.
          </p>
        ) : (
          <div className="space-y-2.5">
            {archives.map((arch) => {
              const isExpanded = expandedArchiveId === arch.id;
              return (
                <div
                  key={arch.id}
                  className="border border-[#DCE3DE] rounded-lg bg-[#FAFBF9] overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-2 px-4 py-3">
                    {editingArchiveId === arch.id ? (
                      <div className="flex-1 flex items-center gap-2 min-w-0">
                        <input
                          value={editingLeagueName}
                          disabled={busy}
                          maxLength={100}
                          onChange={(e) => setEditingLeagueName(e.target.value)}
                          className="flex-1 min-w-0 px-2.5 py-1.5 text-sm border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSaveArchiveName(arch)}
                          aria-label="Save archive name"
                          className="p-1.5 text-[#124E36] hover:bg-[#EEF6F2] rounded-md cursor-pointer shrink-0"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setEditingArchiveId(null);
                            setEditingLeagueName('');
                          }}
                          aria-label="Cancel edit"
                          className="p-1.5 text-[#4B5B54] hover:bg-[#EDF1EE] rounded-md cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setExpandedArchiveId(isExpanded ? null : arch.id)}
                        className="flex-1 text-left flex items-center justify-between gap-3 cursor-pointer min-w-0"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#141E1A] truncate">
                            {arch.leagueName}
                          </p>
                          <p className="text-xs font-mono text-[#4B5B54]">
                            {arch.archivedAtLabel} · {arch.mappedPlayersCount} mapped ·{' '}
                            {arch.totalSpentPoints.toLocaleString()} pts spent
                          </p>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-[#4B5B54] shrink-0 transition-transform ${
                            isExpanded ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    )}
                    {editingArchiveId !== arch.id && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setEditingArchiveId(arch.id);
                          setEditingLeagueName(arch.leagueName);
                        }}
                        aria-label={`Edit archive ${arch.leagueName}`}
                        className="p-1.5 text-[#4B5B54] hover:text-[#124E36] cursor-pointer shrink-0"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteArchive(arch)}
                      aria-label={`Delete archive ${arch.leagueName}`}
                      className="p-1.5 text-[#4B5B54] hover:text-[#9E2A2B] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-[#DCE3DE] bg-white overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-[#FAFBF9] border-b border-[#EDF1EE] text-[#4B5B54]">
                          <tr>
                            <th className="py-2 px-4">Player</th>
                            <th className="py-2 px-2">Role</th>
                            <th className="py-2 px-3">Team</th>
                            <th className="py-2 px-4 text-right">Sold Pts</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EDF1EE]">
                          {arch.mappings.map((m) => (
                            <tr key={`${arch.id}-${m.playerId}`}>
                              <td className="py-2 px-4 font-medium text-[#141E1A]">
                                {m.name}{' '}
                                <span className="font-mono text-[#64756D]">#{m.jerseyNumber}</span>
                              </td>
                              <td className="py-2 px-2 capitalize text-[#4B5B54]">{m.role}</td>
                              <td className="py-2 px-3 font-medium text-[#124E36]">{m.teamName}</td>
                              <td className="py-2 px-4 text-right font-mono tabular-nums text-[#141E1A]">
                                {m.soldPoints.toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
