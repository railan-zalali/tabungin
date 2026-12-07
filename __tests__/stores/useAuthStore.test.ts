import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system/legacy';

jest.mock('../../src/lib/supabase', () => ({
    isSupabaseConfigured: true,
    isSupabaseNetworkError: () => false,
    getSupabaseUnavailableMessage: (feature = 'Fitur online') => `${feature} tidak tersedia`,
    warnIfSupabaseUnavailable: jest.fn(),
    supabase: {
        auth: {
            getSession: jest.fn(),
            signInWithPassword: jest.fn(),
            signUp: jest.fn(),
            signOut: jest.fn(),
            updateUser: jest.fn(),
            resetPasswordForEmail: jest.fn(),
        },
        functions: { invoke: jest.fn() },
        from: jest.fn(() => ({
            select: jest.fn().mockReturnThis(),
            insert: jest.fn().mockResolvedValue({ data: null, error: null }),
            eq: jest.fn().mockReturnThis(),
            maybeSingle: jest.fn().mockResolvedValue({ data: { id: 'profile-1' }, error: null }),
        })),
        removeChannel: jest.fn(),
    },
}));

jest.mock('../../src/database/schema', () => ({
    clearAllData: jest.fn().mockResolvedValue(undefined),
    getInitializedDatabase: jest.fn(),
}));

jest.mock('../../src/database/sync', () => ({
    syncDatabase: jest.fn().mockResolvedValue(undefined),
    handleRealtimePayload: jest.fn().mockResolvedValue(false),
}));

import { supabase } from '../../src/lib/supabase';
import { clearAllData } from '../../src/database/schema';
import { BIOMETRIC_ENABLED_KEY, useAuthStore } from '../../src/store/useAuthStore';

const mockAuth = supabase.auth as unknown as {
    getSession: jest.Mock;
    signInWithPassword: jest.Mock;
    signUp: jest.Mock;
    signOut: jest.Mock;
    updateUser: jest.Mock;
    resetPasswordForEmail: jest.Mock;
};
const mockInvoke = supabase.functions.invoke as jest.Mock;
const mockClearAllData = clearAllData as jest.Mock;
import { deleteUserAccount } from '../../src/database/authQueries';
import { useTransactionStore } from '../../src/store/useTransactionStore';
import { useWalletStore } from '../../src/store/useWalletStore';
import { useBudgetStore } from '../../src/store/useBudgetStore';
import { useSavingStore } from '../../src/store/useSavingStore';
import { useDebtStore } from '../../src/store/useDebtStore';
import { useCategoryStore } from '../../src/store/useCategoryStore';
import { useNotificationStore } from '../../src/store/useNotificationStore';
import { useRecurringStore } from '../../src/store/useRecurringStore';
import { useOcrStore } from '../../src/store/useOcrStore';
import { useProfileStore } from '../../src/store/useProfileStore';

