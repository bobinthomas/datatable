import type { Column, Table } from '@tanstack/react-table';
import type { ColumnConfig, PinSide, TableRow } from '../types';

export interface ColumnLayout {
  column: Column<TableRow, unknown>;
  config: ColumnConfig;
  pinned: PinSide | false;
  /** Sticky offset from the pinned edge, in pixels. */
  offset: number;
  /** Edge column of a pinned block: carries the scroll shadow. */
  edge: 'left' | 'right' | false;
  width: number;
}

/**
 * Ordered leaf columns with pinning applied: left block, centre, right block.
 * Offsets are derived from measured column widths, never assumed.
 */
export function buildLayout(
  table: Table<TableRow>,
  configById: Map<string, ColumnConfig>,
): ColumnLayout[] {
  const ordered = [
    ...table.getLeftVisibleLeafColumns(),
    ...table.getCenterVisibleLeafColumns(),
    ...table.getRightVisibleLeafColumns(),
  ];

  const layout: ColumnLayout[] = [];
  let leftOffset = 0;

  for (const column of ordered) {
    const config = configById.get(column.id);
    if (!config) continue;

    const width = column.getSize();
    const pinned = column.getIsPinned();
    let offset = 0;

    if (pinned === 'left') {
      offset = leftOffset;
      leftOffset += width;
    }

    layout.push({
      column,
      config,
      pinned: pinned === false ? false : pinned,
      offset,
      edge: false,
      width,
    });
  }

  let rightOffset = 0;
  for (let i = layout.length - 1; i >= 0; i -= 1) {
    const item = layout[i];
    if (item.pinned !== 'right') break;
    item.offset = rightOffset;
    rightOffset += item.width;
  }

  for (let i = layout.length - 1; i >= 0; i -= 1) {
    if (layout[i].pinned === 'left') {
      layout[i].edge = 'left';
      break;
    }
  }

  for (let i = 0; i < layout.length; i += 1) {
    if (layout[i].pinned === 'right') {
      layout[i].edge = 'right';
      break;
    }
  }

  return layout;
}

export interface HeaderBand {
  key: string;
  label: string;
  width: number;
  pinned: PinSide | false;
  offset: number;
}

/**
 * Bands come from consecutive columns sharing a `group`. A band is sticky only
 * when every column in it is pinned to the same side.
 */
export function buildBands(layout: ColumnLayout[]): HeaderBand[] {
  const bands: Array<Omit<HeaderBand, 'key'> & { lastOffset: number }> = [];

  for (const item of layout) {
    const label = item.config.group ?? '';
    const current = bands[bands.length - 1];

    if (current && current.label === label) {
      current.width += item.width;
      current.lastOffset = item.offset;
      if (current.pinned !== item.pinned) current.pinned = false;
      continue;
    }

    bands.push({
      label,
      width: item.width,
      pinned: item.pinned,
      offset: item.offset,
      lastOffset: item.offset,
    });
  }

  return bands.map((band, index) => ({
    key: `band-${index}`,
    label: band.label,
    width: band.width,
    pinned: band.pinned,
    offset: band.pinned === 'right' ? band.lastOffset : band.offset,
  }));
}
