import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import * as FileSystem from 'expo-file-system/legacy';
import { v4 as uuidv4 } from 'uuid';
import {
    getSupabaseUnavailableMessage,
    isSupabaseConfigured,
    isSupabaseNetworkError,
    supabase,
    warnIfSupabaseUnavailable,
} from '../lib/supabase';
import { clearAllData } from '../database/schema';
import { deleteUserAccount } from '../database/authQueries';
import { syncDatabase } from '../database/sync';

export const BIOMETRIC_ENABLED_KEY = 'tabungin_biometric_enabled';
const STATIC_LOGOUT_STORAGE_KEYS = ['tabungin_last_sync_time', 'profile-storage'];
const SYNC_CURSOR_KEY_PATTERN = /^tabungin_(?:last_sync|sync_cursor)/i;

async function ensureProfileExists(userId: string, name: string, _email: string): Promise<void> {
    try {
        const { data: existing, error: existingError } = await supabase
            .from('profiles')
            .select('id')
            .eq('user_id', userId)
            .maybeSingle();

        if (existingError) {
            console.error('[Auth] Failed to fetch profile:', existingError);
            return;
        }

        if (!existing) {
            const timestamp = Date.now();
            await supabase.from('profiles').insert({
                id: uuidv4(),
                user_id: userId,
                name,
                created_at: timestamp,
                updated_at: timestamp,
            });
            console.log('[Auth] Profile created for user:', userId);
        }
    } catch (error) {
        console.error('[Auth] Failed to ensure profile exists:', error);
    }
}

async function readBiometricEnabled(): Promise<boolean> {
    try {
        return (await SecureStore.getItemAsync(BIOMETRIC_ENABLED_KEY)) === 'true';
    } catch {
        return false;
    }
}

async function writeBiometricEnabled(enabled: boolean): Promise<void> {
    try {
        if (enabled) {
            await SecureStore.setItemAsync(BIOMETRIC_ENABLED_KEY, 'true');
        } else {
            await SecureStore.deleteItemAsync(BIOMETRIC_ENABLED_KEY);
        }
    } catch (error) {
        console.warn('[Auth] Gagal menyimpan preferensi biometrik di SecureStore:', error);
    }
}

function resetDomainStores(): void {
    // Lazy require memutus circular dependency antar store saat module load,
    // tetap statis bagi Metro bundler.
    const { useTransactionStore } = require('./useTransactionStore') as typeof import('./useTransactionStore');
    const { useWalletStore } = require('./useWalletStore') as typeof import('./useWalletStore');
    const { useBudgetStore } = require('./useBudgetStore') as typeof import('./useBudgetStore');
    const { useSavingStore } = require('./useSavingStore') as typeof import('./useSavingStore');
    const { useDebtStore } = require('./useDebtStore') as typeof import('./useDebtStore');
    const { useCategoryStore } = require('./useCategoryStore') as typeof import('./useCategoryStore');
    const { useNotificationStore } = require('./useNotificationStore') as typeof import('./useNotificationStore');
    const { useRecurringStore } = require('./useRecurringStore') as typeof import('./useRecurringStore');
    const { useOcrStore } = require('./useOcrStore') as typeof import('./useOcrStore');
    const { useProfileStore } = require('./useProfileStore') as typeof import('./useProfileStore');

    useTransactionStore.getState().stopRealtime();
    useWalletStore.getState().stopRealtime();

    useTransactionStore.setState({
        transactions: [],
        recentTransactions: [],
        isLoading: false,
        isLoadingMore: false,
        hasMoreTransactions: false,
        listTotals: { count: 0, totalIncome: 0, totalExpense: 0 },
        filter: { type: 'all', period: 'month' },
        totalIncome: 0,
        totalExpense: 0,
        currentBalance: 0,
        streak: { current: 0, best: 0, loggedToday: false },
        realtimeChannel: null,
    });

    useWalletStore.setState({
        wallets: [],
        totalBalance: 0,
        isLoading: false,
        error: null,
        realtimeChannel: null,
    });

    const now = new Date();
    useBudgetStore.setState({
        budgets: [],
        isLoading: false,
        currentMonth: now.getMonth() + 1,
        currentYear: now.getFullYear(),
        totalBudget: 0,
        totalSpent: 0,
        categoriesOver: 0,
    });

    useSavingStore.setState({
        goals: [],
        activeGoals: [],
        completedGoals: [],
        currentGoal: null,
        currentLogs: [],
        sharingMembers: [],
        sharingActivity: [],
        isLoading: false,
        justCompletedGoalId: null,
    });

    useDebtStore.setState({
        debts: [],
        activeDebts: [],
        paidDebts: [],
        currentDebt: null,
        currentPayments: [],
        summary: null,
        isLoading: false,
    });

    useCategoryStore.setState({
        categories: [],
        incomeCategories: [],
        expenseCategories: [],
        isLoading: false,
    });

    useNotificationStore.setState({
        notifications: [],
        unreadCount: 0,
        isLoading: false,
    });

    useRecurringStore.setState({
        recurringTransactions: [],
        isLoading: false,
    });

    useOcrStore.getState().reset();
    useOcrStore.setState({ errorKind: null });

    useProfileStore.setState({
        profiles: [],
        activeProfileId: null,
        isLoading: false,
        isSwitchingProfile: false,
    });
}

