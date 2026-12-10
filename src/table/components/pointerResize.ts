import type { PointerEvent as ReactPointerEvent } from 'react';

/**
 * Starts a pointer drag that reports the next value from a start value plus
 * the pointer delta. Used by the column width and row height handles.
 */
export function startPointerResize(
  event: ReactPointerEvent<HTMLElement>,
  axis: 'x' | 'y',
  startValue: number,
  onChange: (next: number) => void,
  /** Called once when the drag finishes, e.g. to announce the final value. */
  onEnd?: () => void,
): void {
  event.preventDefault();
  const startClient = axis === 'x' ? event.clientX : event.clientY;

  const onMove = (moveEvent: PointerEvent) => {
    const client = axis === 'x' ? moveEvent.clientX : moveEvent.clientY;
    onChange(startValue + client - startClient);
  };
  const onUp = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    onEnd?.();
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
}
