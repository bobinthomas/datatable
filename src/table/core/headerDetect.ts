/**
 * Detecting a header row and mapping it to columns (roadmap item 40).
 *
 * A block pasted from an ERP export, and many CSV/XLSX files, carries its own
 * header line. These helpers say which row is the header and which column each
 * header cell belongs to, by normalised name, so the import dialog and the
 * paste path can pre-fill the mapping instead of asking for it.
 */

/** Lower-case, trim, and replace every run of non-alphanumerics with one space. */
export function normaliseHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A cell that looks like a header name: non-empty text that is not a number. */
function looksLikeHeaderCell(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === '') return false;
  const numeric = Number(trimmed.replace(/[\s,%$€£]/g, ''));
  return !Number.isFinite(numeric);
}

/** Whether a row reads as a header: mostly text, mostly unique. */
function headerScore(row: string[]): number {
  if (row.length === 0) return 0;
  const nonEmpty = row.filter((cell) => cell.trim() !== '');
  if (nonEmpty.length === 0) return 0;
  const textCells = nonEmpty.filter(looksLikeHeaderCell).length;
  const unique = new Set(nonEmpty.map(normaliseHeader)).size;
  return textCells / nonEmpty.length + (unique === nonEmpty.length ? 0.25 : 0);
}

/**
 * Which of the first few rows is the header row. Returns 0 when nothing looks
 * more like a header than the first row, so a plain file keeps its first row.
 */
export function detectHeaderRow(
  matrix: string[][],
  maxRows: number = 5,
): number {
  if (matrix.length < 2) return 0;
  const limit = Math.min(maxRows, matrix.length - 1);
  let bestIndex = 0;
  let bestScore = headerScore(matrix[0]);
  // A header row is only useful if the row after it looks like data, so do
  // not let a data row with text in it win over an earlier header.
  for (let index = 1; index <= limit; index += 1) {
    const score = headerScore(matrix[index]);
    if (score > bestScore + 0.1) {
      bestScore = score;
      bestIndex = index;
    }
  }
  return bestIndex;
}

/**
 * Maps each header cell to a column id by normalised name, or '' when no
 * column matches. An empty header never matches.
 */
export function matchHeadersToColumns(
  headers: string[],
  configs: { id: string; key: string; label: string }[],
): Record<number, string> {
  const result: Record<number, string> = {};
  headers.forEach((header, index) => {
    const name = normaliseHeader(header);
    if (name === '') {
      result[index] = '';
      return;
    }
    const match = configs.find(
      (config) =>
        normaliseHeader(config.label) === name ||
        normaliseHeader(config.key) === name ||
        normaliseHeader(config.id) === name,
    );
    result[index] = match?.id ?? '';
  });
  return result;
}
