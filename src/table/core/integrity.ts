import type { ColumnConfig } from '../types';

/**
 * Cross-field data checks.
 *
 * Per-cell validation only sees one value; these rules compare a cell with
 * another column, a fixed number, or the other rows of the same column. They
 * run on the current (edited) values and gate CSV export while errors stand.
 * Everything here is pure so the panel, the row markers and the export gate
 * all read the same verdicts.
 */

export type IntegrityOperator = 'lt' | 'lte' | 'gt' | 'gte' | 'eq' | 'neq';
export type IntegritySeverity = 'error' | 'warn';

export const OPERATOR_SYMBOLS: Record<IntegrityOperator, string> = {
  lt: '<',
  lte: '≤',
  gt: '>',
  gte: '≥',
  eq: '=',
  neq: '≠',
};

export const OPERATOR_LABELS: Record<IntegrityOperator, string> = {
  lt: 'is below',
  lte: 'is at most',
  gt: 'is above',
  gte: 'is at least',
  eq: 'equals',
  neq: 'differs from',
};

interface IntegrityRuleBase {
  id: string;
  severity: IntegritySeverity;
}

/** One cell compared with another column or a fixed number. */
export interface IntegrityCompareRule extends IntegrityRuleBase {
  kind: 'compare';
  columnId: string;
  operator: IntegrityOperator;
  /** Exactly one of these two is present. */
  compareColumnId?: string;
  compareValue?: number;
}

/** Every non-empty value in a column must appear once. */
export interface IntegrityDuplicateRule extends IntegrityRuleBase {
  kind: 'duplicate';
  columnId: string;
}

export type IntegrityRule = IntegrityCompareRule | IntegrityDuplicateRule;

/** One row as the checks see it: current values keyed by column id. */
export interface IntegrityRow {
  id: string;
  label: string;
  values: Record<string, unknown>;
}

export interface IntegrityIssue {
  ruleId: string;
  ruleLabel: string;
  severity: IntegritySeverity;
  rowId: string;
  rowLabel: string;
  /** Column the issue points at, for highlighting. */
  columnId: string;
  message: string;
}

export interface IntegrityRuleCount {
  ruleId: string;
  label: string;
  severity: IntegritySeverity;
  count: number;
}

export interface IntegritySummary {
  errors: number;
  warnings: number;
  /** Distinct rows with at least one issue. */
  rows: number;
  byRule: IntegrityRuleCount[];
}

