// GoalProgressBentoTile — ubin target tabungan teratas (PRD §10.2 HOME-4).
//
// Menampilkan target dengan progres tertinggi, laju simpan per periode, dan
// ring kecil. Ketuk → tab Target.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BentoTile, type BentoTileWidth } from '../common/BentoGrid';
import { ProgressRing } from '../charts/ProgressRing';
import { Spacing } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { calculateProgress } from '../../utils/calculator';
import { formatRupiahShort } from '../../utils/currency';
import { getGoalComputedMeta } from '../../utils/goalSharing';
import type { SavingGoal } from '../../types/saving';
import type { Wallet } from '../../database/walletQueries';

interface GoalProgressBentoTileProps {
    goals: SavingGoal[];
    wallets?: Wallet[];
    activeProfileId?: string | null;
    onPress?: () => void;
    /** Lebar ubin dalam grid; default span 1 (setengah baris). */
    width?: BentoTileWidth;
}

const PERIOD_LABEL: Record<string, string> = {
    daily: 'hari',
    weekly: 'minggu',
    monthly: 'bulan',
};

export function GoalProgressBentoTile({
    goals,
    wallets = [],
    activeProfileId,
    onPress,
    width = 'half',
}: GoalProgressBentoTileProps) {
    const { colors } = useTheme();

    if (goals.length === 0) {
        return (
            <BentoTile
                width={width}
                variant="glass"
                onPress={onPress}
                accessibilityLabel="Belum ada target tabungan aktif"
                accessibilityHint="Ketuk untuk membuat target pertama"
            >
                <View style={styles.emptyWrap}>
                    <MaterialCommunityIcons name="piggy-bank-outline" size={26} color={colors.textTertiary} />
                    <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>Target</Text>
                    <Text style={[styles.emptyHint, { color: colors.textTertiary }]}>Buat pertama</Text>
                </View>
            </BentoTile>
        );
    }

    // Prioritaskan target yang paling tertinggal dari target amount-nya —
    // itu yang paling perlu dorongan harian (PRD §5: "apakah saya on-track?").
    const top = goals.reduce((acc, goal) => {
        const goalPct = calculateProgress(goal.current_amount, goal.target_amount);
        const accPct = calculateProgress(acc.current_amount, acc.target_amount);
        return goalPct < accPct ? goal : acc;
    }, goals[0]!);

    // `calculateProgress` mengembalikan PERSEN (0..100), sedangkan `ProgressRing`
// mengharapkan rasio 0..1. Jangan lupa dibagi 100.
    const progressPercent = calculateProgress(top.current_amount, top.target_amount);
    const progress = progressPercent / 100;
    const meta = getGoalComputedMeta(top, wallets.find((w) => w.id === top.wallet_id), activeProfileId ?? null);
    const remaining = Math.max(0, top.target_amount - top.current_amount);
    const period = PERIOD_LABEL[top.period_type] ?? 'periode';
    const rate = top.saving_per_period > 0 ? top.saving_per_period : remaining;

    return (
        <BentoTile
            width={width}
            variant="glass"
            onPress={onPress}
            accessibilityLabel={`Target ${top.name}, tercapai ${Math.round(progressPercent)} persen${meta.isSharedGoal ? ', target bersama' : ''}`}
            accessibilityHint="Ketuk untuk membuka daftar target"
        >
            <View style={styles.header}>
                <ProgressRing
                    progress={progress}
                    size={42}
                    thickness={5}
                    color={colors.primary}
                    centerLabel={`${Math.round(progress * 100)}%`}
                    labelColor={colors.textPrimary}
                    labelFontSize={11}
                    accessibilityLabel={`Progres target ${top.name} ${Math.round(progressPercent)} persen`}
                />
                {meta.isSharedGoal ? (
                    <MaterialCommunityIcons
                        name="account-group"
                        size={13}
                        color={colors.info}
                        accessibilityLabel="Target bersama"
                    />
                ) : null}
            </View>

            <Text style={[styles.name, { color: colors.textPrimary }]} numberOfLines={1}>
                {top.name}
            </Text>

            <Text style={[styles.rate, { color: colors.textTertiary }]} numberOfLines={1}>
                {formatRupiahShort(rate)}/{period}
            </Text>

            <Text style={[styles.remaining, { color: colors.textSecondary }]} numberOfLines={1}>
                Kurang {formatRupiahShort(remaining)}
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
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    name: {
        fontFamily: FontFamily.bodyBold,
        fontSize: FontSize.caption,
        marginTop: Spacing.xs,
    },
    rate: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: 10,
    },
    remaining: {
        fontFamily: FontFamily.body,
        fontSize: 10,
    },
});