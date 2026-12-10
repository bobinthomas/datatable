import type { CSSProperties } from 'react';
import { cx } from '../cx';
import type { ColumnLayout } from '../columns/layout';

export interface TableFooterProps {
  layout: ColumnLayout[];
  totalWidth: number;
  /** Formatted aggregate per column id. */
  values: Record<string, string>;
  /** Rows the aggregates cover: the selection, or all filtered rows. */
  rowCount: number;
  scope: 'selection' | 'filtered';
  /** ARIA row position follows the rendered page, not the aggregate scope. */
  ariaRowIndex: number;
}

/** Sticky aggregate row for the selection or all filtered rows. */
export function TableFooter({
  layout,
  totalWidth,
  values,
  rowCount,
  scope,
  ariaRowIndex,
}: TableFooterProps) {
  const scopeLabel = scope === 'selection' ? 'selected' : 'filtered';
  const label = `Totals for ${rowCount} ${scopeLabel} ${rowCount === 1 ? 'row' : 'rows'}`;
  return (
    <div
      role="row"
      aria-rowindex={ariaRowIndex}
      aria-label={label}
      className="sticky bottom-0 z-20 flex h-7 border-t border-slate-300 bg-[#f1f4f8]"
      style={{ width: totalWidth }}
    >
      {layout.map((item, index) => {
        const { config, width, pinned, offset } = item;
        const style: CSSProperties = { width, minWidth: width };
        if (pinned === 'left') {
          style.position = 'sticky';
          style.left = offset;
        }
        if (pinned === 'right') {
          style.position = 'sticky';
          style.right = offset;
        }

        return (
          <div
            key={config.id}
            role="gridcell"
            data-col-id={config.id}
            style={style}
            className={cx(
              'flex h-full shrink-0 items-center overflow-hidden border-r border-slate-200 bg-[#f1f4f8] px-2 text-[10.5px] tabular-nums text-slate-700',
              config.align === 'right' ? 'justify-end' : 'justify-start',
              pinned !== false && 'z-10',
            )}
          >
            {index === 0 ? (
              <span
                className="font-semibold text-slate-500"
                title={label}
              >
                Σ
              </span>
            ) : (
              values[config.id]
            )}
          </div>
        );
      })}
    </div>
  );
}
