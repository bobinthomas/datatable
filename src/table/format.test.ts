import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CURRENCY,
  DEFAULT_LOCALE,
  currencySymbol,
  fmtCurrency,
  isSupportedLocale,
  moneyText,
} from './format';

describe('money formatting', () => {
  it('TC-FMT-01 labels money with the column currency and table locale', () => {
    expect(moneyText(4.5)).toBe('RF 4.50');
    expect(moneyText(4.5, 2, { currency: 'USD' })).toBe('$ 4.50');
    expect(moneyText(1234.5, 2, { currency: 'EUR', locale: 'de-DE' })).toBe(
      '€ 1.234,50',
    );
  });

  it('TC-FMT-02 honours decimals, grouping and blanks', () => {
    expect(moneyText(7, 0, { currency: 'USD' })).toBe('$ 7');
    expect(moneyText(1234.5, 2, { currency: 'USD' })).toBe('$ 1,234.50');
    expect(moneyText(-4.5, 2, { currency: 'USD' })).toBe('$ -4.50');
    expect(moneyText(undefined, 2, { currency: 'USD' })).toBe('—');
    expect(moneyText(Number.NaN)).toBe('—');
  });

  it('TC-FMT-03 keeps an unknown currency or locale usable', () => {
    expect(currencySymbol({ currency: 'nope' })).toBe('NOPE');
    expect(moneyText(1, 2, { currency: 'nope' })).toBe('NOPE 1.00');
    expect(moneyText(1.5, 2, { locale: 'not a locale' })).toBe('RF 1.50');
  });

  it('TC-FMT-04 exposes the app defaults', () => {
    expect(DEFAULT_CURRENCY).toBe('RWF');
    expect(DEFAULT_LOCALE).toBe('en-US');
    expect(fmtCurrency(4.5)).toBe('RF 4.50');
  });

  it('TC-FMT-05 falls back from a well-formed but unsupported locale', () => {
    // `zz-ZZ` parses, but the browser cannot format it: without the check the
    // display would silently follow the browser's own locale instead.
    expect(isSupportedLocale('zz-ZZ')).toBe(false);
    expect(isSupportedLocale('de-DE')).toBe(true);
    expect(moneyText(1234.5, 2, { currency: 'USD', locale: 'zz-ZZ' })).toBe(
      '$ 1,234.50',
    );
  });
});
