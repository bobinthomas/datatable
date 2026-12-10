import { useEffect, useState } from 'react';
import type { ColumnConfig } from '../types';

const FIELD =
  'h-7 w-full rounded border border-slate-200 bg-white px-2 text-[11px] text-slate-700 focus:border-slate-400 focus:outline-none';

export interface FilterPopoverProps {
  anchor: DOMRect;
  config: ColumnConfig;
  value: unknown;
  options?: string[];
  onChange: (value: unknown) => void;
  onClear: () => void;
  onClose: () => void;
}

export function FilterPopover({
  anchor,
  config,
  value,
  options,
  onChange,
  onClear,
  onClose,
}: FilterPopoverProps) {
  const isNumberRange = config.filter === 'numberRange';
  const isEnum = config.filter === 'enum';

  const [text, setText] = useState(() =>
    typeof value === 'string' ? value : '',
  );
  const [range, setRange] = useState<[string, string]>(() => {
    if (Array.isArray(value) && value.length === 2) {
      return [value[0] == null ? '' : String(value[0]), value[1] == null ? '' : String(value[1])];
    }
    return ['', ''];
  });
  const [selected, setSelected] = useState<Set<string>>(() => {
    if (Array.isArray(value)) return new Set(value.map(String));
    return new Set();
  });

  useEffect(() => {
    const handler = (event: MouseEvent) => {
      const target = event.target as Node | null;
      const root = document.querySelector('[data-filter-popover]');
      if (root && target && !root.contains(target)) onClose();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose]);

  const width = Math.min(240, window.innerWidth - 16);
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8));
  const top = Math.min(anchor.bottom + 6, window.innerHeight - 280);

  return (
    <div
      data-filter-popover
      style={{ position: 'fixed', top, left, width }}
      className="z-[60] rounded-lg border border-slate-200 bg-white p-3 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.35)]"
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11.5px] font-semibold text-slate-800">
          Filter {config.label}
        </span>
        <button
          type="button"
          onClick={onClear}
          className="text-[10px] font-medium text-slate-400 transition hover:text-rose-600"
        >
          Clear
        </button>
      </div>

      {isNumberRange ? (
        <div className="flex items-center gap-2">
          <input
            type="number"
            value={range[0]}
            placeholder="min"
            onChange={(event) => {
              const next: [string, string] = [event.target.value, range[1]];
              setRange(next);
              const min = next[0] === '' ? undefined : Number(next[0]);
              const max = next[1] === '' ? undefined : Number(next[1]);
              if (min === undefined && max === undefined) onChange(undefined);
              else onChange([min, max]);
            }}
            className={FIELD}
          />
          <span className="text-[10px] text-slate-400">to</span>
          <input
            type="number"
            value={range[1]}
            placeholder="max"
            onChange={(event) => {
              const next: [string, string] = [range[0], event.target.value];
              setRange(next);
              const min = next[0] === '' ? undefined : Number(next[0]);
              const max = next[1] === '' ? undefined : Number(next[1]);
              if (min === undefined && max === undefined) onChange(undefined);
              else onChange([min, max]);
            }}
            className={FIELD}
          />
        </div>
      ) : isEnum && options && options.length > 0 ? (
        <div className="max-h-48 space-y-1 overflow-auto">
          {options.map((option) => (
            <label
              key={option}
              className="flex items-center gap-2 text-[11px] text-slate-700"
            >
              <input
                type="checkbox"
                checked={selected.has(option)}
                onChange={(event) => {
                  const next = new Set(selected);
                  if (event.target.checked) next.add(option);
                  else next.delete(option);
                  setSelected(next);
                  onChange(next.size === 0 ? undefined : [...next]);
                }}
                className="h-3 w-3 rounded-[3px] border-slate-300 accent-slate-800"
              />
              <span className="truncate">{option}</span>
            </label>
          ))}
        </div>
      ) : (
        <input
          type="search"
          value={text}
          placeholder="contains…"
          onChange={(event) => {
            setText(event.target.value);
            onChange(event.target.value.trim() === '' ? undefined : event.target.value);
          }}
          className={FIELD}
          autoFocus
        />
      )}

      <div className="mt-2.5 flex justify-end">
        <button
          type="button"
          onClick={onClose}
          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50"
        >
          Done
        </button>
      </div>
    </div>
  );
}
