import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Paperclip,
  RefreshCw,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import { auth } from '../lib/firebase';
import {
  getApiUrl,
  listSupportTickets,
  submitSupportTicket,
  updateSupportTicketStatus,
} from '../lib/remoteDeskApi';
import { formatBytes, formatDateTime } from '../lib/utils';
import {
  SupportTicketRecord,
  TicketPriority,
  TicketStatus,
} from '../types/remoteDesk';
import { Button, Card, Input } from '../components/ui/primitives';

const DESIGNATED_DEPARTMENTS = [
  'Information Technology',
  'Network & Infrastructure',
  'Cybersecurity & Access',
  'Workplace Hardware',
  'Enterprise Applications',
];

const REQUEST_CATEGORIES = [
  'Hardware & Workstation',
  'Network & VPN Connectivity',
  'Software & Application Error',
  'Account & Access Permissions',
  'Email & Collaboration',
  'Security Incident',
];

const PRIORITY_LEVELS: TicketPriority[] = ['Low', 'Medium', 'High', 'Critical'];

const BLOCKED_ATTACHMENT_EXTENSIONS = new Set([
  '.exe',
  '.dll',
  '.bat',
  '.cmd',
  '.ps1',
  '.vbs',
  '.sh',
  '.msi',
  '.scr',
  '.com',
  '.pif',
  '.js',
  '.mjs',
  '.html',
  '.htm',
  '.svg',
]);

const MAX_CLIENT_ATTACHMENT_BYTES = 25 * 1024 * 1024;

function generatePreviewTicketCode(date = new Date()): string {
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const yy = String(date.getFullYear()).slice(-2);
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const rand = String(Math.floor(100_000 + Math.random() * 900_000));
  return `TIC/${mm}${dd}${yy}/${hh}${min}/${rand}`;
}

function formatRequestedDate(date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = date.toLocaleString('en-US', { month: 'long' });
  const year = date.getFullYear();
  return `${day}-${month}-${year}`;
}

