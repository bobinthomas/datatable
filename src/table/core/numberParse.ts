/**
 * One number read from a file or clipboard cell. `tolerant` is true when the
 * value did not match the strict dot-decimal form and needed a comma-decimal
 * or mixed-separator read; import reports count these separately so a guess
 * is never silent.
 */
export interface ParsedNumber {
  value: number;
  tolerant: boolean;
}

/** Plain digits, US grouping and a dot decimal: the strict, unambiguous form. */
const STRICT = /^\d{1,3}(,\d{3})*(\.\d+)?$|^\d+(\.\d+)?$/;
/** Groups of three separated by dots (1.234.567), optionally with a decimal. */
const DOT_GROUPS = /^\d{1,3}(\.\d{3})+(,\d+)?$/;

/**
 * Reads a number from text that real exports carry: `$1,234.00`, `(12.5)`,
 * `1 234,56`, `1.234,56`, `12,5`, `12.5%` and `123-`. Returns undefined when
 * the text is not a number; it never invents digits.
 */
export function parseNumericValue(raw: string): ParsedNumber | undefined {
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

  let sign = negative ? -1 : 1;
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

  if (STRICT.test(body)) {
    normalized = body.replace(/,/g, '');
  } else {
    const dots = (body.match(/\./g) ?? []).length;
    const commas = (body.match(/,/g) ?? []).length;

    if (dots > 0 && commas > 0) {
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
  }

  if (normalized === undefined) return undefined;
  const numeric = Number(normalized);
  if (!Number.isFinite(numeric)) return undefined;
  return { value: sign * numeric, tolerant };
}

/** The value alone, for callers that do not report tolerance. */
export function parseNumeric(raw: string): number | undefined {
  return parseNumericValue(raw)?.value;
}
