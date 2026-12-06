// SparklineBentoTile — ubin arus kas (PRD §10.2 HOME-2).
//
// Menampilkan garis arus kas masuk/keluar untuk rentang 7H / 30H / 90H.
// Indikator segmen aktif memakai preset `fadeSwap` (MOT-2) supaya terasa
// "Flip" (PRD §9.3 #5) dengan varian reduced-motion.
import React, { useMemo } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BentoTile, type BentoTileWidth } from '../common/BentoGrid';
import { Sparkline } from '../charts/Sparkline';
import { useReducedMotion } from '../../motion';
import { fadeSwap, fadeSwapOut } from '../../motion/presets';
import { BorderRadius, Spacing } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { useScreenLayout } from '../../hooks/useScreenLayout';
import { formatRupiahShort } from '../../utils/currency';
import type { Transaction } from '../../types/transaction';

export type CashflowRange = '7H' | '30H' | '90H';

const RANGE_DAYS: Record<CashflowRange, number> = {
    '7H': 7,
    '30H': 30,
    '90H': 90,
};

const RANGES: CashflowRange[] = ['7H', '30H', '90H'];

export interface CashflowPoint {
    label: string;
    net: number;
}

interface SparklineBentoTileProps {
    transactions: Transaction[];
    /** Rentang aktif. Dikelola pemanggil (state di screen). */
    range: CashflowRange;
    onChangeRange?: (range: CashflowRange) => void;
    onPress?: () => void;
    /** Lebar ubin dalam grid; default span 2 (penuh). */
    width?: BentoTileWidth;
}

/**
 * Hitung net arus kas per bucket waktu dari daftar transaksi.
 *
 * `recentTransactions` sengaja dipakai apa adanya (PRD §12.1: presentation
 * layer saja, tanpa query database baru). Karena itu hasilnya adalah tren
 * "dari transaksi yang termuat", bukan agregasi total — label tile
 * mengatakannya secara eksplisit agar tidak menyesatkan.
 */
export function buildCashflowSeries(
    transactions: Transaction[],
    range: CashflowRange,
    bucketCount: number
): CashflowPoint[] {
    const days = RANGE_DAYS[range];
    const now = Date.now();
    const from = now - days * 24 * 60 * 60 * 1000;
    const bucketMs = (now - from) / bucketCount;

    const buckets = Array.from({ length: bucketCount }, (_, i) => ({
        start: from + i * bucketMs,
        end: from + (i + 1) * bucketMs,
        net: 0,
    }));

    for (const tx of transactions) {
        if (tx.date < from || tx.date > now) continue;
        const index = Math.min(
            bucketCount - 1,
            Math.max(0, Math.floor((tx.date - from) / bucketMs))
        );
        buckets[index]!.net += tx.type === 'income' ? tx.amount : -tx.amount;
    }

    return buckets.map((bucket, i) => ({
        label: `${i + 1}`,
        net: bucket.net,
    }));
}