function isNumeric(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Two significant figures of noise, so 0.1 + 0.2 still equals 0.3. */
const EPSILON = 1e-9;

/**
 * True when the pair matches the rule as written: a rule names the problem
 * ("Price below Cost"), so a match is what gets reported.
 */
export function matches(
  left: number,
  operator: IntegrityOperator,
  right: number,
): boolean {
  switch (operator) {
    case 'lt':
      return left < right;
    case 'lte':
      return left <= right;
    case 'gt':
      return left > right;
    case 'gte':
      return left >= right;
    case 'eq':
      return Math.abs(left - right) <= EPSILON;
    case 'neq':
      return Math.abs(left - right) > EPSILON;
  }
}

/** 12.5 stays 12.5; 12.50 and 12.0 lose the noise. */
export function formatCheckValue(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

/** Case and spacing are not a difference for a key column. */
function normaliseKey(value: unknown): string | null {
  if (value == null) return null;
  const text = String(value).trim().toLowerCase().replace(/\s+/g, ' ');
  return text === '' ? null : text;
}

/** Reads the rule as a phrase; labels follow column renames. */
export function describeRule(
  rule: IntegrityRule,
  labelOf: (columnId: string) => string,
): string {
  const left = labelOf(rule.columnId);
  if (rule.kind === 'duplicate') return `${left} unique`;
  const right =
    rule.compareColumnId != null
      ? labelOf(rule.compareColumnId)
      : formatCheckValue(rule.compareValue ?? 0);
  return `${left} ${OPERATOR_SYMBOLS[rule.operator]} ${right}`;
}

/**
 * Evaluates every rule over the given rows.
 *
 * A rule is the problem it names, so rows where the comparison holds are
 * reported. A comparison is skipped when either side is blank or non-numeric:
 * a missing cost is "unknown", not "price below cost". Duplicate checks ignore
 * empty values for the same reason. Issues come back in rule order, then row
 * order.
 */
export function evaluateIntegrity(
  rules: IntegrityRule[],
  rows: IntegrityRow[],
  labelOf: (columnId: string) => string,
): IntegrityIssue[] {
  const issues: IntegrityIssue[] = [];

  for (const rule of rules) {
    const ruleLabel = describeRule(rule, labelOf);

    if (rule.kind === 'duplicate') {
      const groups = new Map<string, IntegrityRow[]>();
      for (const row of rows) {
        const key = normaliseKey(row.values[rule.columnId]);
        if (key == null) continue;
        const list = groups.get(key) ?? [];
        list.push(row);
        groups.set(key, list);
      }
      for (const [key, matches] of groups) {
        if (matches.length < 2) continue;
        for (const row of matches) {
          issues.push({
            ruleId: rule.id,
            ruleLabel,
            severity: rule.severity,
            rowId: row.id,
            rowLabel: row.label,
            columnId: rule.columnId,
            message: `${labelOf(rule.columnId)} “${key}” repeats in ${matches.length} rows`,
          });
        }
      }
      continue;
    }

    const rightLabel =
      rule.compareColumnId != null
        ? labelOf(rule.compareColumnId)
        : null;

    for (const row of rows) {
      const left = row.values[rule.columnId];
      const right =
        rule.compareColumnId != null
          ? row.values[rule.compareColumnId]
          : rule.compareValue;
      if (!isNumeric(left) || !isNumeric(right)) continue;
      if (!matches(left, rule.operator, right)) continue;
      issues.push({
        ruleId: rule.id,
        ruleLabel,
        severity: rule.severity,
        rowId: row.id,
        rowLabel: row.label,
        columnId: rule.columnId,
        message: `${labelOf(rule.columnId)} ${formatCheckValue(left)} ${
          OPERATOR_SYMBOLS[rule.operator]
        } ${rightLabel ?? ''}${rightLabel ? ' ' : ''}${formatCheckValue(right)}`.trim(),
      });
    }
  }

  return issues;
}

/** Counts for the badge, the panel and the export gate. */
export function summariseIssues(issues: IntegrityIssue[]): IntegritySummary {
  const byRule = new Map<string, IntegrityRuleCount>();
  const rows = new Set<string>();
  let errors = 0;
  let warnings = 0;

  for (const issue of issues) {
    rows.add(issue.rowId);
    if (issue.severity === 'error') errors += 1;
    else warnings += 1;
    const entry = byRule.get(issue.ruleId) ?? {
      ruleId: issue.ruleId,
      label: issue.ruleLabel,
      severity: issue.severity,
      count: 0,
    };
    entry.count += 1;
    byRule.set(issue.ruleId, entry);
  }

  return { errors, warnings, rows: rows.size, byRule: [...byRule.values()] };
}

/** Columns a rule may point at: anything with values, control cells aside. */
export function checkableColumns(columns: ColumnConfig[]): ColumnConfig[] {
  return columns.filter(
    (config) => config.renderer !== 'select' && config.renderer !== 'expand',
  );
}

/** Numeric columns, for the comparison sides. */
export function numericColumns(columns: ColumnConfig[]): ColumnConfig[] {
  return checkableColumns(columns).filter(
    (config) =>
      config.dataType === 'number' ||
      config.dataType === 'currency' ||
      config.dataType === 'percent',
  );
}

/**
 * Validates one stored rule. Unknown columns (removed or renamed schemas) are
 * dropped rather than left to fail silently at evaluation time.
 */
export function parseIntegrityRule(
  value: unknown,
  knownColumns: Set<string>,
): IntegrityRule | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== 'string' || raw.id === '') return null;
  if (typeof raw.columnId !== 'string' || !knownColumns.has(raw.columnId)) {
    return null;
  }
  const severity: IntegritySeverity =
    raw.severity === 'warn' ? 'warn' : 'error';

  if (raw.kind === 'duplicate') {
    return { id: raw.id, kind: 'duplicate', severity, columnId: raw.columnId };
  }
  if (raw.kind !== 'compare') return null;
  if (
    raw.operator !== 'lt' &&
    raw.operator !== 'lte' &&
    raw.operator !== 'gt' &&
    raw.operator !== 'gte' &&
    raw.operator !== 'eq' &&
    raw.operator !== 'neq'
  ) {
    return null;
  }

  if (typeof raw.compareColumnId === 'string') {
    if (!knownColumns.has(raw.compareColumnId)) return null;
    if (raw.compareColumnId === raw.columnId) return null;
    return {
      id: raw.id,
      kind: 'compare',
      severity,
      columnId: raw.columnId,
      operator: raw.operator,
      compareColumnId: raw.compareColumnId,
    };
  }

  if (
    typeof raw.compareValue !== 'number' ||
    !Number.isFinite(raw.compareValue)
  ) {
    return null;
  }

  return {
    id: raw.id,
    kind: 'compare',
    severity,
    columnId: raw.columnId,
    operator: raw.operator,
    compareValue: raw.compareValue,
  };
}
