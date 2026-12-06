// Zustand store untuk manajemen state transaksi
import { create } from 'zustand';
import type { Transaction, TransactionFilter, CategorySummary, MonthlySummary } from '../types/transaction';
import {
    fetchTransactions,
    fetchTransactionsTotals,
    fetchTransactionById,
    fetchRecentTransactions,
    fetchTransactionDates,
    insertTransaction,
    updateTransaction,
    deleteTransaction,
    fetchMonthlySummary,
    fetchCategorySummary,
    fetchMonthlyData,
} from '../database/transactionQueries';
import type { TransactionTotals } from '../database/transactionQueries';
import { fetchReceiptByTransactionId, deleteReceipt } from '../database/receiptQueries';
import { deleteReceiptImage } from '../services/receiptStorageService';
import { calculateStreak, type StreakResult } from '../utils/streakCalculator';
import { useWalletStore } from './useWalletStore';
import { useProfileStore } from './useProfileStore';
import { useAuthStore } from './useAuthStore';
import { supabase } from '../lib/supabase';
import { handleRealtimePayload, syncDatabase } from '../database/sync';
import { RealtimeChannel } from '@supabase/supabase-js';

/**
 * Ukuran satu halaman transaksi (§6.4). List dijaga tetap ringan dengan
 * memuat bertahap, bukan menarik seluruh riwayat sekaligus.
 */
export const TRANSACTION_PAGE_SIZE = 500;

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

interface TransactionState {
    transactions: Transaction[];
    recentTransactions: Transaction[];
    /** Transaksi 90 hari terakhir untuk grafik arus kas Beranda (7H/30H/90H). */
    cashflowTransactions: Transaction[];
    syncStatus: SyncStatus;
    lastSyncedAt: number | null;
    isLoading: boolean;
    isLoadingMore: boolean;
    hasMoreTransactions: boolean;
    /** Ringkasan daftar (dihitung SQL), tidak terpengaruh paginasi. */
    listTotals: TransactionTotals;
    filter: TransactionFilter;
    totalIncome: number;
    totalExpense: number;
    currentBalance: number;
    /** Streak pencatatan harian (Konsep C §C.1.6). */
    streak: StreakResult;

    // Actions
    loadTransactions: (filter?: TransactionFilter) => Promise<void>;
    loadMoreTransactions: () => Promise<void>;
    loadRecent: () => Promise<void>;
    loadCashflowTransactions: () => Promise<void>;
    loadStreak: () => Promise<void>;
    triggerSync: () => Promise<void>;
    addTransaction: (data: Omit<Transaction, 'id' | 'created_at'> & { wallet_id?: string }) => Promise<Transaction>;
    editTransaction: (id: string, data: Partial<Omit<Transaction, 'id' | 'created_at'>>) => Promise<void>;
    removeTransaction: (id: string) => Promise<void>;
    setFilter: (filter: TransactionFilter) => void;
    refreshSummary: () => Promise<void>;
    getCategorySummary: (type: 'expense' | 'income', start: number, end: number) => Promise<CategorySummary[]>;
    getMonthlyData: () => Promise<MonthlySummary[]>;
    getTransactionById: (id: string) => Promise<Transaction | null>;
    
    // Realtime
    realtimeChannel: RealtimeChannel | null;
    initRealtime: () => void;
    stopRealtime: () => void;
}