export function TicketsPage() {
  const { apiFetch, getAuthToken, profile, socket } = useAuth();
  const isStaff =
    profile?.roleSlug === 'admin' || profile?.roleSlug === 'technician';

  const [viewTab, setViewTab] = useState<'create' | 'queue'>('create');
  const [clock, setClock] = useState(() => new Date());

  // Form state matching the Ticket Request flow
  const [requestorName, setRequestorName] = useState(profile?.displayName || '');
  const [department, setDepartment] = useState(
    profile?.department || 'Information Technology'
  );
  const [ticketCode, setTicketCode] = useState(() =>
    generatePreviewTicketCode()
  );
  const [requestedDate, setRequestedDate] = useState(() =>
    formatRequestedDate()
  );
  const [title, setTitle] = useState('');
  const [designatedDepartment, setDesignatedDepartment] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [priority, setPriority] = useState<TicketPriority | ''>('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const requestorInputRef = useRef<HTMLInputElement | null>(null);
  const departmentInputRef = useRef<HTMLInputElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const designatedDeptRef = useRef<HTMLSelectElement | null>(null);
  const descriptionRef = useRef<HTMLTextAreaElement | null>(null);
  const categorySelectRef = useRef<HTMLSelectElement | null>(null);
  const prioritySelectRef = useRef<HTMLSelectElement | null>(null);
  const submitBtnRef = useRef<HTMLButtonElement | null>(null);

  // Queue state
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [statusDraft, setStatusDraft] = useState<TicketStatus>('open');
  const [notesDraft, setNotesDraft] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  useEffect(() => {
    if (profile) {
      setRequestorName((prev) => prev || profile.displayName);
      setDepartment((prev) => prev || profile.department || 'Information Technology');
    }
  }, [profile]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const loadTickets = useCallback(async () => {
    if (!profile) return;
    setLoadingQueue(true);
    setQueueError(null);
    try {
      const items = await listSupportTickets(apiFetch);
      setTickets(items);
      setSelectedTicketId((prev) => {
        if (prev && items.some((t) => t.id === prev)) return prev;
        return items[0]?.id ?? null;
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to load IT tickets.';
      setQueueError(msg);
      toast.error(msg);
    } finally {
      setLoadingQueue(false);
    }
  }, [apiFetch, profile]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    if (!socket) return;
    const onTicketEvent = () => {
      void loadTickets();
    };
    socket.on('ticket:created', onTicketEvent);
    socket.on('ticket:updated', onTicketEvent);
    return () => {
      socket.off('ticket:created', onTicketEvent);
      socket.off('ticket:updated', onTicketEvent);
    };
  }, [loadTickets, socket]);

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.id === selectedTicketId) || null,
    [selectedTicketId, tickets]
  );

  useEffect(() => {
    if (selectedTicket) {
      setStatusDraft(selectedTicket.status);
      setNotesDraft(selectedTicket.resolutionNotes || '');
    }
  }, [selectedTicket]);

  // Step completion checks mirroring the 4-step workflow
  const requestorComplete =
    requestorName.trim().length > 0 && department.trim().length > 0;
  const ticketDetailsComplete =
    title.trim().length >= 3 &&
    designatedDepartment.trim().length > 0 &&
    description.trim().length >= 5;
  const categoryComplete = category.trim().length > 0 && priority !== '';
  const finishComplete =
    requestorComplete && ticketDetailsComplete && categoryComplete;

  const steps = [
    {
      id: 'requestor',
      label: 'Requestor Details',
      complete: requestorComplete,
      onClick: () => requestorInputRef.current?.focus(),
    },
    {
      id: 'details',
      label: 'Ticket Details',
      complete: ticketDetailsComplete,
      onClick: () => titleInputRef.current?.focus(),
    },
    {
      id: 'category',
      label: 'Category Details',
      complete: categoryComplete,
      onClick: () => categorySelectRef.current?.focus(),
    },
    {
      id: 'finish',
      label: 'Finish',
      complete: finishComplete,
      onClick: () => submitBtnRef.current?.focus(),
    },
  ];

  const handleAttachmentChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setFormError(null);
    if (!file) {
      setAttachment(null);
      return;
    }

    const dotIdx = file.name.lastIndexOf('.');
    const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
    if (!ext || BLOCKED_ATTACHMENT_EXTENSIONS.has(ext)) {
      const msg = `Attachment "${file.name}" cannot be uploaded due to security policy.`;
      setFormError(msg);
      toast.error(msg);
      e.target.value = '';
      setAttachment(null);
      return;
    }
    if (file.size > MAX_CLIENT_ATTACHMENT_BYTES) {
      const msg = `Attachment exceeds the 25 MB limit (${formatBytes(file.size)}).`;
      setFormError(msg);
      toast.error(msg);
      e.target.value = '';
      setAttachment(null);
      return;
    }

    setAttachment(file);
  };

  const handleResetForm = () => {
    setFormError(null);
    setRequestorName(profile?.displayName || '');
    setDepartment(profile?.department || 'Information Technology');
    setTitle('');
    setDesignatedDepartment('');
    setDescription('');
    setCategory('');
    setPriority('');
    setAttachment(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setTicketCode(generatePreviewTicketCode());
    setRequestedDate(formatRequestedDate());
  };

  const validateAndFocusFirstInvalid = (): string | null => {
    if (!requestorName.trim()) {
      requestorInputRef.current?.focus();
      return 'Enter the Name of Requestor.';
    }
    if (!department.trim()) {
      departmentInputRef.current?.focus();
      return 'Enter your Department.';
    }
    if (title.trim().length < 3) {
      titleInputRef.current?.focus();
      return 'Enter a Ticket Title (at least 3 characters).';
    }
    if (!designatedDepartment.trim()) {
      designatedDeptRef.current?.focus();
      return 'Select a Designated Department.';
    }
    if (description.trim().length < 5) {
      descriptionRef.current?.focus();
      return 'Enter a Description of the issue (at least 5 characters).';
    }
    if (!category.trim()) {
      categorySelectRef.current?.focus();
      return 'Select a Category of Requests.';
    }
    if (!priority) {
      prioritySelectRef.current?.focus();
      return 'Select a Priority level.';
    }
    return null;
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    const validationError = validateAndFocusFirstInvalid();
    if (validationError || !priority) {
      const msg = validationError || 'Please complete all required ticket fields.';
      setFormError(msg);
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      const created = await submitSupportTicket(apiFetch, {
        ticketCode,
        requestorName: requestorName.trim(),
        department: department.trim(),
        designatedDepartment,
        title: title.trim(),
        description: description.trim(),
        category,
        priority,
        requestedDate,
        attachment,
      });

      toast.success(
        `Complaint ${created.ticketCode} submitted to IT and recorded in audit logs.`
      );
      handleResetForm();
      await loadTickets();
      setSelectedTicketId(created.id);
      setViewTab('queue');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to submit ticket request.';
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadAttachment = async (ticket: SupportTicketRecord) => {
    if (!ticket.attachmentOriginalName) return;
    try {
      const downloadUrl = getApiUrl(
        `/api/tickets/${encodeURIComponent(ticket.id)}/attachment`
      );
      let token = (await getAuthToken()) || '';
      let res = await fetch(downloadUrl, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });
      if (res.status === 401 && auth.currentUser) {
        token = await auth.currentUser.getIdToken(true);
        res = await fetch(downloadUrl, {
          headers: { Authorization: `Bearer ${token}` },
          credentials: 'include',
        });
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Unable to download attachment.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = ticket.attachmentOriginalName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Attachment download failed.'
      );
    }
  };

  const handleUpdateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId || updatingStatus) return;
    setUpdatingStatus(true);
    try {
      const updated = await updateSupportTicketStatus(
        apiFetch,
        selectedTicketId,
        {
          status: statusDraft,
          resolutionNotes: notesDraft,
        }
      );
      setTickets((prev) =>
        prev.map((t) => (t.id === updated.id ? updated : t))
      );
      toast.success(
        `Ticket ${updated.ticketCode} marked ${updated.status.replace('_', ' ')} (audit logged).`
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to update ticket status.'
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          t.ticketCode.toLowerCase().includes(q) ||
          t.title.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.requestorName.toLowerCase().includes(q) ||
          t.designatedDepartment.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [searchQuery, statusFilter, tickets]);

  const headerDateLabel = clock.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  const headerTimeLabel = clock.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Top Bar matching Vetiva Helpdesk flow */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-neutral-900">
            Ticket Request
          </h1>
          <p className="text-sm text-neutral-600">
            Request for a Ticket · Raise an IT complaint recorded directly in Vetiva audit logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="hidden sm:flex items-center gap-3 text-xs text-neutral-600 font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-neutral-500" />
              {headerDateLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-neutral-500" />
              {headerTimeLabel}
            </span>
          </div>

          <div className="flex items-center gap-1 p-1 bg-neutral-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setViewTab('create')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewTab === 'create'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Request Ticket
            </button>
            <button
              type="button"
              onClick={() => setViewTab('queue')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                viewTab === 'queue'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {isStaff ? 'IT Ticket Queue' : 'My Tickets'} ({tickets.length})
            </button>
          </div>
        </div>
      </div>

      {viewTab === 'create' ? (
        <Card className="overflow-hidden">
          <form onSubmit={handleSubmitTicket} noValidate>
            <div className="grid grid-cols-1 lg:grid-cols-12">
              {/* Left Stepper Sidebar matching attached flow */}
              <aside className="lg:col-span-4 bg-neutral-50/70 border-b lg:border-b-0 lg:border-r border-neutral-200 p-6 sm:p-8 flex flex-col justify-between">
                <div className="py-4 lg:py-12">
                  <ol className="relative space-y-8">
                    {steps.map((step, index) => {
                      const isLast = index === steps.length - 1;
                      return (
                        <li key={step.id} className="relative flex items-center gap-4">
                          {!isLast && (
                            <span
                              aria-hidden="true"
                              className="absolute left-3.5 top-7 w-px h-8 bg-neutral-300"
                            />
                          )}
                          <button
                            type="button"
                            onClick={step.onClick}
                            className="flex items-center gap-4 text-left group cursor-pointer focus-visible:outline-none"
                          >
                            {step.complete ? (
                              <CheckCircle2 className="h-7 w-7 text-[#16A34A] shrink-0 bg-white rounded-full" />
                            ) : (
                              <XCircle className="h-7 w-7 text-[#D32027] shrink-0 bg-white rounded-full" />
                            )}
                            <span
                              className={`text-sm transition-colors ${
                                step.complete
                                  ? 'font-semibold text-neutral-900'
                                  : 'font-medium text-neutral-700 group-hover:text-neutral-900'
                              }`}
                            >
                              {step.label}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </div>

                <p className="text-xs text-neutral-500 leading-relaxed pt-6 border-t border-neutral-200">
                  All IT complaints receive a tracked Ticket ID and are automatically logged to Vetiva&apos;s security audit trail.
                </p>
              </aside>

              {/* Right Form Content matching attached fields */}
              <div className="lg:col-span-8 p-6 sm:p-8 space-y-5">
                <div>
                  <h2 className="font-display text-xl font-bold text-neutral-900">
                    Fill out the Form
                  </h2>
                  <p className="text-xs text-neutral-600 mt-1">
                    To get started, fill out some basic information about the help you need.
                  </p>
                </div>

                {formError && (
                  <div
                    role="alert"
                    className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-[#D32027] font-medium"
                  >
                    {formError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="ticket-requestor-name"
                      className="block text-xs font-medium text-neutral-700 mb-1"
                    >
                      Name of Requestor
                    </label>
                    <Input
                      ref={requestorInputRef}
                      id="ticket-requestor-name"
                      value={requestorName}
                      onChange={(e) => {
                        setRequestorName(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      placeholder="Full name"
                      maxLength={100}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ticket-department"
                      className="block text-xs font-medium text-neutral-700 mb-1"
                    >
                      Department
                    </label>
                    <Input
                      ref={departmentInputRef}
                      id="ticket-department"
                      value={department}
                      onChange={(e) => {
                        setDepartment(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      placeholder="Information Technology"
                      maxLength={100}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="ticket-id-display"
                      className="block text-xs font-medium text-neutral-700 mb-1"
                    >
                      Ticket ID
                    </label>
                    <Input
                      id="ticket-id-display"
                      value={ticketCode}
                      readOnly
                      className="font-mono tabular-nums bg-neutral-50 text-neutral-800"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ticket-date-display"
                      className="block text-xs font-medium text-neutral-700 mb-1"
                    >
                      Date of Request
                    </label>
                    <Input
                      id="ticket-date-display"
                      value={requestedDate}
                      readOnly
                      className="bg-neutral-50 text-neutral-800 tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="ticket-title"
                      className="block text-xs font-medium text-neutral-700 mb-1"
                    >
                      Ticket Title
                    </label>
                    <Input
                      ref={titleInputRef}
                      id="ticket-title"
                      value={title}
                      onChange={(e) => {
                        setTitle(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      placeholder="...Insert Ticket Title..."
                      maxLength={160}
                    />
                    {title.length > 0 && title.trim().length < 3 && (
                      <p className="mt-1 text-[11px] text-[#D32027]">
                        Enter at least 3 characters.
                      </p>
                    )}
                  </div>
                  <div>
                    <label
                      htmlFor="ticket-designated-dept"
                      className="block text-xs font-medium text-neutral-700 mb-1"
                    >
                      Designated Department
                    </label>
                    <select
                      ref={designatedDeptRef}
                      id="ticket-designated-dept"
                      value={designatedDepartment}
                      onChange={(e) => {
                        setDesignatedDepartment(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      className="flex h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D32027]/30 focus-visible:border-[#D32027]"
                    >
                      <option value="">...Select Department...</option>
                      {DESIGNATED_DEPARTMENTS.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="ticket-description"
                    className="block text-xs font-medium text-neutral-700 mb-1"
                  >
                    Description
                  </label>
                  <textarea
                    ref={descriptionRef}
                    id="ticket-description"
                    rows={4}
                    value={description}
                    onChange={(e) => {
                      setDescription(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="...Insert Description..."
                    maxLength={4000}
                    className="flex w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D32027]/30 focus-visible:border-[#D32027]"
                  />
                  {description.length > 0 && description.trim().length < 5 && (
                    <p className="mt-1 text-[11px] text-[#D32027]">
                      Description must be at least 5 characters.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="ticket-category"
                      className="block text-xs font-medium text-neutral-700 mb-1"
                    >
                      Category of Requests
                    </label>
                    <select
                      ref={categorySelectRef}
                      id="ticket-category"
                      value={category}
                      onChange={(e) => {
                        setCategory(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      className="flex h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D32027]/30 focus-visible:border-[#D32027]"
                    >
                      <option value="">Select category...</option>
                      {REQUEST_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="ticket-priority"
                      className="block text-xs font-medium text-neutral-700 mb-1"
                    >
                      Priority
                    </label>
                    <select
                      ref={prioritySelectRef}
                      id="ticket-priority"
                      value={priority}
                      onChange={(e) => {
                        setPriority(e.target.value as TicketPriority | '');
                        if (formError) setFormError(null);
                      }}
                      className="flex h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D32027]/30 focus-visible:border-[#D32027]"
                    >
                      <option value="">Select priority...</option>
                      {PRIORITY_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="max-w-md">
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Attachment (optional)
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.log,.zip,.doc,.docx,.xls,.xlsx,.json,.md"
                    onChange={handleAttachmentChange}
                    className="hidden"
                  />
                  <div className="rounded-lg border border-neutral-300 bg-white p-3.5 space-y-2.5">
                    {attachment ? (
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-medium text-neutral-900 truncate">
                            {attachment.name}
                          </div>
                          <div className="text-[11px] text-neutral-500 font-mono">
                            {formatBytes(attachment.size)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachment(null);
                            if (fileInputRef.current)
                              fileInputRef.current.value = '';
                          }}
                          className="text-neutral-500 hover:text-[#D32027] p-1 cursor-pointer"
                          aria-label="Remove attachment"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs text-neutral-500">
                        There is nothing attached.
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-700 hover:text-neutral-900 cursor-pointer"
                      >
                        <Paperclip className="h-3.5 w-3.5" />
                        <span>{attachment ? 'Replace file' : 'Attach file'}</span>
                      </button>
                      <span className="text-[11px] text-neutral-400">
                        Max 25 MB
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Footer Bar matching Cancel & Submit */}
            <div className="px-6 py-4 bg-neutral-50 border-t border-neutral-200 flex items-center justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={handleResetForm}
                disabled={submitting}
              >
                <XCircle className="h-4 w-4" />
                <span>Cancel</span>
              </Button>
              <Button
                ref={submitBtnRef}
                type="submit"
                variant={finishComplete ? 'primary' : 'secondary'}
                disabled={submitting}
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{submitting ? 'Submitting...' : 'Submit'}</span>
              </Button>
            </div>
          </form>
        </Card>
      ) : (
        <div className="space-y-4">
          {queueError && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-xs text-[#D32027] flex items-center justify-between gap-3"
            >
              <span>{queueError}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={loadTickets}
              >
                Retry
              </Button>
            </div>
          )}

          <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="h-4 w-4 text-neutral-400 absolute left-3 top-3" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Ticket ID, title, category, or requestor..."
                className="pl-9 h-10 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg">
                {['all', 'open', 'in_progress', 'resolved', 'closed'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize whitespace-nowrap cursor-pointer ${
                      statusFilter === st
                        ? 'bg-white text-neutral-900 shadow-xs'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    {st.replace('_', ' ')}
                  </button>
                ))}
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={loadTickets}
                disabled={loadingQueue}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Refresh</span>
              </Button>
            </div>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <Card className="lg:col-span-7 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Ticket ID</th>
                      <th className="py-3 px-4 font-semibold">Complaint</th>
                      <th className="py-3 px-4 font-semibold">Priority</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">
                        Submitted
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {loadingQueue ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-10 text-center text-neutral-500"
                        >
                          Loading IT tickets...
                        </td>
                      </tr>
                    ) : filteredTickets.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-10 text-center text-neutral-500"
                        >
                          No complaints or ticket requests match the current filter.
                        </td>
                      </tr>
                    ) : (
                      filteredTickets.map((t) => {
                        const active = selectedTicketId === t.id;
                        return (
                          <tr
                            key={t.id}
                            onClick={() => setSelectedTicketId(t.id)}
                            className={`cursor-pointer transition-colors ${
                              active ? 'bg-neutral-100' : 'hover:bg-neutral-50'
                            }`}
                          >
                            <td className="py-3 px-4 font-mono font-semibold text-neutral-900 whitespace-nowrap tabular-nums">
                              {t.ticketCode}
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-semibold text-neutral-900 truncate max-w-[220px]">
                                {t.title}
                              </div>
                              <div className="text-[11px] text-neutral-500">
                                {t.category} · {t.requestorName}
                              </div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 font-semibold ${
                                  t.priority === 'Critical'
                                    ? 'text-[#D32027]'
                                    : t.priority === 'High'
                                      ? 'text-amber-700'
                                      : 'text-neutral-700'
                                }`}
                              >
                                {(t.priority === 'Critical' ||
                                  t.priority === 'High') && (
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                )}
                                {t.priority}
                              </span>
                            </td>
                            <td className="py-3 px-4 capitalize font-medium text-neutral-800 whitespace-nowrap">
                              {t.status.replace('_', ' ')}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-neutral-500 whitespace-nowrap tabular-nums">
                              {formatDateTime(t.createdAt)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card className="lg:col-span-5 p-5 space-y-4">
              {selectedTicket ? (
                <>
                  <div className="border-b border-neutral-200 pb-3">
                    <div className="font-mono text-xs font-semibold text-neutral-500 tabular-nums">
                      {selectedTicket.ticketCode}
                    </div>
                    <h3 className="font-display text-base font-bold text-neutral-900 mt-1">
                      {selectedTicket.title}
                    </h3>
                    <div className="text-xs text-neutral-500 mt-1">
                      {selectedTicket.requestorName} ·{' '}
                      {selectedTicket.department} →{' '}
                      {selectedTicket.designatedDepartment}
                    </div>
                  </div>

                  <div className="text-xs text-neutral-700 space-y-2">
                    <div className="flex items-center justify-between text-neutral-500">
                      <span>Category: {selectedTicket.category}</span>
                      <span>Priority: {selectedTicket.priority}</span>
                    </div>
                    <p className="whitespace-pre-wrap leading-relaxed bg-neutral-50 border border-neutral-200 rounded-lg p-3">
                      {selectedTicket.description}
                    </p>
                  </div>

                  {selectedTicket.attachmentOriginalName && (
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-neutral-200 px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium text-neutral-900 truncate">
                          {selectedTicket.attachmentOriginalName}
                        </div>
                        {selectedTicket.attachmentSizeBytes !== null && (
                          <div className="text-[11px] text-neutral-500 font-mono">
                            {formatBytes(selectedTicket.attachmentSizeBytes)}
                          </div>
                        )}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleDownloadAttachment(selectedTicket)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download</span>
                      </Button>
                    </div>
                  )}

                  {selectedTicket.resolutionNotes && !isStaff && (
                    <div className="text-xs border-t border-neutral-200 pt-3">
                      <div className="font-semibold text-neutral-900 mb-1">
                        IT Resolution Notes
                      </div>
                      <p className="text-neutral-600">
                        {selectedTicket.resolutionNotes}
                      </p>
                    </div>
                  )}

                  {isStaff && (
                    <form
                      onSubmit={handleUpdateTicket}
                      className="space-y-3 border-t border-neutral-200 pt-4"
                    >
                      <div className="text-xs font-semibold text-neutral-900">
                        IT Support Action (Logged to Audit Trail)
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-neutral-600 mb-1">
                          Ticket Status
                        </label>
                        <select
                          value={statusDraft}
                          onChange={(e) =>
                            setStatusDraft(e.target.value as TicketStatus)
                          }
                          className="flex h-9 w-full rounded-lg border border-neutral-300 bg-white px-2.5 text-xs text-neutral-900"
                        >
                          <option value="open">Open</option>
                          <option value="in_progress">In Progress</option>
                          <option value="resolved">Resolved</option>
                          <option value="closed">Closed</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-neutral-600 mb-1">
                          Resolution Notes
                        </label>
                        <textarea
                          rows={2}
                          value={notesDraft}
                          onChange={(e) => setNotesDraft(e.target.value)}
                          placeholder="Add investigation findings or fix details..."
                          className="flex w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-900"
                        />
                      </div>
                      <Button
                        type="submit"
                        size="sm"
                        variant="primary"
                        disabled={updatingStatus}
                      >
                        {updatingStatus ? 'Updating...' : 'Update Ticket Status'}
                      </Button>
                    </form>
                  )}
                </>
              ) : (
                <div className="py-10 text-center text-xs text-neutral-500">
                  Select a ticket from the list to inspect details, download attachments, or review resolution notes.
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </main>
  );
}
