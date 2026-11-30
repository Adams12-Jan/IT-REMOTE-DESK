import React, { useEffect, useState } from 'react';
import { Mail, Send, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import { saveGmailDraft, sendGmailMessage } from '../lib/gmailApi';
import { formatSessionCode } from '../lib/utils';
import { RemoteSession } from '../types/remoteDesk';
import {
  GmailConfirmDialog,
  GmailConfirmRequest,
} from './GmailConfirmDialog';
import { GoogleSignInButton } from './GoogleSignInButton';
import { Button, Card, Input } from './ui/primitives';

interface SendSessionInviteModalProps {
  open: boolean;
  session: RemoteSession;
  accessToken: string | null;
  onClose: () => void;
}

export function SendSessionInviteModal({
  open,
  session,
  accessToken,
  onClose,
}: SendSessionInviteModalProps) {
  const { gmailAccessToken, connectGmail, clearGmailToken, profile } = useAuth();
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmReq, setConfirmReq] = useState<GmailConfirmRequest | null>(null);

  useEffect(() => {
    if (!open) return;
    const formattedCode = formatSessionCode(session.sessionCode);
    const appUrl =
      typeof window !== 'undefined' ? window.location.origin : '';
    setSubject(
      `Vetiva Remote Support Invite · Session ${formattedCode}`
    );
    setBody(
      [
        `Hello IT Support,`,
        ``,
        `${profile?.displayName || 'A Vetiva employee'} is requesting remote workstation assistance on Vetiva Virtual Remote Desk.`,
        ``,
        `Topic: ${session.issueSummary}`,
        `Session ID: ${formattedCode}`,
        `Single-Use Access Code: ${accessToken || '(See host console)'}`,
        appUrl ? `Remote Desk URL: ${appUrl}` : '',
        ``,
        `This session requires explicit host approval once you enter the credentials above.`,
      ]
        .filter(Boolean)
        .join('\n')
    );
  }, [accessToken, open, profile?.displayName, session.issueSummary, session.sessionCode]);

  if (!open) return null;

  const handleConnect = async () => {
    setConnecting(true);
    try {
      await connectGmail();
      toast.success('Gmail connected for this session.');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Unable to connect Gmail.'
      );
    } finally {
      setConnecting(false);
    }
  };

  const requestSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipient.trim()) {
      toast.error('Enter the IT Support technician email address.');
      return;
    }
    setConfirmReq({
      title: 'Send Support Invite via Gmail?',
      description:
        'This will send an email containing your Session ID and single-use access code from your Gmail account.',
      details: [
        { label: 'Recipient', value: recipient.trim() },
        { label: 'Subject', value: subject.trim() },
      ],
      confirmLabel: 'Confirm & Send Email',
      variant: 'primary',
      onConfirm: async () => {
        if (!gmailAccessToken) return;
        await sendGmailMessage(gmailAccessToken, {
          to: recipient.trim(),
          subject: subject.trim(),
          body,
        });
        toast.success(`Support invite sent to ${recipient.trim()}.`);
        onClose();
      },
    });
  };

  const requestDraft = () => {
    if (!recipient.trim()) {
      toast.error('Enter a recipient email address before saving a draft.');
      return;
    }
    setConfirmReq({
      title: 'Save Invite as Gmail Draft?',
      description:
        'This will create a new draft message in your Gmail account without sending it.',
      details: [
        { label: 'Recipient', value: recipient.trim() },
        { label: 'Subject', value: subject.trim() },
      ],
      confirmLabel: 'Save Draft',
      variant: 'dark',
      onConfirm: async () => {
        if (!gmailAccessToken) return;
        await saveGmailDraft(gmailAccessToken, {
          to: recipient.trim(),
          subject: subject.trim(),
          body,
        });
        toast.success('Support invite saved to Gmail Drafts.');
        onClose();
      },
    });
  };

  const runConfirmedAction = async () => {
    if (!confirmReq) return;
    setBusy(true);
    try {
      await confirmReq.onConfirm();
      setConfirmReq(null);
    } catch (err) {
      if (err instanceof Error && err.message === 'GMAIL_AUTH_EXPIRED') {
        clearGmailToken();
        toast.error('Gmail authorization expired. Please sign in with Google again.');
      } else {
        toast.error(err instanceof Error ? err.message : 'Gmail operation failed.');
      }
      setConfirmReq(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="send-invite-gmail-title"
      >
        <Card className="w-full max-w-lg p-6 relative space-y-4">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 text-neutral-400 hover:text-neutral-700 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#D32027]/10 text-[#D32027] flex items-center justify-center">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="send-invite-gmail-title"
                className="font-display text-base font-bold text-neutral-900"
              >
                Send Session Invite via Gmail
              </h2>
              <p className="text-xs text-neutral-500">
                Email your Session ID and single-use code directly to IT Support
              </p>
            </div>
          </div>

          {!gmailAccessToken ? (
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-5 text-center space-y-3">
              <p className="text-xs text-neutral-600 leading-relaxed">
                Authorize Gmail access with your Google account to send or draft remote support invitations directly from Vetiva Virtual Remote Desk.
              </p>
              <GoogleSignInButton
                onClick={handleConnect}
                disabled={connecting}
                label={connecting ? 'Connecting Gmail...' : 'Sign in with Google'}
                className="w-full"
              />
            </div>
          ) : (
            <form onSubmit={requestSend} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Support Technician Email
                </label>
                <Input
                  type="email"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  placeholder="support@vetiva.com"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Subject
                </label>
                <Input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Message
                </label>
                <textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={7}
                  className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#D32027]/30"
                  required
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={requestDraft}
                >
                  Save Draft
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  <Send className="h-3.5 w-3.5" />
                  <span>Send Invite</span>
                </Button>
              </div>
            </form>
          )}
        </Card>
      </div>

      <GmailConfirmDialog
        request={confirmReq}
        busy={busy}
        onCancel={() => setConfirmReq(null)}
        onConfirm={runConfirmedAction}
      />
    </>
  );
}
