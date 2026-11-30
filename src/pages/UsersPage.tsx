import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import {
  adminSetCorporateUserPassword,
  createCorporateInvite,
  listCorporateDirectory,
  revokeCorporateInvite,
  updateCorporateUser,
} from '../lib/remoteDeskApi';
import { formatDateTime } from '../lib/utils';
import { UserInviteRecord, UserProfile, UserRole } from '../types/remoteDesk';
import { Button, Card, Input, Switch } from '../components/ui/primitives';

export function UsersPage() {
  const { apiFetch, profile, refreshProfile } = useAuth();
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [invitesList, setInvitesList] = useState<UserInviteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newDept, setNewDept] = useState('IT Support');
  const [newRole, setNewRole] = useState<UserRole>('technician');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [creating, setCreating] = useState(false);

  const [passwordTarget, setPasswordTarget] = useState<UserProfile | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listCorporateDirectory(apiFetch, search);
      setUsersList(res.users);
      setInvitesList(res.invites);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, search]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleRoleChange = async (target: UserProfile, roleSlug: UserRole) => {
    if (!profile) return;
    try {
      await updateCorporateUser(apiFetch, target.uid, { roleSlug });
      toast.success('User role updated.');
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update role.');
    }
  };

  const handleToggleActive = async (target: UserProfile, isActive: boolean) => {
    if (!profile) return;
    try {
      await updateCorporateUser(apiFetch, target.uid, { isActive });
      toast.success(isActive ? 'Account activated.' : 'Account deactivated.');
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !newEmail.trim() || !newName.trim()) return;
    if (newPassword && newPassword.length < 8) {
      toast.error('Initial password must be at least 8 characters.');
      return;
    }

    setCreating(true);
    try {
      const result = await createCorporateInvite(apiFetch, {
        email: newEmail.trim().toLowerCase(),
        displayName: newName.trim(),
        department: newDept.trim() || 'Vetiva Operations',
        roleSlug: newRole,
        password: newPassword || undefined,
      });

      if (result.provisionedWithPassword) {
        toast.success(
          'Corporate account created with password. User can sign in immediately with Email & Password.'
        );
      } else {
        toast.success(
          'Corporate user invite created. Assigned role will apply automatically on first Google Sign-In or self-registration.'
        );
      }

      setNewEmail('');
      setNewName('');
      setNewPassword('');
      setShowNewPassword(false);
      await loadUsers();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to register corporate account.'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    try {
      await revokeCorporateInvite(apiFetch, inviteId);
      toast.success('Pending invite revoked.');
      await loadUsers();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Unable to revoke invite.'
      );
    }
  };

  const openPasswordModal = (target: UserProfile) => {
    setPasswordTarget(target);
    setResetPassword('');
    setConfirmResetPassword('');
    setShowResetPassword(false);
    setResetError(null);
  };

  const handleSaveTargetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordTarget) return;
    setResetError(null);

    if (resetPassword.length < 8) {
      setResetError('Password must be at least 8 characters.');
      return;
    }
    if (resetPassword !== confirmResetPassword) {
      setResetError('Passwords do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      await adminSetCorporateUserPassword(
        apiFetch,
        passwordTarget.uid,
        resetPassword
      );
      if (passwordTarget.uid === profile?.uid) {
        await refreshProfile().catch(() => {});
      }
      toast.success(
        `Corporate password ${passwordTarget.hasPassword ? 'reset' : 'enabled'} for ${passwordTarget.displayName}.`
      );
      setPasswordTarget(null);
      await loadUsers();
    } catch (err) {
      setResetError(
        err instanceof Error ? err.message : 'Unable to update corporate password.'
      );
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-neutral-900">
          User & Role Management
        </h1>
        <p className="text-sm text-neutral-600">
          Provision IT Support Technicians, Administrators, and Vetiva employee access controls and corporate passwords.
        </p>
      </div>

      {/* Add / Pre-register Vetiva Staff Account */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="font-display text-sm font-bold text-neutral-900 flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-[#D32027]" />
            <span>Register Corporate Account</span>
          </h2>
          <span className="text-[11px] text-neutral-500">
            Leave password blank for Google SSO invite, or set a password for immediate Email &amp; Password login.
          </span>
        </div>

        <form
          onSubmit={handleCreateUser}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
        >
          <div>
            <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
              Full Name
            </label>
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Chidi Okafor"
              required
              className="h-9 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
              Corporate Email
            </label>
            <Input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="name@vetiva.com"
              required
              className="h-9 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
              Department
            </label>
            <Input
              value={newDept}
              onChange={(e) => setNewDept(e.target.value)}
              placeholder="IT Support"
              className="h-9 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
              Role
            </label>
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as UserRole)}
              className="w-full h-9 rounded-lg border border-neutral-300 bg-white px-2.5 text-xs text-neutral-900"
            >
              <option value="technician">IT Support Technician</option>
              <option value="employee">End User / Employee</option>
              <option value="admin">Administrator</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
              Password (Optional)
            </label>
            <div className="relative">
              <Input
                type={showNewPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 chars (optional)"
                autoComplete="new-password"
                className="h-9 text-xs pr-8"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                className="absolute right-2.5 top-2.5 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                aria-label={showNewPassword ? 'Hide password' : 'Show password'}
              >
                {showNewPassword ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={creating}
            className="h-9 whitespace-nowrap"
          >
            {creating
              ? 'Registering...'
              : newPassword
                ? 'Create Account'
                : 'Add Invite'}
          </Button>
        </form>
      </Card>

      {/* Pending Invites Card (if any) */}
      {invitesList.length > 0 && (
        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-neutral-200 flex items-center justify-between bg-neutral-50">
            <h2 className="font-display text-xs font-bold text-neutral-800 flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-amber-600" />
              <span>Pending Corporate Invites ({invitesList.length})</span>
            </h2>
            <span className="text-[11px] text-neutral-500">
              Automatically claimed upon verified Google Sign-In or Email &amp; Password registration
            </span>
          </div>
          <div className="divide-y divide-neutral-200">
            {invitesList.map((inv) => (
              <div
                key={inv.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-neutral-900">
                    {inv.displayName}
                  </div>
                  <div className="text-[11px] text-neutral-500">
                    {inv.email} · {inv.department}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="px-2 py-0.5 rounded bg-neutral-100 text-neutral-700 font-medium capitalize">
                    {inv.roleSlug}
                  </span>
                  <span className="font-mono text-[11px] text-neutral-400">
                    {formatDateTime(inv.createdAt)}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => handleRevokeInvite(inv.id)}
                    className="text-[#D32027] hover:text-[#B81920]"
                    title="Revoke invite"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Revoke</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Search & Directory Table */}
      <Card className="overflow-hidden">
        <div className="p-4 border-b border-neutral-200 flex items-center justify-between gap-4">
          <div className="relative w-full max-w-sm">
            <Search className="h-3.5 w-3.5 text-neutral-400 absolute left-3 top-3" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search corporate directory..."
              className="pl-8 h-9 text-xs"
            />
          </div>
          <span className="text-xs text-neutral-500 font-mono">
            {usersList.length} accounts
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
              <tr>
                <th className="py-3 px-4 font-semibold">User</th>
                <th className="py-3 px-4 font-semibold">Department</th>
                <th className="py-3 px-4 font-semibold">Role</th>
                <th className="py-3 px-4 font-semibold">Sign-In Method</th>
                <th className="py-3 px-4 font-semibold">Presence</th>
                <th className="py-3 px-4 font-semibold">Last Active</th>
                <th className="py-3 px-4 font-semibold text-right">Password</th>
                <th className="py-3 px-4 font-semibold text-right">Enabled</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-neutral-500">
                    Loading directory...
                  </td>
                </tr>
              ) : usersList.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-neutral-500">
                    No active user accounts matched your search.
                  </td>
                </tr>
              ) : (
                usersList.map((u) => (
                  <tr key={u.uid} className="hover:bg-neutral-50">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-neutral-900">
                        {u.displayName}
                      </div>
                      <div className="text-[11px] text-neutral-500">{u.email}</div>
                    </td>
                    <td className="py-3 px-4 text-neutral-700">{u.department}</td>
                    <td className="py-3 px-4">
                      <select
                        value={u.roleSlug}
                        disabled={u.uid === profile?.uid}
                        onChange={(e) =>
                          handleRoleChange(u, e.target.value as UserRole)
                        }
                        className="h-8 rounded-md border border-neutral-300 bg-white px-2 text-xs text-neutral-900 disabled:opacity-60"
                      >
                        <option value="admin">Administrator</option>
                        <option value="technician">IT Support Technician</option>
                        <option value="employee">End User / Employee</option>
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={
                          u.hasPassword
                            ? 'font-medium text-neutral-900'
                            : 'text-neutral-500'
                        }
                      >
                        {u.hasPassword ? 'Password & Google' : 'Google SSO only'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={
                          u.isOnline
                            ? 'text-[#15803D] font-medium'
                            : 'text-neutral-500'
                        }
                      >
                        {u.isOnline ? 'Online' : 'Offline'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-neutral-500">
                      {formatDateTime(u.lastSeenAt)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openPasswordModal(u)}
                        className="h-8 text-xs whitespace-nowrap"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>
                          {u.hasPassword ? 'Reset Password' : 'Set Password'}
                        </span>
                      </Button>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex justify-end">
                        <Switch
                          ariaLabel={`Toggle active state for ${u.displayName}`}
                          checked={u.isActive}
                          disabled={u.uid === profile?.uid}
                          onCheckedChange={(val) => handleToggleActive(u, val)}
                        />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Admin Set / Reset Corporate User Password Modal */}
      {passwordTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-reset-password-title"
        >
          <Card className="w-full max-w-md p-6 relative">
            <button
              type="button"
              onClick={() => setPasswordTarget(null)}
              className="absolute top-4 right-4 text-neutral-400 hover:text-neutral-700 cursor-pointer"
              aria-label="Close reset password modal"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="h-10 w-10 rounded-lg bg-[#D32027]/10 flex items-center justify-center shrink-0">
                <KeyRound className="h-5 w-5 text-[#D32027]" />
              </div>
              <div>
                <h2
                  id="admin-reset-password-title"
                  className="font-display text-base font-bold text-neutral-900"
                >
                  {passwordTarget.hasPassword
                    ? 'Reset Corporate Password'
                    : 'Set Corporate Password'}
                </h2>
                <p className="text-xs text-neutral-500">
                  {passwordTarget.displayName} · {passwordTarget.email}
                </p>
              </div>
            </div>

            {resetError && (
              <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-[#D32027]">
                {resetError}
              </div>
            )}

            <form onSubmit={handleSaveTargetPassword} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  New Corporate Password
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-neutral-400 absolute left-3 top-3" />
                  <Input
                    type={showResetPassword ? 'text' : 'password'}
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="pl-9 pr-9"
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPassword((prev) => !prev)}
                    className="absolute right-3 top-3 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                    aria-label={
                      showResetPassword ? 'Hide password' : 'Show password'
                    }
                  >
                    {showResetPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-neutral-400 absolute left-3 top-3" />
                  <Input
                    type={showResetPassword ? 'text' : 'password'}
                    value={confirmResetPassword}
                    onChange={(e) => setConfirmResetPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="pl-9"
                    autoComplete="new-password"
                    required
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPasswordTarget(null)}
                  disabled={savingPassword}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={savingPassword}
                >
                  {savingPassword
                    ? 'Saving...'
                    : passwordTarget.hasPassword
                      ? 'Reset Password'
                      : 'Set Password'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </main>
  );
}
