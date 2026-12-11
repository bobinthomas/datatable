import { describe, expect, it } from 'vitest';
import { parseCellValue, parseDelimited } from './clipboard';
import type { ColumnConfig } from '../types';

const column = (dataType: ColumnConfig['dataType']): ColumnConfig => ({
  id: 'test',
  key: 'test',
  label: 'Test',
  dataType,
  renderer: dataType,
  width: 100,
});

describe('parseDelimited', () => {
  it('TC-PARSE-01 reads comma-separated rows', () => {
    expect(parseDelimited('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('TC-PARSE-02 prefers tabs when the text contains one', () => {
    expect(parseDelimited('a\tb\n1,5\t2')).toEqual([
      ['a', 'b'],
      ['1,5', '2'],
    ]);
  });

  it('TC-PARSE-03 unescapes doubled quotes inside quoted cells', () => {
    expect(parseDelimited('"He said ""hi""",b')).toEqual([
      ['He said "hi"', 'b'],
    ]);
  });

  it('TC-PARSE-04 keeps newlines inside quoted cells', () => {
    expect(parseDelimited('a,"line1\nline2"\n1,2')).toEqual([
      ['a', 'line1\nline2'],
      ['1', '2'],
    ]);
  });

  it('TC-PARSE-05 normalises CRLF and drops blank rows', () => {
    expect(parseDelimited('a,b\r\n1,2\r\n\r\n, \r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('TC-PARSE-06 keeps a final row without a trailing newline', () => {
    expect(parseDelimited('a\n1')).toEqual([['a'], ['1']]);
  });
});

describe('parseCellValue', () => {
  it('TC-PARSE-07 parses currency symbols, spaces and thousands separators', () => {
    expect(parseCellValue(column('currency'), ' $ 1,234.50 ')).toBe(1234.5);
    // Display text now carries the table's own currency label.
    expect(parseCellValue(column('currency'), 'RF 1,234.50')).toBe(1234.5);
    // A comma followed by two digits is a decimal, not a thousands mark.
    expect(parseCellValue(column('currency'), '€ 12,00')).toBe(12);
    expect(parseCellValue(column('currency'), '1.234,56')).toBe(1234.56);
    expect(parseCellValue(column('currency'), '12,5')).toBe(12.5);
    expect(parseCellValue(column('currency'), '12.00')).toBe(12);
    // A unit suffix is not silently dropped.
    expect(parseCellValue(column('number'), '12 pcs')).toBeUndefined();
  });

  it('TC-PARSE-08 parses percentages to their numeric part', () => {
    expect(parseCellValue(column('percent'), '32.5%')).toBe(32.5);
    expect(parseCellValue(column('percent'), '4%')).toBe(4);
  });

  it('TC-PARSE-09 rejects empty or unparseable numbers', () => {
    expect(parseCellValue(column('number'), '')).toBeUndefined();
    expect(parseCellValue(column('number'), '   ')).toBeUndefined();
    expect(parseCellValue(column('number'), 'n/a')).toBeUndefined();
  });

  it('TC-PARSE-10 trims text and rejects empty text', () => {
    expect(parseCellValue(column('text'), '  Widget A  ')).toBe('Widget A');
    expect(parseCellValue(column('text'), '')).toBeUndefined();
  });
});
