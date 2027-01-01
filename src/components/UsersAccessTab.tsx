import { useState } from 'react';
import { Check, Pencil, Trash2, UserPlus, X } from 'lucide-react';
import {
  addGoogleUserAccess,
  removeStaffUserAccess,
  updateStaffPermissions,
} from '../lib/userAccessService';
import type { AppUser } from '../types/cricket';

interface UsersAccessTabProps {
  users: AppUser[];
  busy: boolean;
  setBusy: (v: boolean) => void;
  showNotice: (type: 'ok' | 'err', text: string) => void;
}

const PERM_OPTIONS: Array<{
  key: 'canTeams' | 'canRegister' | 'canAuction' | 'canSchedule' | 'canScorer';
  label: string;
}> = [
  { key: 'canTeams', label: 'Teams' },
  { key: 'canRegister', label: 'Register Player' },
  { key: 'canAuction', label: 'Auction' },
  { key: 'canSchedule', label: 'Schedule' },
  { key: 'canScorer', label: 'Live Score' },
];

export function UsersAccessTab({ users, busy, setBusy, showNotice }: UsersAccessTabProps) {
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [perms, setPerms] = useState({
    canTeams: false,
    canRegister: true,
    canAuction: false,
    canSchedule: false,
    canScorer: false,
  });
  const [editingEmail, setEditingEmail] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !perms.canTeams &&
      !perms.canRegister &&
      !perms.canAuction &&
      !perms.canSchedule &&
      !perms.canScorer
    ) {
      showNotice('err', 'Select at least one menu access option for this user.');
      return;
    }

    setBusy(true);
    try {
      const created = await addGoogleUserAccess({
        displayName,
        email,
        ...perms,
      });
      setDisplayName('');
      setEmail('');
      setPerms({
        canTeams: false,
        canRegister: true,
        canAuction: false,
        canSchedule: false,
        canScorer: false,
      });
      showNotice(
        'ok',
        `Authorized "${created.email}". They can now sign in with Google to access the assigned menus.`
      );
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not authorize user email.');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePerm = async (
    target: AppUser,
    key: 'canTeams' | 'canRegister' | 'canAuction' | 'canSchedule' | 'canScorer' | 'active'
  ) => {
    setBusy(true);
    try {
      await updateStaffPermissions(target, { [key]: !target[key] });
      showNotice('ok', `Updated access for ${target.email}.`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to update access.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveName = async (target: AppUser) => {
    const clean = editingName.trim();
    if (!clean) {
      showNotice('err', 'Name cannot be empty.');
      return;
    }
    setBusy(true);
    try {
      await updateStaffPermissions(target, { displayName: clean });
      setEditingEmail(null);
      setEditingName('');
      showNotice('ok', `Updated name for ${target.email}.`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to update name.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteUser = async (target: AppUser) => {
    setBusy(true);
    try {
      await removeStaffUserAccess(target.email);
      if (editingEmail === target.email) {
        setEditingEmail(null);
        setEditingName('');
      }
      showNotice('ok', `Removed access for "${target.email}".`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not remove user.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleAddUser} className="space-y-4 pb-6 border-b border-[#DCE3DE]">
        <p className="text-xs font-semibold text-[#141E1A]">
          Authorize Google user email &amp; assign menu access
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            required
            disabled={busy}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Full name"
            className="px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
          />
          <input
            required
            disabled={busy}
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Google email (e.g. name@gmail.com)"
            className="px-3 py-2 text-sm font-mono border border-[#DCE3DE] rounded-md text-[#141E1A]"
          />
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-xs text-[#4B5B54] font-medium">Allowed menu options</p>
            <p className="text-[11px] text-[#64756D]">
              Granted users can create data only. Edit &amp; delete are reserved for Admin.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {PERM_OPTIONS.map((opt) => (
              <label
                key={opt.key}
                className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-md border cursor-pointer transition-colors ${
                  perms[opt.key]
                    ? 'bg-[#EEF6F2] border-[#124E36] text-[#124E36]'
                    : 'bg-white border-[#DCE3DE] text-[#4B5B54] hover:border-[#B6C5BC]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={perms[opt.key]}
                  disabled={busy}
                  onChange={(e) => setPerms((prev) => ({ ...prev, [opt.key]: e.target.checked }))}
                  className="accent-[#124E36]"
                />
                {opt.label}
              </label>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-50 cursor-pointer"
        >
          <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
          Add User &amp; Grant Access
        </button>
      </form>

      <div className="space-y-3">
        <p className="text-xs font-semibold text-[#141E1A]">
          Authorized Google accounts ({users.length})
        </p>

        {users.length === 0 ? (
          <p className="text-xs text-[#4B5B54] py-4 border-t border-[#DCE3DE]">
            No additional Google users authorized yet. Add an email above to grant verified menu access.
          </p>
        ) : (
          <ul className="divide-y divide-[#DCE3DE] border-t border-b border-[#DCE3DE]">
            {users.map((u) => (
              <li key={u.email} className="py-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    {editingEmail === u.email ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          value={editingName}
                          disabled={busy}
                          maxLength={80}
                          onChange={(e) => setEditingName(e.target.value)}
                          className="flex-1 min-w-0 px-2.5 py-1 text-sm border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSaveName(u)}
                          aria-label="Save name"
                          className="p-1 text-[#124E36] hover:bg-[#EEF6F2] rounded-md cursor-pointer"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setEditingEmail(null);
                            setEditingName('');
                          }}
                          aria-label="Cancel edit"
                          className="p-1 text-[#4B5B54] hover:bg-[#EDF1EE] rounded-md cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <p className="text-sm font-semibold text-[#141E1A] truncate">
                        {u.displayName}
                      </p>
                    )}
                    <p className="font-mono text-xs text-[#4B5B54] truncate">{u.email}</p>
                    <p className="text-[11px] text-[#4B5B54]">
                      Status:{' '}
                      <span className={u.active ? 'text-[#124E36] font-medium' : 'text-[#9E2A2B] font-medium'}>
                        {u.active ? 'Active' : 'Suspended'}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {editingEmail !== u.email && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setEditingEmail(u.email);
                          setEditingName(u.displayName);
                        }}
                        aria-label={`Edit ${u.email}`}
                        className="p-1.5 text-[#4B5B54] hover:text-[#124E36] cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleTogglePerm(u, 'active')}
                      className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-[#DCE3DE] bg-white text-[#141E1A] hover:bg-[#F1F4F2] cursor-pointer"
                    >
                      {u.active ? 'Suspend' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteUser(u)}
                      aria-label={`Remove ${u.email}`}
                      className="p-1.5 text-[#4B5B54] hover:text-[#9E2A2B] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {PERM_OPTIONS.map((opt) => {
                    const enabled = u[opt.key];
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        disabled={busy}
                        onClick={() => void handleTogglePerm(u, opt.key)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-sm border transition-colors cursor-pointer ${
                          enabled
                            ? 'bg-[#124E36] border-[#124E36] text-white'
                            : 'bg-white border-[#DCE3DE] text-[#4B5B54] hover:bg-[#F1F4F2]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
