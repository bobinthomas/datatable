import { describe, expect, it } from 'vitest';
import { detectDecimalStyle, parseNumericValue } from './numberParse';

describe('parseNumericValue — tolerant export numbers', () => {
  it('TC-ERP-01 reads the strict dot-decimal form without tolerance', () => {
    expect(parseNumericValue('$1,234.50')).toEqual({
      value: 1234.5,
      tolerant: false,
    });
    expect(parseNumericValue('12.5%')).toEqual({
      value: 12.5,
      tolerant: false,
    });
  });

  it('TC-ERP-02 reads parentheses as a negative', () => {
    expect(parseNumericValue('(12.5)')).toEqual({
      value: -12.5,
      tolerant: false,
    });
    expect(parseNumericValue('(1.234,56)')).toEqual({
      value: -1234.56,
      tolerant: true,
    });
  });

  it('TC-ERP-03 reads a comma after the dot as a decimal', () => {
    expect(parseNumericValue('1.234,56')).toEqual({
      value: 1234.56,
      tolerant: true,
    });
    expect(parseNumericValue('12,5')).toEqual({ value: 12.5, tolerant: true });
  });

  it('TC-ERP-04 reads space and apostrophe thousands separators', () => {
    expect(parseNumericValue('1 234,56')).toEqual({
      value: 1234.56,
      tolerant: true,
    });
    expect(parseNumericValue("1'234.50")).toEqual({
      value: 1234.5,
      tolerant: false,
    });
  });

  it('TC-ERP-05 reads dot groups and trailing minus', () => {
    expect(parseNumericValue('1.234.567')).toEqual({
      value: 1234567,
      tolerant: true,
    });
    expect(parseNumericValue('123-')?.value).toBe(-123);
  });

  it('TC-ERP-06 reads an ISO currency code only at the start', () => {
    expect(parseNumericValue('RWF 12')).toBeDefined();
    expect(parseNumericValue('RWF 12')?.value).toBe(12);
  });

  it('TC-ERP-07 never guesses a unit suffix or malformed grouping', () => {
    expect(parseNumericValue('12 pcs')).toBeUndefined();
    expect(parseNumericValue('AB12')).toBeUndefined();
    expect(parseNumericValue('1234,567')).toBeUndefined();
    expect(parseNumericValue('1.23.45')).toBeUndefined();
    expect(parseNumericValue('n/a')).toBeUndefined();
  });

  it('TC-ERP-08 keeps plain digits strict', () => {
    expect(parseNumericValue('150')).toEqual({ value: 150, tolerant: false });
  });

  it('TC-ERP-09 reads a bare dot as thousands in a comma column', () => {
    expect(parseNumericValue('1.234', 'comma')).toEqual({
      value: 1234,
      tolerant: true,
    });
    expect(parseNumericValue('1.234', 'dot')).toEqual({
      value: 1.234,
      tolerant: false,
    });
    expect(parseNumericValue('12.5', 'comma')).toBeUndefined();
  });

  it('TC-ERP-10 picks the column style from the samples', () => {
    expect(detectDecimalStyle(['1.234,56', '12,5', 'n/a'])).toBe('comma');
    expect(detectDecimalStyle(['1,234.56', '12.5'])).toBe('dot');
    expect(detectDecimalStyle(['1.234', '150'])).toBe('dot');
  });
});
