// RecentTransactionsBentoTile — ubin transaksi terbaru (PRD §10.2 HOME-6).
//
// Menampilkan 5 transaksi terakhir. Saat baris baru masuk (mis. lewat command
// bar atau FAB sheet), animasi `FadeInDown` ringan diterapkan (PRD §9.3 #4).
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BentoTile, type BentoTileWidth } from './BentoGrid';
import { BorderRadius, Spacing } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { MotionTokens, useFlipLayout } from '../../motion';
import { formatCurrency } from '../../utils/currency';
import type { Transaction } from '../../types/transaction';

interface RecentTransactionsBentoTileProps {
    transactions: Transaction[];
    onPressSeeAll?: () => void;
    onPressTransaction?: (id: string) => void;
    /** Maks baris yang ditampilkan (default 5). */
    max?: number;
    isLoading?: boolean;
    /** Lebar ubin dalam grid bento; default span 2 (penuh). */
    width?: BentoTileWidth;
}

/**
 * Ubin daftar 5 transaksi terakhir di Beranda. Baris baru di-mount dengan
 * entrance FadeInDown agar command bar terasa “menyuntikkan” transaksi.
 */
export function RecentTransactionsBentoTile({
    transactions,
    onPressSeeAll,
    onPressTransaction,
    max = 5,
    isLoading = false,
    width = 'full',
}: RecentTransactionsBentoTileProps) {
    const { colors, motion } = useTheme();
    // T11: baris lama mendorong turun (Flip) saat baris baru masuk dari atas.
    const flipLayout = useFlipLayout();
    const visible = transactions.slice(0, max);

    return (
        <BentoTile width={width} variant="glass" style={styles.tile}>
            <View style={styles.header}>
                <View style={styles.headerLeft}>
                    <MaterialCommunityIcons
                        name="history"
                        size={18}
                        color={colors.textSecondary}
                    />
                    <Text style={[styles.title, { color: colors.textPrimary }]}>
                        TRANSAKSI TERBARU
                    </Text>
                </View>
                {onPressSeeAll ? (
                    <Text
                        onPress={onPressSeeAll}
                        accessibilityRole="link"
                        accessibilityLabel="Lihat semua transaksi"
                        style={[styles.seeAll, { color: colors.primary }]}
                    >
                        Lihat semua
                    </Text>
                ) : null}
            </View>

            {isLoading ? (
                <SkeletonRows count={3} />
            ) : visible.length === 0 ? (
                <View style={styles.emptyWrap}>
                    <Text style={[styles.empty, { color: colors.textTertiary }]}>
                        Belum ada transaksi. Coba command bar di bawah atau tombol [+].
                    </Text>
                </View>
            ) : (
                <View style={styles.list}>
                    {visible.map((tx, index) => {
                        const row = (
                            <Animated.View
                                layout={flipLayout}
                                entering={FadeInDown.delay(index * MotionTokens.stagger.xs).duration(motion.duration.fast)}
                                style={styles.row}
                            >
                            <View
                                style={[styles.iconWrap, { backgroundColor: colors.surfaceInset }]}
                                accessibilityElementsHidden
                            >
                                <MaterialCommunityIcons
                                    name={tx.type === 'income' ? 'arrow-down-bold' : 'arrow-up-bold'}
                                    size={16}
                                    color={tx.type === 'income' ? colors.success : colors.danger}
                                />
                            </View>
                            <View style={styles.middle}>
                                <Text
                                    style={[styles.description, { color: colors.textPrimary }]}
                                    numberOfLines={1}
                                >
                                    {tx.note || tx.category}
                                </Text>
                                <Text
                                    style={[styles.category, { color: colors.textTertiary }]}
                                    numberOfLines={1}
                                >
                                    {tx.category}
                                </Text>
                            </View>
                            <Text
                                style={[
                                    styles.amount,
                                    {
                                        color: tx.type === 'income' ? colors.success : colors.danger,
                                        fontVariant: ['tabular-nums'],
                                    },
                                ]}
                                numberOfLines={1}
                            >
                                {tx.type === 'income' ? '+' : '−'} {formatCurrency(tx.amount)}
                            </Text>
                            </Animated.View>
                        );
                        return onPressTransaction ? (
                            <Pressable
                                key={tx.id}
                                onPress={() => onPressTransaction(tx.id)}
                                accessibilityRole="button"
                                accessibilityLabel={`${tx.note || tx.category}, ${tx.type === 'income' ? '+' : '−'} ${formatCurrency(tx.amount)}`}
                                accessibilityHint="Ketuk untuk melihat detail transaksi"
                            >
                                {row}
                            </Pressable>
                        ) : (
                            <View key={tx.id}>{row}</View>
                        );
                    })}
                </View>
            )}
        </BentoTile>
    );
}

function SkeletonRows({ count }: { count: number }) {
    const { colors } = useTheme();
    return (
        <View style={styles.list}>
            {Array.from({ length: count }).map((_, i) => (
                <View key={i} style={styles.row}>
                    <View style={[styles.iconWrap, { backgroundColor: colors.surfaceMuted }]} />
                    <View style={[styles.middle, { gap: 6 }]}>
                        <View style={[styles.skel, { backgroundColor: colors.surfaceMuted, width: '70%' }]} />
                        <View style={[styles.skel, { backgroundColor: colors.surfaceMuted, width: '40%' }]} />
                    </View>
                    <View style={[styles.skel, { backgroundColor: colors.surfaceMuted, width: 64, height: 14 }]} />
                </View>
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    tile: {
        padding: Spacing.base,
    },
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
    seeAll: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: FontSize.caption,
    },
    list: {
        gap: Spacing.sm,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        minHeight: 44,
    },
    iconWrap: {
        width: 32,
        height: 32,
        borderRadius: BorderRadius.full,
        alignItems: 'center',
        justifyContent: 'center',
    },
    middle: {
        flex: 1,
    },
    description: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: FontSize.body,
    },
    category: {
        fontFamily: FontFamily.body,
        fontSize: FontSize.caption,
    },
    amount: {
        fontFamily: FontFamily.bodyBold,
        fontSize: FontSize.body,
    },
    emptyWrap: {
        paddingVertical: Spacing.md,
    },
    empty: {
        fontFamily: FontFamily.body,
        fontSize: FontSize.caption,
        textAlign: 'center',
    },
    skel: {
        height: 10,
        borderRadius: BorderRadius.xs,
        opacity: 0.7,
    },
});
