// BudgetRingBentoTile — ubin ring anggaran kategori terbesar (PRD §10.2 HOME-3).
//
// Menampilkan kategori dengan porsi pengeluaran terbesar bulan ini. Status
// selalu berupa warna + ikon + teks (PRD §8.2), tidak warna sendirian —
// penting untuk pengguna buta warna dan untuk kontras WCAG AA (PRD §11).
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BentoTile, type BentoTileWidth } from '../common/BentoGrid';
import { ProgressRing } from '../charts/ProgressRing';
import { Spacing } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { formatRupiahShort } from '../../utils/currency';
import type { BudgetWithSpent } from '../../database/budgetQueries';

type BudgetStatus = 'safe' | 'warning' | 'over';

function resolveStatus(percentage: number): BudgetStatus {
    if (percentage >= 100) return 'over';
    if (percentage >= 80) return 'warning';
    return 'safe';
}

interface BudgetRingBentoTileProps {
    /** Anggaran dengan pengeluaran terhitung; kategori pertama yang dipakai. */
    budgets: BudgetWithSpent[];
    onPress?: () => void;
    /** Lebar ubin dalam grid; default span 1 (setengah baris). */
    width?: BentoTileWidth;
}

/**
 * Ubin ring anggaran. Bila tidak ada anggaran aktif, tile dirender sebagai
 * ajakan membuat anggaran (bukan ring kosong 0%) supaya aksi berikutnya jelas
 * (PRD §8.5).
 */
export function BudgetRingBentoTile({ budgets, onPress, width = 'half' }: BudgetRingBentoTileProps) {
    const { colors } = useTheme();

    if (budgets.length === 0) {
        return (
            <BentoTile
                width={width}
                variant="glass"
                onPress={onPress}
                accessibilityLabel="Belum ada anggaran bulan ini"
                accessibilityHint="Ketuk untuk membuat anggaran"
            >
                <View style={styles.emptyWrap}>
                    <MaterialCommunityIcons name="chart-donut" size={26} color={colors.textTertiary} />
                    <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>Anggaran</Text>
                    <Text style={[styles.emptyHint, { color: colors.textTertiary }]}>Belum dibuat</Text>
                </View>
            </BentoTile>
        );
    }

    // Kategori dengan porsi terpakai terbesar paling informatif untuk dipinjam
    // ke layar anggaran.
    const top = budgets.reduce((acc, b) => (b.percentage > acc.percentage ? b : acc), budgets[0]!);
    const status = resolveStatus(top.percentage);
    const ratio = top.amount > 0 ? top.spent / top.amount : 0;

    const statusColor =
        status === 'over' ? colors.danger : status === 'warning' ? colors.warning : colors.primary;
    const statusIcon =
        status === 'over' ? 'alert-circle' : status === 'warning' ? 'alert' : 'check-circle';
    const statusText =
        status === 'over' ? 'Lewat batas' : status === 'warning' ? 'Hampir habis' : 'Aman';

    return (
        <BentoTile
            width={width}
            variant="glass"
            onPress={onPress}
            accessibilityLabel={`Anggaran ${top.category}, terpakai ${Math.round(top.percentage)} persen, status ${statusText}`}
            accessibilityHint="Ketuk untuk membuka anggaran"
        >
            <ProgressRing
                progress={ratio}
                size={58}
                thickness={6}
                color={statusColor}
                centerLabel={`${Math.round(top.percentage)}%`}
                labelColor={colors.textPrimary}
                accessibilityLabel={`Anggaran ${top.category} terpakai ${Math.round(top.percentage)} persen`}
            />

            <Text style={[styles.category, { color: colors.textPrimary }]} numberOfLines={1}>
                {top.category}
            </Text>

            <View style={styles.statusRow}>
                <MaterialCommunityIcons name={statusIcon as never} size={11} color={statusColor} />
                <Text style={[styles.statusText, { color: statusColor }]} numberOfLines={1}>
                    {statusText}
                </Text>
            </View>

            <Text style={[styles.amount, { color: colors.textTertiary }]} numberOfLines={1}>
                {formatRupiahShort(top.spent)} / {formatRupiahShort(top.amount)}
            </Text>
        </BentoTile>
    );
}

const styles = StyleSheet.create({
    emptyWrap: {
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        minHeight: 118,
    },
    emptyTitle: {
        fontFamily: FontFamily.bodyBold,
        fontSize: FontSize.caption,
    },
    emptyHint: {
        fontFamily: FontFamily.body,
        fontSize: FontSize.caption,
    },
    category: {
        fontFamily: FontFamily.bodyBold,
        fontSize: FontSize.caption,
        textAlign: 'center',
        marginTop: Spacing.xs,
    },
    statusRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        justifyContent: 'center',
        marginTop: 2,
    },
    statusText: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: 10,
    },
    amount: {
        fontFamily: FontFamily.body,
        fontSize: 10,
        textAlign: 'center',
        marginTop: 1,
    },
});