async function clearLocalCachesAndFiles(): Promise<void> {
    // 1. Bersihkan kursor sync & cache sesi di AsyncStorage (termasuk kursor per-tabel).
    const keysToRemove = new Set<string>(STATIC_LOGOUT_STORAGE_KEYS);
    try {
        if (typeof AsyncStorage.getAllKeys === 'function') {
            const allKeys = await AsyncStorage.getAllKeys();
            for (const key of allKeys) {
                if (SYNC_CURSOR_KEY_PATTERN.test(key)) {
                    keysToRemove.add(key);
                }
            }
        }
    } catch (error) {
        console.warn('[Auth] Gagal membaca daftar key AsyncStorage:', error);
    }

    const removalList = [...keysToRemove];
    try {
        if (typeof AsyncStorage.multiRemove === 'function') {
            await AsyncStorage.multiRemove(removalList);
        } else {
            await Promise.all(removalList.map((k) => AsyncStorage.removeItem(k)));
        }
    } catch (error) {
        console.warn('[Auth] Gagal membersihkan AsyncStorage saat logout:', error);
    }

    // 2. Hapus flag biometrik di SecureStore.
    await writeBiometricEnabled(false);

    // 3. Hapus file gambar struk lokal (best-effort).
    try {
        if (FileSystem.documentDirectory) {
            await FileSystem.deleteAsync(`${FileSystem.documentDirectory}receipts/`, {
                idempotent: true,
            });
        }
    } catch (error) {
        console.warn('[Auth] Gagal membersihkan folder struk lokal:', error);
    }
}

export interface AuthUser {
    id: string;
    name: string;
    email: string;
    avatarColor: string;
}

interface AuthState {
    user: AuthUser | null;
    isLoggedIn: boolean;
    isLoading: boolean;
    authError: string | null;
    biometricEnabled: boolean;

    login: (email: string, password: string) => Promise<boolean>;
    register: (
        name: string,
        email: string,
        password: string,
        preferences?: { color: string },
    ) => Promise<boolean>;
    logout: () => Promise<void>;
    updateProfile: (data: Partial<Pick<AuthUser, 'name' | 'avatarColor'>>) => Promise<void>;
    updatePassword: (oldPassword: string, newPassword: string) => Promise<boolean>;
    deleteAccount: () => Promise<void>;
    sendResetPassword: (email: string) => Promise<{ success: boolean; error?: string }>;
    loadSession: () => Promise<void>;
    clearError: () => void;
    setBiometricEnabled: (enabled: boolean) => Promise<void>;
    authenticateWithBiometric: () => Promise<boolean>;
}

