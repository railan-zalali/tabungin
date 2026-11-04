import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    KeyboardAvoidingView,
    Platform,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Pressable,
    View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useScreenLayout } from '../../hooks/useScreenLayout';
import { Layout } from '../../constants/layout';
import { formatDateLong, formatMonthShort } from '../../utils/date';
import { buildAttentionItems } from '../../utils/attention';
import { useAuthStore } from '../../store/useAuthStore';
import { useBudgetStore } from '../../store/useBudgetStore';
import { useCategoryStore } from '../../store/useCategoryStore';
import { useDebtStore } from '../../store/useDebtStore';
import { useNotificationStore } from '../../store/useNotificationStore';
import { useProfileStore } from '../../store/useProfileStore';
import { useSavingStore } from '../../store/useSavingStore';
import { useTheme } from '../../store/useThemeStore';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useWalletStore } from '../../store/useWalletStore';
import type { DashboardNavigationProp } from '../../types/navigation';
import { AppScreenHeader } from '../../components/common/AppScreenHeader';
import { ContextBadge } from '../../components/common/ContextBadge';
import { ScreenShell } from '../../components/common/ScreenShell';
import { BentoGrid } from '../../components/common/BentoGrid';
import { CommandBar } from '../../components/common/CommandBar';
import { ContextSheet } from '../../components/common/ContextSheet';
import { ToastHost } from '../../components/common/Toast';
import { BentoTileSkeleton } from '../../components/common/BentoTileSkeleton';
import { HeroBentoTile } from '../../components/common/HeroBentoTile';
import { RecentTransactionsBentoTile } from '../../components/common/RecentTransactionsBentoTile';
import { SparklineBentoTile, type CashflowRange } from '../../components/bento/SparklineBentoTile';
import { BudgetRingBentoTile } from '../../components/bento/BudgetRingBentoTile';
import { GoalProgressBentoTile } from '../../components/bento/GoalProgressBentoTile';
import { AttentionBentoTile } from '../../components/bento/AttentionBentoTile';
import { BorderRadius } from '../../constants/theme';
import { Reveal } from '../../components/common/Reveal';

/**
 * Beranda — Bento Pulse + Command Bar (PRD §13.3).
 *
 * Berbeda dari versi lama yang menumpuk 6 seksi dalam scroll linier (temuan
 * U2), layar ini memakai grid bento: saldo, arus kas, anggaran, target, dan
 * transaksi terbaru terbaca tanpa scroll panjang.
 *
 * Command bar hanya muncul di tab ini (PRD §10.3 CMD-1 / NAV-7) karena
 * `CommandBar` dirender di dalam Beranda, bukan sebagai overlay global.
 */
