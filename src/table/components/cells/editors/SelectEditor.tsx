import { cx } from '../../../cx';
import type { EditMove } from '../../../core/editNavigation';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Select inline editor for enum columns. Mounted only while editing.
 * - Enter commits and moves down, Tab commits and moves right, blur commits
 * - Escape cancels the edit
 */
export function SelectEditor({
  value,
  onCommit,
  onCancel,
  options,
}: {
  value: string | undefined;
  onCommit: (value: string, move?: EditMove) => void;
  onCancel: () => void;
  options: { label: string; value: string }[];
}) {
  const [raw, setRaw] = useState(
    () => value ?? options[0]?.value ?? '',
  );
  const selectRef = useRef<HTMLSelectElement | null>(null);
  const done = useRef(false);

  useEffect(() => {
    selectRef.current?.focus();
  }, []);

  const commit = useCallback(
    (move?: EditMove) => {
      if (done.current) return;
      done.current = true;
      onCommit(raw, move);
    },
    [raw, onCommit],
  );

  const cancel = useCallback(() => {
    if (done.current) return;
    done.current = true;
    onCancel();
  }, [onCancel]);

  return (
    <span className="flex h-full w-full items-center">
      <select
        ref={selectRef}
        value={raw}
        onChange={(event) => setRaw(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            cancel();
          } else if (event.key === 'Enter') {
            event.preventDefault();
            commit('down');
          } else if (event.key === 'Tab') {
            event.preventDefault();
            commit('next');
          }
        }}
        onBlur={() => commit()}
        aria-label="Edit selection"
        className={cx(
          'h-6 w-full rounded border border-slate-400 bg-white px-1 text-[11.5px] text-slate-900 outline-none ring-2 ring-slate-200',
        )}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </span>
  );
}

export default SelectEditor;
