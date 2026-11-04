// Overlay proses OCR dengan koreografi (PRD-v3 OCR-4).
//
// Koreografi:
//   - Garis pindai bergerak (transform translateY ping-pong) DI ATAS
//     pratinjau — bukan spinner. Hanya transform, tanpa layout animation.
//   - Daftar langkah: ikon berganti dengan crossfade + centang saat tahap
//     terlewati.
//   - Progres memakai `scaleX` + transformOrigin kiri (aturan "hanya
//     transform/opacity", Lampiran B) — bukan `width`.
//   - Mode reduce: tanpa garis pindai, langkah berganti instan, progres
//     langsung ke nilai.
//   - Tombol "Batal" SELALU ada dan menghentikan pipeline (via onCancel).
//   - `accessibilityLiveRegion="polite"` mengumumkan langkah.
import React, { useEffect } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withRepeat,
    withTiming,
    cancelAnimation,
} from 'react-native-reanimated';
import { BorderRadius, Spacing } from '../../constants/theme';
import { FontFamily, FontSize, Typography } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { motion } from '../../motion';

interface OcrProcessingOverlayProps {
    step: string | null;
    progress: number;
    imageUri?: string | null;
    /** OCR-4: wajib tersedia — menghentikan pipeline (store.cancelScan). */
    onCancel?: () => void;
}

const STEPS = [
    { label: 'Menyiapkan gambar', threshold: 20, icon: 'image-edit-outline' },
    { label: 'Membaca teks struk', threshold: 75, icon: 'text-recognition' },
    { label: 'Mengidentifikasi nominal', threshold: 100, icon: 'cash-check' },
];

