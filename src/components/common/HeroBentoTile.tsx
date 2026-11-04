// HeroBentoTile — pengganti `HeroSummaryCard` untuk ubin hero Beranda (PRD §10.2 HOME-1).
//
// Aturan:
//   - Span 2 (penuh)
//   - Gradient heroStart → primary → primaryDark (sama dengan hero card lama)
//   - Saldo dianimasikan count-up via `AnimatedCurrency`
//   - Strip komposisi dompet ditampilkan di bawah angka
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BentoTile, type BentoTileWidth } from './BentoGrid';
import { AnimatedCurrency } from './AnimatedCurrency';
import { BorderRadius, Spacing } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { formatCurrency } from '../../utils/currency';
import type { Wallet } from '../../database/walletQueries';

interface HeroBentoTileProps {
    /** Saldo total lintas dompet aktif (rupiah). */
    balance: number;
    /** Delta bulan ini (positif = lebih banyak pemasukan). */
    monthDelta: number;
    /** Daftar dompet untuk strip komposisi. */
    wallets: Wallet[];
    /** Nama profil/dompet aktif (untuk konteks). */
    contextLabel?: string;
    /** Aksi ketika hero ditekan (mis. buka laporan). */
    onPress?: () => void;
    /**
     * HOME-4: aksi saat pengguna belum punya dompet — ubin berubah dari
     * "angka nol dingin" menjadi ajakan satu aksi.
     */
    onPressEmptyWallet?: () => void;
    /** Lebar ubin dalam grid bento; default span 2 (penuh). */
    width?: BentoTileWidth;
}

/**
 * Ubin hero Bento — saldo total, delta bulan ini, strip komposisi dompet.
 * Tampilan: gradient hijau, span 2.
 */
export function HeroBentoTile({
    balance,
    monthDelta,
    wallets,
    contextLabel,
    onPress,
    onPressEmptyWallet,
    width = 'full',
}: HeroBentoTileProps) {
    const { colors, gradients, motion, textScale } = useTheme();
    // HOME-4: state kosong — tanpa dompet berarti pengguna baru sekali.
    const isEmpty = wallets.length === 0;

    // Strip komposisi: panjang setiap segmen = proporsi saldo.
    const totalPositive = useMemo(
        () => wallets.reduce((acc, w) => acc + Math.max(0, w.balance ?? 0), 0),
        [wallets]
    );

    const accent = monthDelta >= 0 ? colors.textInverse : colors.warningLight;
    const deltaPrefix = monthDelta >= 0 ? '↑' : '↓';
    const deltaLabel = `${deltaPrefix} ${formatCurrency(Math.abs(monthDelta))} bulan ini`;
    // Token overlay untuk elemen di atas gradient (sesuai tema: heroGlow, heroPill).
    const pillBg = colors.heroGlow;
    const stripBaseBg = colors.heroOverlaySoft;
    const stripActiveBg = colors.heroPill;

    return (
        <BentoTile
            width={width}
            variant="gradient"
            onPress={isEmpty && onPressEmptyWallet ? onPressEmptyWallet : onPress}
            accessibilityLabel={
                isEmpty
                    ? 'Saldo belum ada, ketuk untuk menambahkan dompet pertama'
                    : `Saldo total ${formatCurrency(balance)}, ${deltaLabel}`
            }
            accessibilityHint={isEmpty ? 'Buka daftar dompet' : 'Ketuk untuk membuka laporan'}
            style={styles.tile}
        >
            <LinearGradient
                colors={gradients.hero}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
            />
            <View style={styles.header}>
                <Text style={[styles.eyebrow, { color: colors.onHeroMuted }]}>
                    SALDO TOTAL
                </Text>
                <View style={[styles.contextPill, { backgroundColor: pillBg }]}>
                    <Text style={[styles.contextPillText, { color: colors.onHeroMuted }]}>
                        {wallets.length} dompet
                    </Text>
                </View>
            </View>

            {isEmpty ? (
                // HOME-4: ajakan satu aksi — bukan angka nol dingin.
                <View style={styles.emptyWrap}>
                    <MaterialCommunityIcons name="wallet-plus-outline" size={26} color={colors.onHeroMuted} />
                    <Text style={[styles.emptyTitle, { color: colors.textInverse }]}>
                        Mulai menabung bersama
                    </Text>
                    <Text style={[styles.emptyHint, { color: colors.onHeroMuted }]}>
                        Tambahkan dompet pertama untuk menghitung saldo otomatis. Ketuk untuk mulai.
                    </Text>
                </View>
            ) : (
                <>
                    {contextLabel ? (
                        <Text style={[styles.contextLabel, { color: colors.onHeroMuted }]} numberOfLines={1}>
                            {contextLabel}
                        </Text>
                    ) : null}

                    <AnimatedCurrency
                        value={balance}
                        duration={motion.duration.slow * 1.6}
                        style={[
                            styles.balance,
                            { fontSize: 34 * textScale, color: colors.textInverse, fontFamily: FontFamily.heading },
                        ]}
                        accessibilityLabel={`Saldo total ${formatCurrency(balance)} rupiah`}
                    />

                    <Text style={[styles.delta, { color: accent }]} numberOfLines={1}>
                        {deltaLabel}
                    </Text>

                    <View style={[styles.strip, { backgroundColor: stripBaseBg }]} accessibilityLabel="Komposisi saldo per dompet">
                        {wallets.slice(0, 5).map((wallet) => {
                            const ratio = totalPositive > 0 ? Math.max(0, (wallet.balance ?? 0)) / totalPositive : 0;
                            return (
                                <View
                                    key={wallet.id}
                                    style={[
                                        styles.stripSegment,
                                        {
                                            flex: ratio || 0.0001,
                                            backgroundColor: stripActiveBg,
                                            opacity: 0.4 + ratio * 0.6,
                                        },
                                    ]}
                                />
                            );
                        })}
                    </View>
                </>
            )}

            <View style={styles.footer}>
                <MaterialCommunityIcons
                    name="chevron-right"
                    size={20}
                    color={colors.onHeroMuted}
                />
            </View>
        </BentoTile>
    );
}

const styles = StyleSheet.create({
    tile: {
        minHeight: 168,
        padding: Spacing.lg,
        overflow: 'hidden',
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    eyebrow: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: FontSize.caption,
        letterSpacing: 1.2,
    },
    contextPill: {
        paddingHorizontal: Spacing.sm,
        paddingVertical: 2,
        borderRadius: BorderRadius.full,
    },
    contextPillText: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: 11,
    },
    contextLabel: {
        fontFamily: FontFamily.body,
        fontSize: FontSize.caption,
        marginTop: 2,
    },
    balance: {
        marginTop: Spacing.sm,
        fontVariant: ['tabular-nums'],
    },
    emptyWrap: {
        marginTop: Spacing.md,
        gap: 4,
    },
    emptyTitle: {
        fontFamily: FontFamily.heading,
        fontSize: FontSize.body,
        marginTop: 4,
    },
    emptyHint: {
        fontFamily: FontFamily.body,
        fontSize: FontSize.caption,
    },
    delta: {
        marginTop: 4,
        fontFamily: FontFamily.bodyMedium,
        fontSize: FontSize.body,
    },
    strip: {
        marginTop: Spacing.base,
        flexDirection: 'row',
        height: 8,
        borderRadius: BorderRadius.full,
        overflow: 'hidden',
        gap: 2,
    },
    stripSegment: {
        height: '100%',
        borderRadius: BorderRadius.xs,
    },
    footer: {
        position: 'absolute',
        right: Spacing.lg,
        bottom: Spacing.md,
    },
});