export function DashboardScreen() {
    const navigation = useNavigation<DashboardNavigationProp>();
    const { colors } = useTheme();
    const { contentBottomSpacing, insets } = useScreenLayout();
    const styles = React.useMemo(() => getStyles(colors), [colors]);

    const user = useAuthStore((state) => state.user);
    const { profiles, activeProfileId, loadProfiles } = useProfileStore();
    const activeProfile = profiles.find((profile) => profile.id === activeProfileId);
    const [refreshing, setRefreshing] = useState(false);
    const [contextOpen, setContextOpen] = useState(false);
    const [cashflowRange, setCashflowRange] = useState<CashflowRange>('30H');

    const {
        recentTransactions,
        totalIncome,
        totalExpense,
        isLoading: txLoading,
        loadRecent,
        loadStreak,
        refreshSummary,
    } = useTransactionStore();
    const { goals, activeGoals, isLoading: savingLoading, loadGoals } = useSavingStore();
    const { debts, loadDebts, loadSummary } = useDebtStore();
    const { budgets, isLoading: budgetLoading, loadBudgets } = useBudgetStore();
    const { wallets, totalBalance, loadWallets } = useWalletStore();
    const { unreadCount, loadUnreadCount } = useNotificationStore();
    const loadCategories = useCategoryStore((state) => state.loadCategories);
    const categoryCount = useCategoryStore((state) => state.categories.length);

    const netBalance = totalIncome - totalExpense;

    const loadAll = useCallback(async () => {
        // Semua load paralel: tiap query sudah memfilter sendiri lewat
        // activeProfileId, jadi loadProfiles bukan prasyarat store lain.
        await Promise.all([
            loadProfiles(),
            loadRecent(),
            loadStreak(),
            refreshSummary(),
            loadGoals(),
            loadWallets(),
            loadUnreadCount(),
            loadDebts(),
            loadSummary(),
            loadBudgets(),
        ]);
    }, [loadBudgets, loadDebts, loadGoals, loadProfiles, loadRecent, loadStreak, loadSummary, loadUnreadCount, loadWallets, refreshSummary]);

    useEffect(() => {
        loadAll().catch((error) => console.error('Dashboard load failed:', error));
    }, [loadAll]);

    useEffect(() => {
        if (categoryCount === 0) {
            loadCategories();
        }
    }, [categoryCount, loadCategories]);

    const onRefresh = async () => {
        setRefreshing(true);
        try {
            await loadAll();
        } finally {
            setRefreshing(false);
        }
    };

    // HOME-5: item "perlu perhatian". Tile disembunyikan sendiri saat kosong.
    const attentionItems = useMemo(
        () =>
            buildAttentionItems({
                debts,
                budgets,
                goals: activeGoals,
                onPressDebt: (id) =>
                    navigation.navigate('Targets', { screen: 'DebtDetail', params: { debtId: id } }),
                onPressGoal: (id) =>
                    navigation.navigate('Targets', { screen: 'SavingDetail', params: { goalId: id } }),
            }),
        [activeGoals, budgets, debts, navigation]
    );

    const contextLabel = useMemo(() => {
        const parts = [activeProfile?.name, wallets.length ? `${wallets.length} dompet` : null].filter(Boolean);
        return parts.length ? parts.join(' · ') : undefined;
    }, [activeProfile?.name, wallets.length]);

    const goTransactions = useCallback(
        () => navigation.navigate('Transactions', { screen: 'TransactionList' }),
        [navigation]
    );

    return (
        <ScreenShell topInset={false} bottomInset surfaceVariant="alt">
            <AppScreenHeader
                title={`Halo, ${user?.name ? user.name.split(' ')[0] : 'Kawan'}`}
                subtitle={formatDateLong(Date.now())}
                // PRD §7.1 / NAV-3: ketuk avatar membuka sheet konteks. Dompet,
                // Notifikasi, dan Setelan tidak lagi ada di dock tab.
                rightSlot={
                    <Pressable
                        onPress={() => setContextOpen(true)}
                        accessibilityRole="button"
                        accessibilityLabel="Buka menu konteks"
                        accessibilityHint="Ganti profil, buka dompet, notifikasi, dan setelan"
                        testID="context-sheet-trigger"
                        style={[
                            styles.avatarBtn,
                            { backgroundColor: colors.primaryBg, borderColor: colors.border },
                        ]}
                    >
                        <MaterialCommunityIcons name="account" size={20} color={colors.primary} />
                        {unreadCount > 0 ? (
                            <View style={[styles.avatarDot, { backgroundColor: colors.danger }]} />
                        ) : null}
                    </Pressable>
                }
                contextBadges={
                    // HOME-2: satu baris konteks, bukan dua. Badge profil
                    // dihapus dari header (sudah ada di baris konteks);
                    // yang tersisa di header hanya notifikasi.
                    unreadCount > 0 ? (
                        <ContextBadge icon="bell-badge-outline" label={`${unreadCount} belum dibaca`} tone="warning" />
                    ) : null
                }
                variant="transparent"
            />

            <ContextSheet
                visible={contextOpen}
                onClose={() => setContextOpen(false)}
                onOpenWallets={() => navigation.navigate('Wallets', { screen: 'WalletList' })}
                onOpenNotifications={() => navigation.navigate('Settings', { screen: 'Notifications' })}
                onOpenSettings={() => navigation.navigate('Settings', { screen: 'SettingsMain' })}
                onOpenProfile={() => navigation.navigate('Settings', { screen: 'Profile' })}
            />

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[
                    styles.content,
                    // HOME-1: on scroll menyertakan tinggi command bar yang
                    // kini berdiri di luar ScrollView, di atas tab dock.
                    { paddingBottom: contentBottomSpacing + Layout.commandBarHeight },
                ]}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
                keyboardShouldPersistTaps="handled"
            >
                {/* HOME-2: satu baris konteks. Chip profil & dompet dapat diketuk
                    untuk membuka sheet konteks; chip periode ringkas "Nov 2025". */}
                <Reveal index={0} preset="enterStack" style={styles.contextRow}>
                    {activeProfile ? (
                        <Pressable
                            onPress={() => setContextOpen(true)}
                            accessibilityRole="button"
                            accessibilityLabel={`Profil ${activeProfile.name}, buka menu konteks`}
                            hitSlop={6}
                            testID="context-chip-profile"
                        >
                            <ContextBadge icon="account-circle-outline" label={activeProfile.name} tone="primary" />
                        </Pressable>
                    ) : null}
                    <ContextBadge icon="calendar-month-outline" label={formatMonthShort(Date.now())} tone="neutral" />
                    <Pressable
                        onPress={() => setContextOpen(true)}
                        accessibilityRole="button"
                        accessibilityLabel={`${wallets.length} dompet, buka menu konteks`}
                        accessibilityHint="Ganti profil, buka dompet, notifikasi, dan setelan"
                        hitSlop={6}
                        testID="context-chip-wallets"
                    >
                        <ContextBadge icon="wallet-outline" label={wallets.length > 0 ? `${wallets.length} dompet` : 'Pilih dompet'} tone={wallets.length > 0 ? 'neutral' : 'primary'} />
                    </Pressable>
                </Reveal>

                <BentoGrid>
                    {/* HOME-1: ubin hero, span 2. Pengguna baru tanpa dompet
                        memandang ajakan, bukan saldo Rp 0 (HOME-4). */}
                    <HeroBentoTile
                        width="full"
                        balance={totalBalance}
                        monthDelta={netBalance}
                        wallets={wallets}
                        contextLabel={contextLabel}
                        onPress={() => navigation.navigate('Report')}
                        onPressEmptyWallet={() =>
                            navigation.navigate('Wallets', { screen: 'WalletList' })
                        }
                    />

                    {/* HOME-2: ubin arus kas + sparkline, span 2. */}
                    <SparklineBentoTile
                        width="full"
                        transactions={recentTransactions}
                        range={cashflowRange}
                        onChangeRange={setCashflowRange}
                        onPress={() => navigation.navigate('Report')}
                    />

                    {/* HOME-3 + HOME-4: sebaris ring anggaran + target, span 1. */}
                    <BudgetRingBentoTile
                        width="half"
                        budgets={budgets}
                        onPress={() => navigation.navigate('Targets', { screen: 'TargetHub' })}
                    />

                    <GoalProgressBentoTile
                        width="half"
                        goals={activeGoals}
                        wallets={wallets}
                        activeProfileId={activeProfileId}
                        onPress={() => navigation.navigate('Targets', { screen: 'TargetHub' })}
                    />

                    {/* HOME-5: kondisional — tile menyembunyikan diri saat kosong. */}
                    {attentionItems.length > 0 ? (
                        <AttentionBentoTile
                            width="full"
                            items={attentionItems}
                            onPressSeeAll={() => navigation.navigate('Targets', { screen: 'TargetHub' })}
                        />
                    ) : null}

                    {/* HOME-6: ubin transaksi terbaru, span 2. Kosong menunjuk
                        satu aksi (HOME-4), bukan "nol dingin". */}
                    <RecentTransactionsBentoTile
                        width="full"
                        transactions={recentTransactions}
                        isLoading={txLoading}
                        onPressSeeAll={goTransactions}
                        onPressEmpty={() =>
                            navigation.navigate('Transactions', { screen: 'AddTransaction' })
                        }
                        onPressTransaction={(id) =>
                            navigation.navigate('Transactions', {
                                screen: 'TransactionDetail',
                                params: { transactionId: id },
                            })
                        }
                    />
                </BentoGrid>

                {/* HOME-3: skeleton berbentuk ubin (pulse satu grup) menggantikan
                    teks "Menyiapkan data…"; baterai grid tetap stabil. */}
                {/* HOME-3: skeleton berbentuk ubin (pulse satu grup) menggantikan
                    teks "Menyiapkan data…" — hanya saat data anggaran/target
                    sungguh belum ada, agar refresh tidak berkedip. */}
                {budgetLoading || savingLoading ? (
                    budgets.length === 0 && activeGoals.length === 0 ? (
                        <BentoTileSkeleton columns={2} />
                    ) : null
                ) : null}
            </ScrollView>

            {/* HOME-1: command bar DI LUAR ScrollView, menempel di atas tab
                dock; keyboard ikut menaikkan bar (KeyboardAvoidingView).
                CMD-2: toast undo hidup di sini, di atas bar. */}
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                keyboardVerticalOffset={insets.bottom}
                pointerEvents="box-none"
            >
                <CommandBar
                    onScanPress={() =>
                        navigation.navigate('Transactions', { screen: 'OcrScan' })
                    }
                    onAdvancedSubmit={(parsed) =>
                        navigation.navigate('Transactions', {
                            screen: 'AddTransaction',
                            params: {
                                type: parsed.type,
                                amount: parsed.amount,
                                category: parsed.category,
                                note: parsed.description,
                            },
                        })
                    }
                />
                <ToastHost />
            </KeyboardAvoidingView>
        </ScreenShell>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        content: {
            paddingHorizontal: 20,
            gap: 14,
        },
        contextRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
        },
        avatarBtn: {
            width: 40,
            height: 40,
            borderRadius: BorderRadius.full,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1,
        },
        avatarDot: {
            position: 'absolute',
            top: 6,
            right: 6,
            width: 8,
            height: 8,
            borderRadius: BorderRadius.full,
        },
    });