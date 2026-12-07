// Daftar utang & piutang dengan filter.
import React, { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Animated from 'react-native-reanimated';

import { BorderRadius } from '../../constants/theme';
import { listLayout, useReducedMotion } from '../../motion';
import { useScreenLayout } from '../../hooks/useScreenLayout';
import { useDebtStore } from '../../store/useDebtStore';
import { useTheme } from '../../store/useThemeStore';
import { formatCurrency } from '../../utils/currency';
import { AppScreenHeader } from '../../components/common/AppScreenHeader';
import { ContextBadge } from '../../components/common/ContextBadge';
import { EmptyState } from '../../components/common/EmptyState';
import { HeroSummaryCard } from '../../components/common/HeroSummaryCard';
import { Reveal } from '../../components/common/Reveal';
import { ScreenShell } from '../../components/common/ScreenShell';
import { SectionHeader } from '../../components/common/SectionHeader';
import { SegmentedControl } from '../../components/common/SegmentedControl';
import { DebtCard } from '../../components/debt/DebtCard';
import type { TargetNavigationProp } from '../../types/navigation';

type FilterTab = 'all' | 'debt' | 'receivable' | 'paid';

const EMPTY_COPY: Record<FilterTab, { title: string; description: string }> = {
    all: {
        title: 'Belum ada utang maupun piutang',
        description: 'Catat utang atau piutang supaya sisa kewajiban dan temannya tidak terlupakan.',
    },
    debt: {
        title: 'Belum ada utang aktif',
        description: 'Utang yang sedang berjalan akan muncul di sini beserta jatuh temponya.',
    },
    receivable: {
        title: 'Belum ada piutang aktif',
        description: 'Uang yang dipinjamkan ke orang lain akan terpantau di sini.',
    },
    paid: {
        title: 'Belum ada yang lunas',
        description: 'Utang atau piutang yang sudah selesai dibayar akan tersimpan di sini.',
    },
};

interface DebtListScreenProps {
    /** Mode sematan untuk tab Target (PRD §10.5 TGT-1). Default false. */
    embedded?: boolean;
}

export function DebtListScreen({ embedded = false }: DebtListScreenProps = {}) {
    const navigation = useNavigation<TargetNavigationProp<'TargetHub'>>();
    const reducedMotion = useReducedMotion();
    const { colors } = useTheme();
    const { contentBottomSpacing } = useScreenLayout();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const { debts, isLoading, summary, loadDebts, loadSummary } = useDebtStore();
    const [filterTab, setFilterTab] = useState<FilterTab>('all');
    const [refreshing, setRefreshing] = useState(false);

    useEffect(() => {
        loadDebts();
        loadSummary();
    }, [loadDebts, loadSummary]);

    const onRefresh = async () => {
        setRefreshing(true);
        try {
            await Promise.all([loadDebts(), loadSummary()]);
        } finally {
            setRefreshing(false);
        }
    };

    const visibleDebts = debts.filter((debt) => {
        switch (filterTab) {
            case 'debt':
                return debt.type === 'debt' && debt.status === 'active';
            case 'receivable':
                return debt.type === 'receivable' && debt.status === 'active';
            case 'paid':
                return debt.status === 'paid';
            case 'all':
            default:
                return true;
        }
    });

    const activeDebts = debts.filter((debt) => debt.status === 'active');
    const activeDebtCount = activeDebts.filter((debt) => debt.type === 'debt').length;
    const activeReceivableCount = activeDebts.filter((debt) => debt.type === 'receivable').length;
    const paidCount = debts.filter((debt) => debt.status === 'paid').length;
    const overdueCount = summary?.overdueCount ?? 0;

    const Header = embedded ? null : (
            <AppScreenHeader
                title="Utang & Piutang"
                subtitle="Pantau sisa kewajiban, piutang teman, dan mana yang sudah lewat jatuh tempo."
                showBack
                onBackPress={() => navigation.goBack()}
                rightAction={{
                    icon: 'plus',
                    label: 'Catat utang',
                    onPress: () => navigation.navigate('AddDebt'),
                }}
                variant="transparent"
            />
        );

    // Saat disematkan, host tab Target sudah menyediakan shell + header.
    const Root = embedded ? View : ScreenShell;
    const rootProps = embedded
            ? { style: styles.embeddedRoot }
            : { topInset: false, bottomInset: true, surfaceVariant: 'alt' as const };

    return (
        <Root {...rootProps}>
            {Header}

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[styles.content, { paddingBottom: contentBottomSpacing }]}
                refreshControl={
                    <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
                }
            >
                {/* MOT-3: urutan masuk lewat <Reveal> — hero → blok filter. */}
                <Reveal index={0}>
                    <HeroSummaryCard
                        eyebrow="Ringkasan Utang & Piutang"
                        title="Sisa utang yang harus dibayar"
                        value={formatCurrency(summary?.totalDebt ?? 0)}
                        description={
                            (summary?.totalReceivable ?? 0) > 0
                                ? `Dan ${formatCurrency(summary?.totalReceivable ?? 0)} masih dipinjamkan ke orang lain.`
                                : 'Belum ada piutang berjalan. Fokus menutup sisa utang dulu.'
                        }
                        icon="hand-coin-outline"
                        tone={overdueCount > 0 ? 'warning' : 'primary'}
                        badges={
                            <>
                                <ContextBadge icon="bullseye-arrow" label={`${summary?.activeCount ?? 0} aktif`} inverse />
                                <ContextBadge icon="check-circle-outline" label={`${paidCount} lunas`} inverse />
                                {overdueCount > 0 ? (
                                    <ContextBadge icon="alert-circle-outline" label={`${overdueCount} terlambat`} inverse />
                                ) : null}
                            </>
                        }
                        stats={[
                            { label: 'Piutang', value: formatCurrency(summary?.totalReceivable ?? 0), icon: 'arrow-down' },
                            { label: 'Terlambat', value: String(overdueCount), icon: 'alert' },
                        ]}
                    />
                </Reveal>

                <Reveal index={1} style={styles.filterBlock}>
                    <SectionHeader
                        title="Fokus tampilan"
                        subtitle="Saring berdasarkan arah uang atau status pelunasan."
                    />
                    <SegmentedControl
                        value={filterTab}
                        onChange={setFilterTab}
                        scrollable
                        options={[
                            { id: 'all', label: 'Semua', count: debts.length },
                            { id: 'debt', label: 'Utang', count: activeDebtCount },
                            { id: 'receivable', label: 'Piutang', count: activeReceivableCount },
                            { id: 'paid', label: 'Selesai', count: paidCount },
                        ]}
                    />
                </Reveal>

                {isLoading && !refreshing ? (
                    <View style={styles.listWrap}>
                        <View style={styles.skeletonPlaceholder} />
                        <View style={styles.skeletonPlaceholder} />
                    </View>
                ) : visibleDebts.length === 0 ? (
                    // MOT-3: empty state — fade sederhana tanpa gerak.
                    <Reveal preset="fade">
                        <EmptyState
                            icon={filterTab === 'paid' ? 'check-circle-outline' : 'hand-coin-outline'}
                            title={EMPTY_COPY[filterTab].title}
                            description={EMPTY_COPY[filterTab].description}
                            actionLabel={filterTab === 'paid' ? undefined : 'Catat utang'}
                            onAction={
                                filterTab === 'paid' ? undefined : () => navigation.navigate('AddDebt')
                            }
                        />
                    </Reveal>
                ) : (
                    /* MOT-7: pergantian penyaring (item masuk/keluar) berpindah
                        halus — layout bertoken di wadah daftar, entri item lewat
                        <Reveal preset="listItem"> di setiap kartu. */
                    <Animated.View style={styles.listWrap} layout={listLayout({ reduced: reducedMotion })}>
                        {visibleDebts.map((debt, index) => (
                            <Reveal key={debt.id} preset="listItem" index={index}>
                                <DebtCard
                                    debt={debt}
                                    onPress={() => navigation.navigate('DebtDetail', { debtId: debt.id })}
                                />
                            </Reveal>
                        ))}
                    </Animated.View>
                )}
            </ScrollView>
        </Root>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        embeddedRoot: {
            flex: 1,
        },
        content: {
            paddingHorizontal: 20,
            gap: 18,
        },
        filterBlock: {
            gap: 14,
            backgroundColor: colors.panelSurface,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: BorderRadius['4xl'],
            padding: 18,
        },
        listWrap: {
            gap: 12,
        },
        skeletonPlaceholder: {
            height: 148,
            borderRadius: 24,
            backgroundColor: colors.surfaceMuted,
            opacity: 0.5,
        },
    });
