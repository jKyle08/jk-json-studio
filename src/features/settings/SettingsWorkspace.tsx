import { useMemo, useState, type ReactNode } from 'react';
import {
  Palette,
  Code2,
  Braces,
  Layout,
  Keyboard,
  Info,
  RotateCcw,
  ShieldCheck,
  Sun,
  Moon,
  Monitor,
  Search,
  X,
  Check,
  Cpu,
  Lock,
  Minus,
  Plus,
} from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import type {
  AccentColor,
  DefaultWorkspaceTool,
  ExplorerViewMode,
  InterfaceDensity,
  ThemeMode,
} from '@/types';
import { KEYBOARD_SHORTCUTS, type ShortcutCategory } from '@/constants/shortcuts';
import { Button } from '@/components/ui/Button';
import { BrandMark } from '@/components/brand/BrandMark';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { Badge } from '@/components/ui/Badge';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { SettingRow, SettingsGroup, ShortcutKeycaps } from './SettingsPrimitives';
import { cn } from '@/lib/utils';

export type SettingsSection =
  | 'appearance'
  | 'editor'
  | 'json'
  | 'workspace'
  | 'shortcuts'
  | 'about';

const APP_VERSION = '1.0.0';

const SECTIONS: Array<{
  id: SettingsSection;
  label: string;
  icon: typeof Palette;
  badgeColor: string;
}> = [
  { id: 'appearance', label: 'Appearance', icon: Palette, badgeColor: 'bg-[#007AFF]' },
  { id: 'editor', label: 'Editor', icon: Code2, badgeColor: 'bg-[#5856D6]' },
  { id: 'json', label: 'JSON', icon: Braces, badgeColor: 'bg-[#FF9500]' },
  { id: 'workspace', label: 'Workspace', icon: Layout, badgeColor: 'bg-[#30A46C]' },
  { id: 'shortcuts', label: 'Keyboard Shortcuts', icon: Keyboard, badgeColor: 'bg-[#AF52DE]' },
  { id: 'about', label: 'About', icon: Info, badgeColor: 'bg-[#6E6E73]' },
];

const ACCENT_OPTIONS: Array<{ id: AccentColor; label: string; swatch: string }> = [
  { id: 'blue', label: 'Blue', swatch: '#007AFF' },
  { id: 'purple', label: 'Purple', swatch: '#AF52DE' },
  { id: 'pink', label: 'Pink', swatch: '#FF2D55' },
  { id: 'orange', label: 'Orange', swatch: '#FF9500' },
  { id: 'green', label: 'Green', swatch: '#28A745' },
  { id: 'graphite', label: 'Graphite', swatch: '#6E6E73' },
];

const DEFAULT_WORKSPACE_OPTIONS: Array<{ value: DefaultWorkspaceTool; label: string }> = [
  { value: 'editor', label: 'JSON Editor' },
  { value: 'explorer', label: 'JSON Explorer' },
  { value: 'tools', label: 'JSONPath Explorer' },
  { value: 'diff', label: 'JSON Diff' },
  { value: 'schema', label: 'Schema Validator' },
  { value: 'converter', label: 'Converters' },
  { value: 'codegen', label: 'Code Generator' },
  { value: 'mock', label: 'Mock Data Generator' },
  { value: 'api-inspector', label: 'API Response Inspector' },
];

const SUPPORTED_FORMATS = [
  { ext: '.json', name: 'JSON', detail: 'Strict RFC 8259 JSON editing, formatting, and validation' },
  { ext: '.jsonc', name: 'JSONC', detail: 'JSON with single/multi-line comments and trailing commas' },
  { ext: '.yaml / .yml', name: 'YAML', detail: 'Bidirectional conversion and file import' },
  { ext: '.csv', name: 'CSV', detail: 'Tabular import, conversion, and delimiter configuration' },
  { ext: '.xml', name: 'XML', detail: 'Structured XML import and JSON conversion' },
  { ext: 'Draft 2020-12', name: 'JSON Schema', detail: 'Local schema generation and validation via Ajv' },
  { ext: '.zip', name: 'ZIP Archive', detail: 'Batch export of temporary session documents' },
];

const SHORTCUT_CATEGORIES: ShortcutCategory[] = [
  'Workspace',
  'Formatting & Diagnostics',
  'Editor',
];

interface SearchableSettingItem {
  id: string;
  section: SettingsSection;
  sectionLabel: string;
  title: string;
  description: string;
  keywords: string;
  render: () => ReactNode;
}

