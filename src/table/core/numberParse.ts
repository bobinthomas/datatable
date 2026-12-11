/**
 * One number read from a file or clipboard cell. `tolerant` is true when the
 * value did not match the plain dot-decimal form and needed a comma-decimal,
 * a thousands-group read chosen from the column style, or mixed separators.
 * Import reports and the preview use it so a guess is never silent.
 */
export interface ParsedNumber {
  value: number;
  tolerant: boolean;
}

/** Which separator means "decimal" in a column. */
export type DecimalStyle = 'dot' | 'comma';

/** Plain digits, US grouping and a dot decimal: the strict, unambiguous form. */
const STRICT = /^\d{1,3}(,\d{3})*(\.\d+)?$|^\d+(\.\d+)?$/;
/** Groups of three separated by dots (1.234.567), optionally with a decimal. */
const DOT_GROUPS = /^\d{1,3}(\.\d{3})+(,\d+)?$/;
/** Groups of three separated by commas (1,234,567). */
const COMMA_GROUPS = /^\d{1,3}(,\d{3})+$/;

/** Removes signs, money, percent and grouping spaces, keeping digits and separators. */
function numericBody(raw: string): string | undefined {
  const text = raw.trim();
  if (text === '') return undefined;
  const negative = /^\(.*\)$/.test(text);
  let body = negative ? text.slice(1, -1) : text;
  body = body.replace(/%\s*$/, '');
  // A currency symbol may sit anywhere; a currency code only at the start, so
  // a unit suffix (`12 pcs`) is not mistaken for a number.
  body = body
    .replace(/[\p{Sc}]/gu, '')
    .replace(/^[A-Za-z]{2,4}\s+/, '')
    .replace(/[\s\u00A0']/g, '');
  if (!/^[+-]?[0-9.,]+-?$/.test(body) || !/[0-9]/.test(body)) return undefined;
  return body;
}

/**
 * Picks the decimal style for a column from its samples: a majority of values
 * whose last separator is a comma with digits after it means comma decimals.
 * A column with no such evidence keeps the dot default.
 */
export function detectDecimalStyle(samples: string[]): DecimalStyle {
  let commas = 0;
  let dots = 0;
  for (const sample of samples) {
    const body = numericBody(sample);
    if (!body) continue;
    const match = body.match(/([.,])(\d+)$/);
    if (!match) continue;
    if (match[1] === ',') commas += 1;
    else dots += 1;
  }
  return commas > dots ? 'comma' : 'dot';
}

/**
 * Reads a number from text that real exports carry: `$1,234.00`, `(12.5)`,
 * `1 234,56`, `1.234,56`, `12,5`, `12.5%`, `1.234` in a comma-decimal column
 * and `123-`. Returns undefined when the text is not a number; it never
 * invents digits.
 */
export function parseNumericValue(
  raw: string,
  style: DecimalStyle = 'dot',
): ParsedNumber | undefined {
  const text = raw.trim();
  if (text === '') return undefined;

  const negative = /^\(.*\)$/.test(text);
  const bodyText = numericBody(text);
  if (bodyText === undefined) return undefined;

  let sign = negative ? -1 : 1;
  let body = bodyText;
  if (body.startsWith('+')) body = body.slice(1);
  else if (body.startsWith('-')) {
    sign = -1;
    body = body.slice(1);
  }
  // Some exports write a credit as a trailing minus.
  if (body.endsWith('-')) {
    sign = -1;
    body = body.slice(0, -1);
  }
  if (!/^[0-9.,]+$/.test(body)) return undefined;

  let normalized: string | undefined;
  let tolerant = false;
  const dots = (body.match(/\./g) ?? []).length;
  const commas = (body.match(/,/g) ?? []).length;

  if (style === 'comma') {
    // The column is known to use comma decimals, so a bare dot is a thousands
    // mark even when it is the only separator (`1.234` = 1234).
    if (dots > 0 && commas > 0) {
      const decimal = Math.max(body.lastIndexOf('.'), body.lastIndexOf(','));
      const integer = body.slice(0, decimal);
      const fraction = body.slice(decimal + 1);
      const groupsValid = /^\d{1,3}([.,]\d{3})*$/.test(integer);
      if (groupsValid && /^\d+$/.test(fraction)) {
        normalized = `${integer.replace(/[.,]/g, '')}.${fraction}`;
        tolerant = true;
      }
    } else if (dots > 0) {
      if (DOT_GROUPS.test(body)) {
        normalized = body.replace(/\./g, '');
        tolerant = true;
      }
    } else if (commas === 1) {
      const [integer, fraction] = body.split(',');
      if (/^\d+$/.test(integer) && /^\d+$/.test(fraction)) {
        normalized = `${integer}.${fraction}`;
        tolerant = true;
      }
    } else if (commas > 1) {
      if (COMMA_GROUPS.test(body)) {
        normalized = body.replace(/,/g, '');
        tolerant = true;
      }
    } else {
      normalized = body;
    }
  } else if (STRICT.test(body)) {
    normalized = body.replace(/,/g, '');
  } else if (dots > 0 && commas > 0) {
    // The rightmost separator is the decimal; the other one groups thousands.
    const decimal = Math.max(body.lastIndexOf('.'), body.lastIndexOf(','));
    const integer = body.slice(0, decimal);
    const fraction = body.slice(decimal + 1);
    const groupsValid = /^\d{1,3}([.,]\d{3})*$/.test(integer);
    if (groupsValid && /^\d+$/.test(fraction)) {
      normalized = `${integer.replace(/[.,]/g, '')}.${fraction}`;
      tolerant = true;
    }
  } else if (dots > 0) {
    // 1.234.567: dots can only be thousands separators here.
    if (DOT_GROUPS.test(body)) {
      normalized = body.replace(/\./g, '');
      tolerant = true;
    }
  } else if (commas === 1) {
    const [integer, fraction] = body.split(',');
    // 12,5 is a decimal; 1,234 was already handled by STRICT.
    if (/^\d+$/.test(integer) && /^\d{1,2}$/.test(fraction)) {
      normalized = `${integer}.${fraction}`;
      tolerant = true;
    }
  }

  if (normalized === undefined) return undefined;
  const numeric = Number(normalized);
  if (!Number.isFinite(numeric)) return undefined;
  return { value: sign * numeric, tolerant };
}

/** The value alone, for callers that do not report tolerance. */
export function parseNumeric(
  raw: string,
  style: DecimalStyle = 'dot',
): number | undefined {
  return parseNumericValue(raw, style)?.value;
}
