import {
    suggestCategory,
    toCategoryOptions,
    type CategoryOption,
} from '../../src/utils/categoryMatcher';

const userCategories: CategoryOption[] = [
    { id: 'uuid-food', name: 'Makanan', type: 'expense' },
    { id: 'uuid-transport', name: 'Transportasi', type: 'expense' },
    { id: 'uuid-shopping', name: 'Belanja', type: 'expense' },
    { id: 'uuid-health', name: 'Kesehatan', type: 'expense' },
    { id: 'uuid-bills', name: 'Tagihan', type: 'expense' },
    { id: 'uuid-salary', name: 'Gaji', type: 'income' },
];

describe('suggestCategory — merchant matching', () => {
    it('matches Indomaret to Belanja', () => {
        const result = suggestCategory('Indomaret', '', []);
        expect(result.category).toBe('shopping');
        expect(result.confidence).toBeGreaterThanOrEqual(88);
        expect(result.matchedCategory).toBe('Belanja');
    });

    it('matches Alfamart case-insensitively', () => {
        expect(suggestCategory('ALFAMART', '').category).toBe('shopping');
    });

    it('matches food merchants', () => {
        expect(suggestCategory('KFC', '').category).toBe('food');
        expect(suggestCategory('Geprek Bensu', '').category).toBe('food');
        expect(suggestCategory('Kopi Kenangan', '').category).toBe('food');
    });

    it('matches transport, health, and bill merchants', () => {
        expect(suggestCategory('SPBU Pertamina', '').category).toBe('transport');
        expect(suggestCategory('Kimia Farma', '').category).toBe('health');
        expect(suggestCategory('PLN', '').category).toBe('bills');
    });

    it('handles merchant names with extra words', () => {
        expect(suggestCategory('Indomaret Sudirman No 12', '').category).toBe('shopping');
        expect(suggestCategory('McDonald\'s Depok', '').category).toBe('food');
    });

    it('does not match keyword fragments inside other words', () => {
        expect(suggestCategory('Member Sejahtera', '').category).toBeNull();
    });
});

describe('suggestCategory — keyword fallback', () => {
    it('matches keyword "bensin" when merchant is unknown', () => {
        const result = suggestCategory(null, 'Pembelian bensin 5 liter', []);
        expect(result.category).toBe('transport');
        expect(result.confidence).toBeGreaterThanOrEqual(60);
    });

    it('matches obat to Kesehatan', () => {
        expect(suggestCategory('Toko Sehat', 'Obat batuk dan vitamin').category).toBe('health');
    });

    it('increases confidence with more matching keyword hits', () => {
        const single = suggestCategory(null, 'bensin', []);
        const multiple = suggestCategory(null, 'bensin parkir tol', []);
        expect(multiple.confidence).toBeGreaterThan(single.confidence);
    });

    it('prefers merchant match over raw-text keyword', () => {
        // Merchant food, tapi teks juga menyebut parkir.
        expect(suggestCategory('KFC', 'parkir tol bensin').category).toBe('food');
    });

    it('returns null for unknown text', () => {
        const result = suggestCategory(null, 'Terima kasih atas kunjungan Anda', []);
        expect(result.category).toBeNull();
        expect(result.confidence).toBe(0);
        expect(result.matchedCategory).toBeNull();
    });
});

describe('suggestCategory — user category resolution', () => {
    it('maps canonical name to the user category id', () => {
        const result = suggestCategory('Indomaret', '', userCategories);
        expect(result.category).toBe('uuid-shopping');
    });

    it('matches aliases such as "Makanan" vs "Makan & Minum"', () => {
        const result = suggestCategory('KFC', '', userCategories);
        expect(result.category).toBe('uuid-food');
    });

    it('matches "Transportasi" alias for transport', () => {
        expect(suggestCategory('Pertamina', '', userCategories).category).toBe('uuid-transport');
    });

    it('prefers the user category id over the canonical legacy id', () => {
        const result = suggestCategory('Apotek Sehat', '', userCategories);
        expect(result.category).toBe('uuid-health');
    });

    it('ignores income categories and falls back to canonical id', () => {
        const categories: CategoryOption[] = [
            { id: 'uuid-income-shopping', name: 'Belanja', type: 'income' },
        ];
        expect(suggestCategory('Indomaret', '', categories).category).toBe('shopping');
    });

    it('normalizes punctuation in category names', () => {
        const categories: CategoryOption[] = [
            { id: 'uuid-food-punct', name: 'Makan & Minum', type: 'expense' },
        ];
        expect(suggestCategory('KFC', '', categories).category).toBe('uuid-food-punct');
    });
});

describe('toCategoryOptions', () => {
    it('filters income categories and keeps expense/both', () => {
        const result = toCategoryOptions([
            { id: 'a', name: 'Makanan', type: 'expense' },
            { id: 'b', name: 'Gaji', type: 'income' },
            { id: 'c', name: 'Lainnya', type: 'both' },
            { id: 'd', name: 'Tanpa tipe' },
        ]);

        expect(result.map((item) => item.id)).toEqual(['a', 'c', 'd']);
        expect(result.find((item) => item.id === 'c')?.type).toBe('both');
        expect(result.find((item) => item.id === 'd')?.type).toBe('expense');
    });
});
