import { useMemo, useState } from 'react';
import { compileExpression } from '../compute/expression';
import { cx } from '../cx';
import {
  DEFAULT_CURRENCY,
  DEFAULT_LOCALE,
  isSupportedLocale,
} from '../format';
import { SheetGrip } from './SheetGrip';
import {
  addComputedColumn,
  moveColumn,
  moveColumnBefore,
  removeComputedColumn,
  updateColumn,
  type ColumnState,
} from '../state/columnState';
import type {
  Aggregate,
  Align,
  ColumnConfig,
  DataType,
  FilterKind,
  PinSide,
} from '../types';

const ALIGN_OPTIONS: Align[] = ['left', 'center', 'right'];
const TYPE_OPTIONS: DataType[] = ['text', 'number', 'currency', 'percent'];
const AGGREGATE_OPTIONS: Array<{ value: Aggregate | 'none'; label: string }> = [
  { value: 'none', label: 'No total' },
  { value: 'sum', label: 'Sum' },
  { value: 'avg', label: 'Avg' },
  { value: 'min', label: 'Min' },
  { value: 'max', label: 'Max' },
  { value: 'count', label: 'Count' },
];
const FILTER_OPTIONS: Array<{ value: FilterKind; label: string }> = [
  { value: 'text', label: 'Text filter' },
  { value: 'numberRange', label: 'Range filter' },
  { value: 'enum', label: 'List filter' },
  { value: 'none', label: 'No filter' },
];

const PIN_OPTIONS: Array<{ value: PinSide | 'none'; label: string }> = [
  { value: 'none', label: 'Free' },
  { value: 'left', label: 'Pin left' },
  { value: 'right', label: 'Pin right' },
];

const FIELD =
  'h-6 rounded border border-slate-200 bg-white px-1 text-[10.5px] text-slate-700 focus:border-slate-400 focus:outline-none';

const ARROW =
  'flex h-5 w-5 items-center justify-center rounded border border-slate-200 text-[10px] text-slate-500 transition enabled:hover:border-slate-400 enabled:hover:text-slate-900 disabled:opacity-30';

function commitNumber(
  input: HTMLInputElement,
  min: number,
  max: number,
  fallback: number,
  apply: (value: number) => void,
) {
  const parsed = Number(input.value);
  if (input.value.trim() !== '' && Number.isFinite(parsed)) {
    apply(Math.min(max, Math.max(min, Math.round(parsed))));
  } else {
    input.value = String(fallback);
  }
}

const isNumericType = (type: DataType) =>
  type === 'number' || type === 'currency' || type === 'percent';

export interface ColumnSettingsProps {
  configs: ColumnConfig[];
  state: ColumnState;
  onChange: (next: ColumnState) => void;
  onReset: () => void;
  onClose: () => void;
}

/**
 * Per-column configuration: visibility, order, pin, width, precision, schema
 * (label, type, total, filter, phone-card role) plus calculated columns.
 */
