// Zustand store untuk manajemen budget per kategori
import { create } from 'zustand';
import {
    fetchBudgetsWithSpent,
    upsertBudget,
    deleteBudget,
    fetchBudgetSummary,
    type BudgetWithSpent,
} from '../database/budgetQueries';
import { syncDatabase } from '../database/sync';

function summarizeBudgets(budgets: BudgetWithSpent[]) {
    return {
        totalBudget: budgets.reduce((sum, b) => sum + b.amount, 0),
        totalSpent: budgets.reduce((sum, b) => sum + b.spent, 0),
        categoriesOver: budgets.filter((b) => b.spent > b.amount).length,
    };
}

interface BudgetState {
    budgets: BudgetWithSpent[];
    isLoading: boolean;
    currentMonth: number;
    currentYear: number;
    activeWalletFilter: string | null;
    totalBudget: number;
    totalSpent: number;
    categoriesOver: number;

    loadBudgets: (month?: number, year?: number, walletId?: string | null) => Promise<void>;
    saveBudget: (
        category: string,
        monthlyLimit: number,
        walletId?: string | null,
        month?: number,
        year?: number,
    ) => Promise<void>;
    removeBudget: (id: string) => Promise<void>;
    refreshSummary: () => Promise<void>;
}

export const useBudgetStore = create<BudgetState>((set, get) => {
    const now = new Date();
    return {
        budgets: [],
        isLoading: false,
        currentMonth: now.getMonth() + 1,
        currentYear: now.getFullYear(),
        activeWalletFilter: null,
        totalBudget: 0,
        totalSpent: 0,
        categoriesOver: 0,

        loadBudgets: async (month?: number, year?: number, walletId?: string | null) => {
            const m = month ?? get().currentMonth;
            const y = year ?? get().currentYear;
            const nextWalletFilter = walletId !== undefined ? (walletId ?? null) : get().activeWalletFilter;
            set({ isLoading: true, currentMonth: m, currentYear: y, activeWalletFilter: nextWalletFilter });
            try {
                const data = await fetchBudgetsWithSpent(m, y, nextWalletFilter);
                set({
                    budgets: data,
                    ...summarizeBudgets(data),
                });
            } finally {
                set({ isLoading: false });
            }
        },

        saveBudget: async (category, monthlyLimit, walletId?, month?, year?) => {
            const m = month ?? get().currentMonth;
            const y = year ?? get().currentYear;
            await upsertBudget(category, monthlyLimit, m, y, walletId ?? null);
            await get().loadBudgets(m, y);
            syncDatabase().catch(console.error);
        },

        removeBudget: async (id) => {
            await deleteBudget(id);
            set((state) => {
                const budgets = state.budgets.filter((b) => b.id !== id);
                return { budgets, ...summarizeBudgets(budgets) };
            });
            syncDatabase().catch(console.error);
        },

        refreshSummary: async () => {
            const { currentMonth: m, currentYear: y, activeWalletFilter } = get();
            const summary = await fetchBudgetSummary(m, y, activeWalletFilter);
            set({
                totalBudget: summary.totalBudget,
                totalSpent: summary.totalSpent,
                categoriesOver: summary.categoriesOver,
            });
        },
    };
});
