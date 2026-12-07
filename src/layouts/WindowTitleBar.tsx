import { PanelLeft, PanelRight, Sun, Moon, Monitor } from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { selectActiveDocument } from '@/stores/selectors';
import { BrandMark } from '@/components/brand/BrandMark';
import { cn } from '@/lib/utils';

export function WindowTitleBar() {
  const activeDoc = useStudioStore(selectActiveDocument);
  const activeTool = useStudioStore((s) => s.activeTool);
  const sidebarVisibility = useStudioStore((s) => s.sidebarVisibility);
  const toggleSidebar = useStudioStore((s) => s.toggleSidebar);
  const secondaryPanelVisibility = useStudioStore((s) => s.secondaryPanelVisibility);
  const toggleSecondaryPanel = useStudioStore((s) => s.toggleSecondaryPanel);
  const theme = useStudioStore((s) => s.theme);
  const setTheme = useStudioStore((s) => s.setTheme);

  const cycleTheme = () => {
    if (theme === 'light') setTheme('dark');
    else if (theme === 'dark') setTheme('system');
    else setTheme('light');
  };

  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;
  const themeLabel =
    theme === 'light'
      ? 'Theme: Light (click for Dark)'
      : theme === 'dark'
        ? 'Theme: Dark (click for System)'
        : 'Theme: System (click for Light)';

  return (
    <header
      aria-label="Window Title Bar"
      className="macos-titlebar flex h-10 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3 select-none"
    >
      {/* Left: Visual macOS traffic lights + Sidebar toggle */}
      <div className="flex items-center gap-3 min-w-[140px]">
        <div className="flex items-center gap-1.5" aria-hidden="true">
          <span className="h-3 w-3 rounded-full bg-[#FF5F57] ring-1 ring-black/10" />
          <span className="h-3 w-3 rounded-full bg-[#FEBC2E] ring-1 ring-black/10" />
          <span className="h-3 w-3 rounded-full bg-[#28C840] ring-1 ring-black/10" />
        </div>

        <button
          type="button"
          title={sidebarVisibility ? 'Hide Sidebar (Ctrl+B)' : 'Show Sidebar (Ctrl+B)'}
          aria-label="Toggle Sidebar"
          onClick={() => toggleSidebar()}
          className={cn(
            'flex h-6 w-6 items-center justify-center rounded-[5px] transition-colors cursor-pointer',
            sidebarVisibility
              ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          )}
        >
          <PanelLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      </div>

      {/* Center: Compact JSON Kit identity + Active Document */}
      <div className="flex items-center gap-2 min-w-0 truncate">
        <span className="flex items-center gap-1.5 shrink-0">
          <BrandMark size="xs" />
          <span className="text-[12.5px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            JSON Kit
          </span>
        </span>
        {activeDoc && (
          <>
            <span className="text-[var(--text-muted)]">/</span>
            <span className="flex items-center gap-1.5 truncate font-mono text-[11.5px] text-[var(--text-secondary)]">
              <span className="truncate max-w-[200px] sm:max-w-[300px]">{activeDoc.name}</span>
              {activeDoc.isDirty && (
                <span
                  title="Unsaved changes in session memory"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--warning)] shrink-0"
                />
              )}
            </span>
          </>
        )}
      </div>

      {/* Right: Inspector & Theme Controls */}
      <div className="flex items-center justify-end gap-1 min-w-[140px]">
        {activeTool === 'editor' && (
          <>
            <button
              type="button"
              title={secondaryPanelVisibility ? 'Hide Inspector' : 'Show Inspector'}
              aria-label="Toggle Inspector"
              onClick={() => toggleSecondaryPanel()}
              className={cn(
                'flex h-6 w-6 items-center justify-center rounded-[5px] transition-colors cursor-pointer',
                secondaryPanelVisibility
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              )}
            >
              <PanelRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>

            <div className="mx-1 h-3.5 w-[1px] bg-[var(--border-subtle)]" />
          </>
        )}

        <button
          type="button"
          title={themeLabel}
          aria-label="Toggle Theme"
          onClick={cycleTheme}
          className="flex h-6 w-6 items-center justify-center rounded-[5px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          <ThemeIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      </div>
    </header>
  );
}
