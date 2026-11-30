import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Inbox,
  Mail,
  MailOpen,
  PenSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import {
  GmailMessageSummary,
  listGmailMessages,
  modifyGmailMessageLabels,
  saveGmailDraft,
  sendGmailMessage,
  trashGmailMessage,
} from '../lib/gmailApi';
import { formatSessionCode } from '../lib/utils';
import { RemoteSession } from '../types/remoteDesk';
import {
  GmailConfirmDialog,
  GmailConfirmRequest,
} from '../components/GmailConfirmDialog';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { Button, Card, Input } from '../components/ui/primitives';

type MailFolder = 'INBOX' | 'SENT' | 'STARRED' | 'TRASH';

interface GmailPageProps {
  activeSession: RemoteSession | null;
  accessToken: string | null;
}

export function GmailPage({ activeSession, accessToken }: GmailPageProps) {
  const { gmailAccessToken, connectGmail, clearGmailToken, profile } = useAuth();
  const [folder, setFolder] = useState<MailFolder>('INBOX');
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [selected, setSelected] = useState<GmailMessageSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [connecting, setConnecting] = useState(false);

  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeThreadId, setComposeThreadId] = useState<string | undefined>(
    undefined
  );

  const [confirmReq, setConfirmReq] = useState<GmailConfirmRequest | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadMessages = useCallback(async () => {
    if (!gmailAccessToken) return;
    setLoading(true);
    try {
      const items = await listGmailMessages(gmailAccessToken, {
        labelId: folder,
        q: activeQuery,
        maxResults: 20,
      });
      setMessages(items);
      setSelected((prev) => {
        if (!items.length) return null;
        if (prev) {
          const match = items.find((m) => m.id === prev.id);
          if (match) return match;
        }
        return items[0];
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'GMAIL_AUTH_EXPIRED') {
        clearGmailToken();
        toast.error('Gmail session expired. Please sign in with Google again.');
      } else {
        toast.error(
          err instanceof Error ? err.message : 'Failed to load Gmail messages.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [activeQuery, clearGmailToken, folder, gmailAccessToken]);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  const handleConnect = async () => {
    setConnecting(true);
    try {
      await connectGmail();
      toast.success('Gmail mailbox connected.');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Google Sign-In was cancelled.'
      );
    } finally {
      setConnecting(false);
    }
  };

  const openNewCompose = () => {
    setComposeTo('');
    setComposeSubject('');
    setComposeBody('');
    setComposeThreadId(undefined);
    setComposeOpen(true);
  };

  const openReply = (msg: GmailMessageSummary) => {
    const emailMatch = msg.from.match(/<([^>]+)>/);
    const replyTo = emailMatch ? emailMatch[1] : msg.from;
    setComposeTo(replyTo);
    setComposeSubject(
      msg.subject.toLowerCase().startsWith('re:')
        ? msg.subject
        : `Re: ${msg.subject}`
    );
    setComposeBody(`\n\n--- On ${msg.date || 'earlier'}, ${msg.from} wrote ---\n${msg.bodyText.slice(0, 1200)}`);
    setComposeThreadId(msg.threadId);
    setComposeOpen(true);
  };

  const insertActiveSessionCredentials = () => {
    if (!activeSession) return;
    const formattedCode = formatSessionCode(activeSession.sessionCode);
    const appUrl =
      typeof window !== 'undefined' ? window.location.origin : '';
    const snippet = [
      `--- Vetiva Remote Support Session ---`,
      `Topic: ${activeSession.issueSummary}`,
      `Session ID: ${formattedCode}`,
      `Single-Use Access Code: ${accessToken || '(See host console)'}`,
      appUrl ? `URL: ${appUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    setComposeBody((prev) => (prev ? `${prev}\n\n${snippet}` : snippet));
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveQuery(searchInput.trim());
  };

  const runConfirmed = async () => {
    if (!confirmReq) return;
    setConfirmBusy(true);
    try {
      await confirmReq.onConfirm();
      setConfirmReq(null);
    } catch (err) {
      if (err instanceof Error && err.message === 'GMAIL_AUTH_EXPIRED') {
        clearGmailToken();
        toast.error('Gmail authorization expired. Please sign in again.');
      } else {
        toast.error(err instanceof Error ? err.message : 'Gmail action failed.');
      }
      setConfirmReq(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const requestToggleRead = (msg: GmailMessageSummary) => {
    const markingRead = msg.isUnread;
    setConfirmReq({
      title: markingRead ? 'Mark Email as Read?' : 'Mark Email as Unread?',
      description: `Update the read status for "${msg.subject}" in your Gmail mailbox.`,
      details: [{ label: 'From', value: msg.from }],
      confirmLabel: markingRead ? 'Mark as Read' : 'Mark as Unread',
      variant: 'dark',
      onConfirm: async () => {
        if (!gmailAccessToken) return;
        await modifyGmailMessageLabels(
          gmailAccessToken,
          msg.id,
          markingRead ? [] : ['UNREAD'],
          markingRead ? ['UNREAD'] : []
        );
        toast.success(
          markingRead ? 'Message marked as read.' : 'Message marked as unread.'
        );
        await loadMessages();
      },
    });
  };

  const requestToggleStar = (msg: GmailMessageSummary) => {
    const addingStar = !msg.isStarred;
    setConfirmReq({
      title: addingStar ? 'Star Email?' : 'Remove Star from Email?',
      description: `Update the Starred label for "${msg.subject}" in your Gmail mailbox.`,
      details: [{ label: 'From', value: msg.from }],
      confirmLabel: addingStar ? 'Add Star' : 'Remove Star',
      variant: 'dark',
      onConfirm: async () => {
        if (!gmailAccessToken) return;
        await modifyGmailMessageLabels(
          gmailAccessToken,
          msg.id,
          addingStar ? ['STARRED'] : [],
          addingStar ? [] : ['STARRED']
        );
        toast.success(addingStar ? 'Message starred.' : 'Star removed.');
        await loadMessages();
      },
    });
  };

  const requestArchive = (msg: GmailMessageSummary) => {
    setConfirmReq({
      title: 'Archive Email?',
      description:
        'This will remove the message from your Gmail Inbox while keeping it in All Mail.',
      details: [
        { label: 'Subject', value: msg.subject },
        { label: 'From', value: msg.from },
      ],
      confirmLabel: 'Archive Email',
      variant: 'dark',
      onConfirm: async () => {
        if (!gmailAccessToken) return;
        await modifyGmailMessageLabels(gmailAccessToken, msg.id, [], ['INBOX']);
        toast.success('Message archived.');
        await loadMessages();
      },
    });
  };

  const requestTrash = (msg: GmailMessageSummary) => {
    setConfirmReq({
      title: 'Move Email to Trash?',
      description:
        'This will move the selected email message to your Gmail Trash folder.',
      details: [
        { label: 'Subject', value: msg.subject },
        { label: 'From', value: msg.from },
      ],
      confirmLabel: 'Move to Trash',
      variant: 'primary',
      onConfirm: async () => {
        if (!gmailAccessToken) return;
        await trashGmailMessage(gmailAccessToken, msg.id);
        toast.success('Message moved to Trash.');
        await loadMessages();
      },
    });
  };

  const requestSendCompose = (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeTo.trim()) {
      toast.error('Please enter a recipient email address.');
      return;
    }
    setConfirmReq({
      title: 'Send Email via Gmail?',
      description: `Send this email directly from ${profile?.email || 'your Gmail account'}.`,
      details: [
        { label: 'To', value: composeTo.trim() },
        { label: 'Subject', value: composeSubject.trim() || '(No subject)' },
      ],
      confirmLabel: 'Confirm & Send',
      variant: 'primary',
      onConfirm: async () => {
        if (!gmailAccessToken) return;
        await sendGmailMessage(gmailAccessToken, {
          to: composeTo.trim(),
          subject: composeSubject.trim() || '(No subject)',
          body: composeBody,
          threadId: composeThreadId,
        });
        toast.success(`Email sent to ${composeTo.trim()}.`);
        setComposeOpen(false);
        await loadMessages();
      },
    });
  };

  const requestSaveDraft = () => {
    if (!composeTo.trim()) {
      toast.error('Enter a recipient email address before saving a draft.');
      return;
    }
    setConfirmReq({
      title: 'Save Message as Gmail Draft?',
      description:
        'Create a draft in your Gmail account with this recipient, subject, and message body.',
      details: [
        { label: 'To', value: composeTo.trim() },
        { label: 'Subject', value: composeSubject.trim() || '(No subject)' },
      ],
      confirmLabel: 'Save Draft',
      variant: 'dark',
      onConfirm: async () => {
        if (!gmailAccessToken) return;
        await saveGmailDraft(gmailAccessToken, {
          to: composeTo.trim(),
          subject: composeSubject.trim() || '(No subject)',
          body: composeBody,
        });
        toast.success('Saved to Gmail Drafts.');
        setComposeOpen(false);
      },
    });
  };

  if (!gmailAccessToken) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <Card className="p-8 text-center space-y-5">
          <div className="h-12 w-12 rounded-xl bg-[#D32027]/10 text-[#D32027] flex items-center justify-center mx-auto">
            <Mail className="h-6 w-6" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-bold text-neutral-900">
              Connect Gmail Support Mail
            </h1>
            <p className="text-sm text-neutral-600 max-w-lg mx-auto leading-relaxed">
              Sign in with Google to read incoming IT support tickets, reply to employees, and email remote session invitations directly from Vetiva Virtual Remote Desk. Tokens remain strictly in memory for this session.
            </p>
          </div>
          <div className="flex justify-center pt-1">
            <GoogleSignInButton
              onClick={handleConnect}
              disabled={connecting}
              label={connecting ? 'Authorizing Gmail...' : 'Sign in with Google'}
            />
          </div>
        </Card>
      </main>
    );
  }

  const folders: Array<{ id: MailFolder; label: string; icon: React.ReactNode }> = [
    { id: 'INBOX', label: 'Inbox', icon: <Inbox className="h-4 w-4" /> },
    { id: 'SENT', label: 'Sent', icon: <Send className="h-4 w-4" /> },
    { id: 'STARRED', label: 'Starred', icon: <Star className="h-4 w-4" /> },
    { id: 'TRASH', label: 'Trash', icon: <Trash2 className="h-4 w-4" /> },
  ];

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-5">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-neutral-900">
            Support Mail (Gmail)
          </h1>
          <p className="text-sm text-neutral-600">
            Manage support tickets and send Vetiva Remote Desk invites via Gmail.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadMessages()}
            disabled={loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={openNewCompose}
          >
            <PenSquare className="h-3.5 w-3.5" />
            <span>Compose Email</span>
          </Button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Sidebar: Folders + Search + Message List */}
        <Card className="lg:col-span-5 overflow-hidden">
          <div className="p-3 border-b border-neutral-200 bg-neutral-50 flex flex-wrap gap-1.5">
            {folders.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFolder(f.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  folder === f.id
                    ? 'bg-neutral-900 text-white'
                    : 'text-neutral-700 hover:bg-neutral-200/70'
                }`}
              >
                {f.icon}
                <span>{f.label}</span>
              </button>
            ))}
          </div>

          <form
            onSubmit={handleSearchSubmit}
            className="p-3 border-b border-neutral-200 flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="h-3.5 w-3.5 text-neutral-400 absolute left-3 top-2.5" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search Gmail (e.g. from:support or subject)..."
                className="pl-8 h-8 text-xs"
              />
            </div>
            <Button type="submit" variant="outline" size="sm" className="h-8">
              Search
            </Button>
          </form>

          <div className="divide-y divide-neutral-200 max-h-[560px] overflow-y-auto">
            {loading && messages.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-500">
                Loading Gmail messages...
              </div>
            ) : messages.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-500">
                No messages matched in {folder.toLowerCase()}.
              </div>
            ) : (
              messages.map((msg) => {
                const isSelected = selected?.id === msg.id;
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => setSelected(msg)}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#D32027]/5 border-l-2 border-l-[#D32027]' : 'hover:bg-neutral-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span
                        className={`text-xs truncate ${
                          msg.isUnread
                            ? 'font-bold text-neutral-900'
                            : 'font-medium text-neutral-700'
                        }`}
                      >
                        {msg.from}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {msg.isStarred && (
                          <Star className="h-3 w-3 text-amber-500 fill-amber-500" />
                        )}
                        {msg.isUnread && (
                          <span className="h-2 w-2 rounded-full bg-[#D32027]" />
                        )}
                      </div>
                    </div>
                    <div
                      className={`text-xs truncate ${
                        msg.isUnread
                          ? 'font-semibold text-neutral-900'
                          : 'text-neutral-800'
                      }`}
                    >
                      {msg.subject}
                    </div>
                    <div className="text-[11px] text-neutral-500 truncate mt-0.5">
                      {msg.snippet}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </Card>

        {/* Right Reader Pane */}
        <Card className="lg:col-span-7 p-6 min-h-[420px]">
          {!selected ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-20 text-neutral-500">
              <MailOpen className="h-8 w-8 mb-2 opacity-50" />
              <p className="text-sm font-medium text-neutral-700">
                Select a message to read
              </p>
              <p className="text-xs mt-1">
                Or compose a new email to send a Vetiva Remote Desk invite.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-neutral-200">
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-bold text-neutral-900 break-words">
                    {selected.subject}
                  </h2>
                  <p className="text-xs text-neutral-600 mt-1 break-all">
                    <span className="font-semibold text-neutral-800">From:</span>{' '}
                    {selected.from}
                  </p>
                  {selected.to && (
                    <p className="text-xs text-neutral-500 break-all">
                      <span className="font-semibold text-neutral-700">To:</span>{' '}
                      {selected.to}
                    </p>
                  )}
                  {selected.date && (
                    <p className="text-[11px] text-neutral-400 font-mono mt-1">
                      {selected.date}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openReply(selected)}
                  >
                    <Reply className="h-3.5 w-3.5" />
                    <span>Reply</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => requestToggleStar(selected)}
                    title={selected.isStarred ? 'Remove star' : 'Star message'}
                  >
                    <Star
                      className={`h-3.5 w-3.5 ${
                        selected.isStarred ? 'text-amber-500 fill-amber-500' : ''
                      }`}
                    />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => requestToggleRead(selected)}
                    title={selected.isUnread ? 'Mark as read' : 'Mark as unread'}
                  >
                    <MailOpen className="h-3.5 w-3.5" />
                  </Button>
                  {folder === 'INBOX' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => requestArchive(selected)}
                      title="Archive message"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  {folder !== 'TRASH' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => requestTrash(selected)}
                      className="text-[#D32027] hover:text-[#B81920]"
                      title="Move to Trash"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>

              <div className="rounded-lg bg-neutral-50 border border-neutral-200 p-4 text-xs text-neutral-800 whitespace-pre-wrap leading-relaxed max-h-[440px] overflow-y-auto">
                {selected.bodyText}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Compose / Reply Modal */}
      {composeOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gmail-compose-title"
        >
          <Card className="w-full max-w-lg p-6 relative space-y-4">
            <button
              type="button"
              onClick={() => setComposeOpen(false)}
              className="absolute top-4 right-4 text-neutral-400 hover:text-neutral-700 cursor-pointer"
              aria-label="Close composer"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center justify-between gap-3 pr-6">
              <h2
                id="gmail-compose-title"
                className="font-display text-base font-bold text-neutral-900"
              >
                {composeThreadId ? 'Reply via Gmail' : 'New Gmail Message'}
              </h2>
              {activeSession && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={insertActiveSessionCredentials}
                >
                  Insert Active Session
                </Button>
              )}
            </div>

            <form onSubmit={requestSendCompose} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  To
                </label>
                <Input
                  type="email"
                  value={composeTo}
                  onChange={(e) => setComposeTo(e.target.value)}
                  placeholder="recipient@vetiva.com"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Subject
                </label>
                <Input
                  value={composeSubject}
                  onChange={(e) => setComposeSubject(e.target.value)}
                  placeholder="Support update or Remote Desk session invite"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Message
                </label>
                <textarea
                  value={composeBody}
                  onChange={(e) => setComposeBody(e.target.value)}
                  rows={8}
                  className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#D32027]/30"
                  required
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={requestSaveDraft}
                >
                  Save Draft
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  <Send className="h-3.5 w-3.5" />
                  <span>Send Email</span>
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      <GmailConfirmDialog
        request={confirmReq}
        busy={confirmBusy}
        onCancel={() => setConfirmReq(null)}
        onConfirm={runConfirmed}
      />
    </main>
  );
}
