import {
  FolderTree,
  FileCode2,
  SearchCode,
  GitCompareArrows,
  ShieldCheck,
  ArrowLeftRight,
  Braces,
  Sparkles,
  Activity,
  Settings,
} from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import type { ActivityTool } from '@/types';
import { cn } from '@/lib/utils';

const NAV_ITEMS: Array<{ id: ActivityTool; label: string; icon: typeof FileCode2 }> = [
  { id: 'explorer', label: 'Explorer', icon: FolderTree },
  { id: 'editor', label: 'Editor', icon: FileCode2 },
  { id: 'tools', label: 'JSONPath Explorer', icon: SearchCode },
  { id: 'diff', label: 'JSON Diff', icon: GitCompareArrows },
  { id: 'schema', label: 'Schema Validator', icon: ShieldCheck },
  { id: 'converter', label: 'Converters', icon: ArrowLeftRight },
  { id: 'codegen', label: 'Code Generator', icon: Braces },
  { id: 'mock', label: 'Mock Data', icon: Sparkles },
  { id: 'api-inspector', label: 'API Inspector', icon: Activity },
];

export function ActivityBar() {
  const activeTool = useStudioStore((s) => s.activeTool);
  const setActiveTool = useStudioStore((s) => s.setActiveTool);

  return (
    <aside
      aria-label="Activity Bar"
      className="flex h-full w-11 shrink-0 flex-col items-center justify-between border-r border-[var(--border-subtle)] bg-[var(--bg-activity)] py-2 select-none"
    >
      <nav className="flex flex-col items-center gap-1 w-full px-1.5" aria-label="Workspace Tools">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTool === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={item.label}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              onClick={() => setActiveTool(item.id)}
              className={cn(
                'relative flex h-8 w-8 items-center justify-center rounded-[7px] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 cursor-pointer',
                active
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              )}
            >
              <Icon className="h-[16px] w-[16px]" strokeWidth={active ? 2 : 1.7} />
            </button>
          );
        })}
      </nav>

      <div className="flex flex-col items-center gap-1 w-full px-1.5 pt-2 border-t border-[var(--border-subtle)]">
        <button
          type="button"
          title="Settings"
          aria-label="Settings"
          aria-current={activeTool === 'settings' ? 'page' : undefined}
          onClick={() => setActiveTool('settings')}
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-[7px] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 cursor-pointer',
            activeTool === 'settings'
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          )}
        >
          <Settings className="h-[16px] w-[16px]" strokeWidth={activeTool === 'settings' ? 2 : 1.7} />
        </button>
      </div>
    </aside>
  );
}
