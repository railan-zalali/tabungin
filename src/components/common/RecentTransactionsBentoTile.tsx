// RecentTransactionsBentoTile — ubin transaksi terbaru (PRD §10.2 HOME-6).
//
// Menampilkan 5 transaksi terakhir. Baris baru dari command bar / FAB sheet
// masuk dengan MOT–7 (padanan Flip): layout={listLayout()} + entering
// listItemIn(i) bertoken — baris yang tergeser tidak lompat (v3 Fase 2).
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BentoTile, type BentoTileWidth } from './BentoGrid';
import { BorderRadius, Spacing } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { formatCurrency } from '../../utils/currency';
import { motion } from '../../motion';
import type { Transaction } from '../../types/transaction';

interface RecentTransactionsBentoTileProps {
    transactions: Transaction[];
    onPressSeeAll?: () => void;
    onPressTransaction?: (id: string) => void;
    /** HOME-4: aksi ajakan saat daftar kosong (mis. buka pencatatan). */
    onPressEmpty?: () => void;
    /** Maks baris yang ditampilkan (default 5). */
    max?: number;
    isLoading?: boolean;
    /** Lebar ubin dalam grid bento; default span 2 (penuh). */
    width?: BentoTileWidth;
}

/**
 * Ubin daftar 5 transaksi terbaru di Beranda. Baris baru di-mount dengan
 * MOT-7 (listLayout + listItemIn) agar command bar terasa “menyuntikkan”
 * transaksi, dan baris yang tergeser berpindah halus — tidak lompat.
 */
export function RecentTransactionsBentoTile({
    transactions,
    onPressSeeAll,
    onPressTransaction,
    onPressEmpty,
    max = 5,
    isLoading = false,
    width = 'full',
}: RecentTransactionsBentoTileProps) {
    const { colors } = useTheme();
    const reducedMotion = motion.useReducedMotion();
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
                    {/* HOME-4: ajakan satu aksi — bukan angka nol dingin. */}
                    {onPressEmpty ? (
                        <Pressable
                            onPress={onPressEmpty}
                            accessibilityRole="button"
                            accessibilityLabel="Catat transaksi pertama"
                            hitSlop={8}
                            style={styles.emptyCta}
                            testID="recent-empty-cta"
                        >
                            <Text style={[styles.emptyCtaText, { color: colors.primary }]}>
                                Catat transaksi pertama →
                            </Text>
                        </Pressable>
                    ) : null}
                </View>
            ) : (
                <View style={styles.list}>
                    {visible.map((tx, index) => (
                        <Animated.View
                            key={tx.id}
                            // MOT-7 (padanan Flip): baris tergeser berpindah
                            // halus; entri baris baru lewat preset bertoken.
                            layout={motion.presets.listLayout({ reduced: reducedMotion })}
                            entering={motion.presets.listItemIn(index, { reduced: reducedMotion })}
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
                    ))}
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
        alignItems: 'center',
        gap: Spacing.sm,
    },
    empty: {
        fontFamily: FontFamily.body,
        fontSize: FontSize.caption,
        textAlign: 'center',
    },
    emptyCta: {
        minHeight: 44,
        justifyContent: 'center',
        paddingHorizontal: Spacing.lg,
    },
    emptyCtaText: {
        fontFamily: FontFamily.bodyBold,
        fontSize: FontSize.caption,
    },
    skel: {
        height: 10,
        borderRadius: BorderRadius.xs,
        opacity: 0.7,
    },
});
