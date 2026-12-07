import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Plus,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type {
  MockDateFormat,
  MockFieldDefinition,
  MockFieldType,
  MockStringGenerator,
} from '@/types';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Badge } from '@/components/ui/Badge';

const FIELD_TYPES: Array<{ value: MockFieldType; label: string }> = [
  { value: 'string', label: 'String' },
  { value: 'integer', label: 'Integer' },
  { value: 'number', label: 'Number (float)' },
  { value: 'boolean', label: 'Boolean' },
  { value: 'date', label: 'Date / Time' },
  { value: 'enum', label: 'Enum (list)' },
  { value: 'custom', label: 'Custom value' },
  { value: 'object', label: 'Object { }' },
  { value: 'array', label: 'Array [ ]' },
];

const STRING_GENERATORS: Array<{ value: MockStringGenerator; label: string }> = [
  { value: 'auto', label: 'Auto (from name)' },
  { value: 'fullName', label: 'Full Name' },
  { value: 'firstName', label: 'First Name' },
  { value: 'lastName', label: 'Last Name' },
  { value: 'email', label: 'Email (safe domain)' },
  { value: 'fullAddress', label: 'Full Address' },
  { value: 'streetAddress', label: 'Street Address' },
  { value: 'city', label: 'City' },
  { value: 'country', label: 'Country' },
  { value: 'postalCode', label: 'Postal Code' },
  { value: 'phone', label: 'Phone (555-01xx)' },
  { value: 'company', label: 'Company Name' },
  { value: 'url', label: 'URL (safe domain)' },
  { value: 'uuid', label: 'UUID v4' },
  { value: 'ipv4', label: 'IPv4 Address' },
  { value: 'hostname', label: 'Hostname (safe)' },
  { value: 'words', label: 'Words' },
  { value: 'sentence', label: 'Sentence' },
  { value: 'alphanumeric', label: 'Alphanumeric ID' },
];

interface MockFieldRowProps {
  field: MockFieldDefinition;
  depth: number;
  isArrayItem?: boolean;
  globalNullProbability: number;
  globalOptionalProbability: number;
  onChange: (updated: MockFieldDefinition) => void;
  onRemove?: () => void;
}

