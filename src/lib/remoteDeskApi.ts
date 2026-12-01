import {
  AppSettingsRecord,
  AuditLogRecord,
  DashboardPayload,
  DeviceRecord,
  FileTransferRecord,
  RemoteSession,
  SessionMessage,
  SessionPermissions,
  SupportTicketRecord,
  TicketPriority,
  TicketStatus,
  UserInviteRecord,
  UserProfile,
  UserRole,
} from '../types/remoteDesk';

export type ApiFetchFn = <T = unknown>(
  url: string,
  init?: RequestInit
) => Promise<T>;

const BUILD_API_BASE_URL = String(
  import.meta.env.VITE_API_BASE_URL || ''
).replace(/\/+$/, '');

let runtimeApiBaseUrl = BUILD_API_BASE_URL;

export const API_BASE_URL = BUILD_API_BASE_URL;

export function getApiBaseUrl(): string {
  return runtimeApiBaseUrl;
}

export function setRuntimeApiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    runtimeApiBaseUrl = BUILD_API_BASE_URL;
    return runtimeApiBaseUrl;
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Backend URL must use https:// or http://.');
  }
  runtimeApiBaseUrl = parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname).replace(/\/+$/, '');
  return runtimeApiBaseUrl;
}

export function getApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const base = getApiBaseUrl();
  if (!base) return path;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function syncAuthenticatedProfile(
  apiFetch: ApiFetchFn
): Promise<{ user: UserProfile; device: DeviceRecord }> {
  return apiFetch<{ user: UserProfile; device: DeviceRecord }>('/api/auth/sync', {
    method: 'POST',
  });
}

export async function fetchCurrentSessionApi(
  apiFetch: ApiFetchFn
): Promise<{ user: UserProfile; device: DeviceRecord }> {
  return apiFetch<{ user: UserProfile; device: DeviceRecord }>(
    '/api/auth/session'
  );
}

export async function loginWithPasswordApi(
  apiFetch: ApiFetchFn,
  params: { email: string; password: string }
): Promise<{ user: UserProfile; device: DeviceRecord; token: string }> {
  return apiFetch<{ user: UserProfile; device: DeviceRecord; token: string }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify(params),
    }
  );
}

export async function registerWithPasswordApi(
  apiFetch: ApiFetchFn,
  params: {
    email: string;
    password: string;
    displayName: string;
    department?: string;
  }
): Promise<{ user: UserProfile; device: DeviceRecord; token: string }> {
  return apiFetch<{ user: UserProfile; device: DeviceRecord; token: string }>(
    '/api/auth/register',
    {
      method: 'POST',
      body: JSON.stringify(params),
    }
  );
}

