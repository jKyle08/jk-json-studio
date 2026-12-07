export type ShortcutCategory = 'Workspace' | 'Editor' | 'Formatting & Diagnostics';

export interface KeyboardShortcutDefinition {
  id: string;
  /** Canonical normalized key combo used to enforce uniqueness (e.g. 'mod+b') */
  combo: string;
  /** Human-readable keycaps displayed in Settings */
  keys: string[];
  label: string;
  description: string;
  category: ShortcutCategory;
}

export const KEYBOARD_SHORTCUTS: KeyboardShortcutDefinition[] = [
  // Workspace
  {
    id: 'workspace.toggle-sidebar',
    combo: 'mod+b',
    keys: ['Ctrl/Cmd', 'B'],
    label: 'Toggle Sidebar',
    description: 'Show or hide the session files sidebar.',
    category: 'Workspace',
  },
  {
    id: 'workspace.toggle-inspector',
    combo: 'mod+alt+i',
    keys: ['Ctrl/Cmd', 'Alt', 'I'],
    label: 'Toggle Secondary Inspector',
    description: 'Show or hide the contextual property inspector panel in the Editor.',
    category: 'Workspace',
  },
  {
    id: 'workspace.open-settings',
    combo: 'mod+,',
    keys: ['Ctrl/Cmd', ','],
    label: 'Open Settings',
    description: 'Jump directly to JSON Kit preferences and settings.',
    category: 'Workspace',
  },
  {
    id: 'workspace.dismiss',
    combo: 'escape',
    keys: ['Esc'],
    label: 'Close Menu or Dialog',
    description: 'Dismiss open context menus, popovers, or confirmation sheets.',
    category: 'Workspace',
  },

  // Formatting & Diagnostics
  {
    id: 'editor.format',
    combo: 'shift+alt+f',
    keys: ['Shift', 'Alt', 'F'],
    label: 'Format JSON Document',
    description: 'Pretty-print the active JSON document using your configured indentation.',
    category: 'Formatting & Diagnostics',
  },
  {
    id: 'editor.minify',
    combo: 'shift+alt+m',
    keys: ['Shift', 'Alt', 'M'],
    label: 'Minify JSON Document',
    description: 'Compress the active JSON document into compact single-line output.',
    category: 'Formatting & Diagnostics',
  },
  {
    id: 'editor.sort-keys',
    combo: 'shift+alt+s',
    keys: ['Shift', 'Alt', 'S'],
    label: 'Sort Object Keys',
    description: 'Recursively sort all object keys in the active JSON document.',
    category: 'Formatting & Diagnostics',
  },
  {
    id: 'editor.next-error',
    combo: 'f8',
    keys: ['F8'],
    label: 'Go to Next Syntax Error',
    description: 'Jump the cursor to the next syntax diagnostic in the active document.',
    category: 'Formatting & Diagnostics',
  },

  // Editor
  {
    id: 'editor.toggle-word-wrap',
    combo: 'alt+z',
    keys: ['Alt', 'Z'],
    label: 'Toggle Word Wrap',
    description: 'Switch long-line wrapping on or off inside the JSON editor.',
    category: 'Editor',
  },
  {
    id: 'editor.find',
    combo: 'mod+f',
    keys: ['Ctrl/Cmd', 'F'],
    label: 'Find in Document',
    description: 'Open the inline editor search bar to locate text in the active tab.',
    category: 'Editor',
  },
  {
    id: 'editor.replace',
    combo: 'mod+h',
    keys: ['Ctrl/Cmd', 'H'],
    label: 'Find and Replace',
    description: 'Open inline find-and-replace inside the JSON editor.',
    category: 'Editor',
  },
];

/**
 * Returns any duplicate normalized shortcut combos in a shortcut list.
 * Used in tests and diagnostics to guarantee zero duplicate assignments.
 */
export function findDuplicateShortcuts(
  shortcuts: KeyboardShortcutDefinition[] = KEYBOARD_SHORTCUTS
): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const item of shortcuts) {
    const normalized = item.combo.trim().toLowerCase();
    if (seen.has(normalized)) {
      duplicates.add(normalized);
    } else {
      seen.add(normalized);
    }
  }
  return Array.from(duplicates);
}