export const useTransactionStore = create<TransactionState>((set, get) => ({
    transactions: [],
    recentTransactions: [],
    cashflowTransactions: [],
    syncStatus: 'idle',
    lastSyncedAt: null,
    isLoading: false,
    isLoadingMore: false,
    hasMoreTransactions: false,
    listTotals: { count: 0, totalIncome: 0, totalExpense: 0 },
    filter: { type: 'all', period: 'month' },
    totalIncome: 0,
    totalExpense: 0,
    currentBalance: 0,
    streak: { current: 0, best: 0, loggedToday: false },

    loadTransactions: async (filter?: TransactionFilter) => {
        set({ isLoading: true });
        try {
            const profileId = useProfileStore.getState().activeProfileId;
            const userEmail = useAuthStore.getState().user?.email;
            const f = { ...filter ?? get().filter, profile_id: profileId || undefined, userEmail: userEmail || undefined };
            const [data, totals] = await Promise.all([
                fetchTransactions({ ...f, limit: TRANSACTION_PAGE_SIZE }),
                fetchTransactionsTotals(f),
            ]);
            set({
                transactions: data,
                filter: f,
                listTotals: totals,
                hasMoreTransactions: data.length === TRANSACTION_PAGE_SIZE,
            });
        } finally {
            set({ isLoading: false });
        }
    },

    loadMoreTransactions: async () => {
        const { isLoading, isLoadingMore, hasMoreTransactions, filter, transactions } = get();
        if (!hasMoreTransactions || isLoading || isLoadingMore) return;

        set({ isLoadingMore: true });
        try {
            const data = await fetchTransactions({
                ...filter,
                limit: TRANSACTION_PAGE_SIZE,
                offset: transactions.length,
            });
            set((state) => ({
                transactions: [...state.transactions, ...data],
                hasMoreTransactions: data.length === TRANSACTION_PAGE_SIZE,
            }));
        } finally {
            set({ isLoadingMore: false });
        }
    },

    loadRecent: async () => {
        const profileId = useProfileStore.getState().activeProfileId;
        const userEmail = useAuthStore.getState().user?.email;
        const data = await fetchRecentTransactions(5, profileId || undefined, userEmail || undefined);
        set({ recentTransactions: data });
    },

    loadCashflowTransactions: async () => {
        const profileId = useProfileStore.getState().activeProfileId;
        const userEmail = useAuthStore.getState().user?.email;
        const ninetyDaysAgo = Date.now() - 90 * 24 * 60 * 60 * 1000;
        const data = await fetchTransactions({
            type: 'all',
            period: 'custom',
            startDate: ninetyDaysAgo,
            endDate: Date.now(),
            limit: 1000,
            profile_id: profileId || undefined,
            userEmail: userEmail || undefined,
        });
        set({ cashflowTransactions: data });
    },

    triggerSync: async () => {
        set({ syncStatus: 'syncing' });
        try {
            await syncDatabase();
            set({ syncStatus: 'synced', lastSyncedAt: Date.now() });
        } catch (error) {
            console.error('[Sync] gagal:', error);
            set({ syncStatus: 'error' });
        }
    },

    loadStreak: async () => {
        const profileId = useProfileStore.getState().activeProfileId;
        const userEmail = useAuthStore.getState().user?.email;
        const dates = await fetchTransactionDates(profileId || undefined, userEmail || undefined);
        set({ streak: calculateStreak(dates) });
    },

    addTransaction: async (data) => {
        const transaction = await insertTransaction(data);
        await Promise.all([
            get().loadTransactions(),
            get().loadRecent(),
            get().loadCashflowTransactions(),
            get().refreshSummary(),
            get().loadStreak(),
            useWalletStore.getState().loadWallets(),
        ]);
        void get().triggerSync();
        return transaction;
    },

    editTransaction: async (id, data) => {
        await updateTransaction(id, data);
        await Promise.all([
            get().loadTransactions(),
            get().loadRecent(),
            get().loadCashflowTransactions(),
            get().refreshSummary(),
            get().loadStreak(),
            useWalletStore.getState().loadWallets(),
        ]);
        void get().triggerSync();
    },

    removeTransaction: async (id) => {
        await deleteTransaction(id);
        // T5 (CMD-2 undo): transaksi yang dihapus tidak boleh meninggalkan
        // receipt yatim — baris receipt terpaut dihancurkan bersama gambar
        // berkasnya. Kegagalan pembersihan tidak membatalkan penghapusan.
        try {
            const receipt = await fetchReceiptByTransactionId(id);
            if (receipt) {
                if (receipt.image_uri) {
                    await deleteReceiptImage(receipt.image_uri).catch(() => undefined);
                }
                await deleteReceipt(receipt.id);
            }
        } catch (error) {
            if (__DEV__) console.warn('[useTransactionStore] pembersihan receipt gagal:', error);
        }
        set((state) => ({
            transactions: state.transactions.filter((t) => t.id !== id),
            recentTransactions: state.recentTransactions.filter((t) => t.id !== id),
            cashflowTransactions: state.cashflowTransactions.filter((t) => t.id !== id),
        }));
        await Promise.all([
            get().loadTransactions(),
            get().refreshSummary(),
            get().loadStreak(),
            useWalletStore.getState().loadWallets(),
        ]);
        void get().triggerSync();
    },

    setFilter: (filter) => {
        set({ filter });
        get().loadTransactions(filter);
    },

    refreshSummary: async () => {
        const profileId = useProfileStore.getState().activeProfileId;
        const userEmail = useAuthStore.getState().user?.email;
        const summary = await fetchMonthlySummary(profileId || undefined, userEmail || undefined);
        set({
            totalIncome: summary.totalIncome,
            totalExpense: summary.totalExpense,
            currentBalance: summary.totalIncome - summary.totalExpense,
        });
    },

    getCategorySummary: (type, start, end) => {
        const profileId = useProfileStore.getState().activeProfileId;
        const userEmail = useAuthStore.getState().user?.email;
        return fetchCategorySummary(type, start, end, profileId || undefined, userEmail || undefined);
    },

    getMonthlyData: () => {
        const profileId = useProfileStore.getState().activeProfileId;
        const userEmail = useAuthStore.getState().user?.email;
        return fetchMonthlyData(profileId || undefined, userEmail || undefined);
    },

    getTransactionById: (id) => {
        const profileId = useProfileStore.getState().activeProfileId;
        const userEmail = useAuthStore.getState().user?.email;
        return fetchTransactionById(id, profileId || undefined, userEmail || undefined);
    },

    realtimeChannel: null,
    initRealtime: () => {
        const channel = get().realtimeChannel;
        if (channel) return;

        console.log('[Realtime] Initializing transactions channel...');
        const newChannel = supabase
            .channel('public:transactions')
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'transactions' },
                async (payload) => {
                    const changed = await handleRealtimePayload('transactions', payload);
                    if (changed) {
                        get().loadTransactions();
                        get().loadRecent();
                        get().loadCashflowTransactions();
                        get().loadStreak();
                        get().refreshSummary();
                        useWalletStore.getState().loadWallets();
                    }
                }
            )
            .subscribe((status) => {
                if (status === 'SUBSCRIBED') {
                    console.log('[Realtime] Connected to transactions channel');
                }
            });

        set({ realtimeChannel: newChannel });
    },
    stopRealtime: () => {
        const channel = get().realtimeChannel;
        if (channel) {
            supabase.removeChannel(channel);
            set({ realtimeChannel: null });
            console.log('[Realtime] Disconnected transactions channel');
        }
    }
}));
