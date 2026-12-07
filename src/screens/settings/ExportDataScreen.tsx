import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { useNavigation } from '@react-navigation/native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BorderRadius } from '../../constants/theme';
import { FontFamily, FontSize, Typography } from '../../constants/typography';
import { fetchSavingGoals } from '../../database/savingQueries';
import { fetchTransactions } from '../../database/transactionQueries';
import { fetchWallets } from '../../database/walletQueries';
import { useScreenLayout } from '../../hooks/useScreenLayout';
import { useAuthStore } from '../../store/useAuthStore';
import { useBudgetStore } from '../../store/useBudgetStore';
import { useCategoryStore } from '../../store/useCategoryStore';
import { useDebtStore } from '../../store/useDebtStore';
import { useProfileStore } from '../../store/useProfileStore';
import { useRecurringStore } from '../../store/useRecurringStore';
import { useSavingStore } from '../../store/useSavingStore';
import { useTheme } from '../../store/useThemeStore';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useWalletStore } from '../../store/useWalletStore';
import type { SavingGoal } from '../../types/saving';
import type { Transaction } from '../../types/transaction';
import { resolveCategoryByKey } from '../../utils/categoryResolver';
import { formatDateLong } from '../../utils/date';
import {
    BACKUP_TABLES,
    exportFullBackupToJSON,
    exportGoalsOnly,
    exportToCSV,
    exportToTXT,
    exportTransactionsOnly,
    exportTransactionsToPDF,
    restoreFullBackupPayload,
    validateBackupPayload,
    type BackupTableName,
    type ExportFormat,
    type RestoreMode,
} from '../../utils/exportData';
import { AppScreenHeader } from '../../components/common/AppScreenHeader';
import { Button } from '../../components/common/Button';
import { ContentPanel } from '../../components/common/ContentPanel';
import { ContextBadge } from '../../components/common/ContextBadge';
import { HeroSummaryCard } from '../../components/common/HeroSummaryCard';
import { ScreenShell } from '../../components/common/ScreenShell';
import { SectionHeader } from '../../components/common/SectionHeader';
import { SegmentedControl } from '../../components/common/SegmentedControl';

type ExportScope = 'all' | 'transactions' | 'goals';
type DateRangeFilter = 'month' | '3months' | 'year' | 'all';
type ReportExportFormat = Exclude<ExportFormat, 'json'>;

const RANGE_OPTIONS: Array<{ id: DateRangeFilter; label: string }> = [
    { id: 'month', label: 'Bulan Ini' },
    { id: '3months', label: '3 Bulan' },
    { id: 'year', label: 'Tahun Ini' },
    { id: 'all', label: 'Semua Waktu' },
];

const RANGE_LABELS: Record<DateRangeFilter, string> = {
    month: 'Bulan Ini',
    '3months': '3 Bulan',
    year: 'Tahun Ini',
    all: 'Semua Waktu',
};

const SCOPE_OPTIONS: Array<{
    id: ExportScope;
    title: string;
    description: string;
    icon: string;
}> = [
    {
        id: 'all',
        title: 'Semua data',
        description: 'Transaksi sesuai rentang waktu beserta seluruh target tabungan.',
        icon: 'database-export-outline',
    },
    {
        id: 'transactions',
        title: 'Hanya transaksi',
        description: 'Cocok untuk audit arus kas, pembukuan, atau analisis kategori.',
        icon: 'swap-horizontal',
    },
    {
        id: 'goals',
        title: 'Hanya target',
        description: 'Fokus pada progres tabungan, nominal target, dan status selesai.',
        icon: 'bullseye-arrow',
    },
];

const FORMAT_OPTIONS: Array<{
    id: ReportExportFormat;
    title: string;
    description: string;
    icon: string;
    tone: 'primary' | 'success' | 'info';
}> = [
    {
        id: 'csv',
        title: 'CSV (Spreadsheet)',
        description: 'Aman dari formula injection, siap dibuka di Excel atau Google Sheets.',
        icon: 'file-delimited-outline',
        tone: 'success',
    },
    {
        id: 'pdf',
        title: 'PDF (Laporan)',
        description: 'Dokumen ringkas dan rapi untuk dicetak atau dibagikan.',
        icon: 'file-pdf-box',
        tone: 'primary',
    },
    {
        id: 'txt',
        title: 'TXT (Ringkasan)',
        description: 'Teks polos ringan untuk arsip cepat atau catatan pribadi.',
        icon: 'file-document-outline',
        tone: 'info',
    },
];

