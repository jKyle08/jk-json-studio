import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { Sidebar } from '@/layouts/Sidebar';
import { useStudioStore } from '@/stores/useStudioStore';

describe('Redesigned macOS Sidebar', () => {
  beforeEach(() => {
    useStudioStore.getState().clearAllDocuments();
    useStudioStore.getState().createDocument({
      name: 'users.json',
      content: '{"greeting":"こんにちは"}',
      sourceType: 'sample',
    });
  });

  it('has a single New Document button, secondary Import/Paste actions, and caches Unicode byte size', () => {
    render(<Sidebar />);

    // Exactly one primary New Document button
    const newDocButtons = screen.getAllByRole('button', { name: /New Document/i });
    expect(newDocButtons).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /New JSON/i })).not.toBeInTheDocument();

    // Secondary creation controls
    expect(screen.getByRole('button', { name: /Import Files/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Paste JSON/i })).toBeInTheDocument();

    // Cached UTF-8 byte size: '{"greeting":"こんにちは"}' is 30 UTF-8 bytes (not 20 UTF-16 chars)
    const doc = Object.values(useStudioStore.getState().temporaryDocuments)[0];
    expect(doc.sizeBytes).toBe(30);
    expect(screen.getByText('30 B')).toBeInTheDocument();

    // Clicking New Document creates a new '{}' document
    fireEvent.click(newDocButtons[0]);
    const allDocs = Object.values(useStudioStore.getState().temporaryDocuments);
    expect(allDocs).toHaveLength(2);
    expect(allDocs.some((d) => d.content === '{}')).toBe(true);
  });

  it('supports document context menu (Rename, Duplicate, Download, Close) and dirty close confirmation', () => {
    const doc = Object.values(useStudioStore.getState().temporaryDocuments)[0];
    useStudioStore.getState().updateDocumentContent(doc.id, '{"modified":true}', true);

    render(<Sidebar />);

    // Validation & dirty indicators are distinct
    expect(screen.getByLabelText('Valid JSON')).toBeInTheDocument();
    expect(screen.getByLabelText('Unsaved changes')).toBeInTheDocument();

    // Open document three-dot menu
    fireEvent.click(screen.getByRole('button', { name: 'Actions for users.json' }));
    const menu = screen.getByRole('menu', { name: 'Document actions for users.json' });
    expect(within(menu).getByRole('menuitem', { name: 'Rename' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Duplicate' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Download' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Close' })).toBeInTheDocument();

    // Duplicate creates a second doc
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Duplicate' }));
    expect(useStudioStore.getState().openDocumentIds).toHaveLength(2);

    // Close modified document triggers confirmation dialog
    fireEvent.click(screen.getByRole('button', { name: 'Actions for users.json' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Close' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Close "users.json"\?/i)).toBeInTheDocument();
  });

  it('keeps Clear All inside the overflow menu, expands Sample Data, and disables ZIP when empty', () => {
    render(<Sidebar />);

    // Clear All is NOT directly visible in heading
    expect(screen.queryByRole('button', { name: /^Clear$/i })).not.toBeInTheDocument();

    // Sample Data is collapsible and opens a new document without replacing existing
    const sampleToggle = screen.getByRole('button', { name: /Sample Data/i });
    expect(sampleToggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(sampleToggle);
    expect(sampleToggle).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Error Response' }));
    expect(useStudioStore.getState().openDocumentIds).toHaveLength(2);

    // Open overflow menu and trigger Clear All Documents with confirmation
    fireEvent.click(screen.getByRole('button', { name: 'Open documents options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Clear All Documents' }));
    expect(screen.getByText(/permanently removes their current in-memory contents/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear All' }));
    expect(useStudioStore.getState().openDocumentIds).toHaveLength(0);

    // Export as ZIP is disabled when no documents are open
    expect(screen.getByRole('button', { name: /Export as ZIP/i })).toBeDisabled();
  });
});