function createChildField(index: number): MockFieldDefinition {
  return {
    id: `fld-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: `field${index}`,
    type: 'string',
    stringGenerator: 'auto',
  };
}

function parseOptionalNumber(raw: string): number | undefined {
  if (raw.trim() === '') return undefined;
  const num = Number(raw);
  return Number.isFinite(num) ? num : undefined;
}

export function MockFieldRow({
  field,
  depth,
  isArrayItem = false,
  globalNullProbability,
  globalOptionalProbability,
  onChange,
  onRemove,
}: MockFieldRowProps) {
  const [childrenExpanded, setChildrenExpanded] = useState(depth < 2);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const hasNested = field.type === 'object' || field.type === 'array';

  const handleTypeChange = (nextType: MockFieldType) => {
    const next: MockFieldDefinition = {
      ...field,
      type: nextType,
    };

    if (nextType === 'string' && !next.stringGenerator) {
      next.stringGenerator = 'auto';
    } else if (nextType === 'date' && !next.dateFormat) {
      next.dateFormat = 'date-time';
    } else if (nextType === 'enum' && (!next.enumValues || next.enumValues.length === 0)) {
      next.enumValues = ['optionA', 'optionB', 'optionC'];
    } else if (nextType === 'custom' && next.customValue === undefined) {
      next.customValue = '"custom-value"';
    } else if (nextType === 'object' && (!next.fields || next.fields.length === 0)) {
      next.fields = [createChildField(1)];
      setChildrenExpanded(true);
    } else if (nextType === 'array') {
      next.minItems = next.minItems ?? 1;
      next.maxItems = next.maxItems ?? 3;
      if (!next.itemField) {
        next.itemField = {
          id: `${field.id}-item`,
          name: 'item',
          type: 'string',
          stringGenerator: 'words',
        };
      }
      setChildrenExpanded(true);
    }

    onChange(next);
  };

  const handleAddChild = () => {
    const current = field.fields ?? [];
    onChange({
      ...field,
      fields: [...current, createChildField(current.length + 1)],
    });
    setChildrenExpanded(true);
  };

  const handleChildChange = (childIndex: number, updatedChild: MockFieldDefinition) => {
    const current = field.fields ?? [];
    onChange({
      ...field,
      fields: current.map((c, idx) => (idx === childIndex ? updatedChild : c)),
    });
  };

  const handleChildRemove = (childIndex: number) => {
    const current = field.fields ?? [];
    onChange({
      ...field,
      fields: current.filter((_, idx) => idx !== childIndex),
    });
  };

  return (
    <div
      className="rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
      style={{ marginLeft: depth > 0 && !isArrayItem ? `${Math.min(depth * 14, 42)}px` : undefined }}
      data-testid={`mock-field-row-${field.id}`}
    >
      <div className="flex flex-wrap items-center gap-1.5 px-2 py-1.5 text-xs">
        {/* Expand nested */}
        {hasNested ? (
          <button
            type="button"
            className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-surface-secondary)]"
            onClick={() => setChildrenExpanded((v) => !v)}
            aria-label={childrenExpanded ? `Collapse ${field.name}` : `Expand ${field.name}`}
          >
            {childrenExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        ) : (
          <span className="inline-block w-5" />
        )}

        {/* Property name or Array Item label */}
        {isArrayItem ? (
          <Badge variant="accent" className="font-mono text-[10px]">
            items[ ]
          </Badge>
        ) : (
          <Input
            value={field.name}
            onChange={(e) => onChange({ ...field, name: e.target.value })}
            placeholder="propertyName"
            aria-label={`Property name for ${field.name || field.id}`}
            className="h-6 w-32 font-mono text-xs"
          />
        )}

        {/* Type select */}
        <Select
          value={field.type}
          onChange={(e) => handleTypeChange(e.target.value as MockFieldType)}
          aria-label={`Type for ${field.name || 'item'}`}
          className="h-6 w-28 text-[11px]"
        >
          {FIELD_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </Select>

        {/* Inline type-specific quick control */}
        {field.type === 'string' && (
          <Select
            value={field.stringGenerator ?? 'auto'}
            onChange={(e) =>
              onChange({ ...field, stringGenerator: e.target.value as MockStringGenerator })
            }
            aria-label={`String generator for ${field.name}`}
            className="h-6 w-36 text-[11px]"
          >
            {STRING_GENERATORS.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </Select>
        )}

        {field.type === 'date' && (
          <Select
            value={field.dateFormat ?? 'date-time'}
            onChange={(e) => onChange({ ...field, dateFormat: e.target.value as MockDateFormat })}
            aria-label={`Date format for ${field.name}`}
            className="h-6 w-28 text-[11px]"
          >
            <option value="date-time">ISO Date-Time</option>
            <option value="date">ISO Date</option>
            <option value="timestamp">Unix ms</option>
          </Select>
        )}

        {field.type === 'enum' && (
          <Input
            value={(field.enumValues ?? []).join(', ')}
            onChange={(e) =>
              onChange({
                ...field,
                enumValues: e.target.value.split(',').map((v) => v.trim()),
              })
            }
            placeholder="val1, val2, val3"
            aria-label={`Enum values for ${field.name}`}
            className="h-6 min-w-[140px] flex-1 font-mono text-[11px]"
          />
        )}

        {field.type === 'custom' && (
          <Input
            value={field.customValue ?? ''}
            onChange={(e) => onChange({ ...field, customValue: e.target.value })}
            placeholder='"fixed" or 42'
            aria-label={`Custom value for ${field.name}`}
            className="h-6 min-w-[120px] flex-1 font-mono text-[11px]"
          />
        )}

        {(field.type === 'number' || field.type === 'integer') && (
          <div className="flex items-center gap-1">
            <Input
              type="number"
              value={field.min ?? ''}
              onChange={(e) => onChange({ ...field, min: parseOptionalNumber(e.target.value) })}
              placeholder="min"
              aria-label={`Min for ${field.name}`}
              className="h-6 w-16 font-mono text-[11px]"
            />
            <span className="text-[10px] text-[var(--text-tertiary)]">..</span>
            <Input
              type="number"
              value={field.max ?? ''}
              onChange={(e) => onChange({ ...field, max: parseOptionalNumber(e.target.value) })}
              placeholder="max"
              aria-label={`Max for ${field.name}`}
              className="h-6 w-16 font-mono text-[11px]"
            />
          </div>
        )}

        {field.type === 'array' && (
          <div className="flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
            <span>len:</span>
            <Input
              type="number"
              min={0}
              max={50}
              value={field.minItems ?? 1}
              onChange={(e) =>
                onChange({ ...field, minItems: parseOptionalNumber(e.target.value) ?? 0 })
              }
              aria-label={`Min items for ${field.name}`}
              className="h-6 w-12 font-mono text-[11px]"
            />
            <span>..</span>
            <Input
              type="number"
              min={0}
              max={50}
              value={field.maxItems ?? 3}
              onChange={(e) =>
                onChange({ ...field, maxItems: parseOptionalNumber(e.target.value) ?? 1 })
              }
              aria-label={`Max items for ${field.name}`}
              className="h-6 w-12 font-mono text-[11px]"
            />
          </div>
        )}

        {/* Right-aligned toggles & actions */}
        <div className="ml-auto flex items-center gap-1.5">
          <label
            className="flex items-center gap-1 text-[10.5px] text-[var(--text-secondary)] cursor-pointer select-none"
            title="Allow this field to emit null"
          >
            <input
              type="checkbox"
              checked={Boolean(field.nullable)}
              onChange={(e) => onChange({ ...field, nullable: e.target.checked })}
              aria-label={`Nullable ${field.name}`}
            />
            <span>Null</span>
          </label>

          {!isArrayItem && (
            <label
              className="flex items-center gap-1 text-[10.5px] text-[var(--text-secondary)] cursor-pointer select-none"
              title="Allow this property to be omitted based on optional probability"
            >
              <input
                type="checkbox"
                checked={Boolean(field.optional)}
                onChange={(e) => onChange({ ...field, optional: e.target.checked })}
                aria-label={`Optional ${field.name}`}
              />
              <span>Opt</span>
            </label>
          )}

          <Button
            variant={advancedOpen ? 'secondary' : 'ghost'}
            size="xs"
            onClick={() => setAdvancedOpen((v) => !v)}
            title="Field-level advanced rules"
            aria-label={`Advanced rules for ${field.name}`}
          >
            <SlidersHorizontal className="h-3 w-3" />
          </Button>

          {field.type === 'object' && (
            <Button
              variant="secondary"
              size="xs"
              onClick={handleAddChild}
              title="Add child property"
              aria-label={`Add child property to ${field.name}`}
            >
              <Plus className="h-3 w-3" />
            </Button>
          )}

          {onRemove && !isArrayItem && (
            <Button
              variant="ghost"
              size="xs"
              onClick={onRemove}
              title="Remove property"
              aria-label={`Remove ${field.name}`}
              className="text-[var(--text-tertiary)] hover:text-[var(--danger)]"
            >
              <Trash2 className="h-3 w-3" />
            </Button>
          )}
        </div>
      </div>

      {/* Expandable field-level advanced rules */}
      {advancedOpen && (
        <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[11px]">
          {field.type === 'string' && (
            <>
              <label className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">Min Len:</span>
                <Input
                  type="number"
                  min={0}
                  value={field.minLength ?? ''}
                  onChange={(e) =>
                    onChange({ ...field, minLength: parseOptionalNumber(e.target.value) })
                  }
                  placeholder="0"
                  aria-label={`Min length for ${field.name}`}
                  className="h-6 w-16 font-mono text-[11px]"
                />
              </label>
              <label className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">Max Len:</span>
                <Input
                  type="number"
                  min={0}
                  value={field.maxLength ?? ''}
                  onChange={(e) =>
                    onChange({ ...field, maxLength: parseOptionalNumber(e.target.value) })
                  }
                  placeholder="256"
                  aria-label={`Max length for ${field.name}`}
                  className="h-6 w-16 font-mono text-[11px]"
                />
              </label>
            </>
          )}

          {field.type === 'number' && (
            <label className="flex items-center gap-1">
              <span className="text-[var(--text-secondary)]">Decimals:</span>
              <Input
                type="number"
                min={0}
                max={6}
                value={field.precision ?? 2}
                onChange={(e) =>
                  onChange({ ...field, precision: parseOptionalNumber(e.target.value) ?? 2 })
                }
                aria-label={`Decimals for ${field.name}`}
                className="h-6 w-14 font-mono text-[11px]"
              />
            </label>
          )}

          {field.type === 'date' && (
            <>
              <label className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">From:</span>
                <Input
                  type="date"
                  value={field.dateMin ?? ''}
                  onChange={(e) => onChange({ ...field, dateMin: e.target.value || undefined })}
                  aria-label={`Date start for ${field.name}`}
                  className="h-6 w-32 font-mono text-[11px]"
                />
              </label>
              <label className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">To:</span>
                <Input
                  type="date"
                  value={field.dateMax ?? ''}
                  onChange={(e) => onChange({ ...field, dateMax: e.target.value || undefined })}
                  aria-label={`Date end for ${field.name}`}
                  className="h-6 w-32 font-mono text-[11px]"
                />
              </label>
            </>
          )}

          {field.nullable && (
            <label className="flex items-center gap-1">
              <span className="text-[var(--text-secondary)]">Null %:</span>
              <Input
                type="number"
                min={0}
                max={100}
                value={field.nullProbability ?? ''}
                onChange={(e) =>
                  onChange({ ...field, nullProbability: parseOptionalNumber(e.target.value) })
                }
                placeholder={String(globalNullProbability)}
                aria-label={`Null probability for ${field.name}`}
                className="h-6 w-16 font-mono text-[11px]"
              />
            </label>
          )}

          {field.optional && !isArrayItem && (
            <label className="flex items-center gap-1">
              <span className="text-[var(--text-secondary)]">Include %:</span>
              <Input
                type="number"
                min={0}
                max={100}
                value={field.optionalProbability ?? ''}
                onChange={(e) =>
                  onChange({
                    ...field,
                    optionalProbability: parseOptionalNumber(e.target.value),
                  })
                }
                placeholder={String(globalOptionalProbability)}
                aria-label={`Optional probability for ${field.name}`}
                className="h-6 w-16 font-mono text-[11px]"
              />
            </label>
          )}

          {!field.nullable &&
            !field.optional &&
            field.type !== 'string' &&
            field.type !== 'number' &&
            field.type !== 'date' && (
              <span className="text-[var(--text-tertiary)]">
                Enable Null or Opt to configure per-field probabilities.
              </span>
            )}
        </div>
      )}

      {/* Nested object children */}
      {field.type === 'object' && childrenExpanded && (
        <div className="space-y-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)]/30 p-2">
          {(field.fields ?? []).map((child, idx) => (
            <MockFieldRow
              key={child.id}
              field={child}
              depth={depth + 1}
              globalNullProbability={globalNullProbability}
              globalOptionalProbability={globalOptionalProbability}
              onChange={(updated) => handleChildChange(idx, updated)}
              onRemove={() => handleChildRemove(idx)}
            />
          ))}
          {(field.fields ?? []).length === 0 && (
            <div className="px-2 py-1 text-[11px] text-[var(--text-tertiary)]">
              Empty object — click + to add nested properties.
            </div>
          )}
        </div>
      )}

      {/* Array item definition */}
      {field.type === 'array' && childrenExpanded && field.itemField && (
        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)]/30 p-2">
          <MockFieldRow
            field={field.itemField}
            depth={depth + 1}
            isArrayItem
            globalNullProbability={globalNullProbability}
            globalOptionalProbability={globalOptionalProbability}
            onChange={(updatedItem) => onChange({ ...field, itemField: updatedItem })}
          />
        </div>
      )}
    </div>
  );
}
