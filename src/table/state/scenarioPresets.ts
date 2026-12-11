import { ADJUSTMENT_OPS, type AdjustmentOp } from '../core/adjustment';

/** One stored adjustment: the column key and the value to apply to it. */
export interface ScenarioPresetTarget {
  columnId: string;
  op: AdjustmentOp;
  value: number;
}

/** A named set of adjustments, reusable in the same table. */
export interface ScenarioPreset {
  id: string;
  name: string;
  targets: ScenarioPresetTarget[];
  createdAt: number;
}

const STORAGE_KEY = 'variant-pricing-table.scenario-presets.v1';
const STORAGE_VERSION = 1;
/** Matches the row-template cap: enough presets, without an unbounded key. */
export const SCENARIO_PRESET_CAP = 20;
/** A preset with more targets than this is a malformed payload, not a scenario. */
const TARGET_CAP = 50;

function storageKey(scope?: string): string {
  return scope ? `${STORAGE_KEY}:${scope}` : STORAGE_KEY;
}

const OPS = new Set<string>(ADJUSTMENT_OPS.map((option) => option.op));

function parseTarget(value: unknown): ScenarioPresetTarget | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.columnId !== 'string' || raw.columnId === '') return null;
  if (typeof raw.op !== 'string' || !OPS.has(raw.op)) return null;
  if (typeof raw.value !== 'number' || !Number.isFinite(raw.value)) return null;
  return {
    columnId: raw.columnId,
    op: raw.op as AdjustmentOp,
    value: raw.value,
  };
}

function parsePreset(value: unknown): ScenarioPreset | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== 'string' || raw.id === '') return null;
  if (typeof raw.name !== 'string' || raw.name.trim() === '') return null;
  if (!Array.isArray(raw.targets) || raw.targets.length > TARGET_CAP) {
    return null;
  }
  const targets: ScenarioPresetTarget[] = [];
  for (const entry of raw.targets) {
    const target = parseTarget(entry);
    if (target) targets.push(target);
  }
  if (targets.length === 0) return null;
  return {
    id: raw.id,
    name: raw.name.trim(),
    targets,
    createdAt:
      typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
        ? raw.createdAt
        : 0,
  };
}

/** Reads this table's saved scenarios; malformed entries are dropped. */
export function loadScenarioPresets(scope?: string): ScenarioPreset[] {
  try {
    const stored = window.localStorage.getItem(storageKey(scope));
    if (!stored) return [];
    const parsed = JSON.parse(stored) as {
      version?: unknown;
      presets?: unknown;
    };
    if (
      !parsed ||
      parsed.version !== STORAGE_VERSION ||
      !Array.isArray(parsed.presets)
    ) {
      return [];
    }
    const presets: ScenarioPreset[] = [];
    for (const entry of parsed.presets) {
      const preset = parsePreset(entry);
      if (preset) presets.push(preset);
    }
    return presets.slice(0, SCENARIO_PRESET_CAP);
  } catch {
    return [];
  }
}

export function saveScenarioPresets(
  presets: ScenarioPreset[],
  scope?: string,
): void {
  try {
    window.localStorage.setItem(
      storageKey(scope),
      JSON.stringify({
        version: STORAGE_VERSION,
        presets: presets.slice(0, SCENARIO_PRESET_CAP),
      }),
    );
  } catch {
    // Private mode or a full quota: presets stay in memory for this session.
  }
}

/**
 * Adds a preset at the front. A name that already exists (ignoring case and
 * outer space) replaces that preset and keeps its id, so saving the same name
 * again updates it instead of filling the cap with near duplicates.
 */
export function addScenarioPreset(
  presets: ScenarioPreset[],
  name: string,
  targets: ScenarioPresetTarget[],
  options: { id?: string; createdAt?: number } = {},
): ScenarioPreset[] {
  const trimmed = name.trim();
  if (trimmed === '' || targets.length === 0) return presets;
  const existing = presets.find(
    (preset) => preset.name.toLowerCase() === trimmed.toLowerCase(),
  );
  const id =
    existing?.id ??
    options.id ??
    `scn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const preset: ScenarioPreset = {
    id,
    name: trimmed,
    targets: targets.slice(0, TARGET_CAP),
    createdAt: options.createdAt ?? Date.now(),
  };
  return [preset, ...presets.filter((entry) => entry.id !== id)].slice(
    0,
    SCENARIO_PRESET_CAP,
  );
}

export function removeScenarioPreset(
  presets: ScenarioPreset[],
  id: string,
): ScenarioPreset[] {
  const next = presets.filter((preset) => preset.id !== id);
  return next.length === presets.length ? presets : next;
}

export function clearScenarioPresets(scope?: string): void {
  try {
    window.localStorage.removeItem(storageKey(scope));
  } catch {
    // Nothing to clear.
  }
}
