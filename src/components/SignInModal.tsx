import React, { useState } from 'react';
import { ExternalLink, Lock, Mail, User, Building2, X } from 'lucide-react';
import { toast } from 'sonner';
import firebaseConfig from '../../firebase-applet-config.json';
import { useAuth } from '../context/AuthContext';
import { getApiBaseUrl, setRuntimeApiBaseUrl } from '../lib/remoteDeskApi';
import { GoogleSignInButton } from './GoogleSignInButton';
import { Button, Card, Input } from './ui/primitives';

interface SignInModalProps {
  open: boolean;
  onClose: () => void;
}

export function SignInModal({ open, onClose }: SignInModalProps) {
  const {
    authError,
    signInWithGoogle,
    signInWithPassword,
    registerWithPassword,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [department, setDepartment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [backendUrlInput, setBackendUrlInput] = useState(() => getApiBaseUrl());
  const [testingBackend, setTestingBackend] = useState(false);

  if (!open) return null;

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setFormError(null);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setFormError('Enter a valid work email address.');
      return;
    }
    if (mode === 'register') {
      if (!displayName.trim()) {
        setFormError('Enter your full name.');
        return;
      }
      if (password.length < 8) {
        setFormError('Password must be at least 8 characters.');
        return;
      }
    } else if (!password) {
      setFormError('Enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const user =
        mode === 'register'
          ? await registerWithPassword({
              email: trimmedEmail,
              password,
              displayName: displayName.trim(),
              department: department.trim() || undefined,
            })
          : await signInWithPassword({
              email: trimmedEmail,
              password,
            });
      if (user) {
        setPassword('');
        onClose();
        toast.success(
          mode === 'register'
            ? `Account created. Welcome, ${user.displayName}`
            : `Signed in as ${user.displayName}`
        );
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Authentication failed.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setFormError(null);
    setGoogleBusy(true);
    try {
      const user = await signInWithGoogle();
      if (user) {
        onClose();
        toast.success(`Signed in as ${user.displayName}`);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google Sign-In was cancelled.';
      setFormError(msg);
      toast.error(msg);
    } finally {
      setGoogleBusy(false);
    }
  };

  const visibleError = formError || authError;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vetiva-signin-title"
    >
      <Card className="w-full max-w-md p-6 relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 text-neutral-400 hover:text-neutral-700 cursor-pointer"
          aria-label="Close sign in dialog"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <img
            src="/assets/aistudio/aee8f29a-8fc3-4160-b51e-cc82b16a854e_85c7cccb.png"
            alt="Vetiva Logo"
            referrerPolicy="no-referrer"
            className="h-10 w-10 object-contain"
          />
          <div>
            <h2
              id="vetiva-signin-title"
              className="font-display text-lg font-bold text-neutral-900"
            >
              Vetiva Corporate Sign In
            </h2>
            <p className="text-xs text-neutral-500">
              Vetiva Helpdesk Authentication
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 rounded-lg bg-neutral-100 p-1 mb-4">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Email Sign In
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Create Account
          </button>
        </div>

        {visibleError && (
          <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-3 py-2.5 text-xs text-[#D32027] space-y-2">
            <p>{visibleError}</p>
            {visibleError.includes('Authorized domains') && firebaseConfig.projectId && (
              <a
                href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold underline text-[#B81920] hover:text-[#D32027]"
              >
                <span>Open Firebase Authorized Domains ({firebaseConfig.projectId})</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {visibleError.includes('Backend API (/api) returned 404') && (
              <div className="pt-2 border-t border-red-200 space-y-1.5">
                <label className="block text-[11px] font-semibold text-neutral-800">
                  Connect External Backend URL (optional)
                </label>
                <div className="flex items-center gap-2">
                  <Input
                    type="url"
                    value={backendUrlInput}
                    onChange={(e) => setBackendUrlInput(e.target.value)}
                    placeholder="https://your-backend-service.run.app"
                    className="h-8 text-xs bg-white"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={testingBackend || !backendUrlInput.trim()}
                    className="h-8 shrink-0"
                    onClick={async () => {
                      setTestingBackend(true);
                      try {
                        const base = setRuntimeApiBaseUrl(backendUrlInput);
                        const res = await fetch(`${base}/api/health`, {
                          credentials: 'include',
                        });
                        if (!res.ok) {
                          throw new Error(`Health check returned HTTP ${res.status}`);
                        }
                        setFormError(null);
                        toast.success('Connected to backend server. You can sign in now.');
                      } catch (err) {
                        toast.error(
                          err instanceof Error
                            ? err.message
                            : 'Unable to reach backend /api/health.'
                        );
                      } finally {
                        setTestingBackend(false);
                      }
                    }}
                  >
                    {testingBackend ? 'Checking...' : 'Connect'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handlePasswordSubmit} className="space-y-3">
          {mode === 'register' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Full Name
                </label>
                <div className="relative">
                  <User className="h-4 w-4 text-neutral-400 absolute left-3 top-3" />
                  <Input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Ada Lovelace"
                    className="pl-9"
                    autoComplete="name"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Department
                </label>
                <div className="relative">
                  <Building2 className="h-4 w-4 text-neutral-400 absolute left-3 top-3" />
                  <Input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="IT Operations"
                    className="pl-9"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">
              Work Email
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 text-neutral-400 absolute left-3 top-3" />
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@vetiva.com"
                className="pl-9"
                autoComplete="email"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">
              Password
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-neutral-400 absolute left-3 top-3" />
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === 'register'
                    ? 'At least 8 characters'
                    : 'Enter your password'
                }
                className="pl-9"
                autoComplete={
                  mode === 'register' ? 'new-password' : 'current-password'
                }
                required
              />
            </div>
          </div>

          <Button
            type="submit"
            variant="primary"
            className="w-full"
            disabled={submitting || googleBusy}
          >
            {submitting
              ? mode === 'register'
                ? 'Creating Account...'
                : 'Signing In...'
              : mode === 'register'
                ? 'Create Account & Sign In'
                : 'Sign In with Email'}
          </Button>
        </form>

        <div className="relative my-4 flex items-center justify-center">
          <div className="border-t border-neutral-200 w-full" />
          <span className="bg-white px-3 text-[11px] uppercase tracking-wider text-neutral-400 font-medium">
            or
          </span>
          <div className="border-t border-neutral-200 w-full" />
        </div>

        <GoogleSignInButton
          onClick={handleGoogleSignIn}
          disabled={submitting || googleBusy}
          label={googleBusy ? 'Connecting to Google...' : 'Continue with Google'}
          className="w-full"
        />
      </Card>
    </div>
  );
}
