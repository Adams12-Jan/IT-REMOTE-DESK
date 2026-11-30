import React from 'react';
import { AlertTriangle, MailCheck, X } from 'lucide-react';
import { Button, Card } from './ui/primitives';

export interface GmailConfirmRequest {
  title: string;
  description: string;
  details?: Array<{ label: string; value: string }>;
  confirmLabel: string;
  variant?: 'primary' | 'dark';
  onConfirm: () => Promise<void> | void;
}

interface GmailConfirmDialogProps {
  request: GmailConfirmRequest | null;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function GmailConfirmDialog({
  request,
  busy = false,
  onCancel,
  onConfirm,
}: GmailConfirmDialogProps) {
  if (!request) return null;

  const isDestructive = request.variant === 'primary';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gmail-confirm-title"
    >
      <Card className="w-full max-w-md p-6 relative space-y-4">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="absolute top-4 right-4 text-neutral-400 hover:text-neutral-700 cursor-pointer"
          aria-label="Cancel action"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-start gap-3">
          <div
            className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
              isDestructive
                ? 'bg-[#D32027]/10 text-[#D32027]'
                : 'bg-neutral-900/10 text-neutral-900'
            }`}
          >
            {isDestructive ? (
              <AlertTriangle className="h-5 w-5" />
            ) : (
              <MailCheck className="h-5 w-5" />
            )}
          </div>
          <div>
            <h2
              id="gmail-confirm-title"
              className="font-display text-base font-bold text-neutral-900"
            >
              {request.title}
            </h2>
            <p className="mt-1 text-xs text-neutral-600 leading-relaxed">
              {request.description}
            </p>
          </div>
        </div>

        {request.details && request.details.length > 0 && (
          <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 space-y-1.5 text-xs">
            {request.details.map((item) => (
              <div key={item.label} className="flex items-start justify-between gap-3">
                <span className="text-neutral-500 shrink-0">{item.label}</span>
                <span className="font-medium text-neutral-900 text-right break-all">
                  {item.value}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant={request.variant ?? 'dark'}
            size="sm"
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Processing...' : request.confirmLabel}
          </Button>
        </div>
      </Card>
    </div>
  );
}
