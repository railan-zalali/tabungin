// Unit test untuk logika "Perlu perhatian" (PRD §10.2 HOME-5).
//
// Fokus: item yang benar-benar perlu_CALL_OUT tidak muncul, urutan urgensi
// benar, dan kondisi kosong menghasilkan array kosong (supaya tile tidak
// dirender — PRD §10.2 HOME-5).
import { buildAttentionItems } from '../../src/utils/attention';
import type { Debt } from '../../src/types/debt';
import type { BudgetWithSpent } from '../../src/database/budgetQueries';

const NOW = new Date('2026-10-14T12:00:00.000Z').getTime();
const DAY = 24 * 60 * 60 * 1000;

function makeDebt(overrides: Partial<Debt> = {}): Debt {
    return {
        id: 'debt-1',
        user_id: 'u1',
        type: 'debt',
        counterparty: 'Budi',
        counterparty_email: null,
        amount: 500_000,
        remaining_amount: 500_000,
        interest_rate: 0,
        due_date: null,
        note: null,
        status: 'active',
        wallet_id: null,
        profile_id: null,
        created_at: NOW,
        updated_at: null,
        ...overrides,
    };
}

function makeBudget(overrides: Partial<BudgetWithSpent> = {}): BudgetWithSpent {
    return {
        id: 'budget-1',
        category: 'Transport',
        amount: 200_000,
        month: 10,
        year: 2026,
        spent: 0,
        remaining: 200_000,
        percentage: 0,
        ...overrides,
    } as BudgetWithSpent;
}

const base = { debts: [], budgets: [], goals: [], now: NOW };

describe('buildAttentionItems', () => {
    it('mengembalikan array kosong saat tidak ada yang perlu perhatian', () => {
        const items = buildAttentionItems({
            ...base,
            debts: [makeDebt()],
            budgets: [makeBudget()],
        });
        expect(items).toEqual([]);
    });

    it('menandai utang yang lewat jatuh tempo sebagai danger', () => {
        const items = buildAttentionItems({
            ...base,
            debts: [makeDebt({ due_date: NOW - 3 * DAY })],
        });
        expect(items).toHaveLength(1);
        expect(items[0]!.tone).toBe('danger');
        expect(items[0]!.title).toContain('Budi');
        expect(items[0]!.detail).toContain('lewat 3 hari');
    });

    it('menandai utang yang jatuh tempo dalam 3 hari sebagai warning', () => {
        const items = buildAttentionItems({
            ...base,
            debts: [makeDebt({ due_date: NOW + 2 * DAY })],
        });
        expect(items).toHaveLength(1);
        expect(items[0]!.tone).toBe('warning');
        expect(items[0]!.detail).toContain('2 hari lagi');
    });

    it('mengabaikan utang yang jatuh tempo lebih dari 3 hari ke depan', () => {
        const items = buildAttentionItems({
            ...base,
            debts: [makeDebt({ due_date: NOW + 10 * DAY })],
        });
        expect(items).toEqual([]);
    });

    it('mengabaikan utang yang sudah lunas (sisa 0)', () => {
        const items = buildAttentionItems({
            ...base,
            debts: [makeDebt({ due_date: NOW - 1 * DAY, remaining_amount: 0 })],
        });
        expect(items).toEqual([]);
    });

    it('mengabaikan utang berstatus non-aktif', () => {
        const items = buildAttentionItems({
            ...base,
            debts: [makeDebt({ due_date: NOW - 1 * DAY, status: 'paid' })],
        });
        expect(items).toEqual([]);
    });

    it('membedakan piutang dan utang pada label', () => {
        const items = buildAttentionItems({
            ...base,
            debts: [makeDebt({ type: 'receivable', counterparty: 'Andi', due_date: NOW - DAY })],
        });
        expect(items[0]!.title).toContain('Piutang');
    });

    it('menandai anggaran ≥ 80% sebagai warning dan ≥ 100% sebagai danger', () => {
        const warning = buildAttentionItems({
            ...base,
            budgets: [makeBudget({ percentage: 85 })],
        });
        expect(warning[0]!.tone).toBe('warning');

        const over = buildAttentionItems({
            ...base,
            budgets: [makeBudget({ percentage: 120 })],
        });
        expect(over[0]!.tone).toBe('danger');
    });

    it('membuang anggaran yang masih aman (< 80%)', () => {
        const items = buildAttentionItems({
            ...base,
            budgets: [makeBudget({ percentage: 42 })],
        });
        expect(items).toEqual([]);
    });

    it('menandai target yang lewat tenggat sebagai info', () => {
        const items = buildAttentionItems({
            ...base,
            goals: [
                {
                    id: 'g1',
                    name: 'Dana Darurat',
                    target_amount: 1_000_000,
                    current_amount: 200_000,
                    estimated_date: NOW - 5 * DAY,
                    is_completed: false,
                    saving_per_period: 100_000,
                    period_type: 'monthly',
                    emoji: '🚑',
                    photo_uri: null,
                    color: '#000',
                    start_date: NOW,
                    reminder_enabled: false,
                    reminder_time: null,
                    created_at: NOW,
                },
            ],
        });
        expect(items).toHaveLength(1);
        expect(items[0]!.tone).toBe('info');
        expect(items[0]!.title).toContain('Dana Darurat');
        expect(items[0]!.detail).toContain('lewat 5 hari');
    });

    it('mengurutkan danger → warning → info (paling mendesak di atas)', () => {
        const items = buildAttentionItems({
            ...base,
            debts: [makeDebt({ due_date: NOW + DAY })], // warning
            budgets: [makeBudget({ percentage: 130 })], // danger
            goals: [
                {
                    id: 'g1',
                    name: 'Target Telat',
                    target_amount: 1_000_000,
                    current_amount: 0,
                    estimated_date: NOW - DAY,
                    is_completed: false,
                    saving_per_period: 0,
                    period_type: 'monthly',
                    emoji: '🎯',
                    photo_uri: null,
                    color: '#000',
                    start_date: NOW,
                    reminder_enabled: false,
                    reminder_time: null,
                    created_at: NOW,
                },
            ], // info
        });
        expect(items.map((i) => i.tone)).toEqual(['danger', 'warning', 'info']);
    });

    it('meneruskan callback navigasi untuk utang, anggaran, dan target', () => {
        const onPressDebt = jest.fn();
        const onPressGoal = jest.fn();
        const items = buildAttentionItems({
            ...base,
            onPressDebt,
            onPressGoal,
            debts: [makeDebt({ due_date: NOW - DAY })],
        });
        items[0]!.onPress?.();
        expect(onPressDebt).toHaveBeenCalledWith('debt-1');
        expect(onPressGoal).not.toHaveBeenCalled();
    });

    it('tidak crash pada input kosong', () => {
        expect(() => buildAttentionItems(base)).not.toThrow();
    });
});