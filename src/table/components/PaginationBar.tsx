import { PAGE_SIZE_OPTIONS } from '../state/viewState';

const PAGE_BUTTON =
  'flex h-11 min-w-11 items-center justify-center rounded border border-slate-200 px-1.5 text-[11px] text-slate-600 transition enabled:hover:border-slate-400 enabled:hover:text-slate-900 disabled:opacity-30 sm:h-6 sm:min-w-6';

export interface PaginationBarProps {
  pageIndex: number;
  pageSize: number;
  pageCount: number;
  /** Data rows the current view holds; a group line is not one of them. */
  totalRows: number;
  /** 1-based number of the page's first data row, or 0 when it has none. */
  firstRow: number;
  /** Data rows shown on this page. */
  pageRowCount: number;
  onPageChange: (pageIndex: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

/** Page navigation: first/prev/next/last, row range and page size. */
export function PaginationBar({
  pageIndex,
  pageSize,
  pageCount,
  totalRows,
  firstRow,
  pageRowCount,
  onPageChange,
  onPageSizeChange,
}: PaginationBarProps) {
  const last = pageRowCount === 0 ? 0 : firstRow + pageRowCount - 1;
  const lastPage = Math.max(0, pageCount - 1);

  return (
    <nav
      aria-label="Table pagination"
      className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-slate-200 bg-white px-3 py-1.5"
    >
      <p className="text-[11px] text-slate-500" aria-live="polite">
        Rows {firstRow}–{last} of {totalRows} · page {pageIndex + 1} of{' '}
        {Math.max(1, pageCount)}
      </p>
      <div className="flex items-center gap-1">
        <label className="mr-1 flex items-center gap-1 text-[10.5px] text-slate-500">
          Rows/page
          <select
            value={pageSize}
            aria-label="Rows per page"
            onChange={(event) => onPageSizeChange(Number(event.target.value))}
            className="h-11 rounded border border-slate-200 bg-white px-1 text-[10.5px] text-slate-700 focus:border-slate-400 focus:outline-none sm:h-6"
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={PAGE_BUTTON}
          aria-label="First page"
          disabled={pageIndex === 0}
          onClick={() => onPageChange(0)}
        >
          «
        </button>
        <button
          type="button"
          className={PAGE_BUTTON}
          aria-label="Previous page"
          disabled={pageIndex === 0}
          onClick={() => onPageChange(pageIndex - 1)}
        >
          ‹
        </button>
        <button
          type="button"
          className={PAGE_BUTTON}
          aria-label="Next page"
          disabled={pageIndex >= lastPage}
          onClick={() => onPageChange(pageIndex + 1)}
        >
          ›
        </button>
        <button
          type="button"
          className={PAGE_BUTTON}
          aria-label="Last page"
          disabled={pageIndex >= lastPage}
          onClick={() => onPageChange(lastPage)}
        >
          »
        </button>
      </div>
    </nav>
  );
}