describe('useAuthStore & authQueries (Fase 0 Security P0)', () => {
    const secureMap = new Map<string, string>();

    beforeEach(async () => {
        jest.clearAllMocks();
        secureMap.clear();
        await AsyncStorage.clear();

        (SecureStore.getItemAsync as jest.Mock).mockImplementation(async (key: string) =>
            secureMap.has(key) ? secureMap.get(key)! : null,
        );
        (SecureStore.setItemAsync as jest.Mock).mockImplementation(
            async (key: string, value: string) => {
                secureMap.set(key, value);
            },
        );
        (SecureStore.deleteItemAsync as jest.Mock).mockImplementation(async (key: string) => {
            secureMap.delete(key);
        });

        mockAuth.getSession.mockResolvedValue({ data: { session: null } });
        mockAuth.signOut.mockResolvedValue({ error: null });
        mockInvoke.mockResolvedValue({ data: { deleted: true }, error: null });

        useAuthStore.setState({
            user: null,
            isLoggedIn: false,
            isLoading: true,
            authError: null,
            biometricEnabled: false,
        });
    });

    describe('biometric persistence across loadSession', () => {
        it('persists biometricEnabled in SecureStore and hydrates it on loadSession', async () => {
            await useAuthStore.getState().setBiometricEnabled(true);
            expect(SecureStore.setItemAsync).toHaveBeenCalledWith(BIOMETRIC_ENABLED_KEY, 'true');
            expect(useAuthStore.getState().biometricEnabled).toBe(true);

            // Simulasi cold start: reset state in-memory lalu panggil loadSession
            useAuthStore.setState({
                user: null,
                isLoggedIn: false,
                isLoading: true,
                biometricEnabled: false,
            });
            mockAuth.getSession.mockResolvedValue({
                data: {
                    session: {
                        user: {
                            id: 'user-1',
                            email: 'budi@example.com',
                            user_metadata: { name: 'Budi', avatar_color: '#1DB954' },
                        },
                    },
                },
            });

            await useAuthStore.getState().loadSession();

            const state = useAuthStore.getState();
            expect(state.isLoading).toBe(false);
            expect(state.isLoggedIn).toBe(true);
            expect(state.biometricEnabled).toBe(true);
            expect(state.user?.email).toBe('budi@example.com');
        });

        it('clears biometric flag from SecureStore when disabled', async () => {
            await useAuthStore.getState().setBiometricEnabled(true);
            await useAuthStore.getState().setBiometricEnabled(false);

            expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(BIOMETRIC_ENABLED_KEY);
            expect(useAuthStore.getState().biometricEnabled).toBe(false);
        });
    });

    describe('register email-confirmation handling', () => {
        it('does NOT log in user when signUp returns user without session (email unconfirmed)', async () => {
            mockAuth.signUp.mockResolvedValue({
                data: {
                    user: { id: 'u-pending', email: 'baru@example.com' },
                    session: null,
                },
                error: null,
            });

            const ok = await useAuthStore.getState().register('Baru', 'baru@example.com', 'rahasia123');

            expect(ok).toBe(false);
            expect(useAuthStore.getState().isLoggedIn).toBe(false);
            expect(useAuthStore.getState().user).toBeNull();
            expect(useAuthStore.getState().authError).toMatch(/konfirmasi/i);
        });

        it('logs in user only when signUp returns both user and session', async () => {
            mockAuth.signUp.mockResolvedValue({
                data: {
                    user: { id: 'u-ok', email: 'aktif@example.com' },
                    session: { access_token: 'jwt-token' },
                },
                error: null,
            });

            const ok = await useAuthStore.getState().register('Aktif', 'aktif@example.com', 'rahasia123');

            expect(ok).toBe(true);
            expect(useAuthStore.getState().isLoggedIn).toBe(true);
            expect(useAuthStore.getState().user?.id).toBe('u-ok');
        });
    });

    describe('updatePassword re-authentication', () => {
        it('rejects password update if re-authentication with oldPassword fails', async () => {
            useAuthStore.setState({
                user: { id: 'u1', name: 'Budi', email: 'budi@example.com', avatarColor: '#1DB954' },
                isLoggedIn: true,
            });
            mockAuth.signInWithPassword.mockResolvedValue({
                data: { user: null, session: null },
                error: { message: 'Invalid login credentials' },
            });

            const ok = await useAuthStore.getState().updatePassword('salah', 'baru123456');

            expect(ok).toBe(false);
            expect(mockAuth.signInWithPassword).toHaveBeenCalledWith({
                email: 'budi@example.com',
                password: 'salah',
            });
            expect(mockAuth.updateUser).not.toHaveBeenCalled();
            expect(useAuthStore.getState().authError).toMatch(/kata sandi lama/i);
        });

        it('updates password only after oldPassword re-authentication succeeds', async () => {
            useAuthStore.setState({
                user: { id: 'u1', name: 'Budi', email: 'budi@example.com', avatarColor: '#1DB954' },
                isLoggedIn: true,
            });
            mockAuth.signInWithPassword.mockResolvedValue({
                data: { user: { id: 'u1' }, session: { access_token: 'tok' } },
                error: null,
            });
            mockAuth.updateUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });

            const ok = await useAuthStore.getState().updatePassword('lama123', 'baru123456');

            expect(ok).toBe(true);
            expect(mockAuth.updateUser).toHaveBeenCalledWith({ password: 'baru123456' });
        });
    });

    describe('logout sanitization', () => {
        it('stops realtime, clears SQLite/AsyncStorage/SecureStore/receipts, and resets domain stores', async () => {
            const txStopSpy = jest.spyOn(useTransactionStore.getState(), 'stopRealtime');
            const walletStopSpy = jest.spyOn(useWalletStore.getState(), 'stopRealtime');

            // Isi state kotor & cache untuk mensimulasikan sesi user A
            useAuthStore.setState({
                user: { id: 'u1', name: 'User A', email: 'a@example.com', avatarColor: '#1DB954' },
                isLoggedIn: true,
                biometricEnabled: true,
            });
            secureMap.set(BIOMETRIC_ENABLED_KEY, 'true');

            await AsyncStorage.setItem('tabungin_last_sync_time', '1700000000000');
            await AsyncStorage.setItem('tabungin_last_sync_u1_transactions', '1700000000100');
            await AsyncStorage.setItem('tabungin_sync_cursor_wallets', '1700000000200');
            await AsyncStorage.setItem('profile-storage', '{"state":{"activeProfileId":"p1"}}');

            useTransactionStore.setState({
                transactions: [{ id: 'tx1' } as never],
                recentTransactions: [{ id: 'tx1' } as never],
                totalIncome: 500000,
                totalExpense: 200000,
                currentBalance: 300000,
            });
            useWalletStore.setState({ wallets: [{ id: 'w1' } as never], totalBalance: 300000 });
            useBudgetStore.setState({ budgets: [{ id: 'b1' } as never], totalBudget: 1000000 });
            useSavingStore.setState({ goals: [{ id: 'g1' } as never], activeGoals: [{ id: 'g1' } as never] });
            useDebtStore.setState({ debts: [{ id: 'd1' } as never], activeDebts: [{ id: 'd1' } as never] });
            useCategoryStore.setState({ categories: [{ id: 'c1' } as never] });
            useNotificationStore.setState({ notifications: [{ id: 'n1' } as never], unreadCount: 3 });
            useRecurringStore.setState({ recurringTransactions: [{ id: 'r1' } as never] });
            useOcrStore.setState({ receiptId: 'rc1', status: 'review', imageUri: 'file:///receipts/rc1.jpg' });
            useProfileStore.setState({ profiles: [{ id: 'p1' } as never], activeProfileId: 'p1' });

            await useAuthStore.getState().logout();

            expect(txStopSpy).toHaveBeenCalledTimes(1);
            expect(walletStopSpy).toHaveBeenCalledTimes(1);
            expect(mockAuth.signOut).toHaveBeenCalledTimes(1);
            expect(mockClearAllData).toHaveBeenCalledTimes(1);

            // AsyncStorage cursors & profile cache terhapus
            expect(await AsyncStorage.getItem('tabungin_last_sync_time')).toBeNull();
            expect(await AsyncStorage.getItem('tabungin_last_sync_u1_transactions')).toBeNull();
            expect(await AsyncStorage.getItem('tabungin_sync_cursor_wallets')).toBeNull();
            expect(await AsyncStorage.getItem('profile-storage')).toBeNull();

            // Biometric flag terhapus di SecureStore
            expect(secureMap.has(BIOMETRIC_ENABLED_KEY)).toBe(false);

            // Folder struk lokal dihapus best-effort
            expect(FileSystem.deleteAsync).toHaveBeenCalledWith(
                'file:///mock-documents/receipts/',
                { idempotent: true },
            );

            // Seluruh Zustand store bersih
            expect(useAuthStore.getState().user).toBeNull();
            expect(useAuthStore.getState().isLoggedIn).toBe(false);
            expect(useAuthStore.getState().biometricEnabled).toBe(false);
            expect(useTransactionStore.getState().transactions).toEqual([]);
            expect(useTransactionStore.getState().currentBalance).toBe(0);
            expect(useWalletStore.getState().wallets).toEqual([]);
            expect(useBudgetStore.getState().budgets).toEqual([]);
            expect(useSavingStore.getState().goals).toEqual([]);
            expect(useDebtStore.getState().debts).toEqual([]);
            expect(useCategoryStore.getState().categories).toEqual([]);
            expect(useNotificationStore.getState().notifications).toEqual([]);
            expect(useNotificationStore.getState().unreadCount).toBe(0);
            expect(useRecurringStore.getState().recurringTransactions).toEqual([]);
            expect(useOcrStore.getState().receiptId).toBeNull();
            expect(useOcrStore.getState().status).toBe('idle');
            expect(useProfileStore.getState().activeProfileId).toBeNull();
        });
    });

    describe('deleteUserAccount Edge Function invocation', () => {
        it('invokes delete-account Edge Function and cleans local data on success', async () => {
            await deleteUserAccount();

            expect(mockInvoke).toHaveBeenCalledWith('delete-account');
            expect(mockClearAllData).toHaveBeenCalledTimes(1);
            expect(mockAuth.signOut).toHaveBeenCalledTimes(1);
        });

        it('propagates error and preserves local data when Edge Function fails (e.g. offline)', async () => {
            mockInvoke.mockResolvedValue({
                data: null,
                error: { message: 'Failed to send a request to the Edge Function' },
            });

            await expect(deleteUserAccount()).rejects.toThrow(/Edge Function/);
            expect(mockClearAllData).not.toHaveBeenCalled();
            expect(mockAuth.signOut).not.toHaveBeenCalled();
        });
    });

    describe('secureSupabaseStorage chunking & AsyncStorage migration', () => {
        it('chunks values larger than 2048 bytes and migrates legacy AsyncStorage entries', async () => {
            const { secureSupabaseStorage } = jest.requireActual(
                '../../src/lib/supabase',
            ) as typeof import('../../src/lib/supabase');

            const largeSession = JSON.stringify({
                access_token: 'a'.repeat(1800),
                refresh_token: 'b'.repeat(1800),
            });
            expect(largeSession.length).toBeGreaterThan(2048);

            await secureSupabaseStorage.setItem('sb-test-auth-token', largeSession);
            expect(secureMap.get('sb-test-auth-token__chunks')).toBe('3');
            expect(await secureSupabaseStorage.getItem('sb-test-auth-token')).toBe(largeSession);

            // Hapus dari SecureStore, lalu uji migrasi satu kali dari AsyncStorage
            await secureSupabaseStorage.removeItem('sb-test-auth-token');
            expect(await secureSupabaseStorage.getItem('sb-test-auth-token')).toBeNull();

            await AsyncStorage.setItem('sb-legacy-token', '{"access_token":"legacy"}');
            const migrated = await secureSupabaseStorage.getItem('sb-legacy-token');
            expect(migrated).toBe('{"access_token":"legacy"}');
            expect(await AsyncStorage.getItem('sb-legacy-token')).toBeNull();
            expect(secureMap.get('sb-legacy-token')).toBe('{"access_token":"legacy"}');
        });
    });
});
