import {
    normalizeCategoryId,
    resolveCategoriesForType,
    resolveCategoryByKey,
} from '../../src/utils/categoryResolver';
import type { TransactionCategory } from '../../src/database/categoryQueries';

const storedExpense: TransactionCategory = {
    id: 'custom-expense',
    name: 'Kopi',
    icon: 'coffee',
    color: '#ABCDEF',
    type: 'expense',
    is_default: false,
} as TransactionCategory;

const storedIncome: TransactionCategory = {
    id: 'custom-income',
    name: 'Bonus',
    icon: 'gift',
    color: '#FEDCBA',
    type: 'income',
    is_default: false,
} as TransactionCategory;

describe('resolveCategoriesForType', () => {
    it('returns expense fallback categories when no stored categories', () => {
        const result = resolveCategoriesForType('expense');
        expect(result.length).toBeGreaterThan(0);
        expect(result.every((c) => c.type === 'expense')).toBe(true);
        expect(result.every((c) => c.is_default === true)).toBe(true);
    });

    it('returns income fallback categories when no stored categories', () => {
        const result = resolveCategoriesForType('income');
        expect(result.length).toBeGreaterThan(0);
        expect(result.every((c) => c.type === 'income')).toBe(true);
    });

    it('merges stored categories of the matching type', () => {
        const result = resolveCategoriesForType('expense', [storedExpense, storedIncome]);
        const custom = result.find((c) => c.id === 'custom-expense');
        expect(custom).toBeDefined();
        expect(custom?.is_default).toBe(false);
        // kategori income tidak boleh bocor ke daftar expense
        expect(result.find((c) => c.id === 'custom-income')).toBeUndefined();
    });

    it('includes stored categories with type "both"', () => {
        const both = {
            id: 'both-cat',
            name: 'Umum',
            icon: 'tag',
            color: '#123456',
            type: 'both',
            is_default: false,
        } as unknown as TransactionCategory;

        const expenseList = resolveCategoriesForType('expense', [both]);
        const incomeList = resolveCategoriesForType('income', [both]);

        expect(expenseList.find((c) => c.id === 'both-cat')).toBeDefined();
        expect(incomeList.find((c) => c.id === 'both-cat')).toBeDefined();
    });

    it('does not duplicate stored categories that share a name with fallback', () => {
        const result = resolveCategoriesForType('expense', [
            { ...storedExpense, id: 'food' } as TransactionCategory,
        ]);
        const ids = result.map((c) => c.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    it('normalizes unknown icons to a valid glyph', () => {
        const result = resolveCategoriesForType('expense', [
            { ...storedExpense, icon: 'not-a-real-icon' } as TransactionCategory,
        ]);
        const custom = result.find((c) => c.id === 'custom-expense');
        expect(custom?.icon).toBe('tag');
    });
});

describe('resolveCategoryByKey', () => {
    it('finds a category by id across all categories', () => {
        expect(resolveCategoryByKey('food')?.name).toBe('Makan & Minum');
    });

    it('returns undefined for unknown key', () => {
        expect(resolveCategoryByKey('nope')).toBeUndefined();
    });

    it('prefers stored categories over fallback', () => {
        const resolved = resolveCategoryByKey('custom-expense', [storedExpense]);
        expect(resolved?.name).toBe('Kopi');
    });

    it('resolves stored category by name (case-insensitive)', () => {
        const resolved = resolveCategoryByKey('kopi', [storedExpense]);
        expect(resolved?.id).toBe('custom-expense');
    });

    it('resolves legacy category by name', () => {
        expect(resolveCategoryByKey('makan & minum')?.id).toBe('food');
    });
});

describe('normalizeCategoryId (P1-DOM-02)', () => {
    it('maps legacy English slugs to canonical default IDs', () => {
        expect(normalizeCategoryId('food')).toBe('food');
        expect(normalizeCategoryId('transport')).toBe('transport');
        expect(normalizeCategoryId('salary')).toBe('salary');
    });

    it('maps Indonesian display names and aliases to canonical IDs', () => {
        expect(normalizeCategoryId('Makan & Minum')).toBe('food');
        expect(normalizeCategoryId('Transport')).toBe('transport');
        expect(normalizeCategoryId('Pemasukan', [], 'income')).toBe('other_income');
        expect(normalizeCategoryId('Bonus', [], 'income')).toBe('gift');
        expect(normalizeCategoryId('Lainnya', [], 'expense')).toBe('other_expense');
        expect(normalizeCategoryId('Lainnya', [], 'income')).toBe('other_income');
    });

    it('prefers matching custom/DB category UUID over default slug', () => {
        const dbFood = {
            id: 'uuid-makan-db',
            name: 'Makan & Minum',
            type: 'expense' as const,
        };
        expect(normalizeCategoryId('food', [dbFood], 'expense')).toBe('uuid-makan-db');
        expect(normalizeCategoryId('Makan & Minum', [dbFood], 'expense')).toBe('uuid-makan-db');
        expect(normalizeCategoryId('uuid-makan-db', [dbFood], 'expense')).toBe('uuid-makan-db');
        expect(normalizeCategoryId('Kopi', [storedExpense], 'expense')).toBe('custom-expense');
        expect(normalizeCategoryId('Bonus', [storedIncome], 'income')).toBe('custom-income');
    });

    it('falls back safely on empty or unknown custom keys', () => {
        expect(normalizeCategoryId('', [], 'expense')).toBe('other_expense');
        expect(normalizeCategoryId('', [], 'income')).toBe('other_income');
        expect(normalizeCategoryId('custom-unknown')).toBe('custom-unknown');
    });
});
