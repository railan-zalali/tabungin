import React, { useEffect } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withRepeat,
    withSequence,
    withTiming,
    cancelAnimation,
} from 'react-native-reanimated';
import { BorderRadius } from '../../constants/theme';
import { FontFamily, FontSize, Typography } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { useReducedMotion } from '../../motion';
import { AnimatedCurrency } from './AnimatedCurrency';

interface HeroStatItem {
    label: string;
    value: string;
    icon?: string;
}

interface HeroSummaryCardProps {
    eyebrow?: string;
    title: string;
    value: string;
    description?: string;
    icon?: string;
    badges?: React.ReactNode;
    stats?: HeroStatItem[];
    ctaLabel?: string;
    onPressCta?: () => void;
    tone?: 'primary' | 'success' | 'warning' | 'info';
    /**
     * Nilai numerik opsional. Kalau diisi, angka saldo dianimasikan naik/turun
     * (Konsep C §C.1.3) alih-alihdirender sebagai teks statis dari `value`.
     */
    amount?: number;
    /** Denyut halus pada halo — dipakai saat kondisi kas perlu diperhatikan. */
    pulse?: boolean;
}

export function HeroSummaryCard({
    eyebrow,
    title,
    value,
    description,
    icon = 'sparkles',
    badges,
    stats,
    ctaLabel,
    onPressCta,
    tone = 'primary',
    pulse = false,
    amount,
}: HeroSummaryCardProps) {
    const { colors, gradients, shadow, motion } = useTheme();
    const styles = React.useMemo(() => getStyles(colors, shadow), [colors, shadow]);
    const gradientMap = {
        primary: gradients.hero,
        success: [colors.success, colors.primaryDark, colors.success] as const,
        warning: [colors.warning, colors.primaryDark, colors.warning] as const,
        info: [colors.info, colors.primaryDark, colors.info] as const,
    };

    // "Spending pulse" (Konsep C §C.1.5): denyut lembut di halo kartu supaya
    // kondisi month's cash flow terbaca langsung dari hero card, tanpa harus
    // membuka laporan. Hanya denyut, bukan movimento — tidak mengganggu angka.
    //
    // MOT-5/M3: dalam mode reduced-motion (Setelan ‖ sistem) halo tampil statis
    // pada tone netral 0.6 — tanpa denyut berulang.
    const pulseOpacity = useSharedValue(0.6);
    const reducedMotion = useReducedMotion();
    useEffect(() => {
        cancelAnimation(pulseOpacity);
        if (!pulse) {
            pulseOpacity.value = withTiming(0.6, { duration: motion.duration.normal });
            return;
        }
        if (reducedMotion) {
            pulseOpacity.value = 0.6;
            return;
        }
        pulseOpacity.value = withRepeat(
            withSequence(
                withTiming(1, { duration: 900 }),
                withTiming(0.6, { duration: 900 }),
            ),
            -1,
            false,
        );
        // Cleanup ala ctx.revert(): hentikan animasi tak-terbatas saat unmount
        // atau saat set efek berulang lagi.
        return () => { cancelAnimation(pulseOpacity); };
    }, [motion.duration.normal, pulse, reducedMotion, pulseOpacity]);

    const glowStyle = useAnimatedStyle(() => ({ opacity: pulseOpacity.value }));

    return (
        <LinearGradient
            colors={gradientMap[tone] as unknown as [string, string, ...string[]]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.card}
        >
            <Animated.View pointerEvents="none" style={[styles.glowTop, glowStyle]} />
            <View style={styles.glowBottom} />

            <View style={styles.header}>
                <View style={styles.copy}>
                    {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
                    <Text style={styles.title}>{title}</Text>
                    {amount !== undefined ? (
                        <AnimatedCurrency
                            value={amount}
                            style={styles.value}
                            accessibilityLabel={`Saldo ${value}`}
                        />
                    ) : (
                        <Text style={styles.value} numberOfLines={1}>
                            {value}
                        </Text>
                    )}
                    {description ? <Text style={styles.description}>{description}</Text> : null}
                </View>

                <View style={styles.iconWrap}>
                    <MaterialCommunityIcons name={icon as any} size={26} color={colors.textInverse} />
                </View>
            </View>

            {badges ? <View style={styles.badges}>{badges}</View> : null}

            {stats?.length ? (
                <View style={styles.statsRow}>
                    {stats.map((item) => (
                        <View key={`${item.label}-${item.value}`} style={styles.statChip}>
                            {item.icon ? (
                                <MaterialCommunityIcons name={item.icon as any} size={14} color={colors.textInverse} />
                            ) : null}
                            <Text style={styles.statValue}>{item.value}</Text>
                            <Text style={styles.statLabel}>{item.label}</Text>
                        </View>
                    ))}
                </View>
            ) : null}

            {ctaLabel && onPressCta ? (
                // HOME-5/A11Y: kartu hero dipakai banyak layar — perubahan
                // minimal, hanya prop aksesibilitas di CTA.
                <TouchableOpacity
                    style={styles.cta}
                    onPress={onPressCta}
                    accessibilityRole="button"
                    accessibilityLabel={ctaLabel}
                    accessibilityHint="Buka rincian terkait konten kartu ini"
                >
                    <Text style={styles.ctaText}>{ctaLabel}</Text>
                    <MaterialCommunityIcons name="chevron-right" size={16} color={colors.textInverse} />
                </TouchableOpacity>
            ) : null}
        </LinearGradient>
    );
}

const getStyles = (
    colors: ReturnType<typeof useTheme>['colors'],
    shadow: ReturnType<typeof useTheme>['shadow'],
) =>
    StyleSheet.create({
        card: {
            borderRadius: BorderRadius['5xl'],
            padding: 24,
            overflow: 'hidden',
            borderWidth: 1,
            borderColor: colors.heroStroke,
            ...shadow.xl,
        },
        glowTop: {
            position: 'absolute',
            width: 210,
            height: 210,
            borderRadius: BorderRadius.full,
            top: -74,
            right: -20,
            backgroundColor: colors.heroOverlaySoft,
            opacity: 0.6,
        },
        glowBottom: {
            position: 'absolute',
            width: 144,
            height: 144,
            borderRadius: BorderRadius.full,
            bottom: -40,
            left: -12,
            backgroundColor: colors.heroGlow,
        },
        header: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            gap: 12,
        },
        copy: {
            flex: 1,
        },
        eyebrow: {
            fontFamily: FontFamily.bodyMedium,
            fontSize: FontSize.caption,
            color: colors.onHeroMuted,
            marginBottom: 8,
            textTransform: 'uppercase',
            letterSpacing: 0.5,
        },
        title: {
            fontFamily: FontFamily.headingMedium,
            fontSize: FontSize.h4,
            color: colors.textInverse,
        },
        value: {
            ...Typography.display,
            fontSize: FontSize.display,
            color: colors.textInverse,
            marginTop: 8,
            letterSpacing: -1,
        },
        description: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.onHeroMuted,
            marginTop: 6,
            lineHeight: 18,
        },
        iconWrap: {
            width: 58,
            height: 58,
            borderRadius: BorderRadius['3xl'],
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.heroStroke,
            borderWidth: 1,
            borderColor: colors.heroStroke,
        },
        badges: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
            marginTop: 16,
        },
        statsRow: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 10,
            marginTop: 18,
        },
        statChip: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: BorderRadius.full,
            backgroundColor: colors.heroOverlaySoft,
            borderWidth: 1,
            borderColor: colors.heroOverlaySoft,
        },
        statValue: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
            color: colors.textInverse,
        },
        statLabel: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.onHeroMuted,
        },
        cta: {
            marginTop: 18,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            borderRadius: BorderRadius['2xl'],
            paddingVertical: 13,
            backgroundColor: colors.heroOverlaySoft,
            borderWidth: 1,
            borderColor: colors.heroStroke,
        },
        ctaText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textInverse,
        },
    });
