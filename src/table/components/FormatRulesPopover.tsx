import { useState } from 'react';
import type {
  CellTone,
  ColumnConfig,
  FormatRule,
  RuleOperator,
} from '../types';

const FIELD =
  'h-6 rounded border border-slate-200 bg-white px-1 text-[10.5px] text-slate-700 focus:border-slate-400 focus:outline-none';

const TOOL_BUTTON =
  'shrink-0 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900';

const TOOL_BUTTON_ACTIVE =
  'shrink-0 rounded-md border border-slate-900 bg-slate-900 px-2 py-1 text-[11px] font-medium text-white transition';

const OPERATORS: Array<{ value: RuleOperator; label: string }> = [
  { value: 'lt', label: '<' },
  { value: 'lte', label: '≤' },
  { value: 'gt', label: '>' },
  { value: 'gte', label: '≥' },
  { value: 'eq', label: '=' },
  { value: 'contains', label: 'contains' },
];

const TONES: Array<{ value: CellTone; label: string }> = [
  { value: 'red', label: 'Red' },
  { value: 'amber', label: 'Amber' },
  { value: 'green', label: 'Green' },
];

const TONE_CHIP: Record<CellTone, string> = {
  red: 'bg-rose-100 text-rose-700',
  amber: 'bg-amber-100 text-amber-800',
  green: 'bg-emerald-100 text-emerald-700',
};

export interface FormatRulesPopoverProps {
  columns: ColumnConfig[];
  rules: FormatRule[];
  onChange: (rules: FormatRule[]) => void;
}

/**
 * Conditional formatting: per-column rules that tint matching cells. Rules are
 * saved with the table's layout and apply to the grid and the phone cards.
 */
export function FormatRulesPopover({
  columns,
  rules,
  onChange,
}: FormatRulesPopoverProps) {
  const [open, setOpen] = useState(false);
  const [columnId, setColumnId] = useState(
    () => columns.find((config) => config.renderer !== 'select')?.id ?? '',
  );
  const [operator, setOperator] = useState<RuleOperator>('lt');
  const [value, setValue] = useState('');
  const [tone, setTone] = useState<CellTone>('red');

  const labelOf = (id: string) =>
    columns.find((config) => config.id === id)?.label || id;

  const add = () => {
    if (columnId === '' || value.trim() === '') return;
    onChange([
      ...rules,
      {
        id: `rule_${Date.now().toString(36)}`,
        columnId,
        operator,
        value: value.trim(),
        tone,
      },
    ]);
    setValue('');
  };

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        className={open ? TOOL_BUTTON_ACTIVE : TOOL_BUTTON}
        aria-expanded={open}
        aria-label="Highlight rules"
        onClick={() => setOpen((current) => !current)}
      >
        Highlight
        {rules.length > 0 ? (
          <span
            className={`ml-1 rounded px-1 text-[9px] font-semibold ${
              open ? 'bg-white/20 text-white' : 'bg-amber-400/90 text-amber-950'
            }`}
          >
            {rules.length}
          </span>
        ) : null}
      </button>

      {open ? (
        <>
          <button
            type="button"
            aria-label="Close highlight rules"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 cursor-default bg-transparent"
          />
          <div
            role="dialog"
            aria-label="Highlight rules"
            className="absolute left-0 top-full z-50 mt-1 w-[280px] rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl"
          >
            <p className="px-2 py-1 text-[9.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">
              Highlight cells
            </p>

            {rules.length === 0 ? (
              <p className="px-2 py-1.5 text-[10.5px] leading-snug text-slate-500">
                No rules yet. Example: tint Price red when it is below 5.
              </p>
            ) : (
              <ul className="max-h-48 divide-y divide-slate-100 overflow-auto">
                {rules.map((rule) => (
                  <li
                    key={rule.id}
                    className="flex items-center justify-between gap-2 px-2 py-1"
                  >
                    <span className="min-w-0 truncate text-[10.5px] text-slate-700">
                      <span className="font-medium">{labelOf(rule.columnId)}</span>{' '}
                      {OPERATORS.find((item) => item.value === rule.operator)?.label}{' '}
                      {rule.value}
                      <span
                        className={`ml-1.5 rounded px-1 py-0.5 text-[9px] font-semibold ${TONE_CHIP[rule.tone]}`}
                      >
                        {rule.tone}
                      </span>
                    </span>
                    <button
                      type="button"
                      aria-label={`Delete rule on ${labelOf(rule.columnId)}`}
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

            <div className="mt-1 space-y-1.5 border-t border-slate-100 pt-1.5">
              <div className="flex items-center gap-1">
                <select
                  value={columnId}
                  onChange={(event) => setColumnId(event.target.value)}
                  aria-label="Rule column"
                  className={`${FIELD} min-w-0 flex-1`}
                >
                  {columns
                    .filter((config) => config.renderer !== 'select')
                    .map((config) => (
                      <option key={config.id} value={config.id}>
                        {config.label || config.id}
                      </option>
                    ))}
                </select>
                <select
                  value={operator}
                  onChange={(event) =>
                    setOperator(event.target.value as RuleOperator)
                  }
                  aria-label="Rule operator"
                  className={FIELD}
                >
                  {OPERATORS.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
                <input
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') add();
                  }}
                  placeholder="Value"
                  aria-label="Rule value"
                  className={`${FIELD} w-[64px]`}
                />
                <select
                  value={tone}
                  onChange={(event) => setTone(event.target.value as CellTone)}
                  aria-label="Rule colour"
                  className={FIELD}
                >
                  {TONES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={add}
                  disabled={value.trim() === ''}
                  className="shrink-0 rounded border border-slate-300 bg-white px-1.5 py-1 text-[10px] font-medium text-slate-700 transition enabled:hover:border-slate-500 enabled:hover:text-slate-900 disabled:opacity-40"
                >
                  Add
                </button>
              </div>
              <p className="px-1 text-[9.5px] leading-snug text-slate-400">
                Rules are saved with this table and tint matching cells in the
                grid and on phone cards.
              </p>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
