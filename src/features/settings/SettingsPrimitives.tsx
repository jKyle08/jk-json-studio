import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function SettingsGroup({
  title,
  footer,
  children,
}: {
  title?: string;
  footer?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-1.5">
      {title && (
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {title}
        </h2>
      )}
      <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)] overflow-hidden">
        {children}
      </div>
      {footer && (
        <p className="px-1 text-[11px] text-[var(--text-muted)] leading-relaxed">{footer}</p>
      )}
    </section>
  );
}

export function SettingRow({
  label,
  description,
  badge,
  children,
  className,
}: {
  label: string;
  description: string;
  badge?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-4 px-4 transition-colors',
        className
      )}
      style={{ paddingTop: 'var(--ui-row-py, 0.75rem)', paddingBottom: 'var(--ui-row-py, 0.75rem)' }}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-[var(--text-primary)]">{label}</span>
          {badge && (
            <span className="rounded bg-[var(--bg-surface-secondary)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
              {badge}
            </span>
          )}
        </div>
        <div className="mt-0.5 text-[11px] text-[var(--text-secondary)] leading-snug">
          {description}
        </div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function ShortcutKeycaps({ keys }: { keys: string[] }) {
  return (
    <div className="flex items-center gap-1 shrink-0" aria-label={keys.join(' + ')}>
      {keys.map((key, idx) => (
        <span key={`${key}-${idx}`} className="inline-flex items-center gap-1">
          <kbd className="inline-flex min-w-[24px] items-center justify-center rounded-[5px] border border-[var(--border-strong)] bg-[var(--bg-surface-secondary)] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[var(--text-primary)] shadow-[0_1px_0_var(--border-subtle)]">
            {key}
          </kbd>
          {idx < keys.length - 1 && (
            <span className="text-[10px] text-[var(--text-muted)]">+</span>
          )}
        </span>
      ))}
    </div>
  );
}
