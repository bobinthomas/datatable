import type { ColumnConfig } from '../types';
import { parseNumericValue, type DecimalStyle } from './numberParse';

/**
 * Parses TSV/CSV clipboard or file text into rows. Tabs win when present,
 * quotes and embedded newlines are handled, and blank rows are dropped.
 */
export function parseDelimited(input: string): string[][] {
  const text = input.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const delimiter = text.includes('\t') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ''));
}

/**
 * Converts a pasted/imported string to the column's runtime value. Returns
 * undefined when the text is empty or a numeric column cannot parse it.
 */
export function parseCellValue(
  config: ColumnConfig,
  raw: string,
  style: DecimalStyle = 'dot',
): unknown {
  const text = raw.trim();
  if (text === '') return undefined;

  if (
    config.dataType === 'number' ||
    config.dataType === 'currency' ||
    config.dataType === 'percent'
  ) {
    // Currency labels (`RF 1,234.50`, `RWF 12`) and comma decimals
    // (`1.234,56`) come from real exports; the shared parser handles both.
    return parseNumericValue(text, style)?.value;
  }

  return text;
}