export function OcrProcessingOverlay({ step, progress, imageUri, onCancel }: OcrProcessingOverlayProps) {
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const reducedMotion = motion.useReducedMotion();
    const safeProgress = Math.max(0, Math.min(100, progress));

    // Garis pindai: translateY ping-pong di atas pratinjau. Reduce: tidak
    // ada garis (nilai tetap, Node tak dirender).
    const scanY = useSharedValue(0);
    const scanProgress = useSharedValue(0); // 0..1 untuk scaleX fill

    useEffect(() => {
        cancelAnimation(scanY);
        if (reducedMotion) return;
        scanY.value = withRepeat(
            withTiming(1, { duration: motion.tokens.duration.slow * 4 }),
            -1,
            true
        );
        // Cleanup ala ctx.revert(): loop berhenti saat unmount.
        return () => {
            cancelAnimation(scanY);
        };
    }, [reducedMotion, scanY]);

    useEffect(() => {
        const target = safeProgress / 100;
        if (reducedMotion) {
            scanProgress.value = target;
            return;
        }
        scanProgress.value = withTiming(target, { duration: motion.tokens.duration.normal });
    }, [reducedMotion, safeProgress, scanProgress]);

    const scanLineStyle = useAnimatedStyle(() => ({
        opacity: 0.9,
        transform: [{ translateY: 80 * scanY.value }],
    }));

    const fillStyle = useAnimatedStyle(() => ({
        opacity: scanProgress.value <= 0 ? 0 : 1,
        transform: [{ scaleX: Math.max(scanProgress.value, 0.001) }],
    }));

    return (
        <View style={styles.overlay}>
            {imageUri ? (
                <Image source={{ uri: imageUri }} style={styles.backdrop} blurRadius={18} />
            ) : null}
            <View style={styles.scanFrame} pointerEvents="none">
                {imageUri ? <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill} /> : null}
                {!reducedMotion && imageUri ? (
                    <Animated.View style={[styles.scanLine, scanLineStyle]} testID="ocr-scan-line" />
                ) : null}
            </View>
            <View style={styles.scrim} />

            <View style={styles.card}>
                <View style={styles.badge}>
                    <MaterialCommunityIcons name="receipt-text-outline" size={26} color={colors.primary} />
                </View>

                <Text
                    style={styles.title}
                    accessibilityLiveRegion="polite"
                    accessibilityRole="alert"
                >
                    {step ?? 'Membaca struk...'}
                </Text>
                <Text style={styles.subtitle}>
                    Mesin OCR sedang bekerja di perangkat. Hasilnya selalu bisa kamu koreksi sebelum disimpan.
                </Text>

                <View style={styles.progressTrack}>
                    <View style={[styles.progressBaseRow, reducedMotion ? null : styles.progressBaseRowCompact]}>
                        <Animated.View
                            style={[styles.progressFill, { backgroundColor: colors.primary, transformOrigin: 'left' }, fillStyle]}
                        />
                    </View>
                </View>
                <Text style={styles.progressLabel}>{Math.round(safeProgress)}%</Text>

                <View style={styles.stepList}>
                    {STEPS.map((item, index) => {
                        const done = safeProgress >= item.threshold;
                        const active = !done && (index === 0 || safeProgress >= STEPS[index - 1].threshold);
                        // Crossfade + centang: ikon berganti tiap tahap. Reduce:
                        // berganti instan (tanpa entering).
                        const iconKey = done ? 'done' : active ? 'active' : 'idle';
                        return (
                            <View key={item.label} style={styles.stepRow}>
                                <Animated.View
                                    key={iconKey}
                                    entering={reducedMotion ? undefined : motion.presets.fadeSwap()}
                                    style={[
                                        styles.stepIcon,
                                        done ? styles.stepIconDone : null,
                                        active ? styles.stepIconActive : null,
                                    ]}
                                >
                                    {active ? (
                                        <ActivityIndicator size="small" color={colors.primary} />
                                    ) : (
                                        <MaterialCommunityIcons
                                            name={done ? 'check' : (item.icon as never)}
                                            size={14}
                                            color={done ? colors.textInverse : colors.textTertiary}
                                        />
                                    )}
                                </Animated.View>
                                <Text
                                    style={[
                                        styles.stepText,
                                        done ? styles.stepTextDone : null,
                                        active ? styles.stepTextActive : null,
                                    ]}
                                >
                                    {item.label}
                                </Text>
                            </View>
                        );
                    })}
                </View>

                <Pressable
                    onPress={onCancel}
                    accessibilityRole="button"
                    accessibilityLabel="Batalkan scan"
                    accessibilityHint="Kembali ke layar awal tanpa menyimpan"
                    style={({ pressed }) => [styles.cancelBtn, pressed ? styles.cancelPressed : null]}
                    testID="ocr-cancel"
                >
                    <MaterialCommunityIcons name="close-circle-outline" size={16} color={colors.textSecondary} />
                    <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Batal</Text>
                </Pressable>
            </View>
        </View>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        overlay: {
            ...StyleSheet.absoluteFillObject,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 24,
            zIndex: 30,
        },
        backdrop: {
            ...StyleSheet.absoluteFillObject,
            width: '100%',
            height: '100%',
        },
        scanFrame: {
            position: 'absolute',
            top: '14%',
            alignSelf: 'center',
            width: '72%',
            aspectRatio: 0.72,
            maxHeight: '60%',
            borderRadius: BorderRadius['2xl'],
            overflow: 'hidden',
            borderWidth: 2,
            borderColor: colors.border,
        },
        scanLine: {
            position: 'absolute',
            left: 0,
            right: 0,
            top: '40%',
            height: 3,
            borderRadius: BorderRadius.full,
            backgroundColor: colors.primary,
            opacity: 0.9,
            shadowColor: colors.primary,
            shadowOpacity: 0.6,
            shadowRadius: 8,
        },
        scrim: {
            ...StyleSheet.absoluteFillObject,
            backgroundColor: colors.overlay,
        },
        card: {
            width: '100%',
            maxWidth: 420,
            borderRadius: BorderRadius['4xl'],
            paddingHorizontal: 22,
            paddingVertical: 24,
            gap: 10,
            backgroundColor: colors.surfaceGlass,
            borderWidth: 1,
            borderColor: colors.glassOverlay,
            shadowColor: colors.shadowColor,
            shadowOffset: { width: 0, height: 16 },
            shadowOpacity: 0.22,
            shadowRadius: 28,
            elevation: 10,
        },
        badge: {
            width: 52,
            height: 52,
            borderRadius: BorderRadius['2xl'],
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.primaryBg,
        },
        title: {
            ...Typography.h3,
            color: colors.textPrimary,
            marginTop: 2,
        },
        subtitle: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            lineHeight: 18,
            color: colors.textSecondary,
        },
        progressTrack: {
            marginTop: 6,
        },
        // Jalur statis 100% lebar; pengisian dikontrol scaleX di efek.
        progressBaseRow: {
            height: 8,
            borderRadius: BorderRadius.full,
            backgroundColor: colors.surfaceAlt,
            overflow: 'hidden',
        },
        progressBaseRowCompact: {
            gap: 0,
        },
        progressFill: {
            width: '100%',
            height: '100%',
            borderRadius: BorderRadius.full,
        },
        progressLabel: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.label,
            color: colors.textTertiary,
            textAlign: 'right',
        },
        stepList: {
            gap: 10,
            marginTop: 4,
        },
        stepRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
        },
        stepIcon: {
            width: 26,
            height: 26,
            borderRadius: BorderRadius.full,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.surfaceAlt,
        },
        stepIconActive: {
            backgroundColor: colors.primaryBg,
        },
        stepIconDone: {
            backgroundColor: colors.primary,
        },
        stepText: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.body,
            color: colors.textTertiary,
        },
        stepTextActive: {
            fontFamily: FontFamily.bodyBold,
            color: colors.textPrimary,
        },
        stepTextDone: {
            color: colors.textSecondary,
        },
        cancelBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            minHeight: 48,
            borderRadius: BorderRadius['2xl'],
            borderWidth: 1,
            borderColor: colors.border,
            marginTop: 10,
        },
        cancelPressed: {
            backgroundColor: colors.surfaceMuted,
        },
        cancelText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
        },
    });

export default OcrProcessingOverlay;
