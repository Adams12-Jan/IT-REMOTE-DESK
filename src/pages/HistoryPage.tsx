import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Search } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import {
  fetchHistoryAndAuditRecords,
  getSessionByIdApi,
} from '../lib/remoteDeskApi';
import {
  formatDateTime,
  formatDuration,
  formatSessionCode,
} from '../lib/utils';
import { AuditLogRecord, RemoteSession } from '../types/remoteDesk';
import { Button, Card, Input } from '../components/ui/primitives';

export function HistoryPage() {
  const { apiFetch, profile } = useAuth();
  const [activeTab, setActiveTab] = useState<'sessions' | 'audits'>('sessions');
  const [sessions, setSessions] = useState<RemoteSession[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [expandedDetail, setExpandedDetail] = useState<RemoteSession | null>(
    null
  );

  const loadHistory = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const { sessions: list, auditLogs: logs } =
        await fetchHistoryAndAuditRecords(apiFetch, { status, search });
      setSessions(list);
      setAuditLogs(logs || []);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Unable to load history & audit records.'
      );
    } finally {
      setLoading(false);
    }
  }, [apiFetch, profile, search, status]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const filteredAuditLogs = useMemo(() => {
    if (!search.trim()) return auditLogs;
    const q = search.trim().toLowerCase();
    return auditLogs.filter(
      (log) =>
        log.action.toLowerCase().includes(q) ||
        (log.actorEmail || '').toLowerCase().includes(q) ||
        (log.sessionId || '').toLowerCase().includes(q) ||
        JSON.stringify(log.metadata).toLowerCase().includes(q)
    );
  }, [auditLogs, search]);

  const toggleExpand = async (sessionId: string) => {
    if (!profile) return;
    if (expandedId === sessionId) {
      setExpandedId(null);
      setExpandedDetail(null);
      return;
    }
    setExpandedId(sessionId);
    try {
      const hydrated = await getSessionByIdApi(apiFetch, sessionId);
      setExpandedDetail(hydrated);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Unable to load session details.'
      );
    }
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-neutral-900">
            Session History & Audit Records
          </h1>
          <p className="text-sm text-neutral-600">
            Complete record of Vetiva remote support sessions, IT complaints, and security audit trails.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-neutral-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('sessions')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
              activeTab === 'sessions'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Remote Sessions ({sessions.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audits')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
              activeTab === 'audits'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Audit Records ({filteredAuditLogs.length})
          </button>
        </div>
      </div>

      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="h-4 w-4 text-neutral-400 absolute left-3 top-3" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              activeTab === 'sessions'
                ? 'Filter by session code, employee, technician, or topic...'
                : 'Filter audit records by action, actor, ticket ID, or metadata...'
            }
            className="pl-9 h-10 text-sm"
          />
        </div>

        {activeTab === 'sessions' && (
          <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg">
            {['all', 'active', 'ended', 'expired'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatus(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize cursor-pointer ${
                  status === st
                    ? 'bg-white text-neutral-900 shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        )}
      </Card>

      {activeTab === 'sessions' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">Session ID</th>
                  <th className="py-3 px-4 font-semibold">Host Employee</th>
                  <th className="py-3 px-4 font-semibold">IT Technician</th>
                  <th className="py-3 px-4 font-semibold">Topic</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Duration</th>
                  <th className="py-3 px-4 font-semibold text-right">Created</th>
                  <th className="py-3 px-4 font-semibold text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-neutral-500">
                      Loading session history...
                    </td>
                  </tr>
                ) : sessions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-neutral-500">
                      No remote support sessions found.
                    </td>
                  </tr>
                ) : (
                  sessions.map((s) => (
                    <React.Fragment key={s.id}>
                      <tr className="hover:bg-neutral-50">
                        <td className="py-3 px-4 font-mono font-semibold text-neutral-900 whitespace-nowrap">
                          {formatSessionCode(s.sessionCode)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-neutral-900">
                            {s.host?.displayName || '—'}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {s.host?.email}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-neutral-900">
                            {s.technician?.displayName || 'Unassigned'}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {s.technician?.email || ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-neutral-700 max-w-[200px] truncate">
                          {s.issueSummary}
                        </td>
                        <td className="py-3 px-4 capitalize font-medium text-neutral-800">
                          {s.status.replace('_', ' ')}
                        </td>
                        <td className="py-3 px-4 text-right font-mono">
                          {formatDuration(s.startedAt, s.endedAt)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-neutral-500">
                          {formatDateTime(s.createdAt)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => toggleExpand(s.id)}
                          >
                            {expandedId === s.id ? (
                              <ChevronUp className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                          </Button>
                        </td>
                      </tr>
                      {expandedId === s.id && expandedDetail && (
                        <tr className="bg-neutral-50">
                          <td colSpan={8} className="p-4 border-t border-neutral-200">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                              <div>
                                <h3 className="font-semibold text-neutral-900 mb-2">
                                  Session Telemetry & Closure
                                </h3>
                                <p className="text-neutral-600">
                                  Quality: {expandedDetail.connectionQuality} · Avg Latency:{' '}
                                  <span className="font-mono">
                                    {expandedDetail.latencyMs} ms
                                  </span>
                                </p>
                                <p className="text-neutral-600 mt-1">
                                  End Reason: {expandedDetail.endReason || 'Active / Open'}
                                </p>
                              </div>
                              <div>
                                <h3 className="font-semibold text-neutral-900 mb-2">
                                  Chat & Event Transcript ({expandedDetail.messages.length})
                                </h3>
                                <div className="max-h-36 overflow-y-auto space-y-1.5 bg-white border border-neutral-200 rounded-lg p-2.5">
                                  {expandedDetail.messages.map((m) => (
                                    <div key={m.id} className="text-[11px]">
                                      <span className="font-semibold text-neutral-800">
                                        {m.senderName}:{' '}
                                      </span>
                                      <span className="text-neutral-600">{m.body}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">Timestamp</th>
                  <th className="py-3 px-4 font-semibold">Action</th>
                  <th className="py-3 px-4 font-semibold">Severity</th>
                  <th className="py-3 px-4 font-semibold">Actor</th>
                  <th className="py-3 px-4 font-semibold">Reference</th>
                  <th className="py-3 px-4 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-neutral-500">
                      Loading audit records...
                    </td>
                  </tr>
                ) : filteredAuditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-neutral-500">
                      No audit records found.
                    </td>
                  </tr>
                ) : (
                  filteredAuditLogs.map((log) => {
                    const ticketTitle =
                      typeof log.metadata?.title === 'string'
                        ? log.metadata.title
                        : null;
                    const summaryParts: string[] = [];
                    if (ticketTitle) summaryParts.push(ticketTitle);
                    if (typeof log.metadata?.category === 'string') {
                      summaryParts.push(log.metadata.category);
                    }
                    if (typeof log.metadata?.priority === 'string') {
                      summaryParts.push(`Priority: ${log.metadata.priority}`);
                    }
                    if (typeof log.metadata?.newStatus === 'string') {
                      summaryParts.push(`Status: ${log.metadata.newStatus}`);
                    }
                    if (typeof log.metadata?.reason === 'string') {
                      summaryParts.push(log.metadata.reason);
                    }
                    const detailsText =
                      summaryParts.join(' · ') ||
                      (Object.keys(log.metadata || {}).length > 0
                        ? JSON.stringify(log.metadata)
                        : '—');

                    return (
                      <tr key={log.id} className="hover:bg-neutral-50">
                        <td className="py-3 px-4 font-mono text-neutral-500 whitespace-nowrap tabular-nums">
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-neutral-900 whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="py-3 px-4 capitalize whitespace-nowrap">
                          <span
                            className={
                              log.severity === 'critical'
                                ? 'text-[#D32027] font-semibold'
                                : log.severity === 'warning'
                                  ? 'text-amber-700 font-medium'
                                  : 'text-neutral-600'
                            }
                          >
                            {log.severity}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-neutral-700 whitespace-nowrap">
                          {log.actorEmail || 'System'}
                        </td>
                        <td className="py-3 px-4 font-mono text-neutral-700 whitespace-nowrap tabular-nums">
                          {log.sessionId || '—'}
                        </td>
                        <td className="py-3 px-4 text-neutral-600 max-w-md truncate">
                          {detailsText}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </main>
  );
}
