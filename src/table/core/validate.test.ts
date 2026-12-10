import { describe, expect, it } from 'vitest';
import { validateField } from './validate';

describe('validateField', () => {
  it('TC-GOV-04 a required field rejects a blank value', () => {
    expect(validateField('   ', { required: true, numeric: true })).toEqual({
      ok: false,
      error: 'This field is required',
    });
    expect(validateField('', { required: true })).toEqual({
      ok: false,
      error: 'This field is required',
    });
  });

  it('TC-GOV-05 an optional field commits null when cleared', () => {
    expect(validateField('', { numeric: true })).toEqual({
      ok: true,
      value: null,
    });
    expect(validateField('  ', {})).toEqual({ ok: true, value: null });
  });

  it('TC-GOV-06 text is trimmed and numbers are parsed', () => {
    expect(validateField('  Alpha  ', {})).toEqual({
      ok: true,
      value: 'Alpha',
    });
    expect(validateField(' 12.5 ', { numeric: true })).toEqual({
      ok: true,
      value: 12.5,
    });
  });

  it('TC-GOV-07 junk and out-of-range numbers keep the editor open', () => {
    expect(validateField('12abc', { numeric: true })).toEqual({
      ok: false,
      error: 'Enter a number',
    });
    expect(validateField('4', { numeric: true, min: 5 })).toEqual({
      ok: false,
      error: 'Minimum is 5',
    });
    expect(validateField('9', { numeric: true, max: 8 })).toEqual({
      ok: false,
      error: 'Maximum is 8',
    });
  });
});
