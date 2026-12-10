import type { TableRow } from '../table/types';
import { products as seedProducts } from './mockProducts';

const round = (value: number, decimals = 2) =>
  Math.round(value * 10 ** decimals) / 10 ** decimals;

/**
 * Builds a deterministic ~rowCount row dataset by cloning the mock groups.
 * Used by the performance pass (`?rows=10000`) so the real table components
 * are exercised, not a synthetic renderer.
 */
export function generateProducts(rowCount: number): TableRow[] {
  const seedRowCount = seedProducts.reduce(
    (total, group) => total + 1 + (group.children?.length ?? 0),
    0,
  );
  const rowsPerGroup = Math.max(1, seedRowCount / seedProducts.length);
  const groups = Math.max(1, Math.ceil(rowCount / rowsPerGroup));
  const rows: TableRow[] = [];

  for (let index = 0; index < groups; index += 1) {
    const template = seedProducts[index % seedProducts.length];
    const bump = round((index % 23) * 0.13, 2);

    const children = (template.children ?? []).map((child, childIndex) => ({
      ...child,
      id: `${index}-${childIndex}`,
      children: undefined,
      values: {
        ...child.values,
        rwPrice: round(Number(child.values.rwPrice ?? 20) + bump, 2),
        avcMarginPct: round(
          (Number(child.values.avcMarginPct ?? 40) + bump) % 70,
          2,
        ),
      },
    }));

    rows.push({
      ...template,
      id: `g${index}`,
      children,
      variantCount: children.length,
      values: {
        ...template.values,
        rwPrice: round(Number(template.values.rwPrice ?? 20) + bump, 2),
      },
    });
  }

  return rows;
}