export function SettingsWorkspace() {
  const theme = useStudioStore((s) => s.theme);
  const setTheme = useStudioStore((s) => s.setTheme);
  const accentColor = useStudioStore((s) => s.accentColor);
  const setAccentColor = useStudioStore((s) => s.setAccentColor);
  const prefs = useStudioStore((s) => s.editorPreferences);
  const updateEditorPreferences = useStudioStore((s) => s.updateEditorPreferences);
  const jsonPrefs = useStudioStore((s) => s.jsonPreferences);
  const updateJsonPreferences = useStudioStore((s) => s.updateJsonPreferences);
  const workspacePrefs = useStudioStore((s) => s.workspacePreferences);
  const updateWorkspacePreferences = useStudioStore((s) => s.updateWorkspacePreferences);
  const sidebarVisibility = useStudioStore((s) => s.sidebarVisibility);
  const toggleSidebar = useStudioStore((s) => s.toggleSidebar);
  const secondaryPanelVisibility = useStudioStore((s) => s.secondaryPanelVisibility);
  const toggleSecondaryPanel = useStudioStore((s) => s.toggleSecondaryPanel);
  const resetSettings = useStudioStore((s) => s.resetSettings);
  const notify = useStudioStore((s) => s.notify);

  const [section, setSection] = useState<SettingsSection>('appearance');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const clampFontSize = (next: number) => Math.max(10, Math.min(24, next));

  const searchableItems = useMemo<SearchableSettingItem[]>(
    () => [
      // Appearance
      {
        id: 'appearance.theme',
        section: 'appearance',
        sectionLabel: 'Appearance',
        title: 'Theme',
        description: 'Choose Light, Dark, or System appearance.',
        keywords: 'theme light dark system appearance mode color',
        render: () => (
          <SettingRow
            label="Theme"
            description="Choose Light, Dark, or follow your operating system appearance."
            badge="Appearance"
          >
            <SegmentedControl<ThemeMode>
              ariaLabel="Theme Mode"
              value={theme}
              onChange={setTheme}
              options={[
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
                { value: 'system', label: 'System' },
              ]}
            />
          </SettingRow>
        ),
      },
      {
        id: 'appearance.accent',
        section: 'appearance',
        sectionLabel: 'Appearance',
        title: 'Accent Color',
        description: 'Customize highlight and control accent color across the studio.',
        keywords: 'accent color blue purple pink orange green graphite highlight',
        render: () => (
          <SettingRow
            label="Accent Color"
            description="Applies to active tabs, toggles, selections, and focus rings."
            badge="Appearance"
          >
            <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Accent Color">
              {ACCENT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={accentColor === opt.id}
                  aria-label={`Accent ${opt.label}`}
                  title={opt.label}
                  onClick={() => setAccentColor(opt.id)}
                  className={cn(
                    'flex h-5 w-5 items-center justify-center rounded-full transition-transform cursor-pointer',
                    accentColor === opt.id
                      ? 'ring-2 ring-offset-2 ring-offset-[var(--bg-surface)] ring-[var(--text-primary)] scale-105'
                      : 'hover:scale-110'
                  )}
                  style={{ backgroundColor: opt.swatch }}
                >
                  {accentColor === opt.id && <Check className="h-3 w-3 text-white stroke-[3]" />}
                </button>
              ))}
            </div>
          </SettingRow>
        ),
      },

      // Editor
      {
        id: 'editor.fontSize',
        section: 'editor',
        sectionLabel: 'Editor',
        title: 'Font Size',
        description: 'Editor monospace font size in pixels (10–24px).',
        keywords: 'font size text px editor monospace',
        render: () => (
          <SettingRow label="Font Size (px)" description="Editor monospace font size (10–24px)" badge="Editor">
            <div className="flex items-center gap-1">
              <Button
                variant="secondary"
                size="xs"
                aria-label="Decrease Font Size"
                onClick={() => updateEditorPreferences({ fontSize: clampFontSize(prefs.fontSize - 1) })}
              >
                <Minus className="h-3 w-3" />
              </Button>
              <Input
                type="number"
                aria-label="Font Size"
                min={10}
                max={24}
                value={prefs.fontSize}
                onChange={(e) =>
                  updateEditorPreferences({ fontSize: clampFontSize(Number(e.target.value) || 13) })
                }
                className="w-16 text-center font-mono"
              />
              <Button
                variant="secondary"
                size="xs"
                aria-label="Increase Font Size"
                onClick={() => updateEditorPreferences({ fontSize: clampFontSize(prefs.fontSize + 1) })}
              >
                <Plus className="h-3 w-3" />
              </Button>
            </div>
          </SettingRow>
        ),
      },
      {
        id: 'editor.fontFamily',
        section: 'editor',
        sectionLabel: 'Editor',
        title: 'Font Family',
        description: 'Local system monospace font stack.',
        keywords: 'font family monospace sfmono consolas typeface',
        render: () => (
          <SettingRow label="Font Family" description="Local system monospace stack" badge="Editor">
            <Input
              aria-label="Font Family"
              value={prefs.fontFamily}
              onChange={(e) => updateEditorPreferences({ fontFamily: e.target.value })}
              className="w-52 font-mono text-[11px]"
            />
          </SettingRow>
        ),
      },
      {
        id: 'editor.tabSize',
        section: 'editor',
        sectionLabel: 'Editor',
        title: 'Tab Size',
        description: 'Number of spaces per indentation level in the editor.',
        keywords: 'tab size indent spaces width 2 4 8',
        render: () => (
          <SettingRow label="Tab Size" description="Spaces per indentation level" badge="Editor">
            <SegmentedControl<'2' | '4' | '8'>
              ariaLabel="Tab Size"
              value={String(prefs.tabSize) as '2' | '4' | '8'}
              onChange={(v) => updateEditorPreferences({ tabSize: Number(v) })}
              options={[
                { value: '2', label: '2' },
                { value: '4', label: '4' },
                { value: '8', label: '8' },
              ]}
            />
          </SettingRow>
        ),
      },
      {
        id: 'editor.insertSpaces',
        section: 'editor',
        sectionLabel: 'Editor',
        title: 'Insert Spaces',
        description: 'Use spaces instead of tab characters when indenting.',
        keywords: 'insert spaces tabs indentation',
        render: () => (
          <SettingRow label="Insert Spaces" description="Use spaces instead of tab characters" badge="Editor">
            <Switch
              checked={prefs.insertSpaces}
              onChange={(v) => updateEditorPreferences({ insertSpaces: v })}
              ariaLabel="Insert Spaces"
            />
          </SettingRow>
        ),
      },
      {
        id: 'editor.wordWrap',
        section: 'editor',
        sectionLabel: 'Editor',
        title: 'Word Wrap',
        description: 'Wrap long JSON lines inside the editor viewport.',
        keywords: 'word wrap lines overflow editor',
        render: () => (
          <SettingRow label="Word Wrap" description="Wrap long JSON lines inside viewport" badge="Editor">
            <Switch
              checked={prefs.wordWrap === 'on'}
              onChange={(v) => updateEditorPreferences({ wordWrap: v ? 'on' : 'off' })}
              ariaLabel="Word Wrap"
            />
          </SettingRow>
        ),
      },
      {
        id: 'editor.minimap',
        section: 'editor',
        sectionLabel: 'Editor',
        title: 'Minimap',
        description: 'Show code overview minimap on the right side of the editor.',
        keywords: 'minimap overview scroll map',
        render: () => (
          <SettingRow label="Minimap" description="Show code overview minimap" badge="Editor">
            <Switch
              checked={prefs.minimap}
              onChange={(v) => updateEditorPreferences({ minimap: v })}
              ariaLabel="Show Minimap"
            />
          </SettingRow>
        ),
      },
      {
        id: 'editor.lineNumbers',
        section: 'editor',
        sectionLabel: 'Editor',
        title: 'Line Numbers',
        description: 'Configure gutter line numbering style.',
        keywords: 'line numbers gutter relative off on',
        render: () => (
          <SettingRow label="Line Numbers" description="Gutter line numbering style" badge="Editor">
            <SegmentedControl<'on' | 'relative' | 'off'>
              ariaLabel="Line Numbers"
              value={prefs.lineNumbers}
              onChange={(v) => updateEditorPreferences({ lineNumbers: v })}
              options={[
                { value: 'on', label: 'On' },
                { value: 'relative', label: 'Relative' },
                { value: 'off', label: 'Off' },
              ]}
            />
          </SettingRow>
        ),
      },
      {
        id: 'editor.formatOnPaste',
        section: 'editor',
        sectionLabel: 'Editor',
        title: 'Format on Paste',
        description: 'Automatically format valid JSON when pasting into the editor.',
        keywords: 'format on paste auto format automatic',
        render: () => (
          <SettingRow
            label="Format on Paste"
            description="Automatically format valid JSON when pasting"
            badge="Editor"
          >
            <Switch
              checked={prefs.formatOnPaste}
              onChange={(v) => updateEditorPreferences({ formatOnPaste: v })}
              ariaLabel="Format on Paste"
            />
          </SettingRow>
        ),
      },
      {
        id: 'editor.formatOnType',
        section: 'editor',
        sectionLabel: 'Editor',
        title: 'Format on Type',
        description: 'Automatically adjust indentation and formatting while typing.',
        keywords: 'format on type auto format automatic typing',
        render: () => (
          <SettingRow
            label="Format on Type"
            description="Automatically format lines as you type"
            badge="Editor"
          >
            <Switch
              checked={prefs.formatOnType}
              onChange={(v) => updateEditorPreferences({ formatOnType: v })}
              ariaLabel="Format on Type"
            />
          </SettingRow>
        ),
      },
      {
        id: 'editor.bracketPairColorization',
        section: 'editor',
        sectionLabel: 'Editor',
        title: 'Bracket Pair Colorization',
        description: 'Colorize matching curly braces and square brackets.',
        keywords: 'bracket pair colorization braces matching',
        render: () => (
          <SettingRow
            label="Bracket Pair Colorization"
            description="Highlight nested braces and brackets with matching colors"
            badge="Editor"
          >
            <Switch
              checked={prefs.bracketPairColorization}
              onChange={(v) => updateEditorPreferences({ bracketPairColorization: v })}
              ariaLabel="Bracket Pair Colorization"
            />
          </SettingRow>
        ),
      },
      {
        id: 'editor.folding',
        section: 'editor',
        sectionLabel: 'Editor',
        title: 'Code Folding',
        description: 'Allow collapsing and expanding JSON objects and arrays in the gutter.',
        keywords: 'code folding collapse expand gutter',
        render: () => (
          <SettingRow
            label="Code Folding"
            description="Enable collapsible JSON objects and arrays"
            badge="Editor"
          >
            <Switch
              checked={prefs.folding}
              onChange={(v) => updateEditorPreferences({ folding: v })}
              ariaLabel="Code Folding"
            />
          </SettingRow>
        ),
      },
      {
        id: 'editor.autoClosingBrackets',
        section: 'editor',
        sectionLabel: 'Editor',
        title: 'Auto-Closing Brackets',
        description: 'Automatically insert closing braces and brackets when typing.',
        keywords: 'auto closing brackets pairs braces',
        render: () => (
          <SettingRow
            label="Auto-Closing Brackets"
            description="Automatically close braces and brackets as you type"
            badge="Editor"
          >
            <Switch
              checked={prefs.autoClosingBrackets === 'always'}
              onChange={(v) =>
                updateEditorPreferences({ autoClosingBrackets: v ? 'always' : 'never' })
              }
              ariaLabel="Auto-Closing Brackets"
            />
          </SettingRow>
        ),
      },
      {
        id: 'editor.renderWhitespace',
        section: 'editor',
        sectionLabel: 'Editor',
        title: 'Render Whitespace',
        description: 'Control when invisible whitespace characters are displayed.',
        keywords: 'whitespace spaces invisible characters render',
        render: () => (
          <SettingRow
            label="Render Whitespace"
            description="Show invisible space and tab markers"
            badge="Editor"
          >
            <SegmentedControl<'none' | 'selection' | 'all'>
              ariaLabel="Render Whitespace"
              value={prefs.renderWhitespace}
              onChange={(v) => updateEditorPreferences({ renderWhitespace: v })}
              options={[
                { value: 'none', label: 'None' },
                { value: 'selection', label: 'Selection' },
                { value: 'all', label: 'All' },
              ]}
            />
          </SettingRow>
        ),
      },
      {
        id: 'editor.smoothScrolling',
        section: 'editor',
        sectionLabel: 'Editor',
        title: 'Smooth Scrolling',
        description: 'Animate editor scroll transitions smoothly.',
        keywords: 'smooth scrolling animation editor',
        render: () => (
          <SettingRow
            label="Smooth Scrolling"
            description="Enable animated smooth scroll inside the editor"
            badge="Editor"
          >
            <Switch
              checked={prefs.smoothScrolling}
              onChange={(v) => updateEditorPreferences({ smoothScrolling: v })}
              ariaLabel="Smooth Scrolling"
            />
          </SettingRow>
        ),
      },

      // JSON Preferences
      {
        id: 'json.defaultIndentation',
        section: 'json',
        sectionLabel: 'JSON',
        title: 'Default Indentation',
        description: 'Default space width used when formatting or exporting JSON.',
        keywords: 'json default indentation spaces export 2 4',
        render: () => (
          <SettingRow
            label="Default Indentation"
            description="Spaces used when formatting and exporting JSON"
            badge="JSON"
          >
            <SegmentedControl<'2' | '4'>
              ariaLabel="Default JSON Indentation"
              value={String(jsonPrefs.defaultIndentation) as '2' | '4'}
              onChange={(v) => updateJsonPreferences({ defaultIndentation: Number(v) as 2 | 4 })}
              options={[
                { value: '2', label: '2 spaces' },
                { value: '4', label: '4 spaces' },
              ]}
            />
          </SettingRow>
        ),
      },
      {
        id: 'json.defaultParseMode',
        section: 'json',
        sectionLabel: 'JSON',
        title: 'Default Parsing Mode',
        description: 'Default parser mode applied to newly created JSON documents.',
        keywords: 'parse mode strict json jsonc comments trailing commas',
        render: () => (
          <SettingRow
            label="Default Parsing Mode"
            description="Parser mode applied to newly created documents"
            badge="JSON"
          >
            <SegmentedControl<'json' | 'jsonc'>
              ariaLabel="Default Parsing Mode"
              value={jsonPrefs.defaultParseMode}
              onChange={(v) => updateJsonPreferences({ defaultParseMode: v })}
              options={[
                { value: 'json', label: 'Strict JSON' },
                { value: 'jsonc', label: 'JSONC' },
              ]}
            />
          </SettingRow>
        ),
      },
      {
        id: 'json.preferredFormatStyle',
        section: 'json',
        sectionLabel: 'JSON',
        title: 'Preferred Formatting Behavior',
        description: 'Choose whether Format outputs pretty-printed or minified JSON.',
        keywords: 'preferred formatting behavior pretty print minified style',
        render: () => (
          <SettingRow
            label="Preferred Formatting Style"
            description="Output style used by the Format action"
            badge="JSON"
          >
            <SegmentedControl<'pretty' | 'minified'>
              ariaLabel="Preferred Formatting Style"
              value={jsonPrefs.preferredFormatStyle}
              onChange={(v) => updateJsonPreferences({ preferredFormatStyle: v })}
              options={[
                { value: 'pretty', label: 'Pretty-Print' },
                { value: 'minified', label: 'Minified' },
              ]}
            />
          </SettingRow>
        ),
      },
      {
        id: 'json.sortKeysOnFormat',
        section: 'json',
        sectionLabel: 'JSON',
        title: 'Sort Keys on Format',
        description: 'Automatically sort object keys recursively when formatting JSON.',
        keywords: 'sort keys format recursive alphabetical',
        render: () => (
          <SettingRow
            label="Sort Keys on Format"
            description="Recursively sort object keys during formatting"
            badge="JSON"
          >
            <Switch
              checked={jsonPrefs.sortKeysOnFormat}
              onChange={(v) => updateJsonPreferences({ sortKeysOnFormat: v })}
              ariaLabel="Sort Keys on Format"
            />
          </SettingRow>
        ),
      },
      {
        id: 'json.sortKeysOrder',
        section: 'json',
        sectionLabel: 'JSON',
        title: 'Key Sort Order',
        description: 'Default direction for recursive object key sorting.',
        keywords: 'key sort order ascending descending alphabetical',
        render: () => (
          <SettingRow
            label="Key Sort Order"
            description="Direction for recursive object key sorting"
            badge="JSON"
          >
            <SegmentedControl<'asc' | 'desc'>
              ariaLabel="Key Sort Order"
              value={jsonPrefs.sortKeysOrder}
              onChange={(v) => updateJsonPreferences({ sortKeysOrder: v })}
              options={[
                { value: 'asc', label: 'A–Z' },
                { value: 'desc', label: 'Z–A' },
              ]}
            />
          </SettingRow>
        ),
      },
      {
        id: 'json.defaultExplorerView',
        section: 'json',
        sectionLabel: 'JSON',
        title: 'Default Explorer View',
        description: 'Initial visualization opened in JSON Explorer.',
        keywords: 'default explorer view tree table statistics',
        render: () => (
          <SettingRow
            label="Default Explorer View"
            description="Initial mode opened in JSON Explorer"
            badge="JSON"
          >
            <SegmentedControl<ExplorerViewMode>
              ariaLabel="Default Explorer View"
              value={jsonPrefs.defaultExplorerView}
              onChange={(v) => updateJsonPreferences({ defaultExplorerView: v })}
              options={[
                { value: 'tree', label: 'Tree' },
                { value: 'table', label: 'Table' },
                { value: 'stats', label: 'Stats' },
              ]}
            />
          </SettingRow>
        ),
      },

      // Workspace Preferences
      {
        id: 'workspace.sidebar',
        section: 'workspace',
        sectionLabel: 'Workspace',
        title: 'Sidebar Visibility',
        description: 'Show or hide the session files sidebar immediately.',
        keywords: 'sidebar files panel visibility show hide',
        render: () => (
          <SettingRow
            label="Show Sidebar"
            description="Toggle Finder-style session files sidebar (Ctrl/Cmd+B)"
            badge="Workspace"
          >
            <Switch
              checked={sidebarVisibility}
              onChange={(v) => toggleSidebar(v)}
              ariaLabel="Show Sidebar"
            />
          </SettingRow>
        ),
      },
      {
        id: 'workspace.defaultSidebarOpen',
        section: 'workspace',
        sectionLabel: 'Workspace',
        title: 'Open Sidebar on Launch',
        description: 'Whether the session files sidebar starts open by default.',
        keywords: 'sidebar default launch startup behavior',
        render: () => (
          <SettingRow
            label="Open Sidebar on Launch"
            description="Start new sessions with the files sidebar expanded"
            badge="Workspace"
          >
            <Switch
              checked={workspacePrefs.defaultSidebarOpen}
              onChange={(v) => updateWorkspacePreferences({ defaultSidebarOpen: v })}
              ariaLabel="Open Sidebar on Launch"
            />
          </SettingRow>
        ),
      },
      {
        id: 'workspace.inspector',
        section: 'workspace',
        sectionLabel: 'Workspace',
        title: 'Secondary Inspector',
        description: 'Show contextual property inspector next to the JSON editor.',
        keywords: 'inspector secondary panel property right sidebar',
        render: () => (
          <SettingRow
            label="Show Secondary Inspector"
            description="Display contextual property inspector in the Editor"
            badge="Workspace"
          >
            <Switch
              checked={secondaryPanelVisibility}
              onChange={(v) => toggleSecondaryPanel(v)}
              ariaLabel="Show Inspector"
            />
          </SettingRow>
        ),
      },
      {
        id: 'workspace.defaultInspectorOpen',
        section: 'workspace',
        sectionLabel: 'Workspace',
        title: 'Open Inspector on Launch',
        description: 'Whether the property inspector starts open by default.',
        keywords: 'inspector default launch startup behavior',
        render: () => (
          <SettingRow
            label="Open Inspector on Launch"
            description="Start new sessions with the inspector panel visible"
            badge="Workspace"
          >
            <Switch
              checked={workspacePrefs.defaultInspectorOpen}
              onChange={(v) => updateWorkspacePreferences({ defaultInspectorOpen: v })}
              ariaLabel="Open Inspector on Launch"
            />
          </SettingRow>
        ),
      },
      {
        id: 'workspace.defaultWorkspace',
        section: 'workspace',
        sectionLabel: 'Workspace',
        title: 'Default Workspace',
        description: 'Tool opened automatically when launching JSON Kit.',
        keywords: 'default workspace startup tool launch screen',
        render: () => (
          <SettingRow
            label="Default Workspace"
            description="Initial workspace opened when JSON Kit loads"
            badge="Workspace"
          >
            <Select
              aria-label="Default Workspace"
              value={workspacePrefs.defaultWorkspace}
              onChange={(e) =>
                updateWorkspacePreferences({
                  defaultWorkspace: e.target.value as DefaultWorkspaceTool,
                })
              }
            >
              {DEFAULT_WORKSPACE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </SettingRow>
        ),
      },
      {
        id: 'workspace.density',
        section: 'workspace',
        sectionLabel: 'Workspace',
        title: 'Interface Density',
        description: 'Adjust vertical spacing and density across preference lists and UI.',
        keywords: 'interface density comfortable compact spacing layout',
        render: () => (
          <SettingRow
            label="Interface Density"
            description="Choose comfortable spacing or a denser compact layout"
            badge="Workspace"
          >
            <SegmentedControl<InterfaceDensity>
              ariaLabel="Interface Density"
              value={workspacePrefs.density}
              onChange={(v) => updateWorkspacePreferences({ density: v })}
              options={[
                { value: 'comfortable', label: 'Comfortable' },
                { value: 'compact', label: 'Compact' },
              ]}
            />
          </SettingRow>
        ),
      },
    ],
    [
      theme,
      setTheme,
      accentColor,
      setAccentColor,
      prefs,
      updateEditorPreferences,
      jsonPrefs,
      updateJsonPreferences,
      workspacePrefs,
      updateWorkspacePreferences,
      sidebarVisibility,
      toggleSidebar,
      secondaryPanelVisibility,
      toggleSecondaryPanel,
    ]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const isSearching = normalizedQuery.length > 0;

  const matchedSettings = useMemo(() => {
    if (!isSearching) return [];
    return searchableItems.filter((item) => {
      const haystack = `${item.title} ${item.description} ${item.keywords} ${item.sectionLabel}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [isSearching, normalizedQuery, searchableItems]);

  const matchedShortcuts = useMemo(() => {
    if (!isSearching) return [];
    return KEYBOARD_SHORTCUTS.filter((sc) => {
      const haystack = `${sc.label} ${sc.description} ${sc.keys.join(' ')} ${sc.category}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [isSearching, normalizedQuery]);

  const handleConfirmReset = () => {
    resetSettings();
    setConfirmResetOpen(false);
    notify(
      'info',
      'Preferences reset to defaults',
      'Your open temporary documents were not affected.'
    );
  };

  return (
    <div className="flex flex-1 min-h-0 bg-[var(--bg-app)]">
      {/* macOS System Settings Sidebar */}
      <aside
        aria-label="Settings Sidebar"
        className="w-56 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar-solid)] flex-col select-none hidden sm:flex"
      >
        {/* Search Input */}
        <div className="p-2.5 pb-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              aria-label="Search settings"
              placeholder="Search settings..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pl-8 pr-7 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
            />
            {isSearching && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* Category Navigation */}
        <nav aria-label="Settings Categories" className="flex-1 overflow-y-auto px-2.5 py-1 space-y-0.5">
          {SECTIONS.map((item) => {
            const Icon = item.icon;
            const active = !isSearching && section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setSearchQuery('');
                  setSection(item.id);
                }}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-[7px] px-2 py-1.5 text-xs transition-colors cursor-pointer',
                  active
                    ? 'bg-[var(--accent)] text-white font-medium'
                    : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                )}
              >
                <span
                  className={cn(
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] text-white shadow-xs',
                    active ? 'bg-white/20' : item.badgeColor
                  )}
                >
                  <Icon className="h-3 w-3" />
                </span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer Reset Action */}
        <div className="border-t border-[var(--border-subtle)] p-2.5">
          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="flex w-full items-center justify-center gap-1.5 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Reset Preferences...
          </button>
        </div>
      </aside>

      {/* Settings Detail Pane */}
      <div className="flex-1 overflow-y-auto p-5 sm:p-7">
        <div className="mx-auto w-full max-w-2xl space-y-5">
          {/* Mobile Search & Section Picker */}
          <div className="space-y-2.5 sm:hidden">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                aria-label="Search settings mobile"
                placeholder="Search settings..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pl-8 pr-7 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {SECTIONS.map((item) => (
                <Button
                  key={item.id}
                  variant={!isSearching && section === item.id ? 'default' : 'secondary'}
                  size="xs"
                  onClick={() => {
                    setSearchQuery('');
                    setSection(item.id);
                  }}
                >
                  {item.label}
                </Button>
              ))}
            </div>
          </div>

          {/* Detail Header */}
          <div className="flex items-center justify-between gap-3">
            <div>
              <h1 className="text-[16px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                {isSearching
                  ? `Search Results`
                  : SECTIONS.find((s) => s.id === section)?.label}
              </h1>
              {isSearching && (
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Showing {matchedSettings.length + matchedShortcuts.length} match
                  {matchedSettings.length + matchedShortcuts.length === 1 ? '' : 'es'} for &ldquo;
                  {searchQuery.trim()}&rdquo;
                </p>
              )}
            </div>
            <Button
              variant="secondary"
              size="xs"
              onClick={() => setConfirmResetOpen(true)}
            >
              <RotateCcw className="h-3 w-3" />
              Reset Defaults
            </Button>
          </div>

          {/* Search Results View */}
          {isSearching ? (
            <div className="space-y-4">
              {matchedSettings.length === 0 && matchedShortcuts.length === 0 ? (
                <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center space-y-2">
                  <div className="text-xs font-medium text-[var(--text-primary)]">
                    No matching settings found
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Try searching for theme, accent, font size, word wrap, JSONC, explorer, or shortcuts.
                  </p>
                  <div className="pt-1">
                    <Button variant="secondary" size="xs" onClick={() => setSearchQuery('')}>
                      Clear Search
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  {matchedSettings.length > 0 && (
                    <SettingsGroup title="Preferences">
                      {matchedSettings.map((item) => (
                        <div key={item.id}>{item.render()}</div>
                      ))}
                    </SettingsGroup>
                  )}

                  {matchedShortcuts.length > 0 && (
                    <SettingsGroup title="Keyboard Shortcuts">
                      {matchedShortcuts.map((sc) => (
                        <SettingRow
                          key={sc.id}
                          label={sc.label}
                          description={sc.description}
                          badge={sc.category}
                        >
                          <ShortcutKeycaps keys={sc.keys} />
                        </SettingRow>
                      ))}
                    </SettingsGroup>
                  )}
                </>
              )}
            </div>
          ) : (
            <>
              {/* 1. APPEARANCE */}
              {section === 'appearance' && (
                <div className="space-y-5">
                  <SettingsGroup
                    title="Theme"
                    footer="Theme changes apply immediately across the workspace, panels, and Monaco editor."
                  >
                    <div className="p-4">
                      <div className="text-xs font-medium text-[var(--text-primary)]">
                        Appearance Mode
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                        Select Light, Dark, or match your operating system appearance automatically.
                      </p>
                      <div
                        className="mt-3 grid grid-cols-3 gap-2.5"
                        role="radiogroup"
                        aria-label="Theme Selection"
                      >
                        {(
                          [
                            {
                              id: 'light',
                              label: 'Light',
                              icon: Sun,
                              previewBg: 'bg-[#F5F5F7]',
                              previewBar: 'bg-white border-[#D2D2D7]',
                              previewLine: 'bg-[#1D1D1F]/20',
                            },
                            {
                              id: 'dark',
                              label: 'Dark',
                              icon: Moon,
                              previewBg: 'bg-[#1C1C1E]',
                              previewBar: 'bg-[#2C2C2E] border-[#38383A]',
                              previewLine: 'bg-white/25',
                            },
                            {
                              id: 'system',
                              label: 'System',
                              icon: Monitor,
                              previewBg: 'bg-gradient-to-r from-[#F5F5F7] via-[#F5F5F7] to-[#1C1C1E]',
                              previewBar: 'bg-gradient-to-r from-white to-[#2C2C2E] border-[#86868B]/40',
                              previewLine: 'bg-[#86868B]/40',
                            },
                          ] as Array<{
                            id: ThemeMode;
                            label: string;
                            icon: typeof Sun;
                            previewBg: string;
                            previewBar: string;
                            previewLine: string;
                          }>
                        ).map((opt) => {
                          const Icon = opt.icon;
                          const active = theme === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => setTheme(opt.id)}
                              className={cn(
                                'group flex flex-col items-center gap-2 rounded-[9px] border p-2.5 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40',
                                active
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-app)] hover:border-[var(--border-strong)]'
                              )}
                            >
                              {/* Miniature macOS Window Preview */}
                              <div
                                aria-hidden="true"
                                className={cn(
                                  'w-full h-11 rounded-[6px] border border-black/10 overflow-hidden flex flex-col',
                                  opt.previewBg
                                )}
                              >
                                <div
                                  className={cn(
                                    'h-3 border-b px-1.5 flex items-center gap-1',
                                    opt.previewBar
                                  )}
                                >
                                  <span className="h-1.5 w-1.5 rounded-full bg-[#FF5F57]" />
                                  <span className="h-1.5 w-1.5 rounded-full bg-[#FEBC2E]" />
                                  <span className="h-1.5 w-1.5 rounded-full bg-[#28C840]" />
                                </div>
                                <div className="flex-1 p-1.5 space-y-1">
                                  <div className={cn('h-1.5 w-2/3 rounded-full', opt.previewLine)} />
                                  <div className={cn('h-1.5 w-1/2 rounded-full', opt.previewLine)} />
                                </div>
                              </div>
                              <div
                                className={cn(
                                  'flex items-center gap-1.5 text-xs font-medium',
                                  active ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
                                )}
                              >
                                <Icon className="h-3.5 w-3.5" />
                                <span>{opt.label}</span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </SettingsGroup>

                  <SettingsGroup title="Accent Color">
                    <SettingRow
                      label="Accent Color"
                      description="Used for buttons, active navigation items, switches, and focus indicators."
                    >
                      <div
                        className="flex items-center gap-2"
                        role="radiogroup"
                        aria-label="Accent Color"
                      >
                        {ACCENT_OPTIONS.map((opt) => {
                          const active = accentColor === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              aria-label={`Accent ${opt.label}`}
                              title={opt.label}
                              onClick={() => setAccentColor(opt.id)}
                              className={cn(
                                'flex h-6 w-6 items-center justify-center rounded-full transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50',
                                active
                                  ? 'ring-2 ring-offset-2 ring-offset-[var(--bg-surface)] ring-[var(--text-primary)] scale-105'
                                  : 'hover:scale-110'
                              )}
                              style={{ backgroundColor: opt.swatch }}
                            >
                              {active && <Check className="h-3.5 w-3.5 text-white stroke-[3]" />}
                            </button>
                          );
                        })}
                      </div>
                    </SettingRow>
                  </SettingsGroup>
                </div>
              )}

              {/* 2. EDITOR PREFERENCES */}
              {section === 'editor' && (
                <div className="space-y-5">
                  <SettingsGroup title="Typography & Indentation">
                    <SettingRow
                      label="Font Size (px)"
                      description="Editor monospace font size (10–24px)"
                    >
                      <div className="flex items-center gap-1">
                        <Button
                          variant="secondary"
                          size="xs"
                          aria-label="Decrease Font Size"
                          onClick={() =>
                            updateEditorPreferences({ fontSize: clampFontSize(prefs.fontSize - 1) })
                          }
                        >
                          <Minus className="h-3 w-3" />
                        </Button>
                        <Input
                          type="number"
                          aria-label="Font Size"
                          min={10}
                          max={24}
                          value={prefs.fontSize}
                          onChange={(e) =>
                            updateEditorPreferences({
                              fontSize: clampFontSize(Number(e.target.value) || 13),
                            })
                          }
                          className="w-16 text-center font-mono"
                        />
                        <Button
                          variant="secondary"
                          size="xs"
                          aria-label="Increase Font Size"
                          onClick={() =>
                            updateEditorPreferences({ fontSize: clampFontSize(prefs.fontSize + 1) })
                          }
                        >
                          <Plus className="h-3 w-3" />
                        </Button>
                      </div>
                    </SettingRow>

                    <SettingRow label="Font Family" description="Local system monospace font stack">
                      <Input
                        aria-label="Font Family"
                        value={prefs.fontFamily}
                        onChange={(e) => updateEditorPreferences({ fontFamily: e.target.value })}
                        className="w-56 font-mono text-[11px]"
                      />
                    </SettingRow>

                    <SettingRow label="Tab Size" description="Spaces or visual width per tab stop">
                      <SegmentedControl<'2' | '4' | '8'>
                        ariaLabel="Tab Size"
                        value={String(prefs.tabSize) as '2' | '4' | '8'}
                        onChange={(v) => updateEditorPreferences({ tabSize: Number(v) })}
                        options={[
                          { value: '2', label: '2 spaces' },
                          { value: '4', label: '4 spaces' },
                          { value: '8', label: '8 spaces' },
                        ]}
                      />
                    </SettingRow>

                    <SettingRow
                      label="Insert Spaces"
                      description="Insert space characters instead of literal tab characters"
                    >
                      <Switch
                        checked={prefs.insertSpaces}
                        onChange={(v) => updateEditorPreferences({ insertSpaces: v })}
                        ariaLabel="Insert Spaces"
                      />
                    </SettingRow>
                  </SettingsGroup>

                  <SettingsGroup title="Display">
                    <SettingRow
                      label="Word Wrap"
                      description="Wrap long JSON lines inside the editor viewport"
                    >
                      <Switch
                        checked={prefs.wordWrap === 'on'}
                        onChange={(v) => updateEditorPreferences({ wordWrap: v ? 'on' : 'off' })}
                        ariaLabel="Word Wrap"
                      />
                    </SettingRow>

                    <SettingRow
                      label="Minimap"
                      description="Show code overview minimap alongside the scrollbar"
                    >
                      <Switch
                        checked={prefs.minimap}
                        onChange={(v) => updateEditorPreferences({ minimap: v })}
                        ariaLabel="Show Minimap"
                      />
                    </SettingRow>

                    <SettingRow label="Line Numbers" description="Gutter line numbering style">
                      <SegmentedControl<'on' | 'relative' | 'off'>
                        ariaLabel="Line Numbers"
                        value={prefs.lineNumbers}
                        onChange={(v) => updateEditorPreferences({ lineNumbers: v })}
                        options={[
                          { value: 'on', label: 'On' },
                          { value: 'relative', label: 'Relative' },
                          { value: 'off', label: 'Off' },
                        ]}
                      />
                    </SettingRow>

                    <SettingRow
                      label="Render Whitespace"
                      description="Show space and tab indicators in the editor"
                    >
                      <SegmentedControl<'none' | 'selection' | 'all'>
                        ariaLabel="Render Whitespace"
                        value={prefs.renderWhitespace}
                        onChange={(v) => updateEditorPreferences({ renderWhitespace: v })}
                        options={[
                          { value: 'none', label: 'None' },
                          { value: 'selection', label: 'Selection' },
                          { value: 'all', label: 'All' },
                        ]}
                      />
                    </SettingRow>
                  </SettingsGroup>

                  <SettingsGroup title="Automatic Formatting">
                    <SettingRow
                      label="Format on Paste"
                      description="Automatically pretty-print valid JSON when pasting content"
                    >
                      <Switch
                        checked={prefs.formatOnPaste}
                        onChange={(v) => updateEditorPreferences({ formatOnPaste: v })}
                        ariaLabel="Format on Paste"
                      />
                    </SettingRow>

                    <SettingRow
                      label="Format on Type"
                      description="Automatically adjust formatting while typing in the editor"
                    >
                      <Switch
                        checked={prefs.formatOnType}
                        onChange={(v) => updateEditorPreferences({ formatOnType: v })}
                        ariaLabel="Format on Type"
                      />
                    </SettingRow>
                  </SettingsGroup>

                  <SettingsGroup title="Editor Behavior">
                    <SettingRow
                      label="Bracket Pair Colorization"
                      description="Highlight nested braces and brackets with matching colors"
                    >
                      <Switch
                        checked={prefs.bracketPairColorization}
                        onChange={(v) => updateEditorPreferences({ bracketPairColorization: v })}
                        ariaLabel="Bracket Pair Colorization"
                      />
                    </SettingRow>

                    <SettingRow
                      label="Code Folding"
                      description="Show fold controls to collapse JSON objects and arrays"
                    >
                      <Switch
                        checked={prefs.folding}
                        onChange={(v) => updateEditorPreferences({ folding: v })}
                        ariaLabel="Code Folding"
                      />
                    </SettingRow>

                    <SettingRow
                      label="Auto-Closing Brackets"
                      description="Automatically insert matching closing braces and brackets"
                    >
                      <Switch
                        checked={prefs.autoClosingBrackets === 'always'}
                        onChange={(v) =>
                          updateEditorPreferences({ autoClosingBrackets: v ? 'always' : 'never' })
                        }
                        ariaLabel="Auto-Closing Brackets"
                      />
                    </SettingRow>

                    <SettingRow
                      label="Smooth Scrolling"
                      description="Animate vertical scroll transitions in the editor"
                    >
                      <Switch
                        checked={prefs.smoothScrolling}
                        onChange={(v) => updateEditorPreferences({ smoothScrolling: v })}
                        ariaLabel="Smooth Scrolling"
                      />
                    </SettingRow>
                  </SettingsGroup>
                </div>
              )}

              {/* 3. JSON PREFERENCES */}
              {section === 'json' && (
                <div className="space-y-5">
                  <SettingsGroup title="Parsing & Formatting">
                    <SettingRow
                      label="Default Indentation"
                      description="Spaces used when formatting and downloading JSON documents"
                    >
                      <SegmentedControl<'2' | '4'>
                        ariaLabel="Default JSON Indentation"
                        value={String(jsonPrefs.defaultIndentation) as '2' | '4'}
                        onChange={(v) =>
                          updateJsonPreferences({ defaultIndentation: Number(v) as 2 | 4 })
                        }
                        options={[
                          { value: '2', label: '2 spaces' },
                          { value: '4', label: '4 spaces' },
                        ]}
                      />
                    </SettingRow>

                    <SettingRow
                      label="Default Parsing Mode"
                      description="Applied to newly created tabs (Strict JSON or JSONC with comments)"
                    >
                      <SegmentedControl<'json' | 'jsonc'>
                        ariaLabel="Default Parsing Mode"
                        value={jsonPrefs.defaultParseMode}
                        onChange={(v) => updateJsonPreferences({ defaultParseMode: v })}
                        options={[
                          { value: 'json', label: 'Strict JSON' },
                          { value: 'jsonc', label: 'JSONC' },
                        ]}
                      />
                    </SettingRow>

                    <SettingRow
                      label="Preferred Formatting Style"
                      description="Choose whether Format produces pretty-printed or minified output"
                    >
                      <SegmentedControl<'pretty' | 'minified'>
                        ariaLabel="Preferred Formatting Style"
                        value={jsonPrefs.preferredFormatStyle}
                        onChange={(v) => updateJsonPreferences({ preferredFormatStyle: v })}
                        options={[
                          { value: 'pretty', label: 'Pretty-Print' },
                          { value: 'minified', label: 'Minified' },
                        ]}
                      />
                    </SettingRow>

                    <SettingRow
                      label="Sort Keys on Format"
                      description="Automatically sort object keys recursively when formatting"
                    >
                      <Switch
                        checked={jsonPrefs.sortKeysOnFormat}
                        onChange={(v) => updateJsonPreferences({ sortKeysOnFormat: v })}
                        ariaLabel="Sort Keys on Format"
                      />
                    </SettingRow>

                    <SettingRow
                      label="Key Sort Order"
                      description="Default direction for recursive object key sorting"
                    >
                      <SegmentedControl<'asc' | 'desc'>
                        ariaLabel="Key Sort Order"
                        value={jsonPrefs.sortKeysOrder}
                        onChange={(v) => updateJsonPreferences({ sortKeysOrder: v })}
                        options={[
                          { value: 'asc', label: 'Ascending (A–Z)' },
                          { value: 'desc', label: 'Descending (Z–A)' },
                        ]}
                      />
                    </SettingRow>
                  </SettingsGroup>

                  <SettingsGroup title="Explorer Defaults">
                    <SettingRow
                      label="Default Explorer View"
                      description="Initial visualization opened when switching to JSON Explorer"
                    >
                      <SegmentedControl<ExplorerViewMode>
                        ariaLabel="Default Explorer View"
                        value={jsonPrefs.defaultExplorerView}
                        onChange={(v) => updateJsonPreferences({ defaultExplorerView: v })}
                        options={[
                          { value: 'tree', label: 'Tree' },
                          { value: 'table', label: 'Table' },
                          { value: 'stats', label: 'Statistics' },
                        ]}
                      />
                    </SettingRow>
                  </SettingsGroup>
                </div>
              )}

              {/* 4. WORKSPACE PREFERENCES */}
              {section === 'workspace' && (
                <div className="space-y-5">
                  <SettingsGroup title="Sidebar & Inspector Behavior">
                    <SettingRow
                      label="Show Sidebar"
                      description="Toggle Finder-style session files sidebar (Ctrl/Cmd+B)"
                    >
                      <Switch
                        checked={sidebarVisibility}
                        onChange={(v) => toggleSidebar(v)}
                        ariaLabel="Show Sidebar"
                      />
                    </SettingRow>

                    <SettingRow
                      label="Open Sidebar by Default"
                      description="Expand the session files sidebar automatically on launch"
                    >
                      <Switch
                        checked={workspacePrefs.defaultSidebarOpen}
                        onChange={(v) => updateWorkspacePreferences({ defaultSidebarOpen: v })}
                        ariaLabel="Open Sidebar by Default"
                      />
                    </SettingRow>

                    <SettingRow
                      label="Show Secondary Inspector"
                      description="Display the contextual property inspector next to the JSON editor"
                    >
                      <Switch
                        checked={secondaryPanelVisibility}
                        onChange={(v) => toggleSecondaryPanel(v)}
                        ariaLabel="Show Inspector"
                      />
                    </SettingRow>

                    <SettingRow
                      label="Open Inspector by Default"
                      description="Expand the property inspector automatically in Editor and Explorer"
                    >
                      <Switch
                        checked={workspacePrefs.defaultInspectorOpen}
                        onChange={(v) => updateWorkspacePreferences({ defaultInspectorOpen: v })}
                        ariaLabel="Open Inspector by Default"
                      />
                    </SettingRow>
                  </SettingsGroup>

                  <SettingsGroup title="Startup & Interface Density">
                    <SettingRow
                      label="Default Workspace"
                      description="Workspace opened automatically when JSON Kit starts"
                    >
                      <Select
                        aria-label="Default Workspace"
                        value={workspacePrefs.defaultWorkspace}
                        onChange={(e) =>
                          updateWorkspacePreferences({
                            defaultWorkspace: e.target.value as DefaultWorkspaceTool,
                          })
                        }
                      >
                        {DEFAULT_WORKSPACE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </Select>
                    </SettingRow>

                    <SettingRow
                      label="Interface Density"
                      description="Switch between standard comfortable spacing and compact density"
                    >
                      <SegmentedControl<InterfaceDensity>
                        ariaLabel="Interface Density"
                        value={workspacePrefs.density}
                        onChange={(v) => updateWorkspacePreferences({ density: v })}
                        options={[
                          { value: 'comfortable', label: 'Comfortable' },
                          { value: 'compact', label: 'Compact' },
                        ]}
                      />
                    </SettingRow>
                  </SettingsGroup>

                  <SettingsGroup title="Reset">
                    <SettingRow
                      label="Reset All Preferences"
                      description="Restore Appearance, Editor, JSON, and Workspace settings to factory defaults without touching your open documents."
                    >
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => setConfirmResetOpen(true)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reset Preferences
                      </Button>
                    </SettingRow>
                  </SettingsGroup>
                </div>
              )}

              {/* 5. KEYBOARD SHORTCUTS */}
              {section === 'shortcuts' && (
                <div className="space-y-5">
                  {SHORTCUT_CATEGORIES.map((category) => {
                    const items = KEYBOARD_SHORTCUTS.filter((s) => s.category === category);
                    return (
                      <SettingsGroup key={category} title={category}>
                        {items.map((shortcut) => (
                          <SettingRow
                            key={shortcut.id}
                            label={shortcut.label}
                            description={shortcut.description}
                          >
                            <ShortcutKeycaps keys={shortcut.keys} />
                          </SettingRow>
                        ))}
                      </SettingsGroup>
                    );
                  })}
                  <p className="px-1 text-[11px] text-[var(--text-muted)]">
                    All {KEYBOARD_SHORTCUTS.length} keyboard shortcuts are uniquely assigned with no conflicting bindings.
                  </p>
                </div>
              )}

              {/* 6. ABOUT */}
              {section === 'about' && (
                <div className="space-y-5">
                  <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex items-start gap-4">
                    <BrandMark size="lg" className="shadow-sm" />
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                          JSON Kit
                        </h2>
                        <Badge variant="default">v{APP_VERSION}</Badge>
                      </div>
                      <p className="text-xs font-medium text-[var(--text-primary)]">
                        Your essential JSON toolkit.
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        A modern, local-first workspace for JSON development.
                      </p>
                      <p className="pt-1 text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
                        Built with React 19, TypeScript, Monaco Editor, Zustand, Ajv Draft 2020-12,
                        jsondiffpatch, js-yaml, Papa Parse, fast-xml-parser, jsonpath-plus, JSZip,
                        and Faker.js.
                      </p>
                    </div>
                  </div>

                  <SettingsGroup title="Supported Formats">
                    {SUPPORTED_FORMATS.map((fmt) => (
                      <SettingRow
                        key={fmt.ext}
                        label={fmt.name}
                        description={fmt.detail}
                      >
                        <span className="rounded-[5px] border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-primary)]">
                          {fmt.ext}
                        </span>
                      </SettingRow>
                    ))}
                  </SettingsGroup>

                  <SettingsGroup title="Privacy & Local-First Processing">
                    <div className="p-4 flex items-start gap-3">
                      <Cpu className="h-4 w-4 text-[var(--accent)] shrink-0 mt-0.5" />
                      <div>
                        <div className="text-xs font-medium text-[var(--text-primary)]">
                          100% Local-First Execution
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] leading-relaxed">
                          All JSON parsing, validation, formatting, diffing, JSONPath querying, schema
                          verification, format conversion, code generation, and mock data synthesis run
                          entirely inside your browser using local JavaScript and Web Workers. No backend
                          server is required.
                        </p>
                      </div>
                    </div>

                    <div className="p-4 flex items-start gap-3">
                      <Lock className="h-4 w-4 text-[var(--success)] shrink-0 mt-0.5" />
                      <div>
                        <div className="text-xs font-medium text-[var(--text-primary)]">
                          Strict Privacy & Ephemeral Memory
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] leading-relaxed">
                          JSON Kit never persists document contents, tab lists, or document history
                          to localStorage, IndexedDB, cookies, or cloud storage. Only non-sensitive UI
                          preferences (theme, accent, editor, JSON, and workspace settings) are saved
                          locally in browser localStorage.
                        </p>
                      </div>
                    </div>
                  </SettingsGroup>
                </div>
              )}
            </>
          )}

          {/* Always-visible Privacy / Non-Persistence Guarantee */}
          <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 text-xs flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 text-[var(--success)] shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-[var(--text-primary)]">
                Zero Document Persistence Guarantee
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] leading-relaxed">
                Only UI preferences (appearance, editor, JSON, and workspace settings) are stored in
                localStorage. JSON documents, tab contents, schemas, and operations exist strictly in
                temporary browser memory and are never saved to disk or transmitted externally.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Dialog before Resetting Preferences */}
      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset all preferences to defaults?"
        description="This restores Appearance, Editor, JSON, and Workspace preferences to their default values. Your open temporary documents and tabs will not be deleted or modified."
        confirmLabel="Reset Preferences"
        cancelLabel="Cancel"
        destructive
        onConfirm={handleConfirmReset}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
}
