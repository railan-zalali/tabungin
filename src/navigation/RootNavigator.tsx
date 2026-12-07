// Root navigator — menentukan apakah onboarding / auth / main
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    View,
    Text,
    ActivityIndicator,
    StyleSheet,
    TouchableOpacity,
    AppState,
    Alert,
    type AppStateStatus,
} from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuthStore } from '../store/useAuthStore';
import { useProfileStore } from '../store/useProfileStore';
import { useTheme } from '../store/useThemeStore';
import { useRecurringAutoGenerator } from '../hooks/useRecurringAutoGenerator';
import { usePushNotifications } from '../hooks/usePushNotifications';
import { fetchDebts } from '../database/debtQueries';
import { rescheduleAllDebtReminders } from '../utils/notificationService';
import type { RootStackParamList } from '../types/navigation';

import { OnboardingScreen } from '../screens/auth/OnboardingScreen';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { RegisterScreen } from '../screens/auth/RegisterScreen';
import { ForgotPasswordScreen } from '../screens/auth/ForgotPasswordScreen';
import { TabNavigator } from './TabNavigator';
import { WalletStackNavigator } from './WalletStackNavigator';
import { SettingsStackNavigator } from './SettingsStackNavigator';
import { InsightDetailScreen } from '../screens/insight/InsightDetailScreen';
import { withScreenErrorBoundary } from '../components/common/AppErrorBoundary';

const Stack = createNativeStackNavigator<RootStackParamList>();

// Bungkus leaf screen; container navigator dibungkus juga agar crash
// di dalam satu stack tidak membawa seluruh navigator.
const Screen = {
    Onboarding: withScreenErrorBoundary(OnboardingScreen),
    Login: withScreenErrorBoundary(LoginScreen),
    Register: withScreenErrorBoundary(RegisterScreen),
    ForgotPassword: withScreenErrorBoundary(ForgotPasswordScreen),
    Main: TabNavigator,
    InsightDetail: withScreenErrorBoundary(InsightDetailScreen),
    // PRD §7.1: dipindah dari dock tab ke root stack, tetap satu instans saja
    // (NAV-6) supaya tidak ada route ganda untuk layar dompet.
    Wallets: WalletStackNavigator,
    Settings: SettingsStackNavigator,
};

