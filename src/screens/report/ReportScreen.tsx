import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BorderRadius } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import type { CategorySummary, MonthlySummary } from '../../types/transaction';
import type { ReportNavigationProp } from '../../types/navigation';
import { formatCurrency } from '../../utils/currency';
import { resolveCategoryByKey } from '../../utils/categoryResolver';
import { useScreenLayout } from '../../hooks/useScreenLayout';
import { useInsights } from '../../hooks/useInsights';
import { useCategoryStore } from '../../store/useCategoryStore';
import { useTheme } from '../../store/useThemeStore';
import { useTransactionStore } from '../../store/useTransactionStore';
import { AppScreenHeader } from '../../components/common/AppScreenHeader';
import { ContextBadge } from '../../components/common/ContextBadge';
import { ContextHeaderButton } from '../../components/common/ContextHeaderButton';
import { HeroSummaryCard } from '../../components/common/HeroSummaryCard';
import { InsightCard } from '../../components/common/InsightCard';
import { ScreenShell } from '../../components/common/ScreenShell';
import { SectionHeader } from '../../components/common/SectionHeader';
import { SegmentedControl } from '../../components/common/SegmentedControl';
import { EmptyState } from '../../components/common/EmptyState';

type PeriodFilter = 'month' | '3months' | '6months' | 'year';

const PERIOD_OPTIONS: Array<{ id: PeriodFilter; label: string }> = [
    { id: 'month', label: 'Bulan ini' },
    { id: '3months', label: '3 bulan' },
    { id: '6months', label: '6 bulan' },
    { id: 'year', label: 'Tahun ini' },
];
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];

function getPeriodDates(period: PeriodFilter) {
    const now = new Date();
    const end = now.getTime();
    const start = new Date();
    if (period === 'month') start.setDate(1);
    else if (period === '3months') start.setMonth(start.getMonth() - 3);
    else if (period === '6months') start.setMonth(start.getMonth() - 6);
    else {
        start.setMonth(0);
        start.setDate(1);
    }
    start.setHours(0, 0, 0, 0);
    return { start: start.getTime(), end };
}

// Warna untuk HTML laporan. String ini dirender oleh expo-print di luar
// React Native, jadi tidak bisa memakai token tema — karena itu ditulis
// sebagai konstanta bernama, bukan hex inline (P3-01).
const REPORT_BORDER = '#D8DEE6';
const REPORT_TEXT = '#111827';

function generateHTMLReport(
    expenseCategories: CategorySummary[],
    incomeCategories: CategorySummary[],
    totalIncome: number,
    totalExpense: number,
    period: PeriodFilter,
) {
    const headerCell = `text-align:left; border-bottom:1px solid ${REPORT_BORDER}; padding:8px;`;
    const rows = expenseCategories
        .map((item) => `<tr><td>${item.category}</td><td>Pengeluaran</td><td>${formatCurrency(item.total)}</td></tr>`)
        .concat(incomeCategories.map((item) => `<tr><td>${item.category}</td><td>Pemasukan</td><td>${formatCurrency(item.total)}</td></tr>`))
        .join('');

    const periodLabel = PERIOD_OPTIONS.find((item) => item.id === period)?.label ?? period;

    return `
        <html>
            <body style="font-family: Arial, sans-serif; padding: 24px; color: ${REPORT_TEXT};">
                <h1>Laporan Tabungin</h1>
                <p>Periode: ${periodLabel}</p>
                <p>Total pemasukan: ${formatCurrency(totalIncome)}</p>
                <p>Total pengeluaran: ${formatCurrency(totalExpense)}</p>
                <p>Selisih: ${formatCurrency(totalIncome - totalExpense)}</p>
                <table style="width:100%; border-collapse: collapse; margin-top: 24px;">
                    <thead>
                        <tr>
                            <th style="${headerCell}">Kategori</th>
                            <th style="${headerCell}">Tipe</th>
                            <th style="${headerCell}">Nominal</th>
                        </tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            </body>
        </html>
    `;
}

