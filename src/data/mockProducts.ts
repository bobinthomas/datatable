import type { CellWarning, Colour, Competitor, TableRow } from '../table/types';

const COLOURS: Colour[] = [
  { name: 'Charcoal', hex: '#5b6169' },
  { name: 'Stone', hex: '#b9ae9b' },
  { name: 'Slate', hex: '#8a9bb5' },
  { name: 'Taupe', hex: '#a3948a' },
  { name: 'Cream', hex: '#ded5c6' },
  { name: 'Ink', hex: '#39424d' },
];

const VENDORS = [
  'Jiangmen YD Hardware',
  'Shanghai HappyProducts Co.',
  'Ningbo Sunline Textiles',
  'Shenzhen Evergreen Goods',
];

const SIZE_POOL = ['24 oz', '16 oz', '32 oz', '8 oz', '20 oz'];

interface GroupSpec {
  style: string;
  note: string;
  dims: string;
  skus: string[];
  seed: number;
  vendor: number;
  purchase: number;
  boxCbm: number;
}

const GROUPS: GroupSpec[] = [
  {
    style: 'Cotton blend',
    note: 'Heavy duty',
    dims: '21 3/4" x 6" x 2"',
    skus: [
      'RWT1777G',
      'RWT1777BL',
      'RWT1776BL',
      'RWT1776G',
      'RWT1775G',
      'RWT1775BL',
      'RWT1778G',
      'RWT1778B',
    ],
    seed: 11,
    vendor: 0,
    purchase: 23.44,
    boxCbm: 10.75,
  },
  {
    style: 'Cotton blend',
    note: 'Standard',
    dims: '2 1/2" x 2 1/2" x 2 1/4"',
    skus: ['RWA0279B', 'RWA0278B', 'RWA0277B', 'RWA0276B'],
    seed: 23,
    vendor: 1,
    purchase: 12.75,
    boxCbm: 12.55,
  },
  {
    style: 'Cotton blend',
    note: 'Standard · 8 oz',
    dims: '2 1/2" x 2 1/2" x 2 1/4"',
    skus: ['RWA0302B', 'RWA0301B', 'RWA0300B'],
    seed: 37,
    vendor: 2,
    purchase: 12.75,
    boxCbm: 11.2,
  },
  {
    style: 'Microfiber',
    note: 'Standard',
    dims: '2 1/2" x 2 1/2" x 2 1/4"',
    skus: ['RWA0779B', 'RWA0778B', 'RWA0777B', 'RWA0776B', 'RWA0775B'],
    seed: 41,
    vendor: 3,
    purchase: 12.55,
    boxCbm: 9.8,
  },
  {
    style: 'Microfiber',
    note: 'Heavy duty',
    dims: '2 1/2" x 2 1/2" x 2 1/4"',
    skus: ['RWA0789B', 'RWA0788B', 'RWA0787B', 'RWA0786B'],
    seed: 53,
    vendor: 0,
    purchase: 12.55,
    boxCbm: 10.1,
  },
  {
    style: 'Cotton blend',
    note: 'Heavy duty · 16 oz',
    dims: '19 3/4" x 6" x 2"',
    skus: ['RWT1756G', 'RWT1756BL', 'RWT1755G'],
    seed: 67,
    vendor: 1,
    purchase: 23.44,
    boxCbm: 10.4,
  },
  {
    style: 'Cotton blend',
    note: 'Heavy duty · 32 oz',
    dims: '22 3/4" x 6" x 2"',
    skus: ['RWT1788G', 'RWT1788B', 'RWT1788W'],
    seed: 71,
    vendor: 2,
    purchase: 24.9,
    boxCbm: 11.6,
  },
  {
    style: 'Microfiber',
    note: 'Standard · 16 oz',
    dims: '19 3/4" x 6" x 2"',
    skus: ['RWM1661G', 'RWM1661B', 'RWM1660G'],
    seed: 83,
    vendor: 3,
    purchase: 11.9,
    boxCbm: 9.4,
  },
];

/** Deterministic PRNG so the demo data never shifts between reloads. */
function makeRng(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function round(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function competitorList(rnd: () => number): Competitor[] {
  return [
    {
      asin: 'P7890KMLN1',
      pack: '125 Pack, 4 Oz',
      unit: '/Unit',
      price: round(24.46 + rnd() * 2, 2),
    },
    {
      asin: '89012ABC08',
      pack: '125 Pack, 4 Oz',
      unit: '/Unit',
      price: round(23.06 + rnd() * 2, 2),
    },
  ];
}

function buildVariant(
  spec: GroupSpec,
  groupIndex: number,
  index: number,
  rnd: () => number,
): TableRow {
  const lowMargin = rnd() > 0.55;
  const vendorTotal = rnd() > 0.5 ? 12.75 : 11.7;
  const warnings: CellWarning[] = lowMargin
    ? [
        {
          code: 'MARGIN_LOW',
          message:
            'Margin is below the 20% Amazon threshold for this listing.',
        },
      ]
    : [];

  return {
    id: `${groupIndex}-${index}`,
    rowType: 'variant',
    values: {
      style: spec.style,
      sizeLabel: SIZE_POOL[(index + groupIndex) % SIZE_POOL.length],
      colourCount: 15,
      sku: spec.skus[index],
      caseQty: 1,

      rwMultiple: 1,
      rwCalcSellingPrice: round(3.04 + rnd() * 0.9, 5),
      rwPrice: round(20.25 + rnd() * 2.5, 2),
      rwLastPrice: round(3.16 + rnd() * 0.11, 5),
      rwPrevSellingPrice: rnd() > 0.5 ? 37.34 : 51.31,

      avcMultiple: 1.05,
      avcListingPrice: 29.97,
      avcMarginPct: lowMargin
        ? round(12 + rnd() * 7, 2)
        : round(50 + rnd() * 15, 2),
      avcAmzCost: rnd() > 0.5 ? 56.65 : 59.69,

      competitorTotalCost: 30.8,
      stagingPrice: round(11.7 + rnd(), 2),
      stagingCorrected: round(12.85 + rnd(), 2),

      vendorName: VENDORS[(index + spec.vendor) % VENDORS.length],
      vendorTotalCost: vendorTotal,
      purchaseCost: spec.purchase,
      initialMoq: 1,

      approvedProductCost: 0.032119,
      boxCbm: spec.boxCbm,
      batch: 2,
    },

    styleNote: spec.note,
    sizeDims: spec.dims,
    colour: COLOURS[(index + groupIndex) % COLOURS.length],
    colourCount: 15,
    competitors: competitorList(rnd),
    competitorTotalCostAlt: 95.8,
    stagingDeltaPct: round(1.5 + rnd() * 7, 2),
    vendorTotalCostAlt: vendorTotal === 12.75 ? 11.7 : 12.75,
    purchaseBreakup: true,
    tags: index % 3 === 1 ? ['MULTIPLE VENDORS'] : undefined,
    isNewVendor: index === 1 || index === 4,
    warnings,
  };
}

/**
 * Group rows are real products: the first variant of each group is promoted to
 * the group row (as in the reference) and the rest become its children.
 */
export const products: TableRow[] = GROUPS.flatMap((spec, groupIndex) => {
  const rnd = makeRng(spec.seed);
  const variants = spec.skus.map((_, index) =>
    buildVariant(spec, groupIndex, index, rnd),
  );

  const [lead, ...rest] = variants;
  const group: TableRow = {
    ...lead,
    id: `g${groupIndex}`,
    rowType: 'group',
    variantCount: rest.length,
    values: { ...lead.values },
    colourCount: 15,
    children: rest,
  };

  return [group];
});
