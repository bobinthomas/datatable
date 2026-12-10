import { useState } from 'react';
import type { ColumnConfig } from '../types';
import {
  OPERATOR_LABELS,
  checkableColumns,
  describeRule,
  numericColumns,
  type IntegrityIssue,
  type IntegrityOperator,
  type IntegrityRule,
  type IntegritySeverity,
  type IntegritySummary,
} from '../core/integrity';

const FIELD =
  'h-6 min-w-0 rounded border border-slate-200 bg-white px-1 text-[10.5px] text-slate-700 focus:border-slate-400 focus:outline-none';

const TOOL_BUTTON =
  'shrink-0 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900';

const TOOL_BUTTON_ACTIVE =
  'shrink-0 rounded-md border border-slate-900 bg-slate-900 px-2 py-1 text-[11px] font-medium text-white transition';

const SEVERITY_CHIP: Record<IntegritySeverity, string> = {
  error: 'bg-rose-100 text-rose-700',
  warn: 'bg-amber-100 text-amber-800',
};

const OPERATORS: IntegrityOperator[] = ['lt', 'lte', 'gt', 'gte', 'eq', 'neq'];

export interface IntegrityPopoverProps {
  columns: ColumnConfig[];
  rules: IntegrityRule[];
  issues: IntegrityIssue[];
  summary: IntegritySummary;
  onChange: (rules: IntegrityRule[]) => void;
}

/** Next rule id; only needs to be unique within the table. */
function nextRuleId(): string {
  return `check_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 4)}`;
}

/**
 * Data checks panel: the rules, what they currently flag, and the form to add
 * one. Rules compare two columns, compare a column with a number, or require a
 * column to be unique; they are stored with the table's layout.
 */
