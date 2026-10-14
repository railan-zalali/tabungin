import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, Pressable, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useScreenLayout } from '../../hooks/useScreenLayout';
import { formatDateLong } from '../../utils/date';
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
import { QuickAddSheet } from '../../components/common/QuickAddSheet';
import { HeroBentoTile } from '../../components/common/HeroBentoTile';
import { RecentTransactionsBentoTile } from '../../components/common/RecentTransactionsBentoTile';
import { SparklineBentoTile, type CashflowRange } from '../../components/bento/SparklineBentoTile';
import { BudgetRingBentoTile } from '../../components/bento/BudgetRingBentoTile';
import { GoalProgressBentoTile } from '../../components/bento/GoalProgressBentoTile';
import { AttentionBentoTile } from '../../components/bento/AttentionBentoTile';
import { BorderRadius } from '../../constants/theme';
import { MotionTokens } from '../../motion';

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
    const { contentBottomSpacing, stickyFooterSpacing } = useScreenLayout();
    const styles = React.useMemo(() => getStyles(colors), [colors]);

    const user = useAuthStore((state) => state.user);
    const { profiles, activeProfileId, loadProfiles } = useProfileStore();
    const activeProfile = profiles.find((profile) => profile.id === activeProfileId);
    const [refreshing, setRefreshing] = useState(false);
    const [contextOpen, setContextOpen] = useState(false);
    const [cashflowRange, setCashflowRange] = useState<CashflowRange>('30H');
    // CMD-8: data awal sheet cepat dari command bar ("Lanjutan ›").
    const [sheetOpen, setSheetOpen] = useState(false);
    const [sheetInitial, setSheetInitial] = useState<{
        amount?: number;
        type?: 'income' | 'expense';
        category?: string;
        note?: string;
    } | undefined>(undefined);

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

    // CMD-8: "Lanjutan ›" di command bar membuka sheet keypad dengan data
    // hasil parse sudah terisi — bukan layar form penuh. Dari sheet, tombol
    // "Lanjutan" yang sama membuka form penuh (TX-2, rantai utuh).
    const openSheetFromCommand = useCallback(
        (parsed: { amount: number; type: 'income' | 'expense'; category: string; description: string }) => {
            setSheetInitial({
                amount: parsed.amount,
                type: parsed.type,
                category: parsed.category,
                note: parsed.description,
            });
            setSheetOpen(true);
        },
        []
    );

    const openFullForm = useCallback(
        (initial: { amount: number; type: 'income' | 'expense'; category: string; note: string }) => {
            navigation.navigate('Transactions', {
                screen: 'AddTransaction',
                params: initial,
            });
        },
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
                    <>
                        {activeProfile ? (
                            <ContextBadge icon="account-circle-outline" label={activeProfile.name} tone="primary" />
                        ) : null}
                        {unreadCount > 0 ? (
                            <ContextBadge icon="bell-badge-outline" label={`${unreadCount} belum dibaca`} tone="warning" />
                        ) : null}
                    </>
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
                style={styles.scroll}
                contentContainerStyle={[styles.content, { paddingBottom: contentBottomSpacing }]}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
                keyboardShouldPersistTaps="handled"
            >
                {/* HOME-7: chip konteks geser di atas grid. */}
                <Animated.View entering={FadeInDown.duration(MotionTokens.duration.normal)} style={styles.contextRow}>
                    {activeProfile ? (
                        <ContextBadge icon="account-circle-outline" label={activeProfile.name} tone="primary" />
                    ) : null}
                    <ContextBadge icon="calendar-month-outline" label={formatDateLong(Date.now())} tone="neutral" />
                    {wallets.length > 0 ? (
                        <ContextBadge icon="wallet-outline" label={`${wallets.length} dompet`} tone="neutral" />
                    ) : null}
                </Animated.View>

                <BentoGrid>
                    {/* HOME-1: ubin hero, span 2. */}
                    <HeroBentoTile
                        width="full"
                        balance={totalBalance}
                        monthDelta={netBalance}
                        wallets={wallets}
                        contextLabel={contextLabel}
                        onPress={() => navigation.navigate('Report')}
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

                    {/* HOME-6: ubin transaksi terbaru, span 2. */}
                    <RecentTransactionsBentoTile
                        width="full"
                        transactions={recentTransactions}
                        isLoading={txLoading}
                        onPressSeeAll={goTransactions}
                        onPressTransaction={(id) =>
                            navigation.navigate('Transactions', {
                                screen: 'TransactionDetail',
                                params: { transactionId: id },
                            })
                        }
                    />
                </BentoGrid>

                {/* Loading anggaran/target ditampilkan lewat skeleton ubin
                    agar bentuk grid tetap stabil (PRD §8.5). */}
                {(budgetLoading || savingLoading) && budgets.length === 0 && activeGoals.length === 0 ? (
                    <View style={styles.loadingNote}>
                        <Text style={styles.loadingNoteText}>Menyiapkan data anggaran & target…</Text>
                    </View>
                ) : null}
            </ScrollView>

            {/* CMD-1 / NAV-7: command bar sticky di atas tab bar — di luar
                ScrollView agar selalu terlihat, tidak ikut scroll hilang. */}
            <View style={[styles.stickyFooter, { paddingBottom: stickyFooterSpacing }]}>
                <CommandBar onAdvancedSubmit={openSheetFromCommand} />
            </View>

            {/* CMD-8: sheet cepat dengan data terisi dari command bar. */}
            <QuickAddSheet
                visible={sheetOpen}
                initial={sheetInitial}
                onClose={() => setSheetOpen(false)}
                onOpenAdvanced={openFullForm}
            />
        </ScreenShell>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        scroll: {
            flex: 1,
        },
        content: {
            paddingHorizontal: 20,
            gap: 14,
        },
        stickyFooter: {
            paddingHorizontal: 0,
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
        loadingNote: {
            alignItems: 'center',
            paddingVertical: 8,
        },
        loadingNoteText: {
            color: colors.textTertiary,
            fontSize: 12,
        },
    });