export function SparklineBentoTile({
    transactions,
    range,
    onChangeRange,
    onPress,
    width = 'full',
}: SparklineBentoTileProps) {
    const { colors } = useTheme();
    const { horizontalPadding } = useScreenLayout();
    const { width: windowWidth } = useWindowDimensions();
    const reducedMotion = useReducedMotion();

    // Lebar sparkline mengikuti lebar ubin (span 2) dikurangi padding tile.
    const chartWidth = Math.max(120, windowWidth - horizontalPadding * 2 - Spacing.base * 2);
    const bucketCount = range === '7H' ? 7 : range === '30H' ? 15 : 12;

    const series = useMemo(
        () => buildCashflowSeries(transactions, range, bucketCount),
        [bucketCount, range, transactions]
    );

    const values = useMemo(() => series.map((p) => p.net), [series]);

    // HOME-5/A11Y: legenda "Masuk / Keluar" wajib mencerminkan RENTANG AKTIF,
    // bukan seluruh `recentTransactions` (dulu dihitung dari semua data —
    // tidak sinkron dengan sparkline di bawahnya). Karena rentangnya sama
    // dengan `buildCashflowSeries` (RANGE_DAYS), angka legenda dan garis
    // selalu membaca himpunan transaksi yang sama.
    const rangeTotals = useMemo(() => {
        const now = Date.now();
        const from = now - RANGE_DAYS[range] * 24 * 60 * 60 * 1000;
        let income = 0;
        let expense = 0;
        for (const t of transactions) {
            if (t.date < from || t.date > now) continue;
            if (t.type === 'income') income += t.amount;
            else expense += t.amount;
        }
        return { income, expense };
    }, [range, transactions]);
    const totalIncome = rangeTotals.income;
    const totalExpense = rangeTotals.expense;

    const minPoint = values.length ? Math.min(...values) : 0;
    const maxPoint = values.length ? Math.max(...values) : 0;

    return (
        <BentoTile
            width={width}
            variant="glass"
            onPress={onPress}
            accessibilityLabel={`Arus kas. Masuk ${formatRupiahShort(totalIncome)}, keluar ${formatRupiahShort(totalExpense)}`}
            accessibilityHint="Ketuk untuk membuka laporan lengkap"
        >
            <View style={styles.header}>
                <View style={styles.headerLeft}>
                    <MaterialCommunityIcons name="chart-line" size={18} color={colors.textSecondary} />
                    <Text style={[styles.title, { color: colors.textPrimary }]}>ARUS KAS</Text>
                </View>

                {onChangeRange ? (
                    <View style={[styles.segment, { backgroundColor: colors.surfaceInset }]}>
                        {RANGES.map((item) => {
                            const active = item === range;
                            return (
                                <Pressable
                                    key={item}
                                    onPress={() => onChangeRange(item)}
                                    accessibilityRole="tab"
                                    accessibilityState={{ selected: active }}
                                    accessibilityLabel={`Rentang ${item}`}
                                    accessibilityHint="Ubah rentang grafik arus kas"
                                    hitSlop={8}
                                    // HOME-5: screen reader diumumkan pergantian rentang.
                                    onPressIn={() =>
                                        AccessibilityInfo.announceForAccessibility(
                                            `Rentang ${item} dipilih`
                                        )
                                    }
                                    style={styles.segmentItem}
                                >
                                    {active ? (
                                        <Animated.View
                                            entering={fadeSwap({ reduced: reducedMotion })}
                                            exiting={fadeSwapOut({ reduced: reducedMotion })}
                                            style={[styles.segmentActive, { backgroundColor: colors.primary }]}
                                        >
                                            <Text style={[styles.segmentTextActive, { color: colors.textInverse }]}>
                                                {item}
                                            </Text>
                                        </Animated.View>
                                    ) : (
                                        <Text style={[styles.segmentText, { color: colors.textTertiary }]}>{item}</Text>
                                    )}
                                </Pressable>
                            );
                        })}
                    </View>
                ) : null}
            </View>

            <View style={styles.legend}>
                <View style={styles.legendItem}>
                    <View style={[styles.dot, { backgroundColor: colors.success }]} />
                    {/* A11Y-3: nominal menyusut proporsional agar tidak patah di skala 130%. */}
                    <Text style={[styles.legendText, { color: colors.textSecondary }]} adjustsFontSizeToFit numberOfLines={1}>
                        Masuk {formatRupiahShort(totalIncome)}
                    </Text>
                </View>
                <View style={styles.legendItem}>
                    <View style={[styles.dot, { backgroundColor: colors.danger }]} />
                    <Text style={[styles.legendText, { color: colors.textSecondary }]} adjustsFontSizeToFit numberOfLines={1}>
                        Keluar {formatRupiahShort(totalExpense)}
                    </Text>
                </View>
            </View>

            <View style={styles.chart}>
                <Sparkline
                    values={values}
                    width={chartWidth}
                    height={56}
                    color={colors.primary}
                    accessibilityLabel={`Grafik arus kas ${range}: ${values.length} titik, dari ${formatRupiahShort(minPoint)} sampai ${formatRupiahShort(maxPoint)}`}
                    testID="cashflow-sparkline"
                />
            </View>
        </BentoTile>
    );
}

const styles = StyleSheet.create({
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: Spacing.sm,
    },
    headerLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    title: {
        fontFamily: FontFamily.bodyBold,
        fontSize: FontSize.caption,
        letterSpacing: 1.1,
    },
    segment: {
        flexDirection: 'row',
        borderRadius: BorderRadius.full,
        padding: 3,
        gap: 2,
    },
    segmentItem: {
        minWidth: 44,
        minHeight: 36,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: BorderRadius.full,
    },
    segmentActive: {
        ...StyleSheet.absoluteFillObject,
        borderRadius: BorderRadius.full,
        alignItems: 'center',
        justifyContent: 'center',
    },
    segmentText: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: 11,
    },
    segmentTextActive: {
        fontFamily: FontFamily.bodyBold,
        fontSize: 11,
    },
    legend: {
        flexDirection: 'row',
        gap: Spacing.base,
        marginBottom: Spacing.xs,
    },
    legendItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        flexShrink: 1,
    },
    dot: {
        width: 7,
        height: 7,
        borderRadius: BorderRadius.full,
    },
    legendText: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: FontSize.caption,
    },
    chart: {
        alignItems: 'center',
        justifyContent: 'center',
    },
});