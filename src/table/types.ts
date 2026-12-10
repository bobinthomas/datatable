/** Row / column contracts for the configurable table. */

export type RowType = 'group' | 'variant';

export type DataType =
  | 'text'
  | 'number'
  | 'currency'
  | 'percent'
  | 'enum'
  | 'custom';

export type Align = 'left' | 'right' | 'center';

export type FilterKind = 'text' | 'numberRange' | 'enum' | 'none';

export type Aggregate = 'sum' | 'avg' | 'min' | 'max' | 'count';

export type Density = 'compact' | 'comfortable';

export type PinSide = 'left' | 'right';

export type CellTone = 'red' | 'amber' | 'green';

export type RuleOperator = 'lt' | 'lte' | 'gt' | 'gte' | 'eq' | 'contains';

/** One conditional-formatting rule, saved with the table's layout. */
export interface FormatRule {
  id: string;
  columnId: string;
  operator: RuleOperator;
  value: string;
  tone: CellTone;
}

export type CellValue = string | number | boolean | null;

export interface CellWarning {
  code: string;
  message: string;
}

/** One matched competitor listing, shown as a two-line block inside a cell. */
export interface Competitor {
  asin: string;
  pack: string;
  unit?: string;
  price: number;
  deltaPct?: number;
}

export interface Colour {
  name: string;
  hex: string;
}

/**
 * A table row. Column data lives in `values`, keyed by ColumnConfig.key; any
 * imported CSV or spreadsheet becomes rows of this shape without a bespoke
 * row interface. Group rows own their variants through `children`.
 */
export interface TableRow {
  id: string;
  rowType?: RowType;
  /** True for the header row a view grouping adds; its children are rows. */
  viewGroup?: boolean;
  variantCount?: number;
  values: Record<string, CellValue>;
  children?: TableRow[];

  // Presentation extras used by the product demo's custom cell renderers.
  // Generic tables never read these; they are not column data.
  styleNote?: string;
  sizeDims?: string;
  colour?: Colour;
  colourCount?: number;
  competitors?: Competitor[];
  competitorTotalCost?: number;
  competitorTotalCostAlt?: number;
  stagingCorrected?: number;
  stagingDeltaPct?: number;
  vendorTotalCost?: number;
  vendorTotalCostAlt?: number;
  purchaseBreakup?: boolean;
  isNewVendor?: boolean;
  tags?: string[];
  warnings?: CellWarning[];
}

/**
 * Serializable column definition. This is the "config" layer: everything the
 * table needs to render, filter, export and persist a column lives here.
 */
export interface ColumnConfig {
  id: string;
  /** Key into the row's `values` map. */
  key: string;
  /** Header band label. Consecutive columns sharing a group form one band. */
  group?: string;
  label: string;
  /** ⓘ help text shown in the header. */
  help?: string;
  dataType: DataType;
  /** Key into the cell renderer registry. */
  renderer: string;
  format?: {
    /** ISO 4217 code for a currency column, e.g. `RWF`. */
    currency?: string;
    /** Number locale for display, e.g. `en-US`; defaults per table. */
    locale?: string;
    decimals?: number;
    unit?: string;
  };
  align?: Align;
  width: number;
  minWidth?: number;
  pinned?: PinSide;
  hideable?: boolean;
  defaultVisible?: boolean;
  sortable?: boolean;
  filter?: FilterKind;
  aggregate?: Aggregate;
  tint?: 'green';
  exportable?: boolean;
  /** Shows in the phone card summary; other columns sit behind "more fields". */
  mobilePrimary?: boolean;
  /** Arithmetic expression for a calculated column; read-only when set. */
  computed?: string;
  /** Editable only after an explicit unlock for the session. */
  protected?: boolean;
  /** Must not be committed blank; marked in the header and phone cards. */
  required?: boolean;
}
