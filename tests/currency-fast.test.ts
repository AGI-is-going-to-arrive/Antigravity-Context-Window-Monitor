import { describe, expect, it, vi } from 'vitest';
import { formatCurrencyAmount } from '../src/core/currency';

describe('Grouped currency display', () => {
    it('preserves locale rounding at fractional and grouping boundaries', () => {
        for (const value of [1.005, 2.675, 999.995, 1234567.8, 1e21]) {
            const expected = value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            expect(formatCurrencyAmount(value, 'USD')).toBe('$' + expected);
        }
    });

    it('reuses decimal formatting across rows without reusing rates or symbols', () => {
        formatCurrencyAmount(1, 'USD');
        const constructors = vi.spyOn(Intl, 'NumberFormat');
        const perValue = vi.spyOn(Number.prototype, 'toLocaleString');
        try {
            const currency = { code: 'CAD' as const, customRatePerUsd: 1.25 };
            expect(formatCurrencyAmount(1000, currency)).toBe('CA$1,250.00');
            currency.customRatePerUsd = 1.5;
            expect(formatCurrencyAmount(1000, currency)).toBe('CA$1,500.00');
            expect(formatCurrencyAmount(0.001, 'USD')).toBe('<$0.01');
            expect(constructors).not.toHaveBeenCalled();
            expect(perValue).not.toHaveBeenCalled();
        } finally {
            constructors.mockRestore();
            perValue.mockRestore();
        }
    });
});
