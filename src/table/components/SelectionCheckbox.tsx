import { useEffect, useRef } from 'react';
import { cx } from '../cx';

/** Checkbox with a real indeterminate state for tri-state selection. */
export function SelectionCheckbox({
  checked,
  indeterminate = false,
  label,
  onClick,
  className,
}: {
  checked: boolean;
  indeterminate?: boolean;
  label: string;
  onClick: (event: React.MouseEvent<HTMLInputElement>) => void;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onClick={onClick}
      onChange={() => undefined}
      aria-label={label}
      aria-checked={indeterminate ? 'mixed' : checked}
      className={cx(
        'h-3.5 w-3.5 cursor-pointer rounded-[3px] border-slate-300 accent-slate-700',
        className,
      )}
    />
  );
}