const TABLE_LABELS: Record<BackupTableName, string> = {
    wallets: 'Dompet',
    transaction_categories: 'Kategori',
    transactions: 'Transaksi',
    budgets: 'Anggaran',
    saving_goals: 'Target tabungan',
    saving_logs: 'Log tabungan',
    debts: 'Utang & piutang',
    debt_payments: 'Pembayaran utang',
    recurring_transactions: 'Transaksi berulang',
    receipts: 'Metadata struk',
};

function getRangeBounds(range: DateRangeFilter): { startDate?: number; endDate?: number } {
    if (range === 'all') return {};

    const now = new Date();
    const endDate = now.getTime();
    const start = new Date(now.getTime());

    if (range === 'month') {
        start.setDate(1);
    } else if (range === '3months') {
        start.setMonth(start.getMonth() - 3);
    } else if (range === 'year') {
        start.setMonth(0);
        start.setDate(1);
    }

    start.setHours(0, 0, 0, 0);
    return { startDate: start.getTime(), endDate };
}

export function ExportDataScreen() {
    const navigation = useNavigation();
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const { contentBottomSpacing } = useScreenLayout();

    const activeProfileId = useProfileStore((state) => state.activeProfileId);
    const user = useAuthStore((state) => state.user);
    const categories = useCategoryStore((state) => state.categories);
    const loadCategories = useCategoryStore((state) => state.loadCategories);

    const [selectedRange, setSelectedRange] = useState<DateRangeFilter>('month');
    const [selectedScope, setSelectedScope] = useState<ExportScope>('all');
    const [activeAction, setActiveAction] = useState<string | null>(null);
    const [isLoadingCounts, setIsLoadingCounts] = useState(true);
    const [transactions, setTransactions] = useState<Transaction[]>([]);
    const [goals, setGoals] = useState<SavingGoal[]>([]);

    // Restore JSON modal state
    const [restoreModalVisible, setRestoreModalVisible] = useState(false);
    const [restoreInput, setRestoreInput] = useState('');
    const [restoreMode, setRestoreMode] = useState<RestoreMode>('merge');
    const [isRestoring, setIsRestoring] = useState(false);

    useEffect(() => {
        if (categories.length === 0) {
            loadCategories();
        }
    }, [categories.length, loadCategories]);

    const querySqliteExportData = useCallback(
        async (range: DateRangeFilter) => {
            const { startDate, endDate } = getRangeBounds(range);
            const profileId = activeProfileId || undefined;
            const userEmail = user?.email || undefined;

            const txFilter =
                startDate !== undefined && endDate !== undefined
                    ? {
                          period: 'custom' as const,
                          startDate,
                          endDate,
                          profile_id: profileId,
                          userEmail,
                      }
                    : {
                          profile_id: profileId,
                          userEmail,
                      };

            const [fetchedTx, fetchedGoals, fetchedWallets] = await Promise.all([
                fetchTransactions(txFilter),
                fetchSavingGoals('all', profileId, userEmail),
                fetchWallets(profileId, userEmail),
            ]);

            return { fetchedTx, fetchedGoals, fetchedWallets };
        },
        [activeProfileId, user?.email],
    );

    const loadExportPreview = useCallback(async () => {
        setIsLoadingCounts(true);
        try {
            const { fetchedTx, fetchedGoals } = await querySqliteExportData(selectedRange);
            setTransactions(fetchedTx);
            setGoals(fetchedGoals);
        } catch (error) {
            console.error('Failed to query SQLite for export preview:', error);
        } finally {
            setIsLoadingCounts(false);
        }
    }, [querySqliteExportData, selectedRange]);

    useEffect(() => {
        loadExportPreview();
    }, [loadExportPreview]);

    const selectedScopeLabel = useMemo(
        () => SCOPE_OPTIONS.find((option) => option.id === selectedScope)?.title ?? 'Semua data',
        [selectedScope],
    );

    const selectedRangeLabel = RANGE_LABELS[selectedRange];

    const restoreValidation = useMemo(() => {
        if (!restoreInput.trim()) return null;
        return validateBackupPayload(restoreInput);
    }, [restoreInput]);

    const handleExport = async (format: ReportExportFormat) => {
        if (activeAction) return;

        setActiveAction(format);
        try {
            // Baca ulang langsung dari SQLite tanpa batas 500 baris UI agar hasil selalu akurat.
            const { fetchedTx, fetchedGoals, fetchedWallets } =
                await querySqliteExportData(selectedRange);
            const freshWalletNames: Record<string, string> = {};
            for (const wallet of fetchedWallets) {
                freshWalletNames[wallet.id] = wallet.name;
            }

            const resolveCategoryName = (key: string) =>
                resolveCategoryByKey(key, categories)?.name ?? key;

            if (format === 'pdf') {
                if (selectedScope === 'transactions' && fetchedTx.length === 0) {
                    Alert.alert('Info', 'Tidak ada transaksi pada rentang waktu ini untuk diekspor.');
                    return;
                }
                if (selectedScope === 'goals' && fetchedGoals.length === 0) {
                    Alert.alert('Info', 'Tidak ada target tabungan untuk diekspor.');
                    return;
                }
                if (
                    selectedScope === 'all' &&
                    fetchedTx.length === 0 &&
                    fetchedGoals.length === 0
                ) {
                    Alert.alert('Info', 'Belum ada data pada rentang waktu ini untuk diekspor.');
                    return;
                }

                await exportTransactionsToPDF({
                    transactions: selectedScope === 'goals' ? [] : fetchedTx,
                    goals: selectedScope === 'transactions' ? [] : fetchedGoals,
                    periodLabel: selectedRangeLabel,
                    userName: user?.name,
                    walletNames: freshWalletNames,
                    resolveCategoryName,
                });
                return;
            }

            const exportData = {
                version: 2,
                exportedAt: Date.now(),
                transactions: fetchedTx,
                goals: fetchedGoals,
            };

            if (selectedScope === 'all') {
                if (format === 'csv') await exportToCSV(exportData);
                if (format === 'txt') await exportToTXT(exportData);
            } else if (selectedScope === 'transactions') {
                await exportTransactionsOnly(fetchedTx, format);
            } else {
                await exportGoalsOnly(fetchedGoals, format);
            }
        } finally {
            setActiveAction(null);
        }
    };

    const handleFullBackup = async () => {
        if (activeAction) return;
        setActiveAction('full-backup');
        try {
            await exportFullBackupToJSON();
        } finally {
            setActiveAction(null);
        }
    };

    const refreshAllStoresAfterRestore = async () => {
        const walletStore = useWalletStore.getState();
        const txStore = useTransactionStore.getState();
        const savingStore = useSavingStore.getState();
        const budgetStore = useBudgetStore.getState();
        const debtStore = useDebtStore.getState();
        const categoryStore = useCategoryStore.getState();
        const recurringStore = useRecurringStore.getState();

        await Promise.allSettled([
            walletStore.loadWallets(),
            txStore.loadTransactions(),
            txStore.loadRecent(),
            txStore.refreshSummary(),
            txStore.loadStreak(),
            savingStore.loadGoals(),
            budgetStore.loadBudgets(),
            debtStore.loadDebts(),
            debtStore.loadSummary(),
            categoryStore.loadCategories(),
            recurringStore.loadRecurringTransactions(),
            loadExportPreview(),
        ]);
    };

    const executeRestore = async () => {
        if (!restoreValidation || !restoreValidation.valid || isRestoring) return;

        setIsRestoring(true);
        try {
            const { restoredRows } = await restoreFullBackupPayload(
                restoreValidation.payload,
                restoreMode,
            );
            await refreshAllStoresAfterRestore();
            setRestoreModalVisible(false);
            setRestoreInput('');
            Alert.alert(
                'Pemulihan Berhasil',
                `${restoredRows} baris data berhasil dipulihkan ke database lokal.`,
            );
        } catch (error) {
            console.error('Failed to restore backup payload:', error);
            Alert.alert(
                'Gagal Memulihkan',
                error instanceof Error
                    ? error.message
                    : 'Terjadi kesalahan saat memulihkan cadangan JSON.',
            );
        } finally {
            setIsRestoring(false);
        }
    };

    const handleConfirmRestore = () => {
        if (!restoreValidation || !restoreValidation.valid || isRestoring) return;

        const isReplace = restoreMode === 'replace';
        Alert.alert(
            isReplace ? 'Timpa Semua Data Lokal?' : 'Pulihkan & Gabungkan Data?',
            isReplace
                ? `Seluruh data lokal saat ini akan dihapus dan diganti dengan ${restoreValidation.totalRows} baris dari cadangan ini. Tindakan ini tidak bisa dibatalkan.`
                : `${restoreValidation.totalRows} baris dari cadangan akan digabungkan ke database lokal (baris dengan ID sama akan diperbarui). Lanjutkan?`,
            [
                { text: 'Batal', style: 'cancel' },
                {
                    text: isReplace ? 'Ya, Timpa Data' : 'Ya, Pulihkan',
                    style: isReplace ? 'destructive' : 'default',
                    onPress: () => {
                        void executeRestore();
                    },
                },
            ],
        );
    };

    const readyItemCount =
        selectedScope === 'all'
            ? transactions.length + goals.length
            : selectedScope === 'transactions'
              ? transactions.length
              : goals.length;

    return (
        <ScreenShell topInset={false} bottomInset surfaceVariant="alt">
            <AppScreenHeader
                title="Ekspor & cadangan"
                subtitle="Baca langsung dari database lokal, ekspor laporan aman, atau pulihkan cadangan JSON."
                showBack
                onBackPress={() => navigation.goBack()}
                variant="transparent"
            />

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[styles.content, { paddingBottom: contentBottomSpacing }]}
            >
                <HeroSummaryCard
                    eyebrow={`Database Lokal · ${selectedRangeLabel}`}
                    title="Data siap diekspor & dicadangkan"
                    value={isLoadingCounts ? 'Memuat...' : `${readyItemCount} item`}
                    description="Seluruh data dibaca langsung dari SQLite tanpa batas filter layar transaksi."
                    icon="database-export-outline"
                    badges={
                        <>
                            <ContextBadge
                                icon="swap-horizontal"
                                label={`${transactions.length} transaksi`}
                                inverse
                            />
                            <ContextBadge
                                icon="bullseye-arrow"
                                label={`${goals.length} target`}
                                inverse
                            />
                        </>
                    }
                />

                <ContentPanel>
                    <SectionHeader
                        title="Cadangan penuh & pemulihan (JSON)"
                        subtitle="Mencakup seluruh 10 tabel utama: dompet, kategori, transaksi, anggaran, target tabungan, utang, transaksi berulang, dan struk."
                    />

                    <View style={styles.formatList}>
                        <TouchableOpacity
                            style={styles.formatOption}
                            onPress={handleFullBackup}
                            disabled={Boolean(activeAction)}
                            accessibilityRole="button"
                            accessibilityLabel="Cadangkan Penuh JSON"
                        >
                            <View style={[styles.formatIcon, { backgroundColor: colors.primaryBg }]}>
                                {activeAction === 'full-backup' ? (
                                    <ActivityIndicator size="small" color={colors.primary} />
                                ) : (
                                    <MaterialCommunityIcons
                                        name="code-json"
                                        size={24}
                                        color={colors.primary}
                                    />
                                )}
                            </View>
                            <View style={styles.formatCopy}>
                                <Text style={styles.formatTitle}>Cadangkan Penuh (JSON)</Text>
                                <Text style={styles.formatDescription}>
                                    Ekspor satu berkas JSON utuh (skema v16) untuk pindah perangkat atau arsip aman.
                                </Text>
                            </View>
                            <MaterialCommunityIcons
                                name="arrow-top-right"
                                size={18}
                                color={colors.textSecondary}
                            />
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={styles.formatOption}
                            onPress={() => setRestoreModalVisible(true)}
                            disabled={Boolean(activeAction)}
                            accessibilityRole="button"
                            accessibilityLabel="Pulihkan Cadangan JSON"
                        >
                            <View style={[styles.formatIcon, { backgroundColor: colors.infoBg }]}>
                                <MaterialCommunityIcons
                                    name="database-import-outline"
                                    size={24}
                                    color={colors.info}
                                />
                            </View>
                            <View style={styles.formatCopy}>
                                <Text style={styles.formatTitle}>Pulihkan Cadangan (JSON)</Text>
                                <Text style={styles.formatDescription}>
                                    Tempel isi berkas cadangan JSON, pratinjau jumlah data, lalu pulihkan secara atomik.
                                </Text>
                            </View>
                            <MaterialCommunityIcons
                                name="arrow-top-right"
                                size={18}
                                color={colors.textSecondary}
                            />
                        </TouchableOpacity>
                    </View>
                </ContentPanel>

                <ContentPanel>
                    <SectionHeader
                        title="Rentang tanggal transaksi"
                        subtitle="Rentang ini digunakan untuk ekspor laporan CSV, PDF, dan TXT."
                    />

                    <SegmentedControl
                        value={selectedRange}
                        onChange={setSelectedRange}
                        scrollable
                        options={RANGE_OPTIONS}
                    />
                </ContentPanel>

                <ContentPanel>
                    <SectionHeader
                        title="Cakupan ekspor laporan"
                        subtitle="Pilih data yang ingin disertakan dalam berkas CSV, PDF, atau TXT."
                    />

                    <View style={styles.scopeList}>
                        {SCOPE_OPTIONS.map((option) => {
                            const active = selectedScope === option.id;
                            return (
                                <TouchableOpacity
                                    key={option.id}
                                    style={[
                                        styles.scopeOption,
                                        active ? styles.scopeOptionActive : null,
                                    ]}
                                    onPress={() => setSelectedScope(option.id)}
                                    accessibilityRole="button"
                                    accessibilityState={{ selected: active }}
                                >
                                    <View
                                        style={[
                                            styles.scopeIcon,
                                            active ? styles.scopeIconActive : null,
                                        ]}
                                    >
                                        <MaterialCommunityIcons
                                            name={option.icon as any}
                                            size={22}
                                            color={active ? colors.primary : colors.textSecondary}
                                        />
                                    </View>
                                    <View style={styles.scopeCopy}>
                                        <Text style={styles.scopeTitle}>{option.title}</Text>
                                        <Text style={styles.scopeDescription}>
                                            {option.description}
                                        </Text>
                                    </View>
                                    {active ? (
                                        <MaterialCommunityIcons
                                            name="check-circle"
                                            size={22}
                                            color={colors.primary}
                                        />
                                    ) : null}
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                </ContentPanel>

                <ContentPanel>
                    <SectionHeader
                        title="Format laporan siap ekspor"
                        subtitle="Setiap kartu langsung mengekspor hasil query SQLite sesuai rentang dan cakupan aktif."
                    />

                    <View style={styles.badgeRow}>
                        <ContextBadge icon="calendar-range" label={selectedRangeLabel} tone="primary" />
                        <ContextBadge icon="database-outline" label={selectedScopeLabel} tone="neutral" />
                    </View>

                    <View style={styles.formatList}>
                        {FORMAT_OPTIONS.map((option) => {
                            const isBusy = activeAction === option.id;
                            const toneColor =
                                option.tone === 'success'
                                    ? colors.success
                                    : option.tone === 'info'
                                      ? colors.info
                                      : colors.primary;
                            const toneBg =
                                option.tone === 'success'
                                    ? colors.successBg
                                    : option.tone === 'info'
                                      ? colors.infoBg
                                      : colors.primaryBg;

                            return (
                                <TouchableOpacity
                                    key={option.id}
                                    style={styles.formatOption}
                                    onPress={() => handleExport(option.id)}
                                    disabled={Boolean(activeAction)}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Ekspor ${option.title}`}
                                >
                                    <View style={[styles.formatIcon, { backgroundColor: toneBg }]}>
                                        {isBusy ? (
                                            <ActivityIndicator size="small" color={toneColor} />
                                        ) : (
                                            <MaterialCommunityIcons
                                                name={option.icon as any}
                                                size={24}
                                                color={toneColor}
                                            />
                                        )}
                                    </View>
                                    <View style={styles.formatCopy}>
                                        <Text style={styles.formatTitle}>{option.title}</Text>
                                        <Text style={styles.formatDescription}>
                                            {option.description}
                                        </Text>
                                    </View>
                                    <MaterialCommunityIcons
                                        name="arrow-top-right"
                                        size={18}
                                        color={colors.textSecondary}
                                    />
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                </ContentPanel>

                <ContentPanel compact>
                    <View style={styles.summaryRow}>
                        <View style={styles.summaryItem}>
                            <Text style={styles.summaryLabel}>Rentang aktif</Text>
                            <Text style={styles.summaryValue}>{selectedRangeLabel}</Text>
                        </View>
                        <View style={styles.summaryDivider} />
                        <View style={styles.summaryItem}>
                            <Text style={styles.summaryLabel}>Siap diekspor</Text>
                            <Text style={styles.summaryValue}>
                                {isLoadingCounts ? '...' : `${readyItemCount} item`}
                            </Text>
                        </View>
                    </View>
                </ContentPanel>
            </ScrollView>

            <Modal
                visible={restoreModalVisible}
                animationType="slide"
                transparent
                onRequestClose={() => !isRestoring && setRestoreModalVisible(false)}
            >
                <KeyboardAvoidingView
                    style={styles.modalBackdrop}
                    behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                >
                    <View style={styles.modalSheet}>
                        <View style={styles.modalHeader}>
                            <View style={styles.modalTitleWrap}>
                                <Text style={styles.modalTitle}>Pulihkan Cadangan JSON</Text>
                                <Text style={styles.modalSubtitle}>
                                    Tempel isi berkas cadangan Tabungin untuk memverifikasi data sebelum dipulihkan.
                                </Text>
                            </View>
                            <TouchableOpacity
                                style={styles.modalCloseButton}
                                onPress={() => !isRestoring && setRestoreModalVisible(false)}
                                disabled={isRestoring}
                                accessibilityRole="button"
                                accessibilityLabel="Tutup modal pemulihan"
                            >
                                <MaterialCommunityIcons
                                    name="close"
                                    size={20}
                                    color={colors.textSecondary}
                                />
                            </TouchableOpacity>
                        </View>

                        <ScrollView
                            showsVerticalScrollIndicator={false}
                            keyboardShouldPersistTaps="handled"
                            contentContainerStyle={styles.modalBody}
                        >
                            <View style={styles.inputLabelRow}>
                                <Text style={styles.inputLabel}>Konten JSON cadangan</Text>
                                {restoreInput.length > 0 ? (
                                    <TouchableOpacity
                                        onPress={() => setRestoreInput('')}
                                        disabled={isRestoring}
                                        accessibilityRole="button"
                                        accessibilityLabel="Bersihkan teks JSON"
                                    >
                                        <Text style={styles.clearActionText}>Bersihkan</Text>
                                    </TouchableOpacity>
                                ) : null}
                            </View>

                            <TextInput
                                style={styles.jsonInput}
                                value={restoreInput}
                                onChangeText={setRestoreInput}
                                placeholder='Tempel JSON cadangan di sini (mis. {"format":"tabungin-backup",...})'
                                placeholderTextColor={colors.textTertiary}
                                multiline
                                textAlignVertical="top"
                                autoCapitalize="none"
                                autoCorrect={false}
                                editable={!isRestoring}
                                accessibilityLabel="Input teks cadangan JSON"
                            />

                            {restoreValidation && !restoreValidation.valid ? (
                                <View style={styles.errorBox}>
                                    <MaterialCommunityIcons
                                        name="alert-circle-outline"
                                        size={18}
                                        color={colors.danger}
                                    />
                                    <Text style={styles.errorBoxText}>{restoreValidation.error}</Text>
                                </View>
                            ) : null}

                            {restoreValidation && restoreValidation.valid ? (
                                <View style={styles.previewBox}>
                                    <View style={styles.previewHeader}>
                                        <MaterialCommunityIcons
                                            name="shield-check-outline"
                                            size={18}
                                            color={colors.success}
                                        />
                                        <Text style={styles.previewTitle}>
                                            Cadangan valid · {restoreValidation.totalRows} baris
                                        </Text>
                                    </View>
                                    <Text style={styles.previewMeta}>
                                        Skema v{restoreValidation.payload.schemaVersion} · Diekspor{' '}
                                        {formatDateLong(restoreValidation.payload.exportedAt)}
                                    </Text>
                                    <View style={styles.previewGrid}>
                                        {BACKUP_TABLES.filter(
                                            (table) => restoreValidation.counts[table] > 0,
                                        ).map((table) => (
                                            <View key={table} style={styles.previewPill}>
                                                <Text style={styles.previewPillText}>
                                                    {TABLE_LABELS[table]}: {restoreValidation.counts[table]}
                                                </Text>
                                            </View>
                                        ))}
                                    </View>
                                </View>
                            ) : null}

                            <View style={styles.modeSection}>
                                <Text style={styles.inputLabel}>Mode pemulihan</Text>
                                <TouchableOpacity
                                    style={[
                                        styles.modeOption,
                                        restoreMode === 'merge' ? styles.modeOptionActive : null,
                                    ]}
                                    onPress={() => setRestoreMode('merge')}
                                    disabled={isRestoring}
                                    accessibilityRole="button"
                                    accessibilityState={{ selected: restoreMode === 'merge' }}
                                >
                                    <View style={styles.modeCopy}>
                                        <Text style={styles.modeTitle}>Gabungkan (Aman)</Text>
                                        <Text style={styles.modeDescription}>
                                            Menambahkan data baru dan memperbarui baris dengan ID sama tanpa menghapus data lokal lain.
                                        </Text>
                                    </View>
                                    {restoreMode === 'merge' ? (
                                        <MaterialCommunityIcons
                                            name="check-circle"
                                            size={20}
                                            color={colors.primary}
                                        />
                                    ) : null}
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={[
                                        styles.modeOption,
                                        restoreMode === 'replace' ? styles.modeOptionDanger : null,
                                    ]}
                                    onPress={() => setRestoreMode('replace')}
                                    disabled={isRestoring}
                                    accessibilityRole="button"
                                    accessibilityState={{ selected: restoreMode === 'replace' }}
                                >
                                    <View style={styles.modeCopy}>
                                        <Text style={styles.modeTitle}>Timpa Data Lokal</Text>
                                        <Text style={styles.modeDescription}>
                                            Menghapus seluruh isi 10 tabel lokal terlebih dahulu lalu menggantinya dengan cadangan ini.
                                        </Text>
                                    </View>
                                    {restoreMode === 'replace' ? (
                                        <MaterialCommunityIcons
                                            name="alert-outline"
                                            size={20}
                                            color={colors.danger}
                                        />
                                    ) : null}
                                </TouchableOpacity>
                            </View>
                        </ScrollView>

                        <View style={styles.modalActions}>
                            <Button
                                label="Batal"
                                variant="outline"
                                onPress={() => setRestoreModalVisible(false)}
                                disabled={isRestoring}
                                style={styles.modalActionButton}
                            />
                            <Button
                                label={restoreMode === 'replace' ? 'Timpa & Pulihkan' : 'Pulihkan Data'}
                                variant={restoreMode === 'replace' ? 'danger' : 'primary'}
                                onPress={handleConfirmRestore}
                                disabled={!restoreValidation?.valid || isRestoring}
                                loading={isRestoring}
                                style={styles.modalActionButton}
                            />
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>
        </ScreenShell>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        content: {
            paddingHorizontal: 20,
            gap: 18,
        },
        scopeList: {
            gap: 10,
        },
        scopeOption: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            borderRadius: BorderRadius['3xl'],
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: 14,
            paddingVertical: 14,
        },
        scopeOptionActive: {
            borderColor: colors.primary,
            backgroundColor: colors.primaryBg,
        },
        scopeIcon: {
            width: 44,
            height: 44,
            borderRadius: BorderRadius.xl,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.surfaceAlt,
        },
        scopeIconActive: {
            backgroundColor: colors.surface,
        },
        scopeCopy: {
            flex: 1,
        },
        scopeTitle: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textPrimary,
        },
        scopeDescription: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            lineHeight: 18,
            color: colors.textSecondary,
            marginTop: 2,
        },
        badgeRow: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
        },
        formatList: {
            gap: 10,
        },
        formatOption: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            borderRadius: BorderRadius['3xl'],
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: 14,
            paddingVertical: 14,
        },
        formatIcon: {
            width: 44,
            height: 44,
            borderRadius: BorderRadius.xl,
            alignItems: 'center',
            justifyContent: 'center',
        },
        formatCopy: {
            flex: 1,
        },
        formatTitle: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textPrimary,
        },
        formatDescription: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            lineHeight: 18,
            color: colors.textSecondary,
            marginTop: 2,
        },
        summaryRow: {
            flexDirection: 'row',
            alignItems: 'stretch',
        },
        summaryItem: {
            flex: 1,
            gap: 4,
        },
        summaryDivider: {
            width: 1,
            marginHorizontal: 14,
            backgroundColor: colors.divider,
        },
        summaryLabel: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
        },
        summaryValue: {
            ...Typography.h4,
            color: colors.textPrimary,
        },
        modalBackdrop: {
            flex: 1,
            backgroundColor: colors.overlay,
            justifyContent: 'flex-end',
        },
        modalSheet: {
            maxHeight: '88%',
            backgroundColor: colors.surfaceElevated,
            borderTopLeftRadius: BorderRadius['4xl'],
            borderTopRightRadius: BorderRadius['4xl'],
            borderTopWidth: 1,
            borderColor: colors.border,
            paddingHorizontal: 20,
            paddingTop: 20,
            paddingBottom: 24,
            gap: 14,
        },
        modalHeader: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: 12,
        },
        modalTitleWrap: {
            flex: 1,
            gap: 4,
        },
        modalTitle: {
            ...Typography.h3,
            color: colors.textPrimary,
        },
        modalSubtitle: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            lineHeight: 18,
            color: colors.textSecondary,
        },
        modalCloseButton: {
            width: 40,
            height: 40,
            borderRadius: BorderRadius.xl,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.surfaceAlt,
        },
        modalBody: {
            gap: 14,
            paddingBottom: 8,
        },
        inputLabelRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
        },
        inputLabel: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
            color: colors.textPrimary,
        },
        clearActionText: {
            fontFamily: FontFamily.bodyMedium,
            fontSize: FontSize.caption,
            color: colors.primary,
        },
        jsonInput: {
            minHeight: 132,
            maxHeight: 200,
            borderRadius: BorderRadius['2xl'],
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.formFieldBg,
            paddingHorizontal: 14,
            paddingVertical: 12,
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textPrimary,
        },
        errorBox: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: 8,
            borderRadius: BorderRadius['2xl'],
            borderWidth: 1,
            borderColor: colors.danger,
            backgroundColor: colors.dangerBg,
            padding: 12,
        },
        errorBoxText: {
            flex: 1,
            fontFamily: FontFamily.bodyMedium,
            fontSize: FontSize.caption,
            lineHeight: 18,
            color: colors.danger,
        },
        previewBox: {
            gap: 8,
            borderRadius: BorderRadius['2xl'],
            borderWidth: 1,
            borderColor: colors.success,
            backgroundColor: colors.successBg,
            padding: 12,
        },
        previewHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
        },
        previewTitle: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textPrimary,
        },
        previewMeta: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
        },
        previewGrid: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 6,
        },
        previewPill: {
            borderRadius: BorderRadius.full,
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
            paddingHorizontal: 10,
            paddingVertical: 4,
        },
        previewPillText: {
            fontFamily: FontFamily.bodyMedium,
            fontSize: FontSize.label,
            color: colors.textPrimary,
        },
        modeSection: {
            gap: 10,
        },
        modeOption: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            borderRadius: BorderRadius['2xl'],
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            padding: 12,
        },
        modeOptionActive: {
            borderColor: colors.primary,
            backgroundColor: colors.primaryBg,
        },
        modeOptionDanger: {
            borderColor: colors.danger,
            backgroundColor: colors.dangerBg,
        },
        modeCopy: {
            flex: 1,
            gap: 2,
        },
        modeTitle: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textPrimary,
        },
        modeDescription: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            lineHeight: 17,
            color: colors.textSecondary,
        },
        modalActions: {
            flexDirection: 'row',
            gap: 10,
        },
        modalActionButton: {
            flex: 1,
        },
    });
