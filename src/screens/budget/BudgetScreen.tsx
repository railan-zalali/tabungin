import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Modal,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useNavigation } from '@react-navigation/native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BorderRadius } from '../../constants/theme';
import { FontFamily, FontSize, Typography } from '../../constants/typography';
import { useScreenLayout } from '../../hooks/useScreenLayout';
import { fetchViewerWalletIds, type BudgetWithSpent } from '../../database/budgetQueries';
import { useAuthStore } from '../../store/useAuthStore';
import { useBudgetStore } from '../../store/useBudgetStore';
import { useCategoryStore } from '../../store/useCategoryStore';
import { useProfileStore } from '../../store/useProfileStore';
import { useTheme } from '../../store/useThemeStore';
import { useWalletStore } from '../../store/useWalletStore';
import { resolveCategoriesForType, resolveCategoryByKey } from '../../utils/categoryResolver';
import { formatInputRupiah, formatRupiah, parseRupiah } from '../../utils/currency';
import { resolveWalletContextMeta } from '../../utils/walletContext';
import { AppScreenHeader } from '../../components/common/AppScreenHeader';
import { Button } from '../../components/common/Button';
import { ContentPanel } from '../../components/common/ContentPanel';
import { ContextBadge } from '../../components/common/ContextBadge';
import { EmptyState } from '../../components/common/EmptyState';
import { HeroSummaryCard } from '../../components/common/HeroSummaryCard';
import { ScreenShell } from '../../components/common/ScreenShell';
import { SectionHeader } from '../../components/common/SectionHeader';
import { Reveal } from '../../components/common/Reveal';
import { listLayout, listItemIn, useReducedMotion } from '../../motion';

interface BudgetScreenProps {
    /** Mode sematan untuk tab Target (PRD §10.5 TGT-1). Default false. */
    embedded?: boolean;
    /**
     * Sinyal "buat anggaran baru" dari host.
     *
     * Saat disematkan, `AppScreenHeader` disembunyikan — termasuk tombol "+"
     * yang membuka modal form. Host menaikkan angka ini untuk meminta modal
     * form anggaran dibuka.
     */
    createSignal?: number;
}