export function ReportScreen() {
    const { colors } = useTheme();
    const { contentBottomSpacing } = useScreenLayout();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const navigation = useNavigation<ReportNavigationProp>();
    const { getCategorySummary, getMonthlyData } = useTransactionStore();
    const { categories, loadCategories } = useCategoryStore();
    const [period, setPeriod] = useState<PeriodFilter>('month');
    const [expenseCategories, setExpenseCategories] = useState<CategorySummary[]>([]);
    const [incomeCategories, setIncomeCategories] = useState<CategorySummary[]>([]);
    const [monthlyData, setMonthlyData] = useState<MonthlySummary[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isExporting, setIsExporting] = useState(false);
    const [selectedMonthIndex, setSelectedMonthIndex] = useState<number | null>(null);
    const { insights, isLoading: insightLoading } = useInsights();

    useEffect(() => {
        if (categories.length === 0) {
            loadCategories();
        }
    }, [categories.length, loadCategories]);

    useEffect(() => {
        const loadData = async () => {
            setIsLoading(true);
            try {
                const { start, end } = getPeriodDates(period);
                const [expense, income, monthly] = await Promise.all([
                    getCategorySummary('expense', start, end),
                    getCategorySummary('income', start, end),
                    getMonthlyData(),
                ]);
                setExpenseCategories(expense);
                setIncomeCategories(income);
                setMonthlyData(monthly);
            } finally {
                setIsLoading(false);
            }
        };

        loadData();
    }, [getCategorySummary, getMonthlyData, period]);

    const totalIncome = useMemo(() => incomeCategories.reduce((sum, item) => sum + item.total, 0), [incomeCategories]);
    const totalExpense = useMemo(() => expenseCategories.reduce((sum, item) => sum + item.total, 0), [expenseCategories]);
    const netBalance = totalIncome - totalExpense;
    const maxMonthly = Math.max(...monthlyData.map((item) => Math.max(item.totalIncome, item.totalExpense)), 1);

    const handleExportPDF = async () => {
        setIsExporting(true);
        try {
            const html = generateHTMLReport(expenseCategories, incomeCategories, totalIncome, totalExpense, period);
            const { uri } = await Print.printToFileAsync({ html });
            if (await Sharing.isAvailableAsync()) {
                await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Ekspor laporan Tabungin' });
            } else {
                Alert.alert('Berbagi tidak tersedia', 'Perangkat ini tidak mendukung dialog berbagi berkas.');
            }
        } catch (error) {
            console.error('Gagal ekspor PDF:', error);
            Alert.alert('Gagal mengekspor PDF', 'Terjadi kendala saat membuat laporan PDF. Silakan coba lagi.');
        } finally {
            setIsExporting(false);
        }
    };

    return (
        <ScreenShell topInset={false} bottomInset surfaceVariant="alt">
            <AppScreenHeader
                title="Laporan"
                subtitle="Snapshot, tren, dan breakdown utama untuk membaca ritme keuanganmu."
                rightSlot={
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <TouchableOpacity
                            style={styles.exportButton}
                            onPress={handleExportPDF}
                            disabled={isExporting}
                            accessibilityRole="button"
                            accessibilityLabel="Ekspor laporan PDF"
                            accessibilityHint="Bagikan laporan sebagai berkas PDF"
                        >
                            {isExporting ? (
                                <ActivityIndicator size="small" color={colors.primary} />
                            ) : (
                                <MaterialCommunityIcons name="file-pdf-box" size={22} color={colors.primary} />
                            )}
                        </TouchableOpacity>
                        <ContextHeaderButton />
                    </View>
                }
                variant="transparent"
            />

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[styles.content, { paddingBottom: contentBottomSpacing }]}
            >
                <HeroSummaryCard
                    eyebrow="Snapshot Periode"
                    title="Selisih kas pada periode terpilih"
                    value={`${netBalance >= 0 ? '+' : '-'}${formatCurrency(Math.abs(netBalance))}`}
                    description={netBalance >= 0 ? 'Kondisi masih surplus pada rentang waktu yang sedang dibaca.' : 'Pengeluaran lebih tinggi dari pemasukan pada periode ini.'}
                    icon="chart-areaspline"
                    badges={
                        <>
                            <ContextBadge icon="arrow-up-circle-outline" label={formatCurrency(totalIncome)} inverse />
                            <ContextBadge icon="arrow-down-circle-outline" label={formatCurrency(totalExpense)} inverse />
                        </>
                    }
                    tone={netBalance >= 0 ? 'primary' : 'warning'}
                />

                <View style={styles.periodCard}>
                    <SectionHeader
                        title="Pilih periode"
                        subtitle="Ubah horizon waktu supaya snapshot dan insight tetap relevan."
                    />
                    <SegmentedControl
                        value={period}
                        onChange={setPeriod}
                        scrollable
                        options={PERIOD_OPTIONS}
                    />
                </View>

                <View style={styles.insightList}>
                    <SectionHeader
                        title="Detail insight"
                        subtitle="Dibaca dari pola transaksi 6 bulan terakhir, bukan hanya periode yang dipilih di atas."
                        actionLabel="Buka layar detail"
                        onAction={() => navigation.navigate('InsightDetail')}
                    />

                    {insightLoading ? (
                        <EmptyState
                            icon="lightbulb-on-outline"
                            title="Menyiapkan insight"
                            description="Sedang membaca pola pengeluaran, tabungan, dan transaksi tak lazim."
                            compact
                        />
                    ) : insights.length === 0 ? (
                        <EmptyState
                            icon="lightbulb-on-outline"
                            title="Belum ada insight"
                            description="Tambahkan transaksi dulu supaya pola pengeluaran dan perkiraan bulan depan mulai terbentuk."
                            compact
                        />
                    ) : (
                        insights.map((insight) => <InsightCard key={insight.id} insight={insight} />)
                    )}
                </View>

                {isLoading ? (
                    <EmptyState icon="chart-box-outline" title="Menyiapkan laporan" description="Sedang memuat snapshot dan breakdown kategori." compact />
                ) : expenseCategories.length === 0 && incomeCategories.length === 0 ? (
                    <EmptyState
                        icon="chart-box-outline"
                        title="Belum ada data laporan"
                        description="Tambahkan transaksi dulu agar snapshot dan insight mulai terbentuk."
                    />
                ) : (
                    <>
                        <View style={styles.panel}>
                            <SectionHeader
                                title="Breakdown kategori"
                                subtitle="Kategori dengan dampak terbesar pada periode yang sedang dibaca."
                            />
                            {expenseCategories.slice(0, 5).map((item) => (
                                <View key={`expense-${item.category}`} style={styles.categoryRow}>
                                    <View style={styles.categoryCopy}>
                                        <Text style={styles.categoryTitle}>{resolveCategoryByKey(item.category, categories)?.name ?? item.category}</Text>
                                        <Text style={styles.categoryMeta}>Pengeluaran</Text>
                                    </View>
                                    <Text style={[styles.categoryAmount, { color: colors.danger }]}>{formatCurrency(item.total)}</Text>
                                </View>
                            ))}
                            {incomeCategories.slice(0, 3).map((item) => (
                                <View key={`income-${item.category}`} style={styles.categoryRow}>
                                    <View style={styles.categoryCopy}>
                                        <Text style={styles.categoryTitle}>{resolveCategoryByKey(item.category, categories)?.name ?? item.category}</Text>
                                        <Text style={styles.categoryMeta}>Pemasukan</Text>
                                    </View>
                                    <Text style={[styles.categoryAmount, { color: colors.success }]}>{formatCurrency(item.total)}</Text>
                                </View>
                            ))}
                        </View>

                        <View style={styles.panel}>
                            <SectionHeader
                                title="Tren bulanan"
                                subtitle="Perbandingan cepat pemasukan dan pengeluaran beberapa bulan terakhir."
                            />
                            <View style={{ flexDirection: 'row', gap: 16, marginBottom: 8 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                    <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: colors.success }} />
                                    <Text style={styles.categoryMeta}>Pemasukan</Text>
                                </View>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                    <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: colors.danger }} />
                                    <Text style={styles.categoryMeta}>Pengeluaran</Text>
                                </View>
                            </View>
                            {selectedMonthIndex !== null && monthlyData.slice(-6)[selectedMonthIndex] ? (
                                <View
                                    style={{
                                        backgroundColor: colors.surfaceAlt,
                                        borderColor: colors.border,
                                        borderWidth: 1,
                                        borderRadius: BorderRadius.xl,
                                        padding: 10,
                                        marginBottom: 10,
                                        gap: 4,
                                    }}
                                >
                                    <Text style={{ fontFamily: FontFamily.bodyBold, fontSize: FontSize.caption, color: colors.textPrimary }}>
                                        {MONTH_LABELS[Math.max(0, monthlyData.slice(-6)[selectedMonthIndex].month - 1)]}{' '}
                                        {monthlyData.slice(-6)[selectedMonthIndex].year}
                                    </Text>
                                    <Text style={{ fontFamily: FontFamily.body, fontSize: FontSize.caption, color: colors.textSecondary }}>
                                        Masuk: +{formatCurrency(monthlyData.slice(-6)[selectedMonthIndex].totalIncome)} · Keluar: -{formatCurrency(monthlyData.slice(-6)[selectedMonthIndex].totalExpense)}
                                    </Text>
                                </View>
                            ) : null}
                            <View style={styles.chartRow} accessibilityLabel="Grafik batang perbandingan pemasukan dan pengeluaran bulanan">
                                {monthlyData.slice(-6).map((month, index) => {
                                    const active = selectedMonthIndex === index;
                                    return (
                                        <TouchableOpacity
                                            key={`${month.month}-${index}`}
                                            style={[
                                                styles.chartGroup,
                                                active && {
                                                    backgroundColor: colors.primaryBg,
                                                    borderRadius: BorderRadius.lg,
                                                    paddingVertical: 4,
                                                },
                                            ]}
                                            onPress={() => setSelectedMonthIndex((cur) => (cur === index ? null : index))}
                                            accessibilityRole="button"
                                            accessibilityLabel={`Bulan ${MONTH_LABELS[Math.max(0, month.month - 1)]}, pemasukan ${formatCurrency(month.totalIncome)}, pengeluaran ${formatCurrency(month.totalExpense)}`}
                                        >
                                            <View style={styles.barPair}>
                                                <View
                                                    style={[
                                                        styles.chartBar,
                                                        {
                                                            height: Math.max((month.totalIncome / maxMonthly) * 110, 6),
                                                            backgroundColor: colors.success,
                                                        },
                                                    ]}
                                                />
                                                <View
                                                    style={[
                                                        styles.chartBar,
                                                        {
                                                            height: Math.max((month.totalExpense / maxMonthly) * 110, 6),
                                                            backgroundColor: colors.danger,
                                                        },
                                                    ]}
                                                />
                                            </View>
                                            <Text style={[styles.chartLabel, active && { color: colors.primary, fontFamily: FontFamily.bodyBold }]}>
                                                {MONTH_LABELS[Math.max(0, month.month - 1)]}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        </View>
                    </>
                )}
            </ScrollView>
        </ScreenShell>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        exportButton: {
            width: 44,
            height: 44,
            borderRadius: BorderRadius.xl,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.panelSurface,
            borderWidth: 1,
            borderColor: colors.border,
        },
        content: {
            paddingHorizontal: 20,
            gap: 18,
        },
        periodCard: {
            gap: 14,
            backgroundColor: colors.panelSurface,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: BorderRadius['4xl'],
            padding: 18,
        },
        panel: {
            backgroundColor: colors.panelSurface,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: BorderRadius['4xl'],
            padding: 18,
            gap: 12,
        },
        insightList: {
            gap: 12,
        },
        categoryRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            paddingVertical: 10,
            borderBottomWidth: 1,
            borderBottomColor: colors.divider,
        },
        categoryCopy: {
            flex: 1,
        },
        categoryTitle: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textPrimary,
        },
        categoryMeta: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
            marginTop: 3,
        },
        categoryAmount: {
            fontFamily: FontFamily.headingMedium,
            fontSize: FontSize.body,
        },
        chartRow: {
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: 10,
            minHeight: 150,
            paddingTop: 18,
        },
        chartGroup: {
            flex: 1,
            alignItems: 'center',
            gap: 8,
        },
        barPair: {
            flexDirection: 'row',
            alignItems: 'flex-end',
            gap: 4,
            height: 118,
        },
        chartBar: {
            width: 12,
            borderTopLeftRadius: BorderRadius.sm,
            borderTopRightRadius: BorderRadius.sm,
        },
        chartLabel: {
            fontFamily: FontFamily.bodyMedium,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
        },
    });
