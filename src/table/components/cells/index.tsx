import { cx } from '../../cx';
import { isLowMargin } from '../../derive';
import { fmtPercent, fmtSignedPercent, moneyText } from '../../format';
import type { CellRenderer } from './types';

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className={cx(
        'h-3 w-3 transition-transform duration-150',
        open && 'rotate-90',
      )}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 3.5 10.5 8 6 12.5" />
    </svg>
  );
}

function WarnIcon({ hint }: { hint?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      role="img"
      aria-label={hint ?? 'Warning'}
      className="h-3 w-3 shrink-0 text-rose-500"
    >
      {hint ? <title>{hint}</title> : null}
      <path d="M8 2.4 15 13.6H1L8 2.4Z" fill="currentColor" />
      <path
        d="M8 6.4v3.1"
        stroke="#ffffff"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <circle cx="8" cy="11.5" r="0.7" fill="#ffffff" />
    </svg>
  );
}

const SelectCell: CellRenderer = () => (
  <span className="flex h-full w-full items-center justify-center">
    <input
      type="checkbox"
      aria-label="Select row"
      className="h-3.5 w-3.5 cursor-pointer rounded-[3px] border-slate-300 accent-slate-700"
      onChange={() => undefined}
    />
  </span>
);

const ExpandCell: CellRenderer = ({ canExpand, expanded, toggleExpanded }) => (
  <span className="flex h-full w-full items-center justify-center">
    {canExpand ? (
      <button
        type="button"
        onClick={toggleExpanded}
        aria-label={expanded ? 'Collapse variants' : 'Expand variants'}
        aria-expanded={expanded}
        className="flex h-5 w-5 items-center justify-center rounded text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
      >
        <ChevronIcon open={expanded} />
      </button>
    ) : (
      <span className="h-1 w-1 rounded-full bg-slate-200" />
    )}
  </span>
);

const StyleCell: CellRenderer = ({ row, value }) => {
  const warning = row.warnings?.[0];
  const styleName = typeof value === 'string' ? value : undefined;
  return (
    <span className="flex w-full items-center gap-1.5 overflow-hidden">
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate text-[11.5px] font-medium text-slate-800">
          {styleName ?? '—'}
        </span>
        {row.styleNote ? (
          <span className="truncate text-[10px] text-slate-600">
            {row.styleNote}
          </span>
        ) : null}
      </span>
      {warning ? <WarnIcon hint={warning.message} /> : null}
    </span>
  );
};

const SizeCell: CellRenderer = ({ row, value }) => (
  <span className="flex min-w-0 flex-col leading-tight">
    <span className="truncate text-[11.5px] text-slate-800">
      {(typeof value === 'string' ? value : undefined) ?? '—'}
    </span>
    {row.sizeDims ? (
      <span className="truncate text-[10px] text-slate-600">
        {row.sizeDims}
      </span>
    ) : null}
  </span>
);

const ColourCell: CellRenderer = ({ row }) => (
  <span className="flex w-full items-center gap-1.5">
    <span
      className="h-3.5 w-3.5 shrink-0 rounded-full border border-slate-300"
      style={{ backgroundColor: row.colour?.hex ?? '#e2e8f0' }}
      title={row.colour?.name}
    />
    <span className="flex min-w-0 flex-col leading-tight">
      <span className="truncate text-[11px] text-slate-700">
        {row.colour?.name ?? '—'}
      </span>
      <span className="truncate text-[10px] text-slate-600">
        {row.colourCount ?? 1} retails
      </span>
    </span>
  </span>
);

const NumberCell: CellRenderer = ({ config, value }) => {
  const decimals = config.format?.decimals;
  const numeric = typeof value === 'number' ? value : undefined;
  const text =
    numeric == null
      ? '—'
      : decimals != null
        ? numeric.toFixed(decimals)
        : String(Math.round(numeric * 100) / 100);
  return (
    <span
      className={cx(
        'w-full truncate text-[11.5px] tabular-nums text-slate-700',
        config.align === 'right' && 'text-right',
        config.align === 'center' && 'text-center',
      )}
    >
      {text}
    </span>
  );
};

const CalcPriceCell: CellRenderer = ({ config, value }) => (
  <span className="w-full truncate text-right text-[11.5px] tabular-nums text-slate-500">
    {moneyText(value as number | undefined, 5, config.format)}
  </span>
);

const RwPriceCell: CellRenderer = ({ config, value }) => (
  <span className="w-full truncate text-right text-[11.5px] font-medium tabular-nums text-slate-800">
    {moneyText(value as number | undefined, 2, config.format)}
  </span>
);

const CurrencyCell: CellRenderer = ({ config, value }) => (
  <span
    className={cx(
      'w-full truncate text-[11.5px] tabular-nums',
      config.tint === 'green' ? 'font-medium text-emerald-700' : 'text-slate-700',
      config.align === 'right' && 'text-right',
      config.align === 'center' && 'text-center',
    )}
  >
    {moneyText(
      value as number | undefined,
      config.format?.decimals ?? 2,
      config.format,
    )}
  </span>
);

const PercentCell: CellRenderer = ({ config, value }) => (
  <span
    className={cx(
      'w-full truncate text-[11.5px] tabular-nums text-slate-700',
      config.align === 'right' && 'text-right',
      config.align === 'center' && 'text-center',
    )}
  >
    {fmtPercent(value as number | undefined, config.format?.decimals ?? 2)}
  </span>
);

