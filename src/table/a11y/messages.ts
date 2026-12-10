import type { SortingState } from '@tanstack/react-table';
import { fmtPercent, moneyText } from '../format';
import type { ColumnConfig, TableRow } from '../types';

/**
 * Screen-reader wording for table actions.
 *
 * Kept as pure functions so the announcements can be unit-tested without a
 * browser, and so each message is derived from state (never from a guess about
 * what the table is about to do).
 */

export function columnLabel(config: ColumnConfig | undefined, id: string): string {
  const label = config?.label?.trim();
  if (label) return label;
  const key = config?.key?.trim();
  return key || id;
}

/** A cell value as it should be spoken, using the column's own formatting. */
export function spokenValue(config: ColumnConfig, value: unknown): string {
  if (value == null || value === '') return 'blank';
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (config.dataType === 'currency') {
      return moneyText(value, config.format?.decimals ?? 2, config.format);
    }
    if (config.dataType === 'percent') {
      return fmtPercent(value, config.format?.decimals ?? 2);
    }
    return String(value);
  }
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  return String(value);
}

/** A human name for the row, so a commit announcement identifies the record. */
export function rowLabel(row: TableRow): string {
  const style = row.values.style;
  const size = row.values.sizeLabel;
  const parts = [style, size].filter(
    (part): part is string => typeof part === 'string' && part.trim() !== '',
  );
  if (parts.length > 0) return parts.join(' · ');
  const first = Object.values(row.values).find(
    (value): value is string =>
      typeof value === 'string' && value.trim() !== '',
  );
  return first?.trim() ?? `row ${row.id}`;
}

export function commitMessage(args: {
  config: ColumnConfig;
  row: TableRow;
  previous: unknown;
  next: unknown;
}): string {
  const label = columnLabel(args.config, args.config.id);
  const value = spokenValue(args.config, args.next);
  if (Object.is(args.previous, args.next)) {
    return `${label} for ${rowLabel(args.row)} is unchanged at ${value}.`;
  }
  return `${label} for ${rowLabel(args.row)} set to ${value}.`;
}

export function cancelMessage(config: ColumnConfig): string {
  return `Edit cancelled. ${columnLabel(config, config.id)} unchanged.`;
}

export function resizeMessage(label: string, width: number): string {
  return `${label} column ${Math.round(width)} pixels wide.`;
}

export function rowHeightMessage(height: number): string {
  return `Row height ${Math.round(height)} pixels.`;
}

export function sortMessage(change: {
  label: string;
  direction: 'ascending' | 'descending';
  position: number;
  total: number;
}): string {
  const suffix =
    change.total > 1 ? `, sort ${change.position} of ${change.total}` : '';
  return `Sorted by ${change.label}, ${change.direction}${suffix}.`;
}

export function sortClearedMessage(labels: string[]): string {
  if (labels.length === 0) return 'Sorting cleared.';
  const joined = labels.join(', ');
  return labels.length === 1
    ? `Sorting removed from ${joined}.`
    : `Sorting removed from ${joined}.`;
}

/**
 * What a sort change did, from the before/after sorting state. Returns null
 * when the state object is unchanged, so no announcement is made.
 */
export function describeSortChange(
  previous: SortingState,
  next: SortingState,
  labelOf: (id: string) => string,
): string | null {
  if (previous === next) return null;

  const before = new Map(previous.map((entry) => [entry.id, entry]));
  const added = next.find((entry) => !before.has(entry.id));
  if (added) {
    return sortMessage({
      label: labelOf(added.id),
      direction: added.desc ? 'descending' : 'ascending',
      position: next.findIndex((entry) => entry.id === added.id) + 1,
      total: next.length,
    });
  }

  const removed = previous.filter(
    (entry) => !next.some((candidate) => candidate.id === entry.id),
  );
  if (removed.length > 0) {
    return sortClearedMessage(removed.map((entry) => labelOf(entry.id)));
  }

  // Same columns, different direction or priority.
  const changed = next.find(
    (entry) => before.get(entry.id)?.desc !== entry.desc,
  );
  if (changed) {
    return sortMessage({
      label: labelOf(changed.id),
      direction: changed.desc ? 'descending' : 'ascending',
      position: next.findIndex((entry) => entry.id === changed.id) + 1,
      total: next.length,
    });
  }
  return null;
}