export function RootNavigator() {
    const { isLoggedIn, loadSession, isLoading, biometricEnabled, authenticateWithBiometric, logout } = useAuthStore();
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);

    // Menjalankan auto-generator jika user login
    useRecurringAutoGenerator();

    // Mendaftarkan push token jika user login
    usePushNotifications();

    // DB-1: jadwalkan ulang pengingat jatuh tempo saat aplikasi dibuka.
    // Pengingat lokal bisa hilang (reinstall / update / ganti perangkat) dan
    // utang hasil sync dari perangkat lain tidak pernah dijadwalkan di sini.
    // Fungsi tersebut sendiri keluar tanpa prompt bila izin belum diberikan.
    useEffect(() => {
        if (!isLoggedIn) return;
        let cancelled = false;

        (async () => {
            try {
                const profileId = useProfileStore.getState().activeProfileId;
                const debts = await fetchDebts(profileId || undefined, 'all');
                if (!cancelled) await rescheduleAllDebtReminders(debts);
            } catch (error) {
                console.warn('[Notifikasi] Gagal menjadwalkan ulang reminder utang:', error);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [isLoggedIn]);

    const [isUnlocked, setIsUnlocked] = useState(false);
    const [isAuthenticating, setIsAuthenticating] = useState(false);
    // Ref agar listener AppState tidak perlu subscribe ulang setiap state
    // berubah, tidak mengunci di tengah prompt biometrik, dan hanya memicu
    // auto-prompt 1× per siklus kunci (mencegah infinite loop saat gagal/batal).
    const isAuthenticatingRef = useRef(false);
    const hasPromptedForLockRef = useRef(false);
    const isUnlockedRef = useRef(isUnlocked);
    isUnlockedRef.current = isUnlocked;

    const triggerBiometricUnlock = useCallback(async () => {
        if (isAuthenticatingRef.current) return;
        isAuthenticatingRef.current = true;
        setIsAuthenticating(true);
        try {
            const success = await authenticateWithBiometric();
            if (success) {
                setIsUnlocked(true);
            }
        } finally {
            isAuthenticatingRef.current = false;
            setIsAuthenticating(false);
        }
    }, [authenticateWithBiometric]);

    useEffect(() => {
        loadSession();
    }, [loadSession]);

    // Kunci ulang saat app tidak lagi aktif (background / app switcher /
    // Control Center). Reset flag prompt supaya saat kembali aktif prompt
    // dijalankan tepat 1× untuk siklus kunci baru.
    useEffect(() => {
        if (!isLoggedIn || !biometricEnabled) return;

        const handleAppStateChange = (state: AppStateStatus) => {
            if (state === 'background' || state === 'inactive') {
                if (isAuthenticatingRef.current) return;
                hasPromptedForLockRef.current = false;
                setIsUnlocked(false);
                return;
            }

            if (state === 'active' && !isUnlockedRef.current && !hasPromptedForLockRef.current) {
                hasPromptedForLockRef.current = true;
                triggerBiometricUnlock();
            }
        };

        const subscription = AppState.addEventListener('change', handleAppStateChange);
        return () => subscription.remove();
    }, [isLoggedIn, biometricEnabled, triggerBiometricUnlock]);

    useEffect(() => {
        // Tunggu loadSession selesai agar biometricEnabled dari SecureStore
        // tidak ter-bypass saat cold start.
        if (isLoading) return;

        // Jika tidak login, atau tidak menggunakan biometrik, otomatis unlock
        if (!isLoggedIn || !biometricEnabled) {
            hasPromptedForLockRef.current = false;
            setIsUnlocked(true);
            return;
        }

        // Auto-prompt tepat 1× per siklus kunci saat app aktif. Jangan masukkan
        // `isAuthenticating` ke deps agar kegagalan/pembatalan tidak looping.
        const isBackgrounded =
            AppState.currentState === 'background' || AppState.currentState === 'inactive';
        if (!isUnlocked && !hasPromptedForLockRef.current && !isBackgrounded) {
            hasPromptedForLockRef.current = true;
            triggerBiometricUnlock();
        }
    }, [isLoading, isLoggedIn, biometricEnabled, isUnlocked, triggerBiometricUnlock]);

    if (isLoading) {
        return (
            <View style={styles.loadingRoot} accessibilityLabel="Memuat sesi pengguna">
                <Text style={styles.loadingTitle}>Tabungin</Text>
                <Text style={styles.loadingSubtitle}>Menyiapkan sesi dan sinkronisasi data</Text>
                <ActivityIndicator size="large" color={colors.primary} />
            </View>
        );
    }

    if (isLoggedIn && biometricEnabled && !isUnlocked) {
        return (
            <View style={[styles.loadingRoot, { justifyContent: 'center' }]}>
                <View style={[styles.lockIconWrap, { backgroundColor: colors.primaryBg }]}>
                    <MaterialCommunityIcons name="lock-outline" size={48} color={colors.primary} />
                </View>
                <Text style={[styles.loadingTitle, { marginTop: 24 }]}>Aplikasi Terkunci</Text>
                <Text style={[styles.loadingSubtitle, { marginBottom: 32 }]}>
                    Gunakan biometrik untuk membuka Tabungin.
                </Text>
                <TouchableOpacity
                    style={[styles.unlockButton, { backgroundColor: colors.primary }]}
                    onPress={triggerBiometricUnlock}
                    disabled={isAuthenticating}
                    accessibilityRole="button"
                    accessibilityLabel="Buka aplikasi dengan biometrik"
                >
                    <Text style={styles.unlockButtonText}>
                        {isAuthenticating ? 'Memverifikasi...' : 'Buka Aplikasi'}
                    </Text>
                </TouchableOpacity>
                {/* Jalur keluar: tanpa ini user yang biometriknya gagal terus
                    (jari basah, sensor rusak) terkunci permanen tanpa jalan keluar. */}
                <TouchableOpacity
                    style={styles.lockEscape}
                    onPress={() =>
                        Alert.alert(
                            'Keluar dari Tabungin?',
                            'Kamu akan keluar dari akun ini. Masuk lagi dengan email dan kata sandi untuk membuka aplikasi.',
                            [
                                { text: 'Batal', style: 'cancel' },
                                { text: 'Keluar', style: 'destructive', onPress: () => logout() },
                            ],
                        )
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Keluar dan gunakan kata sandi"
                >
                    <Text style={styles.lockEscapeText}>Biometrik gagal? Keluar dan pakai kata sandi</Text>
                </TouchableOpacity>
            </View>
        );
    }

    return (
        <Stack.Navigator screenOptions={{ headerShown: false, animation: 'fade' }}>
            {!isLoggedIn ? (
                <>
                    <Stack.Screen name="Onboarding" component={Screen.Onboarding} />
                    <Stack.Screen name="Login" component={Screen.Login} />
                    <Stack.Screen name="Register" component={Screen.Register} />
                    <Stack.Screen name="ForgotPassword" component={Screen.ForgotPassword} />
                </>
            ) : (
                <>
                    <Stack.Screen name="Main" component={Screen.Main} />
                    <Stack.Screen name="InsightDetail" component={Screen.InsightDetail} />
                    <Stack.Screen name="Wallets" component={Screen.Wallets} />
                    <Stack.Screen name="Settings" component={Screen.Settings} />
                </>
            )}
        </Stack.Navigator>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        loadingRoot: {
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 14,
            backgroundColor: colors.background,
            paddingHorizontal: 24,
        },
        loadingTitle: {
            fontSize: 30,
            fontWeight: '700',
            color: colors.textPrimary,
            letterSpacing: -0.6,
        },
        loadingSubtitle: {
            fontSize: 14,
            color: colors.textSecondary,
            textAlign: 'center',
            marginTop: 8,
            marginBottom: 24,
            paddingHorizontal: 40,
        },
        lockIconWrap: {
            width: 96,
            height: 96,
            borderRadius: 48,
            alignItems: 'center',
            justifyContent: 'center',
        },
        unlockButton: {
            paddingHorizontal: 24,
            paddingVertical: 14,
            borderRadius: 16,
        },
        unlockButtonText: {
            color: colors.textInverse,
            fontSize: 16,
            fontWeight: '600',
        },
        lockEscape: {
            marginTop: 20,
            paddingVertical: 12,
            paddingHorizontal: 16,
            alignItems: 'center',
        },
        lockEscapeText: {
            color: colors.textSecondary,
            fontSize: 13,
            textAlign: 'center',
            textDecorationLine: 'underline',
        },
    });