export function IntegrityPopover({
  columns,
  rules,
  issues,
  summary,
  onChange,
}: IntegrityPopoverProps) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'compare' | 'duplicate'>('compare');
  const numeric = numericColumns(columns);
  const checkable = checkableColumns(columns);
  const [columnId, setColumnId] = useState(numeric[0]?.id ?? '');
  const [operator, setOperator] = useState<IntegrityOperator>('lt');
  const [targetMode, setTargetMode] = useState<'column' | 'value'>('column');
  const [compareColumnId, setCompareColumnId] = useState(numeric[1]?.id ?? '');
  const [compareValue, setCompareValue] = useState('');
  const [severity, setSeverity] = useState<IntegritySeverity>('error');

  const labelOf = (id: string) =>
    columns.find((config) => config.id === id)?.label || id;

  const canAdd =
    columnId !== '' &&
    (kind === 'duplicate' ||
      (targetMode === 'column'
        ? compareColumnId !== '' && compareColumnId !== columnId
        : compareValue.trim() !== '' && Number.isFinite(Number(compareValue))));

  const add = () => {
    if (!canAdd) return;
    const id = nextRuleId();
    if (kind === 'duplicate') {
      onChange([...rules, { id, kind: 'duplicate', severity, columnId }]);
    } else if (targetMode === 'column') {
      onChange([
        ...rules,
        {
          id,
          kind: 'compare',
          severity,
          columnId,
          operator,
          compareColumnId,
        },
      ]);
    } else {
      onChange([
        ...rules,
        {
          id,
          kind: 'compare',
          severity,
          columnId,
          operator,
          compareValue: Number(compareValue),
        },
      ]);
    }
    setCompareValue('');
  };

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        className={open ? TOOL_BUTTON_ACTIVE : TOOL_BUTTON}
        aria-expanded={open}
        aria-label="Data checks"
        onClick={() => setOpen((current) => !current)}
      >
        Checks
        {summary.errors + summary.warnings > 0 ? (
          <span
            className={`ml-1 rounded px-1 text-[9px] font-semibold ${
              open
                ? 'bg-white/20 text-white'
                : summary.errors > 0
                  ? 'bg-rose-500 text-white'
                  : 'bg-amber-400/90 text-amber-950'
            }`}
          >
            {summary.errors + summary.warnings}
          </span>
        ) : rules.length > 0 ? (
          <span className="ml-1 rounded bg-slate-100 px-1 text-[9px] font-semibold text-slate-600">
            {rules.length}
          </span>
        ) : null}
      </button>

      {open ? (
        <>
          <button
            type="button"
            aria-label="Close data checks"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 cursor-default bg-transparent"
          />
          <div
            role="dialog"
            aria-label="Data checks"
            className="absolute left-0 top-full z-50 mt-1 w-[320px] rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl"
          >
            <p className="px-2 py-1 text-[9.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">
              Data checks
            </p>

            {rules.length === 0 ? (
              <p className="px-2 py-1.5 text-[10.5px] leading-snug text-slate-500">
                No checks yet. A check compares two columns (Price below Cost),
                a column with a number (Margin below 20), or requires a column
                to be unique (SKU).
              </p>
            ) : (
              <ul className="max-h-40 divide-y divide-slate-100 overflow-auto">
                {rules.map((rule) => (
                  <li
                    key={rule.id}
                    className="flex items-center justify-between gap-2 px-2 py-1"
                  >
                    <span className="min-w-0 truncate text-[10.5px] text-slate-700">
                      {describeRule(rule, labelOf)}
                      <span
                        className={`ml-1.5 rounded px-1 py-0.5 text-[9px] font-semibold ${SEVERITY_CHIP[rule.severity]}`}
                      >
                        {rule.severity}
                      </span>
                    </span>
                    <button
                      type="button"
                      aria-label={`Delete check ${describeRule(rule, labelOf)}`}
                      onClick={() =>
                        onChange(rules.filter((entry) => entry.id !== rule.id))
                      }
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[12px] text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-1 border-t border-slate-100 pt-1.5">
              <p className="px-2 py-1 text-[9.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                {summary.errors + summary.warnings === 0
                  ? 'Nothing flagged'
                  : `${summary.errors} error${summary.errors === 1 ? '' : 's'}, ${
                      summary.warnings
                    } warning${summary.warnings === 1 ? '' : 's'} in ${
                      summary.rows
                    } row${summary.rows === 1 ? '' : 's'}`}
              </p>
              {issues.length === 0 ? (
                <p className="px-2 pb-1 text-[10.5px] text-slate-500">
                  {rules.length === 0
                    ? 'Add a check to screen the table before exporting.'
                    : 'Every row passes the current checks.'}
                </p>
              ) : (
                <ul className="max-h-32 overflow-auto px-2 pb-1">
                  {issues.slice(0, 12).map((issue) => (
                    <li
                      key={`${issue.ruleId}:${issue.rowId}`}
                      className="flex items-start gap-1 py-0.5 text-[10px] leading-snug text-slate-600"
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${
                          issue.severity === 'error'
                            ? 'bg-rose-500'
                            : 'bg-amber-400'
                        }`}
                      />
                      <span className="min-w-0">
                        <span className="font-medium text-slate-700">
                          {issue.rowLabel}
                        </span>{' '}
                        {issue.message}
                      </span>
                    </li>
                  ))}
                  {issues.length > 12 ? (
                    <li className="py-0.5 text-[10px] text-slate-400">
                      +{issues.length - 12} more
                    </li>
                  ) : null}
                </ul>
              )}
            </div>

            <div className="mt-1 space-y-1.5 border-t border-slate-100 pt-1.5">
              <div className="flex items-center gap-1">
                <select
                  value={kind}
                  onChange={(event) => {
                    const next = event.target.value as 'compare' | 'duplicate';
                    setKind(next);
                    if (next === 'compare' && !numeric.some((c) => c.id === columnId)) {
                      setColumnId(numeric[0]?.id ?? '');
                    }
                  }}
                  aria-label="Check kind"
                  className={`${FIELD} flex-1`}
                >
                  <option value="compare">Compares</option>
                  <option value="duplicate">Must be unique</option>
                </select>
                <select
                  value={columnId}
                  onChange={(event) => setColumnId(event.target.value)}
                  aria-label="Check column"
                  className={`${FIELD} flex-1`}
                >
                  {(kind === 'duplicate' ? checkable : numeric).map((config) => (
                    <option key={config.id} value={config.id}>
                      {config.label || config.id}
                    </option>
                  ))}
                </select>
              </div>

              {kind === 'compare' ? (
                <div className="flex items-center gap-1">
                  <select
                    value={operator}
                    onChange={(event) =>
                      setOperator(event.target.value as IntegrityOperator)
                    }
                    aria-label="Check operator"
                    className={FIELD}
                  >
                    {OPERATORS.map((value) => (
                      <option key={value} value={value}>
                        {OPERATOR_LABELS[value]}
                      </option>
                    ))}
                  </select>
                  <select
                    value={targetMode}
                    onChange={(event) =>
                      setTargetMode(event.target.value as 'column' | 'value')
                    }
                    aria-label="Check compares against"
                    className={FIELD}
                  >
                    <option value="column">column</option>
                    <option value="value">number</option>
                  </select>
                  {targetMode === 'column' ? (
                    <select
                      value={compareColumnId}
                      onChange={(event) => setCompareColumnId(event.target.value)}
                      aria-label="Check comparison column"
                      className={`${FIELD} flex-1`}
                    >
                      {numeric
                        .filter((config) => config.id !== columnId)
                        .map((config) => (
                          <option key={config.id} value={config.id}>
                            {config.label || config.id}
                          </option>
                        ))}
                    </select>
                  ) : (
                    <input
                      value={compareValue}
                      onChange={(event) => setCompareValue(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') add();
                      }}
                      inputMode="decimal"
                      placeholder="0"
                      aria-label="Check comparison value"
                      className={`${FIELD} w-[62px]`}
                    />
                  )}
                </div>
              ) : null}

              <div className="flex items-center gap-1">
                <select
                  value={severity}
                  onChange={(event) =>
                    setSeverity(event.target.value as IntegritySeverity)
                  }
                  aria-label="Check severity"
                  className={`${FIELD} flex-1`}
                >
                  <option value="error">Error — pauses export</option>
                  <option value="warn">Warning</option>
                </select>
                <button
                  type="button"
                  onClick={add}
                  disabled={!canAdd}
                  className="shrink-0 rounded border border-slate-300 bg-white px-1.5 py-1 text-[10px] font-medium text-slate-700 transition enabled:hover:border-slate-500 enabled:hover:text-slate-900 disabled:opacity-40"
                >
                  Add check
                </button>
              </div>
              <p className="px-1 text-[9.5px] leading-snug text-slate-400">
                Uses current edited values; blank cells are skipped. Errors must
                be acknowledged before a CSV export.
              </p>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
