import type {
  Align,
  Aggregate,
  ColumnConfig,
  DataType,
  FilterKind,
  FormatRule,
  PinSide,
} from '../types';
import { withDefaults } from '../config/columnDefaults';
import { DEFAULT_CURRENCY, DEFAULT_LOCALE, isSupportedLocale } from '../format';
import {
  parseIntegrityRule,
  type IntegrityRule,
} from '../core/integrity';

export const COLUMN_STATE_VERSION = 3;
const STORAGE_KEY = 'variant-pricing-table.column-state.v1';

/** Imported tables pass their id so each keeps its own column layout. */
function storageKey(scope?: string): string {
  return scope ? `${STORAGE_KEY}:${scope}` : STORAGE_KEY;
}

const GENERIC_RENDERERS = new Set(['text', 'number', 'currency', 'percent']);
const DATA_TYPES: DataType[] = [
  'text',
  'number',
  'currency',
  'percent',
  'enum',
  'custom',
];
const AGGREGATES: Array<Aggregate | 'none'> = [
  'sum',
  'avg',
  'min',
  'max',
  'count',
  'none',
];
const FILTERS: FilterKind[] = ['text', 'numberRange', 'enum', 'none'];

/** Everything the user can change about one column, layered over its defaults. */
export interface ColumnOverride {
  visible?: boolean;
  pinned?: PinSide | 'none';
  width?: number;
  align?: Align;
  decimals?: number;
  /** ISO 4217 code for a currency column; falls back to the table's. */
  currency?: string;
  /** Header band name. Ignored while the column is pinned. */
  group?: string;
  /** Schema edits: survive reloads with the layout, per table. */
  label?: string;
  dataType?: DataType;
  aggregate?: Aggregate | 'none';
  filter?: FilterKind;
  mobilePrimary?: boolean;
  /** Governance flags; editable paths check these before writing. */
  protected?: boolean;
  required?: boolean;
}

/** A calculated column defined by an expression over the other columns. */
export interface ComputedColumnDef {
  id: string;
  label: string;
  expression: string;
  dataType: 'number' | 'currency' | 'percent';
  decimals: number;
  width: number;
}

export interface ColumnState {
  version: number;
  order: string[];
  overrides: Record<string, ColumnOverride>;
  computed: ComputedColumnDef[];
  rules: FormatRule[];
  /** Cross-field checks; saved with the table and carried in backups. */
  checks: IntegrityRule[];
  /** Money defaults for this table: ISO 4217 code and display locale. */
  currency?: string;
  locale?: string;
}

const CURRENCY_CODE = /^[A-Z]{3}$/;

function parseCurrency(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const code = value.trim().toUpperCase();
  return CURRENCY_CODE.test(code) ? code : undefined;
}

function parseLocale(value: unknown): string | undefined {
  if (typeof value !== 'string' || !isSupportedLocale(value)) return undefined;
  return value;
}

export function createColumnState(configs: ColumnConfig[]): ColumnState {
  return {
    version: COLUMN_STATE_VERSION,
    order: configs.map((config) => config.id),
    overrides: {},
    computed: [],
    rules: [],
    checks: [],
    currency: DEFAULT_CURRENCY,
    locale: DEFAULT_LOCALE,
  };
}

/** Builds a full column config from a calculated-column definition. */
function computedConfig(def: ComputedColumnDef): ColumnConfig {
  return {
    id: def.id,
    key: def.id,
    label: def.label,
    dataType: def.dataType,
    renderer: def.dataType,
    width: def.width,
    align: 'right',
    sortable: true,
    filter: 'numberRange',
    aggregate: 'sum',
    format: { decimals: def.decimals },
    computed: def.expression,
  };
}

/**
 * Merges runtime overrides onto the dictionary: order, pin, width, alignment,
 * precision, schema fields and calculated columns. Returned configs are
 * complete and in display order.
 */