export function ColumnSettings({
  configs,
  state,
  onChange,
  onReset,
  onClose,
}: ColumnSettingsProps) {
  const [selectedForGroup, setSelectedForGroup] = useState<Set<string>>(
    () => new Set(),
  );
  const [groupName, setGroupName] = useState('');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [calcName, setCalcName] = useState('');
  const [calcExpression, setCalcExpression] = useState('');
  const [calcType, setCalcType] =
    useState<'number' | 'currency' | 'percent'>('number');

  const calcError = useMemo(() => {
    if (calcExpression.trim() === '') return '';
    const compiled = compileExpression(calcExpression, configs);
    return compiled.ok ? '' : compiled.error;
  }, [calcExpression, configs]);

  const groupSelected = () => {
    let next = state;
    for (const id of selectedForGroup) {
      next = updateColumn(next, id, { group: groupName.trim() });
    }
    onChange(next);
    setSelectedForGroup(new Set());
  };

  const isVisible = (config: ColumnConfig) =>
    state.overrides[config.id]?.visible ?? config.defaultVisible !== false;
  const pinOf = (config: ColumnConfig) =>
    state.overrides[config.id]?.pinned ?? config.pinned ?? 'none';

  const visibleCount = configs.filter(isVisible).length;
  const pinnedCount = configs.filter((config) => pinOf(config) !== 'none').length;
  const moneyCurrency = state.currency ?? DEFAULT_CURRENCY;
  const moneyLocale = state.locale ?? DEFAULT_LOCALE;

  const commitCurrency = (input: HTMLInputElement) => {
    const code = input.value.trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(code)) onChange({ ...state, currency: code });
    else input.value = moneyCurrency;
  };

  const commitLocale = (input: HTMLInputElement) => {
    const locale = input.value.trim();
    if (isSupportedLocale(locale)) onChange({ ...state, locale });
    else input.value = moneyLocale;
  };
  const groupOptions = [
    ...new Set(
      configs
        .map((config) => config.group)
        .filter((group): group is string => Boolean(group)),
    ),
  ];

  const addCalculated = () => {
    if (calcName.trim() === '' || calcError !== '') return;
    if (calcExpression.trim() === '') return;
    onChange(
      addComputedColumn(state, {
        id: `calc_${Date.now().toString(36)}`,
        label: calcName,
        expression: calcExpression,
        dataType: calcType,
        decimals: 2,
        width: 150,
      }),
    );
    setCalcName('');
    setCalcExpression('');
  };

  return (
    <aside
      role="dialog"
      aria-label="Column settings"
      className="absolute inset-x-0 bottom-0 z-50 flex max-h-[88%] w-full flex-col rounded-t-2xl border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-16px_24px_-16px_rgba(15,23,42,0.4)] sm:inset-x-auto sm:inset-y-0 sm:right-0 sm:max-h-none sm:max-w-[420px] sm:rounded-none sm:border-l sm:border-t-0 sm:pb-0 sm:shadow-[-16px_0_24px_-16px_rgba(15,23,42,0.3)]"
    >
      <SheetGrip />
      <header className="flex items-start justify-between gap-2 border-b border-slate-200 px-3 py-2.5">
        <div>
          <h2 className="text-[12.5px] font-semibold text-slate-900">Columns</h2>
          <p className="text-[10.5px] text-slate-500">
            {visibleCount} of {configs.length} visible · {pinnedCount} pinned
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onReset}
            className="rounded border border-slate-200 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close column settings"
            className="flex h-5 w-5 items-center justify-center rounded text-[13px] leading-none text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            ×
          </button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-slate-500">
          Money
        </span>
        <label className="flex items-center gap-1 text-[9.5px] text-slate-400">
          currency
          <input
            key={`cur-${moneyCurrency}`}
            defaultValue={moneyCurrency}
            aria-label="Table currency code"
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
            onBlur={(event) => commitCurrency(event.currentTarget)}
            className={cx(FIELD, 'w-[46px] uppercase')}
          />
        </label>
        <label className="flex items-center gap-1 text-[9.5px] text-slate-400">
          locale
          <input
            key={`loc-${moneyLocale}`}
            defaultValue={moneyLocale}
            aria-label="Table number locale"
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
            onBlur={(event) => commitLocale(event.currentTarget)}
            className={cx(FIELD, 'w-[64px]')}
          />
        </label>
        <span className="text-[9.5px] text-slate-400">
          labels every currency column
        </span>
      </div>

      <datalist id="dt-column-groups">
        {groupOptions.map((group) => (
          <option key={group} value={group} />
        ))}
      </datalist>

      <div className="space-y-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <div>
          <p className="text-[10.5px] text-slate-500">
            Select free columns below, then name their header band.
          </p>
          <div className="mt-1 flex items-center gap-1.5">
            <input
              list="dt-column-groups"
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              placeholder="Header group"
              aria-label="Header group for selected columns"
              className={cx(FIELD, 'min-w-0 flex-1')}
            />
            <button
              type="button"
              disabled={selectedForGroup.size === 0}
              onClick={groupSelected}
              className="shrink-0 rounded border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-700 transition enabled:hover:border-slate-500 enabled:hover:text-slate-900 disabled:opacity-40"
            >
              Group {selectedForGroup.size || ''}
            </button>
          </div>
        </div>

        <div className="rounded border border-slate-200 bg-white px-2 py-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-slate-500">
            Calculated columns
          </p>
          {state.computed.length === 0 ? (
            <p className="mt-0.5 text-[10px] text-slate-500">
              No calculated columns. Example: Price - Cost, or{' '}
              <code>[Price] * 0.9</code>.
            </p>
          ) : (
            <ul className="mt-1 divide-y divide-slate-100">
              {state.computed.map((def) => {
                const compiled = compileExpression(def.expression, configs);
                return (
                  <li
                    key={def.id}
                    className="flex items-start justify-between gap-2 py-1"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[11px] font-medium text-slate-800">
                        {def.label}
                      </span>
                      <span className="block truncate font-mono text-[9.5px] text-slate-400">
                        {def.expression}
                      </span>
                      {!compiled.ok ? (
                        <span className="block text-[9.5px] text-rose-600">
                          {compiled.error}
                        </span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onChange(removeComputedColumn(state, def.id))
                      }
                      aria-label={`Delete calculated column ${def.label}`}
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[12px] text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <input
              value={calcName}
              onChange={(event) => setCalcName(event.target.value)}
              placeholder="Name"
              aria-label="Calculated column name"
              className={cx(FIELD, 'min-w-0 flex-1')}
            />
            <select
              value={calcType}
              onChange={(event) =>
                setCalcType(
                  event.target.value as 'number' | 'currency' | 'percent',
                )
              }
              aria-label="Calculated column type"
              className={FIELD}
            >
              <option value="number">Number</option>
              <option value="currency">Currency</option>
              <option value="percent">Percent</option>
            </select>
          </div>
          <div className="mt-1 flex items-center gap-1">
            <input
              value={calcExpression}
              onChange={(event) => setCalcExpression(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') addCalculated();
              }}
              placeholder="[Price] - [Cost]"
              aria-label="Calculated column expression"
              className={cx(FIELD, 'min-w-0 flex-1 font-mono')}
            />
            <button
              type="button"
              disabled={
                calcName.trim() === '' ||
                calcExpression.trim() === '' ||
                calcError !== ''
              }
              onClick={addCalculated}
              className="shrink-0 rounded border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-700 transition enabled:hover:border-slate-500 enabled:hover:text-slate-900 disabled:opacity-40"
            >
              Add
            </button>
          </div>
          {calcError ? (
            <p role="alert" className="mt-1 text-[9.5px] text-rose-600">
              {calcError}
            </p>
          ) : (
            <p className="mt-1 text-[9.5px] text-slate-400">
              Use column names in square brackets. Supports + − × ÷, parentheses
              and round/abs/min/max/coalesce.
            </p>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-auto">
        {configs.map((config, index) => {
          const override = state.overrides[config.id] ?? {};
          const visible = isVisible(config);
          const pinned = pinOf(config);
          const width = override.width ?? config.width;
          const align = override.align ?? config.align ?? 'left';
          const decimals = override.decimals ?? config.format?.decimals ?? 2;
          const currency =
            override.currency ??
            config.format?.currency ??
            moneyCurrency;
          const dataType = override.dataType ?? config.dataType;
          const numeric = isNumericType(dataType);
          const calculated = Boolean(config.computed);

          return (
            <div
              key={config.id}
              onDragOver={(event) => {
                if (
                  draggedId ||
                  event.dataTransfer.types.includes('text/plain')
                ) {
                  event.preventDefault();
                }
              }}
              onDrop={(event) => {
                const sourceId =
                  event.dataTransfer.getData('text/plain') || draggedId;
                if (!sourceId || sourceId === config.id) return;
                event.preventDefault();
                onChange(moveColumnBefore(state, sourceId, config.id));
                setDraggedId(null);
              }}
              className={cx(
                'px-3 py-2',
                draggedId === config.id && 'opacity-40',
              )}
            >
              <div className="flex items-center gap-2">
                <span
                  draggable
                  aria-hidden="true"
                  onDragStart={(event) => {
                    event.dataTransfer.setData('text/plain', config.id);
                    event.dataTransfer.effectAllowed = 'move';
                    setDraggedId(config.id);
                  }}
                  onDragEnd={() => setDraggedId(null)}
                  title="Drag to reorder"
                  className="cursor-grab select-none text-[11px] leading-none text-slate-300 hover:text-slate-500"
                >
                  ⠿
                </span>
                <input
                  type="checkbox"
                  checked={selectedForGroup.has(config.id)}
                  disabled={pinned !== 'none'}
                  onChange={(event) =>
                    setSelectedForGroup((previous) => {
                      const next = new Set(previous);
                      if (event.target.checked) next.add(config.id);
                      else next.delete(config.id);
                      return next;
                    })
                  }
                  aria-label={`Select ${config.label || 'control column'} for grouping`}
                  title={
                    pinned !== 'none'
                      ? 'Pinned columns keep their own band'
                      : 'Select for grouping'
                  }
                  className="h-3.5 w-3.5 shrink-0 rounded-[3px] border-slate-300 accent-sky-700 disabled:opacity-30"
                />
                <label className="flex min-w-0 flex-1 items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={visible}
                    disabled={config.hideable === false}
                    onChange={(event) =>
                      onChange(
                        updateColumn(state, config.id, {
                          visible: event.target.checked,
                        }),
                      )
                    }
                    aria-label={`Show ${config.label || 'control column'}`}
                    className="h-3.5 w-3.5 shrink-0 rounded-[3px] border-slate-300 accent-slate-800 disabled:opacity-40"
                  />
                  <span
                    className={cx(
                      'truncate text-[11.5px]',
                      visible ? 'text-slate-800' : 'text-slate-400',
                    )}
                  >
                    {config.label || 'Control'}
                  </span>
                  {calculated ? (
                    <span className="shrink-0 rounded bg-sky-100 px-1 text-[8.5px] font-semibold uppercase tracking-wide text-sky-700">
                      calc
                    </span>
                  ) : null}
                </label>
                <input
                  list="dt-column-groups"
                  value={override.group ?? config.group ?? ''}
                  disabled={pinned !== 'none'}
                  aria-label={`Header group for ${config.label || 'control column'}`}
                  title={
                    pinned !== 'none'
                      ? 'Pinned columns keep their configured header group'
                      : 'Header band name — columns with the same name share a band'
                  }
                  onChange={(event) =>
                    onChange(
                      updateColumn(state, config.id, {
                        group: event.target.value,
                      }),
                    )
                  }
                  className={cx(
                    FIELD,
                    'w-[92px] shrink-0 disabled:bg-slate-50 disabled:text-slate-400',
                  )}
                />
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    className={ARROW}
                    disabled={index === 0}
                    aria-label={`Move ${config.label} up`}
                    onClick={() => onChange(moveColumn(state, config.id, -1))}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className={ARROW}
                    disabled={index === configs.length - 1}
                    aria-label={`Move ${config.label} down`}
                    onClick={() => onChange(moveColumn(state, config.id, 1))}
                  >
                    ↓
                  </button>
                </div>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 pl-5">
                <select
                  value={pinned}
                  aria-label={`Pin ${config.label}`}
                  onChange={(event) =>
                    onChange(
                      updateColumn(state, config.id, {
                        pinned: event.target.value as PinSide | 'none',
                      }),
                    )
                  }
                  className={FIELD}
                >
                  {PIN_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>

                <label className="flex items-center gap-1 text-[9.5px] text-slate-400">
                  w
                  <input
                    key={`w-${config.id}-${width}`}
                    type="number"
                    min={44}
                    max={480}
                    step={4}
                    defaultValue={width}
                    aria-label={`Width for ${config.label}`}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur();
                    }}
                    onBlur={(event) =>
                      commitNumber(event.currentTarget, 44, 480, width, (value) =>
                        onChange(
                          updateColumn(state, config.id, { width: value }),
                        ),
                      )
                    }
                    className={cx(FIELD, 'w-[52px] tabular-nums')}
                  />
                </label>

                <select
                  value={align}
                  aria-label={`Align ${config.label}`}
                  onChange={(event) =>
                    onChange(
                      updateColumn(state, config.id, {
                        align: event.target.value as Align,
                      }),
                    )
                  }
                  className={FIELD}
                >
                  {ALIGN_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>

                {numeric ? (
                  <label className="flex items-center gap-1 text-[9.5px] text-slate-400">
                    dp
                    <input
                      key={`d-${config.id}-${decimals}`}
                      type="number"
                      min={0}
                      max={6}
                      defaultValue={decimals}
                      aria-label={`Decimal places for ${config.label}`}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') event.currentTarget.blur();
                      }}
                      onBlur={(event) =>
                        commitNumber(event.currentTarget, 0, 6, decimals, (value) =>
                          onChange(
                            updateColumn(state, config.id, { decimals: value }),
                          ),
                        )
                      }
                      className={cx(FIELD, 'w-[42px] tabular-nums')}
                    />
                  </label>
                ) : null}

                {dataType === 'currency' ? (
                  <label className="flex items-center gap-1 text-[9.5px] text-slate-400">
                    cur
                    <input
                      key={`c-${config.id}-${currency}`}
                      defaultValue={currency}
                      aria-label={`Currency for ${config.label}`}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') event.currentTarget.blur();
                      }}
                      onBlur={(event) => {
                        const code = event.currentTarget.value
                          .trim()
                          .toUpperCase();
                        if (/^[A-Z]{3}$/.test(code)) {
                          onChange(
                            updateColumn(state, config.id, { currency: code }),
                          );
                        } else {
                          event.currentTarget.value = currency;
                        }
                      }}
                      className={cx(FIELD, 'w-[46px] uppercase')}
                    />
                  </label>
                ) : null}
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 pl-5">
                <label className="flex items-center gap-1 text-[9.5px] text-slate-400">
                  label
                  <input
                    value={override.label ?? config.label}
                    onChange={(event) =>
                      onChange(
                        updateColumn(state, config.id, {
                          label: event.target.value,
                        }),
                      )
                    }
                    aria-label={`Label for ${config.label}`}
                    className={cx(FIELD, 'w-[88px]')}
                  />
                </label>

                <label className="flex items-center gap-1 text-[9.5px] text-slate-400">
                  type
                  <select
                    value={dataType}
                    aria-label={`Type for ${config.label}`}
                    onChange={(event) => {
                      const nextType = event.target.value as DataType;
                      const nextNumeric = isNumericType(nextType);
                      const entry = state.computed.find(
                        (def) => def.id === config.id,
                      );
                      if (entry) {
                        // Calculated columns keep their result in their type.
                        onChange(
                          updateColumn(state, config.id, {
                            dataType:
                              nextType === 'text' ? 'number' : nextType,
                          }),
                        );
                        return;
                      }
                      onChange(
                        updateColumn(state, config.id, {
                          dataType: nextType,
                          filter: nextNumeric ? 'numberRange' : 'text',
                          aggregate:
                            nextType === 'percent'
                              ? 'avg'
                              : nextNumeric
                                ? 'sum'
                                : 'none',
                          align: nextNumeric ? 'right' : 'left',
                        }),
                      );
                    }}
                    className={FIELD}
                  >
                    {TYPE_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-1 text-[9.5px] text-slate-400">
                  total
                  <select
                    value={
                      override.aggregate ??
                      (config.aggregate === undefined
                        ? 'none'
                        : config.aggregate)
                    }
                    aria-label={`Aggregate for ${config.label}`}
                    onChange={(event) =>
                      onChange(
                        updateColumn(state, config.id, {
                          aggregate: event.target.value as Aggregate | 'none',
                        }),
                      )
                    }
                    className={FIELD}
                  >
                    {AGGREGATE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-1 text-[9.5px] text-slate-400">
                  filter
                  <select
                    value={override.filter ?? config.filter ?? 'none'}
                    aria-label={`Filter for ${config.label}`}
                    onChange={(event) =>
                      onChange(
                        updateColumn(state, config.id, {
                          filter: event.target.value as FilterKind,
                        }),
                      )
                    }
                    className={FIELD}
                  >
                    {FILTER_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label
                  className="flex items-center gap-1 text-[9.5px] text-slate-500"
                  title="Show this column in the phone card summary"
                >
                  <input
                    type="checkbox"
                    checked={
                      override.mobilePrimary ?? config.mobilePrimary ?? false
                    }
                    onChange={(event) =>
                      onChange(
                        updateColumn(state, config.id, {
                          mobilePrimary: event.target.checked,
                        }),
                      )
                    }
                    aria-label={`Show ${config.label} in phone card summary`}
                    className="h-3 w-3 rounded-[3px] border-slate-300 accent-slate-800"
                  />
                  card
                </label>

                <label
                  className="flex items-center gap-1 text-[9.5px] text-slate-500"
                  title="Editable only after an explicit unlock; every edit is still logged"
                >
                  <input
                    type="checkbox"
                    checked={override.protected ?? config.protected ?? false}
                    onChange={(event) =>
                      onChange(
                        updateColumn(state, config.id, {
                          protected: event.target.checked,
                        }),
                      )
                    }
                    aria-label={`Protect ${config.label}`}
                    className="h-3 w-3 rounded-[3px] border-slate-300 accent-amber-700"
                  />
                  lock
                </label>

                <label
                  className="flex items-center gap-1 text-[9.5px] text-slate-500"
                  title="Cannot be committed blank; marked with an asterisk"
                >
                  <input
                    type="checkbox"
                    checked={override.required ?? config.required ?? false}
                    onChange={(event) =>
                      onChange(
                        updateColumn(state, config.id, {
                          required: event.target.checked,
                        }),
                      )
                    }
                    aria-label={`Require ${config.label}`}
                    className="h-3 w-3 rounded-[3px] border-slate-300 accent-rose-600"
                  />
                  req
                </label>
              </div>
            </div>
          );
        })}
      </div>

      <footer className="border-t border-slate-200 px-3 py-2 text-[10px] text-slate-500">
        Layout, schema and calculated columns are saved in this browser for this
        table. Reset restores the dictionary defaults. Pinned columns keep their
        own band. On narrow screens only the select and expand controls stay
        pinned.
      </footer>
    </aside>
  );
}
