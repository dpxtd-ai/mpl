import { useState } from 'react';
import { ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import {
  createStaffUser,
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
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [perms, setPerms] = useState({
    canTeams: false,
    canRegister: true,
    canAuction: false,
    canSchedule: false,
    canScorer: false,
  });

  const handleCreateUser = async (e: React.FormEvent) => {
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
      const created = await createStaffUser({
        displayName,
        username,
        password,
        ...perms,
      });
      setDisplayName('');
      setUsername('');
      setPassword('');
      setPerms({
        canTeams: false,
        canRegister: true,
        canAuction: false,
        canSchedule: false,
        canScorer: false,
      });
      showNotice(
        'ok',
        `Created user "${created.username}". They can now sign in with their username and password.`
      );
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
      if (code === 'auth/operation-not-allowed') {
        showNotice(
          'err',
          'Enable "Email/Password" in Firebase Console → Authentication → Sign-in method before creating username/password users.'
        );
      } else if (code === 'auth/email-already-in-use') {
        showNotice('err', 'That username is already registered. Choose a different username.');
      } else if (code === 'auth/weak-password') {
        showNotice('err', 'Password must be at least 6 characters.');
      } else {
        showNotice('err', err instanceof Error ? err.message : 'Could not create user.');
      }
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
      showNotice('ok', `Updated access for ${target.username}.`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to update access.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteUser = async (target: AppUser) => {
    setBusy(true);
    try {
      await removeStaffUserAccess(target.uid);
      showNotice('ok', `Revoked all access for "${target.username}".`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not remove user.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="p-3.5 rounded-md bg-[#F6F8F6] border border-[#DCE3DE] flex items-start gap-2.5 text-xs text-[#4B5B54] leading-relaxed">
        <ShieldCheck className="w-4 h-4 text-[#124E36] shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          Create staff accounts with username &amp; password and pick which menus each user can manage.
          Make sure <strong className="text-[#141E1A]">Email/Password</strong> sign-in is enabled in
          Firebase Console → Authentication → Sign-in method.
        </p>
      </div>

      <form onSubmit={handleCreateUser} className="space-y-4 pb-6 border-b border-[#DCE3DE]">
        <p className="text-xs font-semibold text-[#141E1A]">Register new user &amp; assign menu access</p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
            autoComplete="off"
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, ''))}
            placeholder="Username (e.g. scorer1)"
            minLength={3}
            maxLength={32}
            className="px-3 py-2 text-sm font-mono border border-[#DCE3DE] rounded-md text-[#141E1A]"
          />
          <input
            required
            disabled={busy}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password (min 6 chars)"
            minLength={6}
            className="px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
          />
        </div>

        <div className="space-y-2">
          <p className="text-xs text-[#4B5B54] font-medium">Allowed menu options</p>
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
          Create User &amp; Grant Access
        </button>
      </form>

      <div className="space-y-3">
        <p className="text-xs font-semibold text-[#141E1A]">
          Registered staff accounts ({users.length})
        </p>

        {users.length === 0 ? (
          <p className="text-xs text-[#4B5B54] py-4 border-t border-[#DCE3DE]">
            No staff users added yet. Use the form above to grant menu access to scorers or volunteers.
          </p>
        ) : (
          <ul className="divide-y divide-[#DCE3DE] border-t border-b border-[#DCE3DE]">
            {users.map((u) => (
              <li key={u.uid} className="py-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#141E1A] truncate">
                      {u.displayName}{' '}
                      <span className="font-mono text-xs font-normal text-[#4B5B54]">
                        @{u.username}
                      </span>
                    </p>
                    <p className="text-[11px] text-[#4B5B54]">
                      Status:{' '}
                      <span className={u.active ? 'text-[#124E36] font-medium' : 'text-[#9E2A2B] font-medium'}>
                        {u.active ? 'Active' : 'Suspended'}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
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
                      aria-label={`Remove ${u.username}`}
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
