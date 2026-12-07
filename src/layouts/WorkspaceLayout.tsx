import { useEffect, useState, type DragEvent } from 'react';
import { Upload } from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { selectHasDirtyDocuments } from '@/stores/selectors';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { FileImportService } from '@/infrastructure/files/FileImportService';
import { WindowTitleBar } from './WindowTitleBar';
import { ActivityBar } from './ActivityBar';
import { Sidebar } from './Sidebar';
import { EditorTabs } from './EditorTabs';
import { SecondaryPanel } from './SecondaryPanel';
import { StatusBar } from './StatusBar';
import { ToastContainer } from '@/components/feedback/ToastContainer';
import { EditorWorkspace } from '@/features/editor/EditorWorkspace';
import { ExplorerWorkspace } from '@/features/explorer/ExplorerWorkspace';
import { DiffWorkspace } from '@/features/diff/DiffWorkspace';
import { SchemaWorkspace } from '@/features/schema/SchemaWorkspace';
import { ConverterWorkspace } from '@/features/converter/ConverterWorkspace';
import { JsonPathWorkspace } from '@/features/jsonpath/JsonPathWorkspace';
import { CodeGenWorkspace } from '@/features/code-generator/CodeGenWorkspace';
import { MockGenWorkspace } from '@/features/mock-generator/MockGenWorkspace';
import { ApiInspectorWorkspace } from '@/features/api-inspector/ApiInspectorWorkspace';
import { SettingsWorkspace } from '@/features/settings/SettingsWorkspace';

export function WorkspaceLayout() {
  const activeTool = useStudioStore((s) => s.activeTool);
  const sidebarVisibility = useStudioStore((s) => s.sidebarVisibility);
  const secondaryPanelVisibility = useStudioStore((s) => s.secondaryPanelVisibility);
  const accentColor = useStudioStore((s) => s.accentColor);
  const density = useStudioStore((s) => s.workspacePreferences.density);
  const resolvedTheme = useResolvedTheme();
  const hasDirty = useStudioStore(selectHasDirtyDocuments);
  const toggleSidebar = useStudioStore((s) => s.toggleSidebar);
  const toggleSecondaryPanel = useStudioStore((s) => s.toggleSecondaryPanel);
  const createDocument = useStudioStore((s) => s.createDocument);
  const setActiveTool = useStudioStore((s) => s.setActiveTool);
  const notify = useStudioStore((s) => s.notify);

  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  // Sync resolved light/dark theme, accent color, and density on root HTML element
  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.dataset.theme = resolvedTheme;
  }, [resolvedTheme]);

  useEffect(() => {
    const root = document.documentElement;
    if (accentColor === 'blue') {
      delete root.dataset.accent;
    } else {
      root.dataset.accent = accentColor;
    }
  }, [accentColor]);

  useEffect(() => {
    const root = document.documentElement;
    if (density === 'comfortable') {
      delete root.dataset.density;
    } else {
      root.dataset.density = density;
    }
  }, [density]);

  // Warn user before browser refresh/close if temporary documents have unsaved edits
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasDirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasDirty]);

  // Global keyboard shortcuts (Ctrl/Cmd+B sidebar, Ctrl/Cmd+Alt+I inspector, Ctrl/Cmd+, settings)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 'b' && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        toggleSidebar();
      } else if (key === 'i' && e.altKey && !e.shiftKey) {
        e.preventDefault();
        toggleSecondaryPanel();
      } else if (e.key === ',' && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        setActiveTool('settings');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleSidebar, toggleSecondaryPanel, setActiveTool]);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      setIsDraggingFiles(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (e.currentTarget === e.target) {
      setIsDraggingFiles(false);
    }
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFiles(false);

    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;

    const results = await FileImportService.importFiles(files);
    let okCount = 0;
    for (const rec of results) {
      if (rec.ok) {
        okCount++;
        createDocument({
          name: rec.filename,
          content: rec.content,
          format: rec.format,
          parseMode: rec.parseMode,
          sourceType: 'import',
        });
      } else {
        notify('error', `Import failed: ${rec.filename}`, rec.error);
      }
    }
    if (okCount > 0) {
      setActiveTool('editor');
      notify('success', 'Files imported', `Loaded ${okCount} file(s) via drag-and-drop.`);
    }
  };

  const renderMainContent = () => {
    switch (activeTool) {
      case 'editor':
        return <EditorWorkspace />;
      case 'explorer':
        return <ExplorerWorkspace />;
      case 'tools':
        return <JsonPathWorkspace />;
      case 'diff':
        return <DiffWorkspace />;
      case 'schema':
        return <SchemaWorkspace />;
      case 'converter':
        return <ConverterWorkspace />;
      case 'codegen':
        return <CodeGenWorkspace />;
      case 'mock':
        return <MockGenWorkspace />;
      case 'api-inspector':
        return <ApiInspectorWorkspace />;
      case 'settings':
        return <SettingsWorkspace />;
      default:
        return <EditorWorkspace />;
    }
  };

  return (
    <div
      className="relative flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <WindowTitleBar />

      {/* Main Horizontal Shell */}
      <div className="relative flex flex-1 min-h-0 min-w-0">
        <ActivityBar />

        {/* Responsive Sidebar: inline on md+, fixed overlay drawer on small screens (no h-full conflict) */}
        {sidebarVisibility && (
          <>
            <div
              className="fixed inset-0 top-10 bottom-6 z-30 bg-black/25 md:hidden"
              onClick={() => toggleSidebar(false)}
              aria-hidden="true"
            />
            <div className="fixed left-11 top-10 bottom-6 z-40 flex min-h-0 md:static md:z-auto md:h-full">
              <Sidebar />
            </div>
          </>
        )}

        {/* Center Editor + Tool Column */}
        <main className="flex flex-1 flex-col min-w-0 min-h-0 bg-[var(--bg-surface)]">
          {activeTool !== 'settings' && <EditorTabs />}

          <div className="relative flex flex-1 min-h-0 min-w-0">
            <div className="flex flex-1 flex-col min-w-0 min-h-0">
              {renderMainContent()}
            </div>

            {/* Responsive Inspector: inline on lg+, toggleable drawer on smaller widths */}
            {activeTool === 'editor' && secondaryPanelVisibility && (
              <>
                <div
                  className="fixed inset-0 top-10 bottom-6 z-30 bg-black/25 lg:hidden"
                  onClick={() => toggleSecondaryPanel(false)}
                  aria-hidden="true"
                />
                <div className="fixed right-0 top-10 bottom-6 z-40 flex min-h-0 lg:static lg:z-auto lg:h-full">
                  <SecondaryPanel />
                </div>
              </>
            )}
          </div>
        </main>
      </div>

      <StatusBar />
      <ToastContainer />

      {/* Drag-and-Drop Overlay */}
      {isDraggingFiles && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[3px]">
          <div className="macos-sheet flex flex-col items-center gap-2 rounded-[14px] border-2 border-dashed border-[var(--accent)] bg-[var(--bg-surface-elevated)] px-10 py-8">
            <Upload className="h-7 w-7 text-[var(--accent)]" />
            <div className="text-sm font-semibold">Drop files to import into temporary memory</div>
            <div className="text-xs text-[var(--text-secondary)]">
              Supports .json, .jsonc, .yaml, .yml, .csv, .xml, .txt (local only)
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