export function BudgetScreen({ embedded = false, createSignal = 0 }: BudgetScreenProps = {}) {
    const navigation = useNavigation();
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const { contentBottomSpacing, insets } = useScreenLayout();
    const reducedMotion = useReducedMotion();
    const {
        budgets,
        loadBudgets,
        saveBudget,
        removeBudget,
        isLoading,
        totalBudget,
        totalSpent,
        categoriesOver,
    } = useBudgetStore();
    const customCategories = useCategoryStore((state) => state.categories);
    const loadCategories = useCategoryStore((state) => state.loadCategories);
    const wallets = useWalletStore((state) => state.wallets);
    const loadWallets = useWalletStore((state) => state.loadWallets);
    const activeProfileId = useProfileStore((state) => state.activeProfileId);
    const userEmail = useAuthStore((state) => state.user?.email ?? null);

    const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
    const [selectedWalletId, setSelectedWalletId] = useState<string | null>(null);
    const [amountInput, setAmountInput] = useState('');
    const [isModalVisible, setIsModalVisible] = useState(false);
    const [isEditingExisting, setIsEditingExisting] = useState(false);
    const [viewerWalletIds, setViewerWalletIds] = useState<Set<string>>(() => new Set());
    const prevCreateSignalRef = useRef(createSignal);

    useEffect(() => {
        loadBudgets().catch((error) => console.error('Failed to load budgets:', error));
    }, [loadBudgets]);

    useEffect(() => {
        if (customCategories.length === 0) {
            loadCategories().catch((error) => console.error('Failed to load categories:', error));
        }
    }, [customCategories.length, loadCategories]);

    useEffect(() => {
        if (wallets.length === 0) {
            loadWallets().catch((error) => console.error('Failed to load wallets:', error));
        }
    }, [wallets.length, loadWallets]);

    useEffect(() => {
        let active = true;
        fetchViewerWalletIds(userEmail)
            .then((ids) => {
                if (active) setViewerWalletIds(ids);
            })
            .catch((error) => console.error('Failed to load wallet roles:', error));
        return () => {
            active = false;
        };
    }, [userEmail, wallets]);

    const walletById = useMemo(
        () => new Map(wallets.map((wallet) => [wallet.id, wallet])),
        [wallets],
    );

    const editableWallets = useMemo(
        () => wallets.filter((wallet) => !viewerWalletIds.has(wallet.id)),
        [wallets, viewerWalletIds],
    );

    const expenseCategories = useMemo(
        () => resolveCategoriesForType('expense', customCategories),
        [customCategories],
    );

    const openCreateModal = useCallback(() => {
        setSelectedCategory(null);
        setSelectedWalletId(null);
        setAmountInput('');
        setIsEditingExisting(false);
        setIsModalVisible(true);
    }, []);

    // Host (tab Target) meminta modal form dibuka lewat kenaikan `createSignal`.
    useEffect(() => {
        if (createSignal > prevCreateSignalRef.current) {
            prevCreateSignalRef.current = createSignal;
            openCreateModal();
        }
    }, [createSignal, openCreateModal]);

    const budgetLeft = totalBudget - totalSpent;
    const usagePercent = Math.min(100, (totalSpent / (totalBudget || 1)) * 100);

    const resetForm = () => {
        setSelectedCategory(null);
        setSelectedWalletId(null);
        setAmountInput('');
        setIsEditingExisting(false);
        setIsModalVisible(false);
    };

    const handleSave = async () => {
        if (!selectedCategory) {
            Alert.alert('Kategori belum dipilih', 'Pilih kategori dulu agar anggaran punya fokus yang jelas.');
            return;
        }

        if (selectedWalletId && viewerWalletIds.has(selectedWalletId)) {
            Alert.alert('Akses terbatas', 'Kamu hanya memiliki izin lihat pada dompet bersama ini.');
            return;
        }

        const amount = parseRupiah(amountInput);
        if (amount <= 0) {
            Alert.alert('Nominal belum valid', 'Masukkan nominal anggaran yang lebih besar dari nol.');
            return;
        }

        await saveBudget(selectedCategory, amount, selectedWalletId);
        resetForm();
    };

    const handleEdit = (budget: BudgetWithSpent) => {
        if (budget.wallet_id && viewerWalletIds.has(budget.wallet_id)) {
            return;
        }
        setSelectedCategory(budget.category);
        setSelectedWalletId(budget.wallet_id ?? null);
        setAmountInput(formatInputRupiah(String(budget.amount)));
        setIsEditingExisting(true);
        setIsModalVisible(true);
    };

    const handleDelete = (budget: BudgetWithSpent, categoryLabel: string) => {
        if (budget.wallet_id && viewerWalletIds.has(budget.wallet_id)) {
            return;
        }
        Alert.alert('Hapus anggaran', `Yakin ingin menghapus anggaran untuk ${categoryLabel}?`, [
            { text: 'Batal', style: 'cancel' },
            { text: 'Hapus', style: 'destructive', onPress: () => removeBudget(budget.id) },
        ]);
    };

    const Header = embedded ? null : (
        <AppScreenHeader
            title="Anggaran bulanan"
            subtitle="Beri batas yang realistis agar pengeluaran tetap terbaca sebelum kebablasan."
            showBack
            onBackPress={() => navigation.goBack()}
            rightAction={{
                icon: 'plus',
                label: 'Buat anggaran baru',
                onPress: openCreateModal,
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
            >
                <Reveal index={0} preset="enterStack">
                    <HeroSummaryCard
                        eyebrow="Kontrol pengeluaran"
                        title="Porsi anggaran bulan ini"
                        value={formatRupiah(totalBudget)}
                        description={
                            budgetLeft >= 0
                                ? `Masih ada ruang ${formatRupiah(budgetLeft)} sebelum melewati batas yang kamu tetapkan.`
                                : `Pengeluaran sudah melewati anggaran sebesar ${formatRupiah(Math.abs(budgetLeft))}.`
                        }
                        icon="chart-pie"
                        tone={budgetLeft >= 0 ? 'primary' : 'warning'}
                        badges={
                            <>
                                <ContextBadge icon="cash-multiple" label={`Terpakai ${formatRupiah(totalSpent)}`} inverse />
                                <ContextBadge icon="alert-outline" label={`${categoriesOver} kategori kritis`} inverse />
                            </>
                        }
                    />
                </Reveal>

                <Reveal index={1} preset="enterStack">
                    <ContentPanel>
                        <SectionHeader
                            title="Kesehatan anggaran"
                            subtitle="Lihat kategori yang masih sehat dan yang sudah butuh perhatian."
                        />

                        <View style={styles.progressRail}>
                            <View style={styles.progressTrack}>
                                <View
                                    style={[
                                        styles.progressFill,
                                        {
                                            width: `${usagePercent}%`,
                                            backgroundColor: budgetLeft >= 0 ? colors.primary : colors.danger,
                                        },
                                    ]}
                                />
                            </View>
                            <View style={styles.progressMetaRow}>
                                <Text style={styles.progressMeta}>Terpakai {formatRupiah(totalSpent)}</Text>
                                <Text style={styles.progressMeta}>
                                    {budgetLeft >= 0 ? `Sisa ${formatRupiah(budgetLeft)}` : `Minus ${formatRupiah(Math.abs(budgetLeft))}`}
                                </Text>
                            </View>
                        </View>
                    </ContentPanel>
                </Reveal>

                <Reveal index={2} preset="enterStack">
                    <ContentPanel>
                        <SectionHeader
                            title="Anggaran aktif"
                            subtitle="Semua kategori yang sedang kamu pantau bulan ini."
                            actionLabel="Tambah"
                            onAction={openCreateModal}
                        />

                        {isLoading ? (
                            <View style={styles.loadingWrap}>
                                <ActivityIndicator size="large" color={colors.primary} />
                            </View>
                        ) : budgets.length === 0 ? (
                            <EmptyState
                                icon="chart-pie"
                                title="Belum ada anggaran aktif"
                                description="Aktifkan satu anggaran dulu agar pengeluaran bulanan terasa lebih terarah."
                                actionLabel="Atur anggaran"
                                onAction={openCreateModal}
                            />
                        ) : (
                            <View style={styles.budgetList}>
                                {budgets.map((budget, index) => {
                                    const overLimit = budget.spent > budget.amount;
                                    const progress = Math.min(100, budget.percentage);
                                    const categoryLabel =
                                        resolveCategoryByKey(budget.category, customCategories)?.name ?? budget.category;
                                    const scopedWallet = budget.wallet_id ? walletById.get(budget.wallet_id) : undefined;
                                    const walletMeta = budget.wallet_id
                                        ? resolveWalletContextMeta(scopedWallet, activeProfileId)
                                        : null;
                                    const isViewerOnly = Boolean(budget.wallet_id && viewerWalletIds.has(budget.wallet_id));

                                    return (
                                        <Animated.View
                                            key={budget.id}
                                            layout={listLayout({ reduced: reducedMotion })}
                                            entering={listItemIn(index, { reduced: reducedMotion })}
                                            style={styles.budgetCard}
                                        >
                                            <View style={styles.budgetTopRow}>
                                                <View style={styles.budgetCopy}>
                                                    <Text style={styles.budgetCategory}>{categoryLabel}</Text>
                                                    {budget.wallet_id ? (
                                                        <View style={styles.budgetBadgeRow}>
                                                            <ContextBadge
                                                                icon={walletMeta?.icon ?? 'account-group-outline'}
                                                                label={scopedWallet?.name ?? 'Dompet bersama'}
                                                                tone={walletMeta?.tone ?? 'info'}
                                                            />
                                                            {isViewerOnly ? (
                                                                <ContextBadge
                                                                    icon="eye-outline"
                                                                    label="Hanya lihat"
                                                                    tone="neutral"
                                                                />
                                                            ) : null}
                                                        </View>
                                                    ) : null}
                                                    <Text style={styles.budgetAmount}>{formatRupiah(budget.amount)}</Text>
                                                </View>
                                                <View style={styles.budgetActions}>
                                                    <TouchableOpacity
                                                        onPress={() => handleEdit(budget)}
                                                        disabled={isViewerOnly}
                                                        accessibilityRole="button"
                                                        accessibilityLabel={`Edit anggaran ${categoryLabel}`}
                                                        accessibilityState={{ disabled: isViewerOnly }}
                                                        hitSlop={12}
                                                        style={isViewerOnly ? styles.disabledAction : null}
                                                    >
                                                        <MaterialCommunityIcons
                                                            name="pencil-outline"
                                                            size={20}
                                                            color={isViewerOnly ? colors.textDisabled : colors.info}
                                                        />
                                                    </TouchableOpacity>
                                                    <TouchableOpacity
                                                        onPress={() => handleDelete(budget, categoryLabel)}
                                                        disabled={isViewerOnly}
                                                        accessibilityRole="button"
                                                        accessibilityLabel={`Hapus anggaran ${categoryLabel}`}
                                                        accessibilityState={{ disabled: isViewerOnly }}
                                                        hitSlop={12}
                                                        style={isViewerOnly ? styles.disabledAction : null}
                                                    >
                                                        <MaterialCommunityIcons
                                                            name="trash-can-outline"
                                                            size={20}
                                                            color={isViewerOnly ? colors.textDisabled : colors.danger}
                                                        />
                                                    </TouchableOpacity>
                                                </View>
                                            </View>

                                            <View style={styles.progressTrack}>
                                                <View
                                                    style={[
                                                        styles.progressFill,
                                                        {
                                                            width: `${progress}%`,
                                                            backgroundColor: overLimit ? colors.danger : colors.primary,
                                                        },
                                                    ]}
                                                />
                                            </View>

                                            <View style={styles.budgetMetaRow}>
                                                <Text style={styles.budgetMeta}>Terpakai {formatRupiah(budget.spent)}</Text>
                                                <Text style={[styles.budgetMeta, overLimit ? { color: colors.danger } : null]}>
                                                    {overLimit
                                                        ? `Melebihi ${formatRupiah(Math.abs(budget.amount - budget.spent))}`
                                                        : `Sisa ${formatRupiah(budget.amount - budget.spent)}`}
                                                </Text>
                                            </View>
                                        </Animated.View>
                                    );
                                })}
                            </View>
                        )}
                    </ContentPanel>
                </Reveal>
            </ScrollView>

            <Modal visible={isModalVisible} transparent animationType="fade" onRequestClose={resetForm}>
                <KeyboardAvoidingView
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    style={styles.modalOverlay}
                >
                    <ContentPanel style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
                        <ScrollView
                            showsVerticalScrollIndicator={false}
                            keyboardShouldPersistTaps="handled"
                            contentContainerStyle={styles.modalScrollContent}
                        >
                            <SectionHeader
                                title={isEditingExisting ? 'Atur anggaran kategori' : 'Anggaran baru'}
                                subtitle="Pilih kategori pengeluaran, ruang lingkup dompet, dan batas bulanan yang realistis."
                            />

                            <View style={styles.inputBlock}>
                                <Text style={styles.inputLabel}>Ruang lingkup dompet</Text>
                                <View style={styles.categoryWrap}>
                                    <TouchableOpacity
                                        style={[
                                            styles.categoryChip,
                                            selectedWalletId === null
                                                ? {
                                                      backgroundColor: colors.primaryBg,
                                                      borderColor: colors.primary,
                                                  }
                                                : null,
                                        ]}
                                        onPress={() => setSelectedWalletId(null)}
                                        accessibilityRole="button"
                                        accessibilityLabel="Semua Dompet"
                                        accessibilityState={{ selected: selectedWalletId === null }}
                                    >
                                        <MaterialCommunityIcons
                                            name="wallet-outline"
                                            size={16}
                                            color={selectedWalletId === null ? colors.primary : colors.textSecondary}
                                        />
                                        <Text
                                            style={[
                                                styles.categoryChipText,
                                                selectedWalletId === null
                                                    ? { color: colors.primary, fontFamily: FontFamily.bodyBold }
                                                    : null,
                                            ]}
                                        >
                                            Semua Dompet
                                        </Text>
                                    </TouchableOpacity>

                                    {editableWallets.map((wallet) => {
                                        const active = selectedWalletId === wallet.id;
                                        const meta = resolveWalletContextMeta(wallet, activeProfileId);
                                        const chipColor = meta.tone === 'info' ? colors.info : colors.primary;
                                        const chipBg = meta.tone === 'info' ? colors.infoBg : colors.primaryBg;

                                        return (
                                            <TouchableOpacity
                                                key={wallet.id}
                                                style={[
                                                    styles.categoryChip,
                                                    active
                                                        ? {
                                                              backgroundColor: chipBg,
                                                              borderColor: chipColor,
                                                          }
                                                        : null,
                                                ]}
                                                onPress={() => setSelectedWalletId(wallet.id)}
                                                accessibilityRole="button"
                                                accessibilityLabel={wallet.name}
                                                accessibilityState={{ selected: active }}
                                            >
                                                <MaterialCommunityIcons
                                                    name={meta.icon as any}
                                                    size={16}
                                                    color={active ? chipColor : colors.textSecondary}
                                                />
                                                <Text
                                                    style={[
                                                        styles.categoryChipText,
                                                        active
                                                            ? { color: chipColor, fontFamily: FontFamily.bodyBold }
                                                            : null,
                                                    ]}
                                                >
                                                    {wallet.name}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </View>

                            <View style={styles.inputBlock}>
                                <Text style={styles.inputLabel}>Kategori pengeluaran</Text>
                                <View style={styles.categoryWrap}>
                                {expenseCategories.map((category) => {
                                    const active = selectedCategory === category.id;
                                    return (
                                        <TouchableOpacity
                                            key={category.id}
                                            style={[
                                                styles.categoryChip,
                                                active
                                                    ? {
                                                          backgroundColor: `${category.color}18`,
                                                          borderColor: category.color,
                                                      }
                                                    : null,
                                            ]}
                                            onPress={() => setSelectedCategory(category.id)}
                                            accessibilityRole="button"
                                            accessibilityLabel={category.name}
                                            accessibilityState={{ selected: active }}
                                        >
                                            <MaterialCommunityIcons
                                                name={category.icon as any}
                                                size={16}
                                                color={active ? category.color : colors.textSecondary}
                                            />
                                            <Text
                                                style={[
                                                    styles.categoryChipText,
                                                    active ? { color: category.color, fontFamily: FontFamily.bodyBold } : null,
                                                ]}
                                            >
                                                {category.name}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                                </View>
                            </View>

                            <View style={styles.inputBlock}>
                                <Text style={styles.inputLabel}>Nominal anggaran</Text>
                                <View style={styles.currencyInput}>
                                    <Text style={styles.currencyPrefix}>Rp</Text>
                                    <TextInput
                                        style={styles.currencyField}
                                        value={amountInput}
                                        onChangeText={(value) => setAmountInput(formatInputRupiah(value))}
                                        keyboardType="numeric"
                                        placeholder="0"
                                        placeholderTextColor={colors.textDisabled}
                                    />
                                </View>
                            </View>

                            <View style={styles.formActions}>
                                <Button label="Batal" onPress={resetForm} variant="outline" style={{ flex: 1 }} />
                                <Button
                                    label={isEditingExisting ? 'Simpan anggaran' : 'Aktifkan anggaran'}
                                    onPress={handleSave}
                                    variant="primary"
                                    style={{ flex: 1 }}
                                />
                            </View>
                        </ScrollView>
                    </ContentPanel>
                </KeyboardAvoidingView>
            </Modal>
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
        modalOverlay: {
            flex: 1,
            justifyContent: 'flex-end',
            backgroundColor: colors.overlay,
            paddingHorizontal: 12,
            paddingTop: 32,
        },
        modalSheet: {
            maxHeight: '85%',
            borderBottomLeftRadius: 0,
            borderBottomRightRadius: 0,
        },
        modalScrollContent: {
            gap: 16,
        },
        categoryWrap: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 10,
        },
        categoryChip: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 12,
            paddingVertical: 10,
            borderRadius: BorderRadius.full,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
        },
        categoryChipText: {
            fontFamily: FontFamily.bodyMedium,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
        },
        inputBlock: {
            gap: 8,
        },
        inputLabel: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
            textTransform: 'uppercase',
            letterSpacing: 0.45,
            color: colors.textSecondary,
        },
        currencyInput: {
            flexDirection: 'row',
            alignItems: 'center',
            borderRadius: BorderRadius['3xl'],
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: 16,
        },
        currencyPrefix: {
            fontFamily: FontFamily.headingMedium,
            fontSize: FontSize.h3,
            color: colors.textSecondary,
            marginRight: 8,
        },
        currencyField: {
            flex: 1,
            paddingVertical: 16,
            fontFamily: FontFamily.headingMedium,
            fontSize: FontSize.h3,
            color: colors.textPrimary,
        },
        formActions: {
            flexDirection: 'row',
            gap: 12,
        },
        progressRail: {
            gap: 10,
        },
        progressTrack: {
            height: 10,
            borderRadius: BorderRadius.full,
            backgroundColor: colors.surfaceAlt,
            overflow: 'hidden',
        },
        progressFill: {
            height: '100%',
            borderRadius: BorderRadius.full,
        },
        progressMetaRow: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            gap: 12,
        },
        progressMeta: {
            fontFamily: FontFamily.bodyMedium,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
        },
        loadingWrap: {
            paddingVertical: 28,
            alignItems: 'center',
            justifyContent: 'center',
        },
        budgetList: {
            gap: 12,
        },
        budgetCard: {
            gap: 10,
            padding: 14,
            borderRadius: BorderRadius['3xl'],
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
        },
        budgetTopRow: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
        },
        budgetCopy: {
            flex: 1,
            gap: 4,
        },
        budgetBadgeRow: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 6,
            marginTop: 2,
        },
        budgetCategory: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textPrimary,
        },
        budgetAmount: {
            ...Typography.h4,
            color: colors.primary,
            marginTop: 2,
        },
        budgetActions: {
            flexDirection: 'row',
            gap: 14,
        },
        disabledAction: {
            opacity: 0.45,
        },
        budgetMetaRow: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            gap: 12,
        },
        budgetMeta: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
        },
    });