export async function setAccountPasswordApi(
  apiFetch: ApiFetchFn,
  params: { currentPassword?: string; newPassword: string }
): Promise<{ ok: boolean; user?: UserProfile }> {
  return apiFetch<{ ok: boolean; user?: UserProfile }>('/api/auth/set-password', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function notifyLogout(apiFetch: ApiFetchFn): Promise<void> {
  await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
}

export async function createRemoteSession(
  apiFetch: ApiFetchFn,
  params: { deviceId: string; issueSummary: string }
): Promise<{ session: RemoteSession; accessToken: string }> {
  return apiFetch<{ session: RemoteSession; accessToken: string }>(
    '/api/sessions',
    {
      method: 'POST',
      body: JSON.stringify(params),
    }
  );
}

export async function joinRemoteSession(
  apiFetch: ApiFetchFn,
  params: { sessionCode: string; accessToken: string }
): Promise<RemoteSession> {
  const res = await apiFetch<{ session: RemoteSession }>('/api/sessions/join', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return res.session;
}

export async function getSessionByIdApi(
  apiFetch: ApiFetchFn,
  sessionId: string
): Promise<RemoteSession> {
  const res = await apiFetch<{ session: RemoteSession }>(
    `/api/sessions/${encodeURIComponent(sessionId)}`
  );
  return res.session;
}

export async function approveIncomingSession(
  apiFetch: ApiFetchFn,
  sessionId: string,
  perms: {
    profileName: 'Default' | 'View Only' | 'Full Support';
    canViewScreen: boolean;
    canControlInput: boolean;
    canShareClipboard: boolean;
    canTransferFiles: boolean;
    canRecordSession: boolean;
  }
): Promise<RemoteSession> {
  const res = await apiFetch<{ session: RemoteSession }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/approve`,
    {
      method: 'POST',
      body: JSON.stringify(perms),
    }
  );
  return res.session;
}

export async function rejectIncomingSession(
  apiFetch: ApiFetchFn,
  sessionId: string
): Promise<RemoteSession> {
  const res = await apiFetch<{ session: RemoteSession }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/reject`,
    {
      method: 'POST',
    }
  );
  return res.session;
}

export async function updateSessionPermissions(
  apiFetch: ApiFetchFn,
  sessionId: string,
  updates: {
    profileName?: 'Default' | 'View Only' | 'Full Support' | 'Custom';
    canViewScreen?: boolean;
    canControlInput?: boolean;
    canShareClipboard?: boolean;
    canTransferFiles?: boolean;
    canRecordSession?: boolean;
    emergencyStop?: boolean;
  }
): Promise<{ session: RemoteSession; permissions: SessionPermissions }> {
  return apiFetch<{ session: RemoteSession; permissions: SessionPermissions }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/permissions`,
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }
  );
}

export async function disconnectSession(
  apiFetch: ApiFetchFn,
  sessionId: string,
  reason?: string
): Promise<void> {
  await apiFetch(`/api/sessions/${encodeURIComponent(sessionId)}/disconnect`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function sendSessionMessage(
  apiFetch: ApiFetchFn,
  sessionId: string,
  body: string
): Promise<SessionMessage> {
  const res = await apiFetch<{ message: SessionMessage }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({ body }),
    }
  );
  return res.message;
}

export async function uploadSessionFile(
  apiFetch: ApiFetchFn,
  sessionId: string,
  file: File
): Promise<FileTransferRecord> {
  const formData = new FormData();
  formData.append('sessionId', sessionId);
  formData.append('file', file);
  const res = await apiFetch<{ file: FileTransferRecord }>('/api/files/upload', {
    method: 'POST',
    body: formData,
  });
  return res.file;
}

export async function fetchDashboardData(
  apiFetch: ApiFetchFn
): Promise<DashboardPayload> {
  return apiFetch<DashboardPayload>('/api/dashboard');
}

export async function fetchSessionHistory(
  apiFetch: ApiFetchFn,
  filters: { status?: string; search?: string }
): Promise<RemoteSession[]> {
  const params = new URLSearchParams();
  if (filters.status) params.set('status', filters.status);
  if (filters.search) params.set('search', filters.search);
  const res = await apiFetch<{ sessions: RemoteSession[] }>(
    `/api/history?${params.toString()}`
  );
  return res.sessions;
}

export async function fetchHistoryAndAuditRecords(
  apiFetch: ApiFetchFn,
  filters: { status?: string; search?: string }
): Promise<{ sessions: RemoteSession[]; auditLogs: AuditLogRecord[] }> {
  const params = new URLSearchParams();
  if (filters.status) params.set('status', filters.status);
  if (filters.search) params.set('search', filters.search);
  return apiFetch<{ sessions: RemoteSession[]; auditLogs: AuditLogRecord[] }>(
    `/api/history?${params.toString()}`
  );
}

export async function listSupportTickets(
  apiFetch: ApiFetchFn,
  filters: { status?: string; priority?: string; search?: string } = {}
): Promise<SupportTicketRecord[]> {
  const params = new URLSearchParams();
  if (filters.status) params.set('status', filters.status);
  if (filters.priority) params.set('priority', filters.priority);
  if (filters.search) params.set('search', filters.search);
  const res = await apiFetch<{ tickets: SupportTicketRecord[] }>(
    `/api/tickets?${params.toString()}`
  );
  return res.tickets;
}

export async function submitSupportTicket(
  apiFetch: ApiFetchFn,
  payload: {
    ticketCode: string;
    requestorName: string;
    department: string;
    designatedDepartment: string;
    title: string;
    description: string;
    category: string;
    priority: TicketPriority;
    requestedDate: string;
    attachment?: File | null;
  }
): Promise<SupportTicketRecord> {
  const formData = new FormData();
  formData.append('ticketCode', payload.ticketCode);
  formData.append('requestorName', payload.requestorName);
  formData.append('department', payload.department);
  formData.append('designatedDepartment', payload.designatedDepartment);
  formData.append('title', payload.title);
  formData.append('description', payload.description);
  formData.append('category', payload.category);
  formData.append('priority', payload.priority);
  formData.append('requestedDate', payload.requestedDate);
  if (payload.attachment) {
    formData.append('attachment', payload.attachment);
  }
  const res = await apiFetch<{ ticket: SupportTicketRecord }>('/api/tickets', {
    method: 'POST',
    body: formData,
  });
  return res.ticket;
}

export async function updateSupportTicketStatus(
  apiFetch: ApiFetchFn,
  ticketId: string,
  updates: { status: TicketStatus; resolutionNotes?: string }
): Promise<SupportTicketRecord> {
  const res = await apiFetch<{ ticket: SupportTicketRecord }>(
    `/api/tickets/${encodeURIComponent(ticketId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }
  );
  return res.ticket;
}

export async function listCorporateDirectory(
  apiFetch: ApiFetchFn,
  search?: string
): Promise<{
  users: UserProfile[];
  invites: UserInviteRecord[];
}> {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  return apiFetch<{ users: UserProfile[]; invites: UserInviteRecord[] }>(
    `/api/users?${params.toString()}`
  );
}

export async function createCorporateInvite(
  apiFetch: ApiFetchFn,
  payload: {
    email: string;
    displayName: string;
    department: string;
    roleSlug: UserRole;
    password?: string;
  }
): Promise<{
  invite?: UserInviteRecord;
  user?: UserProfile;
  provisionedWithPassword?: boolean;
}> {
  return apiFetch<{
    invite?: UserInviteRecord;
    user?: UserProfile;
    provisionedWithPassword?: boolean;
  }>('/api/invites', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function revokeCorporateInvite(
  apiFetch: ApiFetchFn,
  inviteId: string
): Promise<void> {
  await apiFetch(`/api/invites/${encodeURIComponent(inviteId)}`, {
    method: 'DELETE',
  });
}

export async function updateCorporateUser(
  apiFetch: ApiFetchFn,
  targetUid: string,
  updates: { roleSlug?: UserRole; isActive?: boolean }
): Promise<UserProfile> {
  const res = await apiFetch<{ user: UserProfile }>(
    `/api/users/${encodeURIComponent(targetUid)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }
  );
  return res.user;
}

export async function adminSetCorporateUserPassword(
  apiFetch: ApiFetchFn,
  targetUid: string,
  password: string
): Promise<UserProfile> {
  const res = await apiFetch<{ user: UserProfile }>(
    `/api/users/${encodeURIComponent(targetUid)}/password`,
    {
      method: 'POST',
      body: JSON.stringify({ password }),
    }
  );
  return res.user;
}

export async function fetchSettingsAndLogs(
  apiFetch: ApiFetchFn
): Promise<{ settings: AppSettingsRecord; logs: AuditLogRecord[] }> {
  return apiFetch<{ settings: AppSettingsRecord; logs: AuditLogRecord[] }>(
    '/api/settings'
  );
}

export async function updateSettingsPolicy(
  apiFetch: ApiFetchFn,
  updates: {
    sessionExpiryMinutes: number;
    maxFailedAttempts: number;
    maxFileSizeMb: number;
    requireExplicitControlConsent: boolean;
    allowSessionRecording: boolean;
    enforceVetivaDomainOnly: boolean;
    allowedFileExtensions: string[];
  }
): Promise<AppSettingsRecord> {
  const res = await apiFetch<{ settings: AppSettingsRecord }>('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
  return res.settings;
}