export function applyColumnState(
  configs: ColumnConfig[],
  state: ColumnState,
): ColumnConfig[] {
  const base = configs.map(withDefaults);
  const baseIds = new Set(base.map((config) => config.id));
  const all = [
    ...base,
    ...state.computed
      .filter((def) => !baseIds.has(def.id))
      .map(computedConfig),
  ];
  const byId = new Map(all.map((config) => [config.id, config]));
  const known = new Set(byId.keys());

  const ordered = [
    ...state.order
      .filter((id) => known.has(id))
      .map((id) => byId.get(id))
      .filter((config): config is ColumnConfig => config !== undefined),
    ...all.filter((config) => !state.order.includes(config.id)),
  ];

  return ordered.map((config) => {
    const override = state.overrides[config.id];
    const pinned = override?.pinned ?? config.pinned;
    const decimals = override?.decimals ?? config.format?.decimals;
    // Pinned columns keep their dictionary band; only free columns regroup.
    const group =
      pinned === undefined || pinned === 'none'
        ? (override?.group ?? config.group)
        : config.group;
    const dataType = override?.dataType ?? config.dataType;
    const renderer =
      override?.dataType && GENERIC_RENDERERS.has(config.renderer)
        ? dataType === 'text'
          ? 'text'
          : dataType
        : config.renderer;
    const aggregate =
      override?.aggregate === 'none'
        ? undefined
        : (override?.aggregate ?? config.aggregate);
    // Currency columns carry their resolved money format, so every renderer,
    // export and announcement formats from the config alone.
    const currency =
      dataType === 'currency'
        ? (parseCurrency(override?.currency) ??
          parseCurrency(config.format?.currency) ??
          parseCurrency(state.currency) ??
          DEFAULT_CURRENCY)
        : undefined;
    const format =
      currency == null
        ? decimals === undefined
          ? config.format
          : { ...config.format, decimals }
        : {
            ...config.format,
            currency,
            locale: parseLocale(state.locale) ?? DEFAULT_LOCALE,
            ...(decimals === undefined ? {} : { decimals }),
          };

    return {
      ...config,
      label:
        override?.label != null && override.label.trim() !== ''
          ? override.label
          : config.label,
      dataType,
      renderer,
      group,
      width: override?.width ?? config.width,
      align: override?.align ?? config.align,
      pinned: pinned === 'none' ? undefined : pinned,
      aggregate,
      filter: override?.filter ?? config.filter,
      mobilePrimary: override?.mobilePrimary ?? config.mobilePrimary,
      protected: override?.protected ?? config.protected,
      required: override?.required ?? config.required,
      format,
    };
  });
}

export function toColumnVisibility(
  configs: ColumnConfig[],
  state: ColumnState,
): Record<string, boolean> {
  const visibility: Record<string, boolean> = {};
  for (const config of configs) {
    const override = state.overrides[config.id]?.visible;
    visibility[config.id] = override ?? config.defaultVisible !== false;
  }
  return visibility;
}

export function updateColumn(
  state: ColumnState,
  id: string,
  patch: ColumnOverride,
): ColumnState {
  return {
    ...state,
    overrides: {
      ...state.overrides,
      [id]: { ...state.overrides[id], ...patch },
    },
  };
}

export function addComputedColumn(
  state: ColumnState,
  def: Omit<ComputedColumnDef, 'id'> & { id?: string },
): ColumnState {
  const id = def.id ?? `calc_${state.computed.length + 1}`;
  const next: ComputedColumnDef = {
    id,
    label: def.label.trim() || 'Calculated',
    expression: def.expression,
    dataType: def.dataType,
    decimals: def.decimals,
    width: def.width,
  };
  return {
    ...state,
    computed: [...state.computed.filter((entry) => entry.id !== id), next],
    order: state.order.includes(id) ? state.order : [...state.order, id],
  };
}

export function removeComputedColumn(
  state: ColumnState,
  id: string,
): ColumnState {
  return {
    ...state,
    computed: state.computed.filter((entry) => entry.id !== id),
    order: state.order.filter((entry) => entry !== id),
    rules: state.rules.filter((rule) => rule.columnId !== id),
  };
}

export function moveColumn(
  state: ColumnState,
  id: string,
  direction: -1 | 1,
): ColumnState {
  const order = [...state.order];
  const index = order.indexOf(id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= order.length) return state;
  [order[index], order[target]] = [order[target], order[index]];
  return { ...state, order };
}

/** Moves `id` directly before `targetId` in the layout order. */
export function moveColumnBefore(
  state: ColumnState,
  id: string,
  targetId: string,
): ColumnState {
  if (id === targetId) return state;
  const order = state.order.filter((entry) => entry !== id);
  const target = order.indexOf(targetId);
  if (target < 0) return state;
  order.splice(target, 0, id);
  return { ...state, order };
}

/** Moves `id` directly after `targetId` in the layout order. */
export function moveColumnAfter(
  state: ColumnState,
  id: string,
  targetId: string,
): ColumnState {
  if (id === targetId) return state;
  const order = state.order.filter((entry) => entry !== id);
  const target = order.indexOf(targetId);
  if (target < 0) return state;
  order.splice(target + 1, 0, id);
  return { ...state, order };
}

