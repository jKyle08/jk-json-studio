import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { cn } from '@/lib/utils';

export function ToastContainer() {
  const toasts = useStudioStore((s) => s.toasts);
  const dismissToast = useStudioStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-9 right-4 z-50 flex flex-col gap-2 max-w-xs pointer-events-none"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'error'
              ? AlertCircle
              : toast.type === 'warning'
                ? AlertTriangle
                : Info;

        return (
          <div
            key={toast.id}
            role="status"
            className="pointer-events-auto macos-popover flex items-start gap-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/95 px-3 py-2.5 text-xs text-[var(--text-primary)] backdrop-blur-md"
          >
            <Icon
              className={cn(
                'h-4 w-4 shrink-0 mt-0.5',
                toast.type === 'success' && 'text-[var(--success)]',
                toast.type === 'error' && 'text-[var(--danger)]',
                toast.type === 'warning' && 'text-[var(--warning)]',
                toast.type === 'info' && 'text-[var(--accent)]'
              )}
            />
            <div className="flex-1 min-w-0">
              <div className="font-medium leading-tight">{toast.title}</div>
              {toast.description && (
                <div className="mt-0.5 text-[11px] text-[var(--text-secondary)] break-words">
                  {toast.description}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
