import type { CellValue } from '../types';

/** A saved row's values, reusable for adding a row with one click. */
export interface RowTemplate {
  id: string;
  name: string;
  values: Record<string, CellValue>;
  createdAt: number;
}

const STORAGE_KEY = 'variant-pricing-table.row-templates.v1';
/** Templates saved for every table live under one key, not a table scope. */
const SHARED_STORAGE_KEY = 'variant-pricing-table.row-templates.shared.v1';
const STORAGE_VERSION = 1;
/** Enough presets for a real workflow without letting the key grow unbounded. */
export const ROW_TEMPLATE_CAP = 20;

/** Templates belong to one table, like its layout and views. */
function storageKey(scope?: string): string {
  return scope ? `${STORAGE_KEY}:${scope}` : STORAGE_KEY;
}

function isCellValue(value: unknown): value is CellValue {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

function parseTemplate(value: unknown): RowTemplate | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== 'string' || raw.id === '') return null;
  if (typeof raw.name !== 'string' || raw.name.trim() === '') return null;
  if (!raw.values || typeof raw.values !== 'object' || Array.isArray(raw.values)) {
    return null;
  }
  const values: Record<string, CellValue> = {};
  for (const [key, cell] of Object.entries(raw.values as Record<string, unknown>)) {
    if (key === '__proto__' || !isCellValue(cell)) continue;
    values[key] = cell;
  }
  return {
    id: raw.id,
    name: raw.name.trim(),
    values,
    createdAt:
      typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
        ? raw.createdAt
        : 0,
  };
}

function readTemplates(key: string): RowTemplate[] {
  try {
    const stored = window.localStorage.getItem(key);
    if (!stored) return [];
    const parsed = JSON.parse(stored) as {
      version?: unknown;
      templates?: unknown;
    };
    if (
      !parsed ||
      parsed.version !== STORAGE_VERSION ||
      !Array.isArray(parsed.templates)
    ) {
      return [];
    }
    const templates: RowTemplate[] = [];
    for (const entry of parsed.templates) {
      const template = parseTemplate(entry);
      if (template) templates.push(template);
    }
    return templates.slice(0, ROW_TEMPLATE_CAP);
  } catch {
    return [];
  }
}

function writeTemplates(key: string, templates: RowTemplate[]): void {
  try {
    window.localStorage.setItem(
      key,
      JSON.stringify({
        version: STORAGE_VERSION,
        templates: templates.slice(0, ROW_TEMPLATE_CAP),
      }),
    );
  } catch {
    // Private mode or a full quota: templates stay in memory for this session.
  }
}

/** Reads this table's templates; malformed entries are dropped, not fatal. */
export function loadRowTemplates(scope?: string): RowTemplate[] {
  return readTemplates(storageKey(scope));
}

export function saveRowTemplates(
  templates: RowTemplate[],
  scope?: string,
): void {
  writeTemplates(storageKey(scope), templates);
}

/** Reads the templates every table can insert. */
export function loadSharedRowTemplates(): RowTemplate[] {
  return readTemplates(SHARED_STORAGE_KEY);
}

export function saveSharedRowTemplates(templates: RowTemplate[]): void {
  writeTemplates(SHARED_STORAGE_KEY, templates);
}

export function clearSharedRowTemplates(): void {
  try {
    window.localStorage.removeItem(SHARED_STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** Adds a template at the front; a blank name or a duplicate id is refused. */
export function addRowTemplate(
  templates: RowTemplate[],
  name: string,
  values: Record<string, CellValue>,
  options: { id?: string; createdAt?: number } = {},
): RowTemplate[] {
  const trimmed = name.trim();
  if (trimmed === '') return templates;
  const id =
    options.id ??
    `tpl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  if (templates.some((template) => template.id === id)) return templates;
  const template: RowTemplate = {
    id,
    name: trimmed,
    values,
    createdAt: options.createdAt ?? Date.now(),
  };
  return [template, ...templates].slice(0, ROW_TEMPLATE_CAP);
}

export function removeRowTemplate(
  templates: RowTemplate[],
  id: string,
): RowTemplate[] {
  const next = templates.filter((template) => template.id !== id);
  return next.length === templates.length ? templates : next;
}

export function clearRowTemplates(scope?: string): void {
  try {
    window.localStorage.removeItem(storageKey(scope));
  } catch {
    // Nothing to clear.
  }
}
