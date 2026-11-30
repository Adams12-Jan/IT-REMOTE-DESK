export interface GmailMessageSummary {
  id: string;
  threadId: string;
  labelIds: string[];
  snippet: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  isUnread: boolean;
  isStarred: boolean;
  bodyText: string;
}

export interface GmailLabelItem {
  id: string;
  name: string;
  type?: string;
}

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

function decodeBase64Url(encoded?: string): string {
  if (!encoded) return '';
  try {
    const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
    const binary = atob(base64 + pad);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

function encodeBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function stripHtmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

interface MimePart {
  mimeType?: string;
  body?: { data?: string };
  parts?: MimePart[];
}

function extractPlainTextBody(payload?: MimePart): string {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  if (payload.parts?.length) {
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        return decodeBase64Url(part.body.data);
      }
    }
    for (const part of payload.parts) {
      const nested = extractPlainTextBody(part);
      if (nested) return nested;
    }
  }
  if (payload.mimeType === 'text/html' && payload.body?.data) {
    return stripHtmlToPlainText(decodeBase64Url(payload.body.data));
  }
  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  return '';
}

function getHeader(
  headers: Array<{ name?: string; value?: string }> | undefined,
  target: string
): string {
  if (!headers) return '';
  const match = headers.find(
    (h) => (h.name || '').toLowerCase() === target.toLowerCase()
  );
  return match?.value || '';
}

async function gmailFetch<T>(
  accessToken: string,
  endpoint: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${GMAIL_API_BASE}${endpoint}`, {
    ...init,
    headers,
  });

  if (res.status === 204) {
    return {} as T;
  }

  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const apiMsg = payload?.error?.message || `Gmail request failed (${res.status})`;
    if (res.status === 401) {
      throw new Error('GMAIL_AUTH_EXPIRED');
    }
    throw new Error(apiMsg);
  }
  return payload as T;
}

export async function listGmailLabels(
  accessToken: string
): Promise<GmailLabelItem[]> {
  const res = await gmailFetch<{ labels?: GmailLabelItem[] }>(
    accessToken,
    '/labels'
  );
  return res.labels || [];
}

export async function listGmailMessages(
  accessToken: string,
  params: { labelId?: string; q?: string; maxResults?: number } = {}
): Promise<GmailMessageSummary[]> {
  const search = new URLSearchParams();
  search.set('maxResults', String(params.maxResults ?? 20));
  if (params.labelId && params.labelId !== 'ALL') {
    search.set('labelIds', params.labelId);
  }
  if (params.q && params.q.trim()) {
    search.set('q', params.q.trim());
  }

  const listRes = await gmailFetch<{
    messages?: Array<{ id: string; threadId: string }>;
  }>(accessToken, `/messages?${search.toString()}`);

  const ids = (listRes.messages || []).slice(0, params.maxResults ?? 20);
  if (ids.length === 0) return [];

  const details = await Promise.all(
    ids.map((m) =>
      gmailFetch<{
        id: string;
        threadId: string;
        labelIds?: string[];
        snippet?: string;
        payload?: MimePart & {
          headers?: Array<{ name?: string; value?: string }>;
        };
      }>(accessToken, `/messages/${encodeURIComponent(m.id)}?format=full`)
    )
  );

  return details.map((msg) => {
    const headers = msg.payload?.headers;
    const labelIds = msg.labelIds || [];
    const bodyText =
      extractPlainTextBody(msg.payload) || msg.snippet || '(No message content)';
    return {
      id: msg.id,
      threadId: msg.threadId,
      labelIds,
      snippet: msg.snippet || '',
      subject: getHeader(headers, 'Subject') || '(No subject)',
      from: getHeader(headers, 'From') || 'Unknown sender',
      to: getHeader(headers, 'To') || '',
      date: getHeader(headers, 'Date') || '',
      isUnread: labelIds.includes('UNREAD'),
      isStarred: labelIds.includes('STARRED'),
      bodyText,
    };
  });
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function buildMimeMessage(params: {
  to: string;
  subject: string;
  body: string;
  threadId?: string;
  inReplyTo?: string;
}): string {
  const cleanTo = sanitizeHeaderValue(params.to);
  const cleanSubject = sanitizeHeaderValue(params.subject);
  if (!cleanTo || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(cleanTo.replace(/^.*<([^>]+)>$/, '$1'))) {
    throw new Error('Please enter a valid recipient email address.');
  }

  const lines = [
    `To: ${cleanTo}`,
    `Subject: ${cleanSubject || '(No subject)'}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    params.body,
  ];
  return encodeBase64Url(lines.join('\r\n'));
}

export async function sendGmailMessage(
  accessToken: string,
  params: { to: string; subject: string; body: string; threadId?: string }
): Promise<{ id: string; threadId: string }> {
  const raw = buildMimeMessage(params);
  return gmailFetch<{ id: string; threadId: string }>(
    accessToken,
    '/messages/send',
    {
      method: 'POST',
      body: JSON.stringify(
        params.threadId ? { raw, threadId: params.threadId } : { raw }
      ),
    }
  );
}

export async function saveGmailDraft(
  accessToken: string,
  params: { to: string; subject: string; body: string }
): Promise<{ id: string }> {
  const raw = buildMimeMessage(params);
  return gmailFetch<{ id: string }>(accessToken, '/drafts', {
    method: 'POST',
    body: JSON.stringify({ message: { raw } }),
  });
}

export async function modifyGmailMessageLabels(
  accessToken: string,
  messageId: string,
  addLabelIds: string[],
  removeLabelIds: string[]
): Promise<void> {
  await gmailFetch(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/modify`,
    {
      method: 'POST',
      body: JSON.stringify({ addLabelIds, removeLabelIds }),
    }
  );
}

export async function trashGmailMessage(
  accessToken: string,
  messageId: string
): Promise<void> {
  await gmailFetch(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/trash`,
    { method: 'POST' }
  );
}