const AvcMarginCell: CellRenderer = ({ value }) => {
  const pct = value as number | undefined;
  const low = isLowMargin(pct);
  return (
    <span
      className={cx(
        'flex w-full items-center justify-end gap-1 truncate text-[11.5px] font-medium tabular-nums',
        low ? 'text-rose-600' : 'text-emerald-700',
      )}
    >
      {fmtPercent(pct, 2)}
      {low ? <WarnIcon hint="Margin is below the 20% threshold" /> : null}
    </span>
  );
};

const MarginFlagCell: CellRenderer = ({ value }) => {
  const low = isLowMargin(value as number | undefined);
  return (
    <span className="flex h-full w-full items-center justify-center">
      {low ? (
        <WarnIcon hint="Below 20% margin" />
      ) : (
        <span
          className="h-2 w-2 rounded-full bg-emerald-500"
          title="Margin healthy"
        />
      )}
    </span>
  );
};

const CompetitorsCell: CellRenderer = ({ config, row }) => {
  const competitors = row.competitors ?? [];
  if (competitors.length === 0) {
    return <span className="text-[11px] text-slate-300">—</span>;
  }
  return (
    <span className="flex w-full flex-col gap-0.5 overflow-hidden leading-tight">
      {competitors.slice(0, 2).map((competitor) => (
        <span key={competitor.asin} className="flex min-w-0 items-baseline gap-1">
          <span className="truncate font-mono text-[10.5px] font-medium text-sky-800">
            {competitor.asin}
          </span>
          <span className="shrink-0 text-[10px] text-slate-600">
            {moneyText(competitor.price, 2, config.format)}
          </span>
        </span>
      ))}
    </span>
  );
};

const CompetitorTotalCell: CellRenderer = ({ config, row }) => (
  <span className="flex w-full flex-col items-end leading-tight">
    <span className="truncate text-[11.5px] tabular-nums text-slate-700">
      {moneyText(row.competitorTotalCost, 2, config.format)}
    </span>
    {row.competitorTotalCostAlt != null ? (
      <span className="truncate text-[10px] tabular-nums text-slate-600">
        alt {moneyText(row.competitorTotalCostAlt, 2, config.format)}
      </span>
    ) : null}
  </span>
);

const StagingPriceCell: CellRenderer = ({ config, row }) => {
  const delta = row.stagingDeltaPct;
  return (
    <span className="flex w-full items-center justify-end gap-1.5 leading-tight">
      <span className="truncate text-[11.5px] font-medium tabular-nums text-slate-800">
        {moneyText(row.stagingCorrected, 2, config.format)}
      </span>
      {delta != null ? (
        <span
          className={cx(
            'shrink-0 rounded px-1 py-0.5 text-[9.5px] font-semibold tabular-nums',
            delta >= 0
              ? 'bg-emerald-50 text-emerald-700'
              : 'bg-rose-50 text-rose-600',
          )}
        >
          {fmtSignedPercent(delta, 1)}
        </span>
      ) : null}
    </span>
  );
};

const VendorCell: CellRenderer = ({ row, value }) => (
  <span className="flex w-full items-center gap-1.5 overflow-hidden">
    <span className="truncate text-[11.5px] text-slate-800">
      {(typeof value === 'string' ? value : undefined) ?? '—'}
    </span>
    {row.isNewVendor ? (
      <span className="shrink-0 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-800">
        New
      </span>
    ) : null}
  </span>
);

const VendorTotalCell: CellRenderer = ({ config, row }) => (
  <span className="flex w-full flex-col items-end leading-tight">
    <span className="truncate text-[11.5px] tabular-nums text-slate-700">
      {moneyText(row.vendorTotalCost, 2, config.format)}
    </span>
    {row.vendorTotalCostAlt != null ? (
      <span className="truncate text-[10px] tabular-nums text-slate-600">
        alt {moneyText(row.vendorTotalCostAlt, 2, config.format)}
      </span>
    ) : null}
  </span>
);

const PurchaseCostCell: CellRenderer = ({ config, row, value }) => (
  <span className="flex w-full items-center justify-end gap-1">
    {row.purchaseBreakup ? (
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400"
        title="Breakup pricing available"
      />
    ) : null}
    <span className="truncate text-[11.5px] tabular-nums text-slate-700">
      {moneyText(
        typeof value === 'number' ? value : undefined,
        2,
        config.format,
      )}
    </span>
  </span>
);

/** Generic text cell used by imported tables and text columns. */
const TextCell: CellRenderer = ({ config, value }) => (
  <span
    title={typeof value === 'string' ? value : undefined}
    className={cx(
      'w-full truncate text-[11.5px] text-slate-700',
      config.align === 'right' && 'text-right',
      config.align === 'center' && 'text-center',
    )}
  >
    {value == null || value === '' ? '—' : String(value)}
  </span>
);

export const CELL_RENDERERS: Record<string, CellRenderer> = {
  select: SelectCell,
  text: TextCell,
  expand: ExpandCell,
  style: StyleCell,
  size: SizeCell,
  colour: ColourCell,
  number: NumberCell,
  calcPrice: CalcPriceCell,
  rwPrice: RwPriceCell,
  currency: CurrencyCell,
  percent: PercentCell,
  avcMargin: AvcMarginCell,
  marginFlag: MarginFlagCell,
  competitors: CompetitorsCell,
  competitorTotal: CompetitorTotalCell,
  stagingPrice: StagingPriceCell,
  vendor: VendorCell,
  vendorTotal: VendorTotalCell,
  purchaseCost: PurchaseCostCell,
};
