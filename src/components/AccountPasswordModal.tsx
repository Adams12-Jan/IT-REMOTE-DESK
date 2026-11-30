import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import { setAccountPasswordApi } from '../lib/remoteDeskApi';
import { Button, Card, Input } from './ui/primitives';

interface AccountPasswordModalProps {
  open: boolean;
  onClose: () => void;
}

export function AccountPasswordModal({
  open,
  onClose,
}: AccountPasswordModalProps) {
  const { apiFetch, profile, refreshProfile } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrent(false);
      setShowNew(false);
      setError(null);
    }
  }, [open]);

  if (!open || !profile) return null;

  const hasPassword = Boolean(profile.hasPassword);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (hasPassword && !currentPassword) {
      setError('Enter your current corporate password.');
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await setAccountPasswordApi(apiFetch, {
        currentPassword: hasPassword ? currentPassword : undefined,
        newPassword,
      });
      await refreshProfile().catch(() => {});
      toast.success(
        hasPassword
          ? 'Corporate password updated.'
          : 'Corporate password enabled. You can now sign in with Email & Password.'
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update password.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="corporate-password-modal-title"
    >
      <Card className="w-full max-w-md p-6 relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 text-neutral-400 hover:text-neutral-700 cursor-pointer"
          aria-label="Close password settings"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="h-10 w-10 rounded-lg bg-[#D32027]/10 flex items-center justify-center shrink-0">
            <KeyRound className="h-5 w-5 text-[#D32027]" />
          </div>
          <div>
            <h2
              id="corporate-password-modal-title"
              className="font-display text-base font-bold text-neutral-900"
            >
              {hasPassword
                ? 'Update Corporate Password'
                : 'Set Corporate Password'}
            </h2>
            <p className="text-xs text-neutral-500 truncate max-w-[280px]">
              {profile.email}
            </p>
          </div>
        </div>

        <p className="text-xs text-neutral-600 mb-4 leading-relaxed">
          {hasPassword
            ? 'Change the password used to sign in to your Vetiva Virtual Remote Desk account via Email & Password.'
            : 'Enable a corporate password so you can sign in with Email & Password in addition to Google Sign-In.'}
        </p>

        {error && (
          <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-[#D32027]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {hasPassword && (
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Current Password
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-neutral-400 absolute left-3 top-3" />
                <Input
                  type={showCurrent ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="pl-9 pr-9"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((prev) => !prev)}
                  className="absolute right-3 top-3 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                  aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                >
                  {showCurrent ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">
              New Corporate Password
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-neutral-400 absolute left-3 top-3" />
              <Input
                type={showNew ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="pl-9 pr-9"
                autoComplete="new-password"
                required
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                className="absolute right-3 top-3 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                aria-label={showNew ? 'Hide new password' : 'Show new password'}
              >
                {showNew ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">
              Confirm New Password
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-neutral-400 absolute left-3 top-3" />
              <Input
                type={showNew ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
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
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={submitting}
            >
              {submitting
                ? 'Saving...'
                : hasPassword
                  ? 'Update Password'
                  : 'Save Password'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