function mapSessionUser(sessionUser: any): AuthUser {
    return {
        id: sessionUser.id,
        name: sessionUser.user_metadata?.name || 'Pengguna',
        email: sessionUser.email || '',
        avatarColor: sessionUser.user_metadata?.avatar_color || '#1DB954',
    };
}

export const useAuthStore = create<AuthState>((set, get) => ({
    user: null,
    isLoggedIn: false,
    isLoading: true,
    authError: null,
    biometricEnabled: false,

    loadSession: async () => {
        const biometricEnabled = await readBiometricEnabled();

        if (!isSupabaseConfigured) {
            warnIfSupabaseUnavailable('auth.loadSession');
            set({
                user: null,
                isLoggedIn: false,
                isLoading: false,
                authError: null,
                biometricEnabled,
            });
            return;
        }

        try {
            const { data: { session } } = await supabase.auth.getSession();

            if (session?.user) {
                set({
                    user: mapSessionUser(session.user),
                    isLoggedIn: true,
                    biometricEnabled,
                });
            } else {
                set({
                    user: null,
                    isLoggedIn: false,
                    biometricEnabled,
                });
            }
        } catch (error) {
            if (isSupabaseNetworkError(error)) {
                console.warn('[Auth] Tidak bisa memuat sesi dari jaringan saat ini:', error);
            } else {
                console.error('Gagal memuat sesi:', error);
            }
            set({ biometricEnabled });
        } finally {
            set({ isLoading: false });
        }
    },

    login: async (email: string, password: string) => {
        set({ authError: null });

        if (!isSupabaseConfigured) {
            const message = getSupabaseUnavailableMessage('Login');
            warnIfSupabaseUnavailable('auth.login');
            set({ authError: message });
            return false;
        }

        try {
            const { data, error } = await supabase.auth.signInWithPassword({
                email,
                password,
            });

            if (error) {
                set({ authError: error.message });
                return false;
            }

            if (data.user) {
                set({
                    user: mapSessionUser(data.user),
                    isLoggedIn: true,
                });

                setTimeout(() => syncDatabase(), 500);
                return true;
            }

            return false;
        } catch (error) {
            console.error('Login gagal:', error);
            set({
                authError: isSupabaseNetworkError(error)
                    ? 'Tidak bisa terhubung ke server. Periksa koneksi internet atau konfigurasi Supabase.'
                    : 'Terjadi kesalahan saat login.',
            });
            return false;
        }
    },

    register: async (name: string, email: string, password: string, preferences?: { color: string }) => {
        set({ authError: null });
        const avatarColor = preferences?.color || '#1DB954';

        if (!isSupabaseConfigured) {
            const message = getSupabaseUnavailableMessage('Pendaftaran akun');
            warnIfSupabaseUnavailable('auth.register');
            set({ authError: message });
            return false;
        }

        try {
            const { data, error } = await supabase.auth.signUp({
                email,
                password,
                options: {
                    data: {
                        name,
                        avatar_color: avatarColor,
                    },
                },
            });

            if (error) {
                set({ authError: error.message });
                return false;
            }

            // Cek konfirmasi email SEBELUM menganggap user sudah login:
            // tanpa session JWT, user belum boleh masuk ke layar utama.
            if (data.user && !data.session) {
                set({ authError: 'Silakan cek email untuk konfirmasi sebelum login.' });
                return false;
            }

            if (data.user && data.session) {
                await ensureProfileExists(data.user.id, name, email);

                set({
                    user: {
                        id: data.user.id,
                        name,
                        email,
                        avatarColor,
                    },
                    isLoggedIn: true,
                });
                return true;
            }

            return false;
        } catch (error) {
            console.error('Register gagal:', error);
            set({
                authError: isSupabaseNetworkError(error)
                    ? 'Tidak bisa terhubung ke server. Periksa koneksi internet atau konfigurasi Supabase.'
                    : 'Terjadi kesalahan saat mendaftar.',
            });
            return false;
        }
    },

    logout: async () => {
        // Hentikan realtime & reset store terlebih dulu supaya listener tidak
        // menulis ulang data saat DB & cache dibersihkan.
        resetDomainStores();

        if (isSupabaseConfigured) {
            try {
                await supabase.auth.signOut();
            } catch (error) {
                console.warn('[Auth] Sign out remote gagal, melanjutkan pembersihan lokal:', error);
            }
        }

        await clearAllData();
        await clearLocalCachesAndFiles();
        set({ user: null, isLoggedIn: false, authError: null, biometricEnabled: false });
    },

    updateProfile: async (data) => {
        const current = get().user;
        if (!current) return;

        set({ user: { ...current, ...data } });

        if (!isSupabaseConfigured) {
            warnIfSupabaseUnavailable('auth.updateProfile');
            return;
        }

        await supabase.auth.updateUser({
            data: {
                name: data.name,
                avatar_color: data.avatarColor,
            },
        });
    },

    updatePassword: async (oldPassword: string, newPassword: string) => {
        if (!isSupabaseConfigured) {
            warnIfSupabaseUnavailable('auth.updatePassword');
            return false;
        }

        const email = get().user?.email;
        if (!email || !oldPassword || !newPassword) {
            set({ authError: 'Kata sandi lama dan kata sandi baru wajib diisi.' });
            return false;
        }

        try {
            const { error: reauthError } = await supabase.auth.signInWithPassword({
                email,
                password: oldPassword,
            });
            if (reauthError) {
                set({ authError: 'Kata sandi lama tidak sesuai.' });
                return false;
            }

            const { error } = await supabase.auth.updateUser({
                password: newPassword,
            });
            if (error) {
                set({ authError: error.message });
                return false;
            }
            set({ authError: null });
            return true;
        } catch {
            set({ authError: 'Terjadi kesalahan saat memperbarui kata sandi.' });
            return false;
        }
    },

    // Hapus akun + data cloud + data lokal. Screen tidak boleh memanggil
    // authQueries langsung (SYSTEM_ANALYSIS §5.2) supaya semua efek samping
    // auth terpusat di store dan bisa diuji.
    deleteAccount: async () => {
        await deleteUserAccount();
        resetDomainStores();
        await clearLocalCachesAndFiles();
        set({ user: null, isLoggedIn: false, authError: null, biometricEnabled: false });
    },

    sendResetPassword: async (email: string) => {
        if (!isSupabaseConfigured) {
            const message = getSupabaseUnavailableMessage('Reset password');
            warnIfSupabaseUnavailable('auth.sendResetPassword');
            return { success: false, error: message };
        }

        try {
            const { error } = await supabase.auth.resetPasswordForEmail(email, {
                redirectTo: 'tabungin://reset-password',
            });

            if (error) {
                return { success: false, error: error.message };
            }

            return { success: true };
        } catch (error: any) {
            return {
                success: false,
                error: isSupabaseNetworkError(error)
                    ? 'Tidak bisa terhubung ke server. Periksa koneksi internet atau konfigurasi Supabase.'
                    : error.message || 'Terjadi kesalahan.',
            };
        }
    },

    clearError: () => set({ authError: null }),

    setBiometricEnabled: async (enabled: boolean) => {
        set({ biometricEnabled: enabled });
        await writeBiometricEnabled(enabled);
    },

    authenticateWithBiometric: async () => {
        try {
            const hasHardware = await LocalAuthentication.hasHardwareAsync();
            if (!hasHardware) return false;

            const enrolled = await LocalAuthentication.isEnrolledAsync();
            if (!enrolled) return false;

            const result = await LocalAuthentication.authenticateAsync({
                promptMessage: 'Masuk ke Tabungin',
                fallbackLabel: 'Gunakan kata sandi',
                cancelLabel: 'Batal',
            });
            return result.success;
        } catch {
            return false;
        }
    },
}));