function parseComputed(value: unknown): ComputedColumnDef[] {
  if (!Array.isArray(value)) return [];
  const defs: ComputedColumnDef[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = entry as Record<string, unknown>;
    if (typeof raw.id !== 'string' || raw.id === '') continue;
    if (typeof raw.label !== 'string') continue;
    if (typeof raw.expression !== 'string') continue;
    const dataType =
      raw.dataType === 'currency' || raw.dataType === 'percent'
        ? raw.dataType
        : 'number';
    const decimals =
      typeof raw.decimals === 'number' && Number.isFinite(raw.decimals)
        ? Math.max(0, Math.min(6, Math.round(raw.decimals)))
        : 2;
    const width =
      typeof raw.width === 'number' && Number.isFinite(raw.width)
        ? Math.max(80, Math.min(480, Math.round(raw.width)))
        : 150;
    defs.push({
      id: raw.id,
      label: raw.label,
      expression: raw.expression,
      dataType,
      decimals,
      width,
    });
  }
  return defs;
}

function parseRules(value: unknown, known: Set<string>): FormatRule[] {
  if (!Array.isArray(value)) return [];
  const rules: FormatRule[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = entry as Record<string, unknown>;
    if (typeof raw.id !== 'string' || typeof raw.columnId !== 'string') continue;
    if (!known.has(raw.columnId)) continue;
    if (
      raw.operator !== 'lt' &&
      raw.operator !== 'lte' &&
      raw.operator !== 'gt' &&
      raw.operator !== 'gte' &&
      raw.operator !== 'eq' &&
      raw.operator !== 'contains'
    ) {
      continue;
    }
    if (raw.tone !== 'red' && raw.tone !== 'amber' && raw.tone !== 'green') {
      continue;
    }
    rules.push({
      id: raw.id,
      columnId: raw.columnId,
      operator: raw.operator,
      value: typeof raw.value === 'string' ? raw.value : String(raw.value ?? ''),
      tone: raw.tone,
    });
  }
  return rules;
}

function parseChecks(value: unknown, known: Set<string>): IntegrityRule[] {
  if (!Array.isArray(value)) return [];
  const checks: IntegrityRule[] = [];
  for (const entry of value) {
    const rule = parseIntegrityRule(entry, known);
    if (rule) checks.push(rule);
  }
  return checks;
}

function validOverride(value: unknown): value is ColumnOverride {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const raw = value as Record<string, unknown>;
  if (raw.pinned !== undefined && !['left', 'right', 'none'].includes(String(raw.pinned))) {
    return false;
  }
  if (
    raw.align !== undefined &&
    !['left', 'right', 'center'].includes(String(raw.align))
  ) {
    return false;
  }
  if (raw.dataType !== undefined && !DATA_TYPES.includes(raw.dataType as DataType)) {
    return false;
  }
  if (
    raw.aggregate !== undefined &&
    !AGGREGATES.includes(raw.aggregate as Aggregate | 'none')
  ) {
    return false;
  }
  if (raw.filter !== undefined && !FILTERS.includes(raw.filter as FilterKind)) {
    return false;
  }
  return true;
}

/** Reads a stored layout, dropping unknown ids and appending new columns. */
export function loadColumnState(
  configs: ColumnConfig[],
  scope?: string,
): ColumnState {
  const fallback = createColumnState(configs);
  try {
    const raw = window.localStorage.getItem(storageKey(scope));
    if (!raw) return fallback;

    const parsed = JSON.parse(raw) as Partial<ColumnState> & {
      version?: unknown;
    };
    if (
      !parsed ||
      (parsed.version !== 1 &&
        parsed.version !== 2 &&
        parsed.version !== COLUMN_STATE_VERSION) ||
      !Array.isArray(parsed.order)
    ) {
      return fallback;
    }

    const computed = parseComputed(parsed.computed);
    const known = new Set([
      ...configs.map((config) => config.id),
      ...computed.map((def) => def.id),
    ]);
    const order = parsed.order.filter((id) => known.has(id));
    for (const id of known) {
      if (!order.includes(id)) order.push(id);
    }

    const overrides: Record<string, ColumnOverride> = {};
    for (const [id, override] of Object.entries(parsed.overrides ?? {})) {
      if (known.has(id) && validOverride(override)) {
        overrides[id] = override;
      }
    }

    return {
      version: COLUMN_STATE_VERSION,
      order,
      overrides,
      computed,
      rules: parseRules(parsed.rules, known),
      checks: parseChecks(parsed.checks, known),
      currency: parseCurrency(parsed.currency),
      locale: parseLocale(parsed.locale),
    };
  } catch {
    return fallback;
  }
}

export function saveColumnState(state: ColumnState, scope?: string): void {
  try {
    window.localStorage.setItem(
      storageKey(scope),
      JSON.stringify({ ...state, version: COLUMN_STATE_VERSION }),
    );
  } catch {
    // Private mode or storage disabled: the layout simply is not persisted.
  }
}

export function clearColumnState(scope?: string): void {
  try {
    window.localStorage.removeItem(storageKey(scope));
  } catch {
    // Nothing to clear.
  }
}
