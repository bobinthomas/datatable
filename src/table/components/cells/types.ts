import type { ReactNode } from 'react';
import type { ColumnConfig, TableRow } from '../../types';

export interface CellRenderContext {
  config: ColumnConfig;
  row: TableRow;
  value: unknown;
  expanded: boolean;
  canExpand: boolean;
  toggleExpanded: () => void;
  depth: number;
}

export type CellRenderer = (context: CellRenderContext) => ReactNode;
