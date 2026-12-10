import { cx } from '../../../cx';
import type { EditMove } from '../../../core/editNavigation';
import { validateField } from '../../../core/validate';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

/**
 * Text inline editor. Mounted only while a cell is in edit mode.
 * - Enter commits and moves down, Tab commits and moves right, blur commits
 * - Escape cancels the edit
 * - a required column keeps the editor open with an inline error when blank
 */
export function TextEditor({
  value,
  onCommit,
  onCancel,
  required,
}: {
  value: string | undefined;
  onCommit: (value: string | null, move?: EditMove) => void;
  onCancel: () => void;
  required?: boolean;
}) {
  const [raw, setRaw] = useState(() => value ?? '');
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const done = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const commit = useCallback(
    (move?: EditMove) => {
      if (done.current) return;
      const result = validateField(raw, { required });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      done.current = true;
      onCommit(typeof result.value === 'string' ? result.value : null, move);
    },
    [raw, onCommit, required],
  );

  const cancel = useCallback(() => {
    if (done.current) return;
    done.current = true;
    onCancel();
  }, [onCancel]);

  return (
    <span className="relative flex h-full w-full items-center">
      <input
        ref={inputRef}
        value={raw}
        onChange={(event) => {
          setRaw(event.target.value);
          setError(null);
        }}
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
        aria-invalid={!!error}
        aria-describedby={error ? errorId : undefined}
        aria-label="Edit text"
        className={cx(
          'h-6 w-full rounded border bg-white px-1 text-[11.5px] text-slate-900 outline-none',
          error
            ? 'border-rose-400 ring-2 ring-rose-100'
            : 'border-slate-400 ring-2 ring-slate-200',
        )}
      />
      {error ? (
        <span
          id={errorId}
          role="alert"
          className="absolute -bottom-4 right-0 z-30 whitespace-nowrap rounded bg-rose-600 px-1.5 py-0.5 text-[9px] font-medium text-white shadow"
        >
          {error}
        </span>
      ) : null}
    </span>
  );
}

export default TextEditor;
