import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import App from '@/app/App';
import { useStudioStore } from '@/stores/useStudioStore';

// Mock Monaco Editor in jsdom component tests (real Monaco runs in Playwright E2E)
vi.mock('@monaco-editor/react', () => ({
  default: ({ value, onChange }: { value?: string; onChange?: (v: string) => void }) => (
    <textarea
      data-testid="mock-monaco-editor"
      value={value ?? ''}
      onChange={(e) => onChange?.(e.target.value)}
    />
  ),
  DiffEditor: ({ original, modified }: { original?: string; modified?: string }) => (
    <div data-testid="mock-monaco-diff">
      <pre>{original}</pre>
      <pre>{modified}</pre>
    </div>
  ),
  loader: { config: vi.fn() },
}));

vi.mock('@/features/editor/monacoSetup', () => ({
  setupLocalMonaco: vi.fn(),
}));

describe('JSON Kit IDE Shell', () => {
  beforeEach(() => {
    useStudioStore.getState().setActiveTool('editor');
  });

  it('renders IDE shell, ephemeral memory notice, and switches between all modules', () => {
    render(<App />);

    expect(screen.getAllByText('JSON Kit').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByRole('img', { name: 'JSON Kit logo (JK.)' }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Temporary Memory Only/i)).toBeInTheDocument();
    expect(screen.getByText(/Local-only • Ephemeral Memory/i)).toBeInTheDocument();
    const footerLink = screen.getByRole('link', { name: 'jko.tech' });
    expect(footerLink).toHaveAttribute('href', 'https://jko.tech');
    expect(footerLink).toHaveAttribute('target', '_blank');
    expect(screen.getByText(/Powered by/i)).toBeInTheDocument();
    expect(screen.getByTestId('mock-monaco-editor')).toBeInTheDocument();

    const activityBar = screen.getByLabelText('Activity Bar');

    // Switch to Explorer
    fireEvent.click(within(activityBar).getByRole('button', { name: 'Explorer' }));
    expect(screen.getByText('Tree View')).toBeInTheDocument();
    expect(screen.getByText('Table View')).toBeInTheDocument();

    // Switch to JSON Diff
    fireEvent.click(within(activityBar).getByRole('button', { name: 'JSON Diff' }));
    expect(screen.getByText('JSON Diff')).toBeInTheDocument();

    // Switch to Schema Validator
    fireEvent.click(within(activityBar).getByRole('button', { name: 'Schema Validator' }));
    expect(screen.getByText('JSON Schema Validator')).toBeInTheDocument();

    // Switch to Converters
    fireEvent.click(within(activityBar).getByRole('button', { name: 'Converters' }));
    expect(screen.getByText('JSON Converter')).toBeInTheDocument();

    // Switch to Code Generator
    fireEvent.click(within(activityBar).getByRole('button', { name: 'Code Generator' }));
    expect(screen.getByText('Code Generator')).toBeInTheDocument();

    // Switch to Mock Data
    fireEvent.click(within(activityBar).getByRole('button', { name: 'Mock Data' }));
    expect(screen.getByText('Mock Data Generator')).toBeInTheDocument();

    // Switch to API Inspector
    fireEvent.click(within(activityBar).getByRole('button', { name: 'API Inspector' }));
    expect(screen.getByText('API Response Inspector')).toBeInTheDocument();

    // Switch to Settings
    fireEvent.click(within(activityBar).getByRole('button', { name: 'Settings' }));
    expect(screen.getByText(/Zero Document Persistence Guarantee/i)).toBeInTheDocument();
  });

  it('creates new temporary tabs from the tab bar', () => {
    render(<App />);
    const initialTabs = screen.getAllByRole('tab').length;
    fireEvent.click(screen.getByRole('button', { name: 'New Tab' }));
    expect(screen.getAllByRole('tab').length).toBe(initialTabs + 1);
  });

  it('renders macOS title bar with no Bottom Panel or Terminal, contextual Inspector, and theme switching', () => {
    render(<App />);

    expect(screen.getByLabelText('Window Title Bar')).toBeInTheDocument();
    expect(screen.queryByLabelText('JSON Operations Panel')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Toggle Bottom Panel' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Terminal/i)).not.toBeInTheDocument();

    // Right Inspector is visible in Editor and hidden when switching tools
    expect(screen.getByLabelText('Secondary Inspector Panel')).toBeInTheDocument();
    const activityBar = screen.getByLabelText('Activity Bar');
    fireEvent.click(within(activityBar).getByRole('button', { name: 'Explorer' }));
    expect(screen.queryByLabelText('Secondary Inspector Panel')).not.toBeInTheDocument();
    fireEvent.click(within(activityBar).getByRole('button', { name: 'Editor' }));
    expect(screen.getByLabelText('Secondary Inspector Panel')).toBeInTheDocument();

    // Default theme is Light; cycling switches to Dark and System
    expect(useStudioStore.getState().theme).toBe('light');
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Theme' }));
    expect(useStudioStore.getState().theme).toBe('dark');
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Theme' }));
    expect(useStudioStore.getState().theme).toBe('system');
  });

  it('displays inline editor syntax diagnostics and navigates to error location on click', () => {
    const store = useStudioStore.getState();
    const invalidDoc = store.createDocument({
      name: 'broken.json',
      content: '{\n  "a": \n}',
      sourceType: 'new',
    });

    const { unmount } = render(<App />);

    const alertRegion = screen.getByRole('alert', { name: 'Syntax diagnostics' });
    expect(alertRegion).toBeInTheDocument();
    const errorBtn = within(alertRegion).getAllByRole('button')[0];
    fireEvent.click(errorBtn);

    const nav = useStudioStore.getState().pendingNavigation;
    expect(nav).not.toBeNull();
    expect(nav?.documentId).toBe(invalidDoc.id);
    expect(nav?.line).toBeGreaterThanOrEqual(1);

    unmount();
    useStudioStore.getState().closeDocument(invalidDoc.id);
  });
